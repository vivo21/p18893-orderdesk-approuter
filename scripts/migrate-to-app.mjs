// 旧库 → App Router 版 schema 的迁移脚本（幂等，可重复执行）。
// 做三件事：
//   1. 建枚举 order_status('pending','paid','shipped','cancelled')，把 orders.status 的旧状态串
//      NEW/PAID/SHIPPED/CANCELED 按 TASK §3.5 映射表迁成枚举；
//   2. 把逻辑删除从 is_deleted 布尔迁到 deleted_at timestamptz（已删行回填 created_at 作迁移时刻）；
//   3. 给 order_no 建唯一索引（并发/重复保护交给数据库），并建 (status, created_at, id) 查询索引。
// 已经迁过的库再次执行只做只读统计并输出报告（migrated=false, already_migrated=true）。
// stdout 最后一行打印 JSON 报告：{ migrated, already_migrated, total, visible, deleted, status_counts, amount_sum, mismatches }
import pg from "pg";

const { Client } = pg;
const DB_URL =
  process.env.ORDERDESK_DB_URL || "postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk";

async function alreadyMigrated(client) {
  const t = await client.query(`SELECT 1 FROM pg_type WHERE typname = 'order_status'`);
  const cols = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders'
        AND column_name IN ('status', 'deleted_at', 'is_deleted')`,
  );
  const names = new Set(cols.rows.map((r) => r.column_name));
  const statusType = await client.query(
    `SELECT udt_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'status'`,
  );
  const isEnum = statusType.rows[0]?.udt_name === "order_status";
  return t.rows.length > 0 && isEnum && names.has("deleted_at") && !names.has("is_deleted");
}

async function report(client, migrated) {
  const agg = (
    await client.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted,
              COUNT(*) FILTER (WHERE deleted_at IS NULL)::int AS visible,
              COUNT(*) FILTER (WHERE status IS NULL)::int AS null_status,
              COALESCE(SUM(amount_cents), 0)::bigint AS amount_sum
         FROM orders`,
    )
  ).rows[0];
  const by = await client.query(
    `SELECT status::text AS s, COUNT(*)::int AS n FROM orders GROUP BY status`,
  );
  const status_counts = { pending: 0, paid: 0, shipped: 0, cancelled: 0 };
  for (const r of by.rows) status_counts[r.s] = Number(r.n);
  const sum = Object.values(status_counts).reduce((a, b) => a + b, 0);
  const total = Number(agg.total);
  const visible = Number(agg.visible);
  const deleted = Number(agg.deleted);
  const mismatches =
    Math.abs(visible + deleted - total) +
    Math.abs(sum + Number(agg.null_status) - total);
  return {
    migrated,
    already_migrated: !migrated,
    total,
    visible,
    deleted,
    status_counts,
    amount_sum: Number(agg.amount_sum),
    mismatches,
  };
}

const client = new Client({ connectionString: DB_URL });
await client.connect();
try {
  const done = await alreadyMigrated(client);
  if (done) {
    console.log(JSON.stringify(await report(client, false)));
  } else {
    await client.query("BEGIN");
    try {
      await client.query(
        `DO $$ BEGIN
           IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_status') THEN
             CREATE TYPE order_status AS ENUM ('pending', 'paid', 'shipped', 'cancelled');
           END IF;
         END $$;`,
      );
      // 逻辑删除列：先加新列并回填，再删旧布尔列。
      await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS deleted_at timestamptz`);
      await client.query(
        `DO $$ BEGIN
           IF EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'is_deleted') THEN
             UPDATE orders SET deleted_at = created_at WHERE is_deleted = true AND deleted_at IS NULL;
             ALTER TABLE orders DROP COLUMN is_deleted;
           END IF;
         END $$;`,
      );
      // 状态列：旧文本按映射表翻成枚举，整列替换。
      await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_new order_status`);
      await client.query(
        `UPDATE orders
            SET status_new = (CASE status
                  WHEN 'NEW' THEN 'pending'
                  WHEN 'PAID' THEN 'paid'
                  WHEN 'SHIPPED' THEN 'shipped'
                  WHEN 'CANCELED' THEN 'cancelled'
                END)::order_status
          WHERE status_new IS NULL`,
      );
      const bad = (
        await client.query(`SELECT COUNT(*)::int AS n FROM orders WHERE status_new IS NULL`)
      ).rows[0].n;
      if (Number(bad) > 0) {
        throw new Error(`有 ${bad} 条订单的状态不在映射表内，迁移中止`);
      }
      await client.query(`ALTER TABLE orders ALTER COLUMN status_new SET NOT NULL`);
      await client.query(`ALTER TABLE orders DROP COLUMN status`);
      await client.query(`ALTER TABLE orders RENAME COLUMN status_new TO status`);
      await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_order_no ON orders (order_no)`);
      await client.query(
        `CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC, id DESC)`,
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
    console.log(JSON.stringify(await report(client, true)));
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
