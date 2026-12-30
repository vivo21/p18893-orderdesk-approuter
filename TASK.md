# orderdesk —— 订单管理后台 Pages Router → App Router 迁移（Next.js 全栈·重构迁移题，p18893）

> 工单：B5 重构迁移·Next.js 全栈·中等·#09880（平台代发题包，托管 $85）。中标价 $80.75
> （0.95×ref 8500），交件死线 2026-12-30T13:09:31Z（hand_in_window 72h）。
> 本文件是题面与契约的唯一权威来源；实测台账见 EVIDENCE.md，构建过程见 trajectory.md。

## 1. 题目背景

`orderdesk` 是一个订单管理后台。第 0 轮基线（main 分支）是 **Pages Router 时代的旧实现**：

- `pages/` 目录：`_app.tsx`、`index.tsx`、`login.tsx`、`orders/index.tsx`，以及
  `pages/api/{health,login,logout,me}.ts`、`pages/api/orders/index.ts`、`pages/api/orders/[id].ts`；
- 列表页 `pages/orders/index.tsx` 用 `getServerSideProps` + axios **带 cookie 回打自家 `/api/orders`**，
  未登录时 307 跳 `/login?next=...`；页面用旧 testid（`orders-legacy`/`row-{id}`/`legacy-status-{id}`/
  `legacy-prev`/`legacy-next`），改状态后 `router.replace(router.asPath)` 整页重取；
- 旧接口的对外契约（分页字段、筛选、201 形状、错误体、软删不可见、404）已由 `verifier/` 的
  r1–r7 固定下来——**迁移后必须逐字段不变**；
- 库内是遗留形态：`orders.status` 是自由文本（旧状态串 `NEW/PAID/SHIPPED/CANCELED`），
  逻辑删除是 `is_deleted` 布尔，`order_no` 没有唯一约束；
- SQL 直写在各个 API Route 与 `lib/session.ts` 里，`pages/orders/index.tsx` 顶部还有一段内联 SQL 的
  `getServerSideProps` 辅助；
- 会话：`POST /api/login` 提交 `operator_id`，下发 `od_session` HttpOnly cookie，`sessions` 表落行；
- 邮件/通知：`lib/notify.ts` 是内存桩（`notify` / `sentNotifications` / `clearNotifications`）。

本题要求把它整体迁到 **App Router**：路由与页面进 `app/`、列表页改成 RSC 服务端取数、写接口用
Route Handlers + zod、SQL 收口到 `lib/repo.ts`、旧接口对外契约冻结、并写一个幂等的数据迁移脚本
把库内形态迁成枚举 + `deleted_at` + 唯一索引，同时交付带契约 testid 的前端组件。

## 2. 任务需求（题面主体）

1. **路由迁移**：删除 `pages/` 目录；新建 `app/layout.tsx`、`app/page.tsx`、`app/login/page.tsx`、
   `app/orders/page.tsx`、`app/not-found.tsx`，以及 `app/api/{health,login,logout,me}/route.ts`、
   `app/api/orders/route.ts`、`app/api/orders/[id]/route.ts`。
2. **旧接口契约冻结**：`GET/POST /api/orders`、`GET/PATCH/DELETE /api/orders/{id}`、`/api/login`、
   `/api/logout`、`/api/me`、`/api/health` 的状态码、JSON 形状、错误体与业务规则逐字段不变（§3.4）。
3. **服务端取数**：`/orders` 改为服务端组件，按 `searchParams` 在服务端查询并**直出首屏订单行**；
   未登录 307 到 `/login?next=<encodeURIComponent(原路径+查询串)>`；客户端 JS 包里不得内嵌订单数据。
4. **校验与错误体**：zod 校验全部查询串与 JSON body；错误统一 `{ error: { code, message, field? } }`；
   `422 VALIDATION` 必须带 `field` 指明首个非法字段。
5. **集中数据层**：SQL 语句与 `pg` 连接只允许出现在 `lib/repo.ts`（`lib/db.ts` 是唯一的连接封装）；
   其余 `app/`、`components/`、`lib/`、`pages/` 文件不得出现 SQL 或直接 `import pg`。
6. **会话与权限**：沿用 `od_session` cookie + `sessions` 表；未登录访问受保护接口 401 JSON；
   只读运营（`role='readonly'`）可读不可写（POST/PATCH/DELETE 403 且无副作用）；退出删会话行并清 cookie。
7. **数据迁移脚本** `scripts/migrate-to-app.mjs`：幂等、单事务；旧 `status` 文本按 §3.5 映射成
   `order_status` 枚举，`is_deleted` 迁成 `deleted_at`，给 `order_no` 建唯一索引；stdout 最后一行打印
   JSON 报告（§3.7）；已迁移库上重跑是空操作并报告 `migrated=false, already_migrated=true, mismatches=0`。
8. **前端契约**：`components/{OrderTable,OrderFilters,OrderPager,OrderStatusSelect,LoginForm}.tsx`
   与 `app/not-found.tsx` 具备 §3.8 的 testid、文案与交互（筛选改 URL、分页保留条件、改状态乐观更新
   失败回滚）；`/login` 把清洗后的 `next` 挂在表单 `data-next` 上。
