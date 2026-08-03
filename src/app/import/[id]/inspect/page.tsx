"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ImportStepper, useImportId } from "@/components/import/ImportStepper";
import {
  PageHeader,
  Panel,
  Button,
  Badge,
  StatusBadge,
  Alert,
  Stat,
} from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/DataTable";
import { formatNumber, formatPercent, formatDateTime } from "@/lib/utils";

interface ImportDetail {
  import: {
    id: string;
    fileName: string;
    status: string;
    rowCount: number;
    columnCount: number;
    detectedFormat: string;
    fileSize: number;
    createdAt: string;
    profile: {
      columns: Array<{
        name: string;
        inferredType: string;
        semanticHint: string;
        nullPercent: number;
        uniqueCount: number;
        sampleValues: string[];
        malformedCount: number;
      }>;
      emptyRowCount: number;
    } | null;
    errorMessage?: string | null;
  };
  previewRows: Array<Record<string, unknown>>;
}

export default function InspectPage() {
  const id = useImportId();
  const [data, setData] = useState<ImportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/imports/${id}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Failed to load import");
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <Alert title="Could not load import">{error}</Alert>;
  if (!data) return <div className="text-sm text-ink-muted">Analyzing dataset…</div>;

  const imp = data.import;
  const columns = imp.profile?.columns ?? [];
  const previewCols =
    columns.length > 0
      ? columns.slice(0, 8).map((c) => ({
          key: c.name,
          header: c.name,
          render: (row: Record<string, unknown>) => (
            <span className="font-mono text-xs">{String(row[c.name] ?? "")}</span>
          ),
        }))
      : Object.keys(data.previewRows[0] ?? {}).map((k) => ({
          key: k,
          header: k,
        }));

  return (
    <div>
      <PageHeader
        title="Dataset inspection"
        description={`${imp.fileName} · inferred characteristics are estimates, not guarantees.`}
        actions={
          <>
            <StatusBadge status={imp.status} />
            <Link href={`/import/${id}/mapping`}>
              <Button>Continue to mapping</Button>
            </Link>
          </>
        }
      />
      <ImportStepper importId={id} />

      {imp.errorMessage ? (
        <div className="mb-4">
          <Alert title="Import error">{imp.errorMessage}</Alert>
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Rows" value={formatNumber(imp.rowCount)} />
        <Stat label="Columns" value={imp.columnCount} />
        <Stat label="Format" value={(imp.detectedFormat || "—").toUpperCase()} />
        <Stat
          label="Uploaded"
          value={formatDateTime(imp.createdAt)}
          hint={`${formatNumber(imp.fileSize)} bytes`}
        />
      </div>

      <Panel
        title="Source field profile"
        description="Inferred types, null rates, uniqueness, and sample values from the uploaded file."
        className="mb-4"
      >
        <div className="overflow-auto rounded-md border border-surface-border">
          <table className="min-w-full text-sm">
            <thead className="bg-surface-overlay text-[11px] uppercase tracking-wide text-ink-faint">
              <tr>
                <th className="px-3 py-2 text-left">Source field</th>
                <th className="px-3 py-2 text-left">Inferred type</th>
                <th className="px-3 py-2 text-left">Semantic hint</th>
                <th className="px-3 py-2 text-right">Null %</th>
                <th className="px-3 py-2 text-right">Unique</th>
                <th className="px-3 py-2 text-right">Malformed</th>
                <th className="px-3 py-2 text-left">Examples</th>
              </tr>
            </thead>
            <tbody>
              {columns.map((col) => (
                <tr key={col.name} className="border-t border-surface-border/70">
                  <td className="px-3 py-2 font-mono text-xs">{col.name}</td>
                  <td className="px-3 py-2">
                    <Badge tone="accent">{col.inferredType}</Badge>
                  </td>
                  <td className="px-3 py-2 text-xs text-ink-muted">{col.semanticHint}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPercent(col.nullPercent)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatNumber(col.uniqueCount)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{col.malformedCount}</td>
                  <td className="px-3 py-2 text-xs text-ink-muted">
                    {col.sampleValues.slice(0, 3).join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Source preview" description="First rows only — large files are not fully rendered.">
        <DataTable columns={previewCols} rows={data.previewRows} empty={<p className="text-sm text-ink-muted">No preview rows.</p>} />
      </Panel>
    </div>
  );
}
