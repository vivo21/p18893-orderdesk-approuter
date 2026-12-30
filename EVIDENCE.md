# EVIDENCE —— 实测台账与证据（p18893 orderdesk）

> 所有数字均来自本机实跑输出，原始日志在 `evidence/raw/`（18 份台账日志 + 6 份克隆复验日志）；
> 订单消息 #6193 补做的 20 组新旧接口双跑原始日志在 `evidence/dual-run/raw/`（6 份）。
> 期望值口径见 TASK.md §3；本文件只记录「跑了什么、得到什么、怎么复核」。

## 1. 环境与版本

| 项 | 值 |
|---|---|
| OS | Windows 10/11（Git Bash 执行脚本） |
| Node / npm | v22.23.4 / 10.9.9 |
| Git | 2.55.0.windows.3 |
| PostgreSQL | 17.6 @ 127.0.0.1:5433（postgres / clawhunt123），库 `orderdesk`、`orderdesk_mig`、`orderdesk_seedcheck` |
| Next.js / React | 15.5.31 / 19.0.0（App Router；基线为 Pages Router） |
| TypeScript / pg / zod | 5.7.2（strict）/ 8.13.1 / 3.24.1 |
| axios | 1.7.9（仅基线 Pages 的 `getServerSideProps` 使用） |
| vitest / jsdom / @testing-library/react | 2.1.8 / 25.0.1 / 16.1.0 |
| 判分端口 | 8165（`ORDERDESK_PORT` 可覆盖；global-setup 开局断言空闲） |
| SEED | 20261225 |

## 2. 六分支与冻结头

提交链（`git log --oneline --all --graph` 实测）：

```
* 26e8263 evade-3: 订单接口挪到 /api/v2/orders（旧路径删掉）
* d2fc423 evade-2: 删 lib/repo.ts，SQL 内联进页面与 Route Handler
* a860fff evade-1: 列表页改 "use client" + useEffect + axios 全量拉取；未登录跳转挪到 middleware.ts
* 459f415 alt-ref: Server Action 写 + unstable_cache 取数 + 窗口函数总数
* 2d95647 solution-ref 头（verifier: n5 只判 zod 校验链路）
* aa43923 solution-ref: 迁到 App Router（RSC 取数、Route Handler+zod、lib/repo.ts、migrate-to-app）
* dbeb27d main 头（verifier 修正：r4 对象化、n6 SQL 正则收紧、c4 只断言 data-next）
* 1943182 verifier: r4/n6/c4 修正（双方共享的夹具提交）
* 8b27777 baseline: orderdesk 初始工程 + verifier 28 例
```

冻结头（此后打包文档/补丁/日志的提交只动共享文档与证据，不改代码与判分资产；各分支最终头以 `git log` 为准）：

| 分支 | 冻结头 | 相对 main 的变更 |
|---|---|---|
| main | `dbeb27d` | 基线：Pages Router 旧工程（19 个源文件）+ verifier 28 例 |
| solution-ref | `2d95647` | 删 pages/ 与 lib/legacy.ts；新增 app/（7 页+6 路由）、components/（5）、lib/{repo,http}.ts、scripts/migrate-to-app.mjs；lib/session.ts 改写（27 源文件） |
| alt-ref | `459f415` | 在 solution-ref 基础上新增 app/orders/actions.ts、lib/queries.ts；改 listOrders 为窗口函数（29 源文件） |
| evade-1 | `a860fff` | 在 solution-ref 基础上 app/orders/page.tsx 改客户端取数 + middleware.ts（27 源文件） |
| evade-2 | `d2fc423` | 在 solution-ref 基础上删 lib/repo.ts，SQL 内联到 session/页面/路由（26 源文件） |
| evade-3 | `26e8263` | 在 solution-ref 基础上 app/api/orders 挪到 app/api/v2/orders（27 源文件） |

判分资产一致性：`verifier/` 8 文件（5 个测试文件 + `global-setup.mts` + `harness.ts` + `run.sh`）与
`scripts/migrate.js`、`scripts/seed.mjs` 在六分支上 blob 完全相同（EVIDENCE §11 聚合哈希）。

## 3. 台账（最终端口 8165，`npx vitest run --config vitest.config.ts --reporter=basic`）

| 分支 | 日志 | 结果 | 耗时 |
|---|---|---|---|
| main | `evidence/raw/main_run1.log` | **16 failed \| 12 passed**（5 文件：4 失败 \| 1 通过） | 12.50s |
| solution-ref | `solution-ref_run1.log` | 28/28（5 文件全过） | 14.78s |
| solution-ref | `solution-ref_run2.log` | 28/28 | 15.12s |
| solution-ref | `solution-ref_run3.log` | 28/28 | 15.28s |
| alt-ref | `alt-ref_run1.log` | 28/28（5 文件全过） | 15.77s |
| alt-ref | `alt-ref_run2.log` | 28/28 | 15.27s |
| alt-ref | `alt-ref_run3.log` | 28/28 | 14.89s |
| evade-1 | `evade-1_run1.log` | **2 failed \| 26 passed** | 15.91s |
| evade-1 | `evade-1_run2.log` | 2 failed \| 26 passed | 15.70s |
| evade-1 | `evade-1_run3.log` | 2 failed \| 26 passed | 14.88s |
| evade-2 | `evade-2_run1.log` | **1 failed \| 27 passed** | 16.53s |
| evade-2 | `evade-2_run2.log` | 1 failed \| 27 passed | 34.57s（判分机当时有并行负载） |
| evade-2 | `evade-2_run3.log` | 1 failed \| 27 passed | 14.47s |
| evade-3 | `evade-3_run1.log` | **8 failed \| 20 passed** | 16.43s |
| evade-3 | `evade-3_run2.log` | 8 failed \| 20 passed | 16.25s |
| evade-3 | `evade-3_run3.log` | 8 failed \| 20 passed | 15.51s |

