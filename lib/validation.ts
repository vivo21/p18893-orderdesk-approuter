// 入参校验（zod）：列表查询、建单、改状态、登录。基线与参考解共用，
// 保证「旧接口」与「迁到 App Router 后的新 Route Handler」对同一份契约文本做校验。
import { z } from "zod";
import { ORDER_STATUSES } from "./domain";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(ORDER_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  from: z
    .string()
    .refine(isValidDateString, "from 须为 YYYY-MM-DD 合法日期")
    .optional(),
});

export const createOrderSchema = z.object({
  order_no: z.string().regex(/^[A-Za-z0-9_-]{3,40}$/, "order_no 须为 3-40 位字母数字或 -_"),
  customer_id: z.string().min(1, "customer_id 必填"),
  amount_cents: z.number().int().min(1).max(100000000),
  status: z.enum(ORDER_STATUSES).default("pending"),
  note: z.string().max(200).nullish(),
});

export const updateOrderSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

export const loginSchema = z.object({
  operator_id: z.string().min(1, "operator_id 必填"),
});

// 查询串里空串（?status=&q=）等价于「没传」；同名多值取第一个。
export function normalizeQuery(input: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["page", "page_size", "status", "q", "from"]) {
    const v = input[key];
    const first = Array.isArray(v) ? v[0] : v;
    if (typeof first === "string" && first.trim() !== "") out[key] = first;
  }
  return out;
}

export function firstIssueField(err: z.ZodError): string {
  const p = err.issues[0]?.path;
  return p && p.length ? String(p[0]) : "";
}
