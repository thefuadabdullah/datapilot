import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { generateSuggestions } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await generateSuggestions(id);
    return jsonOk(result);
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}
