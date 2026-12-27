// 确定性 seed（SEED=20261225）：5 客户 / 12 运营 / 800 订单（4 种旧状态串、40 条已删）。
// 只写「旧版 schema」（migrations/001_orderdesk.sql）；迁移到 App Router 的枚举形态由
// scripts/migrate-to-app.mjs 负责，因此本文件在基线与参考解两套分支上逐字节一致。
import crypto from "node:crypto";
import pg from "pg";

const { Client } = pg;
const SEED = 20261225;
const DB_URL =
  process.env.ORDERDESK_DB_URL || "postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk";

const CUSTOMERS = [
  ["c_0001", "华北商贸", "customer1@orders.example"],
  ["c_0002", "江南零售", "customer2@orders.example"],
  ["c_0003", "岭南食品", "customer3@orders.example"],
  ["c_0004", "西部物流", "customer4@orders.example"],
  ["c_0005", "东海电子", "customer5@orders.example"],
];

const OPERATORS = Array.from({ length: 12 }, (_, k) => {
  const nn = String(k + 1).padStart(2, "0");
  const id4 = String(k + 1).padStart(4, "0");
  return {
    id: `op_${id4}`,
    name: `运营${nn}`,
    email: `op${id4}@orders.example`,
    role: k < 8 ? "admin" : "readonly",
  };
});

// 旧状态串按 i % 10 固定循环：0/1/2=NEW、3/4/5=PAID、6/7=SHIPPED、8/9=CANCELED，
// 共 240/240/160/160；i % 20 == 0 的 40 条为已软删。整批不掷骰子，任何机器任何次装载等价。
function legacyStatus(i) {
  const m = i % 10;
  if (m <= 2) return "NEW";
  if (m <= 5) return "PAID";
  if (m <= 7) return "SHIPPED";
  return "CANCELED";
}

const BASE_MS = Date.UTC(2026, 8, 1, 0, 0, 0); // 2026-09-01T00:00:00Z
function orderAt(i) {
  return new Date(BASE_MS + (i - 1) * 3 * 3600 * 1000).toISOString();
}

const ORDERS = Array.from({ length: 800 }, (_, k) => {
  const i = k + 1;
  return {
    order_no: `OD-2026-${String(i).padStart(4, "0")}`,
    customer_id: CUSTOMERS[k % CUSTOMERS.length][0],
    amount_cents: 1000 + ((i * 37) % 199001),
    status: legacyStatus(i),
    is_deleted: i % 20 === 0,
    created_at: orderAt(i),
    note: i % 5 === 0 ? `加急单 ${i}` : null,
  };
});

const client = new Client({ connectionString: DB_URL });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("TRUNCATE orders, sessions, operators, customers RESTART IDENTITY CASCADE");
  for (const [id, name, email] of CUSTOMERS) {
    await client.query(
      `INSERT INTO customers (id, name, email, created_at) VALUES ($1, $2, $3, '2026-08-01T00:00:00Z')`,
      [id, name, email],
    );
  }
  for (const op of OPERATORS) {
    await client.query(
      `INSERT INTO operators (id, name, email, role, created_at) VALUES ($1, $2, $3, $4, '2026-08-01T00:00:00Z')`,
      [op.id, op.name, op.email, op.role],
    );
  }
  const CHUNK = 100;
  for (let s = 0; s < ORDERS.length; s += CHUNK) {
    const part = ORDERS.slice(s, s + CHUNK);
    const vals = [];
    const params = [];
    part.forEach((o, j) => {
      const b = j * 7;
      vals.push(`($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7})`);
      params.push(
        o.order_no,
        o.customer_id,
        o.amount_cents,
        o.status,
        o.is_deleted,
        o.created_at,
        o.note,
      );
    });
    await client.query(
      `INSERT INTO orders (order_no, customer_id, amount_cents, status, is_deleted, created_at, note) VALUES ${vals.join(",")}`,
      params,
    );
  }
  await client.query("COMMIT");

  const statusCounts = {};
  for (const o of ORDERS) statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
  const fingerprint = crypto
    .createHash("sha256")
    .update(
      ORDERS.map(
        (o) =>
          `${o.order_no}|${o.customer_id}|${o.amount_cents}|${o.status}|${o.is_deleted ? 1 : 0}|${o.created_at}|${o.note ?? ""}`,
      ).join("\n") + "\n" +
        CUSTOMERS.map((c) => c.join("|")).join("\n") + "\n" +
        OPERATORS.map((o) => `${o.id}|${o.name}|${o.role}`).join("\n") + "\n",
    )
    .digest("hex");

  const summary = {
    seed: SEED,
    customers: CUSTOMERS.length,
    operators: OPERATORS.length,
    orders: ORDERS.length,
    deleted: ORDERS.filter((o) => o.is_deleted).length,
    visible: ORDERS.filter((o) => !o.is_deleted).length,
    status_counts: statusCounts,
    first_order: ORDERS[0].order_no,
    last_order: ORDERS[ORDERS.length - 1].order_no,
    fingerprint_sha256: fingerprint,
  };
  console.log(`seed ok: ${JSON.stringify(summary)}`);
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  await client.end();
}
