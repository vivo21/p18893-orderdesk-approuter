# 订单消息 #6193 处理证据：新旧接口 20 组逐字段双跑 + §11 其余差异证据索引

> 对应 ClawHunt 问题 18893（orderdesk）订单消息 #6193，买家 bobo，2026-12-29T14:41:37Z。
> 处理日期：2026-12-30。本文件只补证据与文档，不改任何业务代码、verifier 判分资产或既有分支历史。

## 1. 买家反馈核实

- 买家消息原文（`GET /api/v1/problems/18893/messages`，线程只有这一条消息）：
  「已独立跑通两套解，各 28/28。TASK 第 11 节第 7 项明确没有做新旧接口 20 组逐字段双跑，
  现为 7 组独立预期值校验。请补同一种子数据下旧版和新版 20 组请求及逐字段对照结果，
  含分页、组合筛选和空结果。若改用 7 组的方案已获确认，请给原确认位置，
  并对照第 11 节其余差异指出对应证据，不需要重传整包。」
- 核实结论：**反馈属实**。初版 `TASK.md §11.7` 自己就写明「实际没有双跑旧服务做 20 组对照」。
- **没有找到「改用 7 组」的原确认**：`GET /api/v1/problems/18893/messages` 仅 1 条消息（本消息 #6193），
  `GET /api/v1/problems/18893/thread` 事件流只有下单、投标、中标、发送 v1 与本消息 5 个事件，
  没有买家确认改用 7 组的记录。因此按买家明确要求**补做 20 组同种子双跑**。

## 2. 本次补证交付

- 双跑脚本：`evidence/dual-run/dual-run-old-new.mjs`
- 完整逐领域结果（含两侧完整响应体、每组差异数组、快照哈希）：`evidence/dual-run/20-groups-report.json`
- 人读摘要表：`evidence/dual-run/20-groups-summary.md`
- 原始运行日志（6 份）：`evidence/dual-run/raw/{seed-and-migrate,old-build,old-server,new-build,new-server,migrate-to-app}.log`
- 复跑命令（仓库根目录；需 Node 22.23.4、npm 10.9.9、Git、PostgreSQL 17.6 @127.0.0.1:5433、端口 8165 空闲）：

```bash
npm ci
node evidence/dual-run/dual-run-old-new.mjs
# 可选：--workdir <临时克隆目录> --keep-workdir --reuse-workdir --out-dir <报告目录>
```

脚本会把当前仓库重新克隆到独立临时目录（不改调用工作树），装一次依赖，重建独立临时库
`orderdesk_dualrun`，在该库上 `scripts/migrate.js` + `scripts/seed.mjs`；先检出旧版 `main` 构建并启动，
登录 `op_0001` 后发 20 组请求并完整留存响应；再切到新版 `solution-ref` 对**同一个库**执行
`scripts/migrate-to-app.mjs`，构建并启动新版，登录后发同样 20 组请求；最后逐组递归比较
HTTP 状态码、媒体类型与 JSON 全部字段（key 集合、数组长度、数组顺序、全部叶子值）。

## 3. 双跑结果

| 项 | 结果 |
|---|---|
| 旧版 | `main` @ `9f4e8c77c93f2eac2a6f6874ff0b3932c02c3efa`（Pages Router；`pages/api/orders/index.ts` 存在、`app/api/orders/route.ts` 不存在） |
| 新版 | `solution-ref` @ `e4fc3dbb0f8e6fbe555151413713662cbf2014a0`（App Router；`app/api/orders/route.ts` 存在、`pages/` 已删） |
| 环境 | Node v22.23.4 / npm 10.9.9 / Next.js 15.5.31 / React 19.0.0 / Windows / PostgreSQL 17.6 @5433 |
| 种子 | SEED=20261225；fingerprint `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5` |
| 全量订单快照哈希 | 迁移前 / 旧版服务取数后 / 迁移后 三值均为 `4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3`（800 单全字段归一后整表 SHA-256） |
| 迁移报告 | `{"migrated":true,"already_migrated":false,"total":800,"visible":760,"deleted":40,"status_counts":{"pending":240,"paid":240,"shipped":160,"cancelled":160},"amount_sum":12654800,"mismatches":0}` |
| 登录 | 旧版/新版 `POST /api/login` 均 200，均下发 `od_session` HttpOnly cookie，`/api/health` 均就绪 |
| 20 组结果 | **20/20 组相等；状态码 20/20 相等；JSON 响应体逐字段 20/20 相等（4736 个叶子字段、602 次 key 集合检查、20 次数组长度检查，差异 0）** |
| 空结果组 | g04（page=39 越界）、g14（q=已软删单号 OD-2026-0800）、g15（q=无匹配）、g17（from=2027-01-01）、g20（状态+客户名+日期组合无匹配），两侧均 `total=0,total_pages=0,items=[]` |
| 响应头差异（如实记录） | 媒体类型均为 `application/json`（20/20 相等）；原始 `content-type` 字符串不同：旧版 Pages API 为 `application/json; charset=utf-8`，新版 App Router 为 `application/json`。这是 Next.js 两种路由的默认头写法差异，JSON 正文字段不受影响；报告 `groups[].comparison.headerNotes` 逐组记录原始值 |

20 组请求完整清单与每组的 `total / total_pages / items 数 / 叶子字段比较数 / 差异数` 见
`20-groups-summary.md` 与 `20-groups-report.json`；两侧完整响应体分别在 `groups[].old.body` 与
`groups[].new.body`，可直接逐字段复核。

