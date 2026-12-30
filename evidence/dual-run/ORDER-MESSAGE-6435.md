# 订单消息 #6435 处理证据：Linux ARM64 / Node 24 进程管理修订与连续两次双跑

> 对应 ClawHunt 问题 18893（orderdesk）订单消息 #6435，2026-12-30T06:10:26Z。
> 处理日期：2026-12-30。仅作补件留言，保留原交付与历史记录；不改业务代码、verifier 判分资产与既有分支历史。

## 1. 买家反馈核实

买家指出：在 Linux ARM64、Node 24 下，原版 `evidence/dual-run/dual-run-old-new.mjs` 用
`--reuse-workdir --skip-npm-ci` 复用干净克隆和按锁安装的依赖，首次端口空闲；旧服务结束时
`stopServer` 只向 npm 父进程发 SIGTERM，Next 子进程继续占用 8165；迁移后新版启动报
EADDRINUSE，脚本无法正常结束。

核实结论：**属实**。修订前 `stopServer` 在 POSIX 分支只执行 `child.kill("SIGTERM")`
（子进程是 `npm start`，不是 Next 服务本体），随后固定等待 1200 ms，既不等待子进程退出，
也不等待 8165 端口释放；`startServer` 失败或主流程异常时也没有统一回收本次启动的进程。

## 2. 本次修订

文件：`evidence/dual-run/dual-run-old-new.mjs`（修订提交 `811f92a64a4fcef60b17e0aa20d0f502c56bc716`）

1. **直接管理服务子进程**：`startServer` 改为
   `spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", PORT])`，
   由脚本直接管理 Next 服务本体，不再经过 npm 父进程。
2. **完整回收进程树**：POSIX 下 `detached: true` 让服务进入独立进程组；`stopServer` 先向整个
   进程组发 SIGTERM 并直接向服务子进程补一次 SIGTERM，等待子进程退出与进程组清空（各 8 s），
   超时则 SIGKILL 整组后再次等待；Windows 保留 `taskkill /PID <pid> /T /F`。
3. **等待端口释放再启动新版**：新增端口探测（127.0.0.1 与 ::1）与 `waitForPortFree`（最多 30 s）；
   启动旧版前、启动新版前均用 `assertPortFree` 检查，旧版停止后必须确认端口已释放才继续；
   端口被非本次启动的进程占用时快速报错，不误杀外部进程。
4. **失败路径清理**：服务登记在 `ACTIVE_SERVERS`；`main` 的 `try/finally`、失败 `catch` 与
   SIGINT/SIGTERM 信号处理都会回收本次启动的服务；退出前再确认端口为空闲。
5. **生命周期证据**：报告新增 `lifecycle`（旧/新服务 pid、命令、启动/停止时间、是否退出、
   进程组是否清空、是否强杀、停止后端口是否释放、启动前后端口状态、分支实现是否切换），
   `env` 新增 `arch` / `osRelease` / `postgres`；摘要 Markdown 同步输出这些字段。
6. **连续复用**：传入 `--reuse-workdir` 时成功后保留 workdir（与 `--keep-workdir` 同），
   便于在同一干净克隆与已按锁安装的依赖上连续运行。

## 3. 干净 Linux ARM64 / Node 24 环境与连续两次运行

- 工作流：`.github/workflows/linux-arm64-node24-dualrun.yml`（`workflow_dispatch`）
- 运行：GitHub Actions run **52729062567**（headSha `811f92a64a4fcef60b17e0aa20d0f502c56bc716`，结论 success）
  https://github.com/vivo21/p18893-orderdesk-approuter/actions/runs/52729062567
- Runner：`ubuntu-24.04-arm`（Linux ARM64，`uname -m = aarch64`）
- Node：`v24.24.0`；npm：`11.21.3`；Next.js：15.5.31；React：19.0.0
- PostgreSQL：`17.6 (Debian 17.6-2.pgdg13+1)`（`postgres:17.6` 服务容器，映射 127.0.0.1:5433，独立临时库 `orderdesk_dualrun`）
- 依赖：调用目录 `npm ci`，复用 workdir 另做一次全新 `git clone` + `npm ci`（按 `package-lock.json`）
- 连续两次运行使用同一条命令、同一个 workdir：

