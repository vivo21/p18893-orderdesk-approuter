// 通知桩（TASK §3.9 桩替换点）：真实系统这里会发邮件/短信，题包内改成内存队列，
// 判分不依赖外部服务，也不去断言它——但调用点（建单、转已发货）保留在原位。
export interface NotifyEvent {
  kind: "order.created" | "order.status_changed";
  order_id: number;
  order_no: string;
  status: string;
}

const events: NotifyEvent[] = [];

export function notify(ev: NotifyEvent): void {
  events.push(ev);
}

export function sentNotifications(): NotifyEvent[] {
  return events.slice();
}

export function clearNotifications(): void {
  events.length = 0;
}
