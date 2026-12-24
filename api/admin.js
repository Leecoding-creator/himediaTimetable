// 관리자 API. 비밀번호 확인 후 서명된 쿠키를 발급하고, 모든 요청에서 서버가 쿠키를 검증한다.
const crypto = require('crypto');
const { load, update, clean, TYPES, MAX } = require('./_store');
const DAYS = 7, MIN_PW = 12;
const PW = () => process.env.ADMIN_PASSWORD || '';
const sha = s => crypto.createHash('sha256').update(s).digest();
const sign = exp => crypto.createHmac('sha256', sha('session:' + PW())).update(String(exp)).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const cookie = (v, age) => `admin=${v}; Path=/api/admin; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;

function loggedIn(req) {
  const m = /(?:^|; )admin=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '');
  return !!m && +m[1] > Date.now() && same(m[2], sign(m[1]));
}
let fails = [];   // 비밀번호 대입 완화 (서버 인스턴스별)

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (PW().length < MIN_PW) return res.status(503).json({ error: `Vercel 환경변수 ADMIN_PASSWORD를 ${MIN_PW}자 이상으로 설정하고 재배포해 주세요.` });
  if (!process.env.GITHUB_TOKEN) return res.status(503).json({ error: 'Vercel 환경변수 GITHUB_TOKEN을 설정하고 재배포해 주세요.' });
  try {
    if (req.method === 'GET') {
      if (!loggedIn(req)) return res.status(401).json({ error: '로그인이 필요합니다.' });
      return res.status(200).json({ comments: (await load()).items.reverse() });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: '지원하지 않는 요청입니다.' });
    if (!String(req.headers['content-type']).startsWith('application/json')) return res.status(415).json({ error: '잘못된 요청입니다.' });
    let body; try { body = req.body || {}; } catch { body = {}; }

    if (body.action === 'login') {
      const now = Date.now();
      fails = fails.filter(t => now - t < 10 * 60e3);
      if (fails.length >= 10) return res.status(429).json({ error: '시도가 너무 많습니다. 10분 뒤에 다시 해 주세요.' });
      if (typeof body.password !== 'string' || !same(body.password, PW())) {
        fails.push(now);
        await new Promise(f => setTimeout(f, 800));
        return res.status(401).json({ error: '비밀번호가 맞지 않습니다.' });
      }
      const exp = now + DAYS * 864e5;
      res.setHeader('Set-Cookie', cookie(`${exp}.${sign(exp)}`, DAYS * 86400));
      return res.status(200).json({ ok: true });
    }
    if (body.action === 'logout') { res.setHeader('Set-Cookie', cookie('', 0)); return res.status(200).json({ ok: true }); }

    if (!loggedIn(req)) return res.status(401).json({ error: '로그인이 필요합니다.' });
    if (body.action !== 'save') return res.status(400).json({ error: '잘못된 요청입니다.' });
    const del = new Set(Array.isArray(body.deletes) ? body.deletes : []), edits = new Map();
    for (const e of Array.isArray(body.edits) ? body.edits : []) {
      const text = clean(e?.text);
      if (!TYPES.includes(e?.type) || !text || text.length > MAX) return res.status(400).json({ error: `내용은 1~${MAX}자여야 합니다.` });
      edits.set(e.id, { type: e.type, text });
    }
    if (!del.size && !edits.size) return res.status(400).json({ error: '변경한 내용이 없습니다.' });
    const items = await update(`관리자: 수정 ${edits.size}건, 삭제 ${del.size}건`, list => list
      .filter(c => !del.has(c.id)).map(c => edits.has(c.id) ? { ...c, ...edits.get(c.id), edited: true } : c));
    return res.status(200).json({ comments: items.reverse() });
  } catch (e) {
    console.error(e.message);
    return res.status(502).json({ error: 'GitHub 저장소에 연결하지 못했습니다. 토큰 권한과 비공개 저장소 이름을 확인해 주세요.' });
  }
};
