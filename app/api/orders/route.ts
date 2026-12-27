import { jsonError, jsonOk } from "@/lib/http";
import { listOrders } from "@/lib/repo";
import { currentOperator } from "@/lib/session";
import { firstIssueField, listQuerySchema, normalizeQuery } from "@/lib/validation";
import { createOrderAction } from "@/app/orders/actions";

export async function GET(req: Request) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  const url = new URL(req.url);
  const raw: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (!(k in raw)) raw[k] = v;
  }
  const parsed = listQuerySchema.safeParse(normalizeQuery(raw));
  if (!parsed.success) {
    return jsonError(422, "VALIDATION", "查询参数非法", firstIssueField(parsed.error));
  }
  const data = await listOrders(parsed.data);
  return jsonOk(data);
}

export async function POST(req: Request) {
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const result = await createOrderAction(body);
  if (!result.ok) return jsonError(result.status, result.code, result.message, result.field);
  return jsonOk(result.data, 201);
}
