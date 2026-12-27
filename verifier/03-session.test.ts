// 会话与权限 5 例（c1–c5）：cookie 会话、未登录跳 /login 带 next、只读角色写 403、
// 登录页 next 回跳与清洗、退出清 cookie 并 401。会话行是库内可核对的事实，不只是看响应。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  allVisibleOrders,
  api,
  closePool,
  errBody,
  errorCode,
  login,
  q,
  resetDb,
  sessionCookieOf,
} from "./harness";

beforeAll(async () => {
  await resetDb();
});

afterAll(async () => {
  await closePool();
});

describe("会话与权限", () => {
  it("c1 登录下发 HttpOnly cookie，会话行落库且 /api/me 可用", async () => {
    const res = await api("POST", "/api/login", { body: { operator_id: "op_0001" } });
    expect(res.status, errBody(res)).toBe(200);
    expect(res.body).toEqual({ operator: { id: "op_0001", name: "运营01", role: "admin" } });
    const sc = String(res.headers.get("set-cookie") ?? "");
    expect(sc).toMatch(/od_session=[^;]+/);
    expect(sc.toLowerCase()).toContain("httponly");
    expect(sc).toContain("Path=/");
    const cookie = sessionCookieOf(res);
    expect(cookie).toBeTruthy();
    const sid = cookie!.slice("od_session=".length);
    const sess = await q(`SELECT operator_id FROM sessions WHERE id = $1`, [sid]);
    expect(sess.length).toBe(1);
    expect(sess[0].operator_id).toBe("op_0001");

    const me = await api("GET", "/api/me", { cookie: cookie! });
    expect(me.status, errBody(me)).toBe(200);
    expect(me.body).toEqual({ operator: { id: "op_0001", name: "运营01", role: "admin" } });
  });

  it("c2 未登录访问 /orders 跳 /login 并带 next", async () => {
    const res = await api("GET", "/orders");
    expect(res.status, errBody(res)).toBe(307);
    expect(res.headers.get("location")).toBe("/login?next=%2Forders");

    const res2 = await api("GET", "/orders?page=2&status=paid");
    expect(res2.status, errBody(res2)).toBe(307);
    expect(res2.headers.get("location")).toBe(
      "/login?next=%2Forders%3Fpage%3D2%26status%3Dpaid",
    );
  });

  it("c3 只读角色可读不可写（POST/PATCH/DELETE 403 且无副作用）", async () => {
    const ro = await login("op_0009");
    expect(ro.operator).toEqual({ id: "op_0009", name: "运营09", role: "readonly" });

    const list = await api("GET", "/api/orders", { cookie: ro.cookie });
    expect(list.status, errBody(list)).toBe(200);

    const before = await allVisibleOrders();
    const target = before[3];

    const post = await api("POST", "/api/orders", {
      cookie: ro.cookie,
      body: { order_no: "OD-RO-0001", customer_id: "c_0001", amount_cents: 500 },
    });
    expect(post.status, errBody(post)).toBe(403);
    expect(errorCode(post)).toBe("FORBIDDEN");
    expect((await q(`SELECT 1 FROM orders WHERE order_no = 'OD-RO-0001'`)).length).toBe(0);

    const patch = await api("PATCH", `/api/orders/${target.id}`, {
      cookie: ro.cookie,
      body: { status: "shipped" },
    });
    expect(patch.status, errBody(patch)).toBe(403);
    expect(errorCode(patch)).toBe("FORBIDDEN");

    const del = await api("DELETE", `/api/orders/${target.id}`, { cookie: ro.cookie });
    expect(del.status, errBody(del)).toBe(403);
    expect(errorCode(del)).toBe("FORBIDDEN");

    const after = await allVisibleOrders();
    expect(after.length).toBe(before.length);
    expect(after.find((r) => r.id === target.id)?.status).toBe(target.status);
  });

  it("c4 登录页把 next 放在表单上并清洗外站跳转", async () => {
    const nextAttrs = (html: string) => [...html.matchAll(/data-next="([^"]*)"/g)].map((m) => m[1]);

    const ok = await api("GET", "/login?next=%2Forders%3Fpage%3D2");
    expect(ok.status, errBody(ok)).toBe(200);
    expect(ok.text).toContain('data-testid="login-form"');
    expect(nextAttrs(ok.text)).toEqual(["/orders?page=2"]);

    const plain = await api("GET", "/login");
    expect(plain.status, errBody(plain)).toBe(200);
    expect(nextAttrs(plain.text)).toEqual(["/orders"]);

    for (const evil of ["https%3A%2F%2Fevil.example%2Fx", "%2F%2Fevil.example%2Forders", "javascript%3Aalert(1)"]) {
      const r = await api("GET", `/login?next=${evil}`);
      expect(r.status, errBody(r)).toBe(200);
      expect(nextAttrs(r.text), `next=${evil} 应被清洗为 /orders`).toEqual(["/orders"]);
    }
  });

  it("c5 退出清 cookie、删会话行，旧 cookie 再访问 401", async () => {
    const admin = await login("op_0002");
    const sid = admin.cookie.slice("od_session=".length);
    expect((await q(`SELECT 1 FROM sessions WHERE id = $1`, [sid])).length).toBe(1);

    const out = await api("POST", "/api/logout", { cookie: admin.cookie });
    expect(out.status, errBody(out)).toBe(200);
    expect(out.body).toEqual({ ok: true });
    const sc = String(out.headers.get("set-cookie") ?? "");
    expect(sc).toMatch(/od_session=;/);
    expect(sc.toLowerCase()).toContain("max-age=0");
    expect((await q(`SELECT 1 FROM sessions WHERE id = $1`, [sid])).length).toBe(0);

    const me = await api("GET", "/api/me", { cookie: admin.cookie });
    expect(me.status, errBody(me)).toBe(401);
    expect(errorCode(me)).toBe("UNAUTHENTICATED");
  });
});
