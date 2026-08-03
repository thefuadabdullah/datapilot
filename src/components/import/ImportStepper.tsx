"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "inspect", label: "Inspect", path: "inspect" },
  { key: "mapping", label: "Map", path: "mapping" },
  { key: "validation", label: "Validate", path: "validation" },
  { key: "progress", label: "Import", path: "progress" },
];

export function ImportStepper({ importId }: { importId: string }) {
  const pathname = usePathname();
  const activeIdx = STEPS.findIndex((s) => pathname.includes(`/${s.path}`));

  return (
    <ol className="mb-5 flex flex-wrap gap-1 rounded-lg border border-surface-border bg-surface-raised p-1">
      {STEPS.map((step, idx) => {
        const active = pathname.includes(`/import/${importId}/${step.path}`);
        const done = activeIdx > idx;
        return (
          <li key={step.key} className="flex-1 min-w-[100px]">
            <Link
              href={`/import/${importId}/${step.path}`}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-xs transition-colors",
                active
                  ? "bg-accent/15 text-ink"
                  : done
                    ? "text-ink-muted hover:bg-surface-overlay"
                    : "text-ink-faint hover:bg-surface-overlay",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold",
                  active
                    ? "bg-accent text-white"
                    : done
                      ? "bg-success/20 text-success"
                      : "bg-surface-overlay text-ink-faint",
                )}
              >
                {idx + 1}
              </span>
              {step.label}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function useImportId() {
  const params = useParams();
  return String(params.id);
}
