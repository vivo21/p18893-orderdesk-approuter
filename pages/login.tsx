import { useState } from "react";
import type { FormEvent } from "react";
import type { GetServerSideProps } from "next";
import axios from "axios";
import { useRouter } from "next/router";

// 旧版登录页：拿 query.next 但不用它——登录后一律回 /orders（迁移时补上回跳与清洗）。
export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const next = typeof ctx.query.next === "string" ? ctx.query.next : "";
  return { props: { next } };
};

export default function LoginPage({ next }: { next: string }) {
  const router = useRouter();
  const [operatorId, setOperatorId] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const r = await axios.post("/api/login", { operator_id: operatorId }, { validateStatus: () => true });
      if (r.status === 200) {
        router.push("/orders");
      } else {
        setError("登录失败，请重试");
      }
    } catch {
      setError("登录失败，请重试");
    }
  }

  return (
    <main>
      <h1>运营登录</h1>
      <form onSubmit={submit}>
        <input
          aria-label="运营编号"
          value={operatorId}
          onChange={(e) => setOperatorId(e.target.value)}
          placeholder="例如 op_0001"
        />
        <button type="submit">登录</button>
      </form>
      {error ? <p>{error}</p> : null}
    </main>
  );
}
