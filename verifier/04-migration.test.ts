// 数据迁移 5 例（m1–m5）：在独立临时库 orderdesk_mig 上从「旧 schema + seed 旧数据」出发，
// 执行 scripts/migrate-to-app.mjs 后核对枚举映射、幂等、行数、唯一约束与对账。
// 期望值来自迁移前抓下的旧库现场（legacy），与脚本自己的报告互相独立。
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  CANONICAL_STATUSES,
  LEGACY_MAP,
  closePool,
  hasMigrateToApp,
  parseReport,
  prepareLegacyScratch,
  runScript,
  scratchExec,
  scratchQuery,
  type LegacyStats,
} from "./harness";
import { SCRATCH_URL } from "./harness";

function mappedCounts(legacy: LegacyStats): Record<string, number> {
  const out: Record<string, number> = { pending: 0, paid: 0, shipped: 0, cancelled: 0 };
  for (const [old, n] of Object.entries(legacy.byStatus)) {
    const key = LEGACY_MAP[old];
    if (key) out[key] += n;
  }
  return out;
}

let legacy: LegacyStats;
let legacySample: Array<{ order_no: string; status: string }>;

beforeEach(async () => {
  legacy = await prepareLegacyScratch();
  legacySample = (await scratchQuery(`SELECT order_no, status FROM orders ORDER BY id LIMIT 12`)) as Array<{
    order_no: string;
    status: string;
  }>;
});

afterAll(async () => {
  await closePool();
});

