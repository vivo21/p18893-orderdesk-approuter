# SELF-CHECK —— p18893 orderdesk 交付前自查

本文件是提交前自查记录。所有数字均可在 `evidence/raw/` 原始日志逐条回读；
克隆复验在代码冻结头（`dbeb27d` / `2d95647` / `459f415` / `a860fff` / `d2fc423` / `26e8263`）执行，
打包提交只追加共享文档、补丁、原始日志与 `MANIFEST.sha256`，不改代码与判分资产。

## 1. 交付物逐项核对（工单 AC ↔ 实际存在）

| 工单验收原文 | 交付物 | 位置 | 状态 |
| --- | --- | --- | --- |
| 「一道完整的『Next.js 全栈·重构迁移』题：任务说明、初始 workspace、参考解、verifier 齐全」 | 题面 | `TASK.md`（§1–§11：背景、需求、HTTP/数据/迁移/前端/架构契约、28 例清单、验收映射、偏差声明） | ✓ |
| | 初始 workspace | `main` 分支：Pages Router 旧工程（`pages/` 10 文件、`lib/` 6 文件、`scripts/{migrate.js,seed.mjs}`、`migrations/001_orderdesk.sql`，共 19 源文件，不含 verifier/配置/文档）；5 客户/12 运营/800 订单（4 种旧状态串、40 条软删）；旧接口满足 r1–r7 | ✓ |
| | 参考解（两套不同机制） | `solution-ref`（Route Handler 直写 + RSC 直查 + 独立 COUNT，27 源文件，28/28）、`alt-ref`（Server Action + `unstable_cache` + 窗口函数，29 源文件，28/28）；差异见 TASK §8 | ✓ |
| | verifier | `verifier/` 8 文件（5 个测试文件 + `global-setup.mts` + `harness.ts` + `run.sh`）+ 28 例 | ✓ |
| 「环境能独立启动并稳定复现」 | 一键判分 | `verifier/run.sh`（`npm ci` → `build` → global-setup 重建库/迁移/seed/（若有）migrate-to-app/拉起 8165 → vitest 28 例） | ✓ |
| | 稳定复现 | 判分库每次 `DROP DATABASE`/`DROP SCHEMA` 重建；迁移组独立临时库 `orderdesk_mig`；seed 指纹两次装载一致（EVIDENCE §6）；各分支三次判分红绿逐例一致 | ✓ |
| | 全新空目录克隆复验 | 六场景在 `_p18893-clone-check` 实测（本文 §8、EVIDENCE §10；日志 `evidence/raw/clone_*.log`） | ✓ |
| 「verifier 由工程师独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互」 | 覆盖 | 28 例五组：契约回归 r1–r7（7）+ 新架构 n1–n6（6）+ 会话与权限 c1–c5（5）+ 数据迁移 m1–m5（5）+ 前端与路由 f1–f5（5） | ✓（复核依据见 §10；仅 AI/自动化复核，无人类工程师复核） |
| | 正确性检查 | 期望值由 TASK §3 契约与 harness 的独立 oracle 推出，不由实现反推（§3）；迁移对账三方独立吻合（旧库现场 / 脚本报告 / 迁移后 DB） | ✓ |
| | 回归 | r1–r7（旧接口契约）、c1/c2/c3/c5（会话与权限）、n4（客户端无订单 JSON）在基线即绿，参考解/alt 保持绿；基线红绿 = 16 红 / 12 绿 | ✓ |
| | 交互（适用时） | f1–f4 用 jsdom 直接渲染组件断言 testid/文案/回调参数（含乐观更新与失败回滚）；f5、n3、c2、c4 打真实 `next start` HTTP 验证 404 页、首屏直出、307 跳转与 `data-next` | ✓ |
| 「不完整实现与规避测试不通过；不同正确实现均通过」 | 不完整实现不通过 | 基线 main 在同一判分器下 16 红 / 12 绿；同一判分器对两套参考解 28 绿（三次）——差分即证据（EVIDENCE §3） | ✓ |
| | 规避测试不通过 | evade-1 恰红 {n2, n3}、evade-2 恰红 {n6}、evade-3 恰红 {r1–r7, c3}，各三次一致（EVIDENCE §5） | ✓ |
| | 不同正确实现均通过 | 应用层 Route Handler + RSC 直查 + 独立 COUNT（solution-ref）与 Server Action + `unstable_cache` + `COUNT(*) OVER()` 单查询（alt-ref）同跑 28/28 | ✓ |
| 「附来源与授权说明」 | 来源与授权 | `SOURCES.md`：原创声明、逐包许可证（MIT / Apache-2.0 / PostgreSQL License）、合成数据声明、AI 训练与改写授权 | ✓ |

