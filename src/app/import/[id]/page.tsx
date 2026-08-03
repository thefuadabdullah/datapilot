"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  PageHeader,
  Panel,
  Button,
  Stat,
  StatusBadge,
  Alert,
  Badge,
} from "@/components/ui/primitives";
import { formatNumber, formatDateTime, formatPercent } from "@/lib/utils";

export default function ImportDetailPage() {
  const params = useParams();
  const id = String(params.id);
  const [data, setData] = useState<{
    import: {
      id: string;
      fileName: string;
      status: string;
      rowCount: number;
      processedRows: number;
      validRows: number;
      rejectedRows: number;
      duplicateRows: number;
      customersCreated: number;
      ordersCreated: number;
      detectedFormat: string;
      createdAt: string;
      completedAt?: string | null;
      errorMessage?: string | null;
      mappings: Array<{ sourceField: string; targetField: string | null; transforms: string[] }> | null;
      plan: Record<string, unknown> | null;
      profile: { columns: Array<{ name: string }> } | null;
    };
    rejected: Array<{
      id: string;
      row_index: number;
      raw_json: string;
      transformed_json: string | null;
      errors_json: string;
    }>;
    events: Array<{ id: string; type: string; message: string; createdAt: string }>;
    job: { status: string; total_batches: number; completed_batches: number } | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/imports/${id}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const exportRejected = () => {
    if (!data) return;
    const payload = data.rejected.map((r) => ({
      rowIndex: r.row_index,
      raw: JSON.parse(r.raw_json),
      transformed: r.transformed_json ? JSON.parse(r.transformed_json) : null,
      errors: JSON.parse(r.errors_json),
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.import.fileName}-rejected.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <Alert title="Error">{error}</Alert>;
  if (!data) return <div className="text-sm text-ink-muted">Loading import detail…</div>;

  const imp = data.import;
  const validRate = imp.rowCount > 0 ? imp.validRows / imp.rowCount : 0;

  return (
    <div>
      <PageHeader
        title={imp.fileName}
        description="Import detail — mappings, validation outcomes, rejected rows, and execution events."
        actions={
          <>
            <StatusBadge status={imp.status} />
            <Link href={`/import/${id}/inspect`}>
              <Button variant="secondary">Open pipeline</Button>
            </Link>
            {imp.status === "completed" ? (
              <Link href="/customers">
                <Button>Open workspace</Button>
              </Link>
            ) : null}
          </>
        }
      />

      {imp.errorMessage ? (
        <div className="mb-3">
          <Alert title="Failure">{imp.errorMessage}</Alert>
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Rows" value={formatNumber(imp.rowCount)} hint={imp.detectedFormat?.toUpperCase()} />
        <Stat label="Valid rate" value={formatPercent(validRate)} />
        <Stat label="Rejected" value={formatNumber(imp.rejectedRows)} />
        <Stat
          label="Created"
          value={`${formatNumber(imp.customersCreated)} cust / ${formatNumber(imp.ordersCreated)} ord`}
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Mapping configuration">
          {!imp.mappings?.length ? (
            <p className="text-sm text-ink-muted">No mappings saved.</p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-auto text-xs">
              {imp.mappings
                .filter((m) => m.targetField)
                .map((m) => (
                  <div key={m.sourceField} className="flex justify-between gap-2 border-b border-surface-border/50 py-1.5">
                    <span className="font-mono">{m.sourceField}</span>
                    <span className="text-ink-muted">
                      → {m.targetField}
                      <span className="text-ink-faint"> · {m.transforms.join(" → ")}</span>
                    </span>
                  </div>
                ))}
            </div>
          )}
        </Panel>
        <Panel title="Timeline">
          <div className="text-xs text-ink-muted">
            <div>Created: {formatDateTime(imp.createdAt)}</div>
            <div>Completed: {formatDateTime(imp.completedAt)}</div>
            <div>
              Job: {data.job ? `${data.job.status} (${data.job.completed_batches}/${data.job.total_batches} batches)` : "—"}
            </div>
            <div className="mt-2">Duplicates flagged: {formatNumber(imp.duplicateRows)}</div>
          </div>
        </Panel>
      </div>

      <Panel
        title="Rejected records"
        description="Inspect raw values, transformed output, and validation errors."
        actions={
          data.rejected.length > 0 ? (
            <Button variant="secondary" onClick={exportRejected}>
              Export JSON
            </Button>
          ) : null
        }
        className="mb-4"
      >
        {data.rejected.length === 0 ? (
          <p className="text-sm text-ink-muted">No rejected records.</p>
        ) : (
          <div className="max-h-96 space-y-2 overflow-auto">
            {data.rejected.map((r) => {
              const errors = JSON.parse(r.errors_json) as Array<{ message: string; field: string }>;
              return (
                <div key={r.id} className="rounded-md border border-surface-border p-3 text-xs">
                  <div className="mb-1 flex gap-2">
                    <Badge tone="danger">Row {r.row_index}</Badge>
                    {errors.map((e, i) => (
                      <span key={i} className="text-danger">
                        {e.field}: {e.message}
                      </span>
                    ))}
                  </div>
                  <pre className="overflow-auto rounded bg-surface p-2 font-mono text-[11px] text-ink-muted">
                    {r.raw_json}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel title="Audit events">
        <div className="space-y-2">
          {data.events.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 border-b border-surface-border/40 pb-2 text-xs last:border-0">
              <Badge>{e.type}</Badge>
              <span className="text-ink-muted">{e.message}</span>
              <span className="text-ink-faint">{formatDateTime(e.createdAt)}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
