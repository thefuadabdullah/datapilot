"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Select,
  Badge,
  EmptyState,
} from "@/components/ui/primitives";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

export default function CustomersPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [minLtv, setMinLtv] = useState("");
  const [hasEmail, setHasEmail] = useState("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("ltv");
  const [data, setData] = useState<{
    total: number;
    pageSize: number;
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({
      page: String(page),
      sort,
      dir: "desc",
    });
    if (q) params.set("q", q);
    if (status !== "all") params.set("status", status);
    if (minLtv) params.set("minLtv", minLtv);
    if (hasEmail === "true") params.set("hasEmail", "true");
    if (hasEmail === "false") params.set("hasEmail", "false");

    fetch(`/api/customers?${params}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [q, status, minLtv, hasEmail, page, sort]);

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Search, filter, and explore imported operational customer records."
      />

      <Panel className="mb-4">
        <div className="grid gap-2 md:grid-cols-5">
          <Input
            placeholder="Search name, email, ID…"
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
            <option value="active">active</option>
            <option value="inactive">inactive</option>
            <option value="prospect">prospect</option>
            <option value="churned">churned</option>
            <option value="unknown">unknown</option>
          </Select>
          <Input
            placeholder="Min lifetime value"
            value={minLtv}
            onChange={(e) => {
              setPage(1);
              setMinLtv(e.target.value);
            }}
          />
          <Select
            value={hasEmail}
            onChange={(e) => {
              setPage(1);
              setHasEmail(e.target.value);
            }}
          >
            <option value="all">Email: any</option>
            <option value="true">Has email</option>
            <option value="false">Missing email</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="ltv">Sort: lifetime value</option>
            <option value="orders">Sort: orders</option>
            <option value="name">Sort: name</option>
            <option value="lastOrder">Sort: last order</option>
            <option value="created">Sort: created</option>
          </Select>
        </div>
      </Panel>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {!data ? (
        <div className="text-sm text-ink-muted">Loading customers…</div>
      ) : data.total === 0 ? (
        <EmptyState
          title="No customers found"
          description="Import a dataset or adjust filters. Demo data is available from New Import."
          action={
            <Button onClick={() => router.push("/import")}>New import</Button>
          }
        />
      ) : (
        <>
          <DataTable
            rows={data.rows}
            onRowClick={(row) => router.push(`/customers/${row.id}`)}
            columns={[
              {
                key: "full_name",
                header: "Customer",
                render: (row) => (
                  <div>
                    <div className="font-medium">{String(row.full_name)}</div>
                    <div className="text-xs text-ink-faint">{String(row.email ?? "No email")}</div>
                  </div>
                ),
              },
              {
                key: "company",
                header: "Company",
                render: (row) => String(row.company ?? "—"),
              },
              {
                key: "status",
                header: "Status",
                render: (row) => <Badge>{String(row.status)}</Badge>,
              },
              {
                key: "lifetime_value",
                header: "LTV",
                className: "text-right",
                render: (row) => (
                  <span className="tabular-nums">{formatCurrency(Number(row.lifetime_value))}</span>
                ),
              },
              {
                key: "order_count",
                header: "Orders",
                className: "text-right",
                render: (row) => formatNumber(Number(row.order_count)),
              },
              {
                key: "last_order_at",
                header: "Last order",
                render: (row) => formatDate(row.last_order_at as string | null),
              },
            ]}
          />
          <Pagination
            page={data.pageSize ? page : 1}
            pageSize={data.pageSize}
            total={data.total}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
