# trajectory —— 构建轨迹与踩坑实录（p18893 orderdesk）

> 对应投标【二】实施路径与【五】证据口径：3 轮主体推进（契约与数据层 → 服务端取数与前端契约 →
> 迁移与回归），外加规避分支、判分加严与打包复验两轮。所有提交可用 `git log --all` 复核。

## 第 0 轮：基线（main，提交 8b27777 → 判分夹具修正至 dbeb27d）

- 搭工程：Next.js 15.5.31（Pages Router）+ TypeScript 5.7.2 strict + `pg` 直连（`lib/db.ts`）+
  zod 校验（`lib/validation.ts`）+ 领域纯函数（`lib/domain.ts`：状态映射/标签、`buildOrdersUrl`、
  `sanitizeNext`、`errorPayload`）+ `lib/notify.ts` 内存桩 + `lib/session.ts` 旧版会话。
- 数据：`migrations/001_orderdesk.sql`（customers/operators/sessions/orders，`status` 自由文本、
  `is_deleted` 布尔、`order_no` 无唯一约束）；`scripts/migrate.js` 台账式 SQL 迁移（CommonJS）；
  `scripts/seed.mjs`（SEED=20261225，5 客户/12 运营/800 订单，index 循环不掷骰子）。
- 旧实现：`pages/orders/index.tsx` 用 `getServerSideProps` + axios 带 cookie 回打 `/api/orders`，
  改写状态后 `router.replace(router.asPath)` 重取；旧 API 满足 r1–r7 的对外契约。
- 同步写好 28 例 verifier 与夹具（当时按「基线 24 红 / 4 绿」的投标预估设计，实测见第 1 轮）。
- 踩坑：
  - `next.config.mjs` 写了 `telemetry` 键，Next 15 不认并告警 → 删除，改用环境变量 `NEXT_TELEMETRY_DISABLED=1`；
  - 基线 `pages/api/login.ts`、`pages/api/orders/index.ts`、`pages/api/orders/[id].ts` 相对导入层级
    多写一层（`../../../lib` 实际应为 `../../lib`）→ 逐文件修正后 build 通过；
  - seed 运营 id 原为 `op_${2位}`（`op_01`）与契约 `op_0001` 不一致 → 改四位补零；补 email 时引用了
    未定义的 `n` 报 ReferenceError → 改用 `op${id4}@orders.example`；
  - `scripts/migrate.js` 初版用 ESM 语法且 package.json 无 `type:module`，触发
    `MODULE_TYPELESS_PACKAGE_JSON` 警告 → 改写为 CommonJS（`require`）。

## 第 1 轮：契约与数据层（solution-ref 主体，提交 aa43923）

- 删 `pages/` 与 `lib/legacy.ts`；新增 `lib/repo.ts`（`listOrders` 独立 `COUNT(*)` + 分页查询、
  `getOrder`、`customerExists`、`createOrder`（`status = $4::order_status`）、`updateOrderStatus`、
  `softDeleteOrder`（`deleted_at = now()`）、运营/会话读写）；`lib/session.ts` 改为 `next/headers` 的
  `cookies()`，查询全部委托 repo，自身不再含 SQL；新增 `lib/http.ts`（`jsonError`/`jsonOk`，`no-store`）。
- 迁移脚本 `scripts/migrate-to-app.mjs`：`alreadyMigrated()` 探测（枚举 + `deleted_at` + 无 `is_deleted`）→
  已迁移只读统计并输出报告；否则单事务建枚举、`deleted_at` 回填后删 `is_deleted`、`status_new` 映射
  并校验无 NULL 后替换、删旧列、建 `uq_orders_order_no` 与 `idx_orders_status_created`。
- 判分夹具两次收紧（都在 main 与 solution-ref 两侧同步提交，保持判分资产逐字节一致）：
  - r4 的校验数据由「二元组数组 + 解构错位」改为 `{body, field}` 对象数组；
  - n6 的 `SQL_RE` 初版把 `components/OrderFilters.tsx` 的 JSX `<select ...>` 与 `from = ""` 跨行误判成
    `SELECT ... FROM` → 收紧为 `FROM` 后必须紧跟小写表名标识符（`[a-z_][a-z0-9_]*`）；
  - c4 在 App Router 下失败：RSC flight 数据里带着未清洗的 `login?next=https%3A%2F%2Fevil.example...`
    原文，`not.toContain("evil.example")` 误伤 → 改为只断言 `data-next="..."` 属性值（用户可见的回跳目标）。
- 首跑 3 红（r4 数据 bug、n6 误报、c4 flight 原文）修完后 solution-ref 28/28。

## 第 2 轮：服务端取数与前端契约（solution-ref 收尾，提交 2d95647 及其后判分提交）

- `app/layout.tsx`、`app/page.tsx`（已登录跳 `/orders`，否则 `/login`）、`app/not-found.tsx`、
  `app/login/page.tsx`（`searchParams` 为 Promise，`sanitizeNext` 后传 `LoginForm`）、
  `app/orders/page.tsx`（RSC：未登录按 `page/status/q/from` 拼 `next` 后 307；`normalizeQuery` +
  `listQuerySchema` + `listOrders`；非法查询串渲染 `query-error`）。
- 五个 `components/*.tsx`：`OrderTable`（服务端组件，仅渲染 DTO）、`OrderFilters`（改状态下拉即跳、
  按钮提交、回第 1 页）、`OrderPager`（边界禁用、保留条件、`page<=1` 省略 page）、
  `OrderStatusSelect`（乐观置值 → 成功 `refresh()` → 失败回滚 + `status-error-{id}`）、
  `LoginForm`（`data-next` 挂清洗后 next）。
