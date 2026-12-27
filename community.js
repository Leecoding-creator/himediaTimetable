const PAGE = 15, KIND = { share: '만든 것', ask: '참여 요청', free: '자유' };
// 글은 feed 로 읽는다: 작성자 번호 대신 내 글인지(mine)와 보여 줄 이름(name)만 온다
const COLS = 'id,kind,title,body,link,images,closes_on,created_at,updated_at,real,name,mine,video,poster,comments,pdf,pdf_name';
let user = null, me = null, kind = '', posts = [], openId = null, editing = null, pics = [], seq = 0, vid = null, doc = null;   // vid: 글에 붙일 영상 { file, src, poster } 또는 올라가 있는 { path, poster }
const PDF_MAX = 15 * 1024 * 1024;   // doc: 글에 붙일 PDF { file, name } 또는 올라가 있는 { path, name }
const VIDEO_MAX = 30 * 1024 * 1024, VIDEO_EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
// 유튜브 주소면 영상 번호를 돌려준다
function youtube(u) {
  try {
    const l = new URL(u), h = l.hostname.replace(/^(www|m|music)\./, '');
    const id = h === 'youtu.be' ? l.pathname.slice(1, 12) : /^youtube(-nocookie)?\.com$/.test(h) ? (l.pathname === '/watch' ? l.searchParams.get('v') : (l.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/) || [])[1]) : null;
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}
const TEAMS = [[1, 2, 3], [4, 5, 6], [13, 12, 11], [10, 9, 8, 7]];   // 강의실 자리 배치: 1팀 윗줄, 2팀 윗줄, 1팀 아랫줄, 2팀 아랫줄
const thumb = p => p.replace('.jpg', '_t.jpg');
// 실명 글의 사진·영상은 회원 번호가 드러나지 않는 실명용 폴더에 올린다
let aliasDir = null;
const dirFor = async real => real ? (aliasDir ??= await run(sb.rpc('my_alias'))) : user.id;
// 다른 폴더에 있는 파일을 이 폴더로 옮겨 싣는다 (실명과 닉네임을 바꿀 때). 새 경로를 돌려준다
async function moveTo(bucket, path, dir, withThumb) {
  if (!path || path.startsWith(dir + '/')) return path;
  const to = `${dir}/${crypto.randomUUID()}${path.slice(path.lastIndexOf('.'))}`;
  for (const [a, b] of withThumb ? [[path, to], [thumb(path), thumb(to)]] : [[path, to]]) {
    const blob = await run(sb.storage.from(bucket).download(a));
    await run(sb.storage.from(bucket).upload(b, blob, { contentType: bucket === 'videos' ? blob.type : bucket === 'docs' ? 'application/pdf' : 'image/jpeg' }));
  }
  return to;
}
// 예전에 본인 폴더로 올린 내 실명 글의 파일을 실명용 폴더로 옮긴다 (한 번만 일어난다)
async function tidyMine() {
  try {
    const dir = await dirFor(true);
    for (const p of await run(sb.from('feed').select('id,images,video,poster').eq('mine', true).eq('real', true))) {
      if (![...p.images, p.video, p.poster].some(x => x && !x.startsWith(dir + '/'))) continue;
      const images = []; for (const i of p.images) images.push(await moveTo('posts', i, dir, true));
      const video = await moveTo('videos', p.video, dir), poster = await moveTo('posts', p.poster, dir);
      if (!(await run(sb.from('posts').update({ images, video, poster }).eq('id', p.id).select('id'))).length) continue;
      dropFiles(p.images.filter(i => !images.includes(i)));
      if (p.video && p.video !== video) sb.storage.from('videos').remove([p.video]).catch(() => {});
      if (p.poster && p.poster !== poster) sb.storage.from('posts').remove([p.poster]).catch(() => {});
    }
  } catch (e) { console.error(e); }
}
let mySeat = null, seatPics = new Map(), seatsReady = null, links = new Map();   // 자리는 닉네임과 연결하지 않는다
const urls = new Map();   // 사진 경로 → 서명된 주소
const isUrl = s => { try { return !!new URL(s); } catch { return false; } };
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function gate(title, text, { join = false, out = false } = {}) {
  $('gate').hidden = false; $('feed').hidden = $('view').hidden = $('mine').hidden = true;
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
  seatsReady = loadSeats(); route(); Push.sync(); askPush(); checkNews(); tidyMine(); await load(true);
  if (joined) {
    await seatsReady;
    $('fMsg').textContent = `반갑습니다. 닉네임은 '${me.nickname}'이고 마이페이지에서 바꿀 수 있습니다. ` + (mySeat ? `${mySeat}번 자리에 연결됐습니다. 테두리가 진한 모니터를 눌러 사진을 붙여넣어 보세요.` : '자리가 연결되지 않았으니 관리자에게 알려 주세요.');
  }
}

