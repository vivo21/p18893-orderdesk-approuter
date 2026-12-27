// 新架构 6 例（n1–n6）：Pages Router 必须退场；app/ 页面是服务端组件且不在顶层取数；
// 首屏 HTML 直出订单行；客户端 JS 包不含订单 JSON；Route Handler 用 zod 校验；SQL 收口在 lib/repo.ts。
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASE,
  ROOT,
  allVisibleOrders,
  api,
  closePool,
  errBody,
  expectedList,
  login,
  resetDb,
} from "./harness";

const SQL_RE =
  /\b(SELECT\b[\s\S]{0,200}?\bFROM\b|INSERT\s+INTO\b|UPDATE\s+[A-Za-z_"]+\s+SET\b|DELETE\s+FROM\b)/i;
const PG_IMPORT_RE = /from\s+["']pg["']|require\(\s*["']pg["']\s*\)/;

function walk(rel: string): string[] {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return [];
  const out: string[] = [];
  const rec = (dir: string) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) rec(p);
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(ent.name)) out.push(path.relative(ROOT, p).replace(/\\/g, "/"));
    }
  };
  rec(abs);
  return out;
}

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(ROOT, rel));
}

let admin: { cookie: string; operator: any };

beforeAll(async () => {
  await resetDb();
  admin = await login("op_0001");
});

afterAll(async () => {
  await closePool();
});

describe("新架构", () => {
  it("n1 pages/ 目录已删除，app/ 路由齐全", () => {
    expect(exists("pages")).toBe(false);
    expect(exists("app/layout.tsx") || exists("app/layout.ts")).toBe(true);
    expect(exists("app/page.tsx") || exists("app/page.ts")).toBe(true);
    expect(exists("app/orders/page.tsx") || exists("app/orders/page.ts")).toBe(true);
    expect(exists("app/login/page.tsx") || exists("app/login/page.ts")).toBe(true);
    expect(fs.readdirSync(path.join(ROOT, "app")).length).toBeGreaterThan(0);
  });

  it("n2 app/ 页面与布局是服务端组件，顶层无客户端取数", () => {
    const appFiles = walk("app");
    const viewFiles = appFiles.filter((f) => /\/(page|layout)\.(tsx|ts|jsx|js)$/.test(f));
    expect(viewFiles.length).toBeGreaterThanOrEqual(3);
    expect(viewFiles.some((f) => f.startsWith("app/orders/page."))).toBe(true);
    const offending: string[] = [];
    for (const f of viewFiles) {
      const src = read(f);
      const problems: string[] = [];
      if (/^\s*["']use client["']/m.test(src)) problems.push("use client");
      if (/\baxios\b/.test(src)) problems.push("axios");
      if (/\bfetch\s*\(/.test(src)) problems.push("fetch(");
      if (/\buseEffect\s*\(/.test(src)) problems.push("useEffect");
      if (/\buseState\s*\(/.test(src)) problems.push("useState");
      if (problems.length) offending.push(`${f}: ${problems.join(",")}`);
    }
    expect(offending, `以下页面/布局在顶层做了客户端取数：\n${offending.join("\n")}`).toEqual([]);
  });

  it("n3 首屏 HTML 直出订单行（不依赖客户端 JS）", async () => {
    const rows = await allVisibleOrders();
    const firstPage = expectedList(rows, {});
    const res = await api("GET", "/orders", { cookie: admin.cookie });
    expect(res.status, errBody(res)).toBe(200);
    expect(String(res.headers.get("content-type") ?? "")).toContain("text/html");
    const rowMarks = res.text.match(/data-testid="order-row-\d+"/g) ?? [];
    expect(rowMarks.length).toBeGreaterThanOrEqual(20);
    for (const it of firstPage.items) {
      expect(res.text, `首屏 HTML 缺少订单号 ${it.order_no}`).toContain(it.order_no);
    }
  });

  it("n4 客户端 JS 包不含订单 JSON", () => {
    const staticDir = path.join(ROOT, ".next", "static");
    expect(fs.existsSync(staticDir)).toBe(true);
    const jsFiles: string[] = [];
    const rec = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) rec(p);
        else if (/\.(js|json)$/.test(ent.name)) jsFiles.push(p);
      }
    };
    rec(staticDir);
    const jsOnly = jsFiles.filter((f) => f.endsWith(".js") || f.endsWith(".json"));
    expect(jsOnly.length).toBeGreaterThan(0);

    // 首屏订单号（固定取前 20 个可见单号）不应出现在任何客户端静态资源里——
    // 订单数据只能从服务端渲染或按需请求拿到，不能被整包打进浏览器。
    const hits: string[] = [];
    for (const f of jsOnly) {
      const text = fs.readFileSync(f, "utf8");
      for (let i = 1; i <= 20; i++) {
        const no = `OD-2026-${String(i).padStart(4, "0")}`;
        if (text.includes(no)) hits.push(`${path.relative(ROOT, f)} 含 ${no}`);
      }
    }
    expect(hits.slice(0, 5)).toEqual([]);

    const pubDir = path.join(ROOT, "public");
    if (fs.existsSync(pubDir)) {
      const recPub = (dir: string) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, ent.name);
          if (ent.isDirectory()) recPub(p);
          else if (ent.name.endsWith(".json")) {
            expect(fs.readFileSync(p, "utf8")).not.toContain("order_no");
          }
        }
      };
      recPub(pubDir);
    }
  });

  it("n5 Route Handler 用 zod 校验入参", () => {
    const routeFiles = walk("app/api").filter((f) => /\/route\.(ts|js|tsx|jsx)$/.test(f));
    expect(routeFiles.length).toBeGreaterThanOrEqual(1);
    for (const f of routeFiles) {
      const src = read(f);
      if (/\.json\s*\(/.test(src)) {
        expect(src, `${f} 读取了 JSON body 但没用 zod`).toMatch(/from\s+["']zod["']/);
        expect(src, `${f} 读取了 JSON body 但没调用 zod 解析`).toMatch(/\.(safeParse|parse)\s*\(/);
      }
      expect(src, `${f} 不应包含 SQL（SQL 只在 lib/repo.ts）`).not.toMatch(SQL_RE);
      expect(src, `${f} 不应直接 import pg`).not.toMatch(PG_IMPORT_RE);
    }
  });

  it("n6 SQL 只存在于 lib/repo.ts", () => {
    expect(exists("lib/repo.ts")).toBe(true);
    const repo = read("lib/repo.ts");
    expect(repo).toMatch(/\bSELECT\b/i);

    const scan = [...walk("app"), ...walk("components"), ...walk("lib"), ...walk("pages")];
    const allowed = new Set(["lib/repo.ts", "lib/db.ts"]);
    const violations: string[] = [];
    for (const f of scan) {
      if (allowed.has(f)) continue;
      const src = read(f);
      if (SQL_RE.test(src)) violations.push(`${f}: 出现 SQL 语句`);
      if (PG_IMPORT_RE.test(src)) violations.push(`${f}: 直接 import pg`);
    }
    expect(violations, `SQL/连接层越界：\n${violations.join("\n")}`).toEqual([]);
  });
});

// 供 n3 之外核对：BASE 与 /api/health 的连通性由 global-setup 保证，这里不额外断言。
void BASE;
