import type { GetServerSideProps } from "next";
import axios from "axios";
import { useRouter } from "next/router";
import type { OrderItem, OrderListResult } from "../../lib/domain";
import { STATUS_LABELS } from "../../lib/domain";

interface Props {
  operator: { id: string; name: string; role: string };
  list: OrderListResult | null;
  query: { page: string; status: string; q: string; from: string };
  listError: string;
}

// 旧版订单列表页：getServerSideProps 里用 axios 回打自己的 /api/orders（带 cookie 透传）；
// 表格、筛选、分页、改状态都是 Pages Router 时代的内联写法，样式与 testid 也不是迁移后的契约。
export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  const cookie = ctx.req.headers.cookie ?? "";
  const base = `http://${ctx.req.headers.host}`;
  const me = await axios.get(`${base}/api/me`, {
    headers: { cookie },
    validateStatus: () => true,
  });
  if (me.status !== 200) {
    return {
      redirect: {
        destination: `/login?next=${encodeURIComponent(ctx.resolvedUrl)}`,
        permanent: false,
      },
    };
  }
  const q = ctx.query;
  const query = {
    page: typeof q.page === "string" ? q.page : "",
    status: typeof q.status === "string" ? q.status : "",
    q: typeof q.q === "string" ? q.q : "",
    from: typeof q.from === "string" ? q.from : "",
  };
  const params: Record<string, string> = {};
  for (const k of ["page", "status", "q", "from"] as const) if (query[k]) params[k] = query[k];
  const res = await axios.get(`${base}/api/orders`, {
    params,
    headers: { cookie },
    validateStatus: () => true,
  });
  const list = res.status === 200 ? (res.data as OrderListResult) : null;
  return {
    props: {
      operator: me.data.operator,
      list,
      query,
      listError: list ? "" : "查询参数不合法",
    },
  };
};

function legacyHref(query: Props["query"], patch: Partial<Props["query"]>): string {
  const sp = new URLSearchParams();
  const merged = { ...query, ...patch };
  for (const k of ["page", "status", "q", "from"] as const) if (merged[k]) sp.set(k, merged[k]);
  const s = sp.toString();
  return s ? `/orders?${s}` : "/orders";
}

export default function OrdersPage({ operator, list, query, listError }: Props) {
  const router = useRouter();

  async function changeStatus(order: OrderItem, next: string) {
    await axios.patch(`/api/orders/${order.id}`, { status: next }, { validateStatus: () => true });
    router.replace(router.asPath);
  }

  return (
    <main>
      <h1>订单管理</h1>
      <p>
        {operator.name}（{operator.role === "admin" ? "管理员" : "只读"}）
      </p>
      <form method="get" action="/orders">
        <select name="status" defaultValue={query.status}>
          <option value="">全部状态</option>
          <option value="pending">待处理</option>
          <option value="paid">已支付</option>
          <option value="shipped">已发货</option>
          <option value="cancelled">已取消</option>
        </select>
        <input name="q" defaultValue={query.q} placeholder="订单号或客户名" />
        <input name="from" defaultValue={query.from} placeholder="YYYY-MM-DD" />
        <button type="submit">筛选</button>
      </form>

      {listError ? <p>{listError}</p> : null}
      {list ? (
        <>
          <p>
            共 {list.total} 条，第 {list.page} / {Math.max(1, list.total_pages)} 页
          </p>
          <table data-testid="orders-legacy">
            <thead>
              <tr>
                <th>订单号</th>
                <th>客户</th>
                <th>金额</th>
                <th>状态</th>
                <th>下单日期</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((o) => (
                <tr key={o.id} data-testid={`row-${o.id}`}>
                  <td>{o.order_no}</td>
                  <td>{o.customer_name}</td>
                  <td>¥{(o.amount_cents / 100).toFixed(2)}</td>
                  <td>
                    {STATUS_LABELS[o.status]}
                    {operator.role === "admin" ? (
                      <select
                        data-testid={`legacy-status-${o.id}`}
                        defaultValue={o.status}
                        onChange={(e) => changeStatus(o, e.target.value)}
                      >
                        <option value="pending">待处理</option>
                        <option value="paid">已支付</option>
                        <option value="shipped">已发货</option>
                        <option value="cancelled">已取消</option>
                      </select>
                    ) : null}
                  </td>
                  <td>{o.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <nav>
            {list.page > 1 ? (
              <a data-testid="legacy-prev" href={legacyHref(query, { page: String(list.page - 1) })}>
                上一页
              </a>
            ) : null}
            {list.page < list.total_pages ? (
              <a
                data-testid="legacy-next"
                href={legacyHref(query, { page: String(list.page + 1) })}
              >
                下一页
              </a>
            ) : null}
          </nav>
        </>
      ) : null}
    </main>
  );
}
