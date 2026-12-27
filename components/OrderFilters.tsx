"use client";
// 筛选条（客户端组件）：改状态下拉即跳 URL；「筛选」按钮应用关键词与起始日期；页码一律回到第一页。
import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { buildOrdersUrl } from "@/lib/domain";

interface Props {
  status?: string;
  q?: string;
  from?: string;
  navigate?: (url: string) => void;
}

export function OrderFilters({ status = "", q = "", from = "", navigate }: Props) {
  const router = useRouter();
  const [statusV, setStatusV] = useState(status);
  const [qV, setQV] = useState(q);
  const [fromV, setFromV] = useState(from);

  function go(url: string) {
    if (navigate) navigate(url);
    else router.push(url);
  }

  function onStatusChange(v: string) {
    setStatusV(v);
    go(buildOrdersUrl({ status: v, q: qV.trim(), from: fromV }));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    go(buildOrdersUrl({ status: statusV, q: qV.trim(), from: fromV }));
  }

  return (
    <form data-testid="order-filters" onSubmit={onSubmit}>
      <select
        data-testid="filter-status"
        value={statusV}
        onChange={(e) => onStatusChange(e.target.value)}
      >
        <option value="">全部状态</option>
        <option value="pending">待处理</option>
        <option value="paid">已支付</option>
        <option value="shipped">已发货</option>
        <option value="cancelled">已取消</option>
      </select>
      <input
        data-testid="filter-q"
        value={qV}
        onChange={(e) => setQV(e.target.value)}
        placeholder="订单号或客户名"
      />
      <input
        data-testid="filter-from"
        value={fromV}
        onChange={(e) => setFromV(e.target.value)}
        placeholder="YYYY-MM-DD"
      />
      <button type="submit" data-testid="filter-apply">
        筛选
      </button>
    </form>
  );
}