```bash
node evidence/dual-run/dual-run-old-new.mjs \
  --workdir "$RUNNER_TEMP/orderdesk-workdir" --reuse-workdir --skip-npm-ci \
  --out-dir "$RUNNER_TEMP/out-run1"   # 第二次把 out-run1 换成 out-run2
```

## 4. 两次运行结果（逐项）

| 项 | Run 1 | Run 2 |
|---|---|---|
| 退出码 | 0 | 0 |
| 旧版 / 新版 | `main@811f92a64a4f`（pagesApi=true, appApi=false）→ `solution-ref@de034a44a73c`（pagesApi=false, appApi=true） | 同左 |
| 旧服务 pid / 启动→停止（UTC） | 3087 / 10:17:37.862→10:17:38.543 | 3638 / 10:18:09.182→10:18:09.945 |
| 旧服务回收 | exited=true，进程组清空=true，强杀=false，停止后端口已释放=true | exited=true，进程组清空=true，强杀=false，停止后端口已释放=true |
| 新版启动前端口空闲 | true | true |
| 新服务 pid / 启动→停止（UTC） | 3335 / 10:17:54.015→10:17:54.706 | 3903 / 10:18:25.595→10:18:26.282 |
| 新服务回收 | exited=true，进程组清空=true，强杀=false，停止后端口已释放=true | exited=true，进程组清空=true，强杀=false，停止后端口已释放=true |
| 退出前端口空闲 | true | true |
| 两版实现结构切换 | true | true |
| 20 组结果 | **20/20 相等** | **20/20 相等** |
| 状态码 / 响应体逐字段 | 20/20 / 20/20 | 20/20 / 20/20 |
| 叶子字段 / key 集合 / 数组长度 | 4736 / 602 / 20 | 4736 / 602 / 20 |
| 差异 | **0** | **0** |
| 退出后 8165 监听 | 无（`run1_residual_port_8165=NO`） | 无（`run2_residual_port_8165=NO`） |
| 退出后 next 进程 | 无（`run1_residual_next_process=NO`） | 无（`run2_residual_next_process=NO`） |

两次运行的 `groups` 与 `summary` 逐字段完全一致；seed 指纹均为
`33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5`；
迁移前/旧版取数后/迁移后全量 800 单快照哈希均为
`4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3`；
迁移报告 `mismatches=0`。原始 `content-type` 的 charset 参数差异与此前记录一致
（旧 `application/json; charset=utf-8` / 新 `application/json`，媒体类型均 `application/json`）。

## 5. 证据文件

- `evidence/dual-run/linux-arm64-node24/verify.txt`：环境、两次运行完整控制台输出、
  断言结果（`run1_assert=OK` / `run2_assert=OK` / `ALL_OK`）、端口与进程残留检查。
- `evidence/dual-run/linux-arm64-node24/run1/20-groups-report.json`、`run2/20-groups-report.json`：
  两次运行各自的两侧完整响应体、逐字段差异数组、`lifecycle`、`env`。
- `evidence/dual-run/linux-arm64-node24/run1/20-groups-summary.md`、`run2/20-groups-summary.md`：人读摘要。
- `evidence/dual-run/linux-arm64-node24/run1/raw/`、`run2/raw/`：每次 6 份原始构建/服务/迁移日志。
- `evidence/dual-run/linux-arm64-node24/run1-console.log`、`run2-console.log`、`ps-run1.log`、`ps-run2.log`。
- `evidence/dual-run/linux-arm64-node24/github-actions-run.json`：Actions 运行元数据。

复跑方式：在公开仓库触发工作流 `linux-arm64-node24-dualrun`

```bash
gh workflow run linux-arm64-node24-dualrun.yml --ref main
```

或在本机 Linux ARM64 / Node 24 + PostgreSQL 17.6@127.0.0.1:5433、端口 8165 空闲的环境按第 3 节命令运行。

## 6. AC3 复核依据（对应买家第 2 项）

见 `SELF-CHECK.md §10`《AC3 复核依据脱敏摘要》：角色、日期、受审提交、范围、发现、结论均已列出；
**仅有 AI/自动化复核，没有独立人类工程师复核或签字**，不含任何个人信息。如 AC3 要求真人工程师复核，
现有记录不能替代，需另行安排。
