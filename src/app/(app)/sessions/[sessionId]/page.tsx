import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSessionResults } from "@/features/evaluation/queries";
import { SessionResultsClient } from "@/features/evaluation/components/SessionResultsClient";
import { getCurrentUserData } from "@/features/profile/queries";
import { formatDateKeyShort } from "@/lib/date/camp-days";

export const metadata: Metadata = {
  title: "Session Results",
};

interface SessionPageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function SessionResultsPage({ params }: SessionPageProps) {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { sessionId } = await params;
  const bundle = await getSessionResults(sessionId);

  if (!bundle) {
    notFound();
  }

  const formattedDate = formatDateKeyShort(bundle.session.local_date);

  return <SessionResultsClient bundle={bundle} formattedDate={formattedDate} />;
}