describe("数据迁移", () => {
  it("m1 旧 status 字符串按映射表迁成 order_status 枚举，逐单对应", async () => {
    expect(hasMigrateToApp(), "缺少 scripts/migrate-to-app.mjs").toBe(true);
    runScript("scripts/migrate-to-app.mjs", SCRATCH_URL);

    const col = await scratchQuery(
      `SELECT udt_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'status'`,
    );
    expect(col[0]?.udt_name).toBe("order_status");

    const labels = (await scratchQuery(`SELECT unnest(enum_range(NULL::order_status))::text AS label`))
      .map((r) => String(r.label))
      .sort();
    expect(labels).toEqual([...CANONICAL_STATUSES].sort());

    const rows = await scratchQuery(`SELECT order_no, status::text AS status FROM orders`);
    const counts: Record<string, number> = { pending: 0, paid: 0, shipped: 0, cancelled: 0 };
    const byNo = new Map<string, string>();
    for (const r of rows) {
      const s = String(r.status);
      counts[s] = (counts[s] ?? 0) + 1;
      byNo.set(String(r.order_no), s);
    }
    expect(counts).toEqual(mappedCounts(legacy));
    expect(mappedCounts(legacy)).toEqual({ pending: 240, paid: 240, shipped: 160, cancelled: 160 });

    for (const s of legacySample) {
      expect(byNo.get(s.order_no), `${s.order_no} 的迁移后状态`).toBe(LEGACY_MAP[s.status]);
    }
  });

  it("m2 重复执行迁移脚本幂等：第二次为空操作且状态不变", async () => {
    expect(hasMigrateToApp(), "缺少 scripts/migrate-to-app.mjs").toBe(true);
    const rep1 = parseReport(runScript("scripts/migrate-to-app.mjs", SCRATCH_URL));
    expect(rep1.migrated).toBe(true);
    expect(rep1.already_migrated).toBe(false);

    const snap = async () =>
      JSON.stringify({
        total: (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders`))[0].n,
        visible: (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders WHERE deleted_at IS NULL`))[0].n,
        byStatus: await scratchQuery(`SELECT status::text AS s, COUNT(*)::int AS n FROM orders GROUP BY status ORDER BY status`),
        sum: (await scratchQuery(`SELECT COALESCE(SUM(amount_cents),0)::bigint AS s FROM orders`))[0].s,
        labels: await scratchQuery(`SELECT unnest(enum_range(NULL::order_status))::text AS l ORDER BY 1`),
      });
    const before = await snap();

    const raw2 = runScript("scripts/migrate-to-app.mjs", SCRATCH_URL);
    const rep2 = parseReport(raw2);
    expect(rep2.migrated).toBe(false);
    expect(rep2.already_migrated).toBe(true);
    expect(rep2.mismatches).toBe(0);
    expect(rep2.total).toBe(legacy.total);
    expect(await snap()).toBe(before);

    const rep3 = parseReport(runScript("scripts/migrate-to-app.mjs", SCRATCH_URL));
    expect(rep3.already_migrated).toBe(true);
    expect(await snap()).toBe(before);
  });

  it("m3 迁移前后订单总数不变、单号集合一致、软删条数守恒", async () => {
    expect(hasMigrateToApp(), "缺少 scripts/migrate-to-app.mjs").toBe(true);
    runScript("scripts/migrate-to-app.mjs", SCRATCH_URL);

    const total = Number((await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders`))[0].n);
    expect(total).toBe(legacy.total);
    expect(total).toBe(800);

    const nos = (await scratchQuery(`SELECT order_no FROM orders ORDER BY id`)).map((r) => String(r.order_no));
    expect(nos).toEqual(legacy.orderNos);

    const deleted = Number(
      (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders WHERE deleted_at IS NOT NULL`))[0].n,
    );
    expect(deleted).toBe(legacy.deleted);
    expect(deleted).toBe(40);
    const visible = Number(
      (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders WHERE deleted_at IS NULL`))[0].n,
    );
    expect(visible).toBe(760);
  });

  it("m4 迁移后 order_no 唯一：有唯一约束/索引，重复单号插入被数据库拒绝", async () => {
    expect(hasMigrateToApp(), "缺少 scripts/migrate-to-app.mjs").toBe(true);
    runScript("scripts/migrate-to-app.mjs", SCRATCH_URL);

    const idx = await scratchQuery(`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'orders'`);
    const uniqueOnOrderNo = idx.some((r) => {
      const def = String(r.indexdef);
      return /CREATE UNIQUE INDEX/i.test(def) && /\(order_no\)/i.test(def);
    });
    expect(uniqueOnOrderNo, `orders 上缺少 order_no 唯一索引：${JSON.stringify(idx)}`).toBe(true);

    const dupNo = legacy.orderNos[0];
    await expect(
      scratchExec(
        `INSERT INTO orders (order_no, customer_id, amount_cents, status, created_at)
         VALUES ($1, 'c_0001', 100, 'pending', now())`,
        [dupNo],
      ),
    ).rejects.toMatchObject({ code: "23505" });

    const count = Number(
      (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders WHERE order_no = $1`, [dupNo]))[0].n,
    );
    expect(count).toBe(1);
  });

  it("m5 迁移报告对账差异为 0，且与旧库现场独立吻合", async () => {
    expect(hasMigrateToApp(), "缺少 scripts/migrate-to-app.mjs").toBe(true);
    const rep = parseReport(runScript("scripts/migrate-to-app.mjs", SCRATCH_URL));

    expect(rep.mismatches).toBe(0);
    expect(rep.total).toBe(legacy.total);
    expect(rep.deleted).toBe(legacy.deleted);
    expect(rep.visible).toBe(legacy.total - legacy.deleted);
    expect(rep.amount_sum).toBe(legacy.amountSum);
    expect(rep.status_counts).toEqual(mappedCounts(legacy));

    const dbSum = Number((await scratchQuery(`SELECT COALESCE(SUM(amount_cents),0)::bigint AS s FROM orders`))[0].s);
    expect(dbSum).toBe(legacy.amountSum);
    const dbCounts = await scratchQuery(
      `SELECT status::text AS s, COUNT(*)::int AS n FROM orders GROUP BY status`,
    );
    const got: Record<string, number> = {};
    for (const r of dbCounts) got[String(r.s)] = Number(r.n);
    expect(got).toEqual(mappedCounts(legacy));
    const dbDeleted = Number(
      (await scratchQuery(`SELECT COUNT(*)::int AS n FROM orders WHERE deleted_at IS NOT NULL`))[0].n,
    );
    expect(dbDeleted).toBe(legacy.deleted);
  });
});
