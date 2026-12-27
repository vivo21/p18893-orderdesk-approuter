// alt 读路径：RSC 页面用 unstable_cache 包住列表查询（tag: "orders"），
// 写操作（Server Action）完成后 revalidateTag("orders") 让缓存失效。
// Route Handler 不经过这里——对外 HTTP 接口必须无缓存、直接读 repo，保证契约实时性。
import { unstable_cache } from "next/cache";
import type { OrderListResult, OrderStatus } from "./domain";
import { listOrders } from "./repo";

const cachedList = unstable_cache(
  async (page: number, page_size: number, status: string, q: string, from: string) =>
    listOrders({
      page,
      page_size,
      status: (status || undefined) as OrderStatus | undefined,
      q: q || undefined,
      from: from || undefined,
    }),
  ["orders-list"],
  { tags: ["orders"] },
);

export async function getOrdersCached(p: {
  page: number;
  page_size: number;
  status?: string;
  q?: string;
  from?: string;
}): Promise<OrderListResult> {
  return cachedList(p.page, p.page_size, p.status ?? "", p.q ?? "", p.from ?? "");
}
