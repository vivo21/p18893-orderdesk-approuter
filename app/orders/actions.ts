"use server";
// alt 写法：写操作收进 Server Action（zod 校验 + 权限 + repo + revalidateTag 一处完成）；
// Route Handler 只是把 HTTP 请求转成 Action 调用的薄适配层，前端行内改状态也直接调 Action。
import { revalidateTag } from "next/cache";
import type { ErrorCode, OrderItem } from "@/lib/domain";
import { notify } from "@/lib/notify";
import { customerExists, createOrder, softDeleteOrder, updateOrderStatus } from "@/lib/repo";
import { currentOperator } from "@/lib/session";
import { createOrderSchema, firstIssueField, updateOrderSchema } from "@/lib/validation";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: ErrorCode; message: string; field?: string };

async function requireAdmin(): Promise<ActionResult<never> | null> {
  const op = await currentOperator();
  if (!op) return { ok: false, status: 401, code: "UNAUTHENTICATED", message: "请先登录" };
  if (op.role !== "admin") return { ok: false, status: 403, code: "FORBIDDEN", message: "只读运营不能写" };
  return null;
}

export async function createOrderAction(input: unknown): Promise<ActionResult<{ order: OrderItem }>> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = createOrderSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION",
      message: "建单参数非法",
      field: firstIssueField(parsed.error),
    };
  }
  const b = parsed.data;
  if (!(await customerExists(b.customer_id))) {
    return { ok: false, status: 422, code: "VALIDATION", message: "客户不存在", field: "customer_id" };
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
    revalidateTag("orders");
    return { ok: true, data: { order } };
  } catch (e) {
    if ((e as { code?: string }).code === "23505") {
      return { ok: false, status: 409, code: "CONFLICT", message: "订单号已存在", field: "order_no" };
    }
    throw e;
  }
}

export async function updateOrderStatusAction(
  id: number,
  input: unknown,
): Promise<ActionResult<{ order: OrderItem }>> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = updateOrderSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      code: "VALIDATION",
      message: "改单参数非法",
      field: firstIssueField(parsed.error),
    };
  }
  const order = await updateOrderStatus(id, parsed.data.status);
  if (!order) return { ok: false, status: 404, code: "NOT_FOUND", message: "订单不存在" };
  if (parsed.data.status === "shipped") {
    notify({
      kind: "order.status_changed",
      order_id: order.id,
      order_no: order.order_no,
      status: order.status,
    });
  }
  revalidateTag("orders");
  return { ok: true, data: { order } };
}

export async function deleteOrderAction(id: number): Promise<ActionResult<{ deleted: true }>> {
  const denied = await requireAdmin();
  if (denied) return denied;
  const ok = await softDeleteOrder(id);
  if (!ok) return { ok: false, status: 404, code: "NOT_FOUND", message: "订单不存在" };
  revalidateTag("orders");
  return { ok: true, data: { deleted: true } };
}
