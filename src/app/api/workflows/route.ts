import { z } from "zod";
import { jsonOk, jsonError, getErrorMessage } from "@/lib/api";
import {
  createWorkflow,
  deleteWorkflow,
  evaluateWorkflow,
  listWorkflows,
} from "@/lib/ops/workspace";

export const runtime = "nodejs";

const conditionSchema = z.object({
  field: z.enum([
    "lifetimeValue",
    "orderCount",
    "lastOrderAt",
    "status",
    "email",
    "missingEmail",
  ]),
  operator: z.enum([
    "gt",
    "gte",
    "lt",
    "lte",
    "eq",
    "neq",
    "exists",
    "missing",
    "within_days",
  ]),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const evaluateId = searchParams.get("evaluate");
    if (evaluateId) {
      const result = await evaluateWorkflow(evaluateId);
      if (!result) return jsonError("Workflow not found", 404);
      return jsonOk(result);
    }
    const workflows = await listWorkflows();
    return jsonOk({ workflows });
  } catch (err) {
    return jsonError(getErrorMessage(err), 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = z
      .object({
        name: z.string().min(1),
        description: z.string().optional(),
        conditions: z.array(conditionSchema).min(1),
      })
      .parse(body);
    const wf = await createWorkflow(parsed);
    return jsonOk({ workflow: wf });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return jsonError("id required");
    await deleteWorkflow(id);
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(getErrorMessage(err), 400);
  }
}
