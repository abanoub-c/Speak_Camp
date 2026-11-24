/**
 * Lightweight, zero-dependency WebM/Opus -> Ogg/Opus container remuxer and Azure Speech
 * audio format preparer.
 *
 * Azure Speech REST API v1 accepts `audio/wav` (PCM) and `audio/ogg; codecs=opus`,
 * while Chrome/Edge/Firefox `MediaRecorder` emits `audio/webm;codecs=opus` (Matroska EBML
 * containing identical raw Opus packets). Remuxing WebM/Opus to RFC 7845 Ogg/Opus is
 * lossless, runs in pure TypeScript on Vercel Serverless & Node without ffmpeg, and keeps
 * payload sizes tiny.
 */

import { inspectWavHeader, isWavBuffer } from "./wav";

export interface PreparedAzureAudio {
  buffer: Buffer;
  contentType: string;
  remuxed: boolean;
}

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3] as const;
const OGG_MAGIC = "OggS";

// Standard Ogg CRC-32 lookup table (polynomial 0x04C11DB7, MSB-first, unreflected)
const OGG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) {
      r = (r & 0x80000000) !== 0 ? ((r << 1) ^ 0x04c11db7) >>> 0 : (r << 1) >>> 0;
    }
    table[i] = r >>> 0;
  }
  return table;
})();

export function computeOggCrc32(data: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < data.length; i++) {
    const idx = ((crc >>> 24) ^ (data[i] ?? 0)) & 0xff;
    crc = (((crc << 8) >>> 0) ^ (OGG_CRC_TABLE[idx] ?? 0)) >>> 0;
  }
  return crc >>> 0;
}

/**
 * Computes the number of 48 kHz PCM samples encoded by a single Opus packet
 * by inspecting its RFC 6716 Table-of-Contents (TOC) byte.
 */
export function getOpusPacketSamples48k(packet: Uint8Array): number {
  if (packet.length === 0) return 960; // default 20 ms
  const toc = packet[0] ?? 0;
  const config = toc >>> 3;
  const frameCountCode = toc & 0x03;

  // Frame duration in 48 kHz samples (RFC 6716 §3.1 Table 2)
  let frameSamples = 960; // 20 ms
  if (config < 12) {
    // SILK-only (NB/MB/WB)
    const mod = config & 0x03;
    frameSamples = mod === 0 ? 480 : mod === 1 ? 960 : mod === 2 ? 1920 : 2880;
  } else if (config < 16) {
    // Hybrid (SWB/FB)
    frameSamples = (config & 0x01) === 0 ? 480 : 960;
  } else {
    // CELT-only
    const mod = config & 0x03;
    frameSamples = mod === 0 ? 120 : mod === 1 ? 240 : mod === 2 ? 480 : 960;
  }

  let frameCount = 1;
  if (frameCountCode === 1 || frameCountCode === 2) {
    frameCount = 2;
  } else if (frameCountCode === 3 && packet.length >= 2) {
    frameCount = Math.max(1, (packet[1] ?? 1) & 0x3f);
  }

  return frameSamples * frameCount;
}

function buildDefaultOpusHead(channels = 1, preSkip = 312, inputSampleRate = 48000): Buffer {
  const head = Buffer.alloc(19);
  head.write("OpusHead", 0, "ascii");
  head.writeUInt8(1, 8); // version
  head.writeUInt8(Math.max(1, Math.min(2, channels)), 9);
  head.writeUInt16LE(preSkip, 10);
  head.writeUInt32LE(inputSampleRate, 12);
  head.writeInt16LE(0, 16); // output gain
  head.writeUInt8(0, 18); // channel mapping family
  return head;
}

function buildOpusTags(vendor = "SpeakCamp"): Buffer {
  const vendorBuf = Buffer.from(vendor, "utf8");
  const buf = Buffer.alloc(8 + 4 + vendorBuf.length + 4);
  buf.write("OpusTags", 0, "ascii");
  buf.writeUInt32LE(vendorBuf.length, 8);
  vendorBuf.copy(buf, 12);
  buf.writeUInt32LE(0, 12 + vendorBuf.length); // 0 user comments
  return buf;
}