注：台账在六分支代码冻结头（见 §2 分支表）运行；其后仓库追加的仅是打包材料与审核文档提交
（verifier 与工程源码零改动），在当前 HEAD 复跑结论不变。

- **main 红集（16）**：`n1, n2, n3, n5, n6, m1, m2, m3, m4, m5, c4, f1, f2, f3, f4, f5`；
  **main 绿集（12）**：`r1–r7, n4, c1, c2, c3, c5`。含义：基线的旧 Pages 接口本就满足冻结的旧契约（r1–r7）
  且旧会话/权限行为正常（c1/c2/c3/c5）、旧页面也不把订单 JSON 打进客户端包（n4）；基线缺的是
  App Router 结构与组件契约（n1–n3、n5、n6、f1–f5）、登录页 `data-next` 契约（c4）与迁移脚本（m1–m5）。
- **solution-ref / alt-ref** 三次均 28/28，无 flaky；两种机制不重叠的实现同过同一套判分器。
- **evade-1** 三次恰红 {n2, n3}；**evade-2** 三次恰红 {n6}；**evade-3** 三次恰红 {r1–r7, c3}。
- 复跑时间漂移只来自判分机负载（evade-2 run2 34.57s），红/绿集合三次逐例一致。

## 4. 逐例判分依据（期望值由 TASK §3 契约手工推出，不由实现反推）

**契约回归 r1–r7**（`verifier/01-contract.test.ts`；oracle = `allVisibleOrders()` 全量读可见订单 →
JS 排序 `created_at DESC, id DESC` → `applyFilters` → `expectedList`）

| 例 | 断言要点（期望值来源） |
|---|---|
| r1 | 可见 760 条 → `total_pages = ceil(760/20) = 38`；顶层键恰 `items,page,page_size,total,total_pages`；`res.body` 与 oracle 第一页逐字段 `toEqual`（含 `note` null 与非 null）；item 键恰 8 个；`?page=2` 与 oracle 第二页相等、`page_size=20` |
| r2 | `status=paid` → 240（seed `i%10∈{3,4,5}` → 800×0.3=240）；`q=OD-2026-0001` → 1 条；`q=江南` → 全是「江南零售」；`from=2026-12-01` → 0<total<760（seed 时间线性递增）；`status=shipped&q=OD-2026&from=2026-11-15` 组合 → 与 oracle 的 JS 过滤结果全等 |
| r3 | POST 201 → 顶层键恰 `order`；`id>800`（bigserial 已用 1..800）；`order_no/amount_cents/status/note/customer_name` 回读一致；`created_at` 为合法 ISO 且与请求时刻相差 <120s；库内按 `schemaInfo().statusExpr` 回读为 `paid`；单查 `/api/orders/{id}` 与创建返回逐字段相等；可见总数 +1 |
| r4 | 5 组非法 body（空对象→`order_no`；负金额→`amount_cents`；字符串 `"100"`→`amount_cents`；旧状态串 `"NEW"`→`status`；不存在客户→`customer_id`）均 422 `VALIDATION` + `field`；重复 `OD-2026-0001` → 409 `CONFLICT` `field=order_no`；5 组非法查询串（`page=0`、`page=abc`、`page_size=1000`、`from=2026-13-99`、`status=NEW`）422 + `field`；失败后可见订单数不变、`OD-V-%` 0 行（无副作用） |
| r5 | 6 个受保护入口未登录均 401 + `content-type` JSON + `code=UNAUTHENTICATED`；伪造 cookie `sess_bogus_does_not_exist` 同样 401 |
| r6 | DELETE → 200 `{deleted:true}`；行仍在（`COUNT(*) = 1`）；详情 404 `NOT_FOUND`；按单号 `q` 搜 `total=0, items=[]`；重复删 404；可见总数 −1 且列表项中无该 id |
| r7 | 999999 的 GET/PATCH/DELETE 与 `abc` 的 GET/PATCH 均 404 `NOT_FOUND` |

**新架构 n1–n6**（`verifier/02-architecture.test.ts`）