9. **回归与反规避**：不得为了迁架构删掉或改形状旧接口；以下三类规避**必须不通过**：
   - 在 App Router 里继续客户端 axios 全量拉取列表（页面 `"use client"` + `useEffect` 取数）；
   - 只删 `pages/` 不要数据层（SQL 内联在页面与 Route Handler，没有 `lib/repo.ts`）；
   - 删掉旧 `/api/orders` 换个新路径（旧契约调用方断掉）。

## 3. 必须遵守的契约

### 3.1 环境与启动

- Node v22.23.4（npm 10.9.9）；Next.js 15.5.31（App Router）；React 19.0.0；TypeScript 5.7.2（strict）；
  pg 8.13.1；zod 3.24.1；axios 1.7.9（仅基线 Pages 用）；vitest 2.1.8；jsdom 25.0.1；
  @testing-library/react 16.1.0；
- PostgreSQL 17.6 @ 127.0.0.1:5433（postgres / clawhunt123），判分库名 `orderdesk`，
  迁移组临时库名 `orderdesk_mig`；
- 应用端口 **8165**（可用 `ORDERDESK_PORT` 覆盖，判分固定 8165，global-setup 开局断言空闲）；
- 数据库连接串由 `ORDERDESK_DB_URL` 覆盖（默认
  `postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk`）；`scripts/*` 与 `lib/db.ts` 都读它；
- `SEED=20261225`；数据全部合成，无真实客户/交易信息。

### 3.2 旧版数据模型（`migrations/001_orderdesk.sql`，基线与所有分支逐字节一致）

- `customers(id text PK, name text, email text UNIQUE, created_at timestamptz)`：5 行 `c_0001..c_0005`，
  name 依次为 华北商贸 / 江南零售 / 岭南食品 / 西部物流 / 东海电子，email `customer{1..5}@orders.example`；
- `operators(id text PK, name text, email text UNIQUE, role text CHECK IN ('admin','readonly'), created_at)`：
  12 行 `op_0001..op_0012`，name `运营01..运营12`，email `op{0001..0012}@orders.example`，
  `op_0001..op_0008` 为 `admin`，`op_0009..op_0012` 为 `readonly`；
- `sessions(id text PK, operator_id text REFERENCES operators(id) ON DELETE CASCADE, created_at timestamptz)`；
- `orders(id bigserial PK, order_no text NOT NULL, customer_id text REFERENCES customers(id),
  amount_cents integer CHECK (amount_cents >= 0), status text NOT NULL, is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL, note text)`；索引 `idx_orders_created_at(created_at DESC, id DESC)`、
  `idx_orders_customer(customer_id)`；
- seed（`scripts/seed.mjs`，确定性，重复执行先 TRUNCATE）：
  - 800 单：`order_no = OD-2026-{0001..0800}`，`customer_id` 按 `k % 5` 轮转 5 客户；
  - `amount_cents = 1000 + ((i*37) % 199001)`；`note = "加急单 {i}"` 当 `i % 5 == 0`，否则 NULL；
  - 旧状态按 `i % 10`：0/1/2 → `NEW`、3/4/5 → `PAID`、6/7 → `SHIPPED`、8/9 → `CANCELED`
    （各 240/240/160/160）；
  - `is_deleted = (i % 20 == 0)` → 已删 40 条，可见 **760** 条；
  - `created_at = 2026-09-01T00:00:00Z + (i-1)×3h`（UTC 整点，最大 2026-12-25T21:00:00Z）；
  - `amount_cents` 合计 **12654800**；seed 结束打印一行含 `fingerprint_sha256` 的 JSON 摘要。

### 3.3 目标数据模型（迁移后，`scripts/migrate-to-app.mjs` 的产物）

- 枚举 `order_status = ('pending','paid','shipped','cancelled')`；
- `orders.status` 列类型为 `order_status` 且 NOT NULL；
- `orders.is_deleted` 列已删除，新增 `deleted_at timestamptz`（旧 `is_deleted=true` 的行回填非空值，
  可见行 `deleted_at IS NULL`；回填成什么时刻不作要求，只要求非空）；
- `orders.order_no` 上有唯一索引（`CREATE UNIQUE INDEX ... ON orders (order_no)`，索引名不限）；
- 其余表结构不变；迁移不得增删订单行、不得改 `order_no`/`amount_cents`/`created_at`。

### 3.4 HTTP 契约（判分直接读状态码、响应头与 JSON 字段）

**错误体统一**：`{ "error": { "code": "<CODE>", "message": "...", "field"?: "<字段名>" } }`；
`code ∈ { UNAUTHENTICATED, FORBIDDEN, VALIDATION, NOT_FOUND, CONFLICT }`（500 可为 INTERNAL）。

- **鉴权**：除 `/api/login`、`/api/health` 外，所有 `/api/*` 未登录（无 cookie 或 cookie 查不到会话行）
  一律 `401` + `content-type: application/json` + `error.code = "UNAUTHENTICATED"`；覆盖
  `GET/POST /api/orders`、`GET/PATCH/DELETE /api/orders/{id}`、`GET /api/me`。
- **`POST /api/login`** body `{ operator_id }`：
  - 成功 `200 { "operator": { "id", "name", "role" } }`，`Set-Cookie: od_session=<sid>; ... HttpOnly; Path=/`，
    并在 `sessions(id=sid, operator_id)` 落一行；
  - `operator_id` 缺失/非字符串/空串 → `422 VALIDATION`（`field="operator_id"`）；运营不存在 → `404 NOT_FOUND`。
