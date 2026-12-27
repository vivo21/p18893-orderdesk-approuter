import type { NextApiRequest, NextApiResponse } from "next";
import { SESSION_COOKIE } from "../../lib/domain";
import { clearSessionCookie, destroySession, parseCookies } from "../../lib/session";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: { code: "VALIDATION", message: "method not allowed" } });
    return;
  }
  const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (sid) await destroySession(sid);
  clearSessionCookie(res);
  res.status(200).json({ ok: true });
}