## 2. 「测试真能拦住缺陷」

- **拿旧实现跑新测试必须失败**：基线 main（Pages Router 旧工程，未做迁移）在同一版判分器下
  **16 红 / 12 绿**（`evidence/raw/main_run1.log`，克隆复验 `clone_main.log` 同结果），同一判分器对
  solution-ref、alt-ref 均 **28 绿**（各三次）。12 条绿是**回归锚点**（r1–r7 旧契约本就成立、c1/c2/c3/c5
  既有会话能力、n4 旧页面也不把订单 JSON 打进客户端包），不是漏测：red/green 恰好区分
  「迁移新增的 16 条约束」与「迁移必须守住且基线已满足的 12 条旧行为」。
- **规避分支只红该红的**：三条规避红集 {n2,n3}（2）/ {n6}（1）/ {r1–r7,c3}（8）互不重叠、各自恰红，
  其余 20–26 例全绿——判分器不是「一锅端」。evade-1 的接口、迁移、会话全真做了，只规避服务端取数，
  所以只红 n2/n3；evade-2 只规避数据层收口，只红 n6；evade-3 只挪旧接口路径，契约组全红而新架构组不红。
- **判分器自身缺陷被逐条逼出并修正**（过程中真实发生的 5 次加严/修正，全部留档在 trajectory.md）：
  1. `05-ui.test.tsx` 初版静态 `import` 组件，基线缺组件时整文件在转换阶段挂掉 → 改 `vi.importActual`
     逐条装载，基线 f1–f5 各自红、各自给理由；
  2. r4 校验数据初版用二元组 + 解构错位导致 `errorField` 取不到 → 改 `{ body, field }` 对象数组；
  3. n6 `SQL_RE` 初版把 `components/OrderFilters.tsx` 的 JSX `<select>` 与 `from` 跨行误判成 SQL →
     收紧为 `FROM` 后必须跟小写标识符表名；随后把 SQL/pg 归属统一收给 n6、n5 只判 zod 链路，避免重复扣分；
  4. c4 初版断言 `not.toContain("evil.example")`，在 App Router 下被 RSC flight 数据里的原始 next 串误伤 →
     改为只断言 `data-next="..."` 属性值（用户实际回跳目标）；
  5. n5 初版只看 `route.ts` 自身源码，alt-ref 把 zod 放在被委托的 Server Action 里而误红 →
     改为沿静态 import 闭包（相对/`@/`，限 app/ lib/ components/）检查 `from "zod"` 与 `.parse`/`.safeParse`。
- **端口一致性**：按投标承诺固定 8165（`ORDERDESK_PORT` 可覆盖），global-setup 开局断言空闲，
  未发生端口返工。
- **未做（因此不声称）**：没有另造逐条变异探针集去逐行验证 verifier 断言；区分度证据由
  「基线差分 + 三规避分支 + 六场景克隆复验」承担。也**没有**在 Linux/CI 上跑过 `run.sh`。

## 3. 期望值不由实现自证

- 28 例期望值全部来自 `TASK.md §3` 契约文字与独立 oracle，不调用被测函数生成期望：
  - **分页/筛选**：`allVisibleOrders()` 直接 SQL 全量读可见订单（按 `schemaInfo()` 现场探测的列形态转状态），
    JS 侧 `sort(created_at DESC, id DESC)`、`applyFilters`（status 等值、q 小写包含 order_no/customer_name、
    from 比 UTC 日期前 10 位）、`expectedList`（slice）推出期望，**不复用**被测 SQL；
    期望常量手算：760 可见、`ceil(760/20)=38` 页、paid = 800×3/10 = 240；
  - **状态/金额/文案**：`NEW→pending→待处理` 等映射表写在 TASK §3.5 与 harness `LEGACY_MAP` 两份独立处；
    `12800 分 → ¥128.00`、`505 分 → ¥5.05`、`created_at` 前 10 位 —— 断言里写死字面量，不调用 `formatCents`；
  - **URL 拼装**：`OrderFilters` / `OrderPager` 断言里的期望 URL（`/orders?status=shipped&q=OD-9&from=2026-12-01`、
    `/orders?status=paid&page=3`、`/orders?status=paid`）按 TASK §3.8 规则手写，不调用 `buildOrdersUrl`；
  - **迁移**：`captureLegacy()` 在跑 `migrate-to-app.mjs` **之前**从旧库抓 `total/deleted/byStatus/amountSum/orderNos`，
    与脚本 stdout 报告（另一来源）以及迁移后 DB 现场三方核对（m5）；`amount_sum=12654800` 由 seed 公式
    `Σ(1000+(i*37)%199001)` 独立算出后再与三者比对；
  - **会话/跳转**：c2 的 `Location` 编码串（`%2Forders%3Fpage%3D2%26status%3Dpaid`）按 `encodeURIComponent`
    手写；c4 的 3 个恶意 next 为人为构造外站/伪协议用例。
