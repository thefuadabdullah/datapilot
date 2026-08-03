"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ImportStepper, useImportId } from "@/components/import/ImportStepper";
import {
  PageHeader,
  Panel,
  Button,
  Badge,
  Alert,
  Select,
} from "@/components/ui/primitives";
import { CANONICAL_FIELDS } from "@/lib/canonical";
import type { FieldMapping, MappingSuggestion, TransformOp } from "@/lib/types";

const ALL_TRANSFORMS: TransformOp[] = [
  "trim",
  "lowercase",
  "uppercase",
  "normalize_whitespace",
  "empty_to_null",
  "normalize_email",
  "normalize_phone",
  "currency_to_decimal",
  "parse_date",
  "normalize_status",
];

export default function MappingPage() {
  const id = useImportId();
  const [mappings, setMappings] = useState<FieldMapping[]>([]);
  const [suggestions, setSuggestions] = useState<MappingSuggestion[]>([]);
  const [profileCols, setProfileCols] = useState<
    Array<{ name: string; inferredType: string; sampleValues: string[] }>
  >([]);
  const [preview, setPreview] = useState<
    Array<{
      rowIndex: number;
      raw: Record<string, unknown>;
      customer: Record<string, unknown>;
      order: Record<string, unknown>;
      issues: Array<{ message: string; field: string }>;
    }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/imports/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setProfileCols(json.import.profile?.columns ?? []);
      if (json.import.mappings?.length) {
        setMappings(json.import.mappings);
        setSuggestions(json.import.suggestions ?? []);
      } else {
        setBusy(true);
        const sug = await fetch(`/api/imports/${id}/suggest`, { method: "POST" });
        const sugJson = await sug.json();
        if (!sug.ok) throw new Error(sugJson.error);
        setSuggestions(sugJson.suggestions);
        setMappings(sugJson.mappings);
        setInfo(
          `Smart Mapping Suggestions generated locally via deterministic heuristics (${sugJson.suggestions.length} suggestions). Human approval required.`,
        );
        setBusy(false);
      }
      if (json.import.profile?.columns?.[0]) {
        setSelectedSource(json.import.profile.columns[0].name);
      }
    }
    load().catch((e) => setError(e.message));
  }, [id]);

  const suggestionBySource = useMemo(() => {
    const map = new Map<string, MappingSuggestion>();
    for (const s of suggestions) map.set(s.source, s);
    return map;
  }, [suggestions]);

  const selectedMapping = mappings.find((m) => m.sourceField === selectedSource);

  const updateMapping = (sourceField: string, patch: Partial<FieldMapping>) => {
    setMappings((prev) =>
      prev.map((m) => (m.sourceField === sourceField ? { ...m, ...patch } : m)),
    );
  };

  const runPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/imports/${id}/mappings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", mappings, limit: 12 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setPreview(json.preview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  };

  const saveAndContinue = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/imports/${id}/mappings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      window.location.href = `/import/${id}/validation`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setBusy(false);
    }
  };

  const applyAllSuggestions = () => {
    setMappings((prev) =>
      prev.map((m) => {
        const s = suggestionBySource.get(m.sourceField);
        if (!s) return m;
        return {
          ...m,
          targetField: s.target,
          transforms: m.transforms.length
            ? m.transforms
            : s.transformation
              ? [s.transformation]
              : m.transforms,
        };
      }),
    );
    setInfo("Applied all heuristic suggestions. Review carefully before continuing.");
  };

  return (
    <div>
      <PageHeader
        title="Schema mapping"
        description="Map source fields into the canonical customer/order model. Suggestions are local heuristics — not an external LLM."
        actions={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => void runPreview()}>
              Preview transforms
            </Button>
            <Button disabled={busy} onClick={() => void saveAndContinue()}>
              Approve & validate
            </Button>
          </>
        }
      />
      <ImportStepper importId={id} />

      {info ? (
        <div className="mb-3">
          <Alert tone="accent" title="Smart Mapping Suggestions">
            {info}
          </Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mb-3">
          <Alert title="Mapping error">{error}</Alert>
        </div>
      ) : null}

      <div className="mb-3 flex gap-2">
        <Button variant="secondary" onClick={applyAllSuggestions}>
          Apply all suggestions
        </Button>
        <Link href={`/import/${id}/inspect`}>
          <Button variant="ghost">Back to inspect</Button>
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Source → target" className="xl:col-span-3" description="Select a source field, then choose a canonical target.">
          <div className="space-y-1">
            {mappings.map((m) => {
              const sug = suggestionBySource.get(m.sourceField);
              const col = profileCols.find((c) => c.name === m.sourceField);
              const active = selectedSource === m.sourceField;
              return (
                <button
                  key={m.sourceField}
                  onClick={() => setSelectedSource(m.sourceField)}
                  className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
                    active
                      ? "border-accent/40 bg-accent/10"
                      : "border-surface-border hover:bg-surface-overlay"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs">{m.sourceField}</div>
                    <div className="mt-0.5 text-[11px] text-ink-faint">
                      {col?.inferredType ?? "unknown"} · {(col?.sampleValues ?? []).slice(0, 2).join(", ")}
                    </div>
                  </div>
                  <div className="text-ink-faint">→</div>
                  <div className="w-44 shrink-0">
                    <div className="truncate text-xs">
                      {m.targetField ?? <span className="text-ink-faint">Unmapped</span>}
                    </div>
                    {sug ? (
                      <div className="mt-0.5">
                        <Badge tone={sug.confidence >= 0.8 ? "success" : "warning"}>
                          {Math.round(sug.confidence * 100)}% heuristic
                        </Badge>
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel title="Field configuration" className="xl:col-span-2">
          {!selectedMapping ? (
            <p className="text-sm text-ink-muted">Select a source field.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-ink-faint">
                  Target field
                </label>
                <Select
                  className="w-full"
                  value={selectedMapping.targetField ?? ""}
                  onChange={(e) =>
                    updateMapping(selectedMapping.sourceField, {
                      targetField: e.target.value || null,
                    })
                  }
                >
                  <option value="">— Unmapped —</option>
                  {CANONICAL_FIELDS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.key} ({f.label})
                    </option>
                  ))}
                </Select>
              </div>

              {suggestionBySource.get(selectedMapping.sourceField) ? (
                <div className="rounded-md border border-surface-border bg-surface px-3 py-2 text-xs text-ink-muted">
                  <div className="mb-1 font-medium text-ink">Suggestion reason</div>
                  {suggestionBySource.get(selectedMapping.sourceField)?.reason}
                </div>
              ) : null}

              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-ink-faint">
                  Transformations
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_TRANSFORMS.map((op) => {
                    const on = selectedMapping.transforms.includes(op);
                    return (
                      <button
                        key={op}
                        type="button"
                        onClick={() => {
                          const transforms = on
                            ? selectedMapping.transforms.filter((t) => t !== op)
                            : [...selectedMapping.transforms, op];
                          updateMapping(selectedMapping.sourceField, { transforms });
                        }}
                        className={`rounded border px-2 py-1 font-mono text-[11px] ${
                          on
                            ? "border-accent/40 bg-accent/15 text-accent"
                            : "border-surface-border text-ink-muted"
                        }`}
                      >
                        {op}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-ink-faint">
                  Pipeline order: {selectedMapping.transforms.join(" → ") || "none"}
                </p>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {preview.length > 0 ? (
        <Panel title="Transformation preview" className="mt-4" description="Raw vs transformed values for sample rows.">
          <div className="space-y-3">
            {preview.slice(0, 8).map((row) => (
              <div key={row.rowIndex} className="rounded-md border border-surface-border p-3">
                <div className="mb-2 text-xs text-ink-faint">Row {row.rowIndex}</div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] uppercase text-ink-faint">Raw</div>
                    <pre className="overflow-auto rounded bg-surface p-2 font-mono text-[11px] text-ink-muted">
                      {JSON.stringify(row.raw, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] uppercase text-ink-faint">Transformed</div>
                    <pre className="overflow-auto rounded bg-surface p-2 font-mono text-[11px] text-ink-muted">
                      {JSON.stringify({ customer: row.customer, order: row.order }, null, 2)}
                    </pre>
                    {row.issues.length > 0 ? (
                      <div className="mt-2 text-xs text-danger">
                        {row.issues.map((i) => i.message).join("; ")}
                      </div>
                    ) : (
                      <div className="mt-2 text-xs text-success">Valid</div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
