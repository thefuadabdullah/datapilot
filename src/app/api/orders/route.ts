import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { searchOrders } from "@/lib/ops/workspace";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await searchOrders({
      q: searchParams.get("q") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      minTotal: searchParams.get("minTotal") ? Number(searchParams.get("minTotal")) : undefined,
      maxTotal: searchParams.get("maxTotal") ? Number(searchParams.get("maxTotal")) : undefined,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      page: searchParams.get("page") ? Number(searchParams.get("page")) : 1,
      pageSize: searchParams.get("pageSize") ? Number(searchParams.get("pageSize")) : 25,
      sort: searchParams.get("sort") ?? "date",
      dir: (searchParams.get("dir") as "asc" | "desc") || "desc",
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
