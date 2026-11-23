import * as React from "react";
import Link from "next/link";
import { Tent } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-bg text-text">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[320px] bg-hero-glow opacity-80"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-[1040px] items-center justify-between px-4 py-5 sm:px-8">
        <Link href="/login" className="inline-flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-brand-gradient text-primary-fg">
            <Tent className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </div>
          <span className="font-display text-[18px] font-bold tracking-tight text-text">
            SpeakCamp
          </span>
        </Link>

        <div className="w-auto">
          <ThemeToggle className="w-auto px-3 py-1.5 text-[13px]" />
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4 sm:px-6">
        {children}
      </main>
    </div>
  );
}
