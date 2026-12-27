// 订单表（服务端组件）：只负责把 DTO 渲染成带契约 testid 的表格；状态修改交给客户端子组件。
import type { OrderItem } from "@/lib/domain";
import { STATUS_LABELS, formatCents } from "@/lib/domain";
import { OrderStatusSelect } from "./OrderStatusSelect";

export function OrderTable({ orders, editable = true }: { orders: OrderItem[]; editable?: boolean }) {
  if (!orders.length) return <p data-testid="order-empty">暂无订单</p>;
  return (
    <table data-testid="order-table">
      <thead>
        <tr>
          <th>订单号</th>
          <th>客户</th>
          <th>金额</th>
          <th>状态</th>
          <th>下单日期</th>
          {editable ? <th>操作</th> : null}
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id} data-testid={`order-row-${o.id}`}>
            <td data-testid="cell-order-no">{o.order_no}</td>
            <td data-testid="cell-customer">{o.customer_name}</td>
            <td data-testid="cell-amount">{formatCents(o.amount_cents)}</td>
            <td data-testid="cell-status">{STATUS_LABELS[o.status]}</td>
            <td data-testid="cell-created">{o.created_at.slice(0, 10)}</td>
            {editable ? (
              <td>
                <OrderStatusSelect orderId={o.id} status={o.status} />
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
