"use client";

import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CampWithDetails } from "@/types/domain";
import { CampCard } from "./CampCard";
import { CampsEmptyState } from "./CampsEmptyState";

export interface CampsListClientProps {
  camps: CampWithDetails[];
  localToday: string;
}

export function CampsListClient({ camps, localToday }: CampsListClientProps) {
  const activeCamps = camps.filter(
    (c) => c.effective_status === "active" || c.effective_status === "paused",
  );
  const scheduledCamps = camps.filter((c) => c.effective_status === "scheduled");
  const completedCamps = camps.filter(
    (c) => c.effective_status === "completed" || c.effective_status === "abandoned",
  );

  const defaultTab =
    activeCamps.length > 0
      ? "active"
      : scheduledCamps.length > 0
        ? "scheduled"
        : completedCamps.length > 0
          ? "completed"
          : "all";

  if (camps.length === 0) {
    return (
      <CampsEmptyState
        title="Pitch your first speaking camp"
        description="Build a 14-day, 30-day, or custom speaking program with Shadowing, Repeat Talk, and your personal fluency goals."
        showCreateCta
      />
    );
  }

  return (
    <Tabs defaultValue={defaultTab} className="w-full">
      <div className="overflow-x-auto pb-1">
        <TabsList aria-label="Filter camps by status">
          <TabsTrigger value="active" className="gap-1.5">
            Active
            <span className="font-num rounded-full bg-surface px-1.5 py-0.5 text-[11px] text-text-muted">
              {activeCamps.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="scheduled" className="gap-1.5">
            Scheduled
            <span className="font-num rounded-full bg-surface px-1.5 py-0.5 text-[11px] text-text-muted">
              {scheduledCamps.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="completed" className="gap-1.5">
            Completed
            <span className="font-num rounded-full bg-surface px-1.5 py-0.5 text-[11px] text-text-muted">
              {completedCamps.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="all" className="gap-1.5">
            All
            <span className="font-num rounded-full bg-surface px-1.5 py-0.5 text-[11px] text-text-muted">
              {camps.length}
            </span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="active" className="mt-5">
        {activeCamps.length === 0 ? (
          <CampsEmptyState
            title="No active camps right now"
            description="Start a new speaking camp or check your scheduled camps to see what starts next."
            showCreateCta
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {activeCamps.map((camp) => (
              <CampCard key={camp.id} camp={camp} localToday={localToday} />
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="scheduled" className="mt-5">
        {scheduledCamps.length === 0 ? (
          <CampsEmptyState
            title="No scheduled camps"
            description="Plan ahead by creating a camp with a future start date — it will activate automatically on day one."
            showCreateCta={false}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {scheduledCamps.map((camp) => (
              <CampCard key={camp.id} camp={camp} localToday={localToday} />
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="completed" className="mt-5">
        {completedCamps.length === 0 ? (
          <CampsEmptyState
            title="No completed camps yet"
            description="Finish an active camp to see it archived here forever alongside its metrics and progress."
            showCreateCta={false}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {completedCamps.map((camp) => (
              <CampCard key={camp.id} camp={camp} localToday={localToday} />
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="all" className="mt-5">
        <div className="grid gap-5 lg:grid-cols-2">
          {camps.map((camp) => (
            <CampCard key={camp.id} camp={camp} localToday={localToday} />
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}
