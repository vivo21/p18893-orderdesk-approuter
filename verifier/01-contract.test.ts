// 契约回归 7 例（r1–r7）：旧 /api/orders 的对外契约（分页字段、筛选兼容、201/422/401/404、软删不可见）
// 在迁移前后逐字段一致。期望值由 harness 的全量 oracle 独立算出，不由被测 SQL 反推。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  allVisibleOrders,
  api,
  closePool,
  errBody,
  errorCode,
  errorField,
  expectedList,
  login,
  q,
  resetDb,
  scalar,
  schemaInfo,
} from "./harness";

let admin: { cookie: string; operator: any };

beforeAll(async () => {
  await resetDb();
  admin = await login("op_0001");
});

afterAll(async () => {
  await closePool();
});

describe("契约回归", () => {
  it("r1 GET /api/orders 分页字段与旧版逐字段相等", async () => {
    const rows = await allVisibleOrders();
    const page1 = expectedList(rows, {});
    expect(rows.length).toBe(760);
    expect(page1.total_pages).toBe(38);

    const res = await api("GET", "/api/orders", { cookie: admin.cookie });
    expect(res.status, errBody(res)).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["items", "page", "page_size", "total", "total_pages"]);
    expect(res.body).toEqual(page1);

    const itemKeys = ["amount_cents", "created_at", "customer_id", "customer_name", "id", "note", "order_no", "status"];
    for (const it of res.body.items) expect(Object.keys(it).sort()).toEqual(itemKeys);

    const res2 = await api("GET", "/api/orders?page=2", { cookie: admin.cookie });
    expect(res2.status, errBody(res2)).toBe(200);
    expect(res2.body).toEqual(expectedList(rows, { page: 2 }));
    expect(res2.body.page_size).toBe(20);
  });

  it("r2 status/q/from 筛选兼容且与 oracle 一致", async () => {
    const rows = await allVisibleOrders();

    const paid = await api("GET", "/api/orders?status=paid&page_size=100", { cookie: admin.cookie });
    expect(paid.status, errBody(paid)).toBe(200);
    const expPaid = expectedList(rows, { status: "paid", page_size: 100 });
    expect(expPaid.total).toBe(240);
    expect(paid.body).toEqual(expPaid);

    const byNo = await api("GET", "/api/orders?q=OD-2026-0001", { cookie: admin.cookie });
    expect(byNo.status, errBody(byNo)).toBe(200);
    expect(byNo.body).toEqual(expectedList(rows, { q: "OD-2026-0001" }));
    expect(byNo.body.total).toBe(1);
    expect(byNo.body.items[0].order_no).toBe("OD-2026-0001");

    const byCustomer = await api(
      "GET",
      `/api/orders?q=${encodeURIComponent("江南")}&page_size=100`,
      { cookie: admin.cookie },
    );
    expect(byCustomer.status, errBody(byCustomer)).toBe(200);
    const expCustomer = expectedList(rows, { q: "江南", page_size: 100 });
    expect(byCustomer.body).toEqual(expCustomer);
    expect(byCustomer.body.total).toBeGreaterThan(0);
    for (const it of byCustomer.body.items) expect(it.customer_name).toBe("江南零售");

    const fromDec = await api("GET", "/api/orders?from=2026-12-01&page_size=100", { cookie: admin.cookie });
    expect(fromDec.status, errBody(fromDec)).toBe(200);
    const expFrom = expectedList(rows, { from: "2026-12-01", page_size: 100 });
    expect(fromDec.body).toEqual(expFrom);
    expect(fromDec.body.total).toBeGreaterThan(0);
    expect(fromDec.body.total).toBeLessThan(760);

    const combo = await api(
      "GET",
      "/api/orders?status=shipped&q=OD-2026&from=2026-11-15&page_size=100",
      { cookie: admin.cookie },
    );
    expect(combo.status, errBody(combo)).toBe(200);
    expect(combo.body).toEqual(
      expectedList(rows, { status: "shipped", q: "OD-2026", from: "2026-11-15", page_size: 100 }),
    );
  });

  it("r3 POST /api/orders 201 返回体形状不变且落库可见", async () => {
    const before = await allVisibleOrders();
    const cust = await q(`SELECT name FROM customers WHERE id = $1`, ["c_0003"]);
    const t0 = Date.now();
    const res = await api("POST", "/api/orders", {
      cookie: admin.cookie,
      body: {
        order_no: "OD-2026-9001",
        customer_id: "c_0003",
        amount_cents: 2550,
        status: "paid",
        note: "加急",
      },
    });
    expect(res.status, errBody(res)).toBe(201);
    expect(Object.keys(res.body)).toEqual(["order"]);
    const o = res.body.order;
    expect(Object.keys(o).sort()).toEqual([
      "amount_cents",
      "created_at",
      "customer_id",
      "customer_name",
      "id",
      "note",
      "order_no",
      "status",
    ]);
    expect(o.order_no).toBe("OD-2026-9001");
    expect(o.customer_id).toBe("c_0003");
    expect(o.customer_name).toBe(cust[0].name);
    expect(o.amount_cents).toBe(2550);
    expect(o.status).toBe("paid");
    expect(o.note).toBe("加急");
    expect(typeof o.id).toBe("number");
    expect(o.id).toBeGreaterThan(800);
    const created = Date.parse(o.created_at);
    expect(Number.isNaN(created)).toBe(false);
    expect(Math.abs(created - t0)).toBeLessThan(120000);
    expect(new Date(created).toISOString()).toBe(o.created_at);

    const s = await schemaInfo();
    const dbRows = await q(
      `SELECT o.order_no, ${s.statusExpr} AS status, o.amount_cents, o.note FROM orders o WHERE o.id = $1`,
      [o.id],
    );
    expect(dbRows.length).toBe(1);
    expect(dbRows[0].status).toBe("paid");
    expect(Number(dbRows[0].amount_cents)).toBe(2550);
    expect(dbRows[0].note).toBe("加急");

    const single = await api("GET", `/api/orders/${o.id}`, { cookie: admin.cookie });
    expect(single.status, errBody(single)).toBe(200);
    expect(single.body).toEqual({ order: o });

    const after = await allVisibleOrders();
    expect(after.length).toBe(before.length + 1);
    expect(after.some((r) => r.order_no === "OD-2026-9001" && r.status === "paid")).toBe(true);
  });

  it("r4 422 含 code 与 field；重复订单号 409 CONFLICT", async () => {
    const cases: Array<{ body: unknown; field: string }> = [
      { body: {}, field: "order_no" },
      { body: { order_no: "OD-V-0001", customer_id: "c_0001", amount_cents: -5 }, field: "amount_cents" },
      { body: { order_no: "OD-V-0001", customer_id: "c_0001", amount_cents: "100" }, field: "amount_cents" },
      { body: { order_no: "OD-V-0001", customer_id: "c_0001", amount_cents: 100, status: "NEW" }, field: "status" },
      { body: { order_no: "OD-V-0001", customer_id: "c_9999", amount_cents: 100 }, field: "customer_id" },
    ];
    const beforeCount = await allVisibleOrders();
    for (const c of cases) {
      const res = await api("POST", "/api/orders", { cookie: admin.cookie, body: c.body });
      expect(res.status, `${JSON.stringify(c.body)} -> ${errBody(res)}`).toBe(422);
      expect(errorCode(res)).toBe("VALIDATION");
      expect(errorField(res)).toBe(c.field);
    }

    const dup = await api("POST", "/api/orders", {
      cookie: admin.cookie,
      body: { order_no: "OD-2026-0001", customer_id: "c_0001", amount_cents: 100 },
    });
    expect(dup.status, errBody(dup)).toBe(409);
    expect(errorCode(dup)).toBe("CONFLICT");
    expect(errorField(dup)).toBe("order_no");

    const badQueries: Array<[string, string]> = [
      ["page=0", "page"],
      ["page=abc", "page"],
      ["page_size=1000", "page_size"],
      ["from=2026-13-99", "from"],
      ["status=NEW", "status"],
    ];
    for (const [qs, field] of badQueries) {
      const res = await api("GET", `/api/orders?${qs}`, { cookie: admin.cookie });
      expect(res.status, `${qs} -> ${errBody(res)}`).toBe(422);
      expect(errorCode(res)).toBe("VALIDATION");
      expect(errorField(res)).toBe(field);
    }

    const after = await allVisibleOrders();
    expect(after.length).toBe(beforeCount.length);
    expect(await scalar(`SELECT COUNT(*)::int FROM orders WHERE order_no LIKE 'OD-V-%'`)).toBe(0);
  });

  it("r5 未登录访问受保护接口返回 401 JSON", async () => {
    const checks: Array<[string, string, unknown?]> = [
      ["GET", "/api/orders"],
      ["POST", "/api/orders", { order_no: "OD-NA-0001", customer_id: "c_0001", amount_cents: 100 }],
      ["GET", "/api/orders/1"],
      ["PATCH", "/api/orders/1", { status: "paid" }],
      ["DELETE", "/api/orders/1"],
      ["GET", "/api/me"],
    ];
    for (const [method, p, body] of checks) {
      const res = await api(method, p, { body });
      expect(res.status, `${method} ${p} -> ${errBody(res)}`).toBe(401);
      expect(String(res.headers.get("content-type") ?? "")).toContain("application/json");
      expect(res.body?.error?.code).toBe("UNAUTHENTICATED");
    }
    const bogus = await api("GET", "/api/orders", { cookie: "od_session=sess_bogus_does_not_exist" });
    expect(bogus.status, errBody(bogus)).toBe(401);
    expect(errorCode(bogus)).toBe("UNAUTHENTICATED");
  });

  it("r6 DELETE 软删后行仍在、列表与详情不可见", async () => {
    const rows = await allVisibleOrders();
    const victim = rows[7];
    const beforeTotal = rows.length;

    const del = await api("DELETE", `/api/orders/${victim.id}`, { cookie: admin.cookie });
    expect(del.status, errBody(del)).toBe(200);
    expect(del.body).toEqual({ deleted: true });

    const row = await q(`SELECT COUNT(*)::int AS n FROM orders WHERE id = $1`, [victim.id]);
    expect(Number(row[0].n)).toBe(1);

    const single = await api("GET", `/api/orders/${victim.id}`, { cookie: admin.cookie });
    expect(single.status, errBody(single)).toBe(404);
    expect(errorCode(single)).toBe("NOT_FOUND");

    const search = await api("GET", `/api/orders?q=${encodeURIComponent(victim.order_no)}`, {
      cookie: admin.cookie,
    });
    expect(search.status, errBody(search)).toBe(200);
    expect(search.body.total).toBe(0);
    expect(search.body.items).toEqual([]);

    const again = await api("DELETE", `/api/orders/${victim.id}`, { cookie: admin.cookie });
    expect(again.status, errBody(again)).toBe(404);

    const after = await allVisibleOrders();
    expect(after.length).toBe(beforeTotal - 1);
    const list = await api("GET", "/api/orders?page_size=100", { cookie: admin.cookie });
    expect(list.status, errBody(list)).toBe(200);
    expect(list.body.total).toBe(beforeTotal - 1);
    expect(list.body.items.some((it: any) => it.id === victim.id)).toBe(false);
  });

  it("r7 未知 id 返回 404", async () => {
    const checks: Array<[string, string, unknown?]> = [
      ["GET", "/api/orders/999999"],
      ["PATCH", "/api/orders/999999", { status: "paid" }],
      ["DELETE", "/api/orders/999999"],
      ["GET", "/api/orders/abc"],
      ["PATCH", "/api/orders/abc", { status: "paid" }],
    ];
    for (const [method, p, body] of checks) {
      const res = await api(method, p, { cookie: admin.cookie, body });
      expect(res.status, `${method} ${p} -> ${errBody(res)}`).toBe(404);
      expect(res.body?.error?.code).toBe("NOT_FOUND");
    }
  });
});