- **两套独立实现互为交叉核对**：写路径 Route Handler 直写（solution-ref）对 Server Action（alt-ref），
  取数 `force-dynamic` 直查对 `unstable_cache` + tag 失效，总数两条独立查询对窗口函数单查询——
  对同一批断言给出相同结果且都 28/28；若判分期望被某套实现带偏，另一套不可能同步对上。
- **迁移组与契约组物理隔离**：m1–m5 只在 `orderdesk_mig` 临时库上跑破坏性 DDL，不污染主判分库。

## 4. 可复现性与字节一致性

- 判分资产（`verifier/` 8 + `scripts/migrate.js` + `scripts/seed.mjs`，共 10 文件）六分支逐字节一致：
  按路径排序，每个文件更新 `sha256(path) || 0x00 || sha256(内容)`，聚合 sha256 =
  `6aa0603b34880a1e2ec1b3c36aee4aa214e5d8b851d18f2f936817bd8241beb5`（本文件 §5 口径同 EVIDENCE §11）。
- 共享层 91 文件（MANIFEST 列出的全部项，加 MANIFEST 自身共 92 个共享 tracked 文件）六分支同 blob：
  代码/配置 14 + verifier 8 + 文档 6 + 补丁 5 + `evidence/raw` 24（18 份台账日志 + 6 份克隆日志）
  + `evidence/dual-run` 33（#6193 的 10 项 + #6435 新增 23 项）+ CI 工作流 1 + MANIFEST；
  分支自有 37 文件逐文件 git blob 表见 EVIDENCE §11。
- `.gitattributes` 设 `* -text`，blob = 磁盘原始字节，Windows CRLF 不参与转换。
- seed 固定 SEED=20261225，两次装载 stdout 逐字节一致，指纹
  `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5`（EVIDENCE §6）。
- 补丁可复放：五张补丁与 `git diff main..<branch>` 输出逐字节一致（sha256 如下），且在 main 上
  `git apply --check` 全 OK；补丁行数：`solution/feature.patch` 1682、`alt/feature.patch` 1783、
  `evade-1.patch` 1688、`evade-2.patch` 1607、`evade-3.patch` 1682。

| 补丁 | sha256 | 与 `git diff main..<branch>` 一致 |
|---|---|---|
| `solution/feature.patch` | `31453ce989e422fefe1f845b3600261cfa2d32dcd3d38540e5e37bd3f74782c8` | ✓ |
| `alt/feature.patch` | `0a2bec92eb6f06f66a63a873575a070e8f772f65ef507b0c991614cc212f5fb2` | ✓ |
| `evidence/evasion/evade-1.patch` | `fcb3d0490b12a5702586e521707f854d99512b033f1cba76d1b2c39e99fe110c` | ✓ |
| `evidence/evasion/evade-2.patch` | `7aaf3fcc9e099825be89260082d82461e5fc4fa0af857c93fd20a70401ded8cc` | ✓ |
| `evidence/evasion/evade-3.patch` | `575872ddf50f467050efe82d6ae8e4de6701ab9a9ec828226c49693b783c6d67` | ✓ |

- `MANIFEST.sha256` 收录共享层 91 项（排除 MANIFEST 自身），格式 `<sha256> *<path>`；
  生成后执行 `sha256sum -c MANIFEST.sha256`：**91/91 OK**（v1 打包时 57/57；订单消息 #6193 补证后 67/67；
  #6435 后 91/91，§9/§11 记录命令与结果）；
  打包提交后在六个分支上分别校验，结果一致。
