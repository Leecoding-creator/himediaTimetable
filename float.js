// 다른 프로그램 위에도 항상 떠 있는 "남은 시간" 창 (Document Picture-in-Picture, 데스크톱 크롬·엣지)
// 브라우저 규칙상 버튼을 눌러야만 열리고, 이 탭을 닫으면 같이 닫힌다. 위치는 사용자가 옮긴 곳을 브라우저가 기억한다
(() => {
  if (!('documentPictureInPicture' in window) || top !== self) return;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V6.500A2.500 2.500 0 0 0 17.500 4h-11A2.500 2.500 0 0 0 4 6.500v9A2.500 2.500 0 0 0 6.500 18H10"/><rect x="13" y="14" width="8" height="6" rx="1.500"/></svg>';
  const add = (doc, css) => { const s = doc.createElement('style'); s.textContent = css; doc.head.append(s); };
  add(document, `.pop{display:none!important}
@media(min-width:1000px){.pop.ico{display:inline-flex!important}
.pop.pill{display:inline-flex!important;position:fixed;top:20px;right:24px;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-size:15px;cursor:pointer}
.pop.pill svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}}`);
  const CSS = `*{box-sizing:border-box;margin:0}html,body{height:100%}
body{font-family:"Gowun Dodum","Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:#f3f5f6;color:#1b2527;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:0 4vw;padding:0 6vw;overflow:hidden;font-size:clamp(8px,min(4.1vw,17vh),30px);line-height:1.45;white-space:nowrap}
body.live{background:#294b46;color:#fff}
strong{display:block;font-size:2em;line-height:1.2;letter-spacing:-.03em}
.r{justify-self:end;display:grid;grid-template-columns:auto auto;gap:0 .6em}.r b{text-align:right}`;

  const page = document.getElementById('home') ? null : document.querySelector('#feed nav');   // 메인이면 오른쪽 위, 커뮤니티면 아이콘 줄
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'pop ' + (page ? 'ico' : 'pill'); btn.title = '다른 작업을 할 때도 남은 시간이 화면 위에 떠 있습니다';
  const name = on => { btn.innerHTML = ICON; btn.append(on ? '띄운 창 닫기' : page ? '띄우기' : '화면에 띄우기'); };
  name(false);

  function fill(d) {
    const n = Schedule.now(), u = n.upcoming, mk = (t, x) => Object.assign(d.createElement(t), { textContent: x });
    const left = mk('div', n.label), right = mk('div', ''); right.className = 'r';
    left.append(mk('strong', n.big));
    for (const [k, v] of n.live ? n.rows : u ? [['다음 수업', ''], [Schedule.label(u.date), Schedule.hm(u.s)]] : []) right.append(mk('span', k), mk('b', v));
    d.body.className = n.live ? 'live' : ''; d.body.replaceChildren(left, right);
  }
  btn.onclick = async () => {
    const open = documentPictureInPicture.window;
    if (open) return open.close();
    let w; try { w = await documentPictureInPicture.requestWindow({ width: 340, height: 160 }); } catch (e) { console.error(e); return; }
    const d = w.document;
    for (const l of document.querySelectorAll('link[rel=stylesheet][href*=gowun]')) { const c = d.createElement('link'); c.rel = 'stylesheet'; c.crossOrigin = ''; c.href = l.href; d.head.append(c); }
    add(d, CSS); d.title = '지금 수업'; d.documentElement.lang = 'ko';
    fill(d); name(true);
    const timer = w.setInterval(() => fill(d), 1000);   // 이 창의 시계를 써야 원래 탭이 가려져도 멈추지 않는다
    w.addEventListener('pagehide', () => { w.clearInterval(timer); name(false); });
  };
  page ? page.prepend(btn) : document.body.append(btn);
  // 창을 띄운 채 다른 화면으로 가면 창이 닫히므로, 그동안은 새 탭에서 연다
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="/"]');
    if (a && documentPictureInPicture.window && !a.target) { e.preventDefault(); window.open(a.href, '_blank'); }
  });
})();
