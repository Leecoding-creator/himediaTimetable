// 이름+비밀번호 입장(처음이면 자동 가입)과 관리자의 비밀번호 초기화.
// 비밀번호는 Supabase Auth가 해시로 보관하며, 이 함수와 기록 어디에도 남기지 않는다.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const env = (k: string) => Deno.env.get(k) ?? "";
const pick = (legacy: string, json: string) => env(legacy) || (JSON.parse(env(json) || "{}").default ?? "");
const URL_ = env("SUPABASE_URL"), SECRET = pick("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"), PUBLIC = pick("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
const opt = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const cors = { "Access-Control-Allow-Origin": "https://himedia-timetable.vercel.app", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const no = (error: string, status = 400) => out({ error }, status);

async function hash(ip: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip)));
  return [...b.slice(0, 12)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return no("지원하지 않는 요청입니다.", 405);
  try {
    const body = await req.json().catch(() => ({}));
    const db = createClient(URL_, SECRET, opt);
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      const { data, error } = await db.rpc(fn, args);
      if (error) throw new Error(fn + ": " + error.message);
      return data;
    };

    if (body.action === "reset") {
      const me = createClient(URL_, PUBLIC, { ...opt, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
      const { data: members, error } = await me.rpc("admin_members");   // 관리자가 아니면 DB가 거절한다
      if (error) return no("권한이 없습니다.", 403);
      const t = members.find((m: { id: string }) => m.id === body.target);
      if (!t || t.is_admin) return no("초기화할 수 없는 회원입니다.");
      const abc = "abcdefghjkmnpqrstuvwxyz23456789";
      const password = [...crypto.getRandomValues(new Uint8Array(10))].map((n) => abc[n % abc.length]).join("");
      const r = await db.auth.admin.updateUserById(t.id, { password });
      if (r.error) throw r.error;
      await rpc("svc_kick", { target: t.id });
      const admin = (await me.rpc("me")).data?.[0]?.nickname ?? "관리자";
      await rpc("svc_log", { nick: admin, what: "비밀번호 초기화", info: t.nickname, ip: null });
      return out({ password });
    }

    const name = typeof body.name === "string" ? body.name.normalize("NFC").replace(/\s+/g, " ").trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if ([...name].length < 2 || [...name].length > 12 || /[\p{C}<>]/u.test(name)) return no("이름은 2~12자로 적어 주세요.");
    if (password.length < 6 || new TextEncoder().encode(password).length > 72) return no("비밀번호는 6자 이상으로 적어 주세요.");
    const ip = await hash((req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim());

    const c = await rpc("svc_check", { nick: name, ip });
    if (c.state === "locked") return no("시도가 너무 많습니다. 10분 뒤에 다시 해 주세요.", 429);
    let email: string, id = c.id as string, joined = false;
    if (c.state === "new") {
      if (/관리자|운영자|하이미디어|admin/i.test(name)) return no("쓸 수 없는 이름입니다.");
      email = `${crypto.randomUUID()}@users.himedia-timetable.vercel.app`;   // 메일은 쓰지 않는다. 계정 구분용
      const r = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (r.error) { console.error(r.error.message); return no("더 어려운 비밀번호로 해 주세요."); }
      id = r.data.user.id;
      if (!await rpc("svc_register", { uid: id, nick: name, ip })) {
        await db.auth.admin.deleteUser(id);
        return no("방금 다른 사람이 쓴 이름입니다. 다시 시도해 주세요.", 409);
      }
      joined = true;
    } else {
      const u = await db.auth.admin.getUserById(id);
      if (u.error) throw u.error;
      email = u.data.user.email!;
    }
    const { data, error } = await createClient(URL_, PUBLIC, opt).auth.signInWithPassword({ email, password });
    if (error) {
      if (error.code !== "invalid_credentials") throw error;
      await rpc("svc_log", { nick: c.nick, what: "비밀번호 틀림", info: "", ip });
      return no("이미 있는 이름인데 비밀번호가 맞지 않습니다. 처음이라면 다른 이름을 써 주세요.", 401);
    }
    if (c.state === "banned") return no("이용이 제한된 계정입니다.", 403);
    if (!joined) await rpc("svc_log", { nick: c.nick, what: "로그인", info: "", ip });
    return out({ joined, access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return no("지금은 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.", 500);
  }
});