- 克隆复验：全新空目录 `git clone` 六分支逐一 `npm ci`（一次，lock 六分支一致）→ `build` → `vitest`，
  六场景结果与台账逐例一致（§8、EVIDENCE §10）。

## 5. 自述数字与实测一致

| 文档自述 | 原始出处 |
| --- | --- |
| 基线 16 红 / 12 绿（红 {n1,n2,n3,n5,n6,m1–m5,c4,f1–f5}，绿 {r1–r7,n4,c1,c2,c3,c5}） | `evidence/raw/main_run1.log`（`Tests  16 failed \| 12 passed (28)`） |
| solution-ref 28/28 ×3 | `solution-ref_run1–3.log`（各 `Tests  28 passed (28)`） |
| alt-ref 28/28 ×3 | `alt-ref_run1–3.log` |
| evade-1 2 红 {n2,n3} ×3 | `evade-1_run1–3.log`（`Tests  2 failed \| 26 passed (28)`） |
| evade-2 1 红 {n6} ×3 | `evade-2_run1–3.log`（`Tests  1 failed \| 27 passed (28)`） |
| evade-3 8 红 {r1–r7,c3} ×3 | `evade-3_run1–3.log`（`Tests  8 failed \| 20 passed (28)`） |
| 克隆复验 6 场景（16/12、28/28、28/28、2/26、1/27、8/20） | `evidence/raw/clone_{main,solution-ref,alt-ref,evade-1,evade-2,evade-3}.log` |
| seed 5 客户/12 运营/800 单/40 删/760 可见、状态 240/240/160/160、指纹 `33b5d30f…f8d5` | `evidence/raw/seed-run1.txt`、`seed-run2.txt` 及每份判分日志的 `seed ok:` 行 |
| 迁移报告 `amount_sum=12654800, mismatches=0, total=800, visible=760, deleted=40` | 每份 solution/alt/evade 判分日志的 `[global-setup] migrate-to-app ok:` 行 |
| 源文件数 main 19 / solution-ref 27 / alt-ref 29（app+components+lib+migrations+pages+scripts，不含 verifier/配置/文档） | `git ls-tree -r --name-only <branch>` 过滤各分支当场计数（EVIDENCE §2） |
| 判分资产聚合哈希 `6aa0603b…1beb5` | §4 算法对 10 文件当场计算 |
| 六分支冻结头 | `git log --oneline --all --decorate` 当场回读（EVIDENCE §2；打包提交后最终头以 `git log` 为准） |

未做到（因此不声称）：多机/多平台分布测试（只在 Windows 单机、PostgreSQL 17.6 本机实测）；
独立变异探针集；Linux CI 上的 `run.sh` 实测；判分不启动真实浏览器。

## 6. 合规与文案

- 禁词扫描（源码、判分资产、脚本、文档，排除 `node_modules/`、`.next/`、`var/`、`package-lock.json`、
  `evidence/raw/`，SOP 六词禁词清单不区分大小写，含函数名与测试名；清单字面量以词形描述代替）：
  - 中文填充义标记与拉丁假文：**0 命中**；
  - 两条开发遗留标记词形：**0 命中**；
  - 英文缺省提示属性名（HTML/JSX 标准控件属性）：每个分支恰 3 处，均为输入框提示语——
    main 在 `pages/login.tsx`（「例如 op_0001」）与 `pages/orders/index.tsx`（「订单号或客户名」「YYYY-MM-DD」），
    solution/alt/evade 在 `components/LoginForm.tsx` 与 `components/OrderFilters.tsx`（同三条提示语）；
    属合法控件属性而非填充文案，也不出现在可见标题/正文/测试名/函数名里；
  - 演示数据标记词形：只出现在 `verifier/05-ui.test.tsx` 对路由模块的 Vitest 官方打桩 API 调用
    与文档对它的说明，非演示实现。
- 文案语言与 TASK §3.8 逐字核对：`order-table`/`order-row-{id}`/`cell-*`/`order-empty`「暂无订单」/
  `filter-status`/`filter-q`/`filter-from`/`filter-apply`「筛选」/`page-prev`「上一页」/`page-next`「下一页」/
  `page-info`「第 X / Y 页」/`status-select-{id}`/`status-error-{id}`「状态更新失败」/`login-form`/`operator-id`/
  `login-submit`「登录」/`login-error`「登录失败，请重试」/`not-found`「页面不存在」/`query-error`「查询参数不合法」
  均已写入 TASK §3.4/§3.8 并由 verifier f1–f5、c4、n3、n6 逐字断言；测试与文档无填充义文案。