// 제목 자리에 나오는 응원 글귀. 폰에서 한 줄에 들어가도록 11자 이하로 쓴다
const CHEERS = [
  '개발 화이팅입니다!', '오늘도 수고했어요 :)', '에러도 실력입니다', '버그는 결국 잡힙니다', '배포는 용기입니다!', '커밋하고 쉬어요 :)',
  '저장은 하셨죠?', '물 한 잔 마셔요 :)', '우리 반 최고!', '오늘도 한 줄 더!', '스트레칭 한번 해요', '어제보다 나아졌어요',
  '어? 왜 되지?', '어? 왜 안 되지?', '제 컴에선 되는데요', '범인은 세미콜론!', '주석은 미래의 나에게', '일단 껐다 켜 봅시다',
  '돌아가면 건들지 마요', '금요일 배포 금지!', '버그 아니고 기능 :)', '콘솔은 알고 있다', '눈 깜빡이기! 지금!', '거북목 주의 :)',
  '커피는 연료입니다', '점심 메뉴가 더 어렵다', '내일의 나, 부탁해!', '오타 하나에 두 시간', 'AI도 가끔 헷갈려요', '복붙도 기술입니다 :)',
  '최종_진짜최종_v3', '변수명 짓다 하루 끝', '빨간 줄 = 관심 표현', '모르면 옆자리 찬스!', '에러야, 대화 좀 하자', '한 번에 되면 더 무섭다',
  '천재인가? 오타였다', '어제의 나, 왜 그랬니', '잠은 최고의 디버깅!', '구글링도 실력 :)', '척추 치료비 1700만원',
  '왜 되는지 모르겠음', '왜 안 되는지도 모름', '한 줄 고치고 세 줄 터짐', '될 때 커밋하세요!', '에러 메시지 정독 :)', 'print는 배신 안 해요', '그 버그, 어제의 나', '리팩토링은 내일의 나', '월요일엔 코드 금지', '컴파일 중... 커피 중', '손목도 쉬어야 해요', '모니터와 눈싸움 금지!', '백업했죠? 진짜죠?', '이게 왜 진짜 됨?', '스택오버플로 만세!', 'GPT도 모른대요', '로딩 중... 마음도', '집중력 충전 중 :)', '코드 리뷰는 사랑', 'git push 전 심호흡', '아, 띄어쓰기였네', '칼퇴가 최고의 성과!', '오늘 커밋 잔디 한 칸', '에러 0개? 수상한데', '작명이 제일 어려워요', '조금만 더! 거의 다 왔다', '간식 타임 선언합니다', '뻐근하면 기지개 한번!'
];
let cheerNow = '';
function cheer() {
  const l = CHEERS.filter(t => t !== cheerNow), next = l[Math.random() * l.length | 0];
  requestAnimationFrame(() => { if ($('feed').hidden) return; cheerNow = next; rewrite($('cheer'), next); });   // 목록이 보일 때만 바꾼다
}
function route() {
  const q = new URLSearchParams(location.search);
  $('mine').hidden = true; cheer();
  if (q.has('me')) showMe(); else if (q.has('mine')) showMine(); else show(+q.get('p') || null);
}
const go = (key, v) => { history.pushState({ in: true }, '', `?${key}=${v}`); route(); };
const back = () => history.state?.in ? history.back() : home();
const backButton = () => iconBtn('back', '뒤로', back, { style: 'margin-left:-11px' });
async function showMe() {
  openId = 'me'; $('feed').hidden = $('view').hidden = true; $('mine').hidden = false; scrollTo(0, 0);
  $('who').textContent = me.nickname; $('mMsg').textContent = ''; drawPush(); $('mAdmin').hidden = !me.is_admin;
  // 내 자리에 연결된 노션. 자리가 없는 사람(명단 밖)에게는 보이지 않는다
  $('mNotion').hidden = $('mTeam').hidden = true;
  seatsReady?.then(() => { for (const [id, key] of [['mNotion', 'seat' + mySeat], ['mTeam', 'team' + team(mySeat)]]) { const u = mySeat !== null && links.get(key); $(id).hidden = !u; if (u) $(id).href = u; } });
  await seatsReady;
  const n = mySeat;
  $('mSeat').textContent = n ? `${team(n)}팀 ${n}번 자리 (나에게만 보입니다)` : '연결된 자리 없음';
}
const team = n => n <= 3 || n >= 11 ? 1 : 2;
function home() { history.replaceState(null, '', location.pathname); route(); }

