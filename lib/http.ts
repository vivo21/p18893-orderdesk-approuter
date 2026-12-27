// Route Handler 的统一错误响应：形状固定 { error: { code, message, field? } }，且禁缓存。
import { NextResponse } from "next/server";
import { errorPayload, type ErrorCode } from "./domain";

export function jsonError(status: number, code: ErrorCode, message: string, field?: string) {
  return NextResponse.json(errorPayload(code, message, field), {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function jsonOk(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}
