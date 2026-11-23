import { AlertTriangle } from "lucide-react";

export function SetupNotice() {
  return (
    <div
      role="status"
      className="mb-5 flex gap-3 rounded-[var(--radius-md)] border border-warning/35 bg-warning-soft p-3.5 text-[13px] leading-5 text-text"
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-warning"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="space-y-1">
        <p className="font-semibold text-text">Connect your Supabase project</p>
        <p className="text-text-muted">
          Add <code className="font-mono text-[12px] text-text">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono text-[12px] text-text">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
          <code className="font-mono text-[12px] text-text">.env.local</code>, then run{" "}
          <code className="font-mono text-[12px] text-text">supabase/migrations/0001_init.sql</code>.
        </p>
      </div>
    </div>
  );
}