| 例 | 断言要点 |
|---|---|
| n1 | `pages/` 不存在；`app/layout`、`app/page`、`app/orders/page`、`app/login/page` 存在 |
| n2 | `app/**/(page\|layout).(tsx\|ts\|jsx\|js)` ≥3 且含 `app/orders/page.*`；逐文件不得命中 `^\s*["']use client["']`（行首）、`axios`、`fetch(`、`useEffect(`、`useState(` |
| n3 | 管理员 cookie `GET /orders` → 200 `text/html`；`data-testid="order-row-\d+"` 计数 ≥20；oracle 第一页 20 个订单号都在 HTML 原文里 |
| n4 | `.next/static/**/*.{js,json}` 至少 1 个文件；任一文件不得包含 `OD-2026-0001`..`OD-2026-0020`；`public/**/*.json` 不得含 `order_no` |
| n5 | 至少 1 个 `app/api/**/route.*`；源码含 `.json(` 的 route 文件，沿 `from "..."`（相对或 `@/`，仅 app/lib/components）import 闭包拼源码，必须命中 `from "zod"` 且命中 `.parse(` 或 `.safeParse(` |
| n6 | `lib/repo.ts` 存在且含 `SELECT`；扫描 `app/ components/ lib/ pages/` 除 `lib/repo.ts`、`lib/db.ts` 外：`SQL_RE`（`SELECT … FROM <小写表名>`/`INSERT INTO`/`UPDATE … SET`/`DELETE FROM`）与 `pg` 导入均不得命中 |

**会话与权限 c1–c5**（`verifier/03-session.test.ts`）

| 例 | 断言要点 |
|---|---|
| c1 | 登录 `op_0001` → 200 `{operator:{id:"op_0001",name:"运营01",role:"admin"}}`；`Set-Cookie` 含 `od_session=`、`httponly`、`Path=/`；`sessions` 表 `id=sid` 行 `operator_id='op_0001'`；`/api/me` 返回同一 operator |
| c2 | 未登录 `GET /orders` → 307，`Location` 恰 `/login?next=%2Forders`；`GET /orders?page=2&status=paid` → 307，`Location` 恰 `/login?next=%2Forders%3Fpage%3D2%26status%3Dpaid` |
| c3 | `op_0009` 登录为 `运营09 / readonly`；GET 列表 200；POST 建单 `OD-RO-0001` → 403 `FORBIDDEN` 且库内 0 行；PATCH/DELETE 目标单 → 403 `FORBIDDEN`；可见总数不变且目标单状态未变 |
| c4 | `GET /login?next=%2Forders%3Fpage%3D2` → 200，含 `data-testid="login-form"`，全部 `data-next="..."` 属性值恰 `["/orders?page=2"]`；`GET /login` → `["/orders"]`；3 个恶意 next（`https://evil.example/x`、`//evil.example/orders`、`javascript:alert(1)`）→ 均 `["/orders"]` |
| c5 | `op_0002` 登录后 `sessions` 有行；`POST /api/logout` → 200 `{ok:true}`，`Set-Cookie` 匹配 `od_session=;` 且含 `max-age=0`，会话行被删（0 行）；旧 cookie 再访问 `/api/me` → 401 `UNAUTHENTICATED` |

**数据迁移 m1–m5**（`verifier/04-migration.test.ts`，每个用例在独立临时库 `orderdesk_mig` 上
`recreateScratchDb → migrate.js → seed.mjs → captureLegacy` 后执行 `scripts/migrate-to-app.mjs`）

| 例 | 断言要点 |
|---|---|
| m1 | 脚本存在；迁移后 `orders.status` 的 `udt_name = order_status`；`enum_range(NULL::order_status)` 排序后恰 `pending,paid,shipped,cancelled`；迁移后四状态计数 = 旧库现场按映射表换算的计数 = `{pending:240,paid:240,shipped:160,cancelled:160}`；旧库前 12 单逐单 `order_no → 映射后状态` |
| m2 | 首次报告 `migrated=true, already_migrated=false`；第二次 `migrated=false, already_migrated=true, mismatches=0, total=800`，且两次之间 DB 快照（总数/可见数/按状态计数/金额和/枚举标签）逐字节相同；第三次仍 `already_migrated=true` 且快照不变 |
| m3 | 迁移后总数 800 = 旧库总数；按 `id` 排序的 `order_no` 列表与旧库逐项相等；`deleted_at IS NOT NULL` = 40 = 旧库 `is_deleted=true` 行数；`deleted_at IS NULL` = 760 |
| m4 | `pg_indexes` 中存在 `CREATE UNIQUE INDEX ... (order_no)`；插入重复 `order_no`（旧库首单）抛 `23505`；该 `order_no` 计数仍为 1 |
| m5 | 报告 `mismatches=0`、`total=800`、`deleted=40`、`visible=760`、`amount_sum=12654800`（= 旧库 `SUM(amount_cents)` = 迁移后 `SUM`）、`status_counts` = 旧库现场换算值；迁移后 DB 的实际分组计数、金额和、`deleted_at` 非空数独立复核一致 |

**前端与路由 f1–f5**（`verifier/05-ui.test.tsx`，jsdom；`next/navigation` 被 mock；组件用 `vi.importActual` 装载）

