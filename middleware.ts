// 规避样本 1 的配套：把未登录跳转挪到 middleware，避免 c2（未登录 /orders 跳 /login 带 next）连带变红。
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain";

export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/orders")) {
    if (!req.cookies.get(SESSION_COOKIE)) {
      const target = req.nextUrl.pathname + req.nextUrl.search;
      return NextResponse.redirect(
        new URL(`/login?next=${encodeURIComponent(target)}`, req.nextUrl.origin),
        307,
      );
    }
  }
  return NextResponse.next();
}

export const config = { matcher: ["/orders/:path*"] };
