import { redirect } from "next/navigation";
import { currentOperator } from "@/lib/session";
import { query } from "@/lib/db";
import { listQuerySchema, normalizeQuery } from "@/lib/validation";
import { OrderFilters } from "@/components/OrderFilters";
import { OrderPager } from "@/components/OrderPager";
import { OrderTable } from "@/components/OrderTable";
import type { OrderItem, OrderListResult, OrderStatus } from "@/lib/domain";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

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

async function loadList(p: { page: number; page_size: number; status?: OrderStatus; q?: string; from?: string }): Promise<OrderListResult> {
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
    `SELECT o.id, o.order_no, o.customer_id, c.name AS customer_name, o.amount_cents,
            o.status::text AS status, o.created_at, o.note
       FROM orders o JOIN customers c ON c.id = o.customer_id
       ${whereSql}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, p.page_size, (p.page - 1) * p.page_size],
  );
  const items: OrderItem[] = rows.map((r) => ({
    id: Number(r.id),
    order_no: r.order_no,
    customer_id: r.customer_id,
    customer_name: r.customer_name,
    amount_cents: Number(r.amount_cents),
    status: r.status as OrderStatus,
    created_at: new Date(r.created_at).toISOString(),
    note: r.note ?? null,
  }));
  return { items, page: p.page, page_size: p.page_size, total, total_pages: Math.ceil(total / p.page_size) };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const op = await currentOperator();
  if (!op) {
    const qs = new URLSearchParams();
    for (const k of ["page", "status", "q", "from"]) {
      const v = sp[k];
      if (typeof v === "string" && v !== "") qs.set(k, v);
    }
    const s = qs.toString();
    redirect(`/login?next=${encodeURIComponent("/orders" + (s ? `?${s}` : ""))}`);
  }
  const parsed = listQuerySchema.safeParse(normalizeQuery(sp));
  const result = parsed.success ? await loadList(parsed.data) : null;
  const status = parsed.success ? parsed.data.status ?? "" : "";
  const q = parsed.success ? parsed.data.q ?? "" : "";
  const from = parsed.success ? parsed.data.from ?? "" : "";
  return (
    <main>
      <h1>订单管理</h1>
      <p>{op.name}（{op.role === "admin" ? "管理员" : "只读"}）</p>
      <OrderFilters status={status} q={q} from={from} />
      {result ? (
        <>
          <OrderPager page={result.page} totalPages={result.total_pages} status={status} q={q} from={from} />
          <OrderTable orders={result.items} />
        </>
      ) : (
        <p data-testid="query-error">查询参数不合法</p>
      )}
    </main>
  );
}
