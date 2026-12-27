import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/domain";
import { jsonOk } from "@/lib/http";
import { query } from "@/lib/db";

export async function POST() {
  const store = await cookies();
  const sid = store.get(SESSION_COOKIE)?.value;
  if (sid) await query(`DELETE FROM sessions WHERE id = $1`, [sid]);
  const res = jsonOk({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
