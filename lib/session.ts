// App Router 版会话读取：cookie 走 next/headers 的 cookies()（Next 15 起是异步 API），
// 会话行查询委托给 lib/repo.ts——本文件不写任何 SQL。
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./domain";
import { getOperatorBySession, type OperatorRow } from "./repo";

export type Operator = OperatorRow;

export async function currentSessionId(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export async function currentOperator(): Promise<Operator | null> {
  const sid = await currentSessionId();
  if (!sid) return null;
  return getOperatorBySession(sid);
}