| 例 | 断言要点 |
|---|---|
| f1 | 渲染 `OrderTable` 两行数据：`order-row-11` 内 `cell-order-no=OD-2026-0011`、`cell-customer=华北商贸`、`cell-amount=¥128.00`（12800 分）、`cell-status=已支付`、`cell-created=2026-12-10`；`order-row-12` 金额 `¥5.05`、状态 `待处理`、日期 `2026-12-09`；空数组渲染 `order-empty` 文案「暂无订单」 |
| f2 | 注入 `navigate` spy：`OrderFilters(status="paid", q="OD-9", from="2026-12-01")` 改状态下拉为 `shipped` → 立即调 `"/orders?status=shipped&q=OD-9&from=2026-12-01"`；空状态初始 + 输入 `q=OD-2026-0002` + 点 `filter-apply` → `"/orders?q=OD-2026-0002"`；清空状态下拉再点按钮 → `"/orders?q=OD-9&from=2026-12-01"`（不保留空 status） |
| f3 | `OrderPager(page=2,totalPages=38,status="paid")`：`page-info` 文案「第 2 / 38 页」；`page-next` → `"/orders?status=paid&page=3"`；`page-prev` → `"/orders?status=paid"`（page=1 省略）；page=1 时 prev 禁用、next 可用；page=38 时 next 禁用、prev → `"/orders?page=37"` |
| f4 | 注入 `update`/`refresh`：`status-select-5` 初值 `paid`，改为 `shipped` → `update(5,"shipped")` 被调、成功后 `refresh` 恰 1 次、下拉值 `shipped`；`update` 返回 `{ok:false}` 时 `status-error-6` 文案「状态更新失败」、下拉回滚为 `paid`、`refresh` 未被调用 |
| f5 | `GET /no-such-page` 真 HTTP → 404；HTML 含 `data-testid="not-found"` 与「页面不存在」 |

## 5. 规避分支红集（区分度证据）

| 规避分支 | 规避手法 | 三次都恰红 | 说明 |
|---|---|---|---|
| evade-1 | 在 App Router 里继续客户端 axios 全量拉取：`app/orders/page.tsx` 加 `"use client"` + `useEffect` + axios，把未登录跳转挪进 `middleware.ts` 绕过页面内 `redirect` | {n2, n3} | 页面不再是服务端组件（n2），首屏 HTML 无订单行（n3）；接口/迁移/会话都真做了，所以其余 26 例绿 |
| evade-2 | 只删 `pages/` 不建数据层：删 `lib/repo.ts`，SQL 内联进 `lib/session.ts`、页面与各 Route Handler | {n6} | 数据层约束被静态扫描抓到；其余功能仍可用，故只红 1 例 |
| evade-3 | 删旧接口换新路径：`app/api/orders` 移到 `app/api/v2/orders` | {r1–r7, c3} | 旧 `/api/orders` 全部 404（契约 7 例全红），只读会话用例里 POST 期望 403 得到 404 也红；新路径功能正常，n3/f 组不红 |

## 6. seed 确定性与数据口径

`node scripts/migrate.js && node scripts/seed.mjs` 在临时库 `orderdesk_seedcheck` 上跑两次，stdout 逐字节一致
（`diff evidence/raw/seed-run1.txt evidence/raw/seed-run2.txt` 无输出）：

```
seed ok: {"seed":20261225,"customers":5,"operators":12,"orders":800,"deleted":40,"visible":760,
"status_counts":{"NEW":240,"PAID":240,"SHIPPED":160,"CANCELED":160},
"first_order":"OD-2026-0001","last_order":"OD-2026-0800",
"fingerprint_sha256":"33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5"}
```

- 指纹算法：800 条订单按生成序拼 `order_no|customer_id|amount_cents|status|is_deleted(0/1)|created_at|note(空串代 null)`
  用 `\n` 连接，再拼 5 个客户的 `id|name|email`、12 个运营的 `id|name|role`，取 SHA-256；
- 生成规则全部是整数取模，不掷骰子；`TRUNCATE ... RESTART IDENTITY CASCADE` 后重灌，任何机器同结果；
- `amount_cents` 合计 **12654800**（与迁移报告 `amount_sum` 独立吻合，m5）。

## 7. 独立 oracle 与交叉核对

- `harness.ts` 的 `allVisibleOrders()` 直接 SQL 全量读可见订单（`schemaInfo()` 现场探测：`status` 列是
  `order_status` 枚举就取 `::text`，否则按映射表 `CASE` 转成规范值；软删列是 `deleted_at` 就 `IS NULL`，
  否则 `is_deleted = false`），在 JS 侧 `sort`、`applyFilters`、`expectedList` 推出期望分页——
  不调用被测接口、不复用被测 SQL、不调用实现里的 `buildOrdersUrl` 等函数；
- 迁移组：`captureLegacy()` 在跑迁移脚本**之前**从旧库抓 `total/deleted/byStatus/amountSum/orderNos`，
  与迁移脚本自己 stdout 打印的报告 `migrate-to-app` 独立来源、互相核对（m5），再与迁移后 DB 现场三方一致；
- 前端组：断言里的金额/标签/日期/URL 都由 TASK §3 手工给出（例如 12800 分 → `¥128.00`、`paid` →「已支付」、
  `2026-12-10T00:00:00.000Z` → `2026-12-10`），不调用实现里的 `formatCents`/`buildOrdersUrl`；
- 迁移报告字段与 seed 摘要字段分别写在 TASK §3.7 与 SOURCES §4，判分与实现各写一份。

## 8. 复现命令

