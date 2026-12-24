// 익명 댓글: GET = 목록, POST = 추가. 수정과 삭제 기능은 일부러 두지 않았다.
// 저장 위치: 이 저장소 feedback 브랜치의 FEEDBACK.md
const REPO = process.env.FEEDBACK_REPO || 'Leecoding-creator/himediaTimetable';
const BRANCH = 'feedback';
const FILE = 'FEEDBACK.md';
const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
const TYPES = ['디자인', '앱 개선'];
const MAX = 300;
const HEADER = '# 익명 의견\n\n';
const LINE = /^- (\d{4}-\d\d-\d\d \d\d:\d\d) \[(.+?)\] (.*)$/;

// 마크다운/HTML로 해석될 문자를 엔티티로 바꿔 저장하고, 읽을 때 되돌린다
const encode = s => s.replace(/[&<>[\]`*_|\\~#]/g, c => `&#${c.charCodeAt(0)};`);
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));

const headers = () => ({
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'himedia-timetable',
  Authorization: `Bearer ${process.env.GITHUB_TOKEN}`
});

async function load() {
  const r = await fetch(`${API}?ref=${BRANCH}`, { headers: headers(), cache: 'no-store' });
  if (r.status === 404) return { text: HEADER, sha: undefined };
  if (!r.ok) throw new Error('GitHub read ' + r.status);
  const j = await r.json();
  return { text: Buffer.from(j.content, 'base64').toString('utf8'), sha: j.sha };
}

const parse = text => text.split('\n').map(l => LINE.exec(l)).filter(Boolean)
  .map(([, at, type, body]) => ({ at, type, text: decode(body) }));

async function append(type, text) {
  const at = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  // 동시에 저장되면 409가 나므로 최신 파일을 다시 읽어 재시도
  for (let i = 0; i < 4; i++) {
    const cur = await load();
    const next = cur.text.replace(/\n*$/, cur.text.trim() === HEADER.trim() ? '\n\n' : '\n') + `- ${at} [${type}] ${encode(text)}\n`;
    const r = await fetch(API, {
      method: 'PUT', headers: headers(),
      body: JSON.stringify({ message: '익명 의견 추가', branch: BRANCH, sha: cur.sha, content: Buffer.from(next).toString('base64') })
    });
    if (r.ok) return { at, type, text };
    if (r.status !== 409) throw new Error('GitHub write ' + r.status);
    await new Promise(f => setTimeout(f, 150 * (i + 1)));
  }
  throw new Error('GitHub write conflict');
}

const recent = new Map(); // 도배 완화용. 메모리에만 두고 저장하지 않는다

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: '지원하지 않는 요청입니다.' });
  }
  if (!process.env.GITHUB_TOKEN) return res.status(503).json({ error: '댓글 저장소가 아직 연결되지 않았습니다.' });
  try {
    if (req.method === 'GET') return res.status(200).json({ comments: parse((await load()).text).slice(-50).reverse() });

    if (!String(req.headers['content-type']).startsWith('application/json')) return res.status(415).json({ error: '잘못된 요청입니다.' });
    let body; try { body = req.body; } catch { body = null; }
    const type = body?.type;
    const text = typeof body?.text === 'string' ? body.text.replace(/[\s\u0000-\u001f\u2028\u2029]+/g, ' ').trim() : '';
    if (!TYPES.includes(type) || !text || text.length > MAX) return res.status(400).json({ error: `내용을 1~${MAX}자로 적어 주세요.` });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0], now = Date.now();
    for (const [k, v] of recent) if (now - v > 10000) recent.delete(k);
    if (recent.has(ip)) return res.status(429).json({ error: '10초 뒤에 다시 남겨 주세요.' });
    recent.set(ip, now);
    try { return res.status(201).json({ comment: await append(type, text) }); }
    catch (e) { recent.delete(ip); throw e; }
  } catch (e) {
    console.error(e.message);
    return res.status(502).json({ error: '지금은 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.' });
  }
};
