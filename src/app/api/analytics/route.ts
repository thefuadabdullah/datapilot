import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { getAnalytics } from "@/lib/ops/workspace";
import { listAuditEvents } from "@/lib/db/audit";
import { listImports } from "@/lib/pipeline/import-service";
import { serializeImport } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

export async function GET() {
  try {
    const [analytics, events, imports] = await Promise.all([
      getAnalytics(),
      listAuditEvents(20),
      listImports(8),
    ]);
    return jsonOk({
      analytics,
      events,
      recentImports: imports.map(serializeImport),
    });
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
