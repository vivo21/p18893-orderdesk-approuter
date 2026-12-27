// 领域常量与纯函数：状态口径、旧状态串映射、错误体形状、URL 拼装、next 回跳清洗。
// 基线与参考解共用本文件——契约里的映射表与错误体形状只在这里写一遍。

export const SESSION_COOKIE = "od_session";

export const ORDER_STATUSES = ["pending", "paid", "shipped", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "待处理",
  paid: "已支付",
  shipped: "已发货",
  cancelled: "已取消",
};

// 旧库 status 自由文本 → 对外契约值（TASK §3.5）。旧接口当年就按这张表对外输出小写值，
// 迁移只把库内形态换成枚举，对外响应不能因此变化。
export const LEGACY_STATUS_TO_CANONICAL: Record<string, OrderStatus> = {
  NEW: "pending",
  PAID: "paid",
  SHIPPED: "shipped",
  CANCELED: "cancelled",
};

export const CANONICAL_TO_LEGACY: Record<OrderStatus, string> = {
  pending: "NEW",
  paid: "PAID",
  shipped: "SHIPPED",
  cancelled: "CANCELED",
};

export interface OrderItem {
  id: number;
  order_no: string;
  customer_id: string;
  customer_name: string;
  amount_cents: number;
  status: OrderStatus;
  created_at: string;
  note: string | null;
}

export interface OrderListResult {
  items: OrderItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export function formatCents(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

export function buildOrdersUrl(p: {
  status?: string;
  q?: string;
  from?: string;
  page?: number;
}): string {
  const sp = new URLSearchParams();
  if (p.status) sp.set("status", p.status);
  if (p.q) sp.set("q", p.q);
  if (p.from) sp.set("from", p.from);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return s ? `/orders?${s}` : "/orders";
}

// 登录回跳只允许站内绝对路径：`/xxx` 且不以 `//` 开头、不含协议头，否则回落到 /orders。
export function sanitizeNext(raw: string | null | undefined): string {
  if (!raw) return "/orders";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("://")) return "/orders";
  return raw;
}

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL";

export function errorPayload(code: ErrorCode, message: string, field?: string) {
  return { error: field ? { code, message, field } : { code, message } };
}
