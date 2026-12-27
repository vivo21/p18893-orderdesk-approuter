import { SESSION_COOKIE } from "@/lib/domain";
import { jsonError, jsonOk } from "@/lib/http";
import { createSession, getOperatorById } from "@/lib/repo";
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
  if (!parsed.success) {
    return jsonError(422, "VALIDATION", "operator_id 非法", "operator_id");
  }
  const op = await getOperatorById(parsed.data.operator_id);
  if (!op) {
    return jsonError(404, "NOT_FOUND", "运营不存在");
  }
  const sid = `sess_${randomBytes(10).toString("hex")}`;
  await createSession(sid, op.id);
  const res = jsonOk({ operator: { id: op.id, name: op.name, role: op.role } });
  res.cookies.set(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 604800,
  });
  return res;
}
