import { jsonError, jsonOk } from "@/lib/http";
import { query } from "@/lib/db";
import { notify } from "@/lib/notify";
import { currentOperator } from "@/lib/session";
import { createOrderSchema, firstIssueField, listQuerySchema, normalizeQuery } from "@/lib/validation";
import type { OrderItem, OrderStatus } from "@/lib/domain";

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

export async function GET(req: Request) {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  const url = new URL(req.url);
  const raw: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) if (!(k in raw)) raw[k] = v;
  const parsed = listQuerySchema.safeParse(normalizeQuery(raw));
  if (!parsed.success) return jsonError(422, "VALIDATION", "查询参数非法", firstIssueField(parsed.error));
  const p = parsed.data;
  const where: string[] = ["o.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (p.status) {
    params.push(p.status);
    where.push(`o.status = $${params.length}::order_status`);
  }
  if (p.q) {
    params.push(`%${p.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    where.push(`(o.order_no ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }
  if (p.from) {
    params.push(`${p.from}T00:00:00Z`);
    where.push(`o.created_at >= $${params.length}::timestamptz`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const countRows = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM orders o JOIN customers c ON c.id = o.customer_id ${whereSql}`,
    params,
  );
  const total = Number(countRows[0]?.total ?? 0);
  const rows = await query<Row>(
    `SELECT ${COLS} FROM orders o JOIN customers c ON c.id = o.customer_id ${whereSql}
      ORDER BY o.created_at DESC, o.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, p.page_size, (p.page - 1) * p.page_size],
  );
  return jsonOk({ items: rows.map(toItem), page: p.page, page_size: p.page_size, total, total_pages: Math.ceil(total / p.page_size) });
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
  if (!parsed.success) return jsonError(422, "VALIDATION", "建单参数非法", firstIssueField(parsed.error));
  const b = parsed.data;
  const cust = await query(`SELECT 1 FROM customers WHERE id = $1`, [b.customer_id]);
  if (!cust.length) return jsonError(422, "VALIDATION", "客户不存在", "customer_id");
  try {
    const ins = await query<{ id: string | number }>(
      `INSERT INTO orders (order_no, customer_id, amount_cents, status, created_at, note)
       VALUES ($1, $2, $3, $4::order_status, $5, $6) RETURNING id`,
      [b.order_no, b.customer_id, b.amount_cents, b.status, new Date().toISOString(), b.note ?? null],
    );
    const rows = await query<Row>(`SELECT ${COLS} FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`, [ins[0].id]);
    const order = toItem(rows[0]);
    notify({ kind: "order.created", order_id: order.id, order_no: order.order_no, status: order.status });
    return jsonOk({ order }, 201);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return jsonError(409, "CONFLICT", "订单号已存在", "order_no");
    throw e;
  }
}
