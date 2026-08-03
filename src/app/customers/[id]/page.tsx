"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  PageHeader,
  Panel,
  Stat,
  Badge,
  Alert,
  Button,
} from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/DataTable";
import { formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";

export default function CustomerDetailPage() {
  const params = useParams();
  const id = String(params.id);
  const [data, setData] = useState<{
    customer: {
      id: string;
      full_name: string;
      email: string | null;
      phone: string | null;
      company: string | null;
      status: string;
      external_id: string | null;
      lifetime_value: number;
      order_count: number;
      last_order_at: string | null;
      created_at: string;
      import_id: string | null;
      source_row: number | null;
      metadata_json: string | null;
    };
    orders: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/customers/${id}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <Alert title="Not found">{error}</Alert>;
  if (!data) return <div className="text-sm text-ink-muted">Loading customer…</div>;

  const c = data.customer;

  return (
    <div>
      <PageHeader
        title={c.full_name}
        description={c.email ?? "No email on file"}
        actions={
          <>
            <Badge>{c.status}</Badge>
            <Link href="/customers">
              <Button variant="secondary">Back</Button>
            </Link>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Lifetime value" value={formatCurrency(c.lifetime_value)} />
        <Stat label="Orders" value={formatNumber(c.order_count)} />
        <Stat label="Last order" value={formatDate(c.last_order_at)} />
        <Stat label="Customer since" value={formatDate(c.created_at)} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Canonical profile">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <dt className="text-ink-faint">External ID</dt>
            <dd className="font-mono text-xs">{c.external_id ?? "—"}</dd>
            <dt className="text-ink-faint">Phone</dt>
            <dd>{c.phone ?? "—"}</dd>
            <dt className="text-ink-faint">Company</dt>
            <dd>{c.company ?? "—"}</dd>
            <dt className="text-ink-faint">Status</dt>
            <dd>{c.status}</dd>
          </dl>
        </Panel>
        <Panel title="Provenance">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <dt className="text-ink-faint">Import</dt>
            <dd>
              {c.import_id ? (
                <Link className="text-accent hover:underline" href={`/import/${c.import_id}`}>
                  {c.import_id}
                </Link>
              ) : (
                "—"
              )}
            </dd>
            <dt className="text-ink-faint">Source row</dt>
            <dd>{c.source_row ?? "—"}</dd>
            <dt className="text-ink-faint">Created</dt>
            <dd>{formatDateTime(c.created_at)}</dd>
          </dl>
        </Panel>
      </div>

      <Panel title="Related orders" description="Orders linked to this customer after import.">
        <DataTable
          rows={data.orders}
          empty={<p className="text-sm text-ink-muted">No orders for this customer.</p>}
          columns={[
            {
              key: "id",
              header: "Order",
              render: (row) => (
                <div>
                  <div className="font-mono text-xs">{String(row.external_id ?? row.id)}</div>
                </div>
              ),
            },
            {
              key: "total",
              header: "Total",
              render: (row) => formatCurrency(Number(row.total), String(row.currency ?? "USD")),
            },
            {
              key: "status",
              header: "Status",
              render: (row) => <Badge>{String(row.status)}</Badge>,
            },
            {
              key: "ordered_at",
              header: "Ordered",
              render: (row) => formatDate(row.ordered_at as string | null),
            },
          ]}
        />
      </Panel>
    </div>
  );
}
