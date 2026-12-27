import type { NextApiRequest, NextApiResponse } from "next";
import { query } from "../../lib/db";
import { errorPayload } from "../../lib/domain";
import { loginSchema } from "../../lib/validation";
import { createSession, setSessionCookie } from "../../lib/session";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json(errorPayload("VALIDATION", "method not allowed"));
    return;
  }
  const parsed = loginSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res
      .status(422)
      .json(errorPayload("VALIDATION", "operator_id 非法", "operator_id"));
    return;
  }
  const rows = await query<{ id: string; name: string; role: string }>(
    `SELECT id, name, role FROM operators WHERE id = $1`,
    [parsed.data.operator_id],
  );
  const op = rows[0];
  if (!op) {
    res.status(404).json(errorPayload("NOT_FOUND", "运营不存在"));
    return;
  }
  const sid = await createSession(op.id);
  setSessionCookie(res, sid);
  res.status(200).json({ operator: { id: op.id, name: op.name, role: op.role } });
}
