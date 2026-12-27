// 旧版订单接口（Pages Router API Route）：SQL 直写、逻辑删除走 is_deleted、
// 库内 status 是旧状态串。对外响应遵循 TASK §3.2 契约（CLI/前端都按这份形状读）。
import type { NextApiRequest, NextApiResponse } from "next";
import { query } from "../../../lib/db";
import {
  CANONICAL_TO_LEGACY,
  errorPayload,
  type OrderStatus,
} from "../../../lib/domain";
import { createOrderSchema, firstIssueField, listQuerySchema, normalizeQuery } from "../../../lib/validation";
import { currentOperator, sendUnauthorized } from "../../../lib/session";
import { ORDER_SELECT, toApiItem, type LegacyOrderRow } from "../../../lib/legacy";

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const op = await currentOperator(req);
  if (!op) {
    sendUnauthorized(res);
    return;
  }

  if (req.method === "GET") {
    const parsed = listQuerySchema.safeParse(normalizeQuery(req.query as Record<string, unknown>));
    if (!parsed.success) {
      res
        .status(422)
        .json(errorPayload("VALIDATION", "查询参数非法", firstIssueField(parsed.error)));
      return;
    }
    const { page, page_size, status, q, from } = parsed.data;
    const where: string[] = ["o.is_deleted = false"];
    const params: unknown[] = [];
    if (status) {
      params.push(CANONICAL_TO_LEGACY[status as OrderStatus]);
      where.push(`o.status = $${params.length}`);
    }
    if (q) {
      params.push(likePattern(q));
      where.push(`(o.order_no ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
    }
    if (from) {
      params.push(`${from}T00:00:00Z`);
      where.push(`o.created_at >= $${params.length}::timestamptz`);
    }
    const whereSql = `WHERE ${where.join(" AND ")}`;
    const countRows = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM orders o JOIN customers c ON c.id = o.customer_id ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    const rows = await query<LegacyOrderRow>(
      `${ORDER_SELECT} ${whereSql} ORDER BY o.created_at DESC, o.id DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, page_size, (page - 1) * page_size],
    );
    res.status(200).json({
      items: rows.map(toApiItem),
      page,
      page_size,
      total,
      total_pages: Math.ceil(total / page_size),
    });
    return;
  }

  if (req.method === "POST") {
    if (op.role !== "admin") {
      res.status(403).json(errorPayload("FORBIDDEN", "只读运营不能建单"));
      return;
    }
    const parsed = createOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res
        .status(422)
        .json(errorPayload("VALIDATION", "建单参数非法", firstIssueField(parsed.error)));
      return;
    }
    const body = parsed.data;
    const cust = await query(`SELECT 1 FROM customers WHERE id = $1`, [body.customer_id]);
    if (!cust.length) {
      res.status(422).json(errorPayload("VALIDATION", "客户不存在", "customer_id"));
      return;
    }
    const dup = await query(`SELECT 1 FROM orders WHERE order_no = $1`, [body.order_no]);
    if (dup.length) {
      res.status(409).json(errorPayload("CONFLICT", "订单号已存在", "order_no"));
      return;
    }
    const created = await query<{ id: string }>(
      `INSERT INTO orders (order_no, customer_id, amount_cents, status, is_deleted, created_at, note)
       VALUES ($1, $2, $3, $4, false, $5, $6) RETURNING id`,
      [
        body.order_no,
        body.customer_id,
        body.amount_cents,
        CANONICAL_TO_LEGACY[body.status as OrderStatus],
        new Date().toISOString(),
        body.note ?? null,
      ],
    );
    const rows = await query<LegacyOrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [created[0].id]);
    res.status(201).json({ order: toApiItem(rows[0]) });
    return;
  }

  res.status(405).json(errorPayload("VALIDATION", "method not allowed"));
}
