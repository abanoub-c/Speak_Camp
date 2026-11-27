import { describe, expect, it } from "vitest";
import {
  computeOggCrc32,
  getOpusPacketSamples48k,
  prepareAudioChunksForAzureSpeech,
  prepareAudioForAzureSpeech,
  remuxWebmOpusToOggOpus,
} from "./ogg-opus";
import { wrapPcmAsWav } from "./wav";

function encodeEbmlSize(size: number): Buffer {
  if (size < 0x7f) {
    return Buffer.from([0x80 | size]);
  }
  const hi = 0x40 | ((size >> 8) & 0x3f);
  const lo = size & 0xff;
  return Buffer.from([hi, lo]);
}

function ebmlElement(idBytes: number[], payload: Buffer): Buffer {
  return Buffer.concat([Buffer.from(idBytes), encodeEbmlSize(payload.length), payload]);
}

function buildSyntheticWebmOpus(frames: Buffer[]): Buffer {
  const ebmlHeader = ebmlElement([0x1a, 0x45, 0xdf, 0xa3], Buffer.from([0x42, 0x86, 0x81, 0x01]));

  const opusHead = Buffer.alloc(19);
  opusHead.write("OpusHead", 0, "ascii");
  opusHead.writeUInt8(1, 8);
  opusHead.writeUInt8(1, 9);
  opusHead.writeUInt16LE(312, 10);
  opusHead.writeUInt32LE(48000, 12);

  const trackEntry = ebmlElement(
    [0xae],
    Buffer.concat([
      ebmlElement([0x86], Buffer.from("A_OPUS", "ascii")),
      ebmlElement([0x63, 0xa2], opusHead),
      ebmlElement([0xe1], ebmlElement([0x9f], Buffer.from([1]))),
    ]),
  );

  const tracks = ebmlElement([0x16, 0x54, 0xae, 0x6b], trackEntry);

  const simpleBlocks = frames.map((frame, i) => {
    const header = Buffer.from([0x81, 0x00, i * 20, 0x80]); // track 1, relative ts, keyframe, no lacing
    return ebmlElement([0xa3], Buffer.concat([header, frame]));
  });

  const cluster = ebmlElement([0x1f, 0x43, 0xb6, 0x75], Buffer.concat(simpleBlocks));
  const segment = ebmlElement([0x18, 0x53, 0x80, 0x67], Buffer.concat([tracks, cluster]));

  return Buffer.concat([ebmlHeader, segment]);
}

describe("ogg-opus remuxer & Azure audio preparer", () => {
  it("computes standard Ogg CRC-32 deterministically", () => {
    const crc = computeOggCrc32(Buffer.from("OggS"));
    expect(crc).toBeTypeOf("number");
    expect(crc).toBeGreaterThan(0);
    expect(computeOggCrc32(Buffer.from("OggS"))).toBe(crc);
  });

  it("parses Opus TOC frame durations in 48 kHz samples", () => {
    // Config 12 (Hybrid SWB 10ms) -> 0b01100_0_00 = 0x60 -> 480 samples
    expect(getOpusPacketSamples48k(new Uint8Array([0x60, 0x01]))).toBe(480);
    // Config 13 (Hybrid SWB 20ms) -> 0b01101_0_00 = 0x68 -> 960 samples
    expect(getOpusPacketSamples48k(new Uint8Array([0x68, 0x01]))).toBe(960);
    // Config 13 with 2 frames (code 1) -> 1920 samples
    expect(getOpusPacketSamples48k(new Uint8Array([0x69, 0x01]))).toBe(1920);
  });

  it("remuxes a synthetic WebM/Opus stream into valid RFC 7845 Ogg/Opus pages", () => {
    const frame1 = Buffer.from([0x68, 0xaa, 0xbb, 0xcc]); // 20ms Opus packet
    const frame2 = Buffer.from([0x68, 0x11, 0x22, 0x33]);
    const webm = buildSyntheticWebmOpus([frame1, frame2]);

    const ogg = remuxWebmOpusToOggOpus(webm);
    expect(ogg).not.toBeNull();
    expect(ogg!.subarray(0, 4).toString("ascii")).toBe("OggS");
    // Page 0 headerType = 0x02 (BOS) and contains OpusHead
    expect(ogg![5]).toBe(0x02);
    expect(ogg!.includes(Buffer.from("OpusHead", "ascii"))).toBe(true);
    expect(ogg!.includes(Buffer.from("OpusTags", "ascii"))).toBe(true);
    expect(ogg!.includes(frame1)).toBe(true);
    expect(ogg!.includes(frame2)).toBe(true);
  });

  it("prepares WAV, Ogg, WebM/Opus and rejects unsupported MP4 gracefully", () => {
    const wav = wrapPcmAsWav(Buffer.alloc(3200), { sampleRate: 16000 });
    const wavPrepared = prepareAudioForAzureSpeech(wav, "audio/wav");
    expect(wavPrepared).not.toBeNull();
    expect(wavPrepared!.contentType).toBe("audio/wav; codecs=audio/pcm; samplerate=16000");
    expect(wavPrepared!.remuxed).toBe(false);

    const webm = buildSyntheticWebmOpus([Buffer.from([0x68, 0x01, 0x02])]);
    const webmPrepared = prepareAudioForAzureSpeech(webm, "audio/webm;codecs=opus");
    expect(webmPrepared).not.toBeNull();
    expect(webmPrepared!.contentType).toBe("audio/ogg; codecs=opus");
    expect(webmPrepared!.remuxed).toBe(true);

    const mp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    expect(prepareAudioForAzureSpeech(mp4, "audio/mp4")).toBeNull();
  });

  it("chunks >60s WAV recordings into valid <=48s WAV segments for Azure Speech", () => {
    // 100 seconds of 8 kHz 16-bit mono PCM = 1,600,000 bytes
    const longWav = wrapPcmAsWav(Buffer.alloc(1_600_000), { sampleRate: 8000 });
    const chunks = prepareAudioChunksForAzureSpeech(longWav, "audio/wav", 48);
    expect(chunks).not.toBeNull();
    expect(chunks!).toHaveLength(3); // 48s + 48s + 4s
    expect(chunks![0]!.startSec).toBe(0);
    expect(chunks![0]!.endSec).toBe(48);
    expect(chunks![1]!.startSec).toBe(48);
    expect(chunks![1]!.endSec).toBe(96);
    expect(chunks![2]!.durationSec).toBe(4);
    for (const chunk of chunks!) {
      expect(chunk.buffer.subarray(0, 4).toString("ascii")).toBe("RIFF");
    }
  });
});
