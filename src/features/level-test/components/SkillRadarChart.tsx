"use client";

import * as React from "react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { Card } from "@/components/ui/card";
import { CEFR_BAND_MAP, type SkillPillarScore } from "@/lib/metrics/cefr-scoring";
import type { CefrLevel } from "@/types/domain";

export interface SkillRadarChartProps {
  skills: readonly SkillPillarScore[];
  cefrLevel: CefrLevel;
  nextCefrLevel: Exclude<CefrLevel, "A1"> | null;
}

const SHORT_NAMES: Record<string, string> = {
  fluency: "Fluency",
  pronunciation: "Pronunciation",
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  coherence: "Coherence",
  listening: "Listening",
};

export function SkillRadarChart({ skills, cefrLevel, nextCefrLevel }: SkillRadarChartProps) {
  const currentFloor = CEFR_BAND_MAP[cefrLevel].minScore;
  const nextTarget = nextCefrLevel ? CEFR_BAND_MAP[nextCefrLevel].minScore : 95;

  const data = skills.map((s) => ({
    skill: SHORT_NAMES[s.key] ?? s.label,
    you: Math.round(s.score),
    currentTarget: currentFloor,
    nextTarget,
  }));

  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-[17px] font-bold text-text">
            6-Skill Speaking Profile
          </h3>
          <p className="text-[13px] text-text-muted">
            Your scores vs. {cefrLevel} standard ({currentFloor}+)
            {nextCefrLevel ? ` and ${nextCefrLevel} target (${nextTarget}+)` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden="true" />
            You
          </span>
          {nextCefrLevel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" />
              {nextCefrLevel} Target ({nextTarget})
            </span>
          )}
        </div>
      </div>

      <div className="h-[270px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart cx="50%" cy="50%" outerRadius="74%" data={data}>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis
              dataKey="skill"
              tick={{ fill: "var(--text-muted)", fontSize: 12, fontWeight: 500 }}
            />
            <PolarRadiusAxis
              angle={30}
              domain={[0, 100]}
              tick={{ fill: "var(--text-faint)", fontSize: 10 }}
              tickCount={5}
            />
            {nextCefrLevel && (
              <Radar
                name={`${nextCefrLevel} Target`}
                dataKey="nextTarget"
                stroke="var(--accent)"
                fill="var(--accent)"
                fillOpacity={0.07}
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
            )}
            <Radar
              name="Your Score"
              dataKey="you"
              stroke="var(--primary)"
              fill="var(--primary)"
              fillOpacity={0.28}
              strokeWidth={2.2}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: "12px",
                color: "var(--text)",
                fontSize: "12.5px",
              }}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
