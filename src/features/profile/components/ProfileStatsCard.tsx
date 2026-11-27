import Link from "next/link";
import { CalendarCheck, Clock, Coins, Flame, Shield, ShieldCheck, Star } from "lucide-react";
import { BadgeMedal } from "@/components/gamification/BadgeMedal";
import { LevelBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getAvatarFrameClass, PROFILE_BADGE_META } from "@/features/gamification/shop";
import { cn } from "@/lib/utils";
import {
  getInitials,
  getLevelTitle,
  type AvatarFrameStyle,
  type Profile,
  type ProfileBadgeStyle,
  type UserStats,
} from "@/types/domain";

export interface ProfileStatsCardProps {
  profile: Profile;
  stats: UserStats;
  email: string | null;
  equippedAvatarFrame?: AvatarFrameStyle | null;
  equippedProfileBadge?: ProfileBadgeStyle | null;
}

export function ProfileStatsCard({
  profile,
  stats,
  email,
  equippedAvatarFrame = null,
  equippedProfileBadge = null,
}: ProfileStatsCardProps) {
  const initials = getInitials(profile.display_name, email);
  const totalMinutes = Math.round(stats.total_practice_seconds / 60);
  const levelTitle = getLevelTitle(stats.level);
  const badgeMeta = equippedProfileBadge ? PROFILE_BADGE_META[equippedProfileBadge] : null;

  const summaryItems = [
    {
      label: `Level · ${levelTitle}`,
      value: String(stats.level),
      icon: Star,
      accentClass: "text-primary",
    },
    {
      label: "Lifetime points",
      value: stats.lifetime_points.toLocaleString(),
      icon: Coins,
      accentClass: "text-warning",
    },
    {
      label: "Longest streak",
      value: `${stats.longest_streak}d`,
      icon: Flame,
      accentClass: "text-primary",
    },
    {
      label: "Total practice days",
      value: String(stats.total_practice_days),
      icon: CalendarCheck,
      accentClass: "text-accent",
    },
    {
      label: "Total minutes",
      value: totalMinutes.toLocaleString(),
      icon: Clock,
      accentClass: "text-info",
    },
  ];

  return (
    <Card variant="hero">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className={cn(
              "grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-avatar-gradient font-display text-[22px] font-bold text-text",
              getAvatarFrameClass(equippedAvatarFrame),
            )}
          >
            {profile.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatar_url}
                alt={profile.display_name || "Profile avatar"}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-[22px] font-bold leading-tight text-text">
                {profile.display_name || "Camper"}
              </h2>
              <LevelBadge level={profile.cefr_level} />
              {profile.verified_cefr_level && profile.verified_cefr_score != null ? (
                <Link
                  href="/level-test"
                  className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent transition-opacity hover:opacity-85"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified {profile.verified_cefr_level} · {Math.round(profile.verified_cefr_score)}/100
                </Link>
              ) : (
                <Link
                  href="/level-test"
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11.5px] font-medium text-text-muted transition-colors hover:border-primary hover:text-primary"
                >
                  Verify level →
                </Link>
              )}
              {badgeMeta && (
                <BadgeMedal
                  label={badgeMeta.label}
                  icon={equippedProfileBadge === "fluency-spark" ? "sparkles" : "flame"}
                  tone={badgeMeta.variant === "ember" ? "ember" : "info"}
                  size="sm"
                />
              )}
              {stats.streak_freezes > 0 && (
                <BadgeMedal
                  label={`${stats.streak_freezes} Freeze${stats.streak_freezes === 1 ? "" : "s"}`}
                  icon="shield"
                  tone="info"
                  size="sm"
                />
              )}
            </div>
            {email && <p className="truncate text-[13px] text-text-muted">{email}</p>}
            <p className="text-[12px] text-text-faint">
              Timezone: <span className="font-mono text-text-muted">{profile.timezone}</span>
              {stats.streak_freezes > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-info">
                  <Shield className="h-3 w-3" aria-hidden="true" />
                  Streak protected
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border pt-5 sm:grid-cols-3 lg:grid-cols-5">
        {summaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5"
            >
              <Icon className={`h-4 w-4 ${item.accentClass}`} strokeWidth={1.75} aria-hidden="true" />
              <div className="mt-2 font-num text-[26px] font-bold leading-none text-text">
                {item.value}
              </div>
              <div className="mt-1 text-[12px] text-text-muted">{item.label}</div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
