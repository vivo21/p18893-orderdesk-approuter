import { jsonError, jsonOk } from "@/lib/http";
import { query } from "@/lib/db";
import { notify } from "@/lib/notify";
import { currentOperator } from "@/lib/session";
import { firstIssueField, updateOrderSchema } from "@/lib/validation";
import type { OrderItem, OrderStatus } from "@/lib/domain";

type Ctx = { params: Promise<{ id: string }> };

interface Row {
  id: string | number;
  order_no: string;
  customer_id: string;
  customer_name: string;
  amount_cents: number;
  status: string;
  created_at: Date | string;
  note: string | null;
}

const COLS = `o.id, o.order_no, o.customer_id, c.name AS customer_name, o.amount_cents, o.status::text AS status, o.created_at, o.note`;

function toItem(r: Row): OrderItem {
  return {
    id: Number(r.id),
    order_no: r.order_no,
    customer_id: r.customer_id,
    customer_name: r.customer_name,
    amount_cents: Number(r.amount_cents),
    status: r.status as OrderStatus,
    created_at: new Date(r.created_at).toISOString(),
    note: r.note ?? null,
  };
}

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function loadOne(id: number): Promise<OrderItem | null> {
  const rows = await query<Row>(`SELECT ${COLS} FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = $1 AND o.deleted_at IS NULL`, [id]);
  return rows[0] ? toItem(rows[0]) : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  const order = await loadOne(id);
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
  if (!parsed.success) return jsonError(422, "VALIDATION", "改单参数非法", firstIssueField(parsed.error));
  const upd = await query<{ id: string | number }>(
    `UPDATE orders SET status = $1::order_status WHERE id = $2 AND deleted_at IS NULL RETURNING id`,
    [parsed.data.status, id],
  );
  if (!upd.length) return jsonError(404, "NOT_FOUND", "订单不存在");
  const order = await loadOne(id);
  if (!order) return jsonError(404, "NOT_FOUND", "订单不存在");
  if (parsed.data.status === "shipped") {
    notify({ kind: "order.status_changed", order_id: order.id, order_no: order.order_no, status: order.status });
  }
  return jsonOk({ order });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  if (op.role !== "admin") return jsonError(403, "FORBIDDEN", "只读运营不能删单");
  const id = parseId((await ctx.params).id);
  if (id === null) return jsonError(404, "NOT_FOUND", "订单不存在");
  const rows = await query<{ id: string | number }>(
    `UPDATE orders SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
    [id],
  );
  if (!rows.length) return jsonError(404, "NOT_FOUND", "订单不存在");
  return jsonOk({ deleted: true });
}
