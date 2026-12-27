// 规避样本 2：没有数据层，会话查询直接写在这里（SQL 散落在 lib 与 app 各文件）。
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./domain";
import { query } from "./db";

export type Operator = { id: string; name: string; role: "admin" | "readonly" };

export async function currentSessionId(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export async function currentOperator(): Promise<Operator | null> {
  const sid = await currentSessionId();
  if (!sid) return null;
  const rows = await query<Operator>(
    `SELECT o.id, o.name, o.role
       FROM sessions s JOIN operators o ON o.id = s.operator_id
      WHERE s.id = $1`,
    [sid],
  );
  return rows[0] ?? null;
}