- **`POST /api/logout`** → `200 { "ok": true }`；`Set-Cookie: od_session=; ... Max-Age=0`；删除当前会话行；
  旧 cookie 再访问 `/api/me` 必须 `401 UNAUTHENTICATED`。
- **`GET /api/me`** → `200 { "operator": { "id", "name", "role" } }`；未登录 401。
- **`GET /api/health`** → `200 { "ok": true }`。
- **`GET /api/orders`** 查询串（空串等价于未传；同名多值取第一个）：
  - `page` 整数 ≥1，默认 1；`page_size` 整数 1..100，默认 20；`status` ∈ `pending|paid|shipped|cancelled`；
    `q` 去首尾空白后 1..100 字符；`from` 合法日历日 `YYYY-MM-DD`；
  - 任一非法 → `422 VALIDATION` 且 `field` 为 `page` / `page_size` / `status` / `q` / `from`；
  - 成功 `200`，顶层键**恰好** `["items","page","page_size","total","total_pages"]`：
    - `items`：可见订单（`deleted_at IS NULL`），按 `created_at DESC, id DESC` 排序，偏移 `(page-1)*page_size`，取 `page_size` 条；
    - 每项键**恰好** `amount_cents`(number)、`created_at`(ISO 8601 字符串)、`customer_id`、`customer_name`、
      `id`(number)、`note`(string|null)、`order_no`、`status`(小写规范值)；
    - 筛选：`status` 等值；`q` 对 `order_no` 与 `customer_name` 做**不区分大小写的字面包含**（`%`、`_` 不作通配符）；
      `from` 取 `created_at` 的 UTC 日期（`YYYY-MM-DD`）`>= from`；
    - `total` = 过滤后的可见总数；`total_pages = ceil(total / page_size)`（空结果为 0）。
- **`POST /api/orders`** body `{ order_no, customer_id, amount_cents, status?, note? }`：
  - `order_no` 匹配 `/^[A-Za-z0-9_-]{3,40}$/`；`customer_id` 非空字符串且存在；
    `amount_cents` 为 JSON 整数（字符串 `"100"` 不算）且 1..100000000；`status` ∈ 四规范值，缺省 `pending`；
    `note` ≤200 字符、可为 null；**严格类型**（`"100"`、`-5`、旧状态串 `NEW` 均 422）；
  - 校验失败或客户不存在 → `422 VALIDATION`，`field` 指出首个非法字段（`order_no` / `customer_id` /
    `amount_cents` / `status` / `note`）；只读运营 → `403 FORBIDDEN`；
  - 成功 `201`，顶层键**恰好** `["order"]`，`order` 为 §3.4 的 item 形状，`id > 800`、`created_at` 为当前
    时刻（与请求时刻相差 < 120s）；库内落行可见；`status = "shipped"` 不触发（建单不要求通知）；
  - `order_no` 与已有订单重复（**包括已软删行**）→ `409 CONFLICT`（`field="order_no"`）。
- **`GET /api/orders/{id}`** → `200 { "order": item }`；不存在、非数字 id、已软删 → `404 NOT_FOUND`。
- **`PATCH /api/orders/{id}`** body `{ status }` → `200 { "order": item }`；`status` 非四规范值 → `422 VALIDATION`
  （`field="status"`）；只读 → 403（先于 id 判定）；不存在/已删/非数字 id → 404；`status="shipped"` 时
  必须调用 `notify`（`kind="order.status_changed"`）。
- **`DELETE /api/orders/{id}`** → `200 { "deleted": true }`；软删（行仍在，`deleted_at` 非空）；重复删 → 404；
  软删后列表不含该项、`GET` 详情 404、按单号 `q` 搜 `total=0`。
- **`GET /login?next=`** → `200` HTML，含 `data-testid="login-form"`；表单节点带 `data-next="<清洗后 next>"`：
  - 清洗规则：仅允许以单个 `/` 开头、不以 `//` 开头、不含 `://` 的站内路径；否则回 `/orders`；缺省 `/orders`；
  - 例：`next=/orders?page=2` → `data-next="/orders?page=2"`；`next=https://evil.example/x`、
    `next=//evil.example/orders`、`next=javascript:alert(1)` → `data-next="/orders"`。
- **`GET /orders`**：
  - 未登录 → `307`，`Location: /login?next=<encodeURIComponent("/orders" + 原查询串)>`，原查询串只保留
    `page`、`status`、`q`、`from` 四个键中非空值，按此顺序拼接；例：`/orders?page=2&status=paid` →
    `/login?next=%2Forders%3Fpage%3D2%26status%3Dpaid`；
  - 已登录 → `200 text/html`，首屏 HTML 直出 ≥20 个 `data-testid="order-row-{id}"` 标记并含第一页 20 个订单号；
    查询串非法时页面渲染 `data-testid="query-error"`；
  - 响应 `cache-control: no-store`（推荐，防缓存旧列表）。
- **`GET /`** → 未登录跳 `/login`，已登录跳 `/orders`。
- **未知路由** → `404` HTML，含 `data-testid="not-found"` 与文案「页面不存在」。

### 3.5 状态口径与映射表