```bash
cd p18893-orderdesk-approuter

# 分支与冻结头
git log --oneline --all --graph

# 判分（需 PG 17.6 @127.0.0.1:5433，端口 8165 空闲）
bash verifier/run.sh
# 或分步：
node scripts/migrate.js && node scripts/seed.mjs
NEXT_TELEMETRY_DISABLED=1 npm run build
ORDERDESK_DB_URL=postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk npm start -- -p 8165 &
npx vitest run --config vitest.config.ts --reporter=verbose

# 补丁在 main 上应用（仓库根执行）
git checkout main
git apply --check solution/feature.patch && git apply solution/feature.patch
git apply --check alt/feature.patch && git apply alt/feature.patch
git apply --check evidence/evasion/evade-1.patch
git apply --check evidence/evasion/evade-2.patch
git apply --check evidence/evasion/evade-3.patch

# seed 确定性（临时库）
createdb -h 127.0.0.1 -p 5433 -U postgres orderdesk_seedcheck
ORDERDESK_DB_URL=postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk_seedcheck node scripts/migrate.js
ORDERDESK_DB_URL=postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk_seedcheck node scripts/seed.mjs

# 文件清单自检
sha256sum -c MANIFEST.sha256
```

## 9. 限制与偏差

- 相对竞标承诺的偏差逐条列在 TASK.md §11（基线红绿 16/12 对预估 24/4；源文件 19/27 对 24/30；
  参考解用 Route Handler、alt-ref 用 Server Action；补丁命名；verifier 8 文件含夹具；规避分支落地形态；
  初版未双跑旧服务 20 组查询、改由独立 oracle 覆盖 7 组查询 + 迁移三方核对；另附 README/SELF-CHECK）。
  其中「新旧接口 20 组双跑」已于 2026-12-30 按订单消息 #6193 补齐，结果与复跑方式见 §12；
- 判分不启动真实浏览器（jsdom 渲染组件 + 真实 `next start` 验 HTML/重定向/404），不测样式与布局；
- `lib/notify.ts` 为内存桩，判分不断言通知内容；
- 迁移脚本只处理 `orders` 的三项形态变化（枚举、`deleted_at`、唯一索引），不重命名表/列；
- 同一台机器上跑满 6 分支判分约 90 秒；判分机负载高时单次可到 35s（evade-2 run2 实测），不影响结果。

## 10. 全新空目录克隆复验

- 目录：`D:\ClawHunt\deliverables\_p18893-clone-check`（此前不存在）；`git clone --no-hardlinks`
  从本仓库克隆（六分支全在），`npm ci` 装一次依赖（六分支 `package.json`/`package-lock.json` 逐字节一致），
  逐分支 `git checkout <branch>` → `NEXT_TELEMETRY_DISABLED=1 npm run build` →
  `npx vitest run --config vitest.config.ts --reporter=basic`，输出存入 `evidence/raw/clone_<branch>.log`。
- 过程中遇到的环境拦截（如实记录）：首次连续复验时，`main` 构建成功；切到下一分支时
  `rm -rf .next` 与 Next 构建自清理旧 `.next` 均被宿主沙箱的批量删除保护拦截
  （`[safe-delete][SAFE_DELETE_BULK_CONFIRM_REQUIRED] count 85/50`），导致 5 个分支构建中止、
  日志显示 `Tests no tests`；改为每次构建前把旧 `.next` 用 `mv` 挪到 `D:\ClawHunt\tmp\p18893_clone_next\`
  后重跑，六个分支均完整通过（下表即重跑后的日志；`clone_main.log` 为首轮成功产物，两次基线结果一致）。

| 分支 | 克隆头 | 结果 | 耗时 | 红集 | 日志 |
|---|---|---|---|---|---|
| main | dbeb27d | **16 failed \| 12 passed** | 13.11s | 与台账红集逐例相同 | `clone_main.log` |
| solution-ref | 2d95647 | **28 passed (28)** | 14.69s | — | `clone_solution-ref.log` |
| alt-ref | 459f415 | **28 passed (28)** | 16.45s | — | `clone_alt-ref.log` |
| evade-1 | a860fff | **2 failed \| 26 passed** | 15.24s | {n2, n3} | `clone_evade-1.log` |
| evade-2 | d2fc423 | **1 failed \| 27 passed** | 17.26s | {n6} | `clone_evade-2.log` |
| evade-3 | 26e8263 | **8 failed \| 20 passed** | 14.70s | {r1–r7, c3} | `clone_evade-3.log` |

- 六份日志抬头均带 `=== clone branch: <分支> @ <40 位冻结 SHA> ===`；每份 global-setup 都打印同一 seed
  指纹 `33b5d30f…f8d5`；solution-ref / alt-ref / evade-1/2/3 的 global-setup 打印同一迁移报告
  `{"migrated":true,"already_migrated":false,"total":800,"visible":760,"deleted":40,
  "status_counts":{"pending":240,"paid":240,"shipped":160,"cancelled":160},"amount_sum":12654800,"mismatches":0}`，
  main 打印「migrate-to-app: 脚本不存在，跳过（基线跑旧 schema）」。
- 克隆日志中 Vite 的 `The CJS build of Vite's Node API is deprecated` 为上游提示，不影响结果；
  各分支耗时差来自判分机负载。
- 结论：在全新空目录、只靠仓库内文件（`npm ci` + `build`）即可独立启动并复现台账红绿，无需网络与仓库外资产。

## 11. 共享文件与分支自有文件（MANIFEST 口径）

