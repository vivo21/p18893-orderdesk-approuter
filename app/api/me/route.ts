import { jsonError, jsonOk } from "@/lib/http";
import { currentOperator } from "@/lib/session";

export async function GET() {
  const op = await currentOperator();
  if (!op) return jsonError(401, "UNAUTHENTICATED", "请先登录");
  return jsonOk({ operator: { id: op.id, name: op.name, role: op.role } });
}