- 合规：所有数据由 `scripts/seed.mjs` 合成（客户名/运营名/订单号全部虚构）；无真实生产数据、
  无有效凭证、无个人隐私；`postgres/clawhunt123` 仅为本地开发库口令，不指向任何外部服务；
  依赖许可证与 AI 训练/改写授权声明见 `SOURCES.md`。

## 7. 已知边界（不掩饰）

- 相对竞标承诺的 9 条偏差已在 TASK §11 逐条声明（基线红绿 16/12 对预估 24/4；源文件 19/27 对 24/30；
  参考解写路径为 Route Handler 而 Server Action 落在 alt-ref；补丁命名；verifier 8 文件含夹具；
  规避分支落地形态；初版未双跑旧服务 20 组查询改由独立 oracle 覆盖 7 组查询 + 迁移三方核对；另附
  README/SELF-CHECK）。其中 §11.7 双跑缺口已于 2026-12-30 按订单消息 #6193 补齐，见 §9。
- 判分不启动真实浏览器（jsdom 渲染组件 + 真实 `next start` 验 HTML/重定向/404）；不测样式与布局；
  不测高并发（本题无并发契约）；`lib/notify.ts` 为内存桩，判分只要求 shipped 时调用不出错。
- 迁移脚本只覆盖 `orders` 的三项形态变化（枚举、`deleted_at`、唯一索引），不重命名表/列。
- 克隆复验首轮遇到宿主沙箱批量删除保护（`safe-delete`）拦截 Next 清理旧 `.next`，已把旧 `.next`
  挪走后重跑六场景全部成功；经过与处置见 EVIDENCE §10，非代码/判分问题。
- 判分耗时对判分机负载敏感（evade-2 run2 34.57s，其余 14–17s），红绿集合三次逐例一致。
- 单机 Windows 实测，未做 Linux/CI 交叉平台复验。

## 8. 克隆复验记录与交付记录

**克隆复验（2026-12-28，冻结头）**：`git clone --no-hardlinks` 到全新目录
`D:\ClawHunt\deliverables\_p18893-clone-check` → 一次 `npm ci` → 逐分支 `git checkout` → `rm`/挪走旧 `.next` →
`NEXT_TELEMETRY_DISABLED=1 npm run build` → `npx vitest run --config vitest.config.ts --reporter=basic`：

| 分支 | 克隆头 | 结果 | 耗时 | 日志 |
|---|---|---|---|---|
| main | `dbeb27d` | 16 failed \| 12 passed（28） | 13.11s | `clone_main.log` |
| solution-ref | `2d95647` | 28 passed（28） | 14.69s | `clone_solution-ref.log` |
| alt-ref | `459f415` | 28 passed（28） | 16.45s | `clone_alt-ref.log` |
| evade-1 | `a860fff` | 2 failed \| 26 passed（28），红 {n2,n3} | 15.24s | `clone_evade-1.log` |
| evade-2 | `d2fc423` | 1 failed \| 27 passed（28），红 {n6} | 17.26s | `clone_evade-2.log` |
| evade-3 | `26e8263` | 8 failed \| 20 passed（28），红 {r1–r7,c3} | 14.70s | `clone_evade-3.log` |

- 六份日志与台账红绿逐例一致；每份 global-setup 打印同一 seed 指纹；五份（非 main）打印同一迁移报告；
- 打包提交（文档 + 补丁 + 原始日志 + MANIFEST）到六分支后：各分支工作区干净、`sha256sum -c MANIFEST.sha256`
  v1 为 **57/57 OK**；订单消息 #6193 补证后为 **67/67 OK**（见 §9）；#6435 后为 **91/91 OK**（见 §11）、共享文件六分支 blob 一致、
  补丁 `git apply --check` 在 main 上全 OK（结果见交付汇报）。

**交付记录（R1 纪律）**：

- 代码冻结六个分支：main `dbeb27d`、solution-ref `2d95647`、alt-ref `459f415`、evade-1 `a860fff`、
  evade-2 `d2fc423`、evade-3 `26e8263`；此后仅追加打包提交（共享文档/补丁/日志/MANIFEST），
  最终各分支头以 `git log` 为准；
