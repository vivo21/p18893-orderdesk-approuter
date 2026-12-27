import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/domain";
import { jsonOk } from "@/lib/http";
import { deleteSession } from "@/lib/repo";

export async function POST() {
  const store = await cookies();
  const sid = store.get(SESSION_COOKIE)?.value;
  if (sid) await deleteSession(sid);
  const res = jsonOk({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
