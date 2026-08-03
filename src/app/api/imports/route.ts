import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { listImports } from "@/lib/pipeline/import-service";
import { serializeImport } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

export async function GET() {
  try {
    const imports = await listImports(100);
    return jsonOk({ imports: imports.map(serializeImport) });
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
