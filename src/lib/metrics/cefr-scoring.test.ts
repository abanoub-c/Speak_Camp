import { describe, expect, it } from "vitest";
import {
  computeLevelTestResult,
  mapScoreToWorldEquivalents,
  resolveCefrPlacement,
  scoreFillersForCefr,
  scoreLongPausesForCefr,
  scoreWpmForCefr,
  type LevelTestEvidenceInput,
} from "./cefr-scoring";

describe("resolveCefrPlacement", () => {
  it("maps 74/100 cleanly to High B2 (B2+), 70% through B2, 6 pts away from C1", () => {
    const placement = resolveCefrPlacement(74);
    expect(placement.cefrLevel).toBe("B2");
    expect(placement.subLevel).toBe("B2+");
    expect(placement.tierLabel).toBe("High");
    expect(placement.bandProgressPct).toBe(70);
    expect(placement.pointsToNextLevel).toBe(6);
    expect(placement.nextCefrLevel).toBe("C1");
  });

  it("handles exact boundary values across all 6 CEFR bands", () => {
    expect(resolveCefrPlacement(0).cefrLevel).toBe("A1");
    expect(resolveCefrPlacement(19.9).cefrLevel).toBe("A1");
    expect(resolveCefrPlacement(20).cefrLevel).toBe("A2");
    expect(resolveCefrPlacement(40).cefrLevel).toBe("B1");
    expect(resolveCefrPlacement(60).cefrLevel).toBe("B2");
    expect(resolveCefrPlacement(80).cefrLevel).toBe("C1");
    expect(resolveCefrPlacement(93).cefrLevel).toBe("C2");
    expect(resolveCefrPlacement(100)).toMatchObject({
      cefrLevel: "C2",
      subLevel: "C2+",
      bandProgressPct: 100,
      pointsToNextLevel: 0,
      nextCefrLevel: null,
    });
  });

  it("clamps out-of-range scores safely", () => {
    expect(resolveCefrPlacement(-15).score).toBe(0);
    expect(resolveCefrPlacement(140).score).toBe(100);
  });
});

describe("mapScoreToWorldEquivalents", () => {
  it("maps High B2 (74) to IELTS ~6.5, TOEFL ~23, GSE ~70+", () => {
    const eq = mapScoreToWorldEquivalents(74);
    expect(eq.cefr).toBe("B2");
    expect(eq.cefrSubLevel).toBe("B2+");
    expect(eq.ielts).toBe(6.5);
    expect(eq.toefl).toBeGreaterThanOrEqual(22);
    expect(eq.toefl).toBeLessThanOrEqual(24);
    expect(eq.gse).toBeGreaterThanOrEqual(68);
    expect(eq.gse).toBeLessThanOrEqual(74);
    expect(eq.cambridge).toBeGreaterThanOrEqual(170);
    expect(eq.cambridge).toBeLessThanOrEqual(178);
  });

  it("maps C2 mastery (98) to top IELTS/TOEFL/GSE/Cambridge bounds", () => {
    const eq = mapScoreToWorldEquivalents(98);
    expect(eq.cefr).toBe("C2");
    expect(eq.ielts).toBe(9.0);
    expect(eq.toefl).toBe(30);
    expect(eq.gse).toBeGreaterThanOrEqual(88);
    expect(eq.cambridge).toBeGreaterThanOrEqual(220);
  });
});

describe("metric curves", () => {
  it("rewards fluent WPM and softly penalizes extreme rushing", () => {
    expect(scoreWpmForCefr(75)).toBe(20);
    expect(scoreWpmForCefr(120)).toBe(60);
    expect(scoreWpmForCefr(145)).toBe(80);
    expect(scoreWpmForCefr(165)).toBe(93);
    expect(scoreWpmForCefr(240)).toBeLessThan(scoreWpmForCefr(175));
  });

  it("scores fewer long pauses and fewer fillers higher", () => {
    expect(scoreLongPausesForCefr(0.2)).toBeGreaterThan(scoreLongPausesForCefr(3.5));
    expect(scoreFillersForCefr(0.5)).toBeGreaterThan(scoreFillersForCefr(6.0));
  });
});

