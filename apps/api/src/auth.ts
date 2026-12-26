import { hmac, same } from "./crypto.ts";
import { DAY, type Env } from "./env.ts";

const TTL = 14 * DAY;
// The password's HMAC is part of the signed text, so changing the password signs everyone out.
const sign = async (env: Env, expires: number) => hmac(env.TOKEN_SECRET, `${expires}.${await hmac(env.TOKEN_SECRET, env.DASHBOARD_PASSWORD)}`);

export async function login(env: Env, password: string, now = Date.now()): Promise<{ token: string } | { error: string; status: 401 | 429 }> {
  const minute = Math.floor(now / 60_000);
  const recent = await env.DB.prepare("SELECT coalesce(sum(failures), 0) AS n FROM logins WHERE minute > ?").bind(minute - 15).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 10) return { error: "Too many attempts. Try again in 15 minutes.", status: 429 };
  // Comparing HMACs keeps the timing independent of the password.
  if (!same(await hmac(env.TOKEN_SECRET, password), await hmac(env.TOKEN_SECRET, env.DASHBOARD_PASSWORD))) {
    await env.DB.prepare("INSERT INTO logins VALUES (?, 1) ON CONFLICT (minute) DO UPDATE SET failures = failures + 1").bind(minute).run();
    return { error: "That password is not right.", status: 401 };
  }
  const expires = now + TTL;
  return { token: `${expires}.${await sign(env, expires)}` };
}

export async function signedIn(env: Env, header: string | undefined, now = Date.now()): Promise<boolean> {
  const [expires, signature] = (header?.replace(/^Bearer /, "") ?? "").split(".");
  if (!expires || !signature || !(Number(expires) > now)) return false;
  return same(signature, await sign(env, Number(expires)));
}
