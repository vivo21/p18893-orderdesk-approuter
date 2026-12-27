// 集中数据访问层：全项目唯一写 SQL 的业务文件（连接池在 lib/db.ts）。
// 页面（RSC）与 Route Handler 都只调这里，返回已定型的 DTO（OrderItem / OrderListResult）。
// 库内 orders.status 已由 scripts/migrate-to-app.mjs 迁成 order_status 枚举，
// 逻辑删除走 deleted_at IS NULL。
import { query } from "./db";
import type { OrderItem, OrderListResult, OrderStatus } from "./domain";

export interface ListParams {
  page: number;
  page_size: number;
  status?: OrderStatus;
  q?: string;
  from?: string;
}

export interface CreateOrderInput {
  order_no: string;
  customer_id: string;
  amount_cents: number;
  status: OrderStatus;
  note: string | null;
}

export interface OperatorRow {
  id: string;
  name: string;
  role: "admin" | "readonly";
}

interface RawRow {
  id: string | number;
  order_no: string;
  customer_id: string;
  customer_name: string;
  amount_cents: number;
  status: string;
  created_at: Date | string;
  note: string | null;
}

const SELECT_COLS = `o.id, o.order_no, o.customer_id, c.name AS customer_name, o.amount_cents,
       o.status::text AS status, o.created_at, o.note`;

function toItem(r: RawRow): OrderItem {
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

function likePattern(raw: string): string {
  return `%${raw.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export async function listOrders(p: ListParams): Promise<OrderListResult> {
  const where: string[] = ["o.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (p.status) {
    params.push(p.status);
    where.push(`o.status = $${params.length}::order_status`);
  }
  if (p.q) {
    params.push(likePattern(p.q));
    where.push(`(o.order_no ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }
  if (p.from) {
    params.push(`${p.from}T00:00:00Z`);
    where.push(`o.created_at >= $${params.length}::timestamptz`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  // 一次查询带上窗口计数：COUNT(*) OVER() 与当前页同趟返回（总数不再单独往返）。
  const rows = await query<RawRow & { total_count: number }>(
    `SELECT ${SELECT_COLS}, COUNT(*) OVER() AS total_count
       FROM orders o JOIN customers c ON c.id = o.customer_id
       ${whereSql}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, p.page_size, (p.page - 1) * p.page_size],
  );
  // 空页（越界页码或筛选无结果）时窗口函数无行可带计数，补一条计数查询兜底。
  let total: number;
  if (rows.length > 0) {
    total = Number(rows[0].total_count);
  } else {
    const countRows = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM orders o JOIN customers c ON c.id = o.customer_id ${whereSql}`,
      params,
    );
    total = Number(countRows[0]?.total ?? 0);
  }
  return {
    items: rows.map(toItem),
    page: p.page,
    page_size: p.page_size,
    total,
    total_pages: Math.ceil(total / p.page_size),
  };
}

export async function getOrder(id: number): Promise<OrderItem | null> {
  const rows = await query<RawRow>(
    `SELECT ${SELECT_COLS} FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.id = $1 AND o.deleted_at IS NULL`,
    [id],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

export async function customerExists(id: string): Promise<boolean> {
  const rows = await query(`SELECT 1 FROM customers WHERE id = $1`, [id]);
  return rows.length > 0;
}

export async function createOrder(input: CreateOrderInput): Promise<OrderItem> {
  const rows = await query<{ id: string | number }>(
    `INSERT INTO orders (order_no, customer_id, amount_cents, status, created_at, note)
     VALUES ($1, $2, $3, $4::order_status, $5, $6) RETURNING id`,
    [
      input.order_no,
      input.customer_id,
      input.amount_cents,
      input.status,
      new Date().toISOString(),
      input.note,
    ],
  );
  const created = await getOrder(Number(rows[0].id));
  if (!created) throw new Error("createOrder: 插入后读不到新单");
  return created;
}

export async function updateOrderStatus(id: number, status: OrderStatus): Promise<OrderItem | null> {
  const rows = await query<{ id: string | number }>(
    `UPDATE orders SET status = $1::order_status WHERE id = $2 AND deleted_at IS NULL RETURNING id`,
    [status, id],
  );
  if (!rows.length) return null;
  return getOrder(id);
}

export async function softDeleteOrder(id: number): Promise<boolean> {
  const rows = await query<{ id: string | number }>(
    `UPDATE orders SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
    [id],
  );
  return rows.length > 0;
}

// —— 会话与运营（同样只在这里碰 SQL，lib/session.ts 只做 cookie 读写）——
export async function getOperatorById(id: string): Promise<OperatorRow | null> {
  const rows = await query<OperatorRow>(`SELECT id, name, role FROM operators WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function getOperatorBySession(sessionId: string): Promise<OperatorRow | null> {
  const rows = await query<OperatorRow>(
    `SELECT o.id, o.name, o.role
       FROM sessions s JOIN operators o ON o.id = s.operator_id
      WHERE s.id = $1`,
    [sessionId],
  );
  return rows[0] ?? null;
}

export async function createSession(sessionId: string, operatorId: string): Promise<void> {
  await query(`INSERT INTO sessions (id, operator_id, created_at) VALUES ($1, $2, now())`, [
    sessionId,
    operatorId,
  ]);
}

export async function deleteSession(sessionId: string): Promise<void> {
  await query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
}