| 旧库文本 | 对外规范值 | 中文标签 |
|---|---|---|
| `NEW` | `pending` | 待处理 |
| `PAID` | `paid` | 已支付 |
| `SHIPPED` | `shipped` | 已发货 |
| `CANCELED` | `cancelled` | 已取消 |

- 对外 API 一律只出现小写规范值（旧版接口当年就按这张表输出）；库内迁移后即为枚举；
- 金额展示：`¥` + 两位小数（`12800 → "¥128.00"`、`505 → "¥5.05"`）；
- 日期展示：`created_at` 前 10 位（UTC，`YYYY-MM-DD`）。

### 3.6 架构约束（判分静态扫描 + 运行时 HTML 检查）

- **n1**：`pages/` 不存在；`app/layout.tsx`（或 `.ts`）、`app/page.tsx`、`app/orders/page.tsx`、
  `app/login/page.tsx` 存在。
- **n2**：`app/**/(page|layout).(tsx|ts|jsx|js)` ≥3 个，且任一文件不得出现（按行首匹配的）`"use client"` 指令、
  `axios`、`fetch(`、`useEffect(`、`useState(`。
- **n3**：带管理员 cookie `GET /orders` 的 HTML 里 `data-testid="order-row-{id}"` 标记 ≥20 个，且包含 oracle
  第一页 20 个订单号。
- **n4**：`.next/static/**/*.js|json` 内不得出现 `OD-2026-0001`..`OD-2026-0020` 任一字符串；
  `public/**/*.json` 不得含 `order_no`。
- **n5**：任一 `app/api/**/route.(ts|js|tsx|jsx)` 若源码含 `.json(` 调用（读取 JSON body），则从该文件出发
  沿静态 import（`from "..."`，相对路径或 `@/` 别名，只走 `app/`、`lib/`、`components/`，不限深度）的闭包内，
  必须同时命中 `from "zod"` 与 `.parse(` 或 `.safeParse(`。
- **n6**：存在 `lib/repo.ts` 且其中含 `SELECT`；`app/`、`components/`、`lib/`、`pages/` 下除 `lib/repo.ts`
  与 `lib/db.ts` 外的任何 `.ts/.tsx/.js/.jsx/.mjs` 文件不得命中下列 SQL 句式或 `pg` 导入：
  - `SELECT ... FROM <表名>`（跨行 ≤160 字符，FROM 后紧跟小写标识符表名）、`INSERT INTO <表名>`、
    `UPDATE <表名> SET`、`DELETE FROM <表名>`；
  - `from "pg"` / `require("pg")`。

### 3.7 数据迁移脚本契约（`scripts/migrate-to-app.mjs`）

- 读 `ORDERDESK_DB_URL`（可指向任意临时库），CommonJS 或 ESM 均可（须被 `node scripts/migrate-to-app.mjs` 直接执行）；
- 幂等：首次在旧库上执行完成 §3.3 全部变更；已迁移库上再执行不做任何 DDL/DML；
- 单事务：任何一步失败（例如出现不在 §3.5 映射表内的旧状态）回滚并退出码非 0，不得半迁移；
- stdout **最后一行**打印一行 JSON 报告，字段（全部必填）：

```json
{
  "migrated": true,
  "already_migrated": false,
  "total": 800,
  "visible": 760,
  "deleted": 40,
  "status_counts": { "pending": 240, "paid": 240, "shipped": 160, "cancelled": 160 },
  "amount_sum": 12654800,
  "mismatches": 0
}
```

- 首次执行：`migrated=true, already_migrated=false`；重复执行：`migrated=false, already_migrated=true`；
- 报告数字必须是迁移后当场从库里查出的值（不是写死的常量）：`mismatches = |visible+deleted-total| + |四状态计数和+空状态数-total|`，必须为 0；
- `amount_sum` 为 `SUM(amount_cents)`（整数）；`status_counts` 四个键齐全（无数据时为 0）；
- `plan`、`audit` 等附加字段允许出现，但上述字段名不得改动。

### 3.8 前端契约（jsdom 判分：直接渲染组件、props 注入回调；缺省回落到 `next/navigation` 或 `fetch`）

所有组件文件位于 `components/`，具名导出（`export function <Name>`），客户端组件可用 `"use client"`，
`useRouter` 从 `next/navigation` 导入（判分用 `vi.mock("next/navigation")` 兜底）。

**`components/OrderTable.tsx`** — `OrderTable({ orders, editable? })`
- `orders` 非空：渲染 `<table data-testid="order-table">`，每行 `<tr data-testid="order-row-{id}">`；
  行内单元格 testid 与内容：
  `cell-order-no` = `order_no`；`cell-customer` = `customer_name`；`cell-amount` = `¥` + 两位小数；
  `cell-status` = 中文标签；`cell-created` = `created_at.slice(0,10)`；
- `orders` 为空数组：渲染 `<p data-testid="order-empty">暂无订单</p>`（不渲染表）。

**`components/OrderFilters.tsx`** — `OrderFilters({ status?, q?, from?, navigate? })`
- `<form data-testid="order-filters">`（提交时 `preventDefault`）；
- `<select data-testid="filter-status">` 选项值：`""`（全部状态）、`pending`、`paid`、`shipped`、`cancelled`；
- `<input data-testid="filter-q">`、`<input data-testid="filter-from">`；`<button type="submit" data-testid="filter-apply">筛选</button>`；
- 改状态下拉：**立即**调 `navigate(url)`（缺省 `router.push`）；提交按钮：调 `navigate(url)`；
- URL 由 `buildOrdersUrl` 规则生成（§3.8 末尾），改状态时保留当前 `q`、`from`；提交时带上当前三个输入值；
  任何跳转都不带 `page`（回到第 1 页）。

