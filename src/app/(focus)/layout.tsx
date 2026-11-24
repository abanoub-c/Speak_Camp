import * as React from "react";

export default function FocusLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg text-text">
      <div className="mx-auto flex min-h-screen w-full max-w-[960px] flex-col px-4 py-4 sm:px-6 sm:py-6">
        {children}
      </div>
    </div>
  );
}