- Route Handlers：`app/api/{health,login,logout,me}/route.ts`、`app/api/orders/route.ts`（GET 列表 /
  POST 建单捕获 `23505` → 409 `CONFLICT` `field=order_no`）、`app/api/orders/[id]/route.ts`
  （`ctx.params` 为 Promise；非数字 id → 404；shipped 时 `notify`）。
- dispatch 顺序细节：PATCH/DELETE 先判只读（403）再判 id 合法/存在（404），与旧实现一致。
- 判分 n5 因 Route Handler 委托而第一次误红（见第 3 轮 alt-ref），回填为「沿 import 闭包看 zod 与
  parse/safeParse」，并把 SQL/pg 归属统一交给 n6，避免两组用例重复扣分。
- `05-ui.test.tsx` 由静态 `await import("../components/OrderTable")` 改为 `vi.importActual` 动态装载：
  静态导入在基线（组件不存在）会让整个测试文件在转换阶段挂掉，看不出每条用例各自的失败原因。

## 第 3 轮：迁移回归与第二正确实现（alt-ref，提交 459f415）

- alt-ref 在 solution-ref 上改写四处机制，验证判分不绑死实现：
  1. 写操作改 Server Action（`app/orders/actions.ts`，`ActionResult<T>` 判别联合），Route Handler 只做
     鉴权与错误码映射并委托 action；
  2. 列表取数用 `unstable_cache` + `revalidateTag("orders")`（`lib/queries.ts`），页面调 `getOrdersCached`；
  3. `lib/repo.ts` 的 `listOrders` 改用 `COUNT(*) OVER() AS total_count` 单查询（空页补计数查询）；
  4. `OrderStatusSelect` 缺省写路径走 `updateOrderStatusAction`。
- 踩坑：
  - n5 首跑红：zod 校验在 `app/orders/actions.ts` 里，`app/api/orders/route.ts` 自身不含 `zod` →
    n5 改为从 route 文件沿 import 闭包（相对/`@/`，限 app/ lib/ components/）拼源码后检查；
  - 脚本替换插入 `OrderStatusSelect` 的 import 时重复了一遍，build 报
    `Identifier 'updateOrderStatusAction' has already been declared` → 删重复行；
  - 迁移组曾在 `resetDb()` 把库迁成新枚举 schema 后仍按旧 `is_deleted` 查库而误红 → 夹具用
    `schemaInfo()` 现场探测列形态（`order_status` 枚举 vs 旧文本、`deleted_at` vs `is_deleted`），
    让同一判分器同时判基线与迁移后分支；迁移用例固定在独立临时库 `orderdesk_mig` 上跑。

## 第 4 轮：规避分支与判分加严

- evade-1（a860fff）：`app/orders/page.tsx` 改 `"use client"` + `useEffect` + axios 全量拉取，
  未登录跳转挪到 `middleware.ts` → 恰红 {n2, n3}，其余 26 例全绿（接口与迁移都真做了，只规避服务端取数）。
- evade-2（d2fc423）：删 `lib/repo.ts`，SQL 内联进 `lib/session.ts`、页面、Route Handler → 恰红 {n6}。
- evade-3（26e8263）：`app/api/orders` 整体挪到 `app/api/v2/orders`，旧路径 404 → 恰红 {r1–r7, c3}。
- 踩坑：`git mv` 与手动 `mv` 混用导致 `app/api/v2/orders/orders` 嵌套与索引状态错乱，两次失败后
  `git reset --hard` + `rm -rf app/api/v2` + 普通 `mv` + `git add -A` 重建；`evade-3` 分支名被先前
  残留 HEAD 抢占，`git checkout -b` 报已存在，后 `git reset --hard solution-ref` 对齐后再重做。
- 迁移报告实测（solution/alt 的 global-setup 日志末行）：
  `{"migrated":true,"already_migrated":false,"total":800,"visible":760,"deleted":40,
  "status_counts":{"pending":240,"paid":240,"shipped":160,"cancelled":160},
  "amount_sum":12654800,"mismatches":0}`。

## 第 5 轮：台账、打包与克隆复验

- 六分支各连跑 3 次（main 1 次，作为基线）写 `evidence/raw/*.log`；seed 在临时库 `orderdesk_seedcheck`
  上跑两次输出逐字节一致（`seed-run1.txt`/`seed-run2.txt`，diff 无差异，指纹
  `33b5d30f…f8d5`）；临时库用完 DROP。
- 五张补丁从 `git diff main..<branch>` 生成到 main 工作区（`solution/`、`alt/`、`evidence/evasion/`），
  在 main 上 `git apply --check` 全部通过。
- 全新空目录克隆 `_p18893-clone-check`，逐分支 `git checkout` → `npm ci`（一次，lock 六分支一致）→
  `npm run build` → `vitest run`，日志写入 `evidence/raw/clone_<branch>.log`（见 EVIDENCE §10）。
- 文档（TASK/README/SOURCES/EVIDENCE/SELF-CHECK/trajectory）+ 补丁 + 原始日志 + `MANIFEST.sha256`
  提交到六个分支（只动共享文档与证据，不改代码与判分资产）。

## 判分设计上刻意保留的边界

- 判分不启动真实浏览器：f1–f4 直接渲染组件并注入 `navigate/update/refresh`，`next/navigation` 由
  `vi.mock` 兜底；f5、n3、c2、c4 打真实 `next start` HTTP。
- 判分不比对样式与布局，只比对 TASK §3.8 的 testid、文案与回调参数。
- 迁移组与主判分库物理隔离（`orderdesk_mig`），避免迁移脚本的破坏性 DDL 影响契约组；`resetDb()` 每次
  `DROP SCHEMA public CASCADE` 后重跑 migrate/seed/（若有）migrate-to-app，用例间无状态残留。