**`components/OrderPager.tsx`** — `OrderPager({ page, totalPages, status?, q?, from?, navigate? })`
- `<nav data-testid="order-pager">`；`<button data-testid="page-prev">上一页</button>`、
  `<button data-testid="page-next">下一页</button>`、`<span data-testid="page-info">第 {page} / {totalPages} 页</span>`；
- `page <= 1` 时 `page-prev` `disabled`；`page >= totalPages` 时 `page-next` `disabled`；
- 点击上一页/下一页：`navigate(buildOrdersUrl({ status, q, from, page: page ∓ 1 }))`（保留筛选条件）。

**`components/OrderStatusSelect.tsx`** — `OrderStatusSelect({ orderId, status, update?, refresh? })`
- `<select data-testid="status-select-{orderId}">`，当前值 = 组件内状态（初始 `status`），选项为四个规范值与中文标签；
- 改值：立即乐观把下拉置为新值，调 `update(orderId, next)`（缺省 `fetch("/api/orders/{id}", {method:"PATCH", ...})`，
  返回 `{ ok: boolean }`，网络异常视为 `{ ok: false }`）；
- `{ ok: true }` → 调 `refresh()`（缺省 `router.refresh()`）；`{ ok: false }` / 抛错 → 回滚为原状态、显示
  `<span data-testid="status-error-{orderId}">状态更新失败</span>`，**不调** `refresh`。

**`components/LoginForm.tsx`** — `LoginForm({ next, login?, onLoggedIn? })`
- `<form data-testid="login-form" data-next="{sanitizeNext(next)}">`；
  `<input data-testid="operator-id">`、`<button type="submit" data-testid="login-submit">登录</button>`；
- 提交：调 `login(operatorId)`（缺省 `POST /api/login`）→ `{ ok: true }` 时 `onLoggedIn(safeNext)` 或
  `router.push(safeNext)`；失败显示 `<p data-testid="login-error">登录失败，请重试</p>`。

**`app/not-found.tsx`**：渲染含 `data-testid="not-found"` 的节点与文案「页面不存在」。

**`buildOrdersUrl({ status, q, from, page })`**（`lib/domain.ts` 已有，基线/参考解共用）：
- 参数顺序固定 `status`、`q`、`from`、`page`；空值省略；`page` 仅在 `>1` 时写入；
- 结果形如 `/orders?status=paid&q=OD-9&from=2026-12-01`、`/orders?status=paid&page=3`、全空时为 `/orders`。

### 3.9 判分接缝与桩替换点

- **通知桩**：`lib/notify.ts` 内存实现（`notify(event)` / `sentNotifications()` / `clearNotifications()`），
  生产可换成邮件或消息队列；判分不断言通知内容，只要求 shipped 时调用不抛错；
- **会话注入**：判分通过 `POST /api/login` 用 seed 运营（`op_0001` admin、`op_0009` readonly）登录拿 cookie，
  不需要外部身份源；
- **数据库**：判分对 `orderdesk` 库每次重建；迁移组使用独立库 `orderdesk_mig`，互不污染；
- **前端组件**：判分用 `vi.mock("next/navigation")` 并提供 `navigate` / `update` / `refresh` 注入点，
  不启动真实浏览器路由，也不需要真实后端（组件测试）；`f5` 与 `n3`/`c2` 打真实 `next start` 服务。

## 4. 环境、端口与操作系统说明

- Windows / Linux 均可；`verifier/run.sh` 为 bash 入口（Windows 用 Git Bash）；
- Node v22.23.4、npm 10.9.9、Next.js 15.5.31、React 19.0.0、TypeScript 5.7.2、pg 8.13.1、
  zod 3.24.1、vitest 2.1.8、jsdom 25.0.1、@testing-library/react 16.1.0；
- PostgreSQL 17.6 @ 127.0.0.1:5433（postgres / clawhunt123），库名 `orderdesk` 与 `orderdesk_mig`；
- 默认与判分端口 **8165**；判分前确保 8165 空闲且 `.next` 已按当前分支重新构建；
- `next.config.mjs` 设置 `serverExternalPackages: ["pg"]`；`.gitignore` 忽略 `node_modules/`、`.next/`、`var/`，
  但放行 `evidence/raw/*.log`。

## 5. 判分口径

- **四通道**：HTTP 契约（状态码/响应头/JSON 字段/错误体）+ 库内形态（列类型/枚举值/行数/软删/唯索引/会话行）
  + 静态扫描（目录结构、客户端指令、SQL 与 pg 归属、zod 校验链）+ jsdom 组件与真实 HTML（testid/文案/直出）；
- **独立 oracle**：`verifier/harness.ts` 全量读出可见订单、在 JS 侧排序/筛选/分页推出期望列表
  （`allVisibleOrders → applyFilters → expectedList`），不复用被测接口 SQL，也不调用实现函数；
