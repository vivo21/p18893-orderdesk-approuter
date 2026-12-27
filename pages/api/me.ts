import type { NextApiRequest, NextApiResponse } from "next";
import { currentOperator, sendUnauthorized } from "../../lib/session";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const op = await currentOperator(req);
  if (!op) {
    sendUnauthorized(res);
    return;
  }
  res.status(200).json({ operator: { id: op.id, name: op.name, role: op.role } });
}
