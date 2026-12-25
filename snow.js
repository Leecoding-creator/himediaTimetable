// 눈 오는 계절(12월~2월)에만 켜지는 배경.
// - 눈이 내려 화면 바닥과 '오늘 수업' 네모 위에 눈에 보이게 쌓인다
// - 쌓인 눈을 누른 채 끌면 눈덩이가 굴러가며 그 자리의 눈을 먹고 커진다 (지나간 자리는 파인다)
// - 눈덩이는 들어 올릴 수 있고, 다른 눈덩이 위에 놓으면 눈사람이 된다
// 내용 뒤에 깔리고, 들어 올린 눈덩이만 내용 위에 보인다. "동작 줄이기"를 켠 기기에서는 꺼진다
(() => {
  const month = new Date(Date.now() + 9 * 3600e3).getUTCMonth() + 1;
  const force = new URLSearchParams(location.search).get('snow');   // ?snow=1 로 계절 밖에서도 미리 볼 수 있다
  if (force === '0' || !(force === '1' || month === 12 || month <= 2) || matchMedia('(prefers-reduced-motion:reduce)').matches) return;

  const layer = z => { const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;z-index:${z};pointer-events:none`; return c; };
  const cv = layer(-1), g = cv.getContext('2d'), ov = layer(50), og = ov.getContext('2d');   // ov: 들어 올린 눈덩이용
  // 배경색을 body에서 html로 옮겨야 그 사이에 깔린 눈이 보인다
  document.documentElement.style.background = getComputedStyle(document.body).backgroundColor; document.body.style.background = 'transparent';
  document.body.prepend(cv); document.body.append(ov);

  const dark = matchMedia('(prefers-color-scheme:dark)'), phone = matchMedia('(pointer:coarse)').matches, STEP = 4;
  let W = 0, H = 0, flakes = [], men = [], drag = null, last = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ── 눈이 쌓이는 면: 바닥 하나와 네모 윗면들 ──
  // h: 칸마다 쌓인 높이, floor(lx): 눈 아래 단단한 면의 y, cap(lx): 쌓일 수 있는 최대 높이
  const bank = { h: new Float32Array(0), x0: 0, w: 0, low: 2, maxR: phone ? 30 : 46, floor: () => H, cap: () => Math.min(phone ? 60 : 100, H * .14), on: true };
  const sink = (lx, w, rad) => { const d = Math.min(lx, w - lx); return d >= rad ? 0 : rad - Math.sqrt(Math.max(0, rad * rad - (rad - d) * (rad - d))); };
  const ledges = [...document.querySelectorAll('#open')].map(el => {
    const L = { el, h: new Float32Array(0), x0: 0, w: 0, y: 0, rad: 0, low: 0, maxR: 17, on: false };
    L.floor = lx => L.y + sink(lx, L.w, L.rad);   // 둥근 모서리에서는 윗면이 내려간다
    L.cap = lx => 24 * Math.max(0, Math.min(1, (Math.min(lx, L.w - lx) - L.rad * .3) / (L.rad * .9 + 12)));
    return L;
  });
  const surfaces = [bank, ...ledges];
  const col = (S, x) => Math.max(0, Math.min(S.h.length - 1, Math.round((x - S.x0) / STEP)));
  const top = (S, x) => S.floor(Math.max(0, Math.min(S.w, x - S.x0))) - S.h[col(S, x)];
  const within = (S, x, pad = 0) => S.on && x >= S.x0 + pad && x <= S.x0 + S.w - pad;
  function measure(L) {
    const b = L.el.getBoundingClientRect();
    L.on = b.width >= 60 && b.bottom > 0 && b.top < H; if (!L.on) return;
    L.x0 = b.left; L.y = b.top; L.w = b.width; L.rad = Math.min(parseFloat(getComputedStyle(L.el).borderTopLeftRadius) || 0, b.width / 2);
    const n = Math.ceil(b.width / STEP) + 1;
    if (L.h.length !== n) { L.h = new Float32Array(n); for (let i = 0; i < n; i++) L.h[i] = Math.min(L.cap(i * STEP), 9 + 3 * Math.sin(i * .21) + 2 * Math.sin(i * .57 + 1)); }
  }
  // 눈을 더한다 / 파낸다. 파낸 넓이(px²)를 돌려준다
  function pile(S, x, amount, spread) {
    const i = col(S, x);
    for (let j = -spread; j <= spread; j++) { const k = i + j; if (k >= 0 && k < S.h.length) S.h[k] = Math.min(Math.max(S.h[k], S.cap(k * STEP)), S.h[k] + amount * (1 - Math.abs(j) / (spread + 1))); }
  }
  function carve(S, x, r, depth) {
    const i = col(S, x), n = Math.max(1, Math.round(r * .85 / STEP)); let area = 0;
    for (let j = -n; j <= n; j++) {
      const k = i + j; if (k < 0 || k >= S.h.length) continue;
      const take = Math.min(Math.max(0, S.h[k] - S.low), depth * (1 - (j / (n + 1)) ** 2)); S.h[k] -= take; area += take * STEP;
    }
    return area;
  }

  function size() {
    const k = Math.min(devicePixelRatio || 1, 2), old = bank.h, ow = W;
    W = innerWidth; H = innerHeight; bank.w = W;
    for (const [c, x] of [[cv, g], [ov, og]]) { c.width = Math.round(W * k); c.height = Math.round(H * k); x.setTransform(k, 0, 0, k, 0, 0); }
    bank.h = new Float32Array(Math.ceil(W / STEP) + 2);
    for (let i = 0; i < bank.h.length; i++) bank.h[i] = old.length ? old[Math.min(old.length - 1, Math.round(i * (ow / W)))] : 30 + 9 * Math.sin(i * .045) + 6 * Math.sin(i * .13 + 2) + 3 * Math.sin(i * .37);   // 처음부터 얕게 쌓여 있다
    const n = Math.round(Math.min(170, W * H / 8000) * (phone ? .7 : 1));
    while (flakes.length < n) flakes.push(flake(true)); flakes.length = n;
    for (const m of men) m.x = Math.min(W - 10, m.x);
  }
  function flake(anywhere) {
    const z = rnd();   // 0 멀리, 1 가까이
    return { x: rnd() * W, y: anywhere ? rnd() * H : -6, r: .9 + z * 2.3, vy: 20 + z * 45, ph: rnd() * 6.28, sw: 8 + rnd() * 18, z };
  }

  // ── 눈덩이 ── m: { x, y, rs: [아래부터 반지름], S: 놓인 면, air: 공중에 있는지, vy, rot, pop }
  const restY = m => top(m.S, m.x) - m.rs[0] * .86;
  const stackTop = o => top(o.S, o.x) + o.rs[0] * .14 - o.rs.reduce((s, r) => s + r * 1.62, 0);
  const near = (m, o) => o !== m && !o.air && Math.abs(o.x - m.x) < Math.max(o.rs[0], m.rs[0]) * .95;
  const under = (m, S) => men.find(o => o.S === S && near(m, o) && o.rs.length < 3);
  // x 위치에서 아래로 떨어질 때 가장 먼저 닿는 면
  const below = (x, y) => ledges.find(L => within(L, x, 6) && y <= top(L, x) + 4) || bank;
  function stack(m, o) {   // 큰 것이 아래로 가게 쌓는다
    o.rs.push(Math.max(8, m.rs[0])); o.rs.sort((a, b) => b - a); o.pop = performance.now(); men.splice(men.indexOf(m), 1);
  }
  function settle(m, S) {
    m.S = S; m.air = false; m.vy = 0; m.pop = performance.now();
    const o = under(m, S); if (o) return stack(m, o);
    const full = men.find(o => o.S === S && near(m, o));   // 다 쌓은 눈사람 위에 놓으면 옆으로 굴러 내려온다
    if (full) m.x = Math.max(8, Math.min(W - 8, full.x + (m.x < full.x ? -1 : 1) * (full.rs[0] + m.rs[0] + 6)));
    if (m.rs[0] < 8.5) men.splice(men.indexOf(m), 1);
  }
  const free = t => {   // 버튼이나 카드 위가 아니라 맨 배경일 때만
    for (let e = t; e && e !== document.documentElement; e = e.parentElement) {
      if (e.matches('a,button,input,textarea,select,label,summary,dialog,iframe,video,[role=button],[tabindex]')) return false;
      if (e !== document.body && !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(e).backgroundColor)) return false;
    }
    return true;
  };
  // 그 자리에서 굴릴 수 있는 면: 눈 표면 바로 근처를 눌렀을 때
  const snowAt = (x, y) => ledges.find(L => within(L, x, 6) && Math.abs(y - top(L, x)) < 16 && y < L.floor(x - L.x0) + 6) || (y > top(bank, x) - 14 ? bank : null);
  const pick = (x, y) => men.findLast(m => m.rs.length === 1 && Math.hypot(x - m.x, y - m.y) < m.rs[0] + 12);
  function down(e) {
    if (e.button || !free(e.target)) return;
    const x = e.clientX, y = e.clientY;
    let m = pick(x, y);
    if (!m) { const S = snowAt(x, y); if (!S) return; m = { x, y, rs: [7], rot: 0, S, air: false, vy: 0, pop: 0 }; men.push(m); if (men.length > 8) men.shift(); }
    drag = { m, x, y, id: e.pointerId }; men.splice(men.indexOf(m), 1); men.push(m);
    document.documentElement.style.cursor = 'grabbing'; step(e);
  }
  function step(e) {
    const m = drag.m, x = Math.max(8, Math.min(W - 8, e.clientX)), y = e.clientY, dx = x - drag.x;
    drag.x = x; drag.y = y;
    const S = below(x, y), gy = top(S, x);
    if (y > gy - m.rs[0] * 1.7 - 10) {
      // 눈 위에서 굴리는 중: 지나간 자리의 눈을 먹은 만큼 커진다
      m.S = S; m.air = false; m.x = x; m.rot += dx / m.rs[0];
      const area = carve(S, x, m.rs[0], Math.abs(dx) * .5);
      m.rs[0] = Math.min(S.maxR, Math.sqrt(m.rs[0] ** 2 + area * .42));
    } else { m.air = true; m.x = x; m.y = y; m.rot += dx / m.rs[0] * .3; }   // 들어 올림
  }
  function move(e) {
    if (drag) { if (e.pointerId === drag.id) step(e); return; }
    if (e.pointerType === 'mouse') document.documentElement.style.cursor = free(e.target) && (pick(e.clientX, e.clientY) || snowAt(e.clientX, e.clientY)) ? 'grab' : '';
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const m = drag.m; drag = null; document.documentElement.style.cursor = '';
    if (!m.air) settle(m, m.S);   // 들고 있었으면 떨어지다가 닿는 곳에 놓인다
  }
  addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });   // 굴리는 동안은 화면이 따라 움직이지 않게
  addEventListener('selectstart', e => { if (drag) e.preventDefault(); });

  function physics(dt) {
    for (const m of [...men]) {
      if (!m.S.on && !m.air) { m.air = true; m.S = bank; }                                  // 놓여 있던 네모가 사라졌다
      if (!m.air && m.S !== bank && !within(m.S, m.x, m.S.rad * .35)) { m.air = true; }     // 네모 끝에서 굴러떨어진다
      if (drag?.m === m) continue;
      if (!m.air) { m.y = restY(m); continue; }
      m.vy += 1700 * dt; m.y += m.vy * dt; m.rot += dt * 3;
      const S = below(m.x, m.y - m.rs[0]), o = under(m, S), land = o ? stackTop(o) - m.rs[0] * .7 : top(S, m.x) - m.rs[0] * .86;
      if (m.y >= land) { m.y = land; settle(m, S); }
    }
  }

  // ── 그리기 ──
  function ball(x, y, r, c, rot, q = g) {
    const sh = q.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
    sh.addColorStop(0, c.snow); sh.addColorStop(1, c.shade);
    q.fillStyle = sh; q.beginPath(); q.arc(x, y, r, 0, 6.2832); q.fill();
    q.strokeStyle = c.edge; q.lineWidth = 1; q.stroke();
    if (rot !== undefined) {   // 굴러가는 게 보이도록 작은 눈 자국
      q.fillStyle = c.edge;
      for (const a of [0, 2.1, 4.2]) { q.beginPath(); q.arc(x + Math.cos(rot + a) * r * .55, y + Math.sin(rot + a) * r * .55, Math.max(.8, r * .07), 0, 6.2832); q.fill(); }
    }
  }
  function man(m, c, t) {
    const k = m.pop ? Math.min(1, (t - m.pop) / 380) : 1, pop = 1 + Math.sin(k * Math.PI) * .12;   // 놓일 때 살짝 통통
    if (m.rs.length === 1) {
      const held = drag?.m === m, o = held && !m.air ? under(m, m.S) : null, q = m.air ? og : g;
      const y = o ? stackTop(o) - m.rs[0] * .7 : m.y;   // 다른 눈덩이 위를 지나갈 때는 올라탄다
      if (held || m.air) m.y = y;
      const gy = m.air ? y + m.rs[0] : top(m.S, m.x);
      q.save(); q.translate(m.x, gy); q.scale(pop, 2 - pop); q.translate(-m.x, -gy); ball(m.x, y, m.rs[0], c, m.rot, q); q.restore(); return;
    }
    const gy = top(m.S, m.x), ys = []; let base = gy + m.rs[0] * .14;
    for (const r of m.rs) { ys.push(base - r); base -= r * 1.62; }
    g.save(); g.translate(m.x, gy); g.scale(pop, 2 - pop); g.translate(-m.x, -gy);
    const body = m.rs[0], hr = m.rs.at(-1), hy = ys.at(-1), mid = m.rs.length === 3 ? 1 : 0, by = ys[mid], br = m.rs[mid];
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
  function heap(S, c, back) {   // 한 면에 쌓인 눈
    const n = S.h.length, y = i => S.floor(Math.min(S.w, i * STEP)) - (S.h[Math.max(0, i - 1)] + S.h[i] + S.h[Math.min(n - 1, i + 1)]) / 3;
    if (back) {   // 뒤쪽 언덕을 한 겹 더 그려 깊이를 준다
      g.beginPath(); g.moveTo(0, H);
      for (let i = 0; i < n; i++) g.lineTo(i * STEP, H - S.h[i] * .5 - 16 - 9 * Math.sin(i * .031 + 1) - 5 * Math.sin(i * .083));
      g.lineTo(W, H); g.closePath(); g.fillStyle = c.back; g.fill();
    }
    g.beginPath();
    for (let i = 0; i < n; i++) g.lineTo(S.x0 + Math.min(S.w, i * STEP), y(i));
    for (let i = n - 1; i >= 0; i--) g.lineTo(S.x0 + Math.min(S.w, i * STEP), S === bank ? H : S.floor(Math.min(S.w, i * STEP)) + 3);   // 네모에서는 아래쪽이 테두리에 가려진다
    g.closePath();
    const cap = S === bank ? S.cap() : 24, fill = g.createLinearGradient(0, S.floor(S.w / 2) - cap, 0, S.floor(S.w / 2)); fill.addColorStop(0, c.snow); fill.addColorStop(1, c.shade);
    g.fillStyle = fill; g.fill(); g.strokeStyle = c.edge; g.lineWidth = 1.2; g.stroke();
  }
  function draw(t) {
    requestAnimationFrame(draw);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    const c = dark.matches ? { flake: 'rgba(255,255,255,.85)', snow: '#eef3f7', shade: '#b9c6d2', edge: '#8fa0b0', back: '#7f8f9f', twig: '#a58a6a', coal: '#1b2527' }
      : { flake: 'rgba(124,152,184,.9)', snow: '#ffffff', shade: '#cfdcea', edge: '#9db2c8', back: '#cddae7', twig: '#7a5c3e', coal: '#1b2527' };
    g.clearRect(0, 0, W, H); og.clearRect(0, 0, W, H);
    for (const L of ledges) measure(L);
    // 내리는 눈. 닿은 자리에 눈에 보일 만큼 쌓인다
    g.fillStyle = c.flake;
    for (const f of flakes) {
      f.y += f.vy * dt; f.ph += dt * (.6 + f.z); const x = f.x + Math.sin(f.ph) * f.sw * .5;
      const L = f.z > .25 && ledges.find(L => within(L, x, 4) && f.y >= top(L, x) && f.y <= top(L, x) + 14);
      if (L) { pile(L, x, f.r * 1.1, 3); Object.assign(f, flake(false)); continue; }
      if (f.y >= top(bank, x)) { if (f.z > .25) pile(bank, x, f.r * 1.4, 4); Object.assign(f, flake(false)); continue; }
      g.globalAlpha = .45 + f.z * .55; g.beginPath(); g.arc(x, f.y, f.r, 0, 6.2832); g.fill();
    }
    g.globalAlpha = 1;
    physics(dt);
    heap(bank, c, true); for (const L of ledges) if (L.on) heap(L, c);
    for (const m of men) man(m, c, t);
  }
  size(); addEventListener('resize', size); requestAnimationFrame(draw);
  window.__snow = { men, bank, ledges };   // 점검용
})();
