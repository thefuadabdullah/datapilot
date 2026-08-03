import { all, get, run, withTransaction, type TransactionApi } from "../db/client";
import { recordAudit } from "../db/audit";
import { createId, nowIso } from "../id";
import type {
  DuplicateGroup,
  FieldMapping,
  ImportPlanSummary,
  ImportStatus,
  TransformedRow,
} from "../types";
import { resolveDuplicateSkips } from "./dedupe";
import { transformRow } from "./validate";

export const IMPORT_BATCH_SIZE = Number(process.env.IMPORT_BATCH_SIZE ?? 100);

export function getImportBatchSize(): number {
  return Number(process.env.IMPORT_BATCH_SIZE ?? IMPORT_BATCH_SIZE ?? 100);
}

export interface ImportRecord {
  id: string;
  file_name: string;
  original_name: string;
  mime_type: string | null;
  file_size: number;
  detected_format: string | null;
  status: ImportStatus;
  row_count: number;
  column_count: number;
  storage_path: string;
  profile_json: string | null;
  mappings_json: string | null;
  suggestions_json: string | null;
  validation_json: string | null;
  duplicates_json: string | null;
  plan_json: string | null;
  duplicate_resolution: string;
  error_message: string | null;
  processed_rows: number;
  valid_rows: number;
  rejected_rows: number;
  duplicate_rows: number;
  warning_rows: number;
  customers_created: number;
  orders_created: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function createImport(input: {
  fileName: string;
  originalName: string;
  mimeType?: string | null;
  fileSize: number;
  storagePath: string;
}): Promise<ImportRecord> {
  const id = createId("imp");
  const ts = nowIso();
  await run(
    `INSERT INTO imports (
      id, file_name, original_name, mime_type, file_size, status, storage_path, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'uploaded', ?, ?, ?)`,
    [id, input.fileName, input.originalName, input.mimeType ?? null, input.fileSize, input.storagePath, ts, ts],
  );
  await recordAudit("dataset.uploaded", `Uploaded ${input.originalName}`, {
    importId: id,
    meta: { fileSize: input.fileSize },
  });
  return (await getImport(id))!;
}

export async function getImport(id: string): Promise<ImportRecord | null> {
  return get<ImportRecord>(`SELECT * FROM imports WHERE id = ?`, [id]);
}

export async function listImports(limit = 50): Promise<ImportRecord[]> {
  return all<ImportRecord>(`SELECT * FROM imports ORDER BY created_at DESC LIMIT ?`, [limit]);
}

export async function updateImport(
  id: string,
  patch: Partial<Record<keyof ImportRecord, string | number | null>>,
): Promise<void> {
  const keys = Object.keys(patch);
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  const values = keys.map((k) => patch[k as keyof typeof patch] as string | number | null);
  await run(`UPDATE imports SET ${sets}, updated_at = ? WHERE id = ?`, [...values, nowIso(), id]);
}

export async function storeSourceRows(
  importId: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  await withTransaction((tx) => {
    tx.run(`DELETE FROM source_rows WHERE import_id = ?`, [importId]);
    for (let i = 0; i < rows.length; i++) {
      tx.run(`INSERT INTO source_rows (import_id, row_index, raw_json) VALUES (?, ?, ?)`, [
        importId,
        i,
        JSON.stringify(rows[i]),
      ]);
    }
  });
}

export async function loadSourceRows(importId: string): Promise<Record<string, unknown>[]> {
  const rows = await all<{ row_index: number; raw_json: string }>(
    `SELECT row_index, raw_json FROM source_rows WHERE import_id = ? ORDER BY row_index ASC`,
    [importId],
  );
  return rows.map((r) => JSON.parse(r.raw_json) as Record<string, unknown>);
}

export function buildImportPlan(
  fileName: string,
  transformed: TransformedRow[],
  duplicates: DuplicateGroup[],
): ImportPlanSummary {
  const invalid = transformed.filter((r) => r.issues.some((i) => i.severity === "error")).length;
  const warnings = transformed.filter(
    (r) =>
      !r.issues.some((i) => i.severity === "error") &&
      r.issues.some((i) => i.severity === "warning"),
  ).length;
  const ready = transformed.length - invalid;
  const skip = resolveDuplicateSkips(duplicates);

  const readyRows = transformed.filter((r) => !r.issues.some((i) => i.severity === "error"));
  const customerKeys = new Set<string>();
  let estimatedOrders = 0;

  for (const row of readyRows) {
    if (skip.has(row.rowIndex) && duplicates.every((g) => g.resolution !== "merge")) {
      // still count orders for keep_first — skipped rows are duplicate *customers*
      // but their orders may still import if merge; for keep_first/skip we skip whole row
      continue;
    }
    const key =
      row.customer.email?.toLowerCase() ||
      row.customer.externalId ||
      row.customer.phone ||
      `name:${row.customer.fullName?.toLowerCase()}`;
    customerKeys.add(key ?? `row:${row.rowIndex}`);
    if (row.order.total !== null && row.order.total !== undefined) estimatedOrders += 1;
  }

  // Recalculate with skip set for keep_first semantics
  const importable = readyRows.filter((r) => !skip.has(r.rowIndex));
  const customers = new Set(
    importable.map(
      (r) =>
        r.customer.email?.toLowerCase() ||
        r.customer.externalId ||
        r.customer.phone ||
        `name:${r.customer.fullName?.toLowerCase()}`,
    ),
  );

  return {
    fileName,
    totalRows: transformed.length,
    ready,
    warnings,
    rejected: invalid,
    duplicates: skip.size,
    estimatedCustomers: customers.size,
    estimatedOrders: importable.filter((r) => r.order.total != null).length,
  };
}

function findExistingCustomer(
  tx: TransactionApi,
  customer: TransformedRow["customer"],
): { id: string } | null {
  if (customer.email) {
    const byEmail = tx.get<{ id: string }>(
      `SELECT id FROM customers WHERE email_normalized = ?`,
      [customer.email.toLowerCase()],
    );
    if (byEmail) return byEmail;
  }
  if (customer.externalId) {
    const byExt = tx.get<{ id: string }>(
      `SELECT id FROM customers WHERE external_id = ?`,
      [customer.externalId],
    );
    if (byExt) return byExt;
  }
  return null;
}

export async function processBatch(opts: {
  importId: string;
  jobId: string;
  batchId: string;
  startRow: number;
  endRow: number;
  mappings: FieldMapping[];
  skipRows: Set<number>;
}): Promise<{ processed: number; rejected: number; customers: number; orders: number }> {
  const rows = await all<{ row_index: number; raw_json: string }>(
    `SELECT row_index, raw_json FROM source_rows
     WHERE import_id = ? AND row_index >= ? AND row_index < ?
     ORDER BY row_index ASC`,
    [opts.importId, opts.startRow, opts.endRow],
  );

  let processed = 0;
  let rejected = 0;
  let customersCreated = 0;
  let ordersCreated = 0;
  const ts = nowIso();

  await withTransaction((tx) => {
    for (const rawRow of rows) {
      const raw = JSON.parse(rawRow.raw_json) as Record<string, unknown>;
      const transformed = transformRow(rawRow.row_index, raw, opts.mappings);
      const hasErrors = transformed.issues.some((i) => i.severity === "error");

      if (hasErrors) {
        rejected += 1;
        tx.run(
          `INSERT INTO rejected_records (id, import_id, job_id, row_index, raw_json, transformed_json, errors_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            createId("rej"),
            opts.importId,
            opts.jobId,
            rawRow.row_index,
            JSON.stringify(raw),
            JSON.stringify({ customer: transformed.customer, order: transformed.order }),
            JSON.stringify(transformed.issues),
            ts,
          ],
        );
        processed += 1;
        continue;
      }

      if (opts.skipRows.has(rawRow.row_index)) {
        // Duplicate customer row skipped — still try to attach order to existing customer when possible
        const existing = findExistingCustomer(tx, transformed.customer);
        if (existing && transformed.order.total != null) {
          const orderInserted = insertOrder(tx, {
            customerId: existing.id,
            transformed,
            importId: opts.importId,
            ts,
          });
          if (orderInserted) ordersCreated += 1;
        }
        processed += 1;
        continue;
      }

      let customerId: string;
      const existing = findExistingCustomer(tx, transformed.customer);
      if (existing) {
        customerId = existing.id;
        tx.run(
          `UPDATE customers SET
            full_name = COALESCE(?, full_name),
            phone = COALESCE(?, phone),
            phone_normalized = COALESCE(?, phone_normalized),
            company = COALESCE(?, company),
            status = CASE WHEN ? IS NOT NULL AND ? != 'unknown' THEN ? ELSE status END,
            updated_at = ?
           WHERE id = ?`,
          [
            transformed.customer.fullName ?? null,
            transformed.customer.phone ?? null,
            transformed.customer.phone?.replace(/\D/g, "") ?? null,
            transformed.customer.company ?? null,
            transformed.customer.status ?? null,
            transformed.customer.status ?? null,
            transformed.customer.status ?? null,
            ts,
            customerId,
          ],
        );
      } else {
        customerId = createId("cus");
        tx.run(
          `INSERT INTO customers (
            id, external_id, full_name, email, email_normalized, phone, phone_normalized,
            company, status, lifetime_value, order_count, last_order_at, import_id, source_row,
            fingerprint, metadata_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, ?, ?, ?, ?, ?)`,
          [
            customerId,
            transformed.customer.externalId ?? null,
            transformed.customer.fullName ?? "Unknown",
            transformed.customer.email ?? null,
            transformed.customer.email?.toLowerCase() ?? null,
            transformed.customer.phone ?? null,
            transformed.customer.phone?.replace(/\D/g, "") ?? null,
            transformed.customer.company ?? null,
            transformed.customer.status ?? "unknown",
            opts.importId,
            rawRow.row_index,
            transformed.fingerprint,
            JSON.stringify({ source: raw }),
            ts,
            ts,
          ],
        );
        customersCreated += 1;
      }

      if (transformed.order.total != null) {
        const orderInserted = insertOrder(tx, {
          customerId,
          transformed,
          importId: opts.importId,
          ts,
        });
        if (orderInserted) ordersCreated += 1;
      }

      processed += 1;
    }

    tx.run(
      `UPDATE job_batches SET status = 'COMPLETED', processed = ?, rejected = ?, updated_at = ? WHERE id = ?`,
      [processed, rejected, ts, opts.batchId],
    );
  });

  return { processed, rejected, customers: customersCreated, orders: ordersCreated };
}

function insertOrder(
  tx: TransactionApi,
  opts: {
    customerId: string;
    transformed: TransformedRow;
    importId: string;
    ts: string;
  },
): boolean {
  const { customerId, transformed, importId, ts } = opts;
  const fingerprint = transformed.fingerprint;

  // Idempotency: skip if fingerprint or external id already exists
  if (fingerprint) {
    const existingFp = tx.get<{ id: string }>(`SELECT id FROM orders WHERE fingerprint = ?`, [
      fingerprint,
    ]);
    if (existingFp) return false;
  }
  if (transformed.order.externalId) {
    const existingExt = tx.get<{ id: string }>(`SELECT id FROM orders WHERE external_id = ?`, [
      transformed.order.externalId,
    ]);
    if (existingExt) return false;
  }

  const orderId = createId("ord");
  const total = Number(transformed.order.total ?? 0);

  tx.run(
    `INSERT INTO orders (
      id, external_id, customer_id, total, currency, status, ordered_at,
      import_id, source_row, fingerprint, metadata_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      orderId,
      transformed.order.externalId ?? null,
      customerId,
      total,
      transformed.order.currency ?? "USD",
      transformed.order.status ?? "unknown",
      transformed.order.orderedAt ?? null,
      importId,
      transformed.rowIndex,
      fingerprint,
      JSON.stringify({ source: transformed.raw }),
      ts,
      ts,
    ],
  );

  tx.run(
    `UPDATE customers SET
      lifetime_value = lifetime_value + ?,
      order_count = order_count + 1,
      last_order_at = CASE
        WHEN last_order_at IS NULL OR (? IS NOT NULL AND ? > last_order_at) THEN COALESCE(?, last_order_at)
        ELSE last_order_at
      END,
      updated_at = ?
     WHERE id = ?`,
    [
      total,
      transformed.order.orderedAt ?? null,
      transformed.order.orderedAt ?? null,
      transformed.order.orderedAt ?? null,
      ts,
      customerId,
    ],
  );

  return true;
}
