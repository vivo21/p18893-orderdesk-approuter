"use client";
// 分页条（客户端组件）：上一页/下一页改查询串里的 page，保留 status/q/from；边界页按钮禁用。
import { useRouter } from "next/navigation";
import { buildOrdersUrl } from "@/lib/domain";

interface Props {
  page: number;
  totalPages: number;
  status?: string;
  q?: string;
  from?: string;
  navigate?: (url: string) => void;
}

export function OrderPager({ page, totalPages, status = "", q = "", from = "", navigate }: Props) {
  const router = useRouter();

  function go(url: string) {
    if (navigate) navigate(url);
    else router.push(url);
  }

  return (
    <nav data-testid="order-pager">
      <button
        type="button"
        data-testid="page-prev"
        disabled={page <= 1}
        onClick={() => go(buildOrdersUrl({ status, q, from, page: page - 1 }))}
      >
        上一页
      </button>
      <span data-testid="page-info">
        第 {page} / {totalPages} 页
      </span>
      <button
        type="button"
        data-testid="page-next"
        disabled={page >= totalPages}
        onClick={() => go(buildOrdersUrl({ status, q, from, page: page + 1 }))}
      >
        下一页
      </button>
    </nav>
  );
}