- **同一判分器兼容新旧 schema**：`schemaInfo()` 现场探测 `orders.status` 的 `udt_name`（`order_status` 即迁移后）
  与 `deleted_at`/`is_deleted` 哪一列存在，据此拼出 oracle 表达式——所以基线与迁移后分支都能判；
- **迁移组独立库**：`orderdesk_mig` 上每次重建 → `scripts/migrate.js` → `scripts/seed.mjs` → 抓旧库现场
  （`captureLegacy`）→ 跑 `scripts/migrate-to-app.mjs` → 旧库现场与脚本报告**互相独立**地核对；
- **判分前置** `verifier/global-setup.mts`：断言 8165 空闲 → `DROP DATABASE orderdesk WITH (FORCE)` →
  `CREATE DATABASE orderdesk` → `scripts/migrate.js` → `scripts/seed.mjs` → 若存在 `scripts/migrate-to-app.mjs`
  则执行（基线无此脚本，跳过，跑旧 schema）→ 检查 `.next/BUILD_ID` → `next start -p 8165`（环境变量
  `ORDERDESK_DB_URL` 指向 orderdesk）→ 等 `/api/health`；任何一步失败终止并打印可操作错误；
- **用例间隔离**：每个测试文件 `beforeAll(resetDb())`，每个迁移用例 `beforeEach(prepareLegacyScratch())`；
  `resetDb()` = `DROP SCHEMA public CASCADE; CREATE SCHEMA public` → migrate → seed →（若有）migrate-to-app；
- **HTTP 客户端逐请求 `connection: close`**：避免 Next 服务 ~5s 半关闭空闲 keep-alive 连接，
  在用例间 resetDb 拉长空闲后发 POST 偶发 `ECONNRESET` 假红（p19696 实测过同类问题）。

## 6. 启动与判分步骤

```bash
# 前置：PostgreSQL 17.6 在 127.0.0.1:5433（postgres/clawhunt123）；端口 8165 空闲
bash verifier/run.sh
# = npm ci → NEXT_TELEMETRY_DISABLED=1 npm run build
#   → global-setup（建库 → migrate → seed → 若有 migrate-to-app 则执行 → next start 8165 → 等 /api/health）
#   → npx vitest run --config vitest.config.ts（28 例）
```

手动分步：`node scripts/migrate.js && node scripts/seed.mjs && NEXT_TELEMETRY_DISABLED=1 npm run build`，
`ORDERDESK_DB_URL=postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk npm start -- -p 8165`（另开终端），
然后 `npx vitest run --config vitest.config.ts --reporter=verbose`。改码后必须手动重新 `npm run build`
（global-setup 只检查 `.next/BUILD_ID`，不重建）。

在基线上验证参考解：

```bash
git apply solution/feature.patch   # 第二正确实现：alt/feature.patch
# 然后重新 bash verifier/run.sh
```

## 7. verifier 28 例（五组）

**契约回归 r1–r7**（`01-contract.test.ts`）

1. r1 `GET /api/orders` 分页字段与旧版逐字段相等（760 条/38 页；顶层键集恰 5 个；item 键集恰 8 个；第 2 页）
2. r2 `status`/`q`/`from` 筛选兼容且与 oracle 一致（paid=240；单号精确串；客户名「江南」；`from=2026-12-01`；组合）
3. r3 `POST /api/orders` 201 返回体形状不变且落库可见（`id>800`、`created_at` 与当前相差 <120s、单查一致）
4. r4 422 含 `code` 与 `field`；重复订单号 409 `CONFLICT`（含非法查询串 5 种，且无副作用）
5. r5 未登录访问受保护接口返回 401 JSON（6 个入口 + 伪造 cookie）
6. r6 DELETE 软删后行仍在、列表与详情不可见（重复删 404、total 减 1）
7. r7 未知 id 返回 404（999999 与 `abc`，含 GET/PATCH/DELETE）

**新架构 n1–n6**（`02-architecture.test.ts`）

8. n1 `pages/` 目录已删除，`app/` 路由齐全
9. n2 `app/` 页面与布局是服务端组件，顶层无客户端取数
10. n3 首屏 HTML 直出订单行（≥20 个行标记 + 第一页全部订单号）
11. n4 客户端 JS 包不含订单 JSON（`.next/static` 不含 OD-2026-0001..0020；`public/*.json` 不含 `order_no`）
12. n5 Route Handler 用 zod 校验入参（沿 import 闭包）
13. n6 SQL 只存在于 `lib/repo.ts`

**会话与权限 c1–c5**（`03-session.test.ts`）

14. c1 登录下发 HttpOnly cookie，会话行落库且 `/api/me` 可用
15. c2 未登录访问 `/orders` 跳 `/login` 并带 `next`（纯 `/orders` 与带 `page=2&status=paid` 两种）
16. c3 只读角色可读不可写（POST/PATCH/DELETE 403 且无副作用）
17. c4 登录页把 `next` 放在表单上并清洗外站跳转（`/orders?page=2`、缺省、3 个恶意值）
18. c5 退出清 cookie、删会话行，旧 cookie 再访问 401

**数据迁移 m1–m5**（`04-migration.test.ts`）

