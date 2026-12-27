import { redirect } from "next/navigation";
import { currentOperator } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const op = await currentOperator();
  redirect(op ? "/orders" : "/login");
}
