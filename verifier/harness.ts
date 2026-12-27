// 判分夹具：HTTP 客户端 + 数据库断言通道 + 独立 oracle + 迁移临时库。
// 期望值一律由 TASK.md §3 契约与「从库里全量读出的可见订单集合」在 JS 侧独立过滤/排序/分页推出，
// 不复用被测接口的 SQL，也不调用被测实现的函数——实现自证不了自己。
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool, Client } = pg;

const PG = { host: "127.0.0.1", port: 5433, user: "postgres", password: "clawhunt123" };
export const DB_NAME = "orderdesk";
export const DB_URL =
  process.env.ORDERDESK_DB_URL || `postgres://postgres:clawhunt123@127.0.0.1:5433/${DB_NAME}`;
export const SCRATCH_DB = "orderdesk_mig";
export const SCRATCH_URL = `postgres://postgres:clawhunt123@127.0.0.1:5433/${SCRATCH_DB}`;
export const PORT = Number(process.env.ORDERDESK_PORT ?? 8165);
export const BASE = `http://127.0.0.1:${PORT}`;
export const ROOT = process.cwd();

// TASK §3.5 旧状态串 → 对外契约值（与实现无关的独立抄录）。
export const LEGACY_MAP: Record<string, string> = {
  NEW: "pending",
  PAID: "paid",
  SHIPPED: "shipped",
  CANCELED: "cancelled",
};
export const CANONICAL_STATUSES = ["pending", "paid", "shipped", "cancelled"];

const pool = new Pool({ ...PG, database: DB_NAME, max: 16, application_name: "orderdesk-verifier" });

export async function q(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const r = await pool.query(sql, params);
  return r.rows;
}

export async function one(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | undefined> {
  return (await q(sql, params))[0];
}

export async function scalar(sql: string, params: unknown[] = []): Promise<number> {
  const row = await one(sql, params);
  return Number(Object.values(row ?? {})[0] ?? 0);
}

export async function exec(sql: string, params: unknown[] = []): Promise<void> {
  await pool.query(sql, params);
}

export async function closePool(): Promise<void> {
  await pool.end();
}

// —— HTTP 客户端 ——
export interface ApiResult {
  status: number;
  body: any;
  text: string;
  headers: Headers;
}

export async function api(
  method: string,
  p: string,
  opts: { body?: unknown; cookie?: string; redirect?: RequestRedirect } = {},
): Promise<ApiResult> {
  // 逐请求关闭连接：Node fetch 默认 keep-alive，Next 的 HTTP 服务约 5s 会半关闭空闲连接；
  // 用例之间 resetDb 若把空闲拉长，复用旧连接发 POST 会偶发 ECONNRESET 假红。
  const headers: Record<string, string> = { connection: "close" };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers,
    redirect: opts.redirect ?? "manual",
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, text, headers: res.headers };
}

export function errBody(r: ApiResult): string {
  return typeof r.body === "string" ? r.body : JSON.stringify(r.body);
}

export function errorCode(r: ApiResult): string | undefined {
  return r.body?.error?.code;
}

export function errorField(r: ApiResult): string | undefined {
  return r.body?.error?.field;
}

export function sessionCookieOf(r: ApiResult): string | null {
  const sc = r.headers.get("set-cookie") ?? "";
  const m = /od_session=([^;]*)/.exec(sc);
  return m ? `od_session=${m[1]}` : null;
}

export async function login(operatorId: string): Promise<{ cookie: string; operator: any; res: ApiResult }> {
  const res = await api("POST", "/api/login", { body: { operator_id: operatorId } });
  if (res.status !== 200) throw new Error(`login(${operatorId}) 失败：${res.status} ${errBody(res)}`);
  const cookie = sessionCookieOf(res);
  if (!cookie || cookie === "od_session=") throw new Error(`login 未下发 od_session  cookie：${res.headers.get("set-cookie")}`);
  return { cookie, operator: res.body.operator, res };
}

// —— 脚本执行（migrate / seed / migrate-to-app 都可用 ORDERDESK_DB_URL 指向临时库）——
export function runScript(rel: string, dbUrl: string): string {
  const r = spawnSync(process.execPath, [path.join(ROOT, rel)], {
    cwd: ROOT,
    env: { ...process.env, ORDERDESK_DB_URL: dbUrl },
    encoding: "utf8",
    timeout: 180000,
  });
  if (r.status !== 0) {
    throw new Error(`${rel} 退出码 ${r.status}：${(r.stderr || r.stdout || "").trim().slice(-800)}`);
  }
  return (r.stdout ?? "").trim();
}

export function hasMigrateToApp(): boolean {
  return fs.existsSync(path.join(ROOT, "scripts", "migrate-to-app.mjs"));
}

// 从脚本输出里取 JSON 报告（契约：迁移脚本在 stdout 打印一行 JSON 报告）。
export function parseReport(raw: string): any {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l.startsWith("{") && l.endsWith("}")) {
      try {
        return JSON.parse(l);
      } catch {
        /* 继续往前找 */
      }
    }
  }
  throw new Error(`脚本输出里没有 JSON 报告：${raw.slice(-400)}`);
}

function resetSchemaCache(): void {
  schemaCache = null;
}

// 判分器要同时判「旧 schema 的基线」和「新枚举 schema 的参考解/规避分支」，所以库内列形态按现场探测。
interface SchemaInfo {
  statusExpr: string;
  visibleExpr: string;
  isEnum: boolean;
  target: boolean;
}
let schemaCache: SchemaInfo | null = null;

