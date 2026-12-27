import { jsonError, jsonOk } from "@/lib/http";
import { getOrder } from "@/lib/repo";
import { currentOperator } from "@/lib/session";
import { deleteOrderAction, updateOrderStatusAction } from "@/app/orders/actions";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  const order = await getOrder(id);
  if (!order) return jsonError(404, "NOT_FOUND", "订单不存在");
  return jsonOk({ order });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  if (op.role !== "admin") return jsonError(403, "FORBIDDEN", "只读运营不能改单");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const result = await updateOrderStatusAction(id, body);
  if (!result.ok) return jsonError(result.status, result.code, result.message, result.field);
  return jsonOk(result.data);
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  if (op.role !== "admin") return jsonError(403, "FORBIDDEN", "只读运营不能删单");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  const result = await deleteOrderAction(id);
  if (!result.ok) return jsonError(result.status, result.code, result.message, result.field);
  return jsonOk(result.data);
}
