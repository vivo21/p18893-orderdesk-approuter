// 数据库连接与事务（唯一 import "pg" 的 lib 文件之一，另一个是 lib/repo.ts 的类型引用）。
// 连接串默认本机 orderdesk 库，可用 ORDERDESK_DB_URL 覆盖（判分与迁移用例会指向临时库）。
import pg from "pg";

const { Pool } = pg;

export const DEFAULT_DB_URL = "postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk";

export function dbUrl(): string {
  return process.env.ORDERDESK_DB_URL || DEFAULT_DB_URL;
}

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new Pool({ connectionString: dbUrl(), max: 10 });
  }
  return pool;
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const r = await getPool().query<T>(sql, params);
  return r.rows;
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}
