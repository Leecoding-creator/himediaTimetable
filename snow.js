// 눈 오는 계절(12월~2월)에만 켜지는 배경: 눈이 내리고 바닥에 쌓이며, 쌓인 눈을 굴리면 눈덩이가 커진다.
// 작은 눈덩이를 큰 눈덩이 위에 놓으면 눈사람이 된다. 내용 뒤에 깔리고, "동작 줄이기"를 켠 기기에서는 꺼진다
(() => {
  const now = new Date(Date.now() + 9 * 3600e3), month = now.getUTCMonth() + 1;
  const force = new URLSearchParams(location.search).get('snow');   // ?snow=1 로 계절 밖에서도 미리 볼 수 있다
  if (force === '0' || !(force === '1' || month === 12 || month <= 2) || matchMedia('(prefers-reduced-motion:reduce)').matches || top !== self && !/^\/m(\/|$)/.test(top.location.pathname)) return;

  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  // 배경색을 body에서 html로 옮겨야 그 사이에 깔린 눈이 보인다
  document.documentElement.style.background = getComputedStyle(document.body).backgroundColor; document.body.style.background = 'transparent';
  document.body.prepend(cv);

  const dark = matchMedia('(prefers-color-scheme:dark)');
  const STEP = 4, phone = matchMedia('(pointer:coarse)').matches;
  let W = 0, H = 0, hgt = new Float32Array(0), top0 = 0, flakes = [], men = [], drag = null, last = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const maxH = () => Math.min(phone ? 54 : 92, H * .13), maxR = () => phone ? 30 : 44;
  const at = x => Math.max(0, Math.min(hgt.length - 1, Math.round(x / STEP)));
  const ground = x => H - hgt[at(x)];

  function size() {
    const k = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight, old = hgt, ow = W;
    W = w; H = h; cv.width = Math.round(w * k); cv.height = Math.round(h * k); g.setTransform(k, 0, 0, k, 0, 0);
    hgt = new Float32Array(Math.ceil(w / STEP) + 2);
    for (let i = 0; i < hgt.length; i++) hgt[i] = old.length ? old[Math.min(old.length - 1, Math.round(i * (ow / w)))] : 26 + 9 * Math.sin(i * .045) + 6 * Math.sin(i * .13 + 2) + 3 * Math.sin(i * .37);   // 처음부터 얕게 쌓여 있다
    const n = Math.round(Math.min(150, w * h / 9000) * (phone ? .7 : 1));
    while (flakes.length < n) flakes.push(flake(true)); flakes.length = n;
    for (const m of men) m.x = Math.min(w - 10, m.x);
  }
  function flake(anywhere) {
    const z = rnd();   // 0 멀리, 1 가까이
    return { x: rnd() * W, y: anywhere ? rnd() * H : -6, r: .8 + z * 2.2, vy: 18 + z * 42, ph: rnd() * 6.28, sw: 8 + rnd() * 18, z };
  }

  // ── 네모 위에 쌓이는 눈: 메인의 '오늘 수업' 네모 윗면에 소복이 쌓인다 ──
  const ledges = [...document.querySelectorAll('#open')].map(el => ({ el, h: new Float32Array(0), box: null }));
  const LCAP = 17;
  function measure(L) {
    const b = L.el.getBoundingClientRect();
    if (b.width < 60 || b.bottom < 0 || b.top > H) { L.box = null; return; }
    const rad = Math.min(parseFloat(getComputedStyle(L.el).borderTopLeftRadius) || 0, b.width / 2), n = Math.ceil(b.width / STEP) + 1;
    if (L.h.length !== n) { L.h = new Float32Array(n); for (let i = 0; i < n; i++) L.h[i] = (7 + 2.5 * Math.sin(i * .21) + 1.5 * Math.sin(i * .57 + 1)) * room(i * STEP, b.width, rad); }
    L.box = { x: b.left, y: b.top, w: b.width, rad };
  }
  // 둥근 모서리에서는 윗면이 내려가고, 그쪽으로 갈수록 눈도 얇아진다
  const sink = (x, w, rad) => { const d = Math.min(x, w - x); return d >= rad ? 0 : rad - Math.sqrt(Math.max(0, rad * rad - (rad - d) * (rad - d))); };
  const room = (x, w, rad) => { const d = Math.min(x, w - x) - rad * .3; return Math.max(0, Math.min(1, d / (rad * .9 + 12))); };
  function land(x, y, f) {   // 눈송이가 네모 윗면에 닿았으면 쌓고 true
    for (const L of ledges) {
      const b = L.box; if (!b || x < b.x + 4 || x > b.x + b.w - 4) continue;
      const lx = x - b.x, i = Math.min(L.h.length - 1, Math.round(lx / STEP)), top = b.y + sink(lx, b.w, b.rad) - L.h[i];
      if (y < top || y > top + 14) continue;
      for (let j = -3; j <= 3; j++) { const k = i + j; if (k >= 0 && k < L.h.length) L.h[k] = Math.min(LCAP * room(k * STEP, b.w, b.rad), L.h[k] + f.r * .09 * (1 - Math.abs(j) / 4)); }
      return true;
    }
    return false;
  }
  function mound(L, c) {
    const b = L.box; if (!b) return;
    g.beginPath();
    for (let i = 0; i < L.h.length; i++) { const lx = Math.min(b.w, i * STEP), a = (L.h[Math.max(0, i - 1)] + L.h[i] + L.h[Math.min(L.h.length - 1, i + 1)]) / 3; g.lineTo(b.x + lx, b.y + sink(lx, b.w, b.rad) - a); }
    for (let i = L.h.length - 1; i >= 0; i--) { const lx = Math.min(b.w, i * STEP); g.lineTo(b.x + lx, b.y + sink(lx, b.w, b.rad) + 3); }   // 아래쪽은 네모 테두리에 가려진다
    g.closePath(); g.fillStyle = c.snow; g.fill(); g.strokeStyle = c.edge; g.lineWidth = 1; g.stroke();
  }

  // ── 눈 굴리기 ──
  const free = t => {   // 버튼이나 카드 위가 아니라 맨 배경을 눌렀을 때만
    for (let e = t; e && e !== document.documentElement; e = e.parentElement) {
      if (e.matches('a,button,input,textarea,select,label,summary,dialog,iframe,video,[role=button],[tabindex]')) return false;
      if (e !== document.body && !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(e).backgroundColor)) return false;
    }
    return true;
  };
  const centerY = m => ground(m.x) - m.rs[0] * .86;
  function down(e) {
    if (e.button || !free(e.target)) return;
    const x = e.clientX, y = e.clientY;
    let m = men.find(m => m.rs.length === 1 && Math.hypot(x - m.x, y - centerY(m)) < m.rs[0] + 12);
    if (!m && y > ground(x) - 14) { m = { x, rs: [7], rot: 0, pop: 0 }; men.push(m); if (men.length > 6) men.shift(); }
    if (!m) return;
    drag = { m, x, id: e.pointerId, moved: 0 }; men.splice(men.indexOf(m), 1); men.push(m);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const m = drag.m, x = Math.max(8, Math.min(W - 8, e.clientX)), dx = x - drag.x, d = Math.abs(dx);
    drag.x = x; drag.moved += d; m.x = x; m.rot += dx / m.rs[0];
    // 굴러간 자리의 눈을 먹고 커진다. 눈이 얕은 곳에서는 덜 커진다
    const i = at(x), snow = Math.max(0, hgt[i] - 6), take = Math.min(snow, d * .06);
    for (let j = -3; j <= 3; j++) { const k = at(x + j * STEP); hgt[k] = Math.max(6, hgt[k] - take * (1 - Math.abs(j) / 4)); }
    m.rs[0] = Math.min(maxR(), m.rs[0] + d * (snow > 1 ? .045 : .012));
  }
  // 놓았을 때 아래에 더 큰 눈덩이가 있으면 그 위에 올라간다
  const near = (m, o) => o !== m && Math.abs(o.x - m.x) < Math.max(o.rs[0], m.rs[0]) * .95;
  const under = m => men.find(o => near(m, o) && o.rs.length < 3);
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const m = drag.m, o = under(m); drag = null;
    if (o) {
      // 큰 것이 아래로 가게 쌓는다
      o.rs.push(Math.max(8, m.rs[0])); o.rs.sort((a, b) => b - a);
      o.pop = performance.now(); men.splice(men.indexOf(m), 1); return;
    }
    // 다 쌓은 눈사람 위에 놓으면 옆으로 굴러 내려온다
    const full = men.find(o => near(m, o));
    if (full) m.x = Math.max(8, Math.min(W - 8, full.x + (m.x < full.x ? -1 : 1) * (full.rs[0] + m.rs[0] + 6)));
    if (m.rs[0] < 9) men.splice(men.indexOf(m), 1);
  }
  addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });   // 굴리는 동안은 화면이 따라 움직이지 않게
  addEventListener('selectstart', e => { if (drag) e.preventDefault(); });

  // ── 그리기 ──
  function ball(x, y, r, c, rot) {
    const sh = g.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
    sh.addColorStop(0, c.snow); sh.addColorStop(1, c.shade);
    g.fillStyle = sh; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    g.strokeStyle = c.edge; g.lineWidth = 1; g.stroke();
    if (rot !== undefined) {   // 굴러가는 게 보이도록 작은 눈 자국
      g.fillStyle = c.edge;
      for (const a of [0, 2.1, 4.2]) { g.beginPath(); g.arc(x + Math.cos(rot + a) * r * .55, y + Math.sin(rot + a) * r * .55, Math.max(.8, r * .07), 0, 6.2832); g.fill(); }
    }
  }
  function man(m, c, t) {
    const lone = m.rs.length === 1, o = drag?.m === m ? under(m) : null;
    const y = o ? ground(o.x) - o.rs.reduce((s, r) => s + r * 1.62, 0) + o.rs[0] * .1 - m.rs[0] * .7 : centerY(m);
    if (lone) return ball(m.x, y, m.rs[0], c, m.rot);
    const k = m.pop ? Math.min(1, (t - m.pop) / 380) : 1, pop = 1 + Math.sin(k * Math.PI) * .12;   // 올라갈 때 살짝 통통
    const ys = []; let base = ground(m.x) + m.rs[0] * .14;
    for (const r of m.rs) { ys.push(base - r); base -= r * 1.62; }
    g.save(); g.translate(m.x, ground(m.x)); g.scale(pop, 2 - pop); g.translate(-m.x, -ground(m.x));
    const body = m.rs[0], hr = m.rs.at(-1), hy = ys.at(-1), by = ys[m.rs.length === 3 ? 1 : 0], br = m.rs[m.rs.length === 3 ? 1 : 0];
    // 나뭇가지 팔
    g.strokeStyle = c.twig; g.lineWidth = Math.max(1.5, body * .07); g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(m.x + s * br * .8, by - br * .1); g.lineTo(m.x + s * (br + body * .75), by - br * .75); g.moveTo(m.x + s * (br + body * .45), by - br * .47); g.lineTo(m.x + s * (br + body * .62), by - br * .2); g.stroke(); }
    m.rs.forEach((r, i) => ball(m.x, ys[i], r, c));
    // 목도리
    g.strokeStyle = '#d2504a'; g.lineWidth = Math.max(3, hr * .34); g.beginPath(); g.arc(m.x, hy + hr * .15, hr * .86, .25 * Math.PI, .75 * Math.PI); g.stroke();
    g.beginPath(); g.moveTo(m.x + hr * .5, hy + hr * .85); g.lineTo(m.x + hr * .62, hy + hr * 1.5); g.stroke();
    // 단추, 눈, 당근 코
    g.fillStyle = c.coal;
    for (const f of [-.25, .2]) { g.beginPath(); g.arc(m.x, by + br * f + br * .15, Math.max(1.3, body * .06), 0, 6.2832); g.fill(); }
    for (const s of [-1, 1]) { g.beginPath(); g.arc(m.x + s * hr * .34, hy - hr * .2, Math.max(1.3, hr * .11), 0, 6.2832); g.fill(); }
    g.fillStyle = '#f08a3c'; g.beginPath(); g.moveTo(m.x, hy - hr * .02); g.lineTo(m.x + hr * .75, hy + hr * .12); g.lineTo(m.x, hy + hr * .22); g.fill();
    g.restore();
  }
  function draw(t) {
    requestAnimationFrame(draw);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    const c = dark.matches ? { flake: 'rgba(255,255,255,.85)', snow: '#eef3f7', shade: '#b9c6d2', edge: '#8fa0b0', back: '#7f8f9f', twig: '#a58a6a', coal: '#1b2527' }
      : { flake: 'rgba(150,172,196,.9)', snow: '#ffffff', shade: '#dde7f0', edge: '#b7c6d5', back: '#d9e3ec', twig: '#7a5c3e', coal: '#1b2527' };
    g.clearRect(0, 0, W, H);
    // 내리는 눈
    g.fillStyle = c.flake; const cap = maxH();
    for (const L of ledges) measure(L);
    for (const f of flakes) {
      f.y += f.vy * dt; f.ph += dt * (.6 + f.z); const x = f.x + Math.sin(f.ph) * f.sw * .5;
      if (f.z > .3 && land(x, f.y, f)) { Object.assign(f, flake(false)); continue; }
      if (f.y >= ground(x)) {
        // 쌓인다: 닿은 자리 주변이 조금 높아진다
        if (f.z > .35) for (let j = -3; j <= 3; j++) { const k = at(x + j * STEP); hgt[k] = Math.min(cap, hgt[k] + f.r * .05 * (1 - Math.abs(j) / 4)); }
        Object.assign(f, flake(false)); continue;
      }
      g.globalAlpha = .45 + f.z * .55; g.beginPath(); g.arc(x, f.y, f.r, 0, 6.2832); g.fill();
    }
    g.globalAlpha = 1;
    // 쌓인 눈: 뒤쪽 언덕을 한 겹 더 그려 깊이를 준다
    g.beginPath(); g.moveTo(0, H);
    for (let i = 0; i < hgt.length; i++) g.lineTo(i * STEP, H - hgt[i] * .55 - 14 - 9 * Math.sin(i * .031 + 1) - 5 * Math.sin(i * .083));
    g.lineTo(W, H); g.closePath(); g.fillStyle = c.back; g.fill();
    g.beginPath(); g.moveTo(0, H);
    for (let i = 0; i < hgt.length; i++) g.lineTo(i * STEP, H - (hgt[i] + hgt[Math.max(0, i - 1)] + hgt[Math.min(hgt.length - 1, i + 1)]) / 3);
    g.lineTo(W, H); g.closePath();
    const bank = g.createLinearGradient(0, H - cap, 0, H); bank.addColorStop(0, c.snow); bank.addColorStop(1, c.shade);
    g.fillStyle = bank; g.fill(); g.strokeStyle = c.edge; g.lineWidth = 1; g.stroke();
    for (const L of ledges) mound(L, c);
    for (const m of men) man(m, c, t);
  }
  size(); addEventListener('resize', size); requestAnimationFrame(draw);
  window.__snow = { men, get hgt() { return hgt; }, ground };   // 점검용
})();
