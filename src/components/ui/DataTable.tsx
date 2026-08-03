"use client";

import { cn } from "@/lib/utils";

export function DataTable({
  columns,
  rows,
  empty,
  onRowClick,
}: {
  columns: Array<{ key: string; header: string; className?: string; render?: (row: Record<string, unknown>) => React.ReactNode }>;
  rows: Array<Record<string, unknown>>;
  empty?: React.ReactNode;
  onRowClick?: (row: Record<string, unknown>) => void;
}) {
  if (rows.length === 0) {
    return <>{empty}</>;
  }

  return (
    <div className="overflow-auto rounded-md border border-surface-border">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-surface-overlay">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={cn(
                  "border-b border-surface-border px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint",
                  col.className,
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={String(row.id ?? idx)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                "border-b border-surface-border/70 last:border-0",
                onRowClick && "cursor-pointer hover:bg-surface-overlay/60",
              )}
            >
              {columns.map((col) => (
                <td key={col.key} className={cn("px-3 py-2 align-middle text-ink", col.className)}>
                  {col.render ? col.render(row) : String(row[col.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-ink-muted">
      <span>
        {total === 0 ? "0 results" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
      </span>
      <div className="flex gap-1">
        <button
          className="rounded border border-surface-border px-2 py-1 disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Prev
        </button>
        <button
          className="rounded border border-surface-border px-2 py-1 disabled:opacity-40"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
