// 공개 API: GET = 목록, POST = 추가. 이름은 응답에 절대 넣지 않는다.
const { load, update, clean, newId, TYPES, MAX, NAME_MAX } = require('./_store');
const open = c => ({ at: c.at, type: c.type, text: c.text, edited: c.edited });
const recent = new Map(); // 도배 완화용. 메모리에만 두고 저장하지 않는다

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: '지원하지 않는 요청입니다.' });
  }
  if (!process.env.GITHUB_TOKEN) return res.status(503).json({ error: '의견 저장소가 아직 연결되지 않았습니다.' });
  try {
    if (req.method === 'GET') return res.status(200).json({ comments: (await load()).items.slice(-50).reverse().map(open) });

    if (!String(req.headers['content-type']).startsWith('application/json')) return res.status(415).json({ error: '잘못된 요청입니다.' });
    let body; try { body = req.body; } catch { body = null; }
    const type = body?.type, text = clean(body?.text), name = clean(body?.name);
    if (!TYPES.includes(type) || !text || text.length > MAX) return res.status(400).json({ error: `내용을 1~${MAX}자로 적어 주세요.` });
    if (name.length > NAME_MAX) return res.status(400).json({ error: `이름은 ${NAME_MAX}자까지 적을 수 있습니다.` });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0], now = Date.now();
    for (const [k, v] of recent) if (now - v > 10000) recent.delete(k);
    if (recent.has(ip)) return res.status(429).json({ error: '10초 뒤에 다시 남겨 주세요.' });
    recent.set(ip, now);
    try {
      const at = new Date(now + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
      const c = { at, type, name, text, id: newId(), edited: false };
      await update('의견 추가', items => [...items, c]);
      return res.status(201).json({ comment: open(c) });
    } catch (e) { recent.delete(ip); throw e; }
  } catch (e) {
    console.error(e.message);
    return res.status(502).json({ error: '지금은 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.' });
  }
};
