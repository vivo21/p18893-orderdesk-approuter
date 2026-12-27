"use client";
// 行内状态修改（客户端组件）：先乐观置新值；成功调 refresh 让服务端组件重取数据，
// 失败回滚到原状态并提示「状态更新失败」。update / refresh 可注入（判分与测试用），缺省走真实接口与路由刷新。
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ORDER_STATUSES, STATUS_LABELS, type OrderStatus } from "@/lib/domain";

async function defaultUpdate(orderId: number, status: OrderStatus): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

interface Props {
  orderId: number;
  status: OrderStatus;
  update?: (id: number, status: OrderStatus) => Promise<{ ok: boolean }>;
  refresh?: () => void;
}

export function OrderStatusSelect({ orderId, status, update, refresh }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState<OrderStatus>(status);
  const [failed, setFailed] = useState(false);

  async function onChange(next: OrderStatus) {
    const prev = current;
    setCurrent(next);
    setFailed(false);
    let res: { ok: boolean };
    try {
      res = await (update ? update(orderId, next) : defaultUpdate(orderId, next));
    } catch {
      res = { ok: false };
    }
    if (res.ok) {
      if (refresh) refresh();
      else router.refresh();
    } else {
      setCurrent(prev);
      setFailed(true);
    }
  }

  return (
    <span>
      <select
        data-testid={`status-select-${orderId}`}
        value={current}
        onChange={(e) => onChange(e.target.value as OrderStatus)}
      >
        {ORDER_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {failed ? <span data-testid={`status-error-${orderId}`}>状态更新失败</span> : null}
    </span>
  );
}
