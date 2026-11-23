"use client";

import { Toaster as Sonner, toast, type ToasterProps } from "sonner";
import { useTheme } from "next-themes";

function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  const sonnerTheme = resolvedTheme === "daybreak" ? "light" : "dark";

  return (
    <Sonner
      theme={sonnerTheme}
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            "bg-surface text-text border border-border rounded-[var(--radius-md)] shadow-modal font-sans text-[14px]",
          description: "text-text-muted text-[13px]",
          actionButton: "bg-primary text-primary-fg font-semibold",
          cancelButton: "bg-surface-2 text-text border border-border",
        },
      }}
      {...props}
    />
  );
}

export { Toaster, toast };
