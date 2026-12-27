import type { GetServerSideProps } from "next";
import axios from "axios";

// 旧首页：没有仪表盘，登录了去订单列表，没登录去登录页。
export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const cookie = ctx.req.headers.cookie ?? "";
  let loggedIn = false;
  if (cookie) {
    const base = `http://${ctx.req.headers.host}`;
    const me = await axios.get(`${base}/api/me`, {
      headers: { cookie },
      validateStatus: () => true,
    });
    loggedIn = me.status === 200;
  }
  return { redirect: { destination: loggedIn ? "/orders" : "/login", permanent: false } };
};

export default function Home() {
  return null;
}