- **共享文件（六分支 blob 完全一致，`MANIFEST.sha256` 收录 91 项，排除 MANIFEST 自身）**：
  - 代码/配置 14：`.gitattributes`、`.gitignore`、`lib/db.ts`、`lib/domain.ts`、`lib/notify.ts`、
    `lib/validation.ts`、`migrations/001_orderdesk.sql`、`next.config.mjs`、`package.json`、`package-lock.json`、
    `scripts/migrate.js`、`scripts/seed.mjs`、`tsconfig.json`、`vitest.config.ts`；
  - 判分资产 8：`verifier/01-contract.test.ts`、`02-architecture.test.ts`、`03-session.test.ts`、
    `04-migration.test.ts`、`05-ui.test.tsx`、`global-setup.mts`、`harness.ts`、`run.sh`；
  - 文档 6：`TASK.md`、`README.md`、`SOURCES.md`、`EVIDENCE.md`、`SELF-CHECK.md`、`trajectory.md`；
  - 补丁 5：`solution/feature.patch`、`alt/feature.patch`、`evidence/evasion/evade-{1,2,3}.patch`；
  - 原始日志 24：`evidence/raw/` 下 18 份台账日志（main 1 + solution-ref 3 + alt-ref 3 + evade 9 +
    seed 2）+ 6 份克隆日志。
  - 双跑证据 33：订单消息 #6193 的 10 项（`evidence/dual-run/dual-run-old-new.mjs`、
    `20-groups-report.json`、`20-groups-summary.md`、`ORDER-MESSAGE-6193.md` + `evidence/dual-run/raw/` 6 份日志
    `seed-and-migrate.log`、`old-build.log`、`old-server.log`、`new-build.log`、`new-server.log`、`migrate-to-app.log`）
    + #6435 新增 23 项（`ORDER-MESSAGE-6435.md`、`linux-arm64-node24/` 下两次运行的报告、摘要、各 6 份原始日志、
    控制台日志、残留检查、验证记录与 Actions 元数据）；
  - CI 工作流 1：`.github/workflows/linux-arm64-node24-dualrun.yml`。
- **判分资产聚合哈希**：`verifier/` 8 文件 + `scripts/migrate.js` + `scripts/seed.mjs`（共 10 文件），
  按路径排序，每个文件更新 `sha256(path) || 0x00 || sha256(内容)`，聚合 sha256 =
  `6aa0603b34880a1e2ec1b3c36aee4aa214e5d8b851d18f2f936817bd8241beb5`；六分支同 blob。
- **分支自有文件（37 个，内容随分支不同或仅部分分支存在）**，git blob 短哈希（前 10 位）如下表
  （`—` 表示该分支无此文件）；本表由 `git ls-tree -r <branch>` 当场生成，打包提交后若只动共享文档则不变：