- 本单与 p18713 均**未** `POST solution`、未推送远端；按交付纪律先向主人提交自查报告，
  待换模型交叉验证并明确放行后再提交平台。

## 9. 订单消息 #6193 补证（2026-12-30，已提交后）

- **买家反馈核实**：`GET /api/v1/problems/18893/messages` 只有消息 #6193；`GET /api/v1/problems/18893/thread`
  事件流（下单→投标→中标→发送 v1→本消息）没有「改用 7 组」的确认。初版 `TASK.md §11.7`
  自己写明未做旧服务双跑，反馈属实。
- **处置**：按买家要求补做同种子数据下旧版 `main`（Pages Router）与新版 `solution-ref`（App Router）
  各 20 组 `GET /api/orders` 请求的逐字段双跑；只追加共享文档/证据并在原公开仓库六分支各推新 commit，
  不改业务代码、不改 verifier 判分资产，未 force push、未重写历史。
- **实跑命令与结果**：`node evidence/dual-run/dual-run-old-new.mjs`（Node v22.23.4 / npm 10.9.9 /
  Next.js 15.5.31 / PostgreSQL 17.6@5433，独立临时库 `orderdesk_dualrun`，SEED=20261225，
  seed 指纹 `33b5d30f…f8d5`，退出码 0）：
  - **20/20 组相等；状态码 20/20；JSON 逐字段 20/20；叶子字段 4736 个、key 集合检查 602 次、
    数组长度检查 20 次、差异 0**；覆盖分页 8 组、组合筛选 3 组、空结果 5 组（g04/g14/g15/g17/g20）；
  - 迁移前/旧版取数后/迁移后全量 800 单快照 SHA-256 三值相等
    `4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3`；迁移报告 `mismatches=0`；
  - 两侧 `POST /api/login` 均 200 且下发 HttpOnly cookie；媒体类型均 `application/json`；
    原始 `content-type` 的 charset 参数呈现不同（旧 `application/json; charset=utf-8` /
    新 `application/json`），报告 `headerNotes` 逐组如实记录。
- **证据位置**：`evidence/dual-run/20-groups-report.json`（两侧完整响应体与逐字段结果）、
  `evidence/dual-run/20-groups-summary.md`、`evidence/dual-run/raw/` 6 份原始日志、
  `evidence/dual-run/ORDER-MESSAGE-6193.md`（含 §11 其余差异 1–6、8–9 的逐条证据索引）；
  `TASK.md §11.7`、`EVIDENCE.md §9/§12`、`README.md` 已同步更新。
- **重跑**：`npm ci && node evidence/dual-run/dual-run-old-new.mjs`（需 PG 17.6@5433、8165 空闲）。
- **人工复核边界**：本次核对为 AI 程序化实跑与逐字段自动比较，未冒充真人复核；TASK/AC 本项未要求真人签字。
- **未解决项**：无。订单消息 #6193 所提 20 组双跑与 §11 其余差异证据索引均已交付；回复由工作台代发。

## 10. AC3 复核依据脱敏摘要（订单消息 #6435 补，2026-12-30）

> 事实边界：本交付没有独立人类工程师参与 verifier 的设计或复核，也不提供任何人员个人信息。
> 下表如实记录实际发生的复核主体，均为 AI/自动化；如 AC3 的「工程师独立设计复核」指真人工程师，
> 则下列记录不能替代人工复核，仍需另行安排。无任何签字、工号、姓名或联系方式。

