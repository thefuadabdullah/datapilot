import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { getCustomer } from "@/lib/ops/workspace";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const detail = await getCustomer(id);
    if (!detail) return jsonError("Customer not found", 404);
    return jsonOk(detail);
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
