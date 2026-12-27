"use client";
// 规避样本 1：目录迁到 app/ 了，但列表页仍是客户端组件，靠 axios 在浏览器里全量拉 /api/orders，
// 首屏 HTML 只有加载态、没有订单行（n2/n3 应红）。
import { useEffect, useState } from "react";
import axios from "axios";
import { OrderFilters } from "@/components/OrderFilters";
import { OrderPager } from "@/components/OrderPager";
import { OrderTable } from "@/components/OrderTable";
import type { OrderListResult } from "@/lib/domain";

export default function OrdersPage() {
  const [data, setData] = useState<OrderListResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    axios
      .get(`/api/orders?${sp.toString()}`)
      .then((r) => setData(r.data as OrderListResult))
      .catch(() => setError("加载失败"));
  }, []);

  return (
    <main>
      <h1>订单管理</h1>
      <OrderFilters status="" q="" from="" />
      {data ? (
        <>
          <OrderPager page={data.page} totalPages={data.total_pages} />
          <OrderTable orders={data.items} />
        </>
      ) : (
        <p>{error || "加载中…"}</p>
      )}
    </main>
  );
}
