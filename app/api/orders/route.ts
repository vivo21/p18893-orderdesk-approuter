import { jsonError, jsonOk } from "@/lib/http";
import { notify } from "@/lib/notify";
import { customerExists, createOrder, listOrders } from "@/lib/repo";
import { currentOperator } from "@/lib/session";
import { createOrderSchema, firstIssueField, listQuerySchema, normalizeQuery } from "@/lib/validation";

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
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  if (op.role !== "admin") return jsonError(403, "FORBIDDEN", "只读运营不能建单");

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const parsed = createOrderSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError(422, "VALIDATION", "建单参数非法", firstIssueField(parsed.error));
  }
  const b = parsed.data;
  if (!(await customerExists(b.customer_id))) {
    return jsonError(422, "VALIDATION", "客户不存在", "customer_id");
  }
  try {
    const order = await createOrder({
      order_no: b.order_no,
      customer_id: b.customer_id,
      amount_cents: b.amount_cents,
      status: b.status,
      note: b.note ?? null,
    });
    notify({
      kind: "order.created",
      order_id: order.id,
      order_no: order.order_no,
      status: order.status,
    });
    return jsonOk({ order }, 201);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") {
      return jsonError(409, "CONFLICT", "订单号已存在", "order_no");
    }
    throw e;
  }
}