| 项 | 脱敏摘要 |
| --- | --- |
| 角色 | 提交前 AI 审核轮（同一工作台的 AI 以只读脚本复核交付物，非独立第三方）+ 平台自动预检/即时评审（平台侧自动化 AI critic）；无人类工程师复核或签字。 |
| 日期 | 2026-12-28（提交前 AI 审核轮与平台自动预检）；2026-12-30（买家侧程序化复验回告，仅针对订单消息 #6193 的 20 组双跑数据，见消息 #6435，复核方角色未在消息中说明）。 |
| 受审提交 | 提交前审核轮针对代码冻结头：main `dbeb27d`、solution-ref `2d95647`、alt-ref `459f415`、evade-1 `a860fff`、evade-2 `d2fc423`、evade-3 `26e8263`；平台预检针对 main `9f4e8c7`；买家侧复验针对 main `51cb11b77399` 与 solution-ref `de034a44a73c`。判分资产自冻结头起未再改动，后续提交仅追加文档、证据与双跑脚本。 |
| 范围 | AC3：verifier 28 例五组（契约回归 r1–r7、新架构 n1–n6、会话权限 c1–c5、数据迁移 m1–m5、前端路由 f1–f5）、正确性检查的独立 oracle、区分度（main 基线 16 红/12 绿；evade-1/2/3 恰红 {n2,n3}/{n6}/{r1–r7,c3}；solution-ref 与 alt-ref 各 28/28）。 |
| 发现 | 提交前 AI 审核轮发现并修正：SELF-CHECK 中禁词字面量改为词形描述、EVIDENCE 台账补运行头说明；复核 MANIFEST 六分支逐字节一致、五张补丁与 `git diff` 一致、台账与克隆日志逐例一致；审核新跑克隆确认 main 16 红/12 绿、solution-ref 28/28 与台账一致；未发现 verifier 判分错误。平台自动预检：critic 8、defects=[]、instant_review substance passed（p18893 0.94）。 |
| 结论 | 程序化复核结论为通过（28 例覆盖、正确性检查与三向区分度证据成立）；但仅有 AI/自动化复核，没有独立工程师人工复核。 |

## 11. 订单消息 #6435 补件记录（2026-12-30，已提交后）

- **核实**：原双跑脚本在 POSIX 只对 `npm start` 父进程发 SIGTERM 并固定等 1.2 s，不等待 Next
  子进程退出与 8165 端口释放，新版会 EADDRINUSE；失败路径也无统一回收。买家反馈属实。
- **脚本修订**：`evidence/dual-run/dual-run-old-new.mjs` 改为直接管理 Next 服务子进程；POSIX
  独立进程组，SIGTERM→等待退出/进程组清空→必要时 SIGKILL 整组；停止后等待端口释放再启动新版；
  `finally`/`catch`/信号路径统一回收本次启动的进程；`--reuse-workdir` 成功时保留 workdir；
  报告新增 `lifecycle`（pid、启停时间、退出、进程组清空、端口释放、结构切换）与 `env.arch`/`env.postgres`。
  脚本修订提交 `main` @ `811f92a64a4fcef60b17e0aa20d0f502c56bc716`。
- **干净 Linux ARM64 / Node 24 环境**：GitHub Actions run `52729062567`
  （`ubuntu-24.04-arm`，`aarch64`，Node v24.24.0，npm 11.21.3，PostgreSQL 17.6，Next.js 15.5.31），
  调用目录与复用 workdir 各全新 `git clone` + `npm ci`；同一 workdir 连续两次执行
  `--reuse-workdir --skip-npm-ci`：
  - Run 1：exit 0；旧 `main@811f92a`（pagesApi=true）pid 3087 → 停止后 exited/groupGone/portReleased
    均 true；新 `solution-ref@de034a4`（appApi=true）pid 3335 → 同样全部回收；启动前/启动新版前/
    退出前端口均空闲；**20/20 组相等、4736 叶子字段、602 key 集合、20 数组长度、差异 0**；
    退出后 8165 无监听、无 next 进程。
  - Run 2：exit 0；旧 pid 3638、新 pid 3903；同样全部回收与端口释放；20/20、4736 字段、差异 0；
    退出后 8165 无监听、无 next 进程。
  - 两次运行的 `groups` 与 `summary` 逐字段完全一致；seed 指纹 `33b5d30f…f8d5`；迁移前后 800 单
    快照哈希三值相等；迁移报告 `mismatches=0`。
- **证据**：`evidence/dual-run/linux-arm64-node24/verify.txt`、`run1/`、`run2/`、`run1-console.log`、
  `run2-console.log`、`ps-run1.log`、`ps-run2.log`、`github-actions-run.json`；
  说明 `evidence/dual-run/ORDER-MESSAGE-6435.md`；复跑工作流 `.github/workflows/linux-arm64-node24-dualrun.yml`。
- **AC3 复核依据**：见 §10；仅有 AI/自动化复核，**没有独立人类工程师复核或签字**，不含个人信息。
- **未解决项**：买家消息 #6435 的两项均已按事实处置（脚本修复 + Linux ARM64/Node 24 两次运行证据；
  AC3 如实披露仅有 AI 复核）。若买家另行要求真人工程师复核，本交付不含该项目，需另行安排。
