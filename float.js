// 다른 프로그램 위에도 항상 떠 있는 "남은 시간" 창 (Document Picture-in-Picture, 데스크톱 크롬·엣지)
// - 위쪽 주소 줄은 크롬이 강제로 붙이는 것이라 없앨 수 없다
// - 브라우저 규칙상 사용자가 클릭해야만 열린다. 스위치를 켜 두면 다음 방문 때 첫 클릭에 다시 띄운다
// - 이 탭을 닫으면 같이 닫힌다. 위치는 사용자가 옮긴 곳을 브라우저가 기억한다
(() => {
  if (!('documentPictureInPicture' in window) || top !== self || !(document.getElementById('nx') || document.querySelector('#feed nav'))) return;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V6.500A2.500 2.500 0 0 0 17.500 4h-11A2.500 2.500 0 0 0 4 6.500v9A2.500 2.500 0 0 0 6.500 18H10"/><rect x="13" y="14" width="8" height="6" rx="1.500"/></svg>';
  const add = (doc, css) => { const s = doc.createElement('style'); s.textContent = css; doc.head.append(s); };
  add(document, `.pop[aria-pressed=true]{color:var(--accent)!important;font-weight:700}`);
  const CSS = `*{box-sizing:border-box;margin:0}html,body{height:100%}
body{font-family:"Gowun Dodum","Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:#f3f5f6;color:#1b2527;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:0 4vw;padding:0 6vw;overflow:hidden;font-size:clamp(8px,min(4.1vw,17vh),30px);line-height:1.45;white-space:nowrap}
body.live{background:#294b46;color:#fff}
body.live.rest{background:#e4d8b4;color:#1b2527}
body.live::after{content:'';position:fixed;inset:0 auto 0 0;width:var(--p,0%);background:#f3f5f6;opacity:.36;pointer-events:none}
strong{display:block;font-size:2em;line-height:1.2;letter-spacing:-.03em}
.r{justify-self:end;display:grid;grid-template-columns:auto auto;gap:0 .6em}.r b{text-align:right}
body{cursor:pointer}
/* 화면을 찍을 때: 번쩍 하고, 아래에서 안내가 올라온다 */
#fx{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:2}
#fx.go{animation:flash .45s ease-out}
@keyframes flash{0%{opacity:.95}100%{opacity:0}}
body.snap #L,body.snap #R{animation:snap .4s cubic-bezier(.3,1.6,.5,1)}
@keyframes snap{0%{transform:scale(.9)}100%{transform:none}}
#st{position:fixed;left:0;right:0;bottom:0;z-index:3;display:flex;align-items:center;justify-content:center;gap:.8em;padding:.35em .8em;background:#12191a;color:#fff;font-size:.85em;transform:translateY(105%);transition:transform .25s ease-out}
#st.on{transform:none}
#st button{font:inherit;color:#f5df2e;background:none;border:0;padding:0 .2em;cursor:pointer;text-decoration:underline}`;

  // 메인에서는 다음 수업 네모 전체가 스위치이고, 커뮤니티에서는 위쪽 아이콘이 스위치다
  const nx = document.getElementById('nx'), page = nx ? null : document.querySelector('#feed nav');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'pop ' + (page ? 'ico' : 'hint'); btn.title = '켜 두면 다른 작업을 할 때도 남은 시간이 화면 위에 떠 있습니다';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* 저장이 막혀도 띄우기는 된다 */ } };
  const show = () => {
    const on = !!documentPictureInPicture.window;
    btn.setAttribute('aria-pressed', on); btn.innerHTML = ICON; btn.append('위젯');
  };
  show();

  function fill(d) {
    const n = Schedule.now(), u = n.upcoming, mk = (t, x) => Object.assign(d.createElement(t), { textContent: x });
    // 안내와 번쩍임(#st, #fx)을 건드리지 않게 왼쪽·오른쪽 칸의 내용만 바꾼다
    let left = d.getElementById('L'), right = d.getElementById('R');
    if (!left) { left = mk('div', ''); left.id = 'L'; right = mk('div', ''); right.id = 'R'; right.className = 'r'; const fx = mk('div', ''), st = mk('div', ''); fx.id = 'fx'; st.id = 'st'; st.setAttribute('role', 'status'); d.body.append(left, right, fx, st); }
    const rows = [];
    for (const [k, v] of n.live ? n.rows : u ? [['다음 수업', ''], [Schedule.label(u.date), Schedule.hm(u.s)]] : []) rows.push(mk('span', k), mk('b', v));
    left.replaceChildren(n.label, mk('strong', n.big)); right.replaceChildren(...rows);
    d.body.classList.toggle('live', n.live); d.body.classList.toggle('rest', n.live && n.rest); d.body.style.setProperty('--p', (n.part * 100).toFixed(1) + '%');
  }
  async function open() {
    let w; try { w = await documentPictureInPicture.requestWindow({ width: 340, height: 99, disallowReturnToOpener: true }); } catch (e) { console.error(e); return; }
    const d = w.document;
    for (const l of document.querySelectorAll('link[rel=stylesheet][href*=gowun]')) { const c = d.createElement('link'); c.rel = 'stylesheet'; c.crossOrigin = ''; c.href = l.href; d.head.append(c); }
    add(d, CSS); d.title = '지금 수업'; d.documentElement.lang = 'ko';
    const beat = () => { fill(d); set('widgetAlive', Date.now()); };
    beat(); set('widget', 'on'); show();
    d.body.title = '누르면 지금 화면을 찍어 내 모니터에 올립니다';
    d.body.addEventListener('click', e => { if (!e.target.closest('button')) shot(w); });
    const timer = w.setInterval(beat, 1000);   // 이 창의 시계를 써야 원래 탭이 가려져도 멈추지 않는다
    w.addEventListener('pagehide', () => {
      w.clearInterval(timer); set('widgetAlive', null); stopShare();
      // 창의 X나 스위치로 끈 경우에만 "끔"으로 기억한다. 다른 화면으로 이동하느라 닫힌 경우에는 "켬"을 남겨, 옮겨 간 화면에서 한 번 누르면 다시 켜지게 한다
      setTimeout(() => { if (!leaving && !documentPictureInPicture.window) set('widget', null); show(); }, 300);
    });
  }
  // ── 위젯을 누르면 지금 화면을 찍어 커뮤니티의 내 모니터에 올린다 ──
  // 처음 한 번만 어떤 화면을 찍을지 고르고, 위젯이 떠 있는 동안은 그 화면을 계속 쓴다
  let stream = null, shooting = false, mine = null;
  const stopShare = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const signedIn = () => { try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch { return false; } };
  async function db() {
    if (typeof sb !== 'undefined' && sb) return sb;   // 커뮤니티 화면에서는 이미 있는 연결을 쓴다
    if (!window.supabase) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/supabase-2.121.0.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    return mine ||= window.supabase.createClient(window.SUPABASE.url, window.SUPABASE.key, { auth: { flowType: 'pkce' } });
  }
  const call = async q => { const { data, error } = await q; if (error) throw error; return data; };
  const jpeg = (src, max) => new Promise((ok, no) => {
    const k = Math.min(1, max / Math.max(src.width, src.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const next = q => c.toBlob(b => b && (b.size <= 2e6 || q <= .5) ? ok(b) : b ? next(q - .15) : no(new Error('empty')), 'image/jpeg', q); next(.8);
  });
  async function frame(w) {
    const track = stream.getVideoTracks()[0];
    if ('ImageCapture' in window) try { return await new ImageCapture(track).grabFrame(); } catch { /* 아래 방법으로 다시 */ }
    const v = document.createElement('video'); v.muted = true; v.srcObject = stream; await v.play();
    await new Promise(f => w.setTimeout(f, 200));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); v.srcObject = null; return c;
  }
  function tell(w, text, undo) {
    const st = w.document.getElementById('st'); if (!st) return;
    st.replaceChildren(text); if (undo) { const b = w.document.createElement('button'); b.type = 'button'; b.textContent = '취소'; b.onclick = undo; st.append(b); }
    st.classList.add('on'); w.clearTimeout(st.t); st.t = w.setTimeout(() => st.classList.remove('on'), undo ? 6000 : 3200);
  }
  async function shot(w) {
    if (shooting) return;
    if (!signedIn()) return tell(w, '커뮤니티에 로그인하면 내 모니터에 올릴 수 있어요');
    shooting = true;
    const d = w.document, path = `seat/${crypto.randomUUID()}.jpg`, small = path.replace('.jpg', '_t.jpg');
    let c, up = [];
    try {
      const fresh = !stream;
      if (fresh) {
        try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: false }); }
        catch { tell(w, '화면을 골라야 찍을 수 있어요'); return; }
        stream.getVideoTracks()[0].addEventListener('ended', () => { stream = null; });
        await new Promise(f => w.setTimeout(f, 500));   // 화면 고르는 창이 사라질 때까지
      }
      const img = await frame(w);
      // 찰칵
      d.getElementById('fx').classList.remove('go'); d.body.classList.remove('snap'); void d.body.offsetWidth; d.getElementById('fx').classList.add('go'); d.body.classList.add('snap');
      tell(w, '올리는 중');
      const [big, thumb] = [await jpeg(img, 1600), await jpeg(img, 360)];
      c = await db();
      await call(c.storage.from('posts').upload(path, big, { contentType: 'image/jpeg' })); up.push(path);
      await call(c.storage.from('posts').upload(small, thumb, { contentType: 'image/jpeg' })); up.push(small);
      const res = await call(c.rpc('add_seat_pic', { file: path }));
      if (res !== 'ok') throw new Error(res === 'full' ? '12장이 꽉 찼어요. 모니터에서 사진을 지워 주세요' : '연결된 자리가 없어요');
      up = [];
      const refresh = () => { if (typeof loadSeats === 'function') loadSeats(); };
      refresh();
      tell(w, '내 모니터에 올렸어요', async () => {
        tell(w, '취소하는 중');
        try {
          const [row] = await call(c.from('seat_pics').select('id').eq('path', path));
          await call(c.rpc('del_seat_pic', { pic: row.id })); await c.storage.from('posts').remove([path, small]);
          refresh(); tell(w, '취소했어요');
        } catch { tell(w, '취소하지 못했어요. 모니터에서 지워 주세요'); }
      });
    } catch (e) {
      console.error(e); if (c && up.length) c.storage.from('posts').remove(up).catch(() => {});
      tell(w, /꽉 찼|자리가 없/.test(e.message) ? e.message : '올리지 못했어요. 로그인과 연결을 확인해 주세요');
    } finally { shooting = false; }
  }
  let leaving = false;   // 이 화면을 떠나는 중인지
  addEventListener('beforeunload', () => { leaving = true; }); addEventListener('pageshow', () => { leaving = false; });
  document.addEventListener('click', e => { const a = e.target.closest?.('a[href]'); if (a && !a.target && !e.defaultPrevented) { leaving = true; setTimeout(() => { leaving = false; }, 1500); } }, true);
  addEventListener('pagehide', () => { leaving = true; stopShare(); if (documentPictureInPicture.window) set('widgetAlive', null); });
  // 이 기능이 있는 브라우저는 데스크톱뿐이라, 창을 좁게 줄여 놓았어도 켜고 끌 수 있다
  const toggle = () => { documentPictureInPicture.window ? documentPictureInPicture.window.close() : open(); };
  (nx || btn).addEventListener('click', toggle);
  // 켜 둔 사람이 다시 들어오면 첫 클릭에 띄운다 (다른 탭이 이미 띄우고 있으면 건너뛴다)
  if (get('widget') === 'on') document.addEventListener('click', function first(e) {
    if (e.target.closest?.('a[href]') || Date.now() - (+get('widgetAlive') || 0) < 5000) return;
    document.removeEventListener('click', first);
    if ((nx || btn).contains(e.target) || documentPictureInPicture.window || get('widget') !== 'on') return;
    open();
  });
  if (page) { const bell = page.querySelector('#bell'); bell ? bell.after(btn) : page.prepend(btn); }   // 메인에서는 안내 문구 없이 네모를 누르면 켜지고 꺼진다
  // 창을 띄운 채 다른 화면으로 가면 창이 닫히므로, 그동안은 새 탭에서 연다
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="/"]');
    if (a && documentPictureInPicture.window && !a.target) { e.preventDefault(); window.open(a.href, '_blank'); }
  });
})();