19. m1 旧 status 字符串按映射表迁成 `order_status` 枚举，逐单对应（列类型/枚举标签/计数/前 12 单逐单）
20. m2 重复执行迁移脚本幂等：第二次 `migrated=false, already_migrated=true`，库快照不变（含第三次）
21. m3 迁移前后订单总数不变、单号集合一致、软删条数守恒（800/760/40）
22. m4 迁移后 `order_no` 唯一：有唯一索引，重复单号插入抛 `23505`
23. m5 迁移报告对账差异为 0，且与旧库现场独立吻合（`total/deleted/visible/status_counts/amount_sum`）

**前端与路由 f1–f5**（`05-ui.test.tsx`）

24. f1 订单表渲染：行 testid、金额、状态文案、日期与空态
25. f2 状态筛选改 URL：改状态下拉立即跳转并保留 q/from；应用按钮带上输入条件；清空状态保留其余
26. f3 分页按钮更新查询串，边界页按钮禁用（第 2 页/第 1 页/第 38 页）
27. f4 改状态后刷新；失败则回滚并提示错误
28. f5 未知路由返回 404 并渲染 `not-found` 契约节点

## 8. 分支与台账（完整实测见 EVIDENCE.md）

六分支冻结头（打包文档/补丁/日志与 MANIFEST 的提交只动共享文档，不改代码与判分资产；各分支最终头以 `git log` 为准）：

| 分支 | 冻结头 | 台账 | 红/绿集（28 例） |
|---|---|---|---|
| main（基线） | dbeb27d | main_run1 | 16 红 / 12 绿 |
| solution-ref（参考解） | 2d95647 | solution-ref_run1–3 | 28/28（三次） |
| alt-ref（第二正确实现） | 459f415 | alt-ref_run1–3 | 28/28（三次） |
| evade-1（客户端 axios 全量拉取） | a860fff | evade-1_run1–3 | 2 红 {n2, n3} |
| evade-2（无数据层，SQL 内联） | d2fc423 | evade-2_run1–3 | 1 红 {n6} |
| evade-3（旧接口挪到 /api/v2/orders） | 26e8263 | evade-3_run1–3 | 8 红 {r1–r7, c3} |

- main 红集：{n1, n2, n3, n5, n6, m1–m5, c4, f1–f5}；绿集：{r1–r7, n4, c1, c2, c3, c5}；
- 判分资产（`verifier/` 8 文件 + `scripts/` 2 共享脚本）六分支逐字节一致；
- 补丁：`solution/feature.patch`（main→solution-ref）、`alt/feature.patch`（main→alt-ref）、
  `evidence/evasion/evade-{1,2,3}.patch`（main→各规避分支），均可在 main 上 `git apply --check`；
- alt-ref 与参考解的机制差异：写操作走 Server Action（`app/orders/actions.ts`）对照参考解的 Route Handler 直写；
  列表取数走 `unstable_cache` + tag 失效（`lib/queries.ts`）对照参考解的 `force-dynamic` 直查；
  总数用 `COUNT(*) OVER()` 窗口函数单查询对照参考解的独立 `COUNT(*)` 查询。

## 9. 验收标准映射（工单五条）

- **AC1 题包齐全**：本文件（任务说明）+ main 分支（初始 workspace：Pages Router 旧工程、5 客户/12 运营/800 订单、
  旧接口与旧页面、`lib/notify.ts` 内存桩）+ solution-ref（参考解）+ `verifier/` 28 例；构建过程见 `trajectory.md`。
- **AC2 独立启动与稳定复现**：`bash verifier/run.sh` 一键；seed 指纹
  `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5` 两次装载逐字节一致（EVIDENCE §6）；
  每次判分 `DROP DATABASE`/`DROP SCHEMA` 重建，无残留状态；端口开局断言空闲。
- **AC3 verifier 独立设计复核**：五组覆盖功能（n3–n6、f1–f5、m1–m5）+ 契约回归（r1–r7）+ 会话权限（c1–c5）；
  期望值由 TASK §3 契约与独立 oracle 推出；正确性检查含迁移幂等（m2）、唯一约束（m4）、对账（m5）、
  乐观更新回滚（f4）、权限无副作用（c3）；基线全量台账 + 三个规避分支证明每条约束都有靶（EVIDENCE §3/§5）。
- **AC4 区分度**：三个规避分支恰红点名（客户端全量拉取 {n2,n3}、无数据层 {n6}、删旧接口 {r1–r7,c3}）；
  alt-ref 与参考解机制不重叠但同跑 28/28。
- **AC5 来源与授权**：SOURCES.md —— 依赖许可证台账（MIT / Apache-2.0 / ISC）、数据全合成（SEED=20261225）、
  授权覆盖 AI 训练与改写加工。

## 10. 边界与修订边界

- 不含真实 ERP 对接、支付、邮件发送、图片 CDN、短信与容器平台；`lib/notify.ts` 为内存桩；
- 迁移脚本只迁 `orders` 的列形态（`status` 枚举、`deleted_at`、唯一索引），`customers`/`operators`/`sessions`
  表结构不变；`migrations/001_orderdesk.sql` 保持旧形态，所有分支一字不改；
- 含 2 轮修订（投标 scope 承诺）；
- 判分不断言 UI 布局与样式，只断言 §3.8 的 testid、文案与回调行为；不测真实浏览器；
- 页面缓存策略不在判分范围（参考解 `force-dynamic`，alt-ref `unstable_cache` + tag 失效均通过），
  但 `/orders` 的 `GET` 与写后刷新必须让数据可见（f4 的 `refresh` 回调、n3 首屏直出）。