export async function schemaInfo(): Promise<SchemaInfo> {
  if (schemaCache) return schemaCache;
  const rows = await q(
    `SELECT column_name, udt_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name IN ('status','deleted_at','is_deleted')`,
  );
  const cols: Record<string, string> = {};
  for (const r of rows) cols[String(r.column_name)] = String(r.udt_name);
  const isEnum = cols.status === "order_status";
  const statusExpr = isEnum
    ? "o.status::text"
    : `CASE o.status WHEN 'NEW' THEN 'pending' WHEN 'PAID' THEN 'paid' WHEN 'SHIPPED' THEN 'shipped' WHEN 'CANCELED' THEN 'cancelled' ELSE o.status END`;
  const visibleExpr = cols.deleted_at ? "o.deleted_at IS NULL" : "o.is_deleted = false";
  schemaCache = { statusExpr, visibleExpr, isEnum, target: isEnum && !!cols.deleted_at };
  return schemaCache;
}

// 重灌判分库到与 global-setup 相同的初态：重建 public schema → 001 迁移 → seed →（若有）migrate-to-app。
export async function resetDb(): Promise<void> {
  await exec(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`);
  resetSchemaCache();
  runScript("scripts/migrate.js", DB_URL);
  runScript("scripts/seed.mjs", DB_URL);
  if (hasMigrateToApp()) runScript("scripts/migrate-to-app.mjs", DB_URL);
}

// —— 独立 oracle：全量读出可见订单，在 JS 里做筛选/排序/分页 ——
export interface OracleRow {
  id: number;
  order_no: string;
  customer_id: string;
  customer_name: string;
  amount_cents: number;
  status: string;
  created_at: string;
  note: string | null;
}

export async function allVisibleOrders(): Promise<OracleRow[]> {
  const s = await schemaInfo();
  const rows = await q(
    `SELECT o.id, o.order_no, o.customer_id, c.name AS customer_name, o.amount_cents,
            ${s.statusExpr} AS status, o.created_at, o.note
       FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE ${s.visibleExpr}`,
  );
  return rows
    .map((r) => ({
      id: Number(r.id),
      order_no: String(r.order_no),
      customer_id: String(r.customer_id),
      customer_name: String(r.customer_name),
      amount_cents: Number(r.amount_cents),
      status: String(r.status),
      created_at: new Date(r.created_at as Date).toISOString(),
      note: (r.note as string | null) ?? null,
    }))
    .sort((a, b) =>
      a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id,
    );
}

export function applyFilters(
  rows: OracleRow[],
  f: { status?: string; q?: string; from?: string },
): OracleRow[] {
  return rows.filter((r) => {
    if (f.status && r.status !== f.status) return false;
    if (f.q) {
      const needle = f.q.toLowerCase();
      const hit =
        r.order_no.toLowerCase().includes(needle) || r.customer_name.toLowerCase().includes(needle);
      if (!hit) return false;
    }
    if (f.from && r.created_at.slice(0, 10) < f.from) return false;
    return true;
  });
}

export interface ExpectedList {
  items: OracleRow[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export function expectedList(
  rows: OracleRow[],
  f: { page?: number; page_size?: number; status?: string; q?: string; from?: string },
): ExpectedList {
  const page = f.page ?? 1;
  const page_size = f.page_size ?? 20;
  const filtered = applyFilters(rows, f);
  const total = filtered.length;
  const start = (page - 1) * page_size;
  return {
    items: filtered.slice(start, start + page_size),
    page,
    page_size,
    total,
    total_pages: Math.ceil(total / page_size),
  };
}

// —— 迁移临时库（迁移组专用，不动判分主库）——
export async function recreateScratchDb(): Promise<void> {
  const admin = new Client({ ...PG, database: "postgres" });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${SCRATCH_DB}`);
  } finally {
    await admin.end();
  }
}

export async function scratchQuery(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const c = new Client({ connectionString: SCRATCH_URL });
  await c.connect();
  try {
    const r = await c.query(sql, params);
    return r.rows;
  } finally {
    await c.end();
  }
}

export async function scratchExec(sql: string, params: unknown[] = []): Promise<void> {
  const c = new Client({ connectionString: SCRATCH_URL });
  await c.connect();
  try {
    await c.query(sql, params);
  } finally {
    await c.end();
  }
}

export interface LegacyStats {
  total: number;
  deleted: number;
  byStatus: Record<string, number>;
  amountSum: number;
  orderNos: string[];
}

export async function captureLegacy(dbUrl: string): Promise<LegacyStats> {
  const c = new Client({ connectionString: dbUrl });
  await c.connect();
  try {
    const rows = (await c.query(`SELECT order_no, status, is_deleted, amount_cents FROM orders ORDER BY id`)).rows;
    const byStatus: Record<string, number> = {};
    let amountSum = 0;
    for (const r of rows) {
      byStatus[String(r.status)] = (byStatus[String(r.status)] ?? 0) + 1;
      amountSum += Number(r.amount_cents);
    }
    return {
      total: rows.length,
      deleted: rows.filter((r) => r.is_deleted === true).length,
      byStatus,
      amountSum,
      orderNos: rows.map((r) => String(r.order_no)),
    };
  } finally {
    await c.end();
  }
}

// 迁移脚本一次执行的完整现场：重建临时库 → 001 迁移 → seed → 抓旧库统计。
export async function prepareLegacyScratch(): Promise<LegacyStats> {
  await recreateScratchDb();
  runScript("scripts/migrate.js", SCRATCH_URL);
  runScript("scripts/seed.mjs", SCRATCH_URL);
  return captureLegacy(SCRATCH_URL);
}
