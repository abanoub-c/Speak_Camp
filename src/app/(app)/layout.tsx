import * as React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { getCurrentUserData } from "@/features/profile/queries";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const userData = await getCurrentUserData();
  return <AppShell user={userData?.shellUser ?? null}>{children}</AppShell>;
}
