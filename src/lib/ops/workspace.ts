import { all, get, run } from "../db/client";
import { createId, nowIso } from "../id";
import type { WorkflowCondition, WorkflowDefinition } from "../types";

interface CustomerRow {
  id: string;
  external_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  status: string;
  lifetime_value: number;
  order_count: number;
  last_order_at: string | null;
  import_id: string | null;
  source_row: number | null;
  metadata_json: string | null;
  created_at: string;
  updated_at: string;
}

interface OrderRow {
  id: string;
  external_id: string | null;
  customer_id: string;
  total: number;
  currency: string;
  status: string;
  ordered_at: string | null;
  import_id: string | null;
  source_row: number | null;
  created_at: string;
  customer_name?: string;
  customer_email?: string;
}

export async function searchCustomers(opts: {
  q?: string;
  status?: string;
  minLtv?: number;
  hasEmail?: boolean;
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: "asc" | "desc";
}) {
  const page = opts.page ?? 1;
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const offset = (page - 1) * pageSize;
  const where: string[] = ["1=1"];
  const params: Array<string | number> = [];

  if (opts.q) {
    where.push(
      `(full_name LIKE ? OR email LIKE ? OR external_id LIKE ? OR company LIKE ? OR phone LIKE ?)`,
    );
    const like = `%${opts.q}%`;
    params.push(like, like, like, like, like);
  }
  if (opts.status && opts.status !== "all") {
    where.push(`status = ?`);
    params.push(opts.status);
  }
  if (opts.minLtv != null) {
    where.push(`lifetime_value >= ?`);
    params.push(opts.minLtv);
  }
  if (opts.hasEmail === true) {
    where.push(`email IS NOT NULL AND email != ''`);
  }
  if (opts.hasEmail === false) {
    where.push(`(email IS NULL OR email = '')`);
  }

  const sortMap: Record<string, string> = {
    name: "full_name",
    email: "email",
    ltv: "lifetime_value",
    orders: "order_count",
    lastOrder: "last_order_at",
    created: "created_at",
    status: "status",
  };
  const sortCol = sortMap[opts.sort ?? "created"] ?? "created_at";
  const dir = opts.dir === "asc" ? "ASC" : "DESC";

  const whereSql = where.join(" AND ");
  const totalRow = await get<{ c: number }>(
    `SELECT COUNT(*) as c FROM customers WHERE ${whereSql}`,
    params,
  );
  const rows = await all<CustomerRow>(
    `SELECT * FROM customers WHERE ${whereSql} ORDER BY ${sortCol} ${dir} LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  return {
    total: totalRow?.c ?? 0,
    page,
    pageSize,
    rows,
  };
}

export async function getCustomer(id: string) {
  const customer = await get<CustomerRow>(`SELECT * FROM customers WHERE id = ?`, [id]);
  if (!customer) return null;
  const orders = await all<OrderRow>(
    `SELECT * FROM orders WHERE customer_id = ? ORDER BY COALESCE(ordered_at, created_at) DESC`,
    [id],
  );
  return { customer, orders };
}

export async function searchOrders(opts: {
  q?: string;
  status?: string;
  minTotal?: number;
  maxTotal?: number;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: "asc" | "desc";
}) {
  const page = opts.page ?? 1;
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const offset = (page - 1) * pageSize;
  const where: string[] = ["1=1"];
  const params: Array<string | number> = [];

  if (opts.q) {
    where.push(
      `(o.external_id LIKE ? OR o.id LIKE ? OR c.full_name LIKE ? OR c.email LIKE ?)`,
    );
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  if (opts.status && opts.status !== "all") {
    where.push(`o.status = ?`);
    params.push(opts.status);
  }
  if (opts.minTotal != null) {
    where.push(`o.total >= ?`);
    params.push(opts.minTotal);
  }
  if (opts.maxTotal != null) {
    where.push(`o.total <= ?`);
    params.push(opts.maxTotal);
  }
  if (opts.from) {
    where.push(`o.ordered_at >= ?`);
    params.push(opts.from);
  }
  if (opts.to) {
    where.push(`o.ordered_at <= ?`);
    params.push(opts.to);
  }

  const sortMap: Record<string, string> = {
    total: "o.total",
    date: "o.ordered_at",
    status: "o.status",
    customer: "c.full_name",
    created: "o.created_at",
  };
  const sortCol = sortMap[opts.sort ?? "date"] ?? "o.ordered_at";
  const dir = opts.dir === "asc" ? "ASC" : "DESC";
  const whereSql = where.join(" AND ");

  const totalRow = await get<{ c: number }>(
    `SELECT COUNT(*) as c FROM orders o JOIN customers c ON c.id = o.customer_id WHERE ${whereSql}`,
    params,
  );
  const rows = await all<OrderRow>(
    `SELECT o.*, c.full_name as customer_name, c.email as customer_email
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE ${whereSql}
     ORDER BY ${sortCol} ${dir}
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  return { total: totalRow?.c ?? 0, page, pageSize, rows };
}

export async function getAnalytics() {
  const customers = (await get<{ c: number }>(`SELECT COUNT(*) as c FROM customers`))?.c ?? 0;
  const orders = (await get<{ c: number }>(`SELECT COUNT(*) as c FROM orders`))?.c ?? 0;
  const revenue =
    (await get<{ s: number }>(`SELECT COALESCE(SUM(total), 0) as s FROM orders`))?.s ?? 0;
  const aov = orders > 0 ? revenue / orders : 0;

  const byStatus = await all<{ status: string; c: number }>(
    `SELECT status, COUNT(*) as c FROM customers GROUP BY status ORDER BY c DESC`,
  );

  const ordersOverTime = await all<{ day: string; c: number; revenue: number }>(
    `SELECT substr(COALESCE(ordered_at, created_at), 1, 10) as day,
            COUNT(*) as c,
            COALESCE(SUM(total), 0) as revenue
     FROM orders
     GROUP BY day
     ORDER BY day ASC
     LIMIT 90`,
  );

  const topCustomers = await all<CustomerRow>(
    `SELECT * FROM customers ORDER BY lifetime_value DESC LIMIT 10`,
  );

  const imports = await all<{
    status: string;
    valid_rows: number;
    rejected_rows: number;
    duplicate_rows: number;
    row_count: number;
  }>(`SELECT status, valid_rows, rejected_rows, duplicate_rows, row_count FROM imports`);

  const completedImports = imports.filter((i) => i.status === "completed");
  const totalValid = completedImports.reduce((s, i) => s + (i.valid_rows ?? 0), 0);
  const totalRejected = completedImports.reduce((s, i) => s + (i.rejected_rows ?? 0), 0);
  const totalDupes = completedImports.reduce((s, i) => s + (i.duplicate_rows ?? 0), 0);
  const totalRows = completedImports.reduce(
    (s, i) => s + (i.row_count || i.valid_rows + i.rejected_rows),
    0,
  );

  const activeImports =
    (
      await get<{ c: number }>(
        `SELECT COUNT(*) as c FROM imports WHERE status IN ('queued','processing')`,
      )
    )?.c ?? 0;

  const rejectionReasons = await all<{ code: string; c: number }>(
    `SELECT json_extract(value, '$.code') as code, COUNT(*) as c
     FROM rejected_records, json_each(errors_json)
     GROUP BY code
     ORDER BY c DESC
     LIMIT 10`,
  ).catch(async () => {
    // sql.js json_each may vary — fallback aggregate
    const rejected = await all<{ errors_json: string }>(`SELECT errors_json FROM rejected_records`);
    const counts = new Map<string, number>();
    for (const r of rejected) {
      try {
        const issues = JSON.parse(r.errors_json) as Array<{ code: string }>;
        for (const issue of issues) {
          counts.set(issue.code, (counts.get(issue.code) ?? 0) + 1);
        }
      } catch {
        // ignore
      }
    }
    return Array.from(counts.entries())
      .map(([code, c]) => ({ code, c }))
      .sort((a, b) => b.c - a.c)
      .slice(0, 10);
  });

  return {
    customers,
    orders,
    revenue,
    aov,
    byStatus,
    ordersOverTime,
    topCustomers,
    activeImports,
    dataQuality: {
      validRate: totalRows > 0 ? totalValid / totalRows : 0,
      duplicateRate: totalRows > 0 ? totalDupes / totalRows : 0,
      rejectedRate: totalRows > 0 ? totalRejected / totalRows : 0,
      totalValid,
      totalRejected,
      totalDupes,
      totalRows,
    },
    rejectionReasons,
    importCount: imports.length,
  };
}

function matchesCondition(
  customer: CustomerRow,
  condition: WorkflowCondition,
): boolean {
  const withinDays = (dateStr: string | null, days: number) => {
    if (!dateStr) return false;
    const t = Date.parse(dateStr);
    if (Number.isNaN(t)) return false;
    return Date.now() - t <= days * 86400000;
  };

  switch (condition.field) {
    case "lifetimeValue": {
      const v = customer.lifetime_value;
      const target = Number(condition.value ?? 0);
      if (condition.operator === "gt") return v > target;
      if (condition.operator === "gte") return v >= target;
      if (condition.operator === "lt") return v < target;
      if (condition.operator === "lte") return v <= target;
      if (condition.operator === "eq") return v === target;
      return false;
    }
    case "orderCount": {
      const v = customer.order_count;
      const target = Number(condition.value ?? 0);
      if (condition.operator === "gt") return v > target;
      if (condition.operator === "gte") return v >= target;
      if (condition.operator === "lt") return v < target;
      if (condition.operator === "lte") return v <= target;
      if (condition.operator === "eq") return v === target;
      return false;
    }
    case "lastOrderAt": {
      if (condition.operator === "within_days") {
        return withinDays(customer.last_order_at, Number(condition.value ?? 30));
      }
      if (condition.operator === "missing") return !customer.last_order_at;
      if (condition.operator === "exists") return !!customer.last_order_at;
      return false;
    }
    case "status":
      if (condition.operator === "eq") return customer.status === String(condition.value);
      if (condition.operator === "neq") return customer.status !== String(condition.value);
      return false;
    case "email":
      if (condition.operator === "exists") return !!customer.email;
      if (condition.operator === "missing") return !customer.email;
      return false;
    case "missingEmail":
      return !customer.email;
    default:
      return false;
  }
}

export async function listWorkflows(): Promise<WorkflowDefinition[]> {
  const rows = await all<{
    id: string;
    name: string;
    description: string | null;
    conditions_json: string;
    created_at: string;
    updated_at: string;
  }>(`SELECT * FROM workflows ORDER BY created_at DESC`);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    conditions: JSON.parse(r.conditions_json) as WorkflowCondition[],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function createWorkflow(input: {
  name: string;
  description?: string;
  conditions: WorkflowCondition[];
}): Promise<WorkflowDefinition> {
  const id = createId("wf");
  const ts = nowIso();
  await run(
    `INSERT INTO workflows (id, name, description, conditions_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.name, input.description ?? "", JSON.stringify(input.conditions), ts, ts],
  );
  return {
    id,
    name: input.name,
    description: input.description ?? "",
    conditions: input.conditions,
    createdAt: ts,
    updatedAt: ts,
  };
}

export async function deleteWorkflow(id: string): Promise<void> {
  await run(`DELETE FROM workflows WHERE id = ?`, [id]);
}

export async function evaluateWorkflow(id: string) {
  const wf = await get<{
    id: string;
    name: string;
    description: string | null;
    conditions_json: string;
  }>(`SELECT * FROM workflows WHERE id = ?`, [id]);
  if (!wf) return null;

  const conditions = JSON.parse(wf.conditions_json) as WorkflowCondition[];
  const customers = await all<CustomerRow>(`SELECT * FROM customers`);
  const matched = customers.filter((c) => conditions.every((cond) => matchesCondition(c, cond)));

  return {
    workflow: {
      id: wf.id,
      name: wf.name,
      description: wf.description ?? "",
      conditions,
    },
    totalMatched: matched.length,
    customers: matched.slice(0, 100),
  };
}

export async function seedDefaultWorkflows(): Promise<void> {
  const existing = await get<{ c: number }>(`SELECT COUNT(*) as c FROM workflows`);
  if ((existing?.c ?? 0) > 0) return;

  await createWorkflow({
    name: "High Value Customers",
    description: "Customers with lifetime value over $1,000",
    conditions: [{ field: "lifetimeValue", operator: "gt", value: 1000 }],
  });
  await createWorkflow({
    name: "Recent Buyers",
    description: "Customers who ordered within the last 30 days",
    conditions: [{ field: "lastOrderAt", operator: "within_days", value: 30 }],
  });
  await createWorkflow({
    name: "Needs Review",
    description: "Customers missing an email address",
    conditions: [{ field: "email", operator: "missing" }],
  });
}