// ── 자리별 갤러리 ──
async function loadSeats() {
  if (!links.size) try { links = new Map((await run(sb.from('class_links').select('kind,no,url'))).filter(l => /^https:\/\//.test(l.url)).map(l => [l.kind + l.no, l.url])); } catch { /* 링크 없이도 쓸 수 있다 */ }
  try {
    mySeat = await run(sb.rpc('my_seat'));
    const m = new Map();
    for (const p of await run(sb.from('seat_pics').select('id,seat,path').not('seat', 'is', null).order('id', { ascending: false }))) m.set(p.seat, [...(m.get(p.seat) || []), p]);
    seatPics = m;
    await signPaths([...m.values()].map(l => thumb(l[0].path))).catch(() => {});
  } catch { return; }   // 갤러리가 안 떠도 글은 볼 수 있다
  if (kind === 'know' && !$('feed').hidden) loadShares();   // 모니터에 올리거나 지우면 지식 공유에도 바로 반영
  drawSeats();
}
// 모니터 13대. 하나를 누르면 그 자리에서 커지고 나머지는 밀려난다. 다시 누르면 돌아간다
const outLink = (key, text, className) => el('a', { href: links.get(key), target: '_blank', rel: 'noopener noreferrer', className }, el('img', { src: '/icons/notion.png', alt: '', className: 'nt' }), text);
let peek = null, peekAt = 0, swiped = false;
function drawSeats() {
  const box = $('seats');
  if (!box.childElementCount) {
    for (const t of [1, 2]) box.append(links.has('team' + t) ? outLink('team' + t, `${t}팀 노션`, 'cap') : el('small', { textContent: t + '팀', className: 'cap' }));
    for (const n of TEAMS.flat()) {
      const b = el('button', { className: 'pc', onclick: () => { if (swiped) { swiped = false; return; } setPeek(peek === n ? null : n); } }, el('span', { className: 'scr' }), el('span', { className: 'std' }));
      let x0 = 0;
      b.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; swiped = false; }, { passive: true });
      b.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - x0; if (peek === n && Math.abs(dx) > 40) { swiped = true; turn(dx < 0 ? 1 : -1); setTimeout(() => { swiped = false; }, 400); } });
      b.dataset.n = n; box.append(b);
    }
    // PC에서만: 화면 캡처해서 붙여넣는 방법 안내
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) box.append(el('p', { className: 'note tip', innerHTML: '<kbd>윈도우</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd>로 화면을 캡처한 뒤, 이 화면에서 <kbd>Ctrl</kbd> + <kbd>V</kbd>를 누르면 내 모니터에 올라갑니다.' }));
    box.append(el('div', { className: 'bar' }));
    let lastW = 0;   // 폭이 바뀔 때만 다시 배치한다. 높이는 모니터가 움직이는 동안 계속 변하므로 무시
    new ResizeObserver(() => { if (box.clientWidth === lastW) return; lastW = box.clientWidth; box.classList.add('still'); place(); box.offsetWidth; box.classList.remove('still'); }).observe(box);
  }
  for (const n of TEAMS.flat()) paint(n);
  place(); bar();
}
addEventListener('resize', () => { if ($('seats').childElementCount) place(); });
function paint(n) {
  const b = document.querySelector(`.pc[data-n="${n}"]`), l = seatPics.get(n) || [], big = peek === n, p = l[big ? peekAt : 0];
  clearTimeout(closing.get(n)); closing.delete(n); b.classList.remove('closing');
  b.classList.toggle('on', !!p); b.classList.toggle('me', n === mySeat); b.classList.toggle('big', big);
  b.setAttribute('aria-expanded', big); b.setAttribute('aria-label', `${n}번 자리${n === mySeat ? ', 내 자리' : ''}, ${l.length ? `사진 ${l.length}장` : '사진 없음'}`);
  const kids = [], src = p && (urls.get(thumb(p.path)) || urls.get(p.path));
  if (src) kids.push(el('img', { src, alt: '' }));
  if (big && !p) kids.push(el('span', { className: 'off', textContent: n === mySeat ? '내 모니터입니다. 사진을 복사해서 붙여넣어 보세요.' : '꺼져 있는 모니터입니다.' }));
  kids.push(el('span', { className: 'no', textContent: n })); b.firstChild.replaceChildren(...kids);
  if (big && p) signPaths([p.path]).catch(() => {}).then(() => {   // 작은 사진을 먼저 보여주고 원본이 오면 바꾼다
    const full = urls.get(p.path); if (!full) return;
    const im = new Image(); im.onload = () => { const now = seatPics.get(n)?.[peekAt]; if (peek === n && now?.id === p.id) { const t = b.querySelector('img'); if (t) t.src = full; else b.firstChild.prepend(el('img', { src: full, alt: '' })); } }; im.src = full;
  });
}
function place() {
  const box = $('seats'), W = box.clientWidth; if (!W) return;
  // 강의실처럼 1팀 3칸, 통로, 2팀 4칸. 양옆 여백을 같게 둬서 전체가 가운데에 온다
  const g = 6, side = W * .03, aisle = W * .1, S = (W - side * 2 - aisle - g * 5) / 7, H = Math.max(40, S * .86), cap = 36, barH = 56, big = { w: W, h: Math.min(W * .64, Math.max(200, innerHeight - 370)) };
  const start = [side, side + 3 * S + 2 * g + aisle], x = (team, c) => start[team] + c * (S + g);
  let y = cap;
  const caps = box.querySelectorAll('.cap');
  caps[0].style.left = start[0] + (3 * S + 2 * g) / 2 + 'px'; caps[1].style.left = start[1] + (4 * S + 3 * g) / 2 + 'px';
  for (const r of [0, 1]) {
    const row = [0, 1].flatMap(t => TEAMS[r * 2 + t].map((n, c) => [n, x(t, c)])), hit = row.some(([n]) => n === peek);
    const put = (n, l, t, w, h) => Object.assign(box.querySelector(`.pc[data-n="${n}"]`).style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
    // 윗줄 모니터는 위에서 커지며 나머지를 아래로, 아랫줄 모니터는 아래에서 커진다
    const open = () => { put(peek, 0, y, big.w, big.h); y += big.h; box.lastChild.style.top = y + 'px'; y += barH; };
    if (hit && r === 0) open();
    if (row.length > (hit ? 1 : 0)) { for (const [n, left] of row) if (n !== peek) put(n, left, y, S, H); y += H + 6; }
    if (hit && r === 1) open();
  }
  const tip = box.querySelector('.tip');
  if (tip) { tip.style.top = y + 4 + 'px'; y += tip.offsetHeight + 10; }
  box.style.height = y + 'px';
}
function bar() {
  const b = $('seats').lastChild, l = seatPics.get(peek) || [], p = l[peekAt], mine = peek === mySeat && peek !== null;
  b.classList.toggle('show', peek !== null); b.inert = peek === null;
  if (peek === null) return;   // 내용은 남겨 두고 서서히 사라지게 한다
  b.replaceChildren();
  if (l.length > 1) b.append(iconBtn('prev', '이전 사진', () => turn(-1)), el('span', { textContent: `${peekAt + 1} / ${l.length}` }), iconBtn('next', '다음 사진', () => turn(1)));
  b.append(el('span', { style: 'flex:1' }));
  if (links.has('seat' + peek)) b.append(outLink('seat' + peek, '노션', 'ico link'));
  if (mine && navigator.clipboard?.read) b.append(labelBtn('paste', '붙여넣기', async () => {
    try { const f = await readClipboard(); f.length ? addSeatPics(f) : say('복사된 사진이 없습니다. 사진을 복사한 뒤 눌러 주세요.'); }
    catch { say('붙여넣기가 허용되지 않았습니다. 브라우저에서 클립보드 사용을 허용해 주세요.'); }
  }, { id: 'seatPaste' }));
  if (p && (mine || me.is_admin)) b.append(labelBtn('trash', '삭제', async () => {
    if (!await confirmBox('이 사진을 삭제할까요?', '삭제')) return;
    try { await dropFiles([p.path]); await run(sb.rpc('del_seat_pic', { pic: p.id })); say('사진을 삭제했습니다.'); } catch (e) { say(e.message); }
    peekAt = 0; seatsReady = loadSeats();
  }, { className: 'del' }));
  if (p) b.append(labelBtn('zoom', '확대', () => zoom(peek, p)));
}
const say = t => { $('fMsg').textContent = t; };
// 닫히는 모니터는 줄어드는 동안 보던 화면을 유지하고, 다 줄어든 뒤에 평소 모습으로 돌린다
const closing = new Map();
function shut(n) {
  const b = document.querySelector(`.pc[data-n="${n}"]`);
  b.classList.remove('big'); b.classList.add('closing'); b.setAttribute('aria-expanded', false);
  clearTimeout(closing.get(n));
  closing.set(n, setTimeout(() => { closing.delete(n); paint(n); }, 560));
}
function setPeek(n) {
  const old = peek; peek = n; peekAt = 0;
  $('seats').classList.toggle('calm', n === null);
  if (old !== null) shut(old);
  if (n !== null) paint(n);
  place(); bar();
}
function turn(d) { const l = seatPics.get(peek) || []; if (l.length < 2) return; peekAt = (peekAt + d + l.length) % l.length; paint(peek); bar(); }
async function zoom(n, p) {
  await signPaths([p.path]).catch(() => {});
  const d = el('dialog', { className: 'full', onclose: () => d.remove(), onclick: () => d.close() }, el('img', { src: urls.get(p.path) || '', alt: `${n}번 자리 사진` }));
  document.body.append(d); d.showModal();
}
let seatBusy = false;
async function addSeatPics(files) {
  if (seatBusy) return; seatBusy = true;
  let note = ''; say('올리는 중');
  try {
    for (const f of files.slice(0, 12)) {
      let big, small;
      try { big = await shrink(f); small = await shrink(big, 360); } catch { throw new Error('열 수 없는 사진입니다.'); }
      const path = `seat/${crypto.randomUUID()}.jpg`;   // 경로에 사용자 id를 넣지 않는다
      await run(sb.storage.from('posts').upload(path, big, { contentType: 'image/jpeg' }));
      await run(sb.storage.from('posts').upload(thumb(path), small, { contentType: 'image/jpeg' }));
      let res; try { res = await run(sb.rpc('add_seat_pic', { file: path })); } catch (e) { dropFiles([path]); throw e; }
      if (res !== 'ok') { dropFiles([path]); throw new Error(res === 'full' ? '12장까지 올릴 수 있습니다. 먼저 사진을 지워 주세요.' : '연결된 자리가 없습니다. 관리자에게 알려 주세요.'); }
      note = '내 모니터에 사진을 올렸습니다.';
    }
  } catch (e) { note = e.message; }
  peekAt = 0; await (seatsReady = loadSeats()); say(note); seatBusy = false;
}
async function readClipboard() {
  const files = [];
  for (const it of await navigator.clipboard.read()) { const t = it.types.find(t => t.startsWith('image/')); if (t) files.push(await it.getType(t)); }
  return files;
}

// ── 목록 ──
const sign = list => signPaths(list.flatMap(p => p.poster ? [...p.images, p.poster] : p.images));
async function signPaths(paths) {
  const need = paths.filter(i => !urls.has(i));
  if (!need.length) return;
  for (const s of await run(sb.storage.from('posts').createSignedUrls(need, 86400))) if (s.signedUrl) urls.set(s.path, s.signedUrl);
}
function meta(p) {
  const m = el('div', { className: 'meta' }, el('span', { className: 'kind ' + p.kind, textContent: KIND[p.kind] }), el('span', { textContent: p.name }), el('span', { textContent: when(p.created_at) }));
  if (p.closes_on) m.append(el('span', { textContent: p.closes_on < today() ? '마감됨' : p.closes_on === today() ? '오늘 마감' : `${+p.closes_on.slice(5, 7)}월 ${+p.closes_on.slice(8)}일 마감` }));
  return m;
}
function card(p) {
  const b = el('button', { className: 'post', onclick: () => go('p', p.id) });
  // 위쪽 그림: 사진 → 영상 첫 장면 → 유튜브 미리보기 순서로 고른다
  const y = p.link && youtube(p.link), pic = p.images[0] && urls.get(p.images[0]);
  if (pic) b.append(el('img', { src: pic, alt: '', loading: 'lazy' }));
  else if (p.video) b.append(el('span', { className: 'ban' }, ...(urls.has(p.poster) ? [el('img', { src: urls.get(p.poster), alt: '', loading: 'lazy' })] : [])));
  else if (y) b.append(el('span', { className: 'ban' }, el('img', { src: `https://i.ytimg.com/vi/${y}/hqdefault.jpg`, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' })));
  const n = p.comments || 0, m = meta(p);
  if (n) m.append(el('span', { textContent: `댓글 ${n}` }));
  if (p.pdf) m.append(el('span', { className: 'pdf', textContent: 'PDF' }));
  const box = el('div', { className: 'in' }, m, el('h2', { textContent: p.title }));
  if (p.body) box.append(el('p', { textContent: p.body }));
  b.append(box); return b;
}
const draw = () => $('list').replaceChildren(...(kind === 'know' ? shares.map(shareCard) : posts.map(card)));
// ── 지식 공유: 모니터에 올린 화면이 올린 사람 이름으로 자동으로 모인다 ──
let shares = [];
function shareCard(p) {
  const b = el('button', { className: 'post', onclick: () => {
    const d = el('dialog', { className: 'full', onclose: () => d.remove(), onclick: () => d.close() }, el('img', { src: urls.get(p.path) || '', alt: `${p.name}님이 공유한 화면` }));
    document.body.append(d); d.showModal();
  } });
  b.setAttribute('aria-label', `${p.name}님이 공유한 화면 크게 보기`);
  if (urls.has(p.path)) b.append(el('img', { src: urls.get(p.path), alt: '', loading: 'lazy' }));
  b.append(el('div', { className: 'in' }, el('div', { className: 'meta' }, el('span', { className: 'kind know', textContent: '지식 공유' }), el('span', { textContent: p.name }), el('span', { textContent: when(p.at) }))));
  return b;
}
async function loadShares() {
  const my = ++seq; $('more').hidden = true; $('fresh').hidden = true;
  try {
    const got = await run(sb.rpc('seat_feed')); await signPaths(got.map(p => p.path)).catch(() => {});
    if (my !== seq || kind !== 'know') return;
    const same = JSON.stringify(got) === JSON.stringify(shares); shares = got; if (!same || !$('list').childElementCount) draw();
    $('fMsg').textContent = shares.length ? '' : '아직 공유된 화면이 없습니다. 내 모니터에 스크린샷을 붙여넣으면 여기에 본인 이름으로 올라옵니다.';
  } catch (e) { if (my === seq) $('fMsg').textContent = e.message; }
}
// 마이페이지의 내 게시글. 오래된 글까지 이어서 불러온다
async function showMine() {
  openId = 'mine'; $('feed').hidden = true; $('view').hidden = false; scrollTo(0, 0);
  const msg = el('p', { className: 'msg', textContent: '불러오는 중' }), list = el('div'), more = el('button', { className: 'b line', textContent: '더 보기', hidden: true, style: 'width:100%', onclick: () => next() });
  msg.setAttribute('role', 'status');
  $('view').replaceChildren(backButton(), el('h1', { textContent: '내 게시글' }), msg, list, more);
  let last = null;
  const next = async () => {
    more.disabled = true;
    try {
      let q = sb.from('feed').select(COLS).eq('mine', true).order('id', { ascending: false }).limit(PAGE);
      if (last) q = q.lt('id', last);
      const got = await run(q); await sign(got).catch(() => {});
      list.append(...got.map(card)); last = got.at(-1)?.id ?? last;
      more.hidden = got.length < PAGE; msg.textContent = list.childElementCount ? '' : '아직 올린 글이 없습니다.';
    } catch (e) { msg.textContent = e.message; }
    more.disabled = false;
  };
  await next();
}
async function load(reset) {
  if (kind === 'know') return loadShares();
  const my = ++seq, from = reset ? null : posts.at(-1)?.id;
  if (reset) { waiting = null; $('fresh').hidden = true; }
  $('more').hidden = true; if (reset && !posts.length) $('fMsg').textContent = '불러오는 중';
  try {
    let q = sb.from('feed').select(COLS).order('id', { ascending: false }).limit(PAGE);
    if (kind) q = q.eq('kind', kind);
    if (from) q = q.lt('id', from);
    const got = await run(q); await sign(got).catch(() => {});
    if (my !== seq) return;   // 그사이 다른 탭을 눌렀으면 버린다
    posts = reset ? got : [...posts, ...got];
    draw(); $('more').hidden = got.length < PAGE;
    $('fMsg').textContent = posts.length ? '' : '아직 글이 없습니다. 첫 글을 올려 보세요.';
  } catch (e) { if (my === seq) $('fMsg').textContent = e.message; }
}

// ── 자동 새로고침: 1분마다, 그리고 다른 창에 있다가 돌아왔을 때 ──
let polling = false, waiting = null;
const sig = l => JSON.stringify(l.map(p => [p.id, p.updated_at, p.comments || 0, p.name]));
function apply(next) { posts = next; waiting = null; $('fresh').hidden = true; draw(); $('fMsg').textContent = posts.length ? '' : '아직 글이 없습니다. 첫 글을 올려 보세요.'; }
async function refresh() {
  if (polling || !me || me.banned || $('feed').hidden || document.hidden || document.querySelector('dialog[open]')) return;
  polling = true; const my = seq;
  try {
    if (peek === null) loadSeats();   // 모니터를 보고 있을 때는 건드리지 않는다
    if (kind === 'know') return void await loadShares();
    let q = sb.from('feed').select(COLS).order('id', { ascending: false }).limit(PAGE);
    if (kind) q = q.eq('kind', kind);
    const got = await run(q); await sign(got).catch(() => {});
    if (my !== seq || $('feed').hidden) return;   // 그사이 직접 불러왔으면 버린다
    const low = got.at(-1)?.id ?? Infinity, base = waiting || posts;
    if (sig(got) === sig(base.filter(p => p.id >= low))) return;
    const next = [...got, ...base.filter(p => p.id < low)];
    if (next.length === got.length) $('more').hidden = got.length < PAGE;   // 아직 첫 쪽만 본 경우
    const isNew = got[0] && (!posts[0] || got[0].id > posts[0].id);
    // 아래쪽을 읽는 중에 새 글이 오면 화면이 밀리지 않게 알려만 준다
    if (isNew && scrollY > 400) { waiting = next; $('fresh').hidden = false; } else apply(next);
  } catch { /* 다음 차례에 다시 한다 */ } finally { polling = false; }
}
const tick = () => { checkNews(); refresh(); };
setInterval(tick, 60000);
document.addEventListener('visibilitychange', tick); addEventListener('focus', tick);

// ── 알림 종: 마지막으로 확인한 뒤 올라온 남의 글. 관리자에게는 새 의견과 버그 제보도 ──
let news = [], notes = [], newsBusy = false;
const ntRead = v => { try { return v === undefined ? JSON.parse(localStorage.getItem('ntRead')) || [] : localStorage.setItem('ntRead', JSON.stringify(v.slice(-50))); } catch { return []; } };
const mark = (k, v) => { try { const key = `${k}:${user.id}`; return v === undefined ? +localStorage.getItem(key) || 0 : localStorage.setItem(key, v); } catch { return 0; } };
async function checkNews() {
  if (newsBusy || !me || me.banned || document.hidden) return;
  newsBusy = true;
  try {
    const got = [];
    const top = (await run(sb.from('posts').select('id').order('id', { ascending: false }).limit(1)))[0]?.id || 0;
    if (!mark('seenPost')) mark('seenPost', top || -1);   // 처음에는 지금까지의 글을 본 것으로 친다
    else if (top > mark('seenPost')) for (const p of await run(sb.from('feed').select('id,mine,kind,title,created_at,name').gt('id', mark('seenPost')).order('id', { ascending: false }).limit(30)))
      if (!p.mine) got.push({ at: p.created_at, post: p.id, title: p.title, sub: `${KIND[p.kind]}, ${p.name}` });
    if (me.is_admin) {
      // 의견은 관리자만 읽을 수 있어서 관리자용 조회를 쓴다
      const fb = await run(sb.rpc('admin_feedback')), fTop = Math.max(0, ...fb.map(f => f.id));
      if (!mark('seenFb')) mark('seenFb', fTop || -1);
      else for (const f of fb.filter(f => f.id > mark('seenFb')).slice(0, 30))
        got.push({ at: f.created_at, fb: f.id, title: f.body, sub: f.type === '버그' ? '버그 제보' : `의견 (${f.type})` });
    }
    news = got.sort((a, b) => b.at < a.at ? -1 : 1);
    // 공지: 보이는 동안은 알림 목록 맨 위에 있고, 안 읽은 것만 숫자에 넣는다 (읽음 표시는 시간표 첫 화면과 함께 쓴다)
    notes = await run(sb.rpc('notices_now')).catch(() => notes);
    const n = news.length + notes.filter(x => !ntRead().includes(x.id)).length;
    $('bellN').hidden = !n; $('bellN').textContent = n > 9 ? '9+' : n;
    $('bell').setAttribute('aria-label', n ? `알림, 새 소식 ${n}개` : '알림');
  } catch { /* 다음 차례에 다시 한다 */ } finally { newsBusy = false; }
}
$('bell').onclick = () => {
  const list = el('div', { className: 'news' }, ...news.map(n => el('button', { type: 'button', onclick: () => { d.close(); n.post ? go('p', n.post) : (location.href = '/admin'); } }, el('span', { textContent: n.title.length > 60 ? n.title.slice(0, 60) + '…' : n.title }), el('small', { textContent: `${n.sub}, ${when(n.at)}` }))));
  const fmt = t => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const pinned = notes.map(n => el('div', { className: 'ntc' }, el('b', {}, el('i', { textContent: '공지' }), n.title), ...(n.body ? [el('p', { textContent: n.body })] : []),
    el('small', { textContent: `${n.due_on ? n.due_on.slice(5).replace('-', '/') + '까지 · ' : ''}알림 ${fmt(n.alarm_at)}` })));
  const d = el('dialog', { onclose: () => d.remove() }, el('div', { className: 'top' }, el('h2', { textContent: '알림' }), iconBtn('x', '닫기', () => d.close())),
    ...pinned, news.length ? list : notes.length ? '' : el('p', { className: 'empty', style: 'padding:28px 0', textContent: '새 소식이 없습니다.' }),
    el('p', { className: 'note', style: 'margin-top:12px', textContent: '앱을 닫아 둬도 받으려면 마이페이지에서 새 글 알림을 켜 주세요.' }));
  document.body.append(d); d.showModal();
  // 열어 봤으면 읽은 것으로 친다
  const p = Math.max(0, ...news.filter(n => n.post).map(n => n.post)), f = Math.max(0, ...news.filter(n => n.fb).map(n => n.fb));
  if (p) mark('seenPost', p); if (f) mark('seenFb', f);
  if (notes.length) ntRead([...new Set([...ntRead(), ...notes.map(n => n.id)])]);
  $('bellN').hidden = true; $('bell').setAttribute('aria-label', '알림');
};
$('fresh').onclick = () => { if (waiting) apply(waiting); scrollTo({ top: 0, behavior: 'smooth' }); };

// ── 글 보기 ──
async function show(id) {
  openId = id; $('feed').hidden = !!id; $('view').hidden = !id; scrollTo(0, 0);
  if (!id) return;
  const backBtn = backButton();
  const msg = el('p', { className: 'msg', textContent: '불러오는 중' }); msg.setAttribute('role', 'status');
  $('view').replaceChildren(backBtn, msg);
  try {
    const p = await run(sb.from('feed').select(COLS).eq('id', id).maybeSingle());
    if (openId !== id) return;
    if (!p) { msg.textContent = '삭제되었거나 없는 글입니다.'; return; }
    await sign([p]).catch(() => {});
    const cs = await run(sb.from('comments').select('id,author,body,created_at,profiles!comments_author_fkey(nickname)').eq('post_id', id).order('id').limit(200));
    if (openId !== id) return;
    msg.textContent = '';
    const kids = [backBtn, meta(p), el('h1', { textContent: p.title })];
    if (p.body) kids.push(el('p', { className: 'body', textContent: p.body }));
    if (p.video) {
      const [s] = await run(sb.storage.from('videos').createSignedUrls([p.video], 86400)).catch(() => []);
      if (s?.signedUrl) kids.push(el('video', { src: s.signedUrl, controls: true, playsInline: true, preload: 'metadata', poster: urls.get(p.poster) || '' }));
    }
    for (const i of p.images) if (urls.has(i)) kids.push(el('img', { src: urls.get(i), alt: '첨부 사진' }));
    if (p.pdf) {   // PDF: 새 탭에서 열기와 원래 이름으로 내려받기
      const st = sb.storage.from('docs'), [open, down] = await Promise.all([st.createSignedUrl(p.pdf, 3600), st.createSignedUrl(p.pdf, 3600, { download: p.pdf_name || true })]);
      if (open.data?.signedUrl && down.data?.signedUrl) kids.push(el('div', { className: 'doc' }, icon('doc'), el('b', { textContent: p.pdf_name || 'PDF' }),
        el('a', { className: 'b line', href: open.data.signedUrl, target: '_blank', rel: 'noopener noreferrer', textContent: '열기' }),
        el('a', { className: 'b', href: down.data.signedUrl, download: p.pdf_name || '', textContent: '다운로드' })));
    }
    const y = p.link && youtube(p.link);
    if (y) kids.push(el('iframe', { className: 'yt', src: `https://www.youtube-nocookie.com/embed/${y}`, title: '유튜브 영상', allow: 'encrypted-media; picture-in-picture; fullscreen', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin', loading: 'lazy' }));
    if (p.link && /^https?:\/\//i.test(p.link)) {
      let host = p.link; try { host = new URL(p.link).host; } catch {}
      kids.push(el('a', { className: 'b go', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, p.kind === 'ask' ? '참여하러 가기' : '링크 열기', el('small', { textContent: host })));
    }
    const mine = p.mine, tools = el('div', { className: 'tools' });
    if (mine) tools.append(labelBtn('pen', '수정', () => compose(p)));
    if (mine || me.is_admin) tools.append(labelBtn('trash', '삭제', () => removePost(p, msg), { className: 'del' }));
    kids.push(tools, msg, el('h2', { textContent: `댓글 ${cs.length}` }));
    for (const c of cs) {
      const m = el('div', { className: 'meta' }, el('span', { textContent: `${c.profiles.nickname}, ${when(c.created_at)}` }));
      if (c.author === user.id || me.is_admin) m.append(iconBtn('trash', '댓글 삭제', async () => {
        if (!await confirmBox('댓글을 삭제할까요?', '삭제')) return;
        try { await run(sb.from('comments').delete().eq('id', c.id)); show(id); load(true); } catch (e) { msg.textContent = e.message; }
      }));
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
const dropFiles = list => list.length ? sb.storage.from('posts').remove(list.flatMap(p => [p, thumb(p)])).catch(() => {}) : null;
const dropDoc = path => path ? sb.storage.from('docs').remove([path]).catch(() => {}) : null;
const dropVideo = p => { if (p?.video) sb.storage.from('videos').remove([p.video]).catch(() => {}); if (p?.poster) sb.storage.from('posts').remove([p.poster]).catch(() => {}); };
async function removePost(p, msg) {
  if (!await confirmBox('글과 댓글, 첨부 파일을 모두 삭제할까요?', '삭제')) return;
  try {
    await run(sb.from('posts').delete().eq('id', p.id)); await dropFiles(p.images); dropVideo(p); dropDoc(p.pdf);
    home(); load(true);
  } catch (e) { msg.textContent = e.message; }
}

// ── 글쓰기 ──
function thumbs() {
  document.querySelectorAll('#thumbs>div:not(#pick)').forEach(x => x.remove());
  pics.forEach(p => $('pick').before(el('div', {}, el('img', { src: p.src, alt: '' }), el('button', { type: 'button', className: 'x', onclick: () => { pics = pics.filter(q => q !== p); thumbs(); } , title: '빼기', ariaLabel: '사진 빼기' }, icon('x')))));
  if (vid) $('pick').before(el('div', { className: 'vt' }, ...(vid.src || urls.get(vid.poster) ? [el('img', { src: vid.src || urls.get(vid.poster), alt: '' })] : []), el('button', { type: 'button', className: 'x', onclick: () => { vid = null; thumbs(); }, title: '빼기', ariaLabel: '영상 빼기' }, icon('x'))));
  if (doc) $('pick').before(el('div', { className: 'dt' }, el('b', { textContent: 'PDF' }), el('span', { textContent: doc.name }), el('button', { type: 'button', className: 'x', onclick: () => { doc = null; thumbs(); }, title: '빼기', ariaLabel: 'PDF 빼기' }, icon('x'))));
  $('pick').hidden = pics.length >= 4 && !!vid && !!doc; $('paste').hidden = pics.length >= 4 || !navigator.clipboard?.read || PC;   // PC에서는 Ctrl+V로 붙여넣는다
}
// 만든 것과 참여 요청은 실명이 기본, 자유는 닉네임이 기본이다. 직접 바꾼 뒤에는 건드리지 않는다
let realTouched = false;
const syncKind = () => {
  const k = new FormData($('pform')).get('kind'); $('closeL').hidden = k !== 'ask';
  if (!realTouched) $('real').checked = k !== 'free';
  $('realN').textContent = k === 'free' ? '(자유는 닉네임이 기본)' : '(끄면 닉네임으로 올라갑니다)';
};
$('real').onchange = () => { realTouched = true; };
function compose(p) {
  if (p || editing) {   // 새 글은 쓰다 닫아도 내용이 남아 있다
    $('pform').reset(); pics = []; vid = p?.video ? { path: p.video, poster: p.poster } : null; doc = p?.pdf ? { path: p.pdf, name: p.pdf_name } : null; realTouched = !!p;
    if (p) {
      document.querySelector(`[name=kind][value=${p.kind}]`).checked = true;
      $('title').value = p.title; $('body').value = p.body; $('link').value = p.link || ''; $('closes').value = p.closes_on || ''; $('real').checked = !!p.real;
      pics = p.images.map(path => ({ path, src: urls.get(path) || '' }));
    }
  }
  editing = p || null; $('pT').textContent = p ? '글 수정' : '글쓰기'; $('pGo').textContent = p ? '저장' : '올리기'; $('pMsg').textContent = '';
  syncKind(); thumbs(); $('pdlg').showModal();
}
// 긴 변 1600px JPEG로 다시 그린다. 용량이 줄고 사진 속 위치 정보(EXIF)도 사라진다
async function shrink(file, max = 1600) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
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
    try { const blob = await shrink(f), small = await shrink(blob, 360); pics.push({ blob, small, src: URL.createObjectURL(blob) }); }
    catch { $('pMsg').textContent = '열 수 없는 사진이 있습니다. JPG나 PNG로 올려 주세요.'; }
  }
  thumbs();
}
// 영상의 첫 장면을 사진으로 뽑는다. 브라우저가 못 여는 형식이면 그림 없이 올린다
async function firstFrame(file) {
  const src = URL.createObjectURL(file), v = el('video', { muted: true, playsInline: true, preload: 'auto', src });
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 8000); });
    v.currentTime = Math.min(.5, (v.duration || 1) / 2);
    await new Promise((ok, no) => { v.onseeked = ok; setTimeout(no, 8000); });
    const k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight)), c = el('canvas', { width: Math.round(v.videoWidth * k), height: Math.round(v.videoHeight * k) });
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return await new Promise(f => c.toBlob(f, 'image/jpeg', .8));
  } catch { return null; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(src); }
}
async function addVideo(f) {
  if (vid) return $('pMsg').textContent = '영상은 1개만 올릴 수 있습니다.';
  if (!VIDEO_EXT[f.type]) return $('pMsg').textContent = '영상은 MP4, WebM, MOV 파일만 올릴 수 있습니다.';
  if (f.size > VIDEO_MAX) return $('pMsg').textContent = `영상은 30MB까지 올릴 수 있습니다. (이 파일은 ${Math.ceil(f.size / 1048576)}MB) 더 긴 영상은 유튜브에 올리고 링크를 넣어 주세요.`;
  $('pMsg').textContent = '';
  const poster = await firstFrame(f); vid = { file: f, poster, src: poster && URL.createObjectURL(poster) }; thumbs();
}
function addPdf(f) {
  if (doc) return $('pMsg').textContent = 'PDF는 1개만 올릴 수 있습니다.';
  if (f.size > PDF_MAX) return $('pMsg').textContent = `PDF는 15MB까지 올릴 수 있습니다. (이 파일은 ${Math.ceil(f.size / 1048576)}MB)`;
  $('pMsg').textContent = ''; doc = { file: f, name: f.name }; thumbs();
}
// 고르거나 끌어다 놓은 파일을 사진, 영상, PDF로 나눠 붙인다
async function addFiles(files) {
  const d = files.filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  const v = files.filter(f => f.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(f.name)), im = files.filter(f => !v.includes(f) && !d.includes(f));
  await addPics(im); if (v[0]) await addVideo(v[0]); if (d[0]) addPdf(d[0]);
}
const PC = matchMedia('(hover:hover) and (pointer:fine)').matches;
$('pHow').textContent = PC ? '눌러서 고르기 · 끌어다 놓기 · Ctrl+V' : '눌러서 고르기';
let dragN = 0;
for (const ev of ['dragenter', 'dragover', 'dragleave', 'drop']) $('pdlg').addEventListener(ev, e => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault(); dragN = ev === 'dragenter' ? dragN + 1 : ev === 'dragleave' ? dragN - 1 : ev === 'drop' ? 0 : dragN;
  $('pick').classList.toggle('over', dragN > 0);
  if (ev === 'drop') addFiles([...e.dataTransfer.files]);
});
$('file').onchange = e => { const files = [...e.target.files]; e.target.value = ''; addFiles(files); };
// 스크린샷 붙여넣기: Ctrl+V, 또는 폰에서는 붙여넣기 버튼
addEventListener('paste', e => {
  // 커뮤니티 목록 화면에서는 내 모니터를 열지 않아도 내 자리에 바로 올라간다
  const seat = !$('feed').hidden && mySeat !== null && !document.querySelector('dialog[open]');
  if (!$('pdlg').open && !seat) return;
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  // 엑셀처럼 글자와 그림이 함께 복사된 경우, 입력칸에서는 글자를 붙여넣는다
  if (!files.length || (e.target.closest?.('input,textarea') && e.clipboardData.getData('text/plain'))) return;
  e.preventDefault(); seat ? addSeatPics(files) : addPics(files);
});
$('paste').onclick = async () => {
  try {
    const files = await readClipboard();
    if (files.length) await addPics(files); else $('pMsg').textContent = '복사된 사진이 없습니다. 스크린샷을 복사한 뒤 눌러 주세요.';
  } catch { $('pMsg').textContent = '붙여넣기가 허용되지 않았습니다. 사진 추가로 올려 주세요.'; }
};
$('pform').onchange = syncKind;
$('pform').onsubmit = async e => {
  e.preventDefault();
  const k = new FormData($('pform')).get('kind');
  let link = $('link').value.trim();
  if (link && !/^[a-z][a-z0-9+.-]*:/i.test(link)) link = 'https://' + link;
  if (link && (!/^https?:\/\/[^\s]+$/i.test(link) || !isUrl(link))) return $('pMsg').textContent = '링크 주소를 확인해 주세요.';
  if (!$('title').value.trim()) return $('pMsg').textContent = '제목을 적어 주세요.';
  $('pGo').disabled = true; $('pMsg').textContent = '올리는 중';
  const added = []; let addedVideo = null, addedPdf = null;
  try {
    const images = [], dir = await dirFor($('real').checked);
    for (const p of pics) {
      let path = p.path;
      if (path && !path.startsWith(dir + '/')) { path = await moveTo('posts', path, dir, true); added.push(path); }
      if (!path) { path = `${dir}/${crypto.randomUUID()}.jpg`; await run(sb.storage.from('posts').upload(path, p.blob, { contentType: 'image/jpeg' })); added.push(path); await run(sb.storage.from('posts').upload(thumb(path), p.small, { contentType: 'image/jpeg' })); }
      images.push(path);
    }
    let video = vid?.path || null, poster = vid?.path ? vid.poster || null : null;
    if (video && !video.startsWith(dir + '/')) {
      $('pMsg').textContent = '영상을 옮기는 중입니다. 화면을 닫지 말아 주세요.';
      video = addedVideo = await moveTo('videos', video, dir);
      if (poster) { poster = await moveTo('posts', poster, dir); added.push(poster); }
    }
    if (vid?.file) {
      $('pMsg').textContent = '영상을 올리는 중입니다. 화면을 닫지 말아 주세요.';
      video = `${dir}/${crypto.randomUUID()}.${VIDEO_EXT[vid.file.type]}`;
      const up = await sb.storage.from('videos').upload(video, vid.file, { contentType: vid.file.type }).catch(error => ({ error }));
      if (up.error) { console.error(up.error); throw new Error(/row-level security|policy/i.test(up.error.message || '') ? '영상 저장 공간이 가득 찼습니다. 유튜브 링크로 올려 주세요.' : '영상을 올리지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); }
      addedVideo = video;
      if (vid.poster) { poster = `${dir}/${crypto.randomUUID()}.jpg`; await run(sb.storage.from('posts').upload(poster, vid.poster, { contentType: 'image/jpeg' })); added.push(poster); }
    }
    let pdf = doc?.path || null;
    if (pdf && !pdf.startsWith(dir + '/')) pdf = addedPdf = await moveTo('docs', pdf, dir);
    if (doc?.file) {
      $('pMsg').textContent = 'PDF를 올리는 중입니다. 화면을 닫지 말아 주세요.';
      pdf = `${dir}/${crypto.randomUUID()}.pdf`;
      const up = await sb.storage.from('docs').upload(pdf, doc.file, { contentType: 'application/pdf' }).catch(error => ({ error }));
      if (up.error) { console.error(up.error); throw new Error(/row-level security|policy/i.test(up.error.message || '') ? 'PDF 저장 공간이 가득 찼습니다. 링크로 올려 주세요.' : /mime|type/i.test(up.error.message || '') ? 'PDF 파일만 올릴 수 있습니다.' : 'PDF를 올리지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); }
      addedPdf = pdf;
    }
    const row = { pdf, pdf_name: pdf ? doc.name : null, video, poster, kind: k, title: $('title').value.trim(), body: $('body').value.trim(), link: link || null, images, closes_on: k === 'ask' && $('closes').value || null, real: $('real').checked };
    if (editing) {
      if (!(await run(sb.from('posts').update(row).eq('id', editing.id).select('id'))).length) throw new Error('이미 삭제된 글입니다.');
      dropFiles(editing.images.filter(i => !images.includes(i)));
      if (editing.video && editing.video !== video) dropVideo(editing);
      if (editing.pdf && editing.pdf !== pdf) dropDoc(editing.pdf);
    } else await run(sb.from('posts').insert(row));
    const id = editing?.id; editing = null; $('pform').reset(); pics = []; vid = null; doc = null; realTouched = false; $('pMsg').textContent = ''; $('pdlg').close();
    if (id) show(id); else if ($('feed').hidden) route(); load(true);
  } catch (err) { dropFiles(added); if (addedVideo) sb.storage.from('videos').remove([addedVideo]).catch(() => {}); dropDoc(addedPdf); $('pMsg').textContent = err.message; }
  $('pGo').disabled = false;
};

// ── 버튼 ──
const signOut = async to => { await Push.off().catch(() => {}); await sb.auth.signOut({ scope: 'local' }); location.href = to; };
$('out').onclick = () => signOut('/');
$('gOut').onclick = () => signOut('/community');
$('toMe').onclick = () => go('me', 1);
$('mBack').onclick = back;
// ── 새 글 알림 ──
const drawPush = async () => { $('mPush').setAttribute('aria-checked', await Push.isOn()); };
const saw = v => { try { return v ? localStorage.setItem('pushAsk', 'x') : localStorage.getItem('pushAsk'); } catch { return 'x'; } };
function askPush() { $('ask').hidden = !Push.ok || Notification.permission !== 'default' || !!saw(); }   // 처음 한 번만 묻는다
$('askX').onclick = () => { saw(1); $('ask').hidden = true; };
$('askOn').onclick = async () => {
  $('askOn').disabled = true;
  try { await Push.on(); $('fMsg').textContent = '새 글 알림을 켰습니다. 마이페이지에서 끌 수 있습니다.'; } catch (e) { $('fMsg').textContent = e.message; }
  $('askOn').disabled = false; saw(1); $('ask').hidden = true;
};
$('mPush').onclick = async () => {
  const on = $('mPush').getAttribute('aria-checked') === 'true'; $('mPush').disabled = true; $('mMsg').textContent = on ? '' : '켜는 중';
  try { await (on ? Push.off() : Push.on()); $('mMsg').textContent = on ? '새 글 알림을 껐습니다.' : '이 기기에서 새 글 알림을 켰습니다.'; saw(1); $('ask').hidden = true; } catch (e) { $('mMsg').textContent = e.message; }
  await drawPush(); $('mPush').disabled = false;
};
// ── 버그 제보: 고르기만 해도 보낼 수 있다 ──
const BUGS = ['화면이 깨지거나 겹쳐요', '버튼을 눌러도 반응이 없어요', '사진이 안 올라가요', '글이나 댓글이 안 올라가요', '시간이나 일정이 틀려요', '알림이 안 와요', '너무 느려요'];
$('mBug').onclick = () => {
  const text = el('textarea', { maxLength: 250, placeholder: '어디서 그랬는지 적어 주시면 더 빨리 고칩니다 (선택)' }); text.setAttribute('aria-label', '자세한 내용');
  const msg = el('p', { className: 'msg' }), ok = el('button', { className: 'b', textContent: '제보하기' }); msg.setAttribute('role', 'status');
  const list = el('div', { className: 'pick' }, ...[...BUGS, '직접 적기'].map(t => el('label', {}, el('input', { type: 'radio', name: 'bug', value: t, onchange: () => { msg.textContent = ''; if (t === '직접 적기') text.focus(); } }), t))); list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', '어떤 문제인가요');
  const d = el('dialog', { onclose: () => d.remove() }, el('div', { className: 'top' }, el('h2', { textContent: '버그 제보' }), iconBtn('x', '닫기', () => d.close())),
    el('form', { className: 'enter', onsubmit: async e => {
      e.preventDefault();
      const c = list.querySelector(':checked')?.value, own = !c || c === '직접 적기', more = text.value.trim();
      if (own && !more) { msg.textContent = c ? '어떤 문제인지 적어 주세요.' : '문제를 고르거나 적어 주세요.'; return; }
      ok.disabled = true; msg.textContent = '보내는 중';
      try { await run(sb.from('feedback').insert({ type: '버그', name: me.nickname, body: own ? more : more ? `${c}: ${more}` : c })); d.close(); $('mMsg').textContent = '제보했습니다. 고맙습니다!'; scrollTo(0, 0); }
      catch (err) { msg.textContent = err.message; ok.disabled = false; }
    } }, list, text, msg, ok));
  document.body.append(d); d.showModal();
};
$('mPosts').onclick = () => go('mine', 1);
$('cheer').onclick = cheer;
$('pwc').onclick = async () => { if (await changePassword()) { $('mMsg').textContent = '비밀번호를 바꿨습니다.'; scrollTo(0, 0); } };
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
        if (nick === null) msg.textContent = `'${r.nick}'(으)로 바꿨습니다.`; else { d.close(); $('mMsg').textContent = '닉네임을 바꿨습니다.'; }
      }
    } catch (e) { msg.textContent = e.message; }
    dice.disabled = ok.disabled = false;
  };
  const d = el('dialog', { onclose: () => d.remove() }, el('div', { className: 'top' }, el('h2', { textContent: '닉네임 변경' }), iconBtn('x', '닫기', () => d.close())),
    el('form', { className: 'enter', onsubmit: e => { e.preventDefault(); save(inp.value); } }, inp, msg, el('div', { className: 'two', style: 'margin-top:0' }, dice, ok)));
  dice.onclick = () => save(null); document.body.append(d); d.showModal();
};
$('leave').onclick = async () => {
  if (!await confirmBox('탈퇴하면 내 글, 댓글, 사진이 모두 삭제되고 되돌릴 수 없습니다. 탈퇴할까요?', '탈퇴')) return;
  try {
    const mine = await run(sb.from('feed').select('images,video,poster').eq('mine', true)); mine.forEach(dropVideo);
    await seatsReady; await dropFiles([...mine.flatMap(p => p.images), ...(seatPics.get(mySeat) || []).map(p => p.path)]); await run(sb.rpc('leave_class')); await signOut('/');
  } catch (e) { $('mMsg').textContent = e.message; scrollTo(0, 0); }
};
$('tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  kind = b.dataset.k; posts = []; shares = []; draw();
  document.querySelectorAll('#tabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); load(true);
};
$('more').onclick = () => load(false);
$('write').onclick = () => compose(null);
$('pX').onclick = () => $('pdlg').close();
addEventListener('popstate', () => { if (me && !me.banned) route(); });
if (sb) enterForm($('join'), start);
start();
