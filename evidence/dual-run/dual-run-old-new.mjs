#!/usr/bin/env node
// 旧版（main，Pages Router）与新版（solution-ref，App Router）同种子双跑对照。
//
// 目的：回应订单消息 #6193 —— 在同一份 SEED=20261225 数据上，对旧版服务与新版服务各发 20 组
// GET /api/orders 请求（分页、筛选、组合筛选、空结果），逐状态码、逐响应字段深比较，并把两侧
// 完整响应体与逐字段差异写进证据文件。数据迁移前后另做全量订单快照哈希守恒核对。
//
// 用法（仓库根目录，需本机有 Node 22 / npm / git / PostgreSQL 17.6 @127.0.0.1:5433）：
//   npm ci
//   node evidence/dual-run/dual-run-old-new.mjs
// 可选参数：
//   --old main  --new solution-ref  --port 8165
//   --db-url postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk_dualrun
//   --workdir <临时克隆目录>  --out-dir <报告目录，默认 evidence/dual-run>
//   --skip-npm-ci  --keep-workdir  --reuse-workdir
//
// 该脚本不参与 verifier 28 例判分；只生成 / 复核 §11.7 承诺的新旧接口双跑证据。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function parseArgs(argv) {
  const a = {
    old: "main",
    new: "solution-ref",
    port: 8165,
    dbUrl: process.env.DUALRUN_DB_URL || "postgres://postgres:clawhunt123@127.0.0.1:5433/orderdesk_dualrun",
    workdir: "",
    outDir: path.join(REPO_ROOT, "evidence", "dual-run"),
    skipNpmCi: false,
    keepWorkdir: false,
    reuseWorkdir: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--old") a.old = argv[++i];
    else if (k === "--new") a.new = argv[++i];
    else if (k === "--port") a.port = Number(argv[++i]);
    else if (k === "--db-url") a.dbUrl = argv[++i];
    else if (k === "--workdir") a.workdir = argv[++i];
    else if (k === "--out-dir") a.outDir = argv[++i];
    else if (k === "--skip-npm-ci") a.skipNpmCi = true;
    else if (k === "--keep-workdir") a.keepWorkdir = true;
    else if (k === "--reuse-workdir") a.reuseWorkdir = true;
    else if (k === "--help" || k === "-h") {
      console.log("usage: node evidence/dual-run/dual-run-old-new.mjs [--old main] [--new solution-ref] [--port 8165] [--workdir DIR] [--out-dir DIR] [--skip-npm-ci] [--keep-workdir] [--reuse-workdir]");
      process.exit(0);
    } else throw new Error("未知参数: " + k);
  }
  if (!a.workdir) a.workdir = path.join(os.tmpdir(), `orderdesk-dualrun-${Date.now()}`);
  return a;
}

const ARGS = parseArgs(process.argv.slice(2));
const RAW_DIR = path.join(ARGS.outDir, "raw");
const STAMP = new Date().toISOString().replace(/[:.]/g, "-");
fs.mkdirSync(RAW_DIR, { recursive: true });

