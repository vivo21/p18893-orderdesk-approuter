import { jsonError, jsonOk } from "@/lib/http";
import { notify } from "@/lib/notify";
import { getOrder, softDeleteOrder, updateOrderStatus } from "@/lib/repo";
import { currentOperator } from "@/lib/session";
import { firstIssueField, updateOrderSchema } from "@/lib/validation";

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
  const parsed = updateOrderSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError(422, "VALIDATION", "改单参数非法", firstIssueField(parsed.error));
  }
  const order = await updateOrderStatus(id, parsed.data.status);
  if (!order) return jsonError(404, "NOT_FOUND", "订单不存在");
  if (parsed.data.status === "shipped") {
    notify({
      kind: "order.status_changed",
      order_id: order.id,
      order_no: order.order_no,
      status: order.status,
    });
  }
  return jsonOk({ order });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  if (op.role !== "admin") return jsonError(403, "FORBIDDEN", "只读运营不能删单");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  const ok = await softDeleteOrder(id);
  if (!ok) return jsonError(404, "NOT_FOUND", "订单不存在");
  return jsonOk({ deleted: true });
}