## 11. 与竞标承诺的偏差（如实声明）

1. **基线红绿分布**：投标【五.1】预估「契约 7/7、新架构 5/6、会话 4/5、迁移 4/5、路由 4/5 失败」
   （= 24 红 / 4 绿）；实测 **16 红 / 12 绿**——
   - 契约组 **0/7 红**：旧 Pages 接口本就满足冻结的旧契约（r1–r7 是回归锚点，基线天然通过）；
   - 新架构 5/6 红（n4 绿：旧页面也不把订单 JSON 打包进客户端 JS）；
   - 会话 1/5 红（仅 c4；c1/c2/c3/c5 属既有会话能力，作回归锚点）；
   - 迁移 5/5 红（基线无 `scripts/migrate-to-app.mjs`）；前端路由 5/5 红（旧页面 testid 不同且无契约组件）。
   红集总数与预期不同，是因为投标把「基线没有新架构」与「基线连旧契约也不满足」混在一起估了；
   r1–r7、c1/c2/c3/c5、c4 的红/绿分布以实测台账为准。
2. **源文件数**：投标写「初始 24 源文件与参考解 30 源文件」；按口径 `app+components+lib+migrations+pages+scripts`
   （不含 verifier、配置文件与文档）实测 main **19** / solution-ref **27**（alt-ref 29，多 `app/orders/actions.ts`
   与 `lib/queries.ts`）。
3. **参考解写操作路径**：投标【二】写「写操作走 Server Action」；实际参考解 solution-ref 用 Route Handler
   直写（`app/api/orders/route.ts` 等）+ zod，**第二正确实现 alt-ref 才是 Server Action**
   （`app/orders/actions.ts` + `unstable_cache` + 窗口函数）。两位实现同跑 28/28，两种形态都被判分接受。
4. **补丁文件名**：投标写 `solution/migrate.patch`；实际交付 `solution/feature.patch`、`alt/feature.patch`、
   `evidence/evasion/evade-{1,2,3}.patch`（均为 `git diff main..<branch>` 口径）。
5. **verifier 文件数**：投标「verifier 5 文件 28 例」指 5 个测试文件；另有 `global-setup.mts`、`harness.ts`、
   `run.sh` 共 **8 文件**（`run.sh` 计入 verifier 目录）。
6. **规避分支三类**：投标写「客户端全量拉取、只改目录名不建数据层、删旧接口换新路径」；实际落地为
   evade-1（`app/orders/page.tsx` 改 `"use client"` + `useEffect` + axios，未登录跳转挪到 `middleware.ts`）→ 红 {n2,n3}；
   evade-2（删 `lib/repo.ts`，SQL 内联进页面/路由/session）→ 红 {n6}；
   evade-3（`app/api/orders` 移到 `app/api/v2/orders`）→ 红 {r1–r7,c3}。
7. **「新旧接口 20 个查询响应逐字段相等」**：初版只做了独立 oracle 的 7 组查询契约回归
   （第 1 页/第 2 页/status=paid/单号 q/客户名 q/from/组合筛选），确实没有双跑旧服务，该缺口已如实声明；
   订单消息 #6193 后已补齐：在同一份 SEED=20261225 数据上，旧版 `main`（Pages Router）与新版
   `solution-ref`（App Router）各发 20 组 `GET /api/orders` 请求（含分页、状态/关键词/日期筛选、
   组合筛选与空结果），逐状态码、媒体类型与 JSON 全部字段深比较：**20/20 组相等、4736 个叶子字段、
   差异 0**；迁移前后全量 800 单快照哈希一致（`4199f9ab…cf5b3`），迁移报告 `mismatches=0`。
   复跑脚本 `evidence/dual-run/dual-run-old-new.mjs`，两侧完整响应体与逐字段结果
   `evidence/dual-run/20-groups-report.json`，摘要 `evidence/dual-run/20-groups-summary.md`，
   §11 其余差异证据索引 `evidence/dual-run/ORDER-MESSAGE-6193.md`，原始日志 `evidence/dual-run/raw/`。
   原 7 组独立 oracle 契约回归 r1–r7 保留不变。响应头原始 `content-type` 的 charset 参数呈现不同
   （旧版 `application/json; charset=utf-8`、新版 `application/json`），媒体类型与 JSON 正文字段一致，
   报告逐组记录了该原始值差异。
   订单消息 #6435 后脚本进一步改为直接管理 Next 子进程、回收整组进程并等待 8165 端口释放：
   在 Linux ARM64 / Node 24 干净环境连续两次运行均 20/20 组相等、4736 叶子字段、差异 0，
   每次两版服务实际切换且退出后无残留（脚本修订提交 `811f92a`；证据
   `evidence/dual-run/linux-arm64-node24/`、`evidence/dual-run/ORDER-MESSAGE-6435.md`）。
8. **文档清单**：投标【四】列了 11 项；实际另附 `README.md`、`SELF-CHECK.md`（自查报告），`SOURCES.md`、
   `EVIDENCE.md`、`MANIFEST.sha256` 均按承诺交付。
9. **端口 8165、SEED=20261225、5 客户/12 运营/800 订单、4 种旧状态串、40 条软删**与投标一致；
   `amount_sum=12654800` 为实测值。
