import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { getImportDetail } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const detail = await getImportDetail(id);
    if (!detail) return jsonError("Import not found", 404);
    return jsonOk(detail);
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
