"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Flame, Headphones, Info, Moon, Play, Sparkles, Sun, Tent } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Badge,
  DeltaBadge,
  LevelBadge,
  MetricBadge,
  StatusBadge,
  type CampStatus,
  type CefrLevel,
  type MetricTokenKey,
} from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { PointsChip } from "@/components/gamification/PointsChip";
import { LevelChip } from "@/components/gamification/LevelChip";

const CORE_SWATCHES = [
  { name: "Background", token: "--bg" },
  { name: "Subtle", token: "--bg-subtle" },
  { name: "Surface", token: "--surface" },
  { name: "Surface 2", token: "--surface-2" },
  { name: "Border", token: "--border" },
  { name: "Primary (Ember)", token: "--primary" },
  { name: "Accent (Trail)", token: "--accent" },
  { name: "Warning", token: "--warning" },
  { name: "Danger", token: "--danger" },
  { name: "Info", token: "--info" },
  { name: "Ring Track", token: "--ring-track" },
  { name: "Focus", token: "--focus" },
] as const;

const METRIC_ITEMS: { key: MetricTokenKey; label: string; token: string }[] = [
  { key: "wpm", label: "Words per minute", token: "--m-wpm" },
  { key: "pauses", label: "Long pauses", token: "--m-pauses" },
  { key: "fillers", label: "Filler words", token: "--m-fillers" },
  { key: "comfort", label: "Comfort score", token: "--m-comfort" },
  { key: "grammar", label: "Grammar", token: "--m-grammar" },
  { key: "pron", label: "Pronunciation", token: "--m-pron" },
  { key: "structure", label: "Sentence structure", token: "--m-structure" },
  { key: "shadow", label: "Shadowing minutes", token: "--m-shadow" },
  { key: "lexical", label: "Lexical diversity", token: "--m-lexical" },
];

const CEFR_LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const CAMP_STATUSES: CampStatus[] = [
  "draft",
  "scheduled",
  "active",
  "paused",
  "completed",
  "abandoned",
];

