import type { ReactNode } from "react";

export const metadata = {
  title: "orderdesk 订单后台",
  description: "运营订单管理（App Router 版）",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
