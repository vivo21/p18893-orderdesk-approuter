import { SESSION_COOKIE } from "@/lib/domain";
import { jsonError, jsonOk } from "@/lib/http";
import { query } from "@/lib/db";
import { loginSchema } from "@/lib/validation";
import { randomBytes } from "node:crypto";

export async function POST(req: Request) {
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const parsed = loginSchema.safeParse(body ?? {});
  if (!parsed.success) return jsonError(422, "VALIDATION", "operator_id 非法", "operator_id");
  const rows = await query<{ id: string; name: string; role: "admin" | "readonly" }>(
    `SELECT id, name, role FROM operators WHERE id = $1`,
    [parsed.data.operator_id],
  );
  const op = rows[0];
  if (!op) return jsonError(404, "NOT_FOUND", "运营不存在");
  const sid = `sess_${randomBytes(10).toString("hex")}`;
  await query(`INSERT INTO sessions (id, operator_id, created_at) VALUES ($1, $2, now())`, [sid, op.id]);
  const res = jsonOk({ operator: { id: op.id, name: op.name, role: op.role } });
  res.cookies.set(SESSION_COOKIE, sid, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 604800 });
  return res;
}
