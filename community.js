const PAGE = 15, KIND = { share: '만든 것', ask: '참여 요청' };
const COLS = 'id,author,kind,title,body,link,images,closes_on,created_at,updated_at,profiles!posts_author_fkey(nickname),comments(count)';
let user = null, me = null, kind = '', posts = [], openId = null, editing = null, pics = [], seq = 0;
const urls = new Map();   // 사진 경로 → 서명된 주소
const isUrl = s => { try { return !!new URL(s); } catch { return false; } };
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function gate(title, text, { join = false, out = false } = {}) {
  $('gate').hidden = false; $('feed').hidden = $('view').hidden = true;
  $('gT').textContent = title; $('gP').textContent = text;
  $('join').hidden = $('gN').hidden = !join; $('gOut').hidden = !out;
}
async function start(joined) {
  if (!sb) return gate('커뮤니티', window.supabase ? '아직 준비 중입니다.' : OFFLINE);
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  if (user) try { me = (await run(sb.rpc('me')))[0]; } catch (e) { return gate('커뮤니티', e.message, { out: true }); }
  if (user && !me) { await sb.auth.signOut({ scope: 'local' }); user = null; }   // 탈퇴했거나 지워진 계정
  if (!user) return gate('커뮤니티', '만든 것을 자랑하고, 설문이나 테스트를 부탁하며 서로 피드백하는 19회차 게시판입니다.', { join: true });
  if (me.banned) return gate('이용이 제한되었습니다', '관리자에게 문의해 주세요.', { out: true });
  $('gate').hidden = true; $('who').textContent = me.nickname;
  const id = +new URLSearchParams(location.search).get('p');
  show(id || null); await load(true);
  if (joined) $('fMsg').textContent = `반갑습니다. 닉네임은 '${me.nickname}'입니다. 맨 아래에서 바꿀 수 있습니다.`;
}

// ── 목록 ──
async function sign(list) {
  const need = list.flatMap(p => p.images).filter(i => !urls.has(i));
  if (!need.length) return;
  for (const s of await run(sb.storage.from('posts').createSignedUrls(need, 86400))) if (s.signedUrl) urls.set(s.path, s.signedUrl);
}
function meta(p) {
  const m = el('div', { className: 'meta' }, el('span', { className: 'kind ' + p.kind, textContent: KIND[p.kind] }), el('span', { textContent: p.profiles.nickname }), el('span', { textContent: when(p.created_at) }));
  if (p.closes_on) m.append(el('span', { textContent: p.closes_on < today() ? '마감됨' : p.closes_on === today() ? '오늘 마감' : `${+p.closes_on.slice(5, 7)}월 ${+p.closes_on.slice(8)}일 마감` }));
  return m;
}
function draw() {
  $('list').replaceChildren(...posts.map(p => {
    const b = el('button', { className: 'post', onclick: () => { history.pushState({ p: p.id }, '', '?p=' + p.id); show(p.id); } });
    if (p.images[0] && urls.has(p.images[0])) b.append(el('img', { src: urls.get(p.images[0]), alt: '', loading: 'lazy' }));
    const n = p.comments[0]?.count || 0, m = meta(p);
    if (n) m.append(el('span', { textContent: `댓글 ${n}` }));
    const box = el('div', { className: 'in' }, m, el('h2', { textContent: p.title }));
    if (p.body) box.append(el('p', { textContent: p.body }));
    b.append(box); return b;
  }));
}
async function load(reset) {
  const my = ++seq, from = reset ? null : posts.at(-1)?.id;
  $('more').hidden = true; if (reset && !posts.length) $('fMsg').textContent = '불러오는 중';
  try {
    let q = sb.from('posts').select(COLS).order('id', { ascending: false }).limit(PAGE);
    if (kind) q = q.eq('kind', kind);
    if (from) q = q.lt('id', from);
    const got = await run(q); await sign(got).catch(() => {});
    if (my !== seq) return;   // 그사이 다른 탭을 눌렀으면 버린다
    posts = reset ? got : [...posts, ...got];
    draw(); $('more').hidden = got.length < PAGE;
    $('fMsg').textContent = posts.length ? '' : '아직 글이 없습니다. 첫 글을 올려 보세요.';
  } catch (e) { if (my === seq) $('fMsg').textContent = e.message; }
}

