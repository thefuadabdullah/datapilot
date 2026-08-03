"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileSpreadsheet, Loader2 } from "lucide-react";
import { PageHeader, Panel, Button, Alert } from "@/components/ui/primitives";
import { cn, formatNumber } from "@/lib/utils";

export default function ImportPage() {
  const router = useRouter();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploadFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      setStatus("Uploading file…");
      try {
        const form = new FormData();
        form.append("file", file);
        setStatus("Parsing and profiling dataset…");
        const res = await fetch("/api/imports/upload", { method: "POST", body: form });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Upload failed");
        setStatus(`Parsed ${formatNumber(json.import.rowCount)} rows. Opening inspection…`);
        router.push(`/import/${json.import.id}/inspect`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
        setBusy(false);
        setStatus(null);
      }
    },
    [router],
  );

  const loadDemo = async (demo: "small" | "medium") => {
    setBusy(true);
    setError(null);
    setStatus(`Loading ${demo} demo dataset…`);
    try {
      const res = await fetch("/api/imports/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demo }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Demo load failed");
      router.push(`/import/${json.import.id}/inspect`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo load failed");
      setBusy(false);
      setStatus(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="New Import"
        description="Upload a messy CSV, Excel, or JSON dataset. DataPilot will parse, profile, and prepare schema mapping."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Upload dataset">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void uploadFile(file);
            }}
            className={cn(
              "flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center transition-colors",
              dragging
                ? "border-accent bg-accent/5"
                : "border-surface-border bg-surface/40",
              busy && "pointer-events-none opacity-70",
            )}
          >
            {busy ? (
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-accent" />
            ) : (
              <Upload className="mb-3 h-8 w-8 text-ink-faint" />
            )}
            <div className="text-sm font-medium">
              {busy ? status ?? "Working…" : "Drop a file here, or choose one"}
            </div>
            <p className="mt-1 max-w-md text-xs text-ink-faint">
              Supports CSV, XLSX, and JSON up to 15MB. File type is validated from content, not only extension.
            </p>
            <label className="mt-4">
              <input
                type="file"
                accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadFile(file);
                }}
              />
              <span className="inline-flex cursor-pointer rounded-md border border-surface-border bg-surface-overlay px-3 py-1.5 text-sm hover:bg-surface-muted/20">
                Choose file
              </span>
            </label>
          </div>
          {error ? (
            <div className="mt-3">
              <Alert title="Upload failed">{error}</Alert>
            </div>
          ) : null}
        </Panel>

        <Panel
          title="Try a demo dataset"
          description="Intentionally messy synthetic data with duplicates, bad emails, and inconsistent formats."
        >
          <div className="space-y-3">
            <button
              disabled={busy}
              onClick={() => void loadDemo("small")}
              className="flex w-full items-start gap-3 rounded-md border border-surface-border px-3 py-3 text-left hover:bg-surface-overlay disabled:opacity-50"
            >
              <FileSpreadsheet className="mt-0.5 h-4 w-4 text-accent" />
              <div>
                <div className="text-sm font-medium">Small messy CSV</div>
                <div className="text-xs text-ink-faint">~40 rows — easy to inspect by hand</div>
              </div>
            </button>
            <button
              disabled={busy}
              onClick={() => void loadDemo("medium")}
              className="flex w-full items-start gap-3 rounded-md border border-surface-border px-3 py-3 text-left hover:bg-surface-overlay disabled:opacity-50"
            >
              <FileSpreadsheet className="mt-0.5 h-4 w-4 text-accent" />
              <div>
                <div className="text-sm font-medium">Medium messy CSV</div>
                <div className="text-xs text-ink-faint">~2,500 rows — shows batch processing</div>
              </div>
            </button>
            <p className="text-xs text-ink-faint">
              Fields include cust_name, customer_email, purchase_amt, mixed dates, currencies, and duplicate customers.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