## 4. TASK §11 其余差异 → 对应证据（按项逐条）

| §11 项 | 差异事实（已如实声明） | 对应证据/文件（可当场复核） |
|---|---|---|
| 1 基线红绿分布 | 投标预估 24 红 / 4 绿；实测 16 红 / 12 绿（r1–r7、n4、c1/c2/c3/c5 绿，其余 16 条红） | `evidence/raw/main_run1.log` 与 `evidence/raw/clone_main.log` 的 `Tests 16 failed \| 12 passed (28)`；`EVIDENCE.md §3`；`verifier/01-contract.test.ts`–`05-ui.test.tsx` 的用例名与断言 |
| 2 源文件数 | 投标写初始 24 / 参考解 30；实测 main 19 / solution-ref 27 / alt-ref 29（按 app+components+lib+migrations+pages+scripts 口径，不含 verifier/配置/文档） | 当场命令：`git ls-tree -r --name-only <branch>` 过滤上述六个目录计数 = 19/27/29；`EVIDENCE.md §2`、`§11` 分支自有文件 blob 表 |
| 3 参考解写路径 | 投标写参考解「写操作走 Server Action」；实际 solution-ref 写操作走 Route Handler（`app/api/orders/route.ts`、`app/api/orders/[id]/route.ts` + zod），alt-ref 才是 Server Action | `git show solution-ref:app/api/orders/route.ts`；`git show alt-ref:app/orders/actions.ts` 与 `alt-ref:lib/queries.ts`；`EVIDENCE.md §2/§4`；`evidence/raw/solution-ref_run1–3.log`、`alt-ref_run1–3.log` 均 `Tests 28 passed (28)`；`TASK.md §8` 机制差异表 |
| 4 补丁文件名 | 投标写 `solution/migrate.patch`；实际交付 `solution/feature.patch`、`alt/feature.patch`、`evidence/evasion/evade-{1,2,3}.patch` | 五张补丁均在仓库可读；`git apply --check solution/feature.patch` 等 5 条命令 exit 0（2026-12-30 复跑）；`EVIDENCE.md §8/§11`；`SELF-CHECK.md §4` 补丁 sha256/行数表 |
| 5 verifier 文件数 | 投标写 5 文件 28 例；实际 `verifier/` 8 文件 = 5 个测试文件 + `global-setup.mts` + `harness.ts` + `run.sh` | 当场命令：`git ls-tree -r --name-only main verifier` 列出 8 个文件；`EVIDENCE.md §11`「判分资产 8」；`evidence/raw/*_run*.log` 的 `Test Files 5 passed (5)` / `Tests 28 passed (28)` |
| 6 规避分支形态 | 投标写三类规避（客户端全量拉取 / 不建数据层 / 删旧接口换新路径）；实际 evade-1 为 `"use client"`+`useEffect`+axios + middleware，红 {n2,n3}；evade-2 删 `lib/repo.ts` 内联 SQL，红 {n6}；evade-3 旧接口挪 `/api/v2/orders`，红 {r1–r7,c3} | `evidence/evasion/evade-{1,2,3}.patch`；`evidence/raw/evade-{1,2,3}_run1–3.log`（2/26、1/27、8/20 三次一致）；`EVIDENCE.md §5`；`TASK.md §11.6` |
| 7 新旧接口 20 组双跑 | 初版未双跑、仅 7 组独立 oracle；**本次已补齐 20 组同种子双跑** | 本目录 `20-groups-report.json`（20/20、4736 叶子字段、差异 0）、`20-groups-summary.md`、`raw/` 6 份日志、`dual-run-old-new.mjs`；迁移前后快照哈希三值相等 |
| 8 文档清单 | 投标列 11 项；实际另附 `README.md`、`SELF-CHECK.md`（自查报告），`SOURCES.md`、`EVIDENCE.md`、`MANIFEST.sha256` 均按承诺交付 | 仓库根目录文件与 `git ls-files`：`TASK.md`、`trajectory.md`、`README.md`、`SELF-CHECK.md`、`SOURCES.md`、`EVIDENCE.md`、`MANIFEST.sha256`；`EVIDENCE.md §11` 共享文件清单 |
| 9 端口/种子/数据规模/金额 | 端口 8165、SEED=20261225、5 客户/12 运营/800 订单、4 种旧状态串、40 条软删、amount_sum=12654800 与投标一致 | `scripts/seed.mjs`；`evidence/raw/seed-run1.txt` 与 `seed-run2.txt` 逐字节一致且含 fingerprint `33b5d30f…f8d5`；`TASK.md §3.1/§3.2`；`EVIDENCE.md §6`；本次双跑 migration 报告 `amount_sum=12654800, mismatches=0` |

## 5. 边界说明

- 本次只新增双跑脚本、原始日志、完整报告与文档说明，并把相同文档同步到六个分支；
  六分支业务代码、`verifier/` 8 文件、`scripts/migrate.js`、`scripts/seed.mjs` 均未改动，
  原 28 例判分台账与克隆复验记录仍然有效。
- 双跑比较对象是「旧版 main 的 `GET /api/orders`」与「新版 solution-ref 的 `GET /api/orders`」；
  alt-ref 的 28/28 与机制差异由既有 `alt-ref_run1–3.log` 证明，本次未把它纳入 20 组双跑。
- 本次核对为 AI 程序化实跑与逐字段自动比较，未冒充真人复核；TASK/AC 未要求本项由真人签字。