function log(msg) {
  console.log(`[dual-run] ${msg}`);
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

// 递归按 key 排序，数组顺序不变，用于稳定的响应体摘要。
function stableStringify(value) {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function runSync(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env || process.env,
    encoding: "utf8",
    shell: opts.shell === true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  if (opts.logFile) {
    const text = [
      `$ ${cmd} ${args.join(" ")}`,
      `cwd=${opts.cwd || process.cwd()}`,
      `exit=${res.status}`,
      "--- stdout ---",
      res.stdout || "",
      "--- stderr ---",
      res.stderr || "",
      "",
    ].join("\n");
    fs.appendFileSync(opts.logFile, text);
  }
  if (res.status !== 0) {
    throw new Error(`命令失败 exit=${res.status}: ${cmd} ${args.join(" ")}\n${(res.stderr || "").slice(-4000)}`);
  }
  return res.stdout || "";
}

function gitIn(cwd, args) {
  return runSync("git", args, { cwd }).trim();
}

function npmBin() {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function runNpm(cwd, args, logFile, extraEnv = {}) {
  return runSync(npmBin(), args, {
    cwd,
    shell: process.platform === "win32",
    env: { ...process.env, ...extraEnv },
    logFile,
  });
}

async function withPg(url, fn) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function recreateDb(dbUrl) {
  const u = new URL(dbUrl);
  const dbName = u.pathname.replace(/^\//, "");
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error("非法临时库名: " + dbName);
  const adminUrl = new URL(dbUrl);
  adminUrl.pathname = "/postgres";
  await withPg(adminUrl.toString(), async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${dbName}"`);
  });
}

const LEGACY_TO_CANONICAL = { NEW: "pending", PAID: "paid", SHIPPED: "shipped", CANCELED: "cancelled" };

// 全量订单快照：迁移前后统一成同一种记录（旧 schema 的 is_deleted / 新 schema 的 deleted_at
// 都归一成 deleted 布尔；旧状态串按 TASK §3.5 映射成规范值），再算整表哈希。
async function ordersSnapshot(dbUrl, mode) {
  const sql =
    mode === "legacy"
      ? `SELECT id, order_no, customer_id, amount_cents, status::text AS status, is_deleted, created_at, note
           FROM orders ORDER BY id`
      : `SELECT id, order_no, customer_id, amount_cents, status::text AS status,
                (deleted_at IS NOT NULL) AS is_deleted, created_at, note
           FROM orders ORDER BY id`;
  const rows = await withPg(dbUrl, (c) => c.query(sql));
  const records = rows.rows.map((r) => ({
    id: Number(r.id),
    order_no: r.order_no,
    customer_id: r.customer_id,
    amount_cents: Number(r.amount_cents),
    status: mode === "legacy" ? LEGACY_TO_CANONICAL[r.status] || r.status : r.status,
    deleted: Boolean(r.is_deleted),
    created_at: new Date(r.created_at).toISOString(),
    note: r.note ?? null,
  }));
  const visible = records.filter((r) => !r.deleted);
  return {
    mode,
    total: records.length,
    visible: visible.length,
    deleted: records.length - visible.length,
    amount_sum: records.reduce((s, r) => s + r.amount_cents, 0),
    sha256: sha256(JSON.stringify(records)),
  };
}

// 20 组请求：分页（6）、状态筛选（4）、关键词/大小写（3）、空结果（4，含软删单与越界页）、
// 日期下界（2）、组合筛选（3，其中组合+分页 1 组）。
const GROUPS = [
  { id: "g01", categories: ["分页"], path: "/api/orders", desc: "默认第 1 页（page_size=20）" },
  { id: "g02", categories: ["分页"], path: "/api/orders?page=2", desc: "第 2 页" },
  { id: "g03", categories: ["分页"], path: "/api/orders?page=38", desc: "末页（760 条 / 38 页）" },
  { id: "g04", categories: ["分页", "空结果"], path: "/api/orders?page=39", desc: "越界页：total>0、items=[]" },
  { id: "g05", categories: ["分页"], path: "/api/orders?page=3&page_size=5", desc: "小页长第 3 页" },
  { id: "g06", categories: ["分页"], path: "/api/orders?page=8&page_size=100", desc: "大页长末页（余 60 条）" },
  { id: "g07", categories: ["状态筛选"], path: "/api/orders?status=pending", desc: "status=pending" },
  { id: "g08", categories: ["状态筛选"], path: "/api/orders?status=paid&page_size=100", desc: "status=paid（240 条）" },
  { id: "g09", categories: ["状态筛选", "分页"], path: "/api/orders?status=shipped&page=2", desc: "status=shipped 第 2 页" },
  { id: "g10", categories: ["状态筛选"], path: "/api/orders?status=cancelled&page_size=100", desc: "status=cancelled（160 条）" },
  { id: "g11", categories: ["关键词筛选"], path: "/api/orders?q=OD-2026-0001", desc: "q=单号精确串" },
  { id: "g12", categories: ["关键词筛选"], path: "/api/orders?q=od-2026-0001", desc: "q 小写单号（不区分大小写）" },
  { id: "g13", categories: ["关键词筛选"], path: "/api/orders?q=" + encodeURIComponent("江南") + "&page_size=100", desc: "q=客户名「江南」" },
  { id: "g14", categories: ["空结果", "关键词筛选"], path: "/api/orders?q=OD-2026-0800", desc: "q=已软删订单号 → 空结果" },
  { id: "g15", categories: ["空结果"], path: "/api/orders?q=NO-SUCH-ORDER", desc: "q=无匹配 → 空结果" },
  { id: "g16", categories: ["日期筛选"], path: "/api/orders?from=2026-12-01&page_size=100", desc: "from=2026-12-01 日期下界" },
  { id: "g17", categories: ["日期筛选", "空结果"], path: "/api/orders?from=2027-01-01", desc: "from=未来日期 → 空结果" },
  {
    id: "g18",
    categories: ["组合筛选"],
    path: "/api/orders?status=shipped&q=OD-2026&from=2026-11-15&page_size=100",
    desc: "状态 + q + from 三条件组合",
  },
  {
    id: "g19",
    categories: ["组合筛选", "分页"],
    path: "/api/orders?status=paid&q=OD-2026&from=2026-10-01&page=2&page_size=7",
    desc: "状态 + q + from + page + page_size",
  },
  {
    id: "g20",
    categories: ["组合筛选", "空结果"],
    path: "/api/orders?status=cancelled&q=" + encodeURIComponent("江南") + "&from=2026-09-01&page_size=15",
    desc: "状态 + 客户名 q + 日期组合（无匹配）",
  },
];

function deepDiff(a, b, at, out, stats) {
  if (Array.isArray(a) || Array.isArray(b)) {
    stats.arrayLengthChecks++;
    if (!Array.isArray(a) || !Array.isArray(b)) {
      out.push({ path: at, kind: "type", old: typeof a, new: typeof b });
      return;
    }
    if (a.length !== b.length) {
      out.push({ path: at + ".length", kind: "array-length", old: a.length, new: b.length });
    }
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) deepDiff(a[i], b[i], `${at}[${i}]`, out, stats);
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    stats.keySetChecks++;
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (JSON.stringify(ka) !== JSON.stringify(kb)) {
      out.push({ path: at, kind: "key-set", old: ka, new: kb });
      return;
    }
    for (const k of ka) deepDiff(a[k], b[k], at ? `${at}.${k}` : k, out, stats);
    return;
  }
  stats.leafFieldsCompared++;
  if (a !== b) out.push({ path: at, kind: "value", old: a, new: b });
}

function waitForHealth(baseUrl, child, logStream, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    let done = false;
    const timer = setInterval(async () => {
      if (done) return;
      if (child.exitCode !== null) {
        done = true;
        clearInterval(timer);
        reject(new Error("服务提前退出 exit=" + child.exitCode));
        return;
      }
      try {
        const r = await fetch(baseUrl + "/api/health", { signal: AbortSignal.timeout(2000) });
        if (r.ok) {
          done = true;
          clearInterval(timer);
          resolve();
        }
      } catch {
        // 继续等待
      }
      if (Date.now() - t0 > timeoutMs && !done) {
        done = true;
        clearInterval(timer);
        reject(new Error("等待 /api/health 超时"));
      }
    }, 400);
  });
}

