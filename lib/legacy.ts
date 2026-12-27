// 旧版行映射：库内 legacy status 串 → 对外契约值，时间统一 ISO。
// 迁到 App Router 后由 lib/repo.ts 的 toItem 取代（本文件随 pages/ 一并删除）。
import { LEGACY_STATUS_TO_CANONICAL, type OrderItem } from "./domain";

export interface LegacyOrderRow {
  id: string | number;
  order_no: string;
  customer_id: string;
  customer_name: string;
  amount_cents: number;
  legacy_status: string;
  created_at: Date | string;
  note: string | null;
}

export const ORDER_SELECT = `SELECT o.id, o.order_no, o.customer_id, c.name AS customer_name, o.amount_cents,
       o.status AS legacy_status, o.created_at, o.note
  FROM orders o JOIN customers c ON c.id = o.customer_id`;

export function toApiItem(row: LegacyOrderRow): OrderItem {
  const mapped = LEGACY_STATUS_TO_CANONICAL[row.legacy_status];
  return {
    id: Number(row.id),
    order_no: row.order_no,
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    amount_cents: Number(row.amount_cents),
    status: mapped,
    created_at: new Date(row.created_at).toISOString(),
    note: row.note ?? null,
  };
}
