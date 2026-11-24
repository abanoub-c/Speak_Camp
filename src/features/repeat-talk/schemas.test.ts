import { describe, expect, it } from "vitest";
import {
  clampCustomRoundMinutes,
  findMatchingPatternPreset,
  formatPatternSlash,
  getPatternTotalMinutes,
  patternMinutesToSeconds,
} from "./lib/patterns";
import {
  createCategorySchema,
  createRepeatTalkSessionSchema,
  createTopicSchema,
  repeatTalkPatternSchema,
} from "./schemas";

describe("Repeat Talk schemas & pattern utilities", () => {
  it("validates standard and custom patterns", () => {
    expect(repeatTalkPatternSchema.safeParse([4, 3, 2]).success).toBe(true);
    expect(repeatTalkPatternSchema.safeParse([2, 1.5, 1]).success).toBe(true);
    expect(repeatTalkPatternSchema.safeParse([4, 3, 2, 1]).success).toBe(true);
    expect(repeatTalkPatternSchema.safeParse([3]).success).toBe(false);
    expect(repeatTalkPatternSchema.safeParse([0.2, 1]).success).toBe(false);
    expect(repeatTalkPatternSchema.safeParse([5, 4, 3, 2, 1, 1, 0.5]).success).toBe(false);
  });

  it("validates custom category and topic creation inputs", () => {
    expect(
      createCategorySchema.safeParse({ name: "Startup Pitches", icon: "🚀", color: "ember" }).success,
    ).toBe(true);
    expect(createCategorySchema.safeParse({ name: "   " }).success).toBe(false);

    expect(
      createTopicSchema.safeParse({
        categoryId: "550e8400-e29b-41d4-a716-446655440000",
        prompt: "Pitch your product to an investor in 2 minutes.",
        cefrLevel: "C1",
      }).success,
    ).toBe(true);
    expect(
      createTopicSchema.safeParse({
        categoryId: "not-a-uuid",
        prompt: "Hi",
      }).success,
    ).toBe(false);
  });

  it("validates session creation with prep time & optional camp/retest links", () => {
    const valid = createRepeatTalkSessionSchema.safeParse({
      categoryId: "550e8400-e29b-41d4-a716-446655440000",
      topic: "Describe your favorite trip",
      pattern: [4, 3, 2],
      prepSeconds: 30,
      campId: null,
      retestOfSessionId: null,
    });
    expect(valid.success).toBe(true);

    const invalidPrep = createRepeatTalkSessionSchema.safeParse({
      topic: "Describe your favorite trip",
      pattern: [4, 3, 2],
      prepSeconds: 45,
    });
    expect(invalidPrep.success).toBe(false);
  });

  it("formats and converts pattern durations accurately", () => {
    expect(formatPatternSlash([2, 1.5, 1])).toBe("2 / 1.5 / 1");
    expect(getPatternTotalMinutes([2, 1.5, 1])).toBe(4.5);
    expect(patternMinutesToSeconds(1.5)).toBe(90);
    expect(clampCustomRoundMinutes(2.3)).toBe(2.5);
    expect(findMatchingPatternPreset([4, 3, 2])?.id).toBe("4-3-2");
    expect(findMatchingPatternPreset([5, 3, 1])).toBeNull();
  });
});