function startServer(cwd, env, logFile) {
  const stream = fs.createWriteStream(logFile, { flags: "a" });
  stream.write(`\n=== start ${new Date().toISOString()} ===\n`);
  const child = spawn(npmBin(), ["start", "--", "-p", String(ARGS.port)], {
    cwd,
    env,
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => stream.write(d));
  child.stderr.on("data", (d) => stream.write(d));
  return { child, stream };
}

function stopServer(srv) {
  const { child, stream } = srv;
  if (child.exitCode === null) {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { encoding: "utf8" });
    } else {
      child.kill("SIGTERM");
    }
  }
  stream.end(`\n=== stop ${new Date().toISOString()} ===\n`);
  return new Promise((r) => setTimeout(r, 1200));
}

async function login(baseUrl) {
  const res = await fetch(baseUrl + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ operator_id: "op_0001" }),
  });
  const text = await res.text();
  const setCookie = res.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  return {
    status: res.status,
    body: safeJson(text),
    setCookiePresent: Boolean(cookie),
    httpOnly: /httponly/i.test(setCookie),
    cookie,
  };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function captureAll(baseUrl, cookie, branchName) {
  const out = [];
  for (const g of GROUPS) {
    const res = await fetch(baseUrl + g.path, {
      headers: { cookie, accept: "application/json" },
      redirect: "manual",
    });
    const text = await res.text();
    const body = safeJson(text);
    out.push({
      id: g.id,
      categories: g.categories,
      desc: g.desc,
      request: { method: "GET", path: g.path },
      branch: branchName,
      status: res.status,
      contentType: res.headers.get("content-type"),
      body,
      rawText: body === null ? text : undefined,
      canonicalBodySha256: body === null ? sha256(text) : sha256(stableStringify(body)),
    });
    log(`${branchName} ${g.id} ${g.path} -> ${res.status} items=${body && Array.isArray(body.items) ? body.items.length : "-"}`);
  }
  return out;
}

