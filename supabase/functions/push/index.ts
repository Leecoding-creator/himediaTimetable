// 새 글 알림 발송. 글이 저장되면 DB가 이 함수를 부른다 (x-hook 암호로 확인)
// { action: "key" } 는 누구나 부를 수 있고, 알림 신청에 필요한 공개 키만 돌려준다
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const SECRET = env("SUPABASE_SERVICE_ROLE_KEY") || (JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default ?? "");
const SITE = "https://himedia-timetable.vercel.app";
const cors = { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "apikey, content-type", "Access-Control-Allow-Methods": "POST" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return out({ error: "method" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const db = createClient(env("SUPABASE_URL"), SECRET, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
      const { data, error } = await db.rpc(fn, args);
      if (error) throw new Error(fn + ": " + error.message);
      return data;
    };
    let [k] = await rpc("svc_push_keys");
    if (!k.public_key) { const v = webpush.generateVAPIDKeys(); [k] = await rpc("svc_push_keys", { pub: v.publicKey, priv: v.privateKey }); }
    if (body.action === "key") return out({ key: k.public_key });
    // 새 글({ post })과 공지({ notice }) 두 가지를 보낸다
    const isNotice = Number.isInteger(body.notice);
    if (req.headers.get("x-hook") !== k.hook || !(isNotice || Number.isInteger(body.post))) return out({ error: "forbidden" }, 403);

    const p = isNotice ? await rpc("svc_notice_targets", { notice: body.notice }) : await rpc("svc_push_targets", { post: body.post });
    if (!p) return out({ sent: 0 });
    const payload = isNotice
      ? JSON.stringify({ title: `공지: ${p.title}`, body: p.body || "시간표에서 확인해 주세요", url: `/?n=${body.notice}`, tag: `notice-${body.notice}` })
      : JSON.stringify({ title: p.title, body: `${p.nick}님이 올린 새 글 (${p.kind === "ask" ? "참여 요청" : p.kind === "free" ? "자유" : p.kind === "know" ? "지식 공유" : "만든 것"})`, url: `/community?p=${body.post}`, tag: `post-${body.post}` });
    const gone: string[] = [];
    let sent = 0;
    await Promise.all(p.subs.map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
      try {
        const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
          { TTL: 86400, urgency: "normal", vapidDetails: { subject: SITE, publicKey: k.public_key, privateKey: k.private_key } });
        const { "Content-Length": _, ...headers } = r.headers as Record<string, string>;
        const res = await fetch(r.endpoint, { method: "POST", headers, body: r.body, signal: AbortSignal.timeout(10000) });
        await res.body?.cancel();
        if (res.ok) sent++; else if (res.status === 404 || res.status === 410) gone.push(s.endpoint); else console.error("push", res.status);
      } catch (e) { console.error("push", e instanceof Error ? e.message : e); }
    }));
    if (gone.length) await rpc("svc_push_gone", { gone });
    return out({ sent, gone: gone.length });
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return out({ error: "server" }, 500);
  }
});
