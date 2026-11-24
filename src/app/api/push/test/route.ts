import { NextResponse } from "next/server";
import { createAndDeliverNotification } from "@/features/notifications/service";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Supabase is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const result = await createAndDeliverNotification({
    userId: user.id,
    type: "test",
    title: "SpeakCamp Push Test 🔥",
    body: "Your reminders are ready! You'll get gentle nudges at your chosen practice time.",
    link: "/today",
    bypassQuietHours: true,
    metadata: { source: "manual_test" },
  });

  if (!result.created) {
    return NextResponse.json(
      {
        ok: false,
        error:
          result.skippedReason === "insert_error"
            ? "Could not save notification. Make sure migration 0009_notifications_push.sql has been applied."
            : "Could not deliver test notification.",
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    notificationId: result.notificationId,
    push: result.push ?? null,
  });
}
