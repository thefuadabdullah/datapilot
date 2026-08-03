"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Select,
  EmptyState,
  Alert,
  Badge,
} from "@/components/ui/primitives";
import { formatCurrency, formatNumber } from "@/lib/utils";
import type { WorkflowCondition, WorkflowDefinition } from "@/lib/types";

export default function WorkflowsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<{
    totalMatched: number;
    customers: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [field, setField] = useState<WorkflowCondition["field"]>("lifetimeValue");
  const [operator, setOperator] = useState<WorkflowCondition["operator"]>("gt");
  const [value, setValue] = useState("1000");

  const load = async () => {
    const res = await fetch("/api/workflows");
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setWorkflows(json.workflows);
    if (!selected && json.workflows[0]) setSelected(json.workflows[0].id);
  };

  useEffect(() => {
    load().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selected) return;
    fetch(`/api/workflows?evaluate=${selected}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setResult({ totalMatched: json.totalMatched, customers: json.customers });
      })
      .catch((e) => setError(e.message));
  }, [selected]);

  const create = async () => {
    setError(null);
    try {
      const conditions: WorkflowCondition[] = [
        {
          field,
          operator,
          value: ["exists", "missing"].includes(operator)
            ? undefined
            : Number.isFinite(Number(value)) && field !== "status"
              ? Number(value)
              : value,
        },
      ];
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, conditions }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setName("");
      setDescription("");
      await load();
      setSelected(json.workflow.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    }
  };

  const remove = async (id: string) => {
    await fetch(`/api/workflows?id=${id}`, { method: "DELETE" });
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Operational workflows"
        description="Lightweight segments over imported customers — not a full automation platform."
      />

      {error ? (
        <div className="mb-3">
          <Alert title="Error">{error}</Alert>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Segments" className="xl:col-span-1">
          {workflows.length === 0 ? (
            <EmptyState
              title="No workflows"
              description="Create a filtered segment from imported customers."
            />
          ) : (
            <div className="space-y-2">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => setSelected(wf.id)}
                  className={`w-full rounded-md border px-3 py-2 text-left ${
                    selected === wf.id
                      ? "border-accent/40 bg-accent/10"
                      : "border-surface-border hover:bg-surface-overlay"
                  }`}
                >
                  <div className="text-sm font-medium">{wf.name}</div>
                  <div className="text-xs text-ink-faint">{wf.description}</div>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Matched customers" className="xl:col-span-2">
          {!result ? (
            <p className="text-sm text-ink-muted">Select a workflow to evaluate.</p>
          ) : (
            <>
              <div className="mb-3 text-sm text-ink-muted">
                {formatNumber(result.totalMatched)} customers matched
                {selected ? (
                  <button
                    className="ml-3 text-xs text-danger hover:underline"
                    onClick={() => void remove(selected)}
                  >
                    Delete workflow
                  </button>
                ) : null}
              </div>
              <div className="max-h-96 space-y-1 overflow-auto">
                {result.customers.map((c) => (
                  <button
                    key={String(c.id)}
                    onClick={() => router.push(`/customers/${c.id}`)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-surface-overlay"
                  >
                    <div>
                      <div className="text-sm">{String(c.full_name)}</div>
                      <div className="text-xs text-ink-faint">{String(c.email ?? "No email")}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm tabular-nums">
                        {formatCurrency(Number(c.lifetime_value))}
                      </div>
                      <Badge>{String(c.status)}</Badge>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </Panel>
      </div>

      <Panel title="Create segment" className="mt-4" description="Define a simple condition over operational customer fields.">
        <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
          <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="md:col-span-2"
          />
          <Select value={field} onChange={(e) => setField(e.target.value as WorkflowCondition["field"])}>
            <option value="lifetimeValue">Lifetime value</option>
            <option value="orderCount">Order count</option>
            <option value="lastOrderAt">Last order</option>
            <option value="status">Status</option>
            <option value="email">Email</option>
          </Select>
          <Select
            value={operator}
            onChange={(e) => setOperator(e.target.value as WorkflowCondition["operator"])}
          >
            <option value="gt">greater than</option>
            <option value="gte">gte</option>
            <option value="lt">less than</option>
            <option value="lte">lte</option>
            <option value="eq">equals</option>
            <option value="exists">exists</option>
            <option value="missing">missing</option>
            <option value="within_days">within days</option>
          </Select>
          <Input
            placeholder="Value"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={["exists", "missing"].includes(operator)}
          />
        </div>
        <div className="mt-3">
          <Button disabled={!name.trim()} onClick={() => void create()}>
            Create workflow
          </Button>
        </div>
      </Panel>
    </div>
  );
}
