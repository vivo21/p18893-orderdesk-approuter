# orderdesk —— 订单管理后台 Pages Router → App Router 迁移题包（p18893）

工单 B5「重构迁移·Next.js 全栈·中等」的交付题包：初始工程（Pages Router 旧版后台）+ 参考解
+ 第二正确实现 + 三个规避分支 + 28 例 verifier + 原始判分台账。初始状态：旧 `pages/` 目录、
旧 `/api/orders` 对外契约、文本状态 `NEW/PAID/SHIPPED/CANCELED` 与 `is_deleted` 软删；
目标：迁到 App Router + RSC 服务端取数 + Route Handlers + zod + `lib/repo.ts` 数据层 +
幂等迁移脚本 + 契约 testid 前端组件，**旧接口对外契约逐字段不变**。

## 分支

| 分支 | 角色 | 台账结果 |
|---|---|---|
| `main` | 基线（初始 workspace，HEAD） | 16 红 / 12 绿；红 {n1,n2,n3,n5,n6,m1–m5,c4,f1–f5}，绿 {r1–r7,n4,c1,c2,c3,c5} |
| `solution-ref` | 参考解（删 `pages/`，`app/` 路由 + RSC 直查 + Route Handler 直写 + zod + `lib/repo.ts` + `migrate-to-app.mjs`） | 28/28（三次） |
| `alt-ref` | 第二正确实现（写操作走 Server Action；取数 `unstable_cache` + tag 失效；总数 `COUNT(*) OVER()` 窗口函数） | 28/28（三次） |
| `evade-1` | 规避：App Router 里继续客户端 axios 全量拉取（`"use client"` + `useEffect` + `middleware.ts`） | 恰红 {n2, n3} |
| `evade-2` | 规避：删 `lib/repo.ts`，SQL 内联在页面与 Route Handler | 恰红 {n6} |
| `evade-3` | 规避：删旧接口路径，订单接口挪到 `/api/v2/orders` | 恰红 {r1–r7, c3} |

判分资产（`verifier/` 8 文件 + `scripts/migrate.js`、`scripts/seed.mjs`）六分支逐字节一致。
补丁：`solution/feature.patch`（main→solution-ref）、`alt/feature.patch`（main→alt-ref）、
`evidence/evasion/evade-{1,2,3}.patch`（main→各规避分支），均可在 main 上 `git apply --check`。

## 快速开始

```bash
# 前置：PostgreSQL 17.6 在 127.0.0.1:5433（postgres/clawhunt123）；判分端口 8165 空闲
bash verifier/run.sh
# 或分步：node scripts/migrate.js && node scripts/seed.mjs
#         NEXT_TELEMETRY_DISABLED=1 npm run build
#         ORDERDESK_DB_URL=postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk npm start -- -p 8165
#         （另一终端）npx vitest run --config vitest.config.ts
```

在基线上验证参考解：`git apply solution/feature.patch && bash verifier/run.sh`。
改码后必须手动 `npm run build`：global-setup 只检查 `.next/BUILD_ID`，不重建。

## 订单消息 #6193 补证（2026-12-30）

买家指出 TASK §11.7 没有做新旧接口 20 组逐字段双跑。已按买家要求在同一份 SEED=20261225 数据上
实跑旧版 `main`（Pages Router）与新版 `solution-ref`（App Router）：各发 20 组 `GET /api/orders`
请求（分页、状态/关键词/日期筛选、组合筛选、空结果），**20/20 组相等，4736 个叶子字段，差异 0**；
迁移前后 800 单全量快照哈希一致。详见 `evidence/dual-run/ORDER-MESSAGE-6193.md`。

- 复跑：`npm ci && node evidence/dual-run/dual-run-old-new.mjs`
  （需 PostgreSQL 17.6 @127.0.0.1:5433、端口 8165 空闲；自动重建独立临时库 `orderdesk_dualrun`）。
- 完整两侧响应体与逐字段结果：`evidence/dual-run/20-groups-report.json`；
  摘要：`evidence/dual-run/20-groups-summary.md`；原始日志：`evidence/dual-run/raw/`。
- `TASK.md §11` 其余差异（1–6、8–9）的逐条证据索引同见 `evidence/dual-run/ORDER-MESSAGE-6193.md` §4。

## 订单消息 #6435 补件（2026-12-30）

- 双跑脚本改为直接管理 Next 服务子进程并整组回收，停止后等待 8165 释放再启动新版；失败/信号路径
  同样清理，`--reuse-workdir` 成功时保留 workdir。脚本修订提交 `811f92a`。
- 干净 Linux ARM64 / Node 24 环境（GitHub Actions `ubuntu-24.04-arm`，Node v24.24.0，
  PostgreSQL 17.6）连续两次 `--reuse-workdir --skip-npm-ci`：每次旧/新服务实际切换
  （pid 不同、pagesApi→appApi），20/20 组相等、4736 叶子字段、0 差异，退出后 8165 与 next
  进程均无残留。运行 `52729062567`；证据 `evidence/dual-run/linux-arm64-node24/`、
  `evidence/dual-run/ORDER-MESSAGE-6435.md`。
- AC3 复核依据脱敏摘要见 `SELF-CHECK.md §10`：仅有 AI/自动化复核，无独立人类工程师复核或签字。
- 复跑：`gh workflow run linux-arm64-node24-dualrun.yml --ref main`，或本地按
  `evidence/dual-run/ORDER-MESSAGE-6435.md §3` 的命令连续运行两次。

## 文档地图

- `TASK.md` —— 题面、HTTP/数据/迁移/前端/架构契约、28 例清单、验收映射、偏差声明（权威来源）
- `EVIDENCE.md` —— 六分支台账、逐例判分依据、规避红集、seed 确定性、独立 oracle、复现命令、克隆复验
- `SELF-CHECK.md` —— 交付前自查（工单五条 AC 映射、测试拦截力、自述数字核对、全新克隆复验）
- `SOURCES.md` —— 来源、依赖许可证、授权声明
- `trajectory.md` —— 构建轨迹与踩坑实录
- `evidence/raw/` —— 原始判分日志（18 份 + 克隆复验 6 份，tracked）
- `evidence/evasion/` —— 三个规避分支补丁（tracked）
- `evidence/dual-run/` —— 订单消息 #6193 新旧接口 20 组双跑脚本、完整报告、摘要、原始日志与 §11 证据索引（tracked）

## 合规

- 六分支 Git 仓库；数据全合成（SEED=20261225，5 客户/12 运营/800 订单），无真实交易信息、
  无有效凭证、无个人隐私；依赖许可证见 SOURCES.md；授权覆盖 AI 模型训练与评测并允许改写加工。
