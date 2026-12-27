// 旧版单条订单接口：GET 详情 / PATCH 改状态 / DELETE 软删（is_deleted 置真，行不删）。
import type { NextApiRequest, NextApiResponse } from "next";
import { query } from "../../../lib/db";
import { CANONICAL_TO_LEGACY, errorPayload, type OrderStatus } from "../../../lib/domain";
import { firstIssueField, updateOrderSchema } from "../../../lib/validation";
import { currentOperator, sendUnauthorized } from "../../../lib/session";
import { notify } from "../../../lib/notify";
import { ORDER_SELECT, toApiItem, type LegacyOrderRow } from "../../../lib/legacy";

function parseId(raw: string | string[] | undefined): number | null {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (!s || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const op = await currentOperator(req);
  if (!op) {
    sendUnauthorized(res);
    return;
  }
  const id = parseId(req.query.id);
  if (id === null) {
    res.status(404).json(errorPayload("NOT_FOUND", "订单不存在"));
    return;
  }

  if (req.method === "GET") {
    const rows = await query<LegacyOrderRow>(`${ORDER_SELECT} WHERE o.id = $1 AND o.is_deleted = false`, [id]);
    if (!rows.length) {
      res.status(404).json(errorPayload("NOT_FOUND", "订单不存在"));
      return;
    }
    res.status(200).json({ order: toApiItem(rows[0]) });
    return;
  }

  if (req.method === "PATCH") {
    if (op.role !== "admin") {
      res.status(403).json(errorPayload("FORBIDDEN", "只读运营不能改单"));
      return;
    }
    const parsed = updateOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res
        .status(422)
        .json(errorPayload("VALIDATION", "改单参数非法", firstIssueField(parsed.error)));
      return;
    }
    const status = parsed.data.status;
    const updated = await query<{ id: string }>(
      `UPDATE orders SET status = $1 WHERE id = $2 AND is_deleted = false RETURNING id`,
      [CANONICAL_TO_LEGACY[status as OrderStatus], id],
    );
    if (!updated.length) {
      res.status(404).json(errorPayload("NOT_FOUND", "订单不存在"));
      return;
    }
    const rows = await query<LegacyOrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
    const item = toApiItem(rows[0]);
    if (status === "shipped") {
      notify({ kind: "order.status_changed", order_id: item.id, order_no: item.order_no, status });
    }
    res.status(200).json({ order: item });
    return;
  }

  if (req.method === "DELETE") {
    if (op.role !== "admin") {
      res.status(403).json(errorPayload("FORBIDDEN", "只读运营不能删单"));
      return;
    }
    const deleted = await query<{ id: string }>(
      `UPDATE orders SET is_deleted = true WHERE id = $1 AND is_deleted = false RETURNING id`,
      [id],
    );
    if (!deleted.length) {
      res.status(404).json(errorPayload("NOT_FOUND", "订单不存在"));
      return;
    }
    res.status(200).json({ deleted: true });
    return;
  }

  res.status(405).json(errorPayload("VALIDATION", "method not allowed"));
}
