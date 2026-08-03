import fs from "fs";
import path from "path";
import {
  buildInitialMappings,
  getMappingSuggestionProvider,
} from "../ai/mapping-provider";
import { getUploadDir, ensureDirs } from "../db/client";
import { recordAudit } from "../db/audit";
import { createId, nowIso } from "../id";
import type {
  DatasetProfile,
  DuplicateGroup,
  DuplicateResolution,
  FieldMapping,
  MappingSuggestion,
} from "../types";
import { detectDuplicates } from "./dedupe";
import {
  buildImportPlan,
  createImport,
  getImport,
  loadSourceRows,
  storeSourceRows,
  updateImport,
  type ImportRecord,
} from "./import-service";
import { parseDataset } from "./parse";
import { profileDataset } from "./profile";
import { validateDataset } from "./validate";
import { enqueueImportJob } from "./job-queue";

export async function handleUpload(file: {
  name: string;
  type?: string;
  size: number;
  buffer: Buffer;
}): Promise<ImportRecord> {
  if (file.size === 0) {
    throw new Error("Uploaded file is empty.");
  }

  const maxBytes = Number(process.env.MAX_UPLOAD_BYTES ?? 15 * 1024 * 1024);
  if (file.size > maxBytes) {
    throw new Error(`File exceeds maximum size of ${Math.round(maxBytes / (1024 * 1024))}MB.`);
  }

  const uploadDir = getUploadDir();
  ensureDirs();
  const storedName = `${createId("file")}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const storagePath = path.join(uploadDir, storedName);
  fs.writeFileSync(storagePath, file.buffer);

  const imp = await createImport({
    fileName: storedName,
    originalName: file.name,
    mimeType: file.type,
    fileSize: file.size,
    storagePath,
  });

  try {
    const parsed = parseDataset(file.name, file.buffer, file.type);
    const profile = profileDataset(parsed);

    await storeSourceRows(imp.id, parsed.rows);
    await updateImport(imp.id, {
      status: "inspected",
      detected_format: parsed.format,
      row_count: parsed.rows.length,
      column_count: profile.columnCount,
      profile_json: JSON.stringify(profile),
    });
    await recordAudit("schema.inferred", `Inferred schema for ${profile.columnCount} columns`, {
      importId: imp.id,
      meta: { rowCount: parsed.rows.length },
    });

    return (await getImport(imp.id))!;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to parse uploaded file";
    await updateImport(imp.id, { status: "failed", error_message: message });
    throw new Error(message);
  }
}

export async function loadDemoDataset(which: "small" | "medium"): Promise<ImportRecord> {
  const fileName =
    which === "small" ? "messy-customers-small.csv" : "messy-customers-medium.csv";
  const demoPath = path.join(process.cwd(), "demo-data", fileName);
  if (!fs.existsSync(demoPath)) {
    throw new Error(`Demo dataset not found: ${fileName}. Run npm run demo:generate`);
  }
  const buffer = fs.readFileSync(demoPath);
  return handleUpload({
    name: fileName,
    type: "text/csv",
    size: buffer.length,
    buffer,
  });
}

export async function generateSuggestions(importId: string): Promise<{
  suggestions: MappingSuggestion[];
  mappings: FieldMapping[];
}> {
  const imp = await getImport(importId);
  if (!imp?.profile_json) throw new Error("Import profile not available");

  const profile = JSON.parse(imp.profile_json) as DatasetProfile;
  const provider = getMappingSuggestionProvider();
  const suggestions = await provider.suggest(profile);
  const mappings = buildInitialMappings(profile, suggestions);

  await updateImport(importId, {
    suggestions_json: JSON.stringify(suggestions),
    mappings_json: JSON.stringify(mappings),
    status: "mapped",
  });
  await recordAudit("mapping.suggested", `Generated ${suggestions.length} mapping suggestions`, {
    importId,
    meta: { provider: provider.name },
  });

  return { suggestions, mappings };
}

export async function saveMappings(
  importId: string,
  mappings: FieldMapping[],
): Promise<ImportRecord> {
  const requiredTargets = ["customer.fullName", "order.total"];
  const mappedTargets = new Set(mappings.filter((m) => m.targetField).map((m) => m.targetField));
  for (const req of requiredTargets) {
    if (!mappedTargets.has(req)) {
      throw new Error(`Missing required mapping for ${req}`);
    }
  }

  const approved = mappings.map((m) => ({
    ...m,
    approved: Boolean(m.targetField),
  }));

  await updateImport(importId, {
    mappings_json: JSON.stringify(approved),
    status: "mapped",
  });
  await recordAudit("mapping.approved", "Mapping configuration approved", { importId });
  return (await getImport(importId))!;
}

export async function runValidation(importId: string): Promise<{
  validation: ReturnType<typeof validateDataset> extends infer T
    ? Omit<T, "rows"> & { sampleRows: T extends { rows: infer R } ? R : never }
    : never;
  duplicates: DuplicateGroup[];
  plan: ReturnType<typeof buildImportPlan>;
}> {
  const imp = await getImport(importId);
  if (!imp?.mappings_json) throw new Error("Mappings not configured");

  const mappings = JSON.parse(imp.mappings_json) as FieldMapping[];
  const rows = await loadSourceRows(importId);
  const validation = validateDataset(rows, mappings);
  const duplicates = detectDuplicates(validation.rows, (imp.duplicate_resolution as DuplicateResolution) || "keep_first");
  const plan = buildImportPlan(imp.original_name, validation.rows, duplicates);

  const validationStore = {
    totalRows: validation.totalRows,
    valid: validation.valid,
    warnings: validation.warnings,
    invalid: validation.invalid,
    issues: validation.issues,
  };

  await updateImport(importId, {
    status: "ready",
    validation_json: JSON.stringify(validationStore),
    duplicates_json: JSON.stringify(duplicates),
    plan_json: JSON.stringify(plan),
    valid_rows: validation.valid,
    rejected_rows: validation.invalid,
    warning_rows: validation.warnings,
    duplicate_rows: plan.duplicates,
  });
  await recordAudit("validation.completed", "Validation and duplicate detection completed", {
    importId,
    meta: { ...plan },
  });

  return {
    validation: {
      ...validationStore,
      sampleRows: validation.rows.slice(0, 25),
    },
    duplicates,
    plan,
  };
}

export async function updateDuplicateResolution(
  importId: string,
  groups: DuplicateGroup[],
  defaultResolution?: DuplicateResolution,
): Promise<void> {
  const imp = await getImport(importId);
  if (!imp) throw new Error("Import not found");

  await updateImport(importId, {
    duplicates_json: JSON.stringify(groups),
    duplicate_resolution: defaultResolution ?? imp.duplicate_resolution,
  });

  if (imp.validation_json && imp.mappings_json) {
    const rows = await loadSourceRows(importId);
    const mappings = JSON.parse(imp.mappings_json) as FieldMapping[];
    const validation = validateDataset(rows, mappings);
    const plan = buildImportPlan(imp.original_name, validation.rows, groups);
    await updateImport(importId, {
      plan_json: JSON.stringify(plan),
      duplicate_rows: plan.duplicates,
    });
  }
}

export async function startImport(importId: string) {
  const imp = await getImport(importId);
  if (!imp) throw new Error("Import not found");
  if (!imp.mappings_json || !imp.plan_json) {
    throw new Error("Import is not ready. Complete mapping and validation first.");
  }
  if (imp.status === "processing" || imp.status === "queued") {
    return enqueueImportJob(importId);
  }
  if (imp.status === "completed") {
    throw new Error("Import already completed. Re-uploading creates a new import.");
  }

  return enqueueImportJob(importId);
}

export async function getImportDetail(importId: string) {
  const imp = await getImport(importId);
  if (!imp) return null;

  const { getJobForImport, listBatches } = await import("./job-queue");
  const job = await getJobForImport(importId);
  const batches = job ? await listBatches(job.id) : [];

  const { all } = await import("../db/client");
  const rejected = await all<Record<string, unknown>>(
    `SELECT * FROM rejected_records WHERE import_id = ? ORDER BY row_index ASC LIMIT 200`,
    [importId],
  );
  const { listAuditEvents } = await import("../db/audit");
  const events = await listAuditEvents(100, importId);

  let previewRows: Record<string, unknown>[] = [];
  if (imp.status !== "uploaded") {
    const rows = await loadSourceRows(importId);
    previewRows = rows.slice(0, 50);
  }

  return {
    import: serializeImport(imp),
    job,
    batches,
    rejected,
    events,
    previewRows,
  };
}

export function serializeImport(imp: ImportRecord) {
  return {
    id: imp.id,
    fileName: imp.original_name,
    storedName: imp.file_name,
    mimeType: imp.mime_type,
    fileSize: imp.file_size,
    detectedFormat: imp.detected_format,
    status: imp.status,
    rowCount: imp.row_count,
    columnCount: imp.column_count,
    profile: imp.profile_json ? JSON.parse(imp.profile_json) : null,
    mappings: imp.mappings_json ? JSON.parse(imp.mappings_json) : null,
    suggestions: imp.suggestions_json ? JSON.parse(imp.suggestions_json) : null,
    validation: imp.validation_json ? JSON.parse(imp.validation_json) : null,
    duplicates: imp.duplicates_json ? JSON.parse(imp.duplicates_json) : null,
    plan: imp.plan_json ? JSON.parse(imp.plan_json) : null,
    duplicateResolution: imp.duplicate_resolution,
    errorMessage: imp.error_message,
    processedRows: imp.processed_rows,
    validRows: imp.valid_rows,
    rejectedRows: imp.rejected_rows,
    duplicateRows: imp.duplicate_rows,
    warningRows: imp.warning_rows,
    customersCreated: imp.customers_created,
    ordersCreated: imp.orders_created,
    startedAt: imp.started_at,
    completedAt: imp.completed_at,
    createdAt: imp.created_at,
    updatedAt: imp.updated_at,
  };
}

export async function previewTransforms(importId: string, mappings: FieldMapping[], limit = 20) {
  const rows = await loadSourceRows(importId);
  const sample = rows.slice(0, limit);
  const { transformRow } = await import("./validate");
  return sample.map((raw, idx) => {
    const result = transformRow(idx, raw, mappings);
    return {
      rowIndex: idx,
      raw,
      customer: result.customer,
      order: result.order,
      issues: result.issues,
    };
  });
}

export { nowIso };