// ── 글 보기 ──
async function show(id) {
  openId = id; $('feed').hidden = !!id; $('view').hidden = !id; scrollTo(0, 0);
  if (!id) return;
  const back = el('button', { className: 'plain', textContent: '목록으로', onclick: () => history.state?.p ? history.back() : (history.replaceState(null, '', location.pathname), show(null)) });
  const msg = el('p', { className: 'msg', textContent: '불러오는 중' }); msg.setAttribute('role', 'status');
  $('view').replaceChildren(back, msg);
  try {
    const p = await run(sb.from('posts').select(COLS).eq('id', id).maybeSingle());
    if (openId !== id) return;
    if (!p) { msg.textContent = '삭제되었거나 없는 글입니다.'; return; }
    await sign([p]).catch(() => {});
    const cs = await run(sb.from('comments').select('id,author,body,created_at,profiles!comments_author_fkey(nickname)').eq('post_id', id).order('id').limit(200));
    if (openId !== id) return;
    msg.textContent = '';
    const kids = [back, meta(p), el('h1', { textContent: p.title })];
    if (p.body) kids.push(el('p', { className: 'body', textContent: p.body }));
    for (const i of p.images) if (urls.has(i)) kids.push(el('img', { src: urls.get(i), alt: '첨부 사진' }));
    if (p.link && /^https?:\/\//i.test(p.link)) {
      let host = p.link; try { host = new URL(p.link).host; } catch {}
      kids.push(el('a', { className: 'b go', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, p.kind === 'ask' ? '참여하러 가기' : '링크 열기', el('small', { textContent: host })));
    }
    const mine = p.author === user.id, tools = el('div', { className: 'tools' });
    if (mine) tools.append(el('button', { className: 'plain', textContent: '수정', onclick: () => compose(p) }));
    if (mine || me.is_admin) tools.append(el('button', { className: 'plain del', textContent: '삭제', onclick: () => removePost(p, msg) }));
    kids.push(tools, msg, el('h2', { textContent: `댓글 ${cs.length}` }));
    for (const c of cs) {
      const m = el('div', { className: 'meta' }, el('span', { textContent: `${c.profiles.nickname}, ${when(c.created_at)}` }));
      if (c.author === user.id || me.is_admin) m.append(el('button', { className: 'plain', textContent: '삭제', onclick: async () => {
        if (!await confirmBox('댓글을 삭제할까요?', '삭제')) return;
        try { await run(sb.from('comments').delete().eq('id', c.id)); show(id); load(true); } catch (e) { msg.textContent = e.message; }
      } }));
      kids.push(el('div', { className: 'cm' }, m, el('p', { textContent: c.body })));
    }
    const ta = el('textarea', { maxLength: 500, required: true, placeholder: '댓글' }), go = el('button', { className: 'b', textContent: '댓글 남기기' });
    ta.setAttribute('aria-label', '댓글');
    const f = el('form', { id: 'cform', onsubmit: async e => {
      e.preventDefault(); if (!ta.value.trim()) return;
      go.disabled = true;
      try { await run(sb.from('comments').insert({ post_id: id, body: ta.value.trim() })); show(id); load(true); }
      catch (err) { cmsg.textContent = err.message; go.disabled = false; }
    } }), cmsg = el('p', { className: 'msg' });
    f.append(ta, go, cmsg); kids.push(f);
    $('view').replaceChildren(...kids);
  } catch (e) { msg.textContent = e.message; }
}
const dropFiles = list => list.length ? sb.storage.from('posts').remove(list).catch(() => {}) : null;
async function removePost(p, msg) {
  if (!await confirmBox('글과 댓글, 사진을 모두 삭제할까요?', '삭제')) return;
  try {
    await run(sb.from('posts').delete().eq('id', p.id)); await dropFiles(p.images);
    history.replaceState(null, '', location.pathname); show(null); load(true);
  } catch (e) { msg.textContent = e.message; }
}

// ── 글쓰기 ──
function thumbs() {
  document.querySelectorAll('#thumbs>div').forEach(x => x.remove());
  pics.forEach(p => $('pick').before(el('div', {}, el('img', { src: p.src, alt: '' }), el('button', { type: 'button', className: 'x', onclick: () => { pics = pics.filter(q => q !== p); thumbs(); } }, el('span', { textContent: '빼기' })))));
  $('pick').hidden = pics.length >= 4; $('paste').hidden = pics.length >= 4 || !navigator.clipboard?.read;
}
const syncKind = () => { $('closeL').hidden = new FormData($('pform')).get('kind') !== 'ask'; };
function compose(p) {
  if (p || editing) {   // 새 글은 쓰다 닫아도 내용이 남아 있다
    $('pform').reset(); pics = [];
    if (p) {
      document.querySelector(`[name=kind][value=${p.kind}]`).checked = true;
      $('title').value = p.title; $('body').value = p.body; $('link').value = p.link || ''; $('closes').value = p.closes_on || '';
      pics = p.images.map(path => ({ path, src: urls.get(path) || '' }));
    }
  }
  editing = p || null; $('pT').textContent = p ? '글 수정' : '글쓰기'; $('pGo').textContent = p ? '저장' : '올리기'; $('pMsg').textContent = '';
  syncKind(); thumbs(); $('pdlg').showModal();
}
// 긴 변 1600px JPEG로 다시 그린다. 용량이 줄고 사진 속 위치 정보(EXIF)도 사라진다
async function shrink(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = el('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [.85, .7, .5]) { const b = await new Promise(f => c.toBlob(f, 'image/jpeg', q)); if (b && b.size <= 2e6) return b; }
    throw 0;
  } finally { URL.revokeObjectURL(src); }
}
async function addPics(files) {
  if (!files.length) return;
  $('pMsg').textContent = files.length > 4 - pics.length ? '사진은 4장까지 올릴 수 있습니다.' : '';
  for (const f of files.slice(0, 4 - pics.length)) {
    try { const blob = await shrink(f); pics.push({ blob, src: URL.createObjectURL(blob) }); }
    catch { $('pMsg').textContent = '열 수 없는 사진이 있습니다. JPG나 PNG로 올려 주세요.'; }
  }
  thumbs();
}
$('file').onchange = e => { const files = [...e.target.files]; e.target.value = ''; addPics(files); };
// 스크린샷 붙여넣기: Ctrl+V, 또는 폰에서는 붙여넣기 버튼
addEventListener('paste', e => {
  if (!$('pdlg').open) return;
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  // 엑셀처럼 글자와 그림이 함께 복사된 경우, 입력칸에서는 글자를 붙여넣는다
  if (!files.length || (e.target.closest?.('input,textarea') && e.clipboardData.getData('text/plain'))) return;
  e.preventDefault(); addPics(files);
});
$('paste').onclick = async () => {
  try {
    const files = [];
    for (const it of await navigator.clipboard.read()) { const t = it.types.find(t => t.startsWith('image/')); if (t) files.push(await it.getType(t)); }
    if (files.length) await addPics(files); else $('pMsg').textContent = '복사된 사진이 없습니다. 스크린샷을 복사한 뒤 눌러 주세요.';
  } catch { $('pMsg').textContent = '붙여넣기가 허용되지 않았습니다. 사진 추가로 올려 주세요.'; }
};
$('pHint').hidden = !matchMedia('(hover:hover) and (pointer:fine)').matches;   // 키보드가 있는 PC에서만 안내
$('pform').onchange = syncKind;
$('pform').onsubmit = async e => {
  e.preventDefault();
  const k = new FormData($('pform')).get('kind');
  let link = $('link').value.trim();
  if (link && !/^[a-z][a-z0-9+.-]*:/i.test(link)) link = 'https://' + link;
  if (link && (!/^https?:\/\/[^\s]+$/i.test(link) || !isUrl(link))) return $('pMsg').textContent = '링크 주소를 확인해 주세요.';
  if (!$('title').value.trim()) return $('pMsg').textContent = '제목을 적어 주세요.';
  $('pGo').disabled = true; $('pMsg').textContent = '올리는 중';
  const added = [];
  try {
    const images = [];
    for (const p of pics) {
      let path = p.path;
      if (!path) { path = `${user.id}/${crypto.randomUUID()}.jpg`; await run(sb.storage.from('posts').upload(path, p.blob, { contentType: 'image/jpeg' })); added.push(path); }
      images.push(path);
    }
    const row = { kind: k, title: $('title').value.trim(), body: $('body').value.trim(), link: link || null, images, closes_on: k === 'ask' && $('closes').value || null };
    if (editing) {
      if (!(await run(sb.from('posts').update(row).eq('id', editing.id).select('id'))).length) throw new Error('이미 삭제된 글입니다.');
      dropFiles(editing.images.filter(i => !images.includes(i)));
    } else await run(sb.from('posts').insert(row));
    const id = editing?.id; editing = null; $('pform').reset(); pics = []; $('pMsg').textContent = ''; $('pdlg').close();
    if (id) show(id); load(true);
  } catch (err) { dropFiles(added); $('pMsg').textContent = err.message; }
  $('pGo').disabled = false;
};

// ── 버튼 ──
const signOut = async () => { await sb.auth.signOut({ scope: 'local' }); location.href = location.pathname; };
$('out').onclick = $('gOut').onclick = signOut;
$('pwc').onclick = async () => { if (await changePassword()) { $('fMsg').textContent = '비밀번호를 바꿨습니다.'; scrollTo(0, 0); } };
$('nickc').onclick = () => {
  const inp = el('input', { value: me.nickname, minLength: 2, maxLength: 12, required: true, autocomplete: 'off' }); inp.setAttribute('aria-label', '닉네임');
  const msg = el('p', { className: 'msg' }), dice = el('button', { type: 'button', className: 'b line', textContent: '랜덤으로 뽑기' }), ok = el('button', { className: 'b', textContent: '저장' });
  const save = async nick => {
    dice.disabled = ok.disabled = true;
    try {
      const r = await run(sb.rpc('set_nickname', { nick }));
      if (r.error) msg.textContent = { length: '닉네임은 2~12자로 적어 주세요.', reserved: '쓸 수 없는 닉네임입니다.', taken: '이미 쓰고 있는 닉네임입니다.', rate: '너무 자주 바꿨습니다. 1시간 뒤에 다시 해 주세요.' }[r.error] || OFFLINE;
      else {
        inp.value = me.nickname = $('who').textContent = r.nick; load(true);
        if (nick === null) msg.textContent = `'${r.nick}'(으)로 바꿨습니다.`; else d.close();
      }
    } catch (e) { msg.textContent = e.message; }
    dice.disabled = ok.disabled = false;
  };
  const d = el('dialog', { onclose: () => d.remove() }, el('div', { className: 'top' }, el('h2', { textContent: '닉네임 변경' }), el('button', { className: 'plain', textContent: '닫기', onclick: () => d.close() })),
    el('form', { className: 'enter', onsubmit: e => { e.preventDefault(); save(inp.value); } }, inp, msg, el('div', { className: 'two', style: 'margin-top:0' }, dice, ok)));
  dice.onclick = () => save(null); document.body.append(d); d.showModal();
};
$('leave').onclick = async () => {
  if (!await confirmBox('탈퇴하면 내 글, 댓글, 사진이 모두 삭제되고 되돌릴 수 없습니다. 탈퇴할까요?', '탈퇴')) return;
  try {
    const mine = await run(sb.from('posts').select('images').eq('author', user.id));
    await dropFiles(mine.flatMap(p => p.images)); await run(sb.rpc('leave_class')); await signOut();
  } catch (e) { $('fMsg').textContent = e.message; scrollTo(0, 0); }
};
$('tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  kind = b.dataset.k; posts = []; draw();
  document.querySelectorAll('#tabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); load(true);
};
$('more').onclick = () => load(false);
$('write').onclick = () => compose(null);
$('pX').onclick = () => $('pdlg').close();
addEventListener('popstate', () => { if (me && !me.banned) show(+new URLSearchParams(location.search).get('p') || null); });
if (sb) enterForm($('join'), start);
start();
