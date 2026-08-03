import { all, get, run } from "./client";
import { createId, nowIso } from "../id";
import type { AuditEvent } from "../types";

export async function recordAudit(
  type: string,
  message: string,
  opts?: { importId?: string | null; meta?: Record<string, unknown> },
): Promise<AuditEvent> {
  const event: AuditEvent = {
    id: createId("aud"),
    importId: opts?.importId ?? null,
    type,
    message,
    meta: opts?.meta,
    createdAt: nowIso(),
  };

  await run(
    `INSERT INTO audit_events (id, import_id, type, message, meta_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      event.id,
      event.importId ?? null,
      event.type,
      event.message,
      event.meta ? JSON.stringify(event.meta) : null,
      event.createdAt,
    ],
  );

  return event;
}

export async function listAuditEvents(limit = 50, importId?: string): Promise<AuditEvent[]> {
  const rows = importId
    ? await all<{
        id: string;
        import_id: string | null;
        type: string;
        message: string;
        meta_json: string | null;
        created_at: string;
      }>(
        `SELECT * FROM audit_events WHERE import_id = ? ORDER BY created_at DESC LIMIT ?`,
        [importId, limit],
      )
    : await all<{
        id: string;
        import_id: string | null;
        type: string;
        message: string;
        meta_json: string | null;
        created_at: string;
      }>(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?`, [limit]);

  return rows.map((r) => ({
    id: r.id,
    importId: r.import_id,
    type: r.type,
    message: r.message,
    meta: r.meta_json ? (JSON.parse(r.meta_json) as Record<string, unknown>) : undefined,
    createdAt: r.created_at,
  }));
}

export async function getImportRow(id: string) {
  return get<Record<string, unknown>>(`SELECT * FROM imports WHERE id = ?`, [id]);
}
