// 의견 저장소: 비공개 GitHub 저장소의 FEEDBACK.md (이름이 들어가므로 공개 저장소에 두면 안 된다)
const crypto = require('crypto');
const REPO = process.env.FEEDBACK_REPO || 'Leecoding-creator/himedia-feedback';
const API = `https://api.github.com/repos/${REPO}/contents/FEEDBACK.md`;
const HEADER = '# 의견\n\n';
const TYPES = ['디자인', '앱 개선'];
const MAX = 300, NAME_MAX = 20;
// - 날짜 [종류] (이름) 내용 <!--id e-->   (이름) 생략 가능, e = 관리자가 수정함
const LINE = /^- (\d{4}-\d\d-\d\d \d\d:\d\d) \[(.+?)\] (?:\((.*?)\) )?(.*) <!--([0-9a-f]{12})( e)?-->$/;

// 마크다운/HTML/구분자로 해석될 문자는 엔티티로 바꿔 저장하고 읽을 때 되돌린다
const encode = s => s.replace(/[&<>[\]()`*_|\\~#]/g, c => `&#${c.charCodeAt(0)};`);
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
const clean = v => typeof v === 'string' ? v.replace(/[\s\u0000-\u001f\u2028\u2029]+/g, ' ').trim() : '';

const headers = () => ({
  Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'himedia-timetable', Authorization: `Bearer ${process.env.GITHUB_TOKEN}`
});
const parseLine = l => {
  const m = LINE.exec(l);
  return m && { at: m[1], type: m[2], name: decode(m[3] || ''), text: decode(m[4]), id: m[5], edited: !!m[6] };
};
const format = c => `- ${c.at} [${c.type}] ${c.name ? `(${encode(c.name)}) ` : ''}${encode(c.text)} <!--${c.id}${c.edited ? ' e' : ''}-->`;

async function load() {
  const r = await fetch(API, { headers: headers(), cache: 'no-store' });
  if (r.status === 404) {
    // 파일이 아직 없는 것인지, 저장소에 접근할 수 없는 것인지 구분
    const repo = await fetch(`https://api.github.com/repos/${REPO}`, { headers: headers(), cache: 'no-store' });
    if (!repo.ok) throw new Error('GitHub repo ' + repo.status);
    if ((await repo.json()).private !== true) throw new Error('feedback repo must be private');
    return { items: [], sha: undefined };
  }
  if (!r.ok) throw new Error('GitHub read ' + r.status);
  const j = await r.json();
  if (j.encoding !== 'base64') throw new Error('FEEDBACK.md too large');   // 1MB 초과 시 내용이 비어 오므로 덮어쓰기 방지
  return { items: Buffer.from(j.content, 'base64').toString('utf8').split('\n').map(parseLine).filter(Boolean), sha: j.sha };
}
// change(items) => 새 items. 동시에 저장되면(409) 최신 내용을 다시 읽어 적용한다
async function update(message, change) {
  for (let i = 0; i < 4; i++) {
    const cur = await load(), items = change(cur.items);
    const content = Buffer.from(HEADER + items.map(c => format(c) + '\n').join('')).toString('base64');
    const r = await fetch(API, { method: 'PUT', headers: headers(), body: JSON.stringify({ message, sha: cur.sha, content }) });
    if (r.ok) return items;
    if (r.status !== 409) throw new Error('GitHub write ' + r.status);
    await new Promise(f => setTimeout(f, 150 * (i + 1)));
  }
  throw new Error('GitHub write conflict');
}
const newId = () => crypto.randomBytes(6).toString('hex');
module.exports = { load, update, clean, newId, TYPES, MAX, NAME_MAX };
