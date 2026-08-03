import { all, get, run } from "../db/client";
import { recordAudit } from "../db/audit";
import { createId, nowIso } from "../id";
import type { DuplicateGroup, FieldMapping, JobStatus } from "../types";
import { resolveDuplicateSkips } from "./dedupe";
import {
  getImport,
  getImportBatchSize,
  processBatch,
  updateImport,
} from "./import-service";
import { sleep } from "../utils";

export interface JobRecord {
  id: string;
  import_id: string;
  status: JobStatus;
  total_batches: number;
  completed_batches: number;
  current_batch: number;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
}

let workerRunning = false;
const queue: string[] = [];

export async function enqueueImportJob(importId: string): Promise<JobRecord> {
  const imp = await getImport(importId);
  if (!imp) throw new Error("Import not found");

  const existing = await get<JobRecord>(
    `SELECT * FROM jobs WHERE import_id = ? AND status IN ('PENDING','QUEUED','PROCESSING') ORDER BY created_at DESC LIMIT 1`,
    [importId],
  );
  if (existing) return existing;

  const rowCount = imp.row_count;
  const batchSize = getImportBatchSize();
  const totalBatches = Math.max(1, Math.ceil(rowCount / batchSize));
  const jobId = createId("job");
  const ts = nowIso();

  await run(
    `INSERT INTO jobs (id, import_id, status, total_batches, completed_batches, current_batch, attempts, max_attempts, created_at, updated_at)
     VALUES (?, ?, 'QUEUED', ?, 0, 0, 0, 3, ?, ?)`,
    [jobId, importId, totalBatches, ts, ts],
  );

  for (let i = 0; i < totalBatches; i++) {
    const start = i * batchSize;
    const end = Math.min(rowCount, start + batchSize);
    await run(
      `INSERT INTO job_batches (id, job_id, import_id, batch_index, status, start_row, end_row, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
      [createId("bat"), jobId, importId, i, start, end, ts, ts],
    );
  }

  await updateImport(importId, { status: "queued", started_at: ts });
  await recordAudit("import.queued", `Import queued with ${totalBatches} batches`, {
    importId,
    meta: { jobId, totalBatches },
  });

  // Reset runtime counters before processing so validation previews are not double-counted
  await updateImport(importId, {
    processed_rows: 0,
    customers_created: 0,
    orders_created: 0,
  });
  await run(`DELETE FROM rejected_records WHERE import_id = ?`, [importId]);

  queue.push(jobId);
  void pumpWorker();

  return (await getJob(jobId))!;
}

export async function getJob(id: string): Promise<JobRecord | null> {
  return get<JobRecord>(`SELECT * FROM jobs WHERE id = ?`, [id]);
}

export async function getJobForImport(importId: string): Promise<JobRecord | null> {
  return get<JobRecord>(
    `SELECT * FROM jobs WHERE import_id = ? ORDER BY created_at DESC LIMIT 1`,
    [importId],
  );
}

export async function listBatches(jobId: string) {
  return all<Record<string, unknown>>(
    `SELECT * FROM job_batches WHERE job_id = ? ORDER BY batch_index ASC`,
    [jobId],
  );
}

async function pumpWorker(): Promise<void> {
  if (workerRunning) return;
  workerRunning = true;

  try {
    while (queue.length > 0) {
      const jobId = queue.shift()!;
      try {
        await executeJob(jobId);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown job failure";
        await run(
          `UPDATE jobs SET status = 'FAILED', last_error = ?, updated_at = ?, completed_at = ? WHERE id = ?`,
          [message, nowIso(), nowIso(), jobId],
        );
        const job = await getJob(jobId);
        if (job) {
          await updateImport(job.import_id, { status: "failed", error_message: message });
          await recordAudit("import.failed", message, { importId: job.import_id, meta: { jobId } });
        }
      }
    }
  } finally {
    workerRunning = false;
  }
}

async function executeJob(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job) return;

  const imp = await getImport(job.import_id);
  if (!imp) throw new Error("Import missing for job");

  const mappings = (imp.mappings_json ? JSON.parse(imp.mappings_json) : []) as FieldMapping[];
  const duplicates = (imp.duplicates_json ? JSON.parse(imp.duplicates_json) : []) as DuplicateGroup[];
  const skipRows = resolveDuplicateSkips(duplicates);

  const approved = mappings.map((m) => ({ ...m, approved: true }));

  await run(
    `UPDATE jobs SET status = 'PROCESSING', started_at = COALESCE(started_at, ?), attempts = attempts + 1, updated_at = ? WHERE id = ?`,
    [nowIso(), nowIso(), jobId],
  );
  await updateImport(job.import_id, { status: "processing" });
  await recordAudit("import.started", "Background import processing started", {
    importId: job.import_id,
    meta: { jobId },
  });

  const batches = await all<{
    id: string;
    batch_index: number;
    start_row: number;
    end_row: number;
    status: string;
  }>(
    `SELECT id, batch_index, start_row, end_row, status FROM job_batches WHERE job_id = ? ORDER BY batch_index ASC`,
    [jobId],
  );

  let totalProcessed = 0;
  let totalRejected = 0;
  let customersCreated = 0;
  let ordersCreated = 0;
  let completedBatches = job.completed_batches ?? 0;

  for (const batch of batches) {
    if (batch.status === "COMPLETED") continue;

    await run(`UPDATE job_batches SET status = 'PROCESSING', updated_at = ? WHERE id = ?`, [
      nowIso(),
      batch.id,
    ]);
    await run(`UPDATE jobs SET current_batch = ?, updated_at = ? WHERE id = ?`, [
      batch.batch_index + 1,
      nowIso(),
      jobId,
    ]);

    // Simulate async work visibility for UX on small datasets
    await sleep(40);

    const result = await processBatch({
      importId: job.import_id,
      jobId,
      batchId: batch.id,
      startRow: batch.start_row,
      endRow: batch.end_row,
      mappings: approved,
      skipRows,
    });

    totalProcessed += result.processed;
    totalRejected += result.rejected;
    customersCreated += result.customers;
    ordersCreated += result.orders;
    completedBatches += 1;

    await updateImport(job.import_id, {
      processed_rows: totalProcessed,
      rejected_rows: totalRejected,
      customers_created: customersCreated,
      orders_created: ordersCreated,
      valid_rows: totalProcessed - totalRejected,
    });

    await run(
      `UPDATE jobs SET completed_batches = ?, updated_at = ? WHERE id = ?`,
      [completedBatches, nowIso(), jobId],
    );

    await recordAudit(
      "import.batch_completed",
      `Batch ${batch.batch_index + 1}/${batches.length} completed`,
      {
        importId: job.import_id,
        meta: {
          jobId,
          batchId: batch.id,
          processed: result.processed,
          rejected: result.rejected,
        },
      },
    );
  }

  const ts = nowIso();
  await run(
    `UPDATE jobs SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE id = ?`,
    [ts, ts, jobId],
  );
  await updateImport(job.import_id, {
    status: "completed",
    completed_at: ts,
    processed_rows: totalProcessed,
    rejected_rows: totalRejected,
    customers_created: customersCreated,
    orders_created: ordersCreated,
    valid_rows: totalProcessed - totalRejected,
  });
  await recordAudit("import.completed", "Import completed successfully", {
    importId: job.import_id,
    meta: { jobId, processed: totalProcessed, rejected: totalRejected },
  });
}

/** Re-queue failed jobs that still have pending batches (safe restart). */
export async function retryJob(jobId: string): Promise<JobRecord> {
  const job = await getJob(jobId);
  if (!job) throw new Error("Job not found");
  if (job.attempts >= job.max_attempts) {
    throw new Error("Maximum retry attempts exceeded");
  }

  await run(
    `UPDATE jobs SET status = 'QUEUED', last_error = NULL, updated_at = ? WHERE id = ?`,
    [nowIso(), jobId],
  );
  await updateImport(job.import_id, { status: "queued", error_message: null });
  queue.push(jobId);
  void pumpWorker();
  return (await getJob(jobId))!;
}
