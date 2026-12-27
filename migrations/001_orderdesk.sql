-- 001_orderdesk.sql —— 旧版订单后台（Pages Router 时代）的关系模型。
-- 注意这是「遗留形态」：orders.status 是自由文本（NEW/PAID/SHIPPED/CANCELED 四个旧状态串），
-- 逻辑删除用 is_deleted 布尔；order_no 没有唯一约束。迁移到 App Router 时由
-- scripts/migrate-to-app.mjs（参考解提供）收敛为 order_status 枚举 + deleted_at + 唯一约束。

CREATE TABLE customers (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  email      text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL
);

CREATE TABLE operators (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  email      text NOT NULL UNIQUE,
  role       text NOT NULL CHECK (role IN ('admin', 'readonly')),
  created_at timestamptz NOT NULL
);

CREATE TABLE sessions (
  id          text PRIMARY KEY,
  operator_id text NOT NULL REFERENCES operators (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL
);

CREATE TABLE orders (
  id           bigserial PRIMARY KEY,
  order_no     text NOT NULL,
  customer_id  text NOT NULL REFERENCES customers (id),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  status       text NOT NULL,
  is_deleted   boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL,
  note         text
);

CREATE INDEX idx_orders_created_at ON orders (created_at DESC, id DESC);
CREATE INDEX idx_orders_customer ON orders (customer_id);
