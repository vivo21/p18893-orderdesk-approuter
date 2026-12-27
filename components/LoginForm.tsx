"use client";
// 登录表单（客户端组件）：把清洗后的 next 挂在 data-next 上；登录成功跳 next，失败提示重试。
import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { sanitizeNext } from "@/lib/domain";

async function defaultLogin(operatorId: string): Promise<{ ok: boolean }> {
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operator_id: operatorId }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

interface Props {
  next: string;
  login?: (operatorId: string) => Promise<{ ok: boolean }>;
  onLoggedIn?: (next: string) => void;
}

export function LoginForm({ next, login, onLoggedIn }: Props) {
  const router = useRouter();
  const safeNext = sanitizeNext(next);
  const [operatorId, setOperatorId] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailed(false);
    let res: { ok: boolean };
    try {
      res = await (login ? login(operatorId) : defaultLogin(operatorId));
    } catch {
      res = { ok: false };
    }
    if (res.ok) {
      if (onLoggedIn) onLoggedIn(safeNext);
      else router.push(safeNext);
    } else {
      setFailed(true);
    }
  }

  return (
    <form data-testid="login-form" data-next={safeNext} onSubmit={submit}>
      <input
        data-testid="operator-id"
        value={operatorId}
        onChange={(e) => setOperatorId(e.target.value)}
        placeholder="例如 op_0001"
      />
      <button type="submit" data-testid="login-submit">
        登录
      </button>
      {failed ? <p data-testid="login-error">登录失败，请重试</p> : null}
    </form>
  );
}
