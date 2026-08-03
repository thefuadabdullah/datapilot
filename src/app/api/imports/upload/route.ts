import { jsonError, jsonOk, getErrorMessage } from "@/lib/api";
import { handleUpload, loadDemoDataset, serializeImport } from "@/lib/pipeline/orchestrator";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { demo?: "small" | "medium" };
      if (body.demo === "small" || body.demo === "medium") {
        const imp = await loadDemoDataset(body.demo);
        return jsonOk({ import: serializeImport(imp) });
      }
      return jsonError("Provide demo: 'small' | 'medium' or upload a file");
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!file || !(file instanceof File)) {
      return jsonError("No file uploaded. Attach a CSV, XLSX, or JSON file.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const imp = await handleUpload({
      name: file.name,
      type: file.type,
      size: file.size,
      buffer,
    });

    return jsonOk({ import: serializeImport(imp) });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}
