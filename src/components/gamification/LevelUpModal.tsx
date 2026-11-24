"use client";

import * as React from "react";
import Link from "next/link";
import { Award, Coins, Sparkles, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getLevelSummary } from "@/features/gamification/levels";
import type { CelebrationStyle, GamificationRewardSummary } from "@/types/domain";
import { BadgeMedal } from "./BadgeMedal";

export interface LevelUpModalProps {
  open: boolean;
  reward: GamificationRewardSummary | null;
  celebrationStyle?: CelebrationStyle | null;
  onClose: () => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  rotation: number;
  vRot: number;
  glow: boolean;
}

/**
 * Lightweight, zero-dependency, `prefers-reduced-motion`-safe celebratory Canvas confetti burst.
 * Reads live CSS token colors from `document.documentElement` so it matches any equipped skin!
 */
function ConfettiCanvas({
  active,
  fireflies,
}: {
  active: boolean;
  fireflies: boolean;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    if (!active) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const palette = fireflies
      ? [
          styles.getPropertyValue("--warning").trim() || "#ffc24b",
          styles.getPropertyValue("--primary").trim() || "#ff7a45",
          styles.getPropertyValue("--accent").trim() || "#3ddc97",
        ]
      : [
          styles.getPropertyValue("--primary").trim() || "#ff7a45",
          styles.getPropertyValue("--accent").trim() || "#3ddc97",
          styles.getPropertyValue("--warning").trim() || "#ffc24b",
          styles.getPropertyValue("--info").trim() || "#5aa9ff",
          styles.getPropertyValue("--m-comfort").trim() || "#ff7eb6",
        ];

    const width = (canvas.width = canvas.offsetWidth || 460);
    const height = (canvas.height = canvas.offsetHeight || 280);

    const count = fireflies ? 44 : 56;
    const particles: ConfettiParticle[] = Array.from({ length: count }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.4;
      const speed = 2.2 + Math.random() * 4.5;
      return {
        x: width / 2,
        y: height * 0.36,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.4,
        size: fireflies ? 3.5 + Math.random() * 4 : 4 + Math.random() * 5,
        color: palette[idx % palette.length]!,
        alpha: 1,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        glow: fireflies,
      };
    });

    let rafId = 0;
    const start = performance.now();

    function frame(now: number) {
      if (!ctx) return;
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);

      let anyVisible = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += fireflies ? 0.05 : 0.12;
        p.vx *= 0.985;
        p.rotation += p.vRot;
        p.alpha = Math.max(0, 1 - elapsed / 2400);

        if (p.alpha <= 0.02) continue;
        anyVisible = true;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.glow) {
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
        }
        ctx.restore();
      }

      if (anyVisible && elapsed < 2500) {
        rafId = window.requestAnimationFrame(frame);
      }
    }

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, fireflies]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

export function LevelUpModal({
  open,
  reward,
  celebrationStyle = null,
  onClose,
}: LevelUpModalProps) {
  if (!reward) return null;

  const summary = getLevelSummary(reward.newLifetimePoints);
  const fireflies = celebrationStyle === "fireflies";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="relative overflow-hidden sm:max-w-[460px]">
        <ConfettiCanvas active={open} fireflies={fireflies} />

        <DialogHeader className="relative z-10 items-center text-center">
          <div className="mx-auto mb-2 grid h-20 w-20 place-items-center rounded-full border-2 border-primary bg-primary-soft text-primary shadow-card">
            <div className="text-center">
              <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-primary">
                Level
              </div>
              <div className="font-num text-[34px] font-bold leading-none text-primary">
                {reward.newLevel}
              </div>
            </div>
          </div>

          <BadgeMedal
            label={reward.newLevelTitle}
            sublabel={`Lv ${reward.previousLevel} → ${reward.newLevel}`}
            icon={fireflies ? "sparkles" : "award"}
            tone="ember"
          />

          <DialogTitle className="mt-2 font-display text-[24px] font-bold text-text">
            Level Up! Welcome to Level {reward.newLevel}
          </DialogTitle>
          <DialogDescription className="text-[14px] text-text-muted">
            {summary.tagline}. Keep the campfire burning!
          </DialogDescription>
        </DialogHeader>

        {/* Earned points breakdown */}
        <div className="relative z-10 space-y-3 py-2">
          {reward.breakdown.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
              <div className="mb-2 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                <span>Rewards earned</span>
                <span className="inline-flex items-center gap-1 font-num text-warning">
                  <Coins className="h-3.5 w-3.5" aria-hidden="true" />+
                  {reward.totalPointsAwarded} pts
                </span>
              </div>
              <ul className="space-y-1.5 text-[13px]">
                {reward.breakdown.map((item, idx) => (
                  <li key={`${item.reason}-${idx}`} className="flex items-center justify-between gap-2">
                    <span className="truncate text-text-muted">
                      {item.label}
                      {item.doubled && (
                        <span className="ml-1.5 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold text-warning">
                          2×
                        </span>
                      )}
                    </span>
                    <span className="font-num font-semibold text-accent">+{item.amount}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Next level progress */}
          <div className="rounded-[var(--radius-md)] border border-border bg-surface-2 px-3.5 py-3">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Next: Level {summary.nextLevel} ({summary.nextTitle})
              </span>
              <span className="font-num text-text-muted">
                {summary.pointsRemaining} pts to go
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ring-track">
              <div
                className="h-full rounded-full bg-accent transition-all duration-500"
                style={{ width: `${summary.progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <DialogFooter className="relative z-10 flex-col gap-2 sm:flex-row sm:justify-between">
          <Button variant="outline" size="md" asChild onClick={onClose}>
            <Link href="/shop">
              <Store className="h-4 w-4" aria-hidden="true" />
              Visit Shop ({reward.newBalance} pts)
            </Link>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={onClose}
            iconLeft={<Award className="h-4 w-4" aria-hidden="true" />}
          >
            Keep speaking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
