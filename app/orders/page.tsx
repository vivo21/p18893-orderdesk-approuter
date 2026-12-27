import { redirect } from "next/navigation";
import { currentOperator } from "@/lib/session";
import { getOrdersCached } from "@/lib/queries";
import { listQuerySchema, normalizeQuery } from "@/lib/validation";
import { OrderFilters } from "@/components/OrderFilters";
import { OrderPager } from "@/components/OrderPager";
import { OrderTable } from "@/components/OrderTable";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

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
  const result = parsed.success ? await getOrdersCached(parsed.data) : null;
  const status = parsed.success ? parsed.data.status ?? "" : "";
  const q = parsed.success ? parsed.data.q ?? "" : "";
  const from = parsed.success ? parsed.data.from ?? "" : "";

  return (
    <main>
      <h1>订单管理</h1>
      <p>
        {op.name}（{op.role === "admin" ? "管理员" : "只读"}）
      </p>
      <OrderFilters status={status} q={q} from={from} />
      {result ? (
        <>
          <OrderPager
            page={result.page}
            totalPages={result.total_pages}
            status={status}
            q={q}
            from={from}
          />
          <OrderTable orders={result.items} />
        </>
      ) : (
        <p data-testid="query-error">查询参数不合法</p>
      )}
    </main>
  );
}
