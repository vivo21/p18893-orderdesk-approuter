# 旧版 vs 新版 20 组请求逐字段对照（自动生成）

- 生成时间：2026-12-30T05:12:01.269Z
- 旧版分支：`main` @ `9f4e8c77c93f2eac2a6f6874ff0b3932c02c3efa`
- 新版分支：`solution-ref` @ `e4fc3dbb0f8e6fbe555151413713662cbf2014a0`
- 环境：Node v22.23.4 / npm 10.9.9 / Next 15.5.31 / PostgreSQL 17.6
- 种子：SEED=20261225；seed fingerprint `33b5d30f72e603f0fd4d061577fc811c57064527c89f193460ef97588cf4f8d5`
- 全量订单快照哈希（迁移前 / 迁移前复取 / 迁移后）：`4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3` / `4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3` / `4199f9aba08d5a0ec22cff0bd09cd5213576c0a2f96a0b75cba15a62427cf5b3`；三值相等=true
- 汇总：20/20 组完全相等；状态码相等 20/20；响应体逐字段相等 20/20；比较叶子字段 4736 个；差异 0 条。
- 响应头：媒体类型（application/json）相等 20/20；原始 content-type 字符串完全相等 0/20（旧版 Pages API 为 `application/json; charset=utf-8`，新版 App Router 为 `application/json`；仅 charset 参数呈现不同，JSON 正文字段不受影响，报告每组 headerNotes 记录原始值）。

| 组 | 类别 | 请求 | 旧状态 | 新状态 | 旧 total / total_pages / items | 新 total / total_pages / items | 叶子字段比较 | 差异 | 结论 |
|---|---|---|---|---|---|---|---|---|---|
| g01 | 分页 | `/api/orders` | 200 | 200 | 760 / 38 / 20 | 760 / 38 / 20 | 164 | 0 | 相等 |
| g02 | 分页 | `/api/orders?page=2` | 200 | 200 | 760 / 38 / 20 | 760 / 38 / 20 | 164 | 0 | 相等 |
| g03 | 分页 | `/api/orders?page=38` | 200 | 200 | 760 / 38 / 20 | 760 / 38 / 20 | 164 | 0 | 相等 |
| g04 | 分页 / 空结果 | `/api/orders?page=39` | 200 | 200 | 760 / 38 / 0 | 760 / 38 / 0 | 4 | 0 | 相等 |
| g05 | 分页 | `/api/orders?page=3&page_size=5` | 200 | 200 | 760 / 152 / 5 | 760 / 152 / 5 | 44 | 0 | 相等 |
| g06 | 分页 | `/api/orders?page=8&page_size=100` | 200 | 200 | 760 / 8 / 60 | 760 / 8 / 60 | 484 | 0 | 相等 |
| g07 | 状态筛选 | `/api/orders?status=pending` | 200 | 200 | 200 / 10 / 20 | 200 / 10 / 20 | 164 | 0 | 相等 |
| g08 | 状态筛选 | `/api/orders?status=paid&page_size=100` | 200 | 200 | 240 / 3 / 100 | 240 / 3 / 100 | 804 | 0 | 相等 |
| g09 | 状态筛选 / 分页 | `/api/orders?status=shipped&page=2` | 200 | 200 | 160 / 8 / 20 | 160 / 8 / 20 | 164 | 0 | 相等 |
| g10 | 状态筛选 | `/api/orders?status=cancelled&page_size=100` | 200 | 200 | 160 / 2 / 100 | 160 / 2 / 100 | 804 | 0 | 相等 |
| g11 | 关键词筛选 | `/api/orders?q=OD-2026-0001` | 200 | 200 | 1 / 1 / 1 | 1 / 1 / 1 | 12 | 0 | 相等 |
| g12 | 关键词筛选 | `/api/orders?q=od-2026-0001` | 200 | 200 | 1 / 1 / 1 | 1 / 1 / 1 | 12 | 0 | 相等 |
| g13 | 关键词筛选 | `/api/orders?q=%E6%B1%9F%E5%8D%97&page_size=100` | 200 | 200 | 160 / 2 / 100 | 160 / 2 / 100 | 804 | 0 | 相等 |
| g14 | 空结果 / 关键词筛选 | `/api/orders?q=OD-2026-0800` | 200 | 200 | 0 / 0 / 0 | 0 / 0 / 0 | 4 | 0 | 相等 |
| g15 | 空结果 | `/api/orders?q=NO-SUCH-ORDER` | 200 | 200 | 0 / 0 / 0 | 0 / 0 / 0 | 4 | 0 | 相等 |
| g16 | 日期筛选 | `/api/orders?from=2026-12-01&page_size=100` | 200 | 200 | 68 / 1 / 68 | 68 / 1 / 68 | 548 | 0 | 相等 |
| g17 | 日期筛选 / 空结果 | `/api/orders?from=2027-01-01` | 200 | 200 | 0 / 0 / 0 | 0 / 0 / 0 | 4 | 0 | 相等 |
| g18 | 组合筛选 | `/api/orders?status=shipped&q=OD-2026&from=2026-11-15&page_size=100` | 200 | 200 | 40 / 1 / 40 | 40 / 1 / 40 | 324 | 0 | 相等 |
| g19 | 组合筛选 / 分页 | `/api/orders?status=paid&q=OD-2026&from=2026-10-01&page=2&page_size=7` | 200 | 200 | 168 / 24 / 7 | 168 / 24 / 7 | 60 | 0 | 相等 |
| g20 | 组合筛选 / 空结果 | `/api/orders?status=cancelled&q=%E6%B1%9F%E5%8D%97&from=2026-09-01&page_size=15` | 200 | 200 | 0 / 0 / 0 | 0 / 0 / 0 | 4 | 0 | 相等 |

字段口径：每组比较 HTTP 状态码、`content-type` 与 JSON 响应体；响应体递归比较所有 key 集合、数组长度、数组顺序与全部叶子值（顶层 5 键 + 每条 item 8 键）。完整两侧响应体见 `20-groups-report.json` 的 `groups[].old.body` / `groups[].new.body`。