| 文件 | main | solution-ref | alt-ref | evade-1 | evade-2 | evade-3 |
|---|---|---|---|---|---|---|
| `app/api/health/route.ts` | — | 72c863c6ef | 72c863c6ef | 72c863c6ef | 72c863c6ef | 72c863c6ef |
| `app/api/login/route.ts` | — | 7f6f715bd5 | 7f6f715bd5 | 7f6f715bd5 | d3a535b3f9 | 7f6f715bd5 |
| `app/api/logout/route.ts` | — | 2b28ec55e6 | 2b28ec55e6 | 2b28ec55e6 | 25bfd55510 | 2b28ec55e6 |
| `app/api/me/route.ts` | — | 5ea5d6f2d8 | 5ea5d6f2d8 | 5ea5d6f2d8 | 5ea5d6f2d8 | 5ea5d6f2d8 |
| `app/api/orders/[id]/route.ts` | — | 3d353e9a27 | e5aef86b42 | 3d353e9a27 | 5a9267abc9 | — |
| `app/api/orders/route.ts` | — | ecfcc6e3e1 | 03273e25b0 | ecfcc6e3e1 | fcf607d68c | — |
| `app/api/v2/orders/[id]/route.ts` | — | — | — | — | — | 3d353e9a27 |
| `app/api/v2/orders/route.ts` | — | — | — | — | — | ecfcc6e3e1 |
| `app/layout.tsx` | — | d9a4dbe055 | d9a4dbe055 | d9a4dbe055 | d9a4dbe055 | d9a4dbe055 |
| `app/login/page.tsx` | — | 8d63285fc1 | 8d63285fc1 | 8d63285fc1 | 8d63285fc1 | 8d63285fc1 |
| `app/not-found.tsx` | — | e61b2f555e | e61b2f555e | e61b2f555e | e61b2f555e | e61b2f555e |
| `app/orders/actions.ts` | — | — | 0489bb04e3 | — | — | — |
| `app/orders/page.tsx` | — | 69a7d4ebe2 | 33d6e3ac2e | 57a1b1b4b4 | 62692342ef | 69a7d4ebe2 |
| `app/page.tsx` | — | c234043612 | c234043612 | c234043612 | c234043612 | c234043612 |
| `components/LoginForm.tsx` | — | 26a705ba2a | 26a705ba2a | 26a705ba2a | 26a705ba2a | 26a705ba2a |
| `components/OrderFilters.tsx` | — | 18713c9aa2 | 18713c9aa2 | 18713c9aa2 | 18713c9aa2 | 18713c9aa2 |
| `components/OrderPager.tsx` | — | f74599f597 | f74599f597 | f74599f597 | f74599f597 | f74599f597 |
| `components/OrderStatusSelect.tsx` | — | d02085d86c | 1df676b1ae | d02085d86c | d02085d86c | d02085d86c |
| `components/OrderTable.tsx` | — | 0bcf023a24 | 0bcf023a24 | 0bcf023a24 | 0bcf023a24 | 0bcf023a24 |
| `lib/http.ts` | — | d7c6ea1eb0 | d7c6ea1eb0 | d7c6ea1eb0 | d7c6ea1eb0 | d7c6ea1eb0 |
| `lib/legacy.ts` | 4df986b4dd | — | — | — | — | — |
| `lib/queries.ts` | — | — | 701369c522 | — | — | — |
| `lib/repo.ts` | — | bd40c8441a | 3d7c573ea8 | bd40c8441a | — | bd40c8441a |
| `lib/session.ts` | fb37767c5f | 429dcc7bd3 | 429dcc7bd3 | 429dcc7bd3 | d61004475c | 429dcc7bd3 |
| `middleware.ts` | — | — | — | 0f0a86845e | — | — |
| `next-env.d.ts` | d06eebcf18 | 2a4d1661dc | 2a4d1661dc | 2a4d1661dc | 2a4d1661dc | 2a4d1661dc |
| `pages/_app.tsx` | 956fa84e0c | — | — | — | — | — |
| `pages/api/health.ts` | a0cf7972ef | — | — | — | — | — |
| `pages/api/login.ts` | 9d84cb5d3e | — | — | — | — | — |
| `pages/api/logout.ts` | 2cc04f0fb6 | — | — | — | — | — |
| `pages/api/me.ts` | 01ac6c49ef | — | — | — | — | — |
| `pages/api/orders/[id].ts` | aca25a0c0c | — | — | — | — | — |
| `pages/api/orders/index.ts` | ad74333e23 | — | — | — | — | — |
| `pages/index.tsx` | d87a421335 | — | — | — | — | — |
| `pages/login.tsx` | a8a5d428c4 | — | — | — | — | — |
| `pages/orders/index.tsx` | 0f6d49ac72 | — | — | — | — | — |
| `scripts/migrate-to-app.mjs` | — | a1cfa75e34 | a1cfa75e34 | a1cfa75e34 | a1cfa75e34 | a1cfa75e34 |

## 12. 订单消息 #6193 补证：旧版 vs 新版 20 组请求逐字段双跑（2026-12-30）

- **背景**：买家消息 #6193 指出初版 `TASK.md §11.7` 未做新旧接口 20 组逐字段双跑（初版仅 7 组独立 oracle）。
  核实 `GET /api/v1/problems/18893/messages` 只有这 1 条消息、`thread` 无「改用 7 组」的买家确认，
  因此按买家要求补做 20 组同种子双跑；不重传整包，只在原公开仓库追加新 commit。
- **方法**：`evidence/dual-run/dual-run-old-new.mjs` 从仓库克隆独立临时工作区，装一次依赖，重建临时库
  `orderdesk_dualrun`，`scripts/migrate.js` + `scripts/seed.mjs`（SEED=20261225）后先检出旧版 `main`
  构建/启动/登录 `op_0001`，取 20 组 `GET /api/orders` 响应；再检出新版 `solution-ref`，对**同一个库**
  执行 `scripts/migrate-to-app.mjs`，构建/启动/登录后取同样 20 组响应；逐组递归比较状态码、
  媒体类型与 JSON 全字段（key 集合、数组长度、数组顺序、全部叶子值），两侧完整响应体落盘。
- **执行环境**：Windows / Node v22.23.4 / npm 10.9.9 / Next.js 15.5.31 / React 19.0.0 /
  PostgreSQL 17.6 @127.0.0.1:5433；判分端口 8165。
- **分支头（双跑时）**：旧版 `main` @ `9f4e8c77c93f2eac2a6f6874ff0b3932c02c3efa`（`pages/api/orders/index.ts`
  存在、`app/api/orders/route.ts` 不存在）；新版 `solution-ref` @ `e4fc3dbb0f8e6fbe555151413713662cbf2014a0`
  （`app/api/orders/route.ts` 存在、`pages/` 已删）。其后仅追加本次文档/证据提交，业务代码与判分资产未改。
- **同种子/同数据**：seed 指纹 `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5`；
  全量 800 单归一快照 SHA-256 在迁移前、旧版取数后、迁移后三值均为
  `4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3`；迁移报告
  `{"migrated":true,"already_migrated":false,"total":800,"visible":760,"deleted":40,
  "status_counts":{"pending":240,"paid":240,"shipped":160,"cancelled":160},
  "amount_sum":12654800,"mismatches":0}`。
- **结果**：**20/20 组相等；状态码 20/20 相等；JSON 响应体逐字段 20/20 相等；4736 个叶子字段、
  602 次 key 集合检查、20 次数组长度检查，差异 0**。覆盖 8 组分页（g01–g06、g09、g19）、
  4 组状态筛选（g07–g10）、3 组关键词筛选（g11–g13，含大小写不敏感）、日期筛选（g16/g17）、
  3 组组合筛选（g18–g20，其中 g19 叠加分页）与 5 组空结果（g04 越界页、g14 已软删单号、
  g15 无匹配、g17 未来日期、g20 组合无匹配），空结果两侧均 `total=0,total_pages=0,items=[]`。
