import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const CHANGED_VALUE = "-mx-1 rounded-sm bg-amber-400/25 px-1 ring-1 ring-amber-500/40";

/** A value, highlighted when a revision changed it. */
export function Marked({ changed, children }: { changed: boolean; children: ReactNode }) {
  if (!changed) return children;
  return (
    <span className={CHANGED_VALUE}>
      {children}
      <span className="sr-only"> (changed)</span>
    </span>
  );
}

interface DetailItemProps {
  label: string;
  changed?: boolean;
  className?: string;
  children: ReactNode;
}

/** A read-only field: its label over its value. */
export function DetailItem({ label, changed = false, className, children }: DetailItemProps) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-1 wrap-break-word">
        <Marked changed={changed}>{children}</Marked>
      </p>
    </div>
  );
}