function buildOggPage(options: {
  headerType: number;
  granulePosition: bigint;
  serialNumber: number;
  sequenceNumber: number;
  packets: readonly Uint8Array[];
}): Buffer {
  const lacing: number[] = [];
  let payloadLength = 0;

  for (const pkt of options.packets) {
    payloadLength += pkt.length;
    let remaining = pkt.length;
    while (remaining >= 255) {
      lacing.push(255);
      remaining -= 255;
    }
    lacing.push(remaining);
  }

  const headerSize = 27 + lacing.length;
  const page = Buffer.alloc(headerSize + payloadLength);

  page.write("OggS", 0, "ascii");
  page.writeUInt8(0, 4); // stream structure version
  page.writeUInt8(options.headerType, 5);
  page.writeBigUInt64LE(options.granulePosition, 6);
  page.writeUInt32LE(options.serialNumber >>> 0, 14);
  page.writeUInt32LE(options.sequenceNumber >>> 0, 18);
  page.writeUInt32LE(0, 22); // CRC placeholder
  page.writeUInt8(lacing.length, 26);

  for (let i = 0; i < lacing.length; i++) {
    page.writeUInt8(lacing[i] ?? 0, 27 + i);
  }

  let offset = headerSize;
  for (const pkt of options.packets) {
    Buffer.from(pkt.buffer, pkt.byteOffset, pkt.byteLength).copy(page, offset);
    offset += pkt.length;
  }

  const crc = computeOggCrc32(page);
  page.writeUInt32LE(crc, 22);
  return page;
}

interface EbmlVint {
  value: number;
  length: number;
  unknownSize: boolean;
}

function readEbmlId(buf: Buffer, offset: number): { id: number; length: number } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset] ?? 0;
  if (first === 0) return null;

  let length = 1;
  let mask = 0x80;
  while (length <= 4 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 4 || offset + length > buf.length) return null;

  let id = 0;
  for (let i = 0; i < length; i++) {
    id = id * 256 + (buf[offset + i] ?? 0);
  }
  return { id, length };
}

function readEbmlSize(buf: Buffer, offset: number): EbmlVint | null {
  if (offset >= buf.length) return null;
  const first = buf[offset] ?? 0;
  if (first === 0) return null;

  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i++) {
    const b = buf[offset + i] ?? 0;
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }

  return { value, length, unknownSize: allOnes };
}

function extractPacketsFromMatroskaBlock(block: Buffer): Uint8Array[] {
  const trackVint = readEbmlSize(block, 0);
  if (!trackVint) return [];

  const headerEnd = trackVint.length + 3; // track VINT + 2-byte timecode + 1-byte flags
  if (headerEnd >= block.length) return [];

  const flags = block[trackVint.length + 2] ?? 0;
  const lacingType = (flags >> 1) & 0x03;

  if (lacingType === 0) {
    // No lacing — single frame
    return [block.subarray(headerEnd)];
  }

  const frameCount = (block[headerEnd] ?? 0) + 1;
  let cursor = headerEnd + 1;

  if (lacingType === 2) {
    // Fixed-size lacing
    const remaining = block.length - cursor;
    if (remaining <= 0 || remaining % frameCount !== 0) {
      return [block.subarray(headerEnd)];
    }
    const frameSize = remaining / frameCount;
    const frames: Uint8Array[] = [];
    for (let i = 0; i < frameCount; i++) {
      frames.push(block.subarray(cursor + i * frameSize, cursor + (i + 1) * frameSize));
    }
    return frames;
  }

  if (lacingType === 1) {
    // Xiph lacing
    const sizes: number[] = [];
    for (let i = 0; i < frameCount - 1; i++) {
      let size = 0;
      while (cursor < block.length) {
        const b = block[cursor++] ?? 0;
        size += b;
        if (b !== 255) break;
      }
      sizes.push(size);
    }
    const frames: Uint8Array[] = [];
    for (const s of sizes) {
      if (cursor + s > block.length) return frames;
      frames.push(block.subarray(cursor, cursor + s));
      cursor += s;
    }
    if (cursor < block.length) {
      frames.push(block.subarray(cursor));
    }
    return frames;
  }

  // EBML lacing (lacingType === 3)
  const sizes: number[] = [];
  let prevSize = 0;
  for (let i = 0; i < frameCount - 1; i++) {
    const v = readEbmlSize(block, cursor);
    if (!v) break;
    cursor += v.length;
    if (i === 0) {
      prevSize = v.value;
    } else {
      const bias = Math.pow(2, 7 * v.length - 1) - 1;
      prevSize = prevSize + (v.value - bias);
    }
    if (prevSize < 0) break;
    sizes.push(prevSize);
  }
  const frames: Uint8Array[] = [];
  for (const s of sizes) {
    if (cursor + s > block.length) return frames;
    frames.push(block.subarray(cursor, cursor + s));
    cursor += s;
  }
  if (cursor < block.length) {
    frames.push(block.subarray(cursor));
  }
  return frames;
}