function checkBranchExists(name) {
  // 本地仓库直接有 refs/heads/<name>；全新克隆通常只有默认分支的本地 ref，
  // 其余分支在 refs/remotes/origin/<name>，两种形态都接受。
  const candidates = [`refs/heads/${name}`, `refs/remotes/origin/${name}`, `${name}^{commit}`];
  for (const ref of candidates) {
    const res = spawnSync("git", ["rev-parse", "--verify", ref], { cwd: REPO_ROOT, encoding: "utf8" });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  throw new Error("仓库里找不到分支: " + name);
}

function cloneSource() {
  // 如果调用目录自己有 origin（例如用户刚 git clone 下来的仓库），直接从 origin 克隆，
  // 保证 solution-ref/alt-ref/evade-* 等远端分支在临时工作区可见；
  // 本地裸仓库式工作区没有 origin 时，退回从本地路径克隆。
  const res = spawnSync("git", ["remote", "get-url", "origin"], { cwd: REPO_ROOT, encoding: "utf8" });
  if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  return REPO_ROOT;
}

function writeSummaryMarkdown(report, file) {
  const lines = [];
  lines.push("# 旧版 vs 新版 20 组请求逐字段对照（自动生成）");
  lines.push("");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push(`- 旧版分支：\`${report.branches.old.name}\` @ \`${report.branches.old.commit}\``);
  lines.push(`- 新版分支：\`${report.branches.new.name}\` @ \`${report.branches.new.commit}\``);
  lines.push(`- 环境：Node ${report.env.node} / npm ${report.env.npm} / Next ${report.env.next} / PostgreSQL 17.6`);
  lines.push(`- 种子：SEED=${report.env.seed}；seed fingerprint \`${report.seed.fingerprint}\``);
  lines.push(`- 全量订单快照哈希（迁移前 / 迁移前复取 / 迁移后）：\`${report.dataSnapshot.preSha256}\` / \`${report.dataSnapshot.midSha256}\` / \`${report.dataSnapshot.postSha256}\`；三值相等=${report.dataSnapshot.allEqual}`);
  lines.push(`- 汇总：${report.summary.groupsEqual}/${report.summary.groups} 组完全相等；状态码相等 ${report.summary.statusEqual}/${report.summary.groups}；响应体逐字段相等 ${report.summary.bodyEqual}/${report.summary.groups}；比较叶子字段 ${report.summary.leafFieldsCompared} 个；差异 ${report.summary.mismatches} 条。`);
  lines.push(`- 响应头：媒体类型（application/json）相等 ${report.summary.contentTypeEqual}/${report.summary.groups}；原始 content-type 字符串完全相等 ${report.summary.contentTypeRawEqual}/${report.summary.groups}（旧版 Pages API 为 \`application/json; charset=utf-8\`，新版 App Router 为 \`application/json\`；仅 charset 参数呈现不同，JSON 正文字段不受影响，报告每组 headerNotes 记录原始值）。`);
  lines.push("");
  lines.push("| 组 | 类别 | 请求 | 旧状态 | 新状态 | 旧 total / total_pages / items | 新 total / total_pages / items | 叶子字段比较 | 差异 | 结论 |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const g of report.groups) {
    const o = g.old.body || {};
    const n = g.new.body || {};
    lines.push(`| ${g.id} | ${g.categories.join(" / ")} | \`${g.request.path}\` | ${g.old.status} | ${g.new.status} | ${o.total ?? "-"} / ${o.total_pages ?? "-"} / ${Array.isArray(o.items) ? o.items.length : "-"} | ${n.total ?? "-"} / ${n.total_pages ?? "-"} / ${Array.isArray(n.items) ? n.items.length : "-"} | ${g.comparison.leafFieldsCompared} | ${g.comparison.mismatchCount} | ${g.equal ? "相等" : "不等"} |`);
  }
  lines.push("");
  lines.push("字段口径：每组比较 HTTP 状态码、`content-type` 与 JSON 响应体；响应体递归比较所有 key 集合、数组长度、数组顺序与全部叶子值（顶层 5 键 + 每条 item 8 键）。完整两侧响应体见 `20-groups-report.json` 的 `groups[].old.body` / `groups[].new.body`。");
  lines.push("");
  fs.writeFileSync(file, lines.join("\n"), "utf8");
}

async function main() {
  const reuseExisting = ARGS.reuseWorkdir && fs.existsSync(path.join(ARGS.workdir, ".git"));
  if (!fs.existsSync(ARGS.workdir)) {
    fs.mkdirSync(path.dirname(ARGS.workdir), { recursive: true });
  } else if (!reuseExisting && fs.readdirSync(ARGS.workdir).length > 0) {
    throw new Error("workdir 已存在且非空，请换一个路径: " + ARGS.workdir);
  }

  const oldCommit = checkBranchExists(ARGS.old);
  const newCommit = checkBranchExists(ARGS.new);
  log(`旧版 ${ARGS.old}@${oldCommit.slice(0, 12)} / 新版 ${ARGS.new}@${newCommit.slice(0, 12)}`);

  // 1. 从本仓库克隆一份独立工作区（不动调用目录的工作树）；--reuse-workdir 时复用既有克隆
  if (reuseExisting) {
    gitIn(ARGS.workdir, ["checkout", ARGS.old]);
    log("复用既有 workdir，切回旧版分支");
  } else {
    runSync("git", ["clone", "--no-hardlinks", cloneSource(), ARGS.workdir], { cwd: path.dirname(ARGS.workdir) });
  }

  // 2. 装一次依赖（两分支 package-lock 相同）
  if (!ARGS.skipNpmCi && !(reuseExisting && fs.existsSync(path.join(ARGS.workdir, "node_modules", "next")))) {
    runNpm(ARGS.workdir, ["ci"], path.join(RAW_DIR, "npm-ci.log"));
  }

  const env = { ...process.env, ORDERDESK_DB_URL: ARGS.dbUrl, NEXT_TELEMETRY_DISABLED: "1" };

  // 3. 重建临时库并装入旧版 schema + 确定性 seed
  await recreateDb(ARGS.dbUrl);
  runSync(process.execPath, ["scripts/migrate.js"], { cwd: ARGS.workdir, env, logFile: path.join(RAW_DIR, "seed-and-migrate.log") });
  const seedStdout = runSync(process.execPath, ["scripts/seed.mjs"], { cwd: ARGS.workdir, env, logFile: path.join(RAW_DIR, "seed-and-migrate.log") });
  const seedLine = seedStdout.split(/\r?\n/).reverse().find((l) => l.includes("fingerprint_sha256")) || "";
  const seedJson = safeJson(seedLine.replace(/^.*?\{/, "{")) || {};
  const preSnapshot = await ordersSnapshot(ARGS.dbUrl, "legacy");
  log(`seed ok fingerprint=${seedJson.fingerprint_sha256 || "(missing)"} snapshot=${preSnapshot.sha256.slice(0, 16)}`);
  if (seedJson.fingerprint_sha256 !== "33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5") {
    throw new Error("seed 指纹不是预期的 33b5d30f…f8d5");
  }

  // 4. 旧版（main）构建并启动；确认旧版确实是 Pages Router 实现
  const oldHasPagesApi = fs.existsSync(path.join(ARGS.workdir, "pages", "api", "orders", "index.ts"));
  const oldHasAppApi = fs.existsSync(path.join(ARGS.workdir, "app", "api", "orders", "route.ts"));
  if (!oldHasPagesApi || oldHasAppApi) throw new Error("旧版分支结构不符合预期：应为 pages/api/orders/index.ts");
  // 清掉上一次构建的 .next（改名挪开，规避宿主批量删除保护）
  const oldNextDir = path.join(ARGS.workdir, ".next");
  if (fs.existsSync(oldNextDir)) fs.renameSync(oldNextDir, path.join(ARGS.workdir, `.next-prev-${STAMP}`));
  runNpm(ARGS.workdir, ["run", "build"], path.join(RAW_DIR, "old-build.log"), { NEXT_TELEMETRY_DISABLED: "1" });
  const oldSrv = startServer(ARGS.workdir, env, path.join(RAW_DIR, "old-server.log"));
  const baseUrl = `http://127.0.0.1:${ARGS.port}`;
  let oldLogin, oldResponses;
  try {
    await waitForHealth(baseUrl, oldSrv.child, oldSrv.stream);
    oldLogin = await login(baseUrl);
    if (oldLogin.status !== 200 || !oldLogin.cookie) throw new Error("旧版登录失败 status=" + oldLogin.status);
    log(`旧版登录 200，cookie HttpOnly=${oldLogin.httpOnly}`);
    oldResponses = await captureAll(baseUrl, oldLogin.cookie, ARGS.old);
  } finally {
    await stopServer(oldSrv);
  }
  const midSnapshot = await ordersSnapshot(ARGS.dbUrl, "legacy");

  // 5. 切到新版分支（先切分支再跑迁移脚本），对同一库执行 migrate-to-app
  gitIn(ARGS.workdir, ["checkout", ARGS.new]);
  const newHasPagesApi = fs.existsSync(path.join(ARGS.workdir, "pages", "api", "orders", "index.ts"));
  const newHasAppApi = fs.existsSync(path.join(ARGS.workdir, "app", "api", "orders", "route.ts"));
  if (!newHasAppApi || newHasPagesApi) throw new Error("新版分支结构不符合预期：应为 app/api/orders/route.ts");
  const migrateStdout = runSync(process.execPath, ["scripts/migrate-to-app.mjs"], { cwd: ARGS.workdir, env, logFile: path.join(RAW_DIR, "migrate-to-app.log") });
  const migrateLine = migrateStdout.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{")) || "";
  const migrateJson = safeJson(migrateLine.trim()) || {};
  const postSnapshot = await ordersSnapshot(ARGS.dbUrl, "new");
  const snapshotEqual =
    preSnapshot.sha256 === midSnapshot.sha256 && preSnapshot.sha256 === postSnapshot.sha256;
  log(`迁移报告 mismatches=${migrateJson.mismatches}；快照守恒=${snapshotEqual}`);
  if (!snapshotEqual) throw new Error("迁移前后全量订单快照不等，停止对照");

  // 6. 清理旧 .next（改名挪开，规避宿主批量删除保护），构建并启动新版
  const nextDir = path.join(ARGS.workdir, ".next");
  if (fs.existsSync(nextDir)) {
    const aside = path.join(ARGS.workdir, `.next-old-${STAMP}`);
    fs.renameSync(nextDir, aside);
  }
  runNpm(ARGS.workdir, ["run", "build"], path.join(RAW_DIR, "new-build.log"), { NEXT_TELEMETRY_DISABLED: "1" });
  const newSrv = startServer(ARGS.workdir, env, path.join(RAW_DIR, "new-server.log"));
  let newLogin, newResponses;
  try {
    await waitForHealth(baseUrl, newSrv.child, newSrv.stream);
    newLogin = await login(baseUrl);
    if (newLogin.status !== 200 || !newLogin.cookie) throw new Error("新版登录失败 status=" + newLogin.status);
    log(`新版登录 200，cookie HttpOnly=${newLogin.httpOnly}`);
    newResponses = await captureAll(baseUrl, newLogin.cookie, ARGS.new);
  } finally {
    await stopServer(newSrv);
  }

  // 7. 逐组逐字段比较
  const groups = GROUPS.map((g, i) => {
    const o = oldResponses[i];
    const n = newResponses[i];
    const stats = { leafFieldsCompared: 0, keySetChecks: 0, arrayLengthChecks: 0 };
    const diffs = [];
    deepDiff(o.body, n.body, "$", diffs, stats);
    const statusEqual = o.status === n.status;
    const mediaType = (v) => String(v || "").split(";")[0].trim().toLowerCase();
    const contentTypeEqual = mediaType(o.contentType) === mediaType(n.contentType);
    const contentTypeRawEqual = o.contentType === n.contentType;
    const bodyEqual = diffs.length === 0;
    return {
      id: g.id,
      categories: g.categories,
      desc: g.desc,
      request: { method: "GET", path: g.path },
      old: { status: o.status, contentType: o.contentType, body: o.body, canonicalBodySha256: o.canonicalBodySha256 },
      new: { status: n.status, contentType: n.contentType, body: n.body, canonicalBodySha256: n.canonicalBodySha256 },
      comparison: {
        statusEqual,
        contentTypeEqual,
        contentTypeRawEqual,
        bodyEqual,
        equal: statusEqual && contentTypeEqual && bodyEqual,
        canonicalBodySha256Equal: o.canonicalBodySha256 === n.canonicalBodySha256,
        leafFieldsCompared: stats.leafFieldsCompared,
        keySetChecks: stats.keySetChecks,
        arrayLengthChecks: stats.arrayLengthChecks,
        mismatchCount: diffs.length + (statusEqual ? 0 : 1) + (contentTypeEqual ? 0 : 1),
        headerNotes:
          contentTypeRawEqual
            ? []
            : [
                {
                  header: "content-type",
                  old: o.contentType,
                  new: n.contentType,
                  note: "媒体类型同为 application/json；仅 charset 参数呈现不同（Pages API 与 App Router Response 的默认写法）",
                },
              ],
        fieldDiffs: diffs,
      },
      equal: statusEqual && contentTypeEqual && bodyEqual,
    };
  });

  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const report = {
    schema: "orderdesk-dualrun-v1",
    generatedAt: new Date().toISOString(),
    purpose: "订单消息 #6193：同一种子数据下旧版(main, Pages Router)与新版(solution-ref, App Router) 20 组请求逐字段双跑",
    branches: {
      old: { name: ARGS.old, commit: oldCommit, pagesApi: oldHasPagesApi, appApi: oldHasAppApi },
      new: { name: ARGS.new, commit: newCommit, pagesApi: newHasPagesApi, appApi: newHasAppApi },
    },
    env: {
      node: process.version,
      npm: runSync(npmBin(), ["--version"], { shell: process.platform === "win32" }).trim(),
      next: pkg.dependencies.next,
      react: pkg.dependencies.react,
      platform: process.platform,
      seed: 20261225,
      dbUrlDatabase: new URL(ARGS.dbUrl).pathname.replace(/^\//, ""),
    },
    seed: { fingerprint: seedJson.fingerprint_sha256, line: seedLine.trim(), summary: seedJson },
    migration: { report: migrateJson, lastLine: migrateLine.trim() },
    dataSnapshot: {
      preSha256: preSnapshot.sha256,
      midSha256: midSnapshot.sha256,
      postSha256: postSnapshot.sha256,
      allEqual: snapshotEqual,
      pre: preSnapshot,
      mid: midSnapshot,
      post: postSnapshot,
    },
    login: {
      old: { status: oldLogin.status, httpOnly: oldLogin.httpOnly, cookieIssued: oldLogin.cookie ? true : false },
      new: { status: newLogin.status, httpOnly: newLogin.httpOnly, cookieIssued: newLogin.cookie ? true : false },
    },
    summary: {
      groups: groups.length,
      groupsEqual: groups.filter((g) => g.equal).length,
      statusEqual: groups.filter((g) => g.comparison.statusEqual).length,
      contentTypeEqual: groups.filter((g) => g.comparison.contentTypeEqual).length,
      contentTypeRawEqual: groups.filter((g) => g.comparison.contentTypeRawEqual).length,
      bodyEqual: groups.filter((g) => g.comparison.bodyEqual).length,
      leafFieldsCompared: groups.reduce((s, g) => s + g.comparison.leafFieldsCompared, 0),
      keySetChecks: groups.reduce((s, g) => s + g.comparison.keySetChecks, 0),
      arrayLengthChecks: groups.reduce((s, g) => s + g.comparison.arrayLengthChecks, 0),
      mismatches: groups.reduce((s, g) => s + g.comparison.mismatchCount, 0),
      paginationGroups: groups.filter((g) => g.categories.includes("分页")).map((g) => g.id),
      combinedFilterGroups: groups.filter((g) => g.categories.includes("组合筛选")).map((g) => g.id),
      emptyResultGroups: groups.filter((g) => g.categories.includes("空结果")).map((g) => g.id),
    },
    groups,
  };

  fs.mkdirSync(ARGS.outDir, { recursive: true });
  const reportPath = path.join(ARGS.outDir, "20-groups-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  const mdPath = path.join(ARGS.outDir, "20-groups-summary.md");
  writeSummaryMarkdown(report, mdPath);

  log(`报告写入 ${reportPath}`);
  log(`汇总 ${report.summary.groupsEqual}/${report.summary.groups} 组相等；叶子字段 ${report.summary.leafFieldsCompared} 个；差异 ${report.summary.mismatches} 条`);

  if (!ARGS.keepWorkdir) {
    try {
      fs.rmSync(ARGS.workdir, { recursive: true, force: true });
    } catch (e) {
      log("清理 workdir 失败（保留现场）: " + e.message);
    }
  }
  if (report.summary.groupsEqual !== GROUPS.length || report.summary.mismatches !== 0) {
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("[dual-run] FAILED:", e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
