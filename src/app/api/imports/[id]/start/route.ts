import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { startImport } from "@/lib/pipeline/orchestrator";
import { getJobForImport, listBatches, retryJob } from "@/lib/pipeline/job-queue";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    if (body?.action === "retry") {
      const job = await getJobForImport(id);
      if (!job) return jsonError("No job to retry", 404);
      const retried = await retryJob(job.id);
      return jsonOk({ job: retried });
    }
    const job = await startImport(id);
    return jsonOk({ job });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const job = await getJobForImport(id);
    if (!job) return jsonOk({ job: null, batches: [] });
    const batches = await listBatches(job.id);
    return jsonOk({ job, batches });
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