const CONTAINER_ELEMENT_IDS = new Set<number>([
  0x18538067, // Segment
  0x1654ae6b, // Tracks
  0xae, // TrackEntry
  0xe1, // Audio
  0x1f43b675, // Cluster
  0xa0, // BlockGroup
]);

/**
 * Extracts raw Opus frames (and optional OpusHead CodecPrivate) from a WebM/Opus buffer
 * and wraps them into a standard RFC 7845 Ogg/Opus byte stream.
 * Returns `null` if the input is not a valid WebM/Opus stream.
 */
export function remuxWebmOpusToOggOpus(webm: Buffer): Buffer | null {
  if (
    webm.length < 16 ||
    webm[0] !== EBML_MAGIC[0] ||
    webm[1] !== EBML_MAGIC[1] ||
    webm[2] !== EBML_MAGIC[2] ||
    webm[3] !== EBML_MAGIC[3]
  ) {
    return null;
  }

  let codecId: string | null = null;
  let opusHead: Buffer | null = null;
  let channels = 1;
  const opusPackets: Uint8Array[] = [];

  function walk(start: number, end: number) {
    let pos = start;
    while (pos < end) {
      const idInfo = readEbmlId(webm, pos);
      if (!idInfo) break;
      const sizeInfo = readEbmlSize(webm, pos + idInfo.length);
      if (!sizeInfo) break;

      const dataStart = pos + idInfo.length + sizeInfo.length;
      const dataEnd = sizeInfo.unknownSize ? end : Math.min(end, dataStart + sizeInfo.value);
      if (dataEnd < dataStart) break;

      if (CONTAINER_ELEMENT_IDS.has(idInfo.id)) {
        walk(dataStart, dataEnd);
      } else if (idInfo.id === 0x86) {
        // CodecID
        codecId = webm.subarray(dataStart, dataEnd).toString("ascii").replace(/\0+$/, "");
      } else if (idInfo.id === 0x63a2) {
        // CodecPrivate (OpusHead for A_OPUS)
        const slice = webm.subarray(dataStart, dataEnd);
        if (slice.length >= 19 && slice.subarray(0, 8).toString("ascii") === "OpusHead") {
          opusHead = Buffer.from(slice);
        }
      } else if (idInfo.id === 0x9f) {
        // Channels
        if (dataEnd > dataStart) {
          channels = Math.max(1, webm[dataStart] ?? 1);
        }
      } else if (idInfo.id === 0xa3 || idInfo.id === 0xa1) {
        // SimpleBlock (0xA3) or Block (0xA1)
        const block = webm.subarray(dataStart, dataEnd);
        const frames = extractPacketsFromMatroskaBlock(block);
        for (const frame of frames) {
          if (frame.length > 0) {
            opusPackets.push(frame);
          }
        }
      }

      if (sizeInfo.unknownSize) {
        break;
      }
      pos = dataEnd;
    }
  }

  walk(0, webm.length);

  // Reject non-Opus WebM streams (e.g. Vorbis)
  if (codecId && codecId !== "A_OPUS") {
    return null;
  }

  if (opusPackets.length === 0) {
    return null;
  }

  const headPacket = opusHead ?? buildDefaultOpusHead(channels);
  const preSkip = headPacket.length >= 12 ? headPacket.readUInt16LE(10) : 312;
  const tagsPacket = buildOpusTags("SpeakCamp");
  const serialNumber = 0x5350434d; // "SPCM"

  const pages: Buffer[] = [];
  let seq = 0;

  // Page 0: BOS OpusHead
  pages.push(
    buildOggPage({
      headerType: 0x02,
      granulePosition: BigInt(0),
      serialNumber,
      sequenceNumber: seq++,
      packets: [headPacket],
    }),
  );

  // Page 1: OpusTags
  pages.push(
    buildOggPage({
      headerType: 0x00,
      granulePosition: BigInt(0),
      serialNumber,
      sequenceNumber: seq++,
      packets: [tagsPacket],
    }),
  );

  // Audio pages: batch up to 25 packets (~0.5 s) per page to keep Ogg overhead minimal
  // while respecting the 255-segment Ogg page ceiling.
  let granule = BigInt(preSkip);
  let batch: Uint8Array[] = [];
  let batchSegments = 0;

  function flushBatch(isLast: boolean) {
    if (batch.length === 0) return;
    pages.push(
      buildOggPage({
        headerType: isLast ? 0x04 : 0x00,
        granulePosition: granule,
        serialNumber,
        sequenceNumber: seq++,
        packets: batch,
      }),
    );
    batch = [];
    batchSegments = 0;
  }

  for (let i = 0; i < opusPackets.length; i++) {
    const pkt = opusPackets[i]!;
    const segsNeeded = Math.floor(pkt.length / 255) + 1;
    if (batch.length >= 25 || batchSegments + segsNeeded > 250) {
      flushBatch(false);
    }
    batch.push(pkt);
    batchSegments += segsNeeded;
    granule += BigInt(getOpusPacketSamples48k(pkt));
  }
  flushBatch(true);

  return Buffer.concat(pages);
}