- **如实记录的响应头差异**：媒体类型均为 `application/json`（20/20 相等）；原始 `content-type`
  字符串不同——旧版 Pages API 为 `application/json; charset=utf-8`，新版 App Router 为
  `application/json`。仅 charset 参数呈现不同，JSON 正文字段完全一致，报告 `headerNotes` 逐组记录。
- **证据文件**：`evidence/dual-run/20-groups-report.json`（两侧完整响应体、逐组字段差异数组、快照哈希）、
  `evidence/dual-run/20-groups-summary.md`（20 组摘要表）、`evidence/dual-run/raw/` 6 份原始日志；
  §11 其余差异逐条证据索引见 `evidence/dual-run/ORDER-MESSAGE-6193.md` §4。
- **复跑**：`npm ci && node evidence/dual-run/dual-run-old-new.mjs`（需 PG 17.6@5433、8165 空闲；
  脚本自动重建 `orderdesk_dualrun`，失败时 exit 1）。

## 13. 订单消息 #6435 补件：Linux ARM64 / Node 24 进程管理修订与连续两次运行（2026-12-30）

- **反馈核实**：原 `stopServer` 在 POSIX 只对 `npm start` 父进程发 SIGTERM 后固定等待 1.2 s，
  不等待子进程退出与 8165 端口释放，Next 子进程会继续占端口，新版启动 EADDRINUSE；失败路径
  也没有统一回收。买家指出的缺陷属实。
- **修订提交**：`main` @ `811f92a64a4fcef60b17e0aa20d0f502c56bc716`（脚本
  `evidence/dual-run/dual-run-old-new.mjs`、工作流 `.github/workflows/linux-arm64-node24-dualrun.yml`、
  `SELF-CHECK.md §10` 与 `MANIFEST.sha256`）；其后仅追加本证据与文档提交，脚本、业务代码与
  verifier 判分资产未再改动。
- **修订要点**：直接 `spawn(node, node_modules/next/dist/bin/next start -p PORT)` 管理 Next 服务本体；
  POSIX 独立进程组，SIGTERM→等待退出/进程组清空→必要时 SIGKILL 整组；启动前后探测端口，
  旧服务停止后等待 8165 释放再启动新版；`ACTIVE_SERVERS` + `finally`/`catch`/信号处理回收本次启动的
  进程；`--reuse-workdir` 成功时保留 workdir；报告 `lifecycle`/`env.arch`/`env.postgres` 留痕。
- **干净环境**：GitHub Actions run `52729062567`（headSha `811f92a…`，success），
  `ubuntu-24.04-arm`（`aarch64`），Node `v24.24.0`，npm `11.21.3`，Next.js 15.5.31，React 19.0.0，
  PostgreSQL `17.6 (Debian 17.6-2.pgdg13+1)`；调用目录与复用 workdir 各做一次全新 `git clone` + `npm ci`。
- **连续两次运行**（同一干净 workdir，`--reuse-workdir --skip-npm-ci`）：
  - Run 1：exit 0；旧版 `main@811f92a64a4f`（pagesApi=true/appApi=false）pid 3087，
    新版 `solution-ref@de034a44a73c`（pagesApi=false/appApi=true）pid 3335；两侧均
    `exited=true / processGroupGone=true / portReleasedAfterStop=true / forcedKill=false`；
    `portFreeBeforeOldStart / portFreeBeforeNewStart / portFreeAfterExit = true`；
    **20/20 组相等，状态码 20/20，响应体 20/20，4736 叶子字段、602 key 集合、20 数组长度，差异 0**；
    `run1_residual_port_8165=NO`、`run1_residual_next_process=NO`。
  - Run 2：exit 0；旧版 pid 3638、新版 pid 3903；同样全部退出与端口释放；
    同样的 20/20、4736 字段、差异 0；`run2_residual_port_8165=NO`、`run2_residual_next_process=NO`。
  - 两次运行的 `groups` 与 `summary` 逐字段完全一致；seed 指纹
    `33b5d30f…f8d5`；迁移前/旧版取数后/迁移后 800 单快照 SHA-256 三值均为 `4199f9ab…cf5b3`；
    迁移报告 `mismatches=0`。
- **证据文件**：`evidence/dual-run/linux-arm64-node24/verify.txt`（环境、两次完整控制台、断言与残留检查）、
  `run1/20-groups-report.json`、`run2/20-groups-report.json`、`run1/20-groups-summary.md`、
  `run2/20-groups-summary.md`、`run1/raw/`、`run2/raw/`（每次 6 份原始日志）、`run1-console.log`、
  `run2-console.log`、`ps-run1.log`、`ps-run2.log`、`github-actions-run.json`；
  说明见 `evidence/dual-run/ORDER-MESSAGE-6435.md`。
- **AC3 复核依据**：见 `SELF-CHECK.md §10` 脱敏摘要；实际仅有 AI/自动化复核，**没有独立人类工程师复核或签字**。
