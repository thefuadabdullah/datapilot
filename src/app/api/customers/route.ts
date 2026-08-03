import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import { searchCustomers, getCustomer } from "@/lib/ops/workspace";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await searchCustomers({
      q: searchParams.get("q") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      minLtv: searchParams.get("minLtv") ? Number(searchParams.get("minLtv")) : undefined,
      hasEmail:
        searchParams.get("hasEmail") === "true"
          ? true
          : searchParams.get("hasEmail") === "false"
            ? false
            : undefined,
      page: searchParams.get("page") ? Number(searchParams.get("page")) : 1,
      pageSize: searchParams.get("pageSize") ? Number(searchParams.get("pageSize")) : 25,
      sort: searchParams.get("sort") ?? "created",
      dir: (searchParams.get("dir") as "asc" | "desc") || "desc",
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}
