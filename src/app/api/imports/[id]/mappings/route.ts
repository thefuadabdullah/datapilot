import { z } from "zod";
import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { previewTransforms, saveMappings, serializeImport, getImportDetail } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

const mappingSchema = z.object({
  sourceField: z.string(),
  targetField: z.string().nullable(),
  transforms: z.array(z.string()),
  approved: z.boolean().optional(),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const mappings = z.array(mappingSchema).parse(body.mappings);
    const imp = await saveMappings(id, mappings as never);
    return jsonOk({ import: serializeImport(imp) });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (body.action === "preview") {
      const mappings = z.array(mappingSchema).parse(body.mappings);
      const preview = await previewTransforms(id, mappings as never, body.limit ?? 20);
      return jsonOk({ preview });
    }
    const detail = await getImportDetail(id);
    return jsonOk(detail);
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}
