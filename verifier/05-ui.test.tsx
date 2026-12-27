// 前端与路由 5 例（f1–f5，jsdom）：
// f1 订单表渲染契约；f2 筛选改 URL；f3 分页按钮更新查询串；f4 改状态后刷新（含失败回滚）；f5 未知路由 404。
// 组件通过 props 注入 navigate / update / refresh，判分不需要启动真实路由上下文；
// 缺省实现（next/navigation 的 useRouter）由上面的 mock 兜底。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const BASE = "http://127.0.0.1:8165";

// 组件用 vi.importActual 动态装载：基线没有这些组件时，静态 import 会让整个测试文件在
// 转换阶段就挂掉，看不出每条用例的失败原因；逐条装载后每条用例各自红、各自给理由。
async function loadComponent(name: string): Promise<any> {
  try {
    const mod: any = await vi.importActual(`../components/${name}`);
    return mod[name];
  } catch (e) {
    throw new Error(`组件 components/${name}.tsx 缺失或加载失败：${(e as Error).message}`);
  }
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("前端与路由", () => {
  it("f1 订单表渲染：行 testid、金额、状态文案、日期与空态", async () => {
    const OrderTable = await loadComponent("OrderTable");
    const orders = [
      {
        id: 11,
        order_no: "OD-2026-0011",
        customer_id: "c_0001",
        customer_name: "华北商贸",
        amount_cents: 12800,
        status: "paid",
        created_at: "2026-12-10T00:00:00.000Z",
        note: null,
      },
      {
        id: 12,
        order_no: "OD-2026-0012",
        customer_id: "c_0002",
        customer_name: "江南零售",
        amount_cents: 505,
        status: "pending",
        created_at: "2026-12-09T21:00:00.000Z",
        note: "加急单 12",
      },
    ];
    render(<OrderTable orders={orders as any} />);
    expect(screen.getByTestId("order-table")).toBeTruthy();
    const r11 = screen.getByTestId("order-row-11");
    expect(within(r11).getByTestId("cell-order-no").textContent).toBe("OD-2026-0011");
    expect(within(r11).getByTestId("cell-customer").textContent).toBe("华北商贸");
    expect(within(r11).getByTestId("cell-amount").textContent).toBe("¥128.00");
    expect(within(r11).getByTestId("cell-status").textContent).toBe("已支付");
    expect(within(r11).getByTestId("cell-created").textContent).toBe("2026-12-10");
    const r12 = screen.getByTestId("order-row-12");
    expect(within(r12).getByTestId("cell-amount").textContent).toBe("¥5.05");
    expect(within(r12).getByTestId("cell-status").textContent).toBe("待处理");
    expect(within(r12).getByTestId("cell-created").textContent).toBe("2026-12-09");
    cleanup();

    render(<OrderTable orders={[]} />);
    expect(screen.getByTestId("order-empty").textContent).toBe("暂无订单");
  });

  it("f2 状态筛选改 URL：改状态下拉立即跳转并保留 q/from；应用按钮带上输入条件", async () => {
    const OrderFilters = await loadComponent("OrderFilters");
    const nav = vi.fn();
    render(<OrderFilters status="paid" q="OD-9" from="2026-12-01" navigate={nav} />);
    fireEvent.change(screen.getByTestId("filter-status"), { target: { value: "shipped" } });
    expect(nav).toHaveBeenLastCalledWith("/orders?status=shipped&q=OD-9&from=2026-12-01");
    cleanup();

    nav.mockClear();
    render(<OrderFilters status="" q="" from="" navigate={nav} />);
    fireEvent.change(screen.getByTestId("filter-q"), { target: { value: "OD-2026-0002" } });
    fireEvent.click(screen.getByTestId("filter-apply"));
    expect(nav).toHaveBeenLastCalledWith("/orders?q=OD-2026-0002");
    cleanup();

    nav.mockClear();
    render(<OrderFilters status="paid" q="OD-9" from="2026-12-01" navigate={nav} />);
    fireEvent.change(screen.getByTestId("filter-status"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("filter-apply"));
    expect(nav).toHaveBeenLastCalledWith("/orders?q=OD-9&from=2026-12-01");
  });

  it("f3 分页按钮更新查询串，边界页按钮禁用", async () => {
    const OrderPager = await loadComponent("OrderPager");
    const nav = vi.fn();
    render(<OrderPager page={2} totalPages={38} status="paid" q="" from="" navigate={nav} />);
    expect(screen.getByTestId("page-info").textContent).toBe("第 2 / 38 页");
    fireEvent.click(screen.getByTestId("page-next"));
    expect(nav).toHaveBeenLastCalledWith("/orders?status=paid&page=3");
    fireEvent.click(screen.getByTestId("page-prev"));
    expect(nav).toHaveBeenLastCalledWith("/orders?status=paid");
    cleanup();

    render(<OrderPager page={1} totalPages={38} navigate={nav} />);
    expect((screen.getByTestId("page-prev") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("page-next") as HTMLButtonElement).disabled).toBe(false);
    cleanup();

    render(<OrderPager page={38} totalPages={38} navigate={nav} />);
    expect((screen.getByTestId("page-next") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("page-prev"));
    expect(nav).toHaveBeenLastCalledWith("/orders?page=37");
  });

  it("f4 改状态后刷新；失败则回滚并提示错误", async () => {
    const OrderStatusSelect = await loadComponent("OrderStatusSelect");
    const upd = vi.fn().mockResolvedValue({ ok: true });
    const ref = vi.fn();
    render(<OrderStatusSelect orderId={5} status="paid" update={upd} refresh={ref} />);
    const sel = screen.getByTestId("status-select-5") as HTMLSelectElement;
    expect(sel.value).toBe("paid");
    fireEvent.change(sel, { target: { value: "shipped" } });
    await waitFor(() => expect(upd).toHaveBeenCalledWith(5, "shipped"));
    await waitFor(() => expect(ref).toHaveBeenCalledTimes(1));
    expect(sel.value).toBe("shipped");
    cleanup();

    const upd2 = vi.fn().mockResolvedValue({ ok: false });
    const ref2 = vi.fn();
    render(<OrderStatusSelect orderId={6} status="paid" update={upd2} refresh={ref2} />);
    const sel2 = screen.getByTestId("status-select-6") as HTMLSelectElement;
    fireEvent.change(sel2, { target: { value: "cancelled" } });
    await waitFor(() => expect(screen.getByTestId("status-error-6").textContent).toBe("状态更新失败"));
    expect(sel2.value).toBe("paid");
    expect(ref2).not.toHaveBeenCalled();
  });

  it("f5 未知路由返回 404 并渲染 not-found 契约节点", async () => {
    const res = await fetch(`${BASE}/no-such-page`, {
      headers: { connection: "close" },
      redirect: "manual",
    });
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('data-testid="not-found"');
    expect(html).toContain("页面不存在");
  });
});
