"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ImportStepper, useImportId } from "@/components/import/ImportStepper";
import {
  PageHeader,
  Panel,
  Button,
  Stat,
  StatusBadge,
  Alert,
  Badge,
} from "@/components/ui/primitives";
import { formatNumber, formatDateTime } from "@/lib/utils";

interface ProgressData {
  import: {
    id: string;
    fileName: string;
    status: string;
    rowCount: number;
    processedRows: number;
    rejectedRows: number;
    customersCreated: number;
    ordersCreated: number;
    errorMessage?: string | null;
    completedAt?: string | null;
  };
  job: {
    id: string;
    status: string;
    total_batches: number;
    completed_batches: number;
    current_batch: number;
    last_error?: string | null;
  } | null;
  batches: Array<{
    id: string;
    batch_index: number;
    status: string;
    processed: number;
    rejected: number;
    start_row: number;
    end_row: number;
  }>;
  events: Array<{ id: string; type: string; message: string; createdAt: string }>;
}

export default function ProgressPage() {
  const id = useImportId();
  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/imports/${id}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        if (alive) setData(json);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Failed to load progress");
      }
    };
    void tick();
    const handle = setInterval(() => void tick(), 800);
    return () => {
      alive = false;
      clearInterval(handle);
    };
  }, [id]);

  if (error) return <Alert title="Progress error">{error}</Alert>;
  if (!data) return <div className="text-sm text-ink-muted">Loading import progress…</div>;

  const imp = data.import;
  const job = data.job;
  const pct =
    imp.rowCount > 0 ? Math.min(100, Math.round((imp.processedRows / imp.rowCount) * 100)) : 0;
  const done = imp.status === "completed" || imp.status === "failed";

  return (
    <div>
      <PageHeader
        title="Import progress"
        description="Background batch processing with observable job state."
        actions={
          <>
            <StatusBadge status={imp.status} />
            {done ? (
              <Link href={`/import/${id}`}>
                <Button>View import detail</Button>
              </Link>
            ) : null}
            {imp.status === "completed" ? (
              <Link href="/customers">
                <Button variant="secondary">Browse customers</Button>
              </Link>
            ) : null}
          </>
        }
      />
      <ImportStepper importId={id} />

      {imp.errorMessage ? (
        <div className="mb-3">
          <Alert title="Import failed">{imp.errorMessage}</Alert>
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Processed"
          value={`${formatNumber(imp.processedRows)} / ${formatNumber(imp.rowCount)}`}
          hint={`${pct}%`}
        />
        <Stat label="Rejected" value={formatNumber(imp.rejectedRows)} />
        <Stat label="Customers created" value={formatNumber(imp.customersCreated)} />
        <Stat label="Orders created" value={formatNumber(imp.ordersCreated)} />
      </div>

      <Panel title="Job status" className="mb-4">
        <div className="mb-3">
          <div className="mb-1 flex items-center justify-between text-xs text-ink-muted">
            <span>
              {job
                ? `Processing batch ${job.current_batch || job.completed_batches} / ${job.total_batches}`
                : "Waiting for job…"}
            </span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-overlay">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        {job ? (
          <div className="flex flex-wrap gap-2 text-xs text-ink-muted">
            <Badge tone="accent">{job.status}</Badge>
            <span>Job {job.id}</span>
            {imp.completedAt ? <span>Completed {formatDateTime(imp.completedAt)}</span> : null}
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Batches">
          <div className="max-h-80 space-y-1 overflow-auto">
            {data.batches.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded border border-surface-border/70 px-3 py-2 text-xs"
              >
                <div>
                  Batch {b.batch_index + 1} · rows {b.start_row}–{b.end_row - 1}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-ink-faint">
                    {b.processed} proc / {b.rejected} rej
                  </span>
                  <StatusBadge status={b.status} />
                </div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Execution events">
          <div className="max-h-80 space-y-2 overflow-auto">
            {data.events.map((e) => (
              <div key={e.id} className="border-b border-surface-border/50 pb-2 text-xs last:border-0">
                <div className="flex gap-2">
                  <Badge>{e.type}</Badge>
                  <span className="text-ink-faint">{formatDateTime(e.createdAt)}</span>
                </div>
                <div className="mt-1 text-ink-muted">{e.message}</div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
