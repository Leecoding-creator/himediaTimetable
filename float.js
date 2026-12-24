// 다른 프로그램 위에도 항상 떠 있는 "남은 시간" 창 (Document Picture-in-Picture, 데스크톱 크롬·엣지)
// - 위쪽 주소 줄은 크롬이 강제로 붙이는 것이라 없앨 수 없다
// - 브라우저 규칙상 사용자가 클릭해야만 열린다. 스위치를 켜 두면 다음 방문 때 첫 클릭에 다시 띄운다
// - 이 탭을 닫으면 같이 닫힌다. 위치는 사용자가 옮긴 곳을 브라우저가 기억한다
(() => {
  if (!('documentPictureInPicture' in window) || top !== self || !(document.getElementById('nx') || document.querySelector('#feed nav'))) return;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V6.500A2.500 2.500 0 0 0 17.500 4h-11A2.500 2.500 0 0 0 4 6.500v9A2.500 2.500 0 0 0 6.500 18H10"/><rect x="13" y="14" width="8" height="6" rx="1.500"/></svg>';
  const add = (doc, css) => { const s = doc.createElement('style'); s.textContent = css; doc.head.append(s); };
  add(document, `.pop{display:none!important}
@media(min-width:1000px){.pop.ico{display:inline-flex!important}.pop[aria-pressed=true]{color:var(--accent)!important;font-weight:700}
#nx{position:relative}
.pop.hint{display:inline-flex!important;position:absolute;left:0;right:0;bottom:26px;align-items:center;justify-content:center;gap:7px;border:0;background:none;padding:0;color:var(--sub);font:inherit;font-size:14px;cursor:pointer}
.pop.hint svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}}`);
  const CSS = `*{box-sizing:border-box;margin:0}html,body{height:100%}
body{font-family:"Gowun Dodum","Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:#f3f5f6;color:#1b2527;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:0 4vw;padding:0 6vw;overflow:hidden;font-size:clamp(8px,min(4.1vw,17vh),30px);line-height:1.45;white-space:nowrap}
body.live{background:#294b46;color:#fff}
strong{display:block;font-size:2em;line-height:1.2;letter-spacing:-.03em}
.r{justify-self:end;display:grid;grid-template-columns:auto auto;gap:0 .6em}.live .r{grid-template-columns:auto auto auto}.r b,.r i{text-align:right;font-style:normal}`;

  // 메인에서는 다음 수업 네모 전체가 스위치이고, 커뮤니티에서는 위쪽 아이콘이 스위치다
  const nx = document.getElementById('nx'), page = nx ? null : document.querySelector('#feed nav');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'pop ' + (page ? 'ico' : 'hint'); btn.title = '켜 두면 다른 작업을 할 때도 남은 시간이 화면 위에 떠 있습니다';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* 저장이 막혀도 띄우기는 된다 */ } };
  const show = () => {
    const on = !!documentPictureInPicture.window;
    btn.setAttribute('aria-pressed', on); btn.innerHTML = ICON; btn.append(page ? '위젯' : on ? '위젯 켜짐, 누르면 꺼집니다' : '누르면 위젯이 켜집니다');
  };
  show();

  function fill(d) {
    const n = Schedule.now(), u = n.upcoming, mk = (t, x) => Object.assign(d.createElement(t), { textContent: x });
    const left = mk('div', n.label), right = mk('div', ''); right.className = 'r';
    left.append(mk('strong', n.big));
    for (const [k, v, p] of n.live ? n.rows : u ? [['다음 수업', ''], [Schedule.label(u.date), Schedule.hm(u.s)]] : []) { right.append(mk('span', k), mk('b', v)); if (p) right.append(mk('i', p)); }
    d.body.className = n.live ? 'live' : ''; d.body.replaceChildren(left, right);
  }
  async function open() {
    let w; try { w = await documentPictureInPicture.requestWindow({ width: 340, height: 160, disallowReturnToOpener: true }); } catch (e) { console.error(e); return; }
    const d = w.document;
    for (const l of document.querySelectorAll('link[rel=stylesheet][href*=gowun]')) { const c = d.createElement('link'); c.rel = 'stylesheet'; c.crossOrigin = ''; c.href = l.href; d.head.append(c); }
    add(d, CSS); d.title = '지금 수업'; d.documentElement.lang = 'ko';
    const beat = () => { fill(d); set('widgetAlive', Date.now()); };
    beat(); set('widget', 'on'); show();
    const timer = w.setInterval(beat, 1000);   // 이 창의 시계를 써야 원래 탭이 가려져도 멈추지 않는다
    w.addEventListener('pagehide', () => {
      w.clearInterval(timer); set('widgetAlive', null);
      // 창의 X나 스위치로 끈 경우에만 "끔"으로 기억한다. 탭이 닫히거나 이동한 경우엔 이 줄이 실행되지 않아 "켬"이 남는다
      setTimeout(() => { if (!documentPictureInPicture.window) set('widget', null); show(); }, 300);
    });
  }
  addEventListener('pagehide', () => { if (documentPictureInPicture.window) set('widgetAlive', null); });
  // 폰 폭에서는 네모가 탱글하게 움직이기만 한다
  const toggle = () => { if (innerWidth < 1000) return; documentPictureInPicture.window ? documentPictureInPicture.window.close() : open(); };
  (nx || btn).addEventListener('click', toggle);
  // 켜 둔 사람이 다시 들어오면 첫 클릭에 띄운다 (다른 탭이 이미 띄우고 있으면 건너뛴다)
  if (get('widget') === 'on') document.addEventListener('click', function first(e) {
    if (e.target.closest?.('a[href]') || Date.now() - (+get('widgetAlive') || 0) < 5000) return;
    document.removeEventListener('click', first);
    if ((nx || btn).contains(e.target) || documentPictureInPicture.window || innerWidth < 1000 || get('widget') !== 'on') return;
    open();
  });
  page ? page.prepend(btn) : nx?.append(btn);
  // 창을 띄운 채 다른 화면으로 가면 창이 닫히므로, 그동안은 새 탭에서 연다
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="/"]');
    if (a && documentPictureInPicture.window && !a.target) { e.preventDefault(); window.open(a.href, '_blank'); }
  });
})();
