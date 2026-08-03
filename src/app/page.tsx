"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader, Panel, Stat, StatusBadge, EmptyState, Button, Badge } from "@/components/ui/primitives";
import { formatCurrency, formatNumber, formatPercent, formatDateTime } from "@/lib/utils";

interface DashboardData {
  analytics: {
    customers: number;
    orders: number;
    revenue: number;
    aov: number;
    activeImports: number;
    byStatus: Array<{ status: string; c: number }>;
    ordersOverTime: Array<{ day: string; c: number; revenue: number }>;
    topCustomers: Array<{
      id: string;
      full_name: string;
      email: string | null;
      lifetime_value: number;
      order_count: number;
    }>;
    dataQuality: {
      validRate: number;
      duplicateRate: number;
      rejectedRate: number;
    };
    rejectionReasons: Array<{ code: string; c: number }>;
    importCount: number;
  };
  events: Array<{ id: string; type: string; message: string; createdAt: string }>;
  recentImports: Array<{
    id: string;
    fileName: string;
    status: string;
    rowCount: number;
    createdAt: string;
    validRows: number;
    rejectedRows: number;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/analytics")
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Failed to load dashboard");
        setData(json);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-sm text-ink-muted">Loading operational overview…</div>;
  }

  if (error) {
    return <div className="text-sm text-danger">{error}</div>;
  }

  if (!data) return null;

  const { analytics } = data;
  const empty = analytics.customers === 0 && analytics.importCount === 0;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Operational overview of imported customers, orders, and ingestion health."
        actions={
          <Link href="/import">
            <Button>Start import</Button>
          </Link>
        }
      />

      {empty ? (
        <EmptyState
          title="No operational data yet"
          description="Upload a messy dataset to inspect schema, map fields, validate, and import into the customer/order workspace."
          action={
            <Link href="/import">
              <Button>Upload dataset</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Customers" value={formatNumber(analytics.customers)} />
            <Stat label="Orders" value={formatNumber(analytics.orders)} />
            <Stat label="Revenue" value={formatCurrency(analytics.revenue)} />
            <Stat
              label="Active imports"
              value={analytics.activeImports}
              hint={`AOV ${formatCurrency(analytics.aov)}`}
            />
          </div>

          <div className="mb-4 grid gap-3 lg:grid-cols-3">
            <Panel title="Data quality" description="Across completed imports">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] text-ink-faint">Valid</div>
                  <div className="text-lg font-semibold text-success">
                    {formatPercent(analytics.dataQuality.validRate)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-faint">Duplicates</div>
                  <div className="text-lg font-semibold text-warning">
                    {formatPercent(analytics.dataQuality.duplicateRate)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-faint">Rejected</div>
                  <div className="text-lg font-semibold text-danger">
                    {formatPercent(analytics.dataQuality.rejectedRate)}
                  </div>
                </div>
              </div>
            </Panel>

            <Panel title="Customers by status" className="lg:col-span-2">
              {analytics.byStatus.length === 0 ? (
                <p className="text-sm text-ink-muted">No customer status distribution yet.</p>
              ) : (
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.byStatus}>
                      <CartesianGrid stroke="#243041" vertical={false} />
                      <XAxis dataKey="status" stroke="#6b7a90" fontSize={11} />
                      <YAxis stroke="#6b7a90" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          background: "#161b22",
                          border: "1px solid #2a3341",
                          borderRadius: 8,
                        }}
                      />
                      <Bar dataKey="c" fill="#3d8bfd" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
          </div>

          <div className="mb-4 grid gap-3 xl:grid-cols-3">
            <Panel title="Orders over time" className="xl:col-span-2">
              {analytics.ordersOverTime.length === 0 ? (
                <p className="text-sm text-ink-muted">No order timeline yet.</p>
              ) : (
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analytics.ordersOverTime}>
                      <defs>
                        <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#3d8bfd" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#3d8bfd" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#243041" vertical={false} />
                      <XAxis dataKey="day" stroke="#6b7a90" fontSize={10} />
                      <YAxis stroke="#6b7a90" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          background: "#161b22",
                          border: "1px solid #2a3341",
                          borderRadius: 8,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#3d8bfd"
                        fill="url(#rev)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            <Panel title="Top customers by revenue">
              <div className="space-y-2">
                {analytics.topCustomers.length === 0 ? (
                  <p className="text-sm text-ink-muted">No customers yet.</p>
                ) : (
                  analytics.topCustomers.slice(0, 6).map((c) => (
                    <Link
                      key={c.id}
                      href={`/customers/${c.id}`}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-surface-overlay"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm">{c.full_name}</div>
                        <div className="truncate text-xs text-ink-faint">{c.email ?? "No email"}</div>
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        {formatCurrency(c.lifetime_value)}
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </Panel>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="Recent imports">
              {data.recentImports.length === 0 ? (
                <p className="text-sm text-ink-muted">No imports yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recentImports.map((imp) => (
                    <Link
                      key={imp.id}
                      href={`/import/${imp.id}`}
                      className="flex items-center justify-between rounded-md border border-surface-border/80 px-3 py-2 hover:bg-surface-overlay"
                    >
                      <div>
                        <div className="text-sm">{imp.fileName}</div>
                        <div className="text-xs text-ink-faint">
                          {formatNumber(imp.rowCount)} rows · {formatDateTime(imp.createdAt)}
                        </div>
                      </div>
                      <StatusBadge status={imp.status} />
                    </Link>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Recent activity">
              <div className="space-y-2">
                {data.events.length === 0 ? (
                  <p className="text-sm text-ink-muted">No activity recorded.</p>
                ) : (
                  data.events.map((e) => (
                    <div key={e.id} className="border-b border-surface-border/60 pb-2 last:border-0">
                      <div className="flex items-center gap-2">
                        <Badge>{e.type}</Badge>
                        <span className="text-[11px] text-ink-faint">{formatDateTime(e.createdAt)}</span>
                      </div>
                      <div className="mt-1 text-sm text-ink-muted">{e.message}</div>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
