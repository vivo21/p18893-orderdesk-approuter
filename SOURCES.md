# SOURCES —— 来源与授权（p18893 orderdesk）

## 1. 代码来源

- 工程骨架、业务代码（`lib/`、`pages/`、`app/`、`components/`、`scripts/`）、判分资产（`verifier/`）、
  seed 与文档均为本次交付自写，无第三方代码复制；`lib/notify.ts` 为内存桩，`lib/db.ts` 为 `pg.Pool` 薄封装。
- 领域惯例参考公开的订单后台 CRUD 与 Next.js Pages→App Router 迁移模式（RSC 服务端取数、Route Handler、
  集中数据访问层），具体代码、契约与判分逻辑逐行自写。
- 提交历史可追溯：`main`（基线）→ 判分夹具修正（r4 对象化、n6 SQL 正则收紧、c4 只断言 `data-next` 属性、
  n5 改 import 闭包）→ `solution-ref` → `alt-ref` / `evade-1/2/3`，冻结头见 EVIDENCE.md。

## 2. 第三方依赖与许可证

运行时依赖（`package.json`，版本锁定于 `package-lock.json`）：

| 依赖 | 版本 | 许可证 |
|---|---|---|
| next | 15.5.31 | MIT |
| react | 19.0.0 | MIT |
| react-dom | 19.0.0 | MIT |
| pg | 8.13.1 | MIT |
| zod | 3.24.1 | MIT |
| axios | 1.7.9 | MIT |

`axios` 仅基线旧 `pages/` 的 `getServerSideProps` 使用；参考解与 alt-ref 已不再依赖它。

开发/判分依赖：

| 依赖 | 版本 | 许可证 |
|---|---|---|
| typescript | 5.7.2 | Apache-2.0 |
| vitest | 2.1.8 | MIT |
| jsdom | 25.0.1 | MIT |
| @testing-library/react | 16.1.0 | MIT |
| @testing-library/dom | 10.4.0 | MIT |
| @vitejs/plugin-react | 4.3.4 | MIT |
| @types/node | 22.10.2 | MIT |
| @types/pg | 8.11.10 | MIT |
| @types/react | 19.0.2 | MIT |
| @types/react-dom | 19.0.2 | MIT |

- 数据库：PostgreSQL 17.6（PostgreSQL License，宽松开源许可），本机 127.0.0.1:5433；
- 传递依赖全部锁在 `package-lock.json`，`npm ci` 可逐字节复现安装树（`node_modules` 不入库）。

## 3. 授权与用途声明

- 上述许可证均允许复制、修改、合并、发布、再授权与分发（MIT / Apache-2.0 的全部自由使用条款）；
  Apache-2.0 依赖附带专利授权，其许可证文本由上游包自携带（随 lock 文件可溯）。
- 本交付物（代码、文档、数据）授权覆盖 **AI 模型训练与评测**，并允许改写加工（工单「权利与合规」条款）。
- 不含真实生产数据、有效凭证、个人隐私或无权对外交付的第三方内容；文档与代码中出现的
  `postgres/clawhunt123` 仅为本地开发数据库口令，客户名/运营名/订单号全部合成，不指向任何真实主体。

## 4. 可追溯性

- **数据**：5 个客户、12 名运营、800 条订单（4 种旧状态串、40 条软删）全部由 `scripts/seed.mjs`
  以 SEED=20261225 合成；seed 指纹
  `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5` 两次装载逐字节一致（EVIDENCE §6）。
- **依赖**：`npm ci` + `package-lock.json` 锁定全部直接与传递依赖版本。
- **判分**：`verifier/` 8 文件六分支逐字节一致；期望值由 TASK §3 契约与独立 oracle 推出，不由实现反推。
