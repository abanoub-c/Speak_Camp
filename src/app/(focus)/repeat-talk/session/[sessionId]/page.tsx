import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserData } from "@/features/profile/queries";
import { RepeatTalkSessionClient } from "@/features/repeat-talk/components/RepeatTalkSessionClient";
import { getRepeatTalkSessionForFocus } from "@/features/repeat-talk/queries";
import type { AiProviderMode } from "@/types/domain";

export const metadata: Metadata = {
  title: "Repeat Talk Session",
};

interface FocusSessionPageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ prep?: string; provider?: string }>;
}

export default async function RepeatTalkFocusSessionPage({
  params,
  searchParams,
}: FocusSessionPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const [{ sessionId }, { prep, provider }] = await Promise.all([params, searchParams]);
  const bundle = await getRepeatTalkSessionForFocus(sessionId);

  if (!bundle) {
    notFound();
  }

  // If the session is already completely done, redirect directly to its results page.
  if (bundle.session.status === "done") {
    redirect(`/sessions/${bundle.session.id}`);
  }

  const parsedPrep = Number(prep);
  const initialPrepSeconds =
    parsedPrep === 0 || parsedPrep === 30 || parsedPrep === 60 ? parsedPrep : 30;
  const initialProviderMode: AiProviderMode | undefined =
    provider === "auto" || provider === "gemini" || provider === "groq" ? provider : undefined;

  return (
    <RepeatTalkSessionClient
      bundle={bundle}
      initialPrepSeconds={initialPrepSeconds}
      initialProviderMode={initialProviderMode}
    />
  );
}