/**
 * Prepares uploaded audio bytes for the Azure Speech Pronunciation Assessment REST API.
 * Supports WAV (PCM), Ogg/Opus, and WebM/Opus (losslessly remuxed to Ogg/Opus).
 * Returns `null` for containers Azure REST v1 does not accept (e.g., MP4/AAC).
 */
export function prepareAudioForAzureSpeech(
  audio: Buffer,
  mimeType: string,
): PreparedAzureAudio | null {
  const baseMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";

  if (isWavBuffer(audio) || baseMime === "audio/wav" || baseMime === "audio/wave") {
    const info = inspectWavHeader(audio);
    const rate = info.sampleRate || 16000;
    return {
      buffer: audio,
      contentType: `audio/wav; codecs=audio/pcm; samplerate=${rate}`,
      remuxed: false,
    };
  }

  if (
    (audio.length >= 4 && audio.subarray(0, 4).toString("ascii") === OGG_MAGIC) ||
    baseMime === "audio/ogg"
  ) {
    return {
      buffer: audio,
      contentType: "audio/ogg; codecs=opus",
      remuxed: false,
    };
  }

  if (
    baseMime === "audio/webm" ||
    (audio.length >= 4 &&
      audio[0] === EBML_MAGIC[0] &&
      audio[1] === EBML_MAGIC[1] &&
      audio[2] === EBML_MAGIC[2] &&
      audio[3] === EBML_MAGIC[3])
  ) {
    const ogg = remuxWebmOpusToOggOpus(audio);
    if (!ogg) return null;
    return {
      buffer: ogg,
      contentType: "audio/ogg; codecs=opus",
      remuxed: true,
    };
  }

  return null;
}
