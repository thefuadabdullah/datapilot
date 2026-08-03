"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ImportStepper, useImportId } from "@/components/import/ImportStepper";
import {
  PageHeader,
  Panel,
  Button,
  Stat,
  Alert,
  Badge,
  Select,
} from "@/components/ui/primitives";
import type { DuplicateGroup, DuplicateResolution, ImportPlanSummary, ValidationIssue } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

export default function ValidationPage() {
  const id = useImportId();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<{
    totalRows: number;
    valid: number;
    warnings: number;
    invalid: number;
    issues: ValidationIssue[];
  } | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [plan, setPlan] = useState<ImportPlanSummary | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/imports/${id}/validate`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setValidation(json.validation);
      setDuplicates(json.duplicates);
      setPlan(json.plan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Validation failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const updateGroupResolution = async (groupId: string, resolution: DuplicateResolution) => {
    const next = duplicates.map((g) => (g.id === groupId ? { ...g, resolution } : g));
    setDuplicates(next);
    await fetch(`/api/imports/${id}/validate`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duplicates: next }),
    });
    // refresh plan
    await run();
  };

  const startImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/imports/${id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      window.location.href = `/import/${id}/progress`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start import");
      setBusy(false);
    }
  };

  if (loading && !validation) {
    return <div className="text-sm text-ink-muted">Running validation and duplicate detection…</div>;
  }

  return (
    <div>
      <PageHeader
        title="Validation & duplicates"
        description="Review rejected rows, duplicate groups, and the import plan before processing."
        actions={
          <>
            <Button variant="secondary" onClick={() => void run()} disabled={loading}>
              Re-run validation
            </Button>
            <Button onClick={() => void startImport()} disabled={busy || !plan}>
              Confirm import
            </Button>
          </>
        }
      />
      <ImportStepper importId={id} />

      {error ? (
        <div className="mb-3">
          <Alert title="Validation error">{error}</Alert>
        </div>
      ) : null}

      {validation ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Rows analyzed" value={formatNumber(validation.totalRows)} />
          <Stat label="Valid" value={formatNumber(validation.valid)} />
          <Stat label="Warnings" value={formatNumber(validation.warnings)} />
          <Stat label="Invalid" value={formatNumber(validation.invalid)} />
        </div>
      ) : null}

      {plan ? (
        <Panel title="Import plan" className="mb-4" description="Confirm these estimates before starting background processing.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-[11px] text-ink-faint">Dataset</div>
              <div className="text-sm">{plan.fileName}</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-faint">Ready / Rejected</div>
              <div className="text-sm">
                {formatNumber(plan.ready)} / {formatNumber(plan.rejected)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-ink-faint">Duplicate rows skipped</div>
              <div className="text-sm">{formatNumber(plan.duplicates)}</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-faint">Est. customers / orders</div>
              <div className="text-sm">
                {formatNumber(plan.estimatedCustomers)} / {formatNumber(plan.estimatedOrders)}
              </div>
            </div>
          </div>
        </Panel>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Validation issues" description="Row-level problems with actionable context.">
          {!validation || validation.issues.length === 0 ? (
            <p className="text-sm text-success">No validation issues in the sampled error set.</p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-auto">
              {validation.issues.slice(0, 80).map((issue, idx) => (
                <div key={`${issue.rowIndex}-${issue.field}-${idx}`} className="rounded-md border border-surface-border px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={issue.severity === "error" ? "danger" : "warning"}>
                      {issue.severity}
                    </Badge>
                    <span className="text-xs text-ink-faint">Row {issue.rowIndex}</span>
                    <span className="font-mono text-xs">{issue.field}</span>
                  </div>
                  <div className="mt-1 text-sm">{issue.message}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-ink-faint">
                    Value: {JSON.stringify(issue.value)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Duplicate groups" description="Resolve how duplicate customers should be handled.">
          {duplicates.length === 0 ? (
            <p className="text-sm text-ink-muted">No duplicate groups detected.</p>
          ) : (
            <div className="max-h-96 space-y-3 overflow-auto">
              {duplicates.slice(0, 40).map((g) => (
                <div key={g.id} className="rounded-md border border-surface-border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">{g.reason}</div>
                      <div className="text-xs text-ink-faint">
                        Confidence {Math.round(g.confidence * 100)}% · {g.members.length} records
                      </div>
                    </div>
                    <Select
                      value={g.resolution}
                      onChange={(e) =>
                        void updateGroupResolution(g.id, e.target.value as DuplicateResolution)
                      }
                    >
                      <option value="keep_first">Keep first</option>
                      <option value="keep_latest">Keep latest</option>
                      <option value="skip">Skip all</option>
                      <option value="merge">Merge into first</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    {g.members.map((m) => (
                      <div key={m.rowIndex} className="rounded bg-surface px-2 py-1.5 text-xs">
                        <span className="text-ink-faint">Row {m.rowIndex}</span>{" "}
                        <span className="font-medium">{m.fullName ?? "—"}</span> ·{" "}
                        {m.email ?? "no email"} · {m.phone ?? "no phone"}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-4">
        <Link href={`/import/${id}/mapping`}>
          <Button variant="ghost">Back to mapping</Button>
        </Link>
      </div>
    </div>
  );
}
