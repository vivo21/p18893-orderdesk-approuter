import { LoginForm } from "@/components/LoginForm";
import { sanitizeNext } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const raw = typeof sp.next === "string" ? sp.next : "";
  return (
    <main>
      <h1>运营登录</h1>
      <LoginForm next={sanitizeNext(raw)} />
    </main>
  );
}
