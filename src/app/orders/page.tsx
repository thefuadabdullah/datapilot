"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Panel,
  Input,
  Select,
  Badge,
  EmptyState,
  Button,
} from "@/components/ui/primitives";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

export default function OrdersPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [minTotal, setMinTotal] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    total: number;
    pageSize: number;
    rows: Array<Record<string, unknown>>;
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), sort: "date", dir: "desc" });
    if (q) params.set("q", q);
    if (status !== "all") params.set("status", status);
    if (minTotal) params.set("minTotal", minTotal);
    fetch(`/api/orders?${params}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setData(json);
      })
      .catch(() => setData({ total: 0, pageSize: 25, rows: [] }));
  }, [q, status, minTotal, page]);

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Operational order explorer with customer relationship navigation."
      />

      <Panel className="mb-4">
        <div className="grid gap-2 md:grid-cols-3">
          <Input
            placeholder="Search order ID, customer…"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
          />
          <Select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            <option value="completed">completed</option>
            <option value="pending">pending</option>
            <option value="cancelled">cancelled</option>
            <option value="refunded">refunded</option>
            <option value="unknown">unknown</option>
          </Select>
          <Input
            placeholder="Min total"
            value={minTotal}
            onChange={(e) => {
              setPage(1);
              setMinTotal(e.target.value);
            }}
          />
        </div>
      </Panel>

      {!data ? (
        <div className="text-sm text-ink-muted">Loading orders…</div>
      ) : data.total === 0 ? (
        <EmptyState
          title="No orders found"
          description="Orders appear after a successful import."
          action={<Button onClick={() => router.push("/import")}>New import</Button>}
        />
      ) : (
        <>
          <DataTable
            rows={data.rows}
            columns={[
              {
                key: "id",
                header: "Order",
                render: (row) => (
                  <span className="font-mono text-xs">{String(row.external_id ?? row.id)}</span>
                ),
              },
              {
                key: "customer_name",
                header: "Customer",
                render: (row) => (
                  <button
                    className="text-left hover:text-accent"
                    onClick={() => router.push(`/customers/${row.customer_id}`)}
                  >
                    <div>{String(row.customer_name)}</div>
                    <div className="text-xs text-ink-faint">{String(row.customer_email ?? "")}</div>
                  </button>
                ),
              },
              {
                key: "total",
                header: "Total",
                className: "text-right",
                render: (row) => (
                  <span className="tabular-nums">
                    {formatCurrency(Number(row.total), String(row.currency ?? "USD"))}
                  </span>
                ),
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
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          <p className="mt-2 text-xs text-ink-faint">{formatNumber(data.total)} orders</p>
        </>
      )}
    </div>
  );
}
