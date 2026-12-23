import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A small outlined label beside a name, e.g. "Inactive". */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-md border px-1.5 py-0.5 font-normal text-muted-foreground text-xs",
        className,
      )}
    >
      {children}
    </span>
  );
}
