import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { runValidation, updateDuplicateResolution } from "@/lib/pipeline/orchestrator";
import type { DuplicateGroup, DuplicateResolution } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await runValidation(id);
    return jsonOk(result);
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      duplicates?: DuplicateGroup[];
      defaultResolution?: DuplicateResolution;
    };
    if (!body.duplicates) return jsonError("duplicates array required");
    await updateDuplicateResolution(id, body.duplicates, body.defaultResolution);
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}
