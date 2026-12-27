// 旧版会话实现（Pages API 风格：从 req.headers.cookie 解析，SQL 直接写在这里）。
// 迁到 App Router 后由 next/headers 的 cookies() + lib/repo.ts 取代。
import { randomBytes } from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { query } from "./db";
import { SESSION_COOKIE, errorPayload } from "./domain";

export interface Operator {
  id: string;
  name: string;
  role: "admin" | "readonly";
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export async function currentOperator(req: NextApiRequest): Promise<Operator | null> {
  const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!sid) return null;
  const rows = await query<Operator>(
    `SELECT o.id, o.name, o.role FROM sessions s JOIN operators o ON o.id = s.operator_id WHERE s.id = $1`,
    [sid],
  );
  return rows[0] ?? null;
}

export async function createSession(operatorId: string): Promise<string> {
  const id = `sess_${randomBytes(10).toString("hex")}`;
  await query(`INSERT INTO sessions (id, operator_id, created_at) VALUES ($1, $2, now())`, [
    id,
    operatorId,
  ]);
  return id;
}

export async function destroySession(sid: string): Promise<void> {
  await query(`DELETE FROM sessions WHERE id = $1`, [sid]);
}

export function setSessionCookie(res: NextApiResponse, sid: string): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
  );
}

export function clearSessionCookie(res: NextApiResponse): void {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function sendUnauthorized(res: NextApiResponse): void {
  res.status(401).json(errorPayload("UNAUTHENTICATED", "请先登录"));
}