export function DesignShowcase() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const currentTheme = mounted ? (theme ?? "midnight") : "midnight";

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="ember" className="mb-2">
            Dev-only living style guide
          </Badge>
          <h1 className="text-[30px] font-bold leading-9 tracking-tight text-text">
            SpeakCamp Design System
          </h1>
          <p className="mt-1 text-[15px] text-text-muted">
            Campfire at night — token-driven surfaces, semantic accents, typography, and base
            components.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={currentTheme === "midnight" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setTheme("midnight")}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            Midnight
          </Button>
          <Button
            variant={currentTheme === "daybreak" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setTheme("daybreak")}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            Daybreak
          </Button>
        </div>
      </div>

      {/* Color tokens */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle overline>Color Tokens</CardTitle>
            <CardDescription className="mt-1">
              Defined in <code>src/styles/tokens.css</code> and swapped via{" "}
              <code>data-theme</code>.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {CORE_SWATCHES.map((swatch) => (
              <div
                key={swatch.token}
                className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-2.5"
              >
                <div
                  className="h-12 w-full rounded-[var(--radius-sm)] border border-border"
                  style={{ backgroundColor: `var(${swatch.token})` }}
                />
                <div className="mt-2 text-[13px] font-semibold text-text">{swatch.name}</div>
                <div className="font-mono text-[11px] text-text-faint">{swatch.token}</div>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Metric Accents
            </p>
            <div className="flex flex-wrap gap-2">
              {METRIC_ITEMS.map((item) => (
                <MetricBadge key={item.key} metric={item.key} label={item.label} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              CEFR Levels
            </p>
            <div className="flex flex-wrap gap-2">
              {CEFR_LEVELS.map((lvl) => (
                <LevelBadge key={lvl} level={lvl} />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Typography */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle overline>Typography Scale</CardTitle>
            <CardDescription className="mt-1">
              Space Grotesk (display / tabular numbers), Inter (UI / body), JetBrains Mono (timers).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
              <div className="text-[12px] uppercase tracking-[0.06em] text-text-faint">
                display-2xl · 96px
              </div>
              <div className="font-num text-[72px] sm:text-[96px] font-bold leading-none tracking-[-0.03em] text-primary">
                12
              </div>
              <div className="mt-1 text-[13px] text-text-muted">Hero streak numeral</div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
              <div className="text-[12px] uppercase tracking-[0.06em] text-text-faint">
                display-xl · 64px mono
              </div>
              <div className="font-mono text-[48px] sm:text-[64px] font-semibold leading-[1.06] text-text">
                03:42
              </div>
              <div className="mt-1 text-[13px] text-text-muted">Countdown timer</div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
              <div className="text-[12px] uppercase tracking-[0.06em] text-text-faint">
                display-lg · 44px
              </div>
              <div className="font-num text-[44px] font-bold leading-[48px] text-accent">132</div>
              <div className="mt-1 text-[13px] text-text-muted">KPI &amp; chart headline WPM</div>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-[30px] font-bold leading-9">Heading 1 — Page Title (30/36)</p>
            <p className="text-[22px] font-semibold leading-7">Heading 2 — Section Title (22/28)</p>
            <p className="text-[17px] font-semibold leading-6">Heading 3 — Card Title (17/24)</p>
            <p className="text-[15px] leading-6 text-text">
              Body copy (15/24) — SpeakCamp helps you practice speaking deliberately every day.
            </p>
            <p className="text-[13px] font-medium leading-5 text-text-muted">
              Small meta text (13/20) — Monday, 23 November 2026 · Day 9 of 30
            </p>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-faint">
              Caption / Overline (12/16)
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Buttons */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle overline>Buttons</CardTitle>
            <CardDescription className="mt-1">
              Variants, sizes (32px to 56px), icons, and loading spinner state.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">
              <Play className="h-4 w-4" aria-hidden="true" />
              Start practice
            </Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Delete recording</Button>
            <Button
              variant="primary"
              loading={isLoadingDemo}
              onClick={() => {
                setIsLoadingDemo(true);
                setTimeout(() => setIsLoadingDemo(false), 1200);
              }}
            >
              {isLoadingDemo ? "Analyzing..." : "Test loading"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button size="sm">Small (32px)</Button>
            <Button size="md">Medium (40px)</Button>
            <Button size="lg">Large (48px)</Button>
            <Button size="xl">
              <Headphones className="h-5 w-5" aria-hidden="true" />
              XL Practice CTA (56px)
            </Button>
            <Button size="icon" variant="secondary" aria-label="Sample icon button">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Cards & Badges */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card variant="hero" className="lg:col-span-5">
          <CardHeader>
            <CardTitle overline>Hero Card Variant</CardTitle>
            <CardAction>
              <Badge variant="ember">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Ember Glow
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="font-num text-[56px] font-bold leading-none text-primary">12</p>
            <p className="mt-2 text-[14px] text-text-muted">
              Hero cards use <code>--radius-xl</code> and the radial ember glow token.
            </p>
          </CardContent>
          <CardFooter>
            <span className="text-[13px] text-text-muted">48 total practice days</span>
            <DeltaBadge value={14} better="up" />
          </CardFooter>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle overline>Badges &amp; Gamification Chips</CardTitle>
              <CardDescription className="mt-1">
                Camp statuses, direction-aware deltas, and Topbar chips.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {CAMP_STATUSES.map((st) => (
                <StatusBadge key={st} status={st} />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <DeltaBadge value={9} better="up" />
              <DeltaBadge value={-22} better="down" />
              <DeltaBadge value={-8} better="up" />
              <DeltaBadge value={15} better="down" />
              <span className="text-[12px] text-text-faint">
                (Down is green for fillers/pauses)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <PointsChip balance={340} />
              <LevelChip level={4} progress={60} title="Camper" />
              <Badge variant="green">
                <Tent className="h-3.5 w-3.5" aria-hidden="true" />
                Day 9 of 30
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Inputs, Tabs & Interactive Overlays */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle overline>Inputs &amp; Tabs</CardTitle>
              <CardDescription className="mt-1">
                Form controls and segmented range/category switches.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="camp-name-demo" className="text-[13px] font-medium text-text-muted">
                Camp name
              </label>
              <Input id="camp-name-demo" placeholder="Fluency Sprint — 30 days" />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="camp-err-demo" className="text-[13px] font-medium text-danger">
                Validation error state
              </label>
              <Input
                id="camp-err-demo"
                aria-invalid="true"
                defaultValue="Invalid YouTube URL"
              />
            </div>

            <Tabs defaultValue="30d" className="pt-2">
              <TabsList>
                <TabsTrigger value="7d">7D</TabsTrigger>
                <TabsTrigger value="30d">30D</TabsTrigger>
                <TabsTrigger value="camp">Camp</TabsTrigger>
                <TabsTrigger value="all">All</TabsTrigger>
              </TabsList>
              <TabsContent value="7d" className="text-[14px] text-text-muted">
                Showing last 7 days of speaking metrics.
              </TabsContent>
              <TabsContent value="30d" className="text-[14px] text-text-muted">
                Showing last 30 days of speaking metrics.
              </TabsContent>
              <TabsContent value="camp" className="text-[14px] text-text-muted">
                Scoped to the current active camp.
              </TabsContent>
              <TabsContent value="all" className="text-[14px] text-text-muted">
                Showing your complete lifetime history.
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle overline>Overlays, Tooltip, Toast &amp; Skeletons</CardTitle>
              <CardDescription className="mt-1">
                Accessible Radix dialogs, sheets, tooltips, toasts, and loading states.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="secondary" size="sm">
                    Open Dialog
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create your first camp</DialogTitle>
                    <DialogDescription>
                      Pick your daily speaking exercises, duration, and target metrics.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="secondary">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button variant="primary">Continue</Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="secondary" size="sm">
                    Open Sheet
                  </Button>
                </SheetTrigger>
                <SheetContent side="right">
                  <SheetHeader>
                    <SheetTitle>Camp quick summary</SheetTitle>
                    <SheetDescription>
                      Slide-over panel using semantic surface and border tokens.
                    </SheetDescription>
                  </SheetHeader>
                  <p className="text-[14px] text-text-muted">
                    Sheets work from right, left, top, or bottom (mobile drawers).
                  </p>
                  <SheetFooter>
                    <SheetClose asChild>
                      <Button variant="primary">Done</Button>
                    </SheetClose>
                  </SheetFooter>
                </SheetContent>
              </Sheet>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Info className="h-4 w-4" aria-hidden="true" />
                    Hover tooltip
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  WPM = non-filler words divided by trimmed audio minutes.
                </TooltipContent>
              </Tooltip>

              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  toast.success("Session saved!", {
                    description: "+25 points earned toward Level 5.",
                  })
                }
              >
                Trigger Toast
              </Button>
            </div>

            <div className="space-y-2.5 border-t border-border pt-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                Loading Skeletons
              </p>
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