describe("computeLevelTestResult", () => {
  it("places a strong upper-intermediate speaker in B2 close to C1", () => {
    const input: LevelTestEvidenceInput = {
      spontaneous: {
        wpm: 138,
        longPausesPerMin: 1.4,
        fillersPerMin: 1.9,
        mlr: 10.5,
        phonationRatio: 76,
        repairsPerMin: 1.8,
        grammarScore: 81,
        errorFreeClauseRatio: 78,
        structureScore: 76,
        complexSentenceRatio: 36,
        pronScore: 82,
        pronAccuracy: 83,
        pronProsody: 79,
        lexicalDiversity: 70,
        vocabLevel: 25,
        coherenceScore: 79,
        linkersPerMin: 3.6,
        aiLexicalScore: 76,
        aiTaskCompletionScore: 82,
        totalWords: 260,
      },
      readAloud: {
        pronScore: 84,
        pronAccuracy: 85,
        pronProsody: 80,
        wordAccuracy: 94,
        completeness: 96,
      },
      listenRepeat: {
        overallAccuracy: 84,
        b2PlusAccuracy: 78,
        pronScore: 83,
        completedCount: 4,
      },
      quickFire: {
        relevanceScore: 84,
        completedCount: 3,
      },
      listenSummarize: {
        contentRetentionScore: 80,
        paraphraseScore: 76,
        coherenceScore: 80,
      },
    };

    const result = computeLevelTestResult(input);
    expect(result.placement.cefrLevel).toBe("B2");
    expect(result.overallScore).toBeGreaterThanOrEqual(70);
    expect(result.overallScore).toBeLessThan(80);
    expect(result.placement.nextCefrLevel).toBe("C1");
    expect(result.placement.pointsToNextLevel).toBeGreaterThan(0);
    expect(result.skillList).toHaveLength(6);
    expect(result.metricBenchmarks).toHaveLength(10);
    expect(result.recommendedCampMetrics.length).toBeGreaterThan(0);
  });

  it("applies the Weakest-Link Guardrail when one core skill lags far behind", () => {
    const input: LevelTestEvidenceInput = {
      spontaneous: {
        wpm: 162,
        longPausesPerMin: 0.4,
        fillersPerMin: 0.6,
        mlr: 15,
        phonationRatio: 85,
        repairsPerMin: 0.5,
        // Grammar is very weak (A2 level) despite C1 fluency/pronunciation
        grammarScore: 44,
        errorFreeClauseRatio: 38,
        structureScore: 36,
        complexSentenceRatio: 8,
        pronScore: 91,
        pronAccuracy: 92,
        pronProsody: 89,
        lexicalDiversity: 78,
        vocabLevel: 34,
        coherenceScore: 86,
        linkersPerMin: 5,
        aiLexicalScore: 85,
        aiTaskCompletionScore: 88,
        totalWords: 300,
      },
      readAloud: {
        pronScore: 92,
        pronAccuracy: 93,
        pronProsody: 90,
        wordAccuracy: 98,
        completeness: 99,
      },
      listenRepeat: {
        overallAccuracy: 88,
        b2PlusAccuracy: 52,
        pronScore: 90,
        completedCount: 4,
      },
    };

    const result = computeLevelTestResult(input);
    expect(result.guardrailApplied).toBe(true);
    expect(result.bottleneckSkillKey).toBe("grammar");
    expect(result.skills.grammar.isBottleneck).toBe(true);
    expect(result.overallScore).toBeLessThan(result.rawWeightedScore);
    expect(result.overallScore).toBeLessThanOrEqual(result.skills.grammar.score + 14.1);
  });

  it("caps very short responses so 10 fluent words cannot score C1", () => {
    const input: LevelTestEvidenceInput = {
      spontaneous: {
        wpm: 155,
        longPausesPerMin: 0,
        fillersPerMin: 0,
        mlr: 10,
        phonationRatio: 90,
        repairsPerMin: 0,
        grammarScore: 100,
        errorFreeClauseRatio: 100,
        structureScore: 85,
        complexSentenceRatio: 50,
        pronScore: 90,
        pronAccuracy: 90,
        pronProsody: 90,
        lexicalDiversity: 90,
        vocabLevel: 40,
        coherenceScore: 85,
        linkersPerMin: 4,
        totalWords: 12,
      },
    };

    const result = computeLevelTestResult(input);
    expect(result.overallScore).toBeLessThanOrEqual(55);
  });
});
