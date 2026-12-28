// 눈 오는 계절(12월~2월)에만 켜지는 배경.
// - 눈이 내리는 동안 화면 바닥과 '오늘 수업' 네모 위에 여기저기 조금씩 쌓여 간다
// - 쌓인 눈을 누른 채 끌면 눈덩이가 굴러가며 그 자리의 눈을 먹고 커진다 (지나간 자리는 파인다)
// - 눈덩이는 들어 올릴 수 있고, 다른 눈덩이 위에 놓으면 2단, 3단 눈사람이 된다. 4단째를 올리면 무너져 눈더미가 된다
// 내용 뒤에 깔리고, 들어 올린 눈덩이만 내용 위에 보인다. "동작 줄이기"를 켠 기기에서는 꺼진다
(() => {
  const month = new Date(Date.now() + 9 * 3600e3).getUTCMonth() + 1;
  const force = new URLSearchParams(location.search).get('snow');   // ?snow=1 로 계절 밖에서도 미리 볼 수 있다
  if (force === '0' || !(force === '1' || month === 12 || month <= 2) || matchMedia('(prefers-reduced-motion:reduce)').matches) return;

  const layer = z => { const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;z-index:${z};pointer-events:none`; return c; };
  const cv = layer(-1), g = cv.getContext('2d'), ov = layer(50), og = ov.getContext('2d');   // ov: 들어 올린 눈덩이용
  // 배경색을 body에서 html로 옮겨야 그 사이에 깔린 눈이 보인다
  // 밝은 화면에서는 저녁부터 아침까지 배경이 옅은 푸른빛으로 천천히 바뀐다 (한국 시간 기준, 16:30~18:30에 물들고 06:30~08:00에 걷힌다)
  document.head.append(Object.assign(document.createElement('style'), { textContent: 'html{background:color-mix(in srgb,color-mix(in srgb,color-mix(in srgb,color-mix(in srgb,var(--bg),#d3e1f2 calc(var(--dusk,0)*100%)),#a9bfdc calc(var(--night,0)*100%)),#8aa5cb calc(var(--deep,0)*100%)),#6584b5 calc(var(--deepest,0)*100%))}' + '@media(prefers-color-scheme:light){:root{--sub:color-mix(in srgb,#5a686b,#1f2b30 calc(var(--night,0)*40% + var(--deep,0)*30% + var(--deepest,0)*30%))}}' + '@media(prefers-color-scheme:dark){html{background:color-mix(in srgb,color-mix(in srgb,color-mix(in srgb,var(--bg),#1a2b4c calc(var(--night,0)*100%)),#111f3d calc(var(--deep,0)*100%)),#09132b calc(var(--deepest,0)*100%))}}' }));
  document.body.style.background = 'transparent';
  let nightK = 0;
  const dusk = () => {
    const d = new Date(Date.now() + 9 * 3600e3), h = d.getUTCHours() + d.getUTCMinutes() / 60, sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    document.documentElement.style.setProperty('--dusk', (h >= 16.5 ? sm((h - 16.5) / 2) : h < 6.5 ? 1 : 1 - sm((h - 6.5) / 1.5)).toFixed(3));
    nightK = h >= 18.5 ? sm((h - 18.5) / 2.5) : h < 5.5 ? 1 : 1 - sm((h - 5.5) / 1.5);   // 18:30~21:00에 더 짙어지고 05:30~07:00에 옅어진다
    document.documentElement.style.setProperty('--night', nightK.toFixed(3));
    document.documentElement.style.setProperty('--deep', (h >= 21 ? sm((h - 21) / 2.5) : h < 4 ? 1 : 1 - sm((h - 4) / 1.5)).toFixed(3));   // 21:00~23:30에 깊은 밤 색이 되고 04:00~05:30에 걷힌다
    document.documentElement.style.setProperty('--deepest', (h >= 23.5 ? sm((h - 23.5) / 2) : h < 1.5 ? sm((h + .5) / 2) : h < 3.5 ? 1 : 1 - sm((h - 3.5) / 1)).toFixed(3));   // 23:30~01:30에 가장 깊은 밤 색이 되고 03:30~04:30에 걷힌다
  };
  dusk(); setInterval(dusk, 60000);
  document.body.prepend(cv); document.body.append(ov);
  // 네모 위에 눈사람이 설 자리가 있도록, 데스크톱에서는 화면을 조금 내린다 (폰은 원래 위쪽이 넉넉하다)
  if (document.querySelector('#open')) { const st = document.createElement('style'); st.textContent = '@media(min-width:1000px){body{padding-top:max(150px,calc((100dvh - 640px)/2))!important}}'; document.head.append(st); }

  const dark = matchMedia('(prefers-color-scheme:dark)'), phone = matchMedia('(pointer:coarse)').matches, STEP = 4;
  let W = 0, H = 0, flakes = [], men = [], bits = [], fx = [], drag = null, last = 0, seed = 7, wind = 0, eye = null;   // eye: 마우스 위치. 눈사람이 그쪽을 본다
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ── 눈이 쌓이는 면: 바닥 하나와 네모 윗면들 ──
  // h: 칸마다 쌓인 높이, floor(lx): 눈 아래 단단한 면의 y, cap(lx): 쌓일 수 있는 최대 높이
  const bank = { h: new Float32Array(0), x0: 0, w: 0, low: 2, maxR: phone ? 30 : 46, floor: () => H, cap: () => Math.min(phone ? 60 : 100, H * .14), on: true };
  const sink = (lx, w, rad) => { const d = Math.min(lx, w - lx); return d >= rad ? 0 : rad - Math.sqrt(Math.max(0, rad * rad - (rad - d) * (rad - d))); };
  const LCAP = 34;
  const ledges = [...document.querySelectorAll('#open')].map(el => {
    const L = { el, h: new Float32Array(0), x0: 0, w: 0, y: 0, rad: 0, low: 0, maxR: 30, on: false };
    L.floor = lx => L.y + sink(lx, L.w, L.rad);   // 둥근 모서리에서는 윗면이 내려간다
    L.cap = lx => LCAP * Math.max(0, Math.min(1, (Math.min(lx, L.w - lx) + 3) / (L.rad * .55 + 6))) ** .6;   // 모서리까지 덮되 끝에서는 둥글게 얇아진다
    return L;
  });
  const surfaces = [bank, ...ledges];
  const col = (S, x) => Math.max(0, Math.min(S.h.length - 1, Math.round((x - S.x0) / STEP)));
  const top = (S, x) => S.floor(Math.max(0, Math.min(S.w, x - S.x0))) - S.h[col(S, x)];
  const within = (S, x, pad = 0) => S.on && x >= S.x0 + pad && x <= S.x0 + S.w - pad;
  function measure(L, dt) {
    const b = L.el.getBoundingClientRect(), py = L.y, was = L.on;
    L.on = b.width >= 60 && b.bottom > 0 && b.top < H; if (!L.on) return;
    L.x0 = b.left; L.y = b.top; L.w = b.width; L.rad = Math.min(parseFloat(getComputedStyle(L.el).borderTopLeftRadius) || 0, b.width / 2);
    const n = Math.ceil(b.width / STEP) + 1;
    // 네모가 위로 휙 올라가면(당겼다 놓을 때) 얹힌 눈이 뒤처지며 털려 떨어진다
    const v = was && dt > 0 ? (L.y - py) / dt : 0;
    if (v < -260 && L.h.length === n) {
      const k = Math.min(1, -v / 1400);
      for (let i = 0; i < n; i++) {
        if (L.h[i] < 1.5) continue;
        const lose = L.h[i] * Math.min(.6, k * dt * 9); L.h[i] -= lose;
        // 눈은 올라가던 기세대로 위로 튕겨 올랐다가 흩어지며 떨어진다
        if (Math.random() < k * .45) fx.push({ type: 'puff', x: L.x0 + i * STEP + (Math.random() - .5) * 6, y: L.floor(i * STEP) - L.h[i] * Math.random(), vx: (Math.random() - .5) * 150, vy: Math.max(-620, v * (.7 + Math.random() * .55)), g: 1100, life: 0, max: .8 + Math.random() * .8, r: 1 + Math.random() * 3 });
      }
      for (const m of [...men]) if (m.S === L && !m.air && drag?.m !== m && k > .4) {
        if (m.rs.length === 1) { m.air = true; m.vy = v * .2; }   // 눈덩이는 튕겨 올랐다 내려앉고
        else collapse(m);                                          // 눈사람은 흔들림을 못 버티고 무너진다
      }
    }
    if (L.h.length !== n) { L.h = new Float32Array(n); for (let i = 0; i < n; i++) L.h[i] = Math.min(L.cap(i * STEP), 15 + 3 * Math.sin(i * .21) + 2 * Math.sin(i * .57 + 1)); }
  }
  // 눈을 더한다 / 파낸다. 파낸 넓이(px²)를 돌려준다
  function pile(S, x, amount, spread, over = 1) {
    const i = col(S, x);
    for (let j = -spread; j <= spread; j++) { const k = i + j; if (k >= 0 && k < S.h.length) S.h[k] = Math.min(Math.max(S.h[k], S.cap(k * STEP) * over), S.h[k] + amount * (.5 + .5 * Math.cos(Math.PI * j / (spread + 1)))); }
  }
  // 시간이 지나면서 여기저기 불규칙하게 쌓인다 (눈송이가 닿은 자리와는 상관없다)
  const NZ = [Math.random() * 6.28, Math.random() * 6.28];   // 볼 때마다 조금씩 다른 모양으로 쌓이게
  function settleSnow(dt) {
    for (const S of surfaces) {
      if (!S.on) continue;
      let n = S.w / 150 * dt * .22; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);   // 폭 150px마다 1초에 한 번이 조금 안 되게
      while (n-- > 0) {   // 비어 있을수록 빨리, 많이 쌓였을수록 천천히 쌓인다
        const x = S.x0 + Math.random() * S.w, lx = Math.max(0, Math.min(S.w, x - S.x0));
        // 자리마다 잘 쌓이는 곳과 덜 쌓이는 곳이 조금씩 다르고, 가끔은 한 뭉치가 더 내려앉는다
        const lim = S.cap(lx) * (.86 + .14 * Math.sin(lx * .021 + NZ[0]) + .09 * Math.sin(lx * .057 + NZ[1])), full = lim > 0 ? Math.min(1, S.h[col(S, x)] / lim) : 1;
        pile(S, x, (.5 + Math.random() * 1.3) * (Math.random() < .06 ? 2.2 : 1) * 1.7 * (1 - full) ** 1.6, (S === bank ? 5 : 3) + (Math.random() * 9 | 0));
      }
    }
  }
  // 눈덩이의 둥근 밑면이 실제로 닿은 눈만 붙어 올라간다. (x0~x1: 이번에 굴러간 구간, by: 눈덩이 밑바닥 y) 붙은 넓이(px²)를 돌려준다
  function carve(S, x0, x1, r, by) {
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1), a = col(S, lo - r), b = col(S, hi + r); let area = 0;
    for (let k = a; k <= b; k++) {
      const x = S.x0 + k * STEP, d = x - Math.max(lo, Math.min(hi, x)); if (Math.abs(d) >= r) continue;
      const fl = S.floor(Math.min(S.w, k * STEP)), keep = Math.max(S.low, fl - (by - r + Math.sqrt(r * r - d * d)));   // 이 칸에서 눈덩이 아래에 남는 눈 높이
      if (S.h[k] > keep) { area += (S.h[k] - keep) * STEP; S.h[k] = keep; }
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
    const big = rnd() < .12;   // 가끔 크고 흐릿한 눈송이
    return { x: rnd() * (W + 200) - 100, y: anywhere ? rnd() * H : -8, r: big ? 3 + rnd() * 2.2 : .8 + z * 1.9, vy: (big ? 26 : 16) + z * 34, ph: rnd() * 6.28, sw: 5 + rnd() * 16, sp: .5 + rnd() * 1.1, z, soft: big };
  }

  // ── 눈덩이 ── m: { x, y, rs: [아래부터 반지름], S: 놓인 면, air: 공중에 있는지, vy, rot, pop }
  const gnd = m => { const t0 = top(m.S, m.x); return m.h0 === undefined ? t0 : Math.max(t0, m.S.floor(Math.max(0, Math.min(m.S.w, m.x - m.S.x0))) - m.h0); };   // 놓였을 때의 눈 높이. 눈이 깎이면 따라 내려간다
  const restY = m => gnd(m) - m.rs[0] * .86;
  const stackTop = o => gnd(o) + o.rs[0] * .14 - o.rs.reduce((s, r) => s + r * 1.62, 0);
  const near = (m, o) => o !== m && !o.air && Math.abs(o.x - m.x) < Math.max(o.rs[0], m.rs[0]) * .95;
  const under = (m, S) => men.find(o => o.S === S && near(m, o));
  // x 위치에서 아래로 떨어질 때 가장 먼저 닿는 면
  const below = (x, y) => ledges.find(L => within(L, x, 6) && y <= L.floor(x - L.x0) + 4) || bank;   // 네모의 단단한 윗면보다 위에 있으면 그 네모 위
  function stack(m, o) {
    men.splice(men.indexOf(m), 1);
    if (o.rs.length >= 3) return collapse(o, m);
    o.prev = [...o.rs]; o.swap = performance.now();
    o.rs.push(Math.max(8, m.rs[0])); o.rs.sort((a, b) => b - a); o.pop = performance.now();   // 큰 것이 아래로 가게 쌓는다
  }
  // 4단째를 올리면 버티지 못하고 무너진다: 튕겨 나가지 않고 걸쭉하게 주저앉으며 퍼져 뾰족한 눈더미가 된다
  function collapse(o, m, kick = 0) {
    // 눈사람 전체가 그 모양 그대로 한 덩어리 눈이 되고, 가파른 옆구리부터 흘러내리며 서로 합쳐져 눈더미로 주저앉는다
    const S = o.S, top0 = top(S, o.x); let base = top0 + o.rs[0] * .14;
    for (const r of m ? [...o.rs, m.rs[0]] : o.rs) {
      const cy = base - r; base -= r * 1.62;
      for (let k = col(S, o.x - r); k <= col(S, o.x + r); k++) {
        const dx = S.x0 + k * STEP - o.x; if (Math.abs(dx) >= r) continue;
        S.h[k] = Math.max(S.h[k], S.floor(Math.min(S.w, k * STEP)) - (cy - Math.sqrt(r * r - dx * dx)));
      }
    }
    // 무너진 자리 둘레에서만 흘러내린다. 얹은 눈이 많을수록 더 넓게, 더 힘차게 흘러서 한자리에 높이 남지 않는다
    const all = m ? [...o.rs, m.rs[0]] : o.rs, A = all.reduce((a, r) => a + Math.PI * r * r, 0), half = Math.max(o.rs[0] * 3.2, Math.sqrt(A / .85) * 1.35 + Math.max(...all));
    S.flow = 4; S.fit = Math.round(4 + Math.min(10, A / 1500)); S.fa = col(S, o.x - half); S.fb = col(S, o.x + half);
    // 눈·코·단추·팔·목도리는 제자리에서 눈과 함께 내려앉다가 중간쯤에 눈 속으로 사라진다
    const n3 = o.rs.length === 3, g0 = top0 + o.rs[0] * .14, ys = []; let bb = g0; for (const r of o.rs) { ys.push(bb - r); bb -= r * 1.62; }
    const hr = o.rs.at(-1), hy = ys.at(-1), mid = n3 ? 1 : 0, by = ys[mid], br = o.rs[mid], u = o.rs[0];
    const put = (type, x, y, rot = 0) => fx.push({ type, S, x, y, vx: (x - o.x) * .8 + (Math.random() - .5) * 22 + kick * .22, vy: 0, rot, vr: (Math.random() - .5) * 4.5 + kick * .004, dn: 8 + Math.random() * 26, life: 0, max: .48 + Math.random() * .2, r: u, sink: 4 + Math.random() * 6 });
    put('dot', o.x - hr * .3, hy - hr * .2); put('dot', o.x + hr * .3, hy - hr * .2); put('nose', o.x, hy);
    put('dot', o.x, by - br * .1); put('dot', o.x, by + br * .35);
    put('twig', o.x - br - u * .2, by - br * .2, Math.PI + .5); put('twig', o.x + br + u * .2, by - br * .2, -.5);
    if (n3) { put('scarf', o.x, hy + hr * .78); fx.at(-1).hr = hr; fx.at(-1).vx *= .5; fx.at(-1).vr *= .35; }
    puff(o.x - o.rs[0] * .8, top0 - o.rs[0], 11, -1); puff(o.x + o.rs[0] * .8, top0 - o.rs[0], 11, 1); puff(o.x, top0 - o.rs[0] * 3, 6);
    if (kick) { const d = Math.sign(kick); for (const y of ys) puff(o.x + d * o.rs[0] * .4, y, 7, d * 1.6); }   // 맞은 반대쪽으로 눈가루가 튄다
    men.splice(men.indexOf(o), 1);
  }
  // 눈덩이 하나가 그 자리에서 부서져 눈으로 퍼진다
  function crumble(m, S, kick = 0) {
    const r = m.rs[0], y = top(S, m.x);
    add(S, m.x, Math.PI * r * r * .85, Math.max(2, Math.round(r * 1.1 / STEP)));
    S.flow = 3; S.fit = Math.round(4 + Math.min(8, r * r / 480)); S.fa = col(S, m.x - r * 3.4); S.fb = col(S, m.x + r * 3.4);
    puff(m.x - r * .5, y - r * .6, 7 + r * .3, -1); puff(m.x + r * .5, y - r * .6, 7 + r * .3, 1); puff(m.x, y - r * 1.5, 5 + r * .2, Math.sign(kick));
    const i = men.indexOf(m); if (i >= 0) men.splice(i, 1);
    if (drag?.m === m) { drag = null; document.documentElement.style.cursor = ''; }
  }
  // 날아오거나 굴러온 눈덩이에 맞은 눈사람이 무너진다. 맞힌 눈덩이도 같이 부서져 그 더미에 섞인다
  function smash(o, m, kick) {
    const S = o.S, r = m.rs[0], x = Math.max(S.x0, Math.min(S.x0 + S.w, m.x)), i = men.indexOf(m); if (i >= 0) men.splice(i, 1);
    collapse(o, null, kick);
    add(S, x, Math.PI * r * r * .8, Math.max(2, Math.round(r / STEP))); puff(m.x, m.y, 6 + r * .3, Math.sign(kick) * .6);
    S.fa = Math.min(S.fa, col(S, x - r * 3)); S.fb = Math.max(S.fb, col(S, x + r * 3));
  }
  // ── 눈사람이 옆에 놓인 작은 눈덩이를 주워 가까운 다른 눈사람에게 던진다 ──
  // 팔 각도(수평에서 위로): 손을 내려 줍고(0~.45초) → 뒤로 높이 들었다가(~.85초) → 앞으로 휘두르며 던지고(~1초) → 제자리로(~1.35초)
  const ACT = { grab: .45, wind: .85, swing: 1, end: 1.35 }, ease = p => p * p * (3 - 2 * p);
  const actAngle = u => u < ACT.grab ? .5 - 1.25 * ease(u / ACT.grab) : u < ACT.wind ? -.75 + 2.75 * ease((u - ACT.grab) / (ACT.wind - ACT.grab))
    : u < ACT.swing ? 2 - 1.9 * ((u - ACT.wind) / (ACT.swing - ACT.wind)) ** 2 : .1 + .4 * ease(Math.min(1, (u - ACT.swing) / (ACT.end - ACT.swing)));
  const midOf = o => { const ys = []; let b = gnd(o) + o.rs[0] * .14; for (const r of o.rs) { ys.push(b - r); b -= r * 1.62; } const i = o.rs.length === 3 ? 1 : 0; return [ys[i], o.rs[i]]; };
  const hand = (o, sd, A) => { const [by, br] = midOf(o), len = Math.max(9, o.rs[0] * .46); return [o.x + sd * (br * .84 + len * Math.cos(A)), by - br * .08 - len * Math.sin(A)]; };
  const canHold = (o, m) => m.rs[0] <= Math.min(13, Math.max(9.5, o.rs[0] * .42));   // 손에 쥘 수 있을 만큼 작은 것만
  function actors(now, dt) {
    for (const o of men) {
      if (o.rs.length < 2 || o.air) { o.act = null; continue; }
      const a = o.act;
      if (!a) {
        if (now - (o.swap || 0) < 500 || drag?.m === o) continue;
        const T = men.filter(t => t !== o && !t.air && t.rs.length > 1 && Math.abs(t.x - o.x) > 50 && Math.abs(t.x - o.x) < 760).sort((p, q) => Math.abs(p.x - o.x) - Math.abs(q.x - o.x))[0];
        if (!T) continue;
        const m = men.find(m => m.rs.length === 1 && !m.air && !m.roll && !m.held && drag?.m !== m && m.S === o.S && canHold(o, m) && Math.abs(m.x - o.x) < o.rs[0] + 46 && now - (m.pop || 0) > 450);
        if (!m) continue;
        o.act = { m, T, sd: Math.sign(T.x - o.x) || 1, t0: now, x0: m.x, y0: m.y }; m.held = o; m.roll = 0; m.by = undefined;
        continue;
      }
      const u = (now - a.t0) / 1000, m = a.m;
      if (u >= ACT.end) { o.act = null; continue; }
      if (a.thrown) continue;
      if (m.held !== o || !men.includes(m)) { o.act = null; continue; }   // 누가 눈덩이를 가로챘다
      const [hx, hy] = hand(o, a.sd, actAngle(u)), k = ease(Math.min(1, u / ACT.grab));
      m.x = a.x0 + (hx - a.x0) * k; m.y = a.y0 + (hy - a.y0) * k; m.rot += dt * 2;
      if (u >= ACT.wind + (ACT.swing - ACT.wind) * .45) {   // 팔을 앞으로 휘두르는 중간에 손을 떠난다
        a.thrown = true; m.held = null; m.air = true; m.skip = o; m.h0 = undefined;
        const T = men.includes(a.T) && a.T.rs.length > 1 ? a.T : null;
        if (!T) { m.vx = a.sd * 260; m.vy = -260; continue; }   // 맞힐 상대가 그새 없어졌으면 그냥 앞으로 던진다
        const [ty] = midOf(T), dx = T.x - m.x, dy = ty - m.y, tt = Math.max(.3, Math.min(.85, Math.abs(dx) / 560));
        m.vx = dx * .5 / (1 - Math.exp(-.5 * tt)); m.vy = (dy - .5 * 1700 * tt * tt) / tt;   // 공기 저항과 중력을 셈해 상대 몸통에 떨어지게
      }
    }
    for (const m of men) if (m.held && (!men.includes(m.held) || m.held.act?.m !== m)) { m.held = null; m.air = true; m.vx = 0; m.vy = 0; }   // 들고 있던 눈사람이 무너졌으면 떨어진다
  }
  // 눈덩이가 눈사람의 어느 덩이에든 닿았는지
  const touches = (o, m) => { let b = gnd(o) + o.rs[0] * .14; for (const r of o.rs) { if (Math.hypot(m.x - o.x, m.y - (b - r)) < r + m.rs[0] * .9) return true; b -= r * 1.62; } return false; };
  function puff(x, y, n, dir = 0) {   // 눈가루
    for (let i = 0; i < n; i++) fx.push({ type: 'puff', x, y, vx: dir * (30 + Math.random() * 90) + (Math.random() - .5) * 80, vy: -40 - Math.random() * 130, life: 0, max: .45 + Math.random() * .45, r: 1 + Math.random() * 2.2 });
  }
  function add(S, x, area, sp) {   // 넓이만큼의 눈을 x 둘레에 부어 올린다 (더미는 평소 한도보다 높이 솟을 수 있다)
    const i = col(S, x); let sum = 0;
    for (let j = -sp; j <= sp; j++) sum += .5 + .5 * Math.cos(Math.PI * j / (sp + 1));
    for (let j = -sp; j <= sp; j++) { const k = i + j; if (k >= 0 && k < S.h.length) S.h[k] = Math.min(S.cap(k * STEP) * (S === bank ? 1.5 : 2.5), S.h[k] + area * (.5 + .5 * Math.cos(Math.PI * j / (sp + 1))) / (sum * STEP)); }
  }
  function flow(S, dt) {   // 가파른 곳의 눈이 천천히 옆으로 흘러내린다
    if (!(S.flow > 0)) return; S.flow -= dt;
    const h = S.h, n = h.length, lim = 1.05 * STEP, k = Math.min(.5, dt * 7.5), A = S.fa ?? 0, B = Math.min(n - 1, S.fb ?? n - 1);
    for (let it = 0, IT = S.fit || 4; it < IT; it++) for (let a = A; a < B; a++) {
      const i = it % 2 ? A + B - 1 - a : a, d = h[i] - h[i + 1], ex = Math.abs(d) - lim;
      if (ex > 0) { const mv = ex * k * Math.sign(d); h[i] -= mv; h[i + 1] += mv; }
    }
    for (let i = Math.max(1, A); i < B; i++) { const c2 = h[i - 1] + h[i + 1] - 2 * h[i]; if (c2 < -2.4) h[i] += c2 * Math.min(.3, dt * 3); }   // 뾰족한 꼭대기는 둥글게 누그러진다
    if (S !== bank) for (let i = 0; i < n; i++) {   // 네모 가장자리까지 밀려온 눈은 벽처럼 쌓이지 않고 밖으로 떨어진다
      const lx = Math.min(S.w, i * STEP), edge = Math.min(lx, S.w - lx); if (edge > S.rad + 14) { if (i < n / 2) continue; if (S.w - lx > S.rad + 14) { i = Math.max(i, col(S, S.x0 + S.w - S.rad - 14) - 1); continue; } }
      const hold = S.cap(lx) * 1.15 + 1 + edge * .9, over = h[i] - hold; if (over <= 0) continue;   // 끝으로 갈수록 버틸 수 있는 높이가 낮다
      const lose = Math.min(over, over * dt * 9 + 12 * dt); h[i] -= lose;
      if (Math.random() < Math.min(.9, lose * .35)) { const dir = lx < S.w / 2 ? -1 : 1; fx.push({ type: 'puff', x: S.x0 + lx + dir * (2 + Math.random() * 5), y: S.floor(lx) - h[i] - Math.random() * lose, vx: dir * (20 + Math.random() * 70), vy: -10 + Math.random() * 40, g: 760, life: 0, max: .6 + Math.random() * .6, r: 1.1 + Math.random() * 2.4 }); }
    }
  }
  function settle(m, S) {
    m.S = S; m.air = false; m.vy = 0; m.vx = 0; m.pop = performance.now(); m.h0 = S.h[col(S, m.x)];
    const o = under(m, S); if (o) return stack(m, o);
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
  // 눈사람 맨 위 덩이의 가운데 높이
  const topY = o => { let b = gnd(o) + o.rs[0] * .14, y = 0; for (const r of o.rs) { y = b - r; b -= r * 1.62; } return y; };
  const pickTop = (x, y) => men.findLast(o => o.rs.length > 1 && !o.air && Math.hypot(x - o.x, y - topY(o)) < o.rs.at(-1) + 9);
  // 눈사람 맨 위 덩이를 떼어 따로 쥘 수 있는 눈덩이로 만든다
  function takeTop(o) {
    const y = topY(o); o.prev = [...o.rs]; o.swap = performance.now();
    const m = { x: o.x, y, rs: [o.rs.pop()], rot: 0, S: o.S, air: true, vx: 0, vy: 0, pop: 0, tx: o.x, ty: y };
    if (o.rs.length === 1) { o.rot = 0; o.y = restY(o); o.hi = 0; }   // 하나만 남으면 그것도 보통 눈덩이로 돌아간다
    men.push(m); return m;
  }
  function down(e) {
    if (!e.button && treeOn() && !e.target.closest?.('a,button,input,textarea,select,label,dialog') && treeHit(e.clientX, e.clientY)) {
      drag = { tree: true, id: e.pointerId }; tree.hold = e.clientX; document.documentElement.style.cursor = 'grabbing'; return;
    }
    if (e.button || !free(e.target)) return;
    const x = e.clientX, y = e.clientY;
    let m = pick(x, y), lifted = false;
    if (!m) { const o = pickTop(x, y); if (o) { m = takeTop(o); lifted = true; } }
    if (!m) { const S = snowAt(x, y); if (!S) return; m = { x, y, rs: [7], rot: 0, S, air: false, vy: 0, pop: 0 }; men.push(m); if (men.length > 8) men.shift(); }
    if (m.held) { m.held.act = null; m.held = null; }   // 눈사람이 들고 있던 것을 빼앗았다
    m.by = undefined; m.h0 = undefined; m.roll = 0; m.rvx = 0; drag = { m, x, y, id: e.pointerId }; men.splice(men.indexOf(m), 1); men.push(m);
    document.documentElement.style.cursor = 'grabbing'; if (!lifted) step(e);
  }
  // 눈 위에서 x까지 굴린다: 지나간 자리의 눈을 먹은 만큼 커진다
  function roll(m, S, x, dx) {
    if (m.S !== S || m.air) m.by = undefined;
    m.S = S; m.air = false; m.x = x; m.rot += dx / m.rs[0];
    // 눈덩이는 앞쪽 눈에 제 크기만큼만 파묻혀 굴러간다
    const r0 = m.rs[0], lx = Math.max(0, Math.min(S.w, x - S.x0)), fl = S.floor(lx), ahead = top(S, x + Math.sign(dx) * (r0 + STEP));
    let by = Math.min(fl - S.low, (dx || m.by === undefined ? ahead : m.by - r0 * .75) + r0 * .75);
    if (m.by !== undefined) { const lim = Math.abs(dx) * 1.4 + 1.5; by = m.by + Math.max(-lim, Math.min(lim, by - m.by)); }   // 높낮이는 굴러간 만큼만 따라간다
    m.by = by;
    const area = carve(S, x - dx, x, r0, by); m.y = by - r0;
    m.rs[0] = Math.max(m.rs[0], Math.min(S.maxR, Math.sqrt(m.rs[0] ** 2 + area * .3)));   // 이 자리의 한도보다 이미 큰 눈덩이는 더 커지지 않을 뿐, 줄어들지는 않는다
    // 한도까지 커진 뒤에도 눈을 더 먹이면(제 넓이의 4분의 1쯤) 버티지 못하고 부서진다. 그 전에 눈가루가 조금씩 떨어져 알려 준다
    if (m.rs[0] >= S.maxR - .01 && area > 0) {
      m.over = (m.over || 0) + area * .3;
      if (Math.random() < .35) fx.push({ type: 'puff', x: m.x + (Math.random() - .5) * r0 * 1.4, y: m.y - r0 * (.2 + Math.random() * .7), vx: -Math.sign(dx) * (10 + Math.random() * 40), vy: -20 - Math.random() * 50, life: 0, max: .4 + Math.random() * .4, r: 1 + Math.random() * 1.8 });
      if (m.over > Math.PI * m.rs[0] ** 2 * .25) { crumble(m, S, dx); return true; }
    }
  }
  function step(e) {
    const m = drag.m, x = Math.max(8, Math.min(W - 8, e.clientX)), y = e.clientY, dx = x - drag.x;
    {   // 손이 움직이는 빠르기 (던질 때 이 기세로 날아간다)
      const now = performance.now(), gap = Math.max(8, now - (drag.pt || now - 16)), k = 1000 / gap;
      drag.pvx = (drag.pvx || 0) * .5 + dx * k * .5; drag.pvy = (drag.pvy || 0) * .5 + (y - drag.y) * k * .5; drag.pt = now;
    }
    drag.x = x; drag.y = y;
    const S = below(x, y), gy = top(S, x);
    if (y > gy - m.rs[0] * 1.7 - 10) {
      // 눈 위에서 굴리는 중: 지나간 자리의 눈을 먹은 만큼 커진다
      const now = performance.now(), gap = Math.max(8, now - (drag.t || now - 16)); drag.t = now;
      m.rvx = (m.rvx || 0) * .55 + dx / gap * 1000 * .45;   // 굴리던 빠르기 (놓으면 이 기세로 더 굴러간다)
      if (roll(m, S, x, dx)) return;   // 너무 커져서 손안에서 부서졌다
    } else { m.rvx = 0; if (!m.air) { m.vx = 0; m.vy = 0; } m.air = true; m.by = undefined; m.tx = x; m.ty = y; }   // 들어 올림: 손을 살짝 늦게 따라온다
  }
  function move(e) {
    if (e.pointerType === 'mouse') {
      const now = performance.now();
      if (eye && now - eye.t < 120) { const k = 1000 / Math.max(8, now - eye.t); eye.vx += ((e.clientX - eye.x) * k - eye.vx) * .5; eye.vy += ((e.clientY - eye.y) * k - eye.vy) * .5; eye.x = e.clientX; eye.y = e.clientY; eye.t = now; }
      else eye = { x: e.clientX, y: e.clientY, vx: 0, vy: 0, t: now };
    }
    if (drag?.tree) { if (e.pointerId === drag.id) tree.hold = e.clientX; return; }
    if (drag) { if (e.pointerId === drag.id) step(e); return; }
    if (e.pointerType === 'mouse') document.documentElement.style.cursor = treeOn() && treeHit(e.clientX, e.clientY) ? 'grab' : free(e.target) && (pick(e.clientX, e.clientY) || pickTop(e.clientX, e.clientY) || snowAt(e.clientX, e.clientY)) ? 'grab' : '';
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.tree) { drag = null; tree.hold = null; document.documentElement.style.cursor = ''; return; }
    const m = drag.m, drag0 = drag; drag = null; document.documentElement.style.cursor = '';
    if (!m.air && Math.abs(m.rvx || 0) > 90 && performance.now() - (drag0.t || 0) < 90) m.roll = Math.max(-900, Math.min(900, m.rvx));   // 굴리다 놓으면 그 기세로 더 굴러간다
    else if (!m.air) settle(m, m.S);   // 들고 있었으면 가던 기세대로 날아가 떨어지다가 닿는 곳에 놓인다
    else {
      // 던지기: 손을 휘두르던 빠르기 그대로(조금 더 세게) 날아간다. 손을 멈췄다 놓으면 그냥 떨어진다
      if (performance.now() - (drag0.pt || 0) < 90) { const a = m.vx || 0, b = m.vy || 0, px = drag0.pvx * 1.25, py = drag0.pvy * 1.25; if (Math.hypot(px, py) > Math.hypot(a, b)) { m.vx = px; m.vy = py; } }
      const v = Math.hypot(m.vx || 0, m.vy || 0), k = v > 1700 ? 1700 / v : 1; m.vx = (m.vx || 0) * k; m.vy = (m.vy || 0) * k; m.skip = men.find(o => o !== m && !o.air && o.rs.length > 1 && touches(o, m));   // 놓는 순간 닿아 있던 눈사람(방금 머리를 떼어 낸 것)은 맞힌 것으로 치지 않는다
    }
  }
  addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });   // 굴리는 동안은 화면이 따라 움직이지 않게
  addEventListener('selectstart', e => { if (drag) e.preventDefault(); });

  function physics(dt) {
    // 무너지는 눈덩이: 아래로 녹아내리듯 내려앉으면서 그만큼 눈더미가 차오른다
    for (const b of [...bits]) {
      if ((b.wait -= dt) > 0) continue;
      b.t += dt; const p = Math.min(1, b.t / b.D), e = p * p * (3 - 2 * p);
      b.x = Math.max(4, Math.min(W - 4, b.x0 + b.dx * e)); b.y = b.y0 + (top(b.S, b.x) + b.r * .1 - b.y0) * e ** 1.4;
      add(b.S, b.x, b.area * (e - b.e), Math.max(2, Math.round(b.r * (.7 + e * .5) / STEP))); b.e = e; b.p = p;
      if (p >= 1) bits.splice(bits.indexOf(b), 1);
    }
    for (const S of surfaces) if (S.on) flow(S, dt);
    const es = eye && eye.vx !== undefined ? Math.hypot(eye.vx, eye.vy) : 0;
    if (es > 140 && !drag && performance.now() - eye.t < 120) {   // 마우스가 눈 겉을 스치면 그 세기만큼 눈이 털려 날린다
      const S = ledges.find(L => within(L, eye.x) && eye.y > top(L, eye.x) - 10 && eye.y < L.floor(eye.x - L.x0) + 4) || (eye.y > top(bank, eye.x) - 10 ? bank : null);
      if (S) {
        const k = Math.min(1, es / 1200), a = col(S, eye.x - 9), b = col(S, eye.x + 9);
        for (let i = a; i <= b; i++) {
          const fl = S.floor(Math.min(S.w, i * STEP)), reach = Math.max(S.low, fl - eye.y - 4), over = S.h[i] - reach; if (over <= 0) continue;   // 마우스가 닿은 높이 위쪽의 눈만
          const lose = Math.min(over, 2 + over * k * dt * 14); S.h[i] -= lose;
          if (Math.random() < .25 + k * .5) fx.push({ type: 'puff', x: S.x0 + i * STEP, y: fl - S.h[i] - Math.random() * lose, vx: eye.vx * (.15 + Math.random() * .25) + (Math.random() - .5) * 40, vy: -30 - Math.random() * 90 + eye.vy * .2, life: 0, max: .5 + Math.random() * .5, r: .9 + Math.random() * 2 });
        }
      }
    }
    for (const f of [...fx]) {
      f.life += dt; if (f.life >= f.max) { fx.splice(fx.indexOf(f), 1); continue; }
      if (f.type === 'puff' && es > 80) { const dx = f.x - eye.x, dy = f.y - eye.y, d2 = dx * dx + dy * dy; if (d2 < 8100) { const w = (1 - Math.sqrt(d2) / 90) * dt * 7; f.vx += eye.vx * w; f.vy += eye.vy * w; } }
      if (f.type === 'puff') { f.vy += (f.g || 520) * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-dt * 2.5); continue; }
      const gy = top(f.S, f.x) + f.sink;   // 눈 겉에 반쯤 묻힌 채로, 더미가 내려앉는 만큼 같이 내려간다
      // 제자리(눈사람 앞면)에 박힌 채로 있다가, 무너지는 눈의 윗면이 그보다 낮아지면 그때부터 눈과 함께 내려간다
      f.x += f.vx * dt; f.vx *= Math.exp(-dt * 3); if (gy > f.y) { const tw = f.type === 'twig'; f.y += Math.min(gy - f.y, (gy - f.y) * dt * (tw ? 4 : 14) + (tw ? 12 : 30) * dt); f.rot += f.vr * dt * (tw ? .5 : 1); }   // 팔은 밑의 눈이 먼저 빠지므로 더 천천히 따라 내려간다
      else { f.dn = (f.dn || 26) + 55 * dt; f.y += f.dn * dt; f.rot += f.vr * dt * .8; }   // 눈 속에 있는 동안에도 저마다 다른 빠르기로 흘러내려, 얼굴 모양이 그대로 유지되지 않고 흩어진다
    }
    actors(performance.now(), dt);
    for (const m of [...men]) {
      if (m.held) continue;   // 눈사람 손에 들려 있다
      if (!m.S.on && !m.air) { m.air = true; m.S = bank; }                                  // 놓여 있던 네모가 사라졌다
      if (!m.air && m.S !== bank && !within(m.S, m.x, m.S.rad * .35)) { m.air = true; m.vx = m.roll || 0; m.vy = 0; m.roll = 0; m.by = undefined; }     // 네모 끝에서 굴러떨어진다
      if (drag?.m === m) {
        if (m.air && m.tx !== undefined) {   // 무게가 있는 것처럼 손을 뒤따라온다
          m.vx = (m.vx || 0) + ((m.tx - m.x) * 700 - (m.vx || 0) * 46) * dt; m.vy = (m.vy || 0) + ((m.ty - m.y) * 700 - (m.vy || 0) * 46) * dt;
          m.x += m.vx * dt; m.y += m.vy * dt; m.rot += m.vx / m.rs[0] * dt * .5;
        }
        continue;
      }
      if (!m.air && !m.roll && (m.x < -m.rs[0] * .7 || m.x > W + m.rs[0] * .7)) { men.splice(men.indexOf(m), 1); continue; }   // 화면 밖에 멈춘 것은 치운다
      if (!m.air && m.roll) {   // 손을 떠나 혼자 굴러가는 중: 눈을 먹으며 점점 느려지다 멈춘다
        const dx = m.roll * dt, x = m.x + dx;
        if (x < -m.rs[0] - 30 || x > W + m.rs[0] + 30) { men.splice(men.indexOf(m), 1); continue; }   // 화면 밖으로 굴러 나가면 그대로 사라진다
        const hit = men.find(o => o !== m && !o.air && o.S === m.S && Math.abs(o.x - x) < (o.rs[0] + m.rs[0]) * .9);
        if (hit && hit.rs.length > 1 && Math.abs(m.roll) > 110) { smash(hit, m, m.roll); continue; }   // 세게 굴러와 눈사람을 들이받으면 무너뜨린다
        if (hit) { m.roll = 0; settle(m, m.S); continue; }   // 살살 닿으면 멈춘다
        const by0 = m.by, r0 = m.rs[0]; if (roll(m, m.S, x, dx)) continue;
        m.roll *= Math.exp(-dt * (2.8 + m.rs[0] * .05)) * (r0 / m.rs[0]) ** 2;   // 눈을 먹어 무거워진 만큼, 그리고 눈에 파묻혀 굴러가는 만큼 느려진다
        if (by0 !== undefined && dx) m.roll += Math.max(-1.2, Math.min(1.2, (m.by - by0) / Math.abs(dx))) * Math.sign(dx) * 1500 * dt;   // 오르막에서는 힘이 빠지고(멈췄다 되굴러 내려오기도 한다) 내리막에서는 붙는다
        if (m.S !== bank && !within(m.S, m.x, m.S.rad * .35)) { m.air = true; m.vx = m.roll; m.vy = 0; m.roll = 0; m.by = undefined; continue; }   // 네모 끝을 넘으면 그대로 날아 떨어진다
        if (Math.abs(m.roll) < 22 && Math.abs(m.by - by0) < 1) { m.roll = 0; settle(m, m.S); }
        continue;
      }
      if (!m.air) { m.y = restY(m); continue; }
      m.vy += 1700 * dt; m.y += m.vy * dt; m.vx = (m.vx || 0) * Math.exp(-dt * .5); m.x += m.vx * dt; m.rot += (m.vx / m.rs[0] + 1.5) * dt;
      if (m.x < -m.rs[0] - 30 || m.x > W + m.rs[0] + 30) { men.splice(men.indexOf(m), 1); continue; }   // 화면 밖으로 날아가면 그대로 사라진다
      // 던진 눈덩이가 옆으로 날아가다 눈사람에 맞으면 무너뜨린다 (위에서 곧게 떨어뜨리면 지금처럼 쌓인다)
      if (Math.abs(m.vx) > 170 && Math.hypot(m.vx, m.vy) > 320) { const o = men.find(o => o !== m && o !== m.skip && !o.air && o.rs.length > 1 && touches(o, m)); if (o) { smash(o, m, m.vx); continue; } }
      const S = below(m.x, m.y - m.rs[0]), o = under(m, S), land = o ? stackTop(o) - m.rs[0] * .7 : top(S, m.x) - m.rs[0] * .86;
      if (m.y >= land) {
        m.y = land;
        if (!o && m.vy > 620) {   // 꽤 높은 데서 맨눈 위로 떨어지면 뭉개져 눈으로 퍼진다
          const r = m.rs[0]; add(S, m.x, Math.PI * r * r * .8, Math.max(2, Math.round(r * 1.1 / STEP)));
          S.flow = 2.5; S.fit = 4; S.fa = col(S, m.x - r * 3); S.fb = col(S, m.x + r * 3);
          puff(m.x - r * .5, land + r * .5, 6 + r * .3, -1); puff(m.x + r * .5, land + r * .5, 6 + r * .3, 1);
          men.splice(men.indexOf(m), 1); continue;
        }
        if (m.vy > 250) puff(m.x, m.y + m.rs[0] * .7, 5);
        settle(m, S);
      }
    }
  }

  // ── 그리기 ──
  // 눈덩이: 손으로 뭉친 것처럼 살짝 울퉁불퉁하고, 딱딱한 테두리 없이 아래쪽에만 옅은 그늘이 진다
  // 눈 질감: 고운 알갱이 무늬를 눈 위에 한 겹 덧입힌다
  const grains = {};
  function grain(q, isDark) {
    const k = isDark ? 'd' : 'l';
    if (!grains[k]) {
      const t = document.createElement('canvas'); t.width = t.height = 96; const x = t.getContext('2d');
      for (let i = 0; i < 300; i++) { x.fillStyle = Math.random() < .5 ? (isDark ? 'rgba(96,112,128,' : 'rgba(132,160,196,') + (.07 + Math.random() * .12) + ')' : 'rgba(255,255,255,' + (.2 + Math.random() * .4) + ')'; x.beginPath(); x.arc(Math.random() * 96, Math.random() * 96, .35 + Math.random() * .5, 0, 6.2832); x.fill(); }
      grains[k] = t;
    }
    return q.createPattern(grains[k], 'repeat');
  }
  function blob(q, x, y, r, ph) {
    q.beginPath();
    for (let i = 0; i <= 28; i++) { const a = i / 28 * 6.2832, rr = r * (1 + .035 * Math.sin(2 * a + ph * .7) + .028 * Math.sin(3 * a + ph) + .018 * Math.sin(4 * a - ph * 1.7) + .008 * Math.sin(7 * a + ph * 2.3)); q[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    q.closePath();
  }
  function ball(x, y, r, c, rot, q = g, plain) {
    const ph = rot === undefined ? x * .013 + r : rot;
    blob(q, x, y, r, ph);
    const sh = q.createRadialGradient(x - r * .3, y - r * .45, r * .2, x, y + r * .1, r * 1.08);
    sh.addColorStop(0, c.snow); sh.addColorStop(1, c.snow);   // 가장자리를 어둡게 하지 않는다: 공처럼 튀어나와 보이지 않게 평평하게
    if (c.glow) { q.shadowColor = c.glow; q.shadowBlur = 10; }   // 밝은 화면에서는 선 대신 옅은 번짐으로 배경과 구분한다
    q.fillStyle = sh; q.fill(); q.shadowBlur = 0; q.shadowColor = 'transparent'; q.fillStyle = grain(q, c.dark); q.fill();
    const lo = q.createLinearGradient(0, y - r * .1, 0, y + r);   // 아래쪽 그늘
    lo.addColorStop(0, 'rgba(0,0,0,0)'); lo.addColorStop(1, c.deep); q.fillStyle = lo; q.fill();
    const hi = q.createRadialGradient(x - r * .32, y - r * .42, 0, x - r * .32, y - r * .42, r * .7);   // 위쪽에 부드러운 빛
    hi.addColorStop(0, 'rgba(255,255,255,0)'); hi.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = hi; q.fill();
  }
  // ── 크리스마스 트리 (데스크톱 왼쪽 아래) ── 눈이 조금씩 얹히고, 잡아 흔들거나 마우스가 스치면 세기만큼 털린다
  const tree = { x: 172, ang: 0, v: 0, snow: .7, hold: null, planted: false, grow: 1, lit: 1, by: null };
  const desk = () => !phone && innerWidth >= 1000 && innerHeight >= 560;
  const treeOn = () => desk() || tree.planted;          // 폰에서는 누가 와서 심어 준 뒤에만 있다
  const treeSc = () => desk() ? 1 : .78;                 // 폰의 트리는 작다
  const treeBase = () => desk() || tree.by === null ? H - 20 : tree.by;
  const treeHit = (x, y) => { const by = treeBase(), k = treeSc(); return Math.abs(x - tree.x) < (48 * (1 - Math.max(0, by - 20 * k - y) / (150 * k)) + 6) * k + 8 && y < by && y > by - 136 * k; };
  const TIERS = [[46, -16, -64, '#2c6a51'], [38, -44, -88, '#327559'], [29, -68, -108, '#388061'], [19, -90, -126, '#3e8b69']];   // 반폭, 밑단 y, 꼭대기 y, 색
  const BULBS = ['#f6c453', '#e8594e', '#62b0ea', '#f39a4a', '#f4f1e6'];
  function drawTree(c, t, dt) {
    if (!treeOn()) return;
    const L0 = ledges[0]; if (desk()) tree.x = L0?.on ? Math.max(126, Math.min(L0.x0 - 60, 230)) : 150;   // 의견 버튼과 카드 사이 빈자리
    const sc0 = treeSc(), lit = desk() ? 1 : tree.lit, gr = desk() ? 1 : tree.grow, sc = sc0 * (gr <= 0 ? 0 : gr < 1 ? 1 + 2.2 * (gr - 1) ** 3 + 1.2 * (gr - 1) ** 2 : 1);   // 심을 때는 쑥 솟았다가 살짝 넘치고 자리 잡는다
    if (sc <= 0) return;
    if (!desk() && tree.by !== null) { const want = Math.min(H - 5, top(bank, tree.x) + 7); if (want > tree.by) tree.by += Math.min(want - tree.by, (want - tree.by) * dt * 9 + 20 * dt); }   // 폰: 발밑 눈이 깎이면 뜨지 않고 따라 내려앉는다
    const T = tree, by = treeBase(), q = og, prev = T.ang;
    if (T.hold !== null) { const want = Math.max(-.3, Math.min(.3, (T.hold - T.x) / 160)); T.ang += (want - T.ang) * Math.min(1, dt * 18); T.v = (T.ang - prev) / Math.max(dt, .004); }
    else {
      if (eye && eye.vx !== undefined && treeHit(eye.x, eye.y)) T.v += Math.max(-900, Math.min(900, eye.vx)) * dt * .011;   // 마우스가 스치면 그 세기만큼 흔들린다
      T.v += (-T.ang * 95 - T.v * 4.2) * dt; T.ang += T.v * dt;
    }
    T.ang = Math.max(-.36, Math.min(.36, T.ang));
    T.snow = Math.min(1, T.snow + dt / 55);
    const shake = Math.abs(T.v);
    if (shake > .45 && T.snow > .02) {   // 흔들리는 세기만큼 눈이 털려 떨어진다
      const lose = Math.min(T.snow, shake * dt * .45); T.snow -= lose;
      let n = lose * 170; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      while (n-- > 0) { const u = Math.random(), hgt = (20 + u * 100) * sc0, half = 44 * (1 - u * .82) * sc0; fx.push({ type: 'puff', x: T.x + (Math.random() * 2 - 1) * half + hgt * Math.sin(T.ang), y: by - hgt, vx: T.v * 55 + (Math.random() - .5) * 50, vy: Math.random() * 40, g: 640, life: 0, max: .7 + Math.random() * .7, r: 1 + Math.random() * 2.2 }); }
    }
    q.save(); q.beginPath(); q.moveTo(T.x - 90, 0);   // 눈 위로 나온 부분만 보인다
    for (let x = T.x - 90; x <= T.x + 90; x += STEP) q.lineTo(x, top(bank, x) + 2);
    q.lineTo(T.x + 90, 0); q.closePath(); q.clip();
    q.translate(T.x, by); q.rotate(T.ang * .55); q.scale(sc, sc);
    q.fillStyle = c.dark ? '#6a5746' : '#6f5a47'; q.beginPath(); q.roundRect(-5, -24, 10, 26, 3); q.fill();
    const sa = Math.min(1, T.snow * 3);
    TIERS.forEach(([hw, b, tip, col], i) => {
      q.translate(0, b); q.rotate(T.ang * .22); q.translate(0, -b);   // 위로 갈수록 더 휜다
      q.fillStyle = col; q.beginPath(); q.moveTo(0, tip);
      q.quadraticCurveTo(hw * .45, (tip + b) / 2 + 4, hw, b - 2); q.quadraticCurveTo(hw * 1.02, b + 3, hw * .8, b + 2);
      q.quadraticCurveTo(hw * .4, b + 8, 0, b + 5); q.quadraticCurveTo(-hw * .4, b + 8, -hw * .8, b + 2);
      q.quadraticCurveTo(-hw * 1.02, b + 3, -hw, b - 2); q.quadraticCurveTo(-hw * .45, (tip + b) / 2 + 4, 0, tip); q.fill();
      if (sa > 0) {   // 가지 위에 얹힌 눈
        const k = .28 + .42 * T.snow, ry = tip + (b - tip) * k, rx = hw * k * .95;
        q.globalAlpha = sa; q.fillStyle = c.snow; q.beginPath(); q.moveTo(0, tip - 1.5);
        q.quadraticCurveTo(rx * .55, (tip + ry) / 2, rx, ry); q.quadraticCurveTo(rx * .6, ry + 5, rx * .3, ry - 1); q.quadraticCurveTo(0, ry + 6, -rx * .3, ry - 1);
        q.quadraticCurveTo(-rx * .6, ry + 5, -rx, ry); q.quadraticCurveTo(-rx * .55, (tip + ry) / 2, 0, tip - 1.5); q.fill();
        for (const s of [-1, 1]) { q.beginPath(); q.ellipse(s * hw * .78, b - 2.5, 3 + 4 * T.snow, 2 + 2 * T.snow, 0, 0, 6.2832); q.fill(); }
        q.globalAlpha = 1;
      }
      const n = 4 - (i > 1 ? 1 : 0) - (i > 2 ? 1 : 0);   // 전구: 천천히 반짝인다
      for (let j = 0; j < n; j++) {
        const u = n === 1 ? .5 : j / (n - 1), bx = hw * (-.62 + 1.24 * u) * .9, byy = b - 9 + Math.sin(u * Math.PI) * 5 - (i % 2 ? 3 : 0), a = .55 + .45 * Math.sin(t / 520 + i * 1.7 + j * 2.3), col2 = BULBS[(i * 2 + j) % BULBS.length];
        q.fillStyle = col2; q.globalAlpha = a * .22 * lit; q.beginPath(); q.arc(bx, byy, 6, 0, 6.2832); q.fill();
        q.globalAlpha = (.65 + .35 * a) * (.25 + .75 * lit); q.beginPath(); q.arc(bx, byy, 2.3, 0, 6.2832); q.fill(); q.globalAlpha = 1;
      }
    });
    // 별
    const sy = -131, tw = .75 + .25 * Math.sin(t / 700);
    q.fillStyle = '#f6c453'; q.globalAlpha = .22 * tw * lit; q.beginPath(); q.arc(0, sy, 12, 0, 6.2832); q.fill(); q.globalAlpha = 1;
    q.globalAlpha = lit; q.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2 ? 3.4 : 7.5) * (.4 + .6 * lit); q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, sy + Math.sin(a) * rr); } q.closePath(); q.fill();
    q.restore();
  }
  // ── 트리를 심어 주고 가는 손님 (폰에서 '다음 수업'을 누르면 한 번) ── 걷는 사람, 눈 위 제트스키, 순록 썰매 중 하나
  let guest = null;
  function callGuest() {
    if (desk() || guest || tree.planted || W < 200) return;
    const kind = ['walk', 'jet', 'sleigh'][Math.random() * 3 | 0];
    tree.x = Math.round(W * .5); tree.grow = 0; tree.lit = 0; tree.snow = 0; tree.ang = 0; tree.v = 0;
    guest = { kind, x: -90, y: top(bank, 0), st: 'in', t0: 0, v: 0, ph: 0,
      speed: { walk: 50, jet: 250, sleigh: 118 }[kind], stop: tree.x - { walk: 22, jet: -42, sleigh: -52 }[kind], work: { walk: 2700, jet: 1300, sleigh: 2000 }[kind] };
  }
  document.getElementById('nx')?.addEventListener('click', callGuest);
  const rr = (q, x, y, w, h, r) => { q.beginPath(); q.roundRect(x, y, w, h, r); q.fill(); };
  const dot = (q, x, y, r) => { q.beginPath(); q.arc(x, y, r, 0, 6.2832); q.fill(); };
  const ln = (q, ...p) => { q.beginPath(); q.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) q.lineTo(p[i], p[i + 1]); q.stroke(); };
  const sprig = (q, x, y, a, k = 1) => { q.save(); q.translate(x, y); q.rotate(a); q.fillStyle = '#327559'; q.beginPath(); q.moveTo(0, -17 * k); q.lineTo(6.5 * k, 0); q.lineTo(-6.5 * k, 0); q.closePath(); q.fill(); q.fillStyle = '#6f5a47'; q.fillRect(-1, 0, 2, 4 * k); q.restore(); };   // 들고 온 작은 나무
  function drawGuest(c, t, dt) {
    const G = guest; if (!G) return;
    const q = og, moving = G.st !== 'work';
    // 움직임: 들어와서 자리 앞에 멈추고, 심고, 다시 떠난다
    if (G.st === 'in') { G.v = Math.min(G.speed, Math.max(34, (G.stop - G.x) * 3.2)); G.x += G.v * dt; if (G.x >= G.stop - 1) { G.st = 'work'; G.t0 = t; G.v = 0; tree.planted = true; tree.by = top(bank, tree.x) + 7; } }
    else if (G.st === 'work') {
      const k = (t - G.t0) / G.work; tree.grow = Math.max(0, Math.min(1, (k - .22) / .45));
      if (k > .2 && k < .3 && Math.random() < .5) puff(tree.x + (Math.random() - .5) * 16, tree.by - 6, 1);   // 눈을 헤치고 심는다
      tree.lit = Math.max(0, Math.min(1, (k - .72) / .2));   // 다 심고 나면 전구가 켜진다
      if (k >= 1) { G.st = 'out'; tree.grow = 1; tree.lit = 1; }
    } else { G.v = Math.min(G.speed * 1.2, G.v + G.speed * 2.4 * dt); G.x += G.v * dt; if (G.x > W + 150) { guest = null; return; } }
    G.ph += (moving ? G.v : 0) * dt;
    G.y += (top(bank, G.x) - G.y) * Math.min(1, dt * 12);
    if (G.kind !== 'walk' && moving && G.v > 60 && Math.random() < .5) fx.push({ type: 'puff', x: G.x - (G.kind === 'jet' ? 24 : 34), y: G.y - 2, vx: -G.v * .25 + (Math.random() - .5) * 40, vy: -30 - Math.random() * 70, life: 0, max: .35 + Math.random() * .35, r: 1 + Math.random() * 1.8 });   // 뒤로 날리는 눈
    const has = G.st === 'in' || (G.st === 'work' && (t - G.t0) / G.work < .22), wk = G.st === 'work' ? Math.sin(Math.min(1, (t - G.t0) / G.work) * Math.PI) : 0;   // has: 아직 나무를 들고 있다, wk: 심느라 숙인 정도
    q.save(); q.translate(G.x, G.y + 1); q.scale(1, 1); q.lineCap = q.lineJoin = 'round';
    const still = G.st === 'work' ? Math.min(1, wk * 3) : 0;
    if (G.kind === 'walk') {
      const hop = still ? Math.abs(Math.sin(t / 140)) * 5 * still : moving ? Math.abs(Math.cos(G.ph * .3)) * 1.4 : 0;
      q.save(); q.translate(-18, -hop); q.scale(.66, .66); buddy(q, { coat: '#62b0ea', hat: '#f4f1e6', pom: '#d2504a', step: moving ? G.ph * .3 : 0, hands: still }); q.restore();   // 뒤따라오는 꼬마: 심을 때는 신나서 폴짝거린다
      q.translate(0, moving ? -Math.abs(Math.cos(G.ph * .17)) * 1.2 : 0);
      if (has) sprig(q, 11, -9, .3);
      buddy(q, { coat: '#e3ad52', hat: '#d2504a', pom: '#f4f1e6', step: moving ? G.ph * .17 : 0, lean: wk * .45 });
    } else if (G.kind === 'jet') {
      q.translate(0, (moving ? Math.sin(G.ph * .07) * 1.1 : 0) - 1.5); q.rotate(moving ? -.05 - G.v / 5500 : 0);
      if (has) sprig(q, -26, -11, -1.15, .95);   // 뒤에 싣고 온 나무
      q.fillStyle = '#2b3640'; rr(q, -25, -7, 27, 8, 4);   // 무한궤도
      q.strokeStyle = '#2b3640'; q.lineWidth = 2.8; q.beginPath(); q.moveTo(10, .5); q.lineTo(29, .5); q.quadraticCurveTo(34, .5, 35, -4); q.stroke(); ln(q, 21, 0, 18, -7);   // 스키
      q.fillStyle = '#d2504a'; rr(q, -25, -14, 32, 9, 4.5); q.beginPath(); q.ellipse(15, -10.5, 15, 6.2, -.14, 0, 6.2832); q.fill();   // 몸체
      q.fillStyle = 'rgba(200,226,244,.6)'; q.beginPath(); q.moveTo(11, -16); q.quadraticCurveTo(13, -25, 18, -23); q.lineTo(19, -15.5); q.closePath(); q.fill();   // 바람막이
      const fl = moving ? Math.min(1, G.v / 220) : 0;   // 뒤에 탄 강아지: 달리면 귀가 뒤로 날린다
      q.fillStyle = '#e0b072'; dot(q, -17, -18, 5.2); dot(q, -14, -24.5, 4.8);
      q.fillStyle = '#9a6b45'; q.beginPath(); q.ellipse(-17.5 - fl * 2.5, -25 - fl * 1.5, 2.2, 4, .5 + fl * .9, 0, 6.2832); q.fill();
      q.fillStyle = '#1b2527'; dot(q, -12.6, -25.3, .9); dot(q, -9.6, -24, 1.1);
      q.save(); q.translate(-3, -9.5); buddy(q, { coat: '#4f86c6', hat: '#f6c453', pom: '#f6c453', lean: .22 - wk * .2, feet: false }); q.restore();
    } else {
      const gal = Math.sin(G.ph * .13), bob = moving ? Math.abs(gal) * 2 : 0;
      q.save(); q.translate(47, -bob);   // 순록
      q.fillStyle = '#7a5538'; for (const [lx, sg] of [[-9, 1], [-4, -1], [5, -1], [10, 1]]) rr(q, lx - 1.5 + (moving ? gal * 3.5 * sg : 0), -9, 3.2, 9, 1.6);
      q.fillStyle = '#a97448'; rr(q, -13, -21, 26, 13, 6.5); dot(q, 15, -26, 6.2);
      q.fillStyle = '#f4f1e6'; dot(q, -13, -15.5, 2.3);
      q.strokeStyle = '#7a5538'; q.lineWidth = 1.8; ln(q, 13, -31, 11, -38); ln(q, 11.5, -35.5, 8, -38); ln(q, 16.5, -31.5, 19, -38); ln(q, 18, -35.5, 21.5, -37);   // 뿔
      q.fillStyle = '#1b2527'; dot(q, 17, -27, 1); q.fillStyle = '#3b2a1e'; dot(q, 21, -24.6, 1.5);
      q.restore();
      q.strokeStyle = '#d9b25c'; q.lineWidth = 1.3; ln(q, 54, -20 - bob, 10, -17);   // 고삐
      q.translate(-8, moving ? Math.sin(G.ph * .09) * .8 : 0);   // 썰매
      if (has) sprig(q, -21, -16, -.5, 1.05);
      q.strokeStyle = '#d9b25c'; q.lineWidth = 2.4; q.beginPath(); q.moveTo(-26, 0); q.lineTo(22, 0); q.quadraticCurveTo(30, 0, 29, -7); q.stroke();
      q.fillStyle = '#c94a40'; q.beginPath(); q.moveTo(-27, -21); q.quadraticCurveTo(-29, -3, -17, -3); q.lineTo(16, -3); q.quadraticCurveTo(26, -3, 26, -14); q.quadraticCurveTo(16, -12, 10, -11); q.lineTo(-13, -11); q.quadraticCurveTo(-21, -12, -27, -21); q.fill();
      q.save(); q.translate(-1, -7); buddy(q, { coat: '#c94a40', hat: '#c94a40', pom: '#f4f1e6', lean: wk * .2, feet: false, beard: true }); q.restore();   // 산타
    }
    q.restore();
  }
  // 손님들의 공통 모습: 동글동글한 몸과 큰 머리, 털모자. 발치가 원점
  function buddy(q, { coat, hat, pom, step = 0, lean = 0, hands = 0, feet = true, beard = false }) {
    const sw = Math.sin(step);
    if (feet) { q.fillStyle = '#34465a'; rr(q, -5.5 + sw * 3.5, -4.5, 5.5, 5, 2.2); rr(q, 0 - sw * 3.5, -4.5, 5.5, 5, 2.2); }
    q.save(); q.translate(0, -4); q.rotate(lean);
    q.fillStyle = coat; rr(q, -7, -17, 14, 18, 7);
    if (hands) { dot(q, -8.5, -11 - hands * 9, 2.7); dot(q, 8.5, -11 - hands * 9, 2.7); }   // 만세
    q.fillStyle = '#f3d2b3'; dot(q, .5, -22, 7);
    if (beard) { q.fillStyle = '#f4f1e6'; q.beginPath(); q.arc(.8, -20.5, 7.2, Math.PI * .1, Math.PI * .95); q.closePath(); q.fill(); }
    q.fillStyle = hat; q.beginPath(); q.arc(.5, -23.5, 7.4, Math.PI, 0); q.closePath(); q.fill();
    if (beard) { q.fillStyle = '#f4f1e6'; rr(q, -7.2, -25, 15.4, 3, 1.5); }
    q.fillStyle = pom; dot(q, .5, -31.5, 2.5);
    q.fillStyle = '#1b2527'; dot(q, 3.8, -21.8, 1);
    q.restore();
  }
  // 목도리: 목에 감긴 부분과 술 달린 자락 (cx: 가운데, ny: 목 높이, hr: 머리 반지름)
  function scarf(g, cx, ny, hr) {
    const w = Math.max(3.5, hr * .42), sx = cx + hr * .42;
    g.lineCap = 'round'; g.strokeStyle = '#c4443e'; g.lineWidth = w;   // 뒤쪽 자락
    g.beginPath(); g.moveTo(sx, ny); g.quadraticCurveTo(sx + hr * .28, ny + hr * .5, sx + hr * .12, ny + hr * 1.05); g.stroke();
    g.strokeStyle = '#dc5a50';   // 목에 감긴 부분
    g.beginPath(); g.moveTo(cx - hr * .78, ny - hr * .18); g.quadraticCurveTo(cx, ny + hr * .34, cx + hr * .78, ny - hr * .18); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = Math.max(1, w * .18);   // 결
    g.beginPath(); g.moveTo(cx - hr * .6, ny - hr * .16); g.quadraticCurveTo(cx, ny + hr * .22, cx + hr * .6, ny - hr * .16); g.stroke();
    g.strokeStyle = '#c4443e'; g.lineWidth = Math.max(1, w * .22);   // 술
    for (const d of [-.3, 0, .3]) { g.beginPath(); g.moveTo(sx + hr * .12 + d * w, ny + hr * 1.05 + w * .3); g.lineTo(sx + hr * .1 + d * w * 1.3, ny + hr * 1.05 + w * .75); g.stroke(); }
  }
  function man(m, c, t) {
    const k = m.pop ? Math.min(1, (t - m.pop) / 240) : 1, pop = 1 + Math.sin(k * Math.PI) * .03;   // 놓일 때 살짝 통통
    if (m.rs.length === 1) {
      const held = drag?.m === m, o = held && !m.air ? under(m, m.S) : null, q = m.air ? og : g;
      const y = o ? stackTop(o) - m.rs[0] * .7 : m.y;   // 다른 눈덩이 위를 지나갈 때는 올라탄다
      if (held || m.air) m.y = y;
      const gy = m.air ? y + m.rs[0] : gnd(m);
      q.save(); q.translate(m.x, gy); q.scale(pop, 2 - pop); q.translate(-m.x, -gy);
      if (m.air) { const v = Math.hypot(m.vx || 0, m.vy || 0), k = 1 + Math.min(.03, v / 30000), a = Math.atan2(m.vy || 0, m.vx || 0); q.translate(m.x, y); q.rotate(a); q.scale(k, 1 / k); q.rotate(-a); q.translate(-m.x, -y); }
      ball(m.x, y, m.rs[0], c, m.rot, q); q.restore(); return;
    }
    const gy = gnd(m), ys = []; let base = gy + m.rs[0] * .14;
    for (const r of m.rs) { ys.push(base - r); base -= r * 1.62; }
    g.save(); g.translate(m.x, gy); g.scale(pop, 2 - pop); g.translate(-m.x, -gy);
    m.rs.forEach((r, i) => {
      ball(m.x, ys[i], r, c);
      const up = m.rs[i + 1]; if (!up) return;
      g.save(); blob(g, m.x, ys[i], r, m.x * .013 + r); g.clip();
      const cy = ys[i + 1] + up * .8, sh = g.createRadialGradient(m.x, cy, up * .2, m.x, cy, up * 1.15);
      sh.addColorStop(0, c.deep); sh.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sh; g.translate(m.x, cy); g.scale(1, .55); g.translate(-m.x, -cy); g.beginPath(); g.arc(m.x, cy, up * 1.15, 0, 6.2832); g.fill(); g.restore();
    });
    // 눈덩이를 올리면 얼굴과 팔이 예전 자리에서 스르르 사라지고 새 자리에 스르르 나타난다
    const sw = m.swap ? t - m.swap : 1e9, passes = [];
    if (sw < 260 && m.prev?.length > 1) passes.push([m.prev, 1 - sw / 260]);
    passes.push([m.rs, Math.max(0, Math.min(1, (sw - 120) / 340))]);
    for (const [F, al] of passes) {
    const ys = []; { let b2 = gy + F[0] * .14; for (const r of F) { ys.push(b2 - r); b2 -= r * 1.62; } }
    g.globalAlpha = al;
    const body = F[0], hr = F.at(-1), hy = ys.at(-1), mid = F.length === 3 ? 1 : 0, by = ys[mid], br = F[mid];
    // 나뭇가지 팔
    g.strokeStyle = c.twig; g.lineWidth = Math.max(1.5, body * .07); g.lineCap = 'round';
    // 마우스가 가까이 오면 그쪽 팔을 들어 흔들고 몸도 살짝 기우뚱거리며 인사한다
    const near = eye && drag?.m !== m && Math.hypot(eye.x - m.x, eye.y - (gy - (gy - hy) / 2)) < Math.max(150, (gy - hy) * 1.6);
    m.hi = (m.hi || 0) + ((near ? 1 : 0) - (m.hi || 0)) * (near ? .08 : .035); if (m.hi < .004) m.hi = 0;
    if (!m.hi) m.hs = 0; else if (!m.hs) m.hs = Math.random() < .5 ? -1 : 1;   // 인사를 시작할 때 어느 팔을 흔들지 아무렇게나 정하고, 다 내릴 때까지 그대로 둔다
    const hs = m.hs;
    // 짧고 통통한 잔가지 팔: 몸 옆에서 비스듬히 올라가 끝이 Y자로 갈라진다. 인사할 때는 커서 쪽 팔만 살랑살랑
    g.lineJoin = 'round';
    for (const s of [-1, 1]) {
      const a = s === hs ? m.hi * (.2 + .1 * Math.sin(t / 330)) : 0, len = Math.max(9, body * .46), w = Math.max(1.6, body * .065);
      const A = m.act && s === m.act.sd && F === m.rs ? actAngle((t - m.act.t0) / 1000) : .5 + a;   // 눈덩이를 줍고 던지는 동안에는 그 팔이 따로 움직인다
      g.save(); g.translate(m.x + s * br * .84, by - br * .08); g.rotate(-s * A); g.scale(s, 1);
      g.lineWidth = w; g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(len * .5, -len * .06, len, 0);
      g.moveTo(len * .62, -len * .02); g.lineTo(len * .9, -len * .3);
      g.moveTo(len * .7, -len * .01); g.lineTo(len * 1.0, len * .24); g.stroke(); g.restore();
    }
    // 3단이 되면 목도리가 생긴다
    if (F.length === 3) scarf(g, m.x, hy + hr * .78, hr);
    // 얼굴은 마우스를 따라 고개를 돌린다 (부드럽게 따라가도록 조금씩 다가간다)
    const want = eye ? Math.max(-1, Math.min(1, (eye.x - m.x) / 220)) : .45, wantY = eye ? Math.max(-1, Math.min(1, (eye.y - hy) / 260)) : 0;
    m.lx = (m.lx ?? want) + (want - (m.lx ?? want)) * .12; m.ly = (m.ly ?? wantY) + (wantY - (m.ly ?? wantY)) * .12;
    const fx = m.x + m.lx * hr * .3, fy = hy - hr * .12 + m.ly * hr * .14, gap = hr * .34 * (1 - Math.abs(m.lx) * .25);
    g.fillStyle = c.coal;   // 몸통 단추
    for (const f of [-.25, .2]) { g.beginPath(); g.arc(m.x, by + br * f + br * .15, Math.max(1.3, body * .055), 0, 6.2832); g.fill(); }
    // 눈: 작고 동그란 숯. 가끔 깜빡인다
    const blink = (t + m.x * 37) % 4300 < 130 ? .15 : 1, er = Math.max(1.3, hr * .085);
    g.fillStyle = c.coal;
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(fx + s * gap, fy - hr * .08, er, er * blink, 0, 0, 6.2832); g.fill(); }
    // 당근 코: 작고 뭉툭하다. 보는 쪽으로 조금 나온다
    const nx = fx, ny = fy + hr * .13, tip = m.lx * hr * .42, nb = Math.max(1.6, hr * .1);
    g.fillStyle = g.strokeStyle = '#f2914e'; g.lineWidth = nb * .7; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(nx, ny - nb); g.lineTo(nx + tip, ny + nb * .5 + m.ly * hr * .08); g.lineTo(nx, ny + nb); g.closePath(); g.fill(); g.stroke();
    }
    g.globalAlpha = 1;
    g.restore();
  }
  function heap(S, c, back) {   // 한 면에 쌓인 눈
    const n = S.h.length, y = i => S.floor(Math.min(S.w, i * STEP)) - (S.h[Math.max(0, i - 1)] + S.h[i] + S.h[Math.min(n - 1, i + 1)]) / 3;
    if (back) {   // 뒤쪽 언덕을 한 겹 더 그려 깊이를 준다
      g.beginPath(); g.moveTo(0, H);
      for (let i = 0; i < n; i++) g.lineTo(i * STEP, H - S.h[i] * .5 - 16 - 9 * Math.sin(i * .031 + 1) - 5 * Math.sin(i * .083));
      g.lineTo(W, H); g.closePath(); g.fillStyle = c.back; g.fill();
      if (back === 'only') return;
    }
    g.beginPath(); g.moveTo(S.x0, y(0));
    for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(S.x0 + Math.min(S.w, i * STEP), y(i), S.x0 + Math.min(S.w, (i + .5) * STEP), (y(i) + y(i + 1)) / 2);
    g.lineTo(S.x0 + S.w, y(n - 1));
    for (let i = n - 1; i >= 0; i--) g.lineTo(S.x0 + Math.min(S.w, i * STEP), S === bank ? H : S.floor(Math.min(S.w, i * STEP)) + 3);   // 네모에서는 아래쪽이 테두리에 가려진다
    g.closePath();
    const cap = S === bank ? S.cap() : LCAP, fill = g.createLinearGradient(0, S.floor(S.w / 2) - cap, 0, S.floor(S.w / 2)); fill.addColorStop(0, c.snow); fill.addColorStop(1, c.snow);
    if (c.glow) { g.shadowColor = c.glow; g.shadowBlur = 10; }
    g.fillStyle = fill; g.fill(); g.shadowBlur = 0; g.shadowColor = 'transparent'; g.fillStyle = grain(g, c.dark); g.fill();
  }
  function draw(t) {
    requestAnimationFrame(draw);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    const c = dark.matches ? { dark: true, deep: 'rgba(92,112,134,.05)', rim: 0, flake: 'rgba(255,255,255,.85)', snow: '#eceef1', soft: '#e1e4e8', shade: '#c6d1dc', edge: '#8fa0b0', back: '#7f8f9f', twig: '#8d7a66', coal: '#1b2527' }
      : { deep: 'rgba(132,160,196,.04)', glow: 'rgba(104,136,178,.08)', flake: nightK > .4 ? 'rgba(255,255,255,.92)' : 'rgba(124,152,184,.9)', snow: '#ffffff', soft: '#ecf1f7', shade: '#dbe5f0', edge: '#93a9c1', back: '#cddae7', twig: '#6f5a47', coal: '#1b2527' };
    g.clearRect(0, 0, W, H); og.clearRect(0, 0, W, H);
    for (const L of ledges) measure(L, dt);
    // 내리는 눈: 바람이 천천히 바뀌고, 눈송이마다 제 박자로 흔들리며 떨어진다
    wind = 14 * Math.sin(t / 7000) + 9 * Math.sin(t / 2900 + 1.7) + 5 * Math.sin(t / 1300 + .4);
    g.fillStyle = c.flake;
    // 마우스가 지나가면 둘레의 눈송이가 옆으로 밀려나고, 지나간 뒤에는 그 바람에 끌려 조금 따라온다
    let sp = 0;
    if (eye && eye.vx !== undefined) { const k = Math.exp(-dt * 5); eye.vx *= k; eye.vy *= k; sp = Math.min(1600, Math.hypot(eye.vx, eye.vy)); }
    const RR = 85, kd = Math.exp(-dt * 1.3);
    for (const f of flakes) {
      if (sp > 30) {
        const dx = f.x - eye.x, dy = f.y - eye.y, d2 = dx * dx + dy * dy;
        if (d2 < RR * RR) {
          const d = Math.sqrt(d2) || 1, w = (1 - d / RR) ** 2 * (.5 + f.z * .7), nx = eye.vx / sp, ny = eye.vy / sp;
          const side = (dx * -ny + dy * nx) >= 0 ? 1 : -1;   // 지나가는 길의 어느 쪽에 있는지
          // 앞에 있던 눈은 살짝만 비켜나고, 지나간 뒤쪽의 눈은 커서를 향해 빨려들며 길게 따라온다
          const behind = (dx * nx + dy * ny) < 0 ? 1 : 0, push = behind ? 0 : .045, pull = behind ? sp * .3 : 0;
          f.ux = (f.ux || 0) + (-ny * side * sp * push + eye.vx * .7 - dx / d * pull) * w * dt * 6;
          f.uy = (f.uy || 0) + (nx * side * sp * push + eye.vy * .7 - dy / d * pull) * w * dt * 6;
        }
      }
      if (f.ux || f.uy) {
        const u = Math.hypot(f.ux, f.uy); if (u > 150) { f.ux *= 150 / u; f.uy *= 150 / u; }
        f.x += f.ux * dt; f.y += f.uy * dt; f.ux *= kd; f.uy *= kd; if (u < 1) f.ux = f.uy = 0;
      }
      f.ph += dt * f.sp; f.y += (f.vy + Math.sin(f.ph * .7) * 5) * dt; f.x += (wind * (.35 + f.z * .8) + Math.cos(f.ph) * f.sw) * dt;
      if (f.x < -100) f.x += W + 200; else if (f.x > W + 100) f.x -= W + 200;
      const L = f.z > .25 && ledges.find(L => within(L, f.x, 4) && f.y >= top(L, f.x) && f.y <= top(L, f.x) + 14);
      if (L || f.y >= top(bank, f.x)) { Object.assign(f, flake(false)); continue; }
      g.globalAlpha = f.soft ? .22 + f.z * .2 : .4 + f.z * .6; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.2832); g.fill();
    }
    g.globalAlpha = 1;
    settleSnow(dt); physics(dt);
    const front = m => m.air || drag?.m === m || m.roll || m.held;
    heap(bank, c, 'only');
    for (const m of men) if (!front(m)) man(m, c, t);
    heap(bank, c); for (const L of ledges) if (L.on) heap(L, c);
    for (const m of men) if (front(m)) man(m, c, t);
    drawTree(c, t, dt); drawGuest(c, t, dt);
    for (const f of fx) {
      const a = Math.min(1, (f.max - f.life) / (f.type === 'puff' ? .3 : .28));
      if (f.type === 'puff') { og.globalAlpha = a * .9; og.fillStyle = c.snow; og.beginPath(); og.arc(f.x, f.y, f.r, 0, 6.2832); og.fill(); og.globalAlpha = 1; continue; }
      const u = Math.max(8, f.r * .5);
      g.save(); g.globalAlpha = a; g.translate(f.x, f.y); g.rotate(f.rot); g.lineCap = g.lineJoin = 'round';
      if (f.type === 'scarf') { g.scale(.8, .8); scarf(g, 0, 0, f.hr); }   // 서 있을 때와 같은 목도리, 무너질 때는 조금 작게
      else if (f.type === 'twig') { g.strokeStyle = c.twig; g.lineWidth = Math.max(1.6, u * .13); g.beginPath(); g.moveTo(-u * .5, 0); g.lineTo(u * .5, 0); g.moveTo(u * .15, 0); g.lineTo(u * .45, -u * .3); g.stroke(); }
      else if (f.type === 'dot') { g.fillStyle = c.coal; g.beginPath(); g.arc(0, 0, Math.max(1.3, u * .1), 0, 6.2832); g.fill(); }
      else { g.fillStyle = '#f2914e'; g.beginPath(); g.moveTo(-u * .25, -u * .12); g.lineTo(u * .25, 0); g.lineTo(-u * .25, u * .12); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1;
    for (const b of bits) {   // 납작하게 퍼지며 눈더미 속으로 스며든다
      const p = b.p || 0; og.save(); og.globalAlpha = 1 - Math.max(0, (p - .5) / .5) ** 1.5;
      og.translate(b.x, b.y + b.r); og.scale(1 + p * .9, 1 - p * .72); og.translate(-b.x, -b.y - b.r); ball(b.x, b.y, b.r, c, b.seed, og, true); og.restore();
    }
  }
  size(); addEventListener('resize', size); requestAnimationFrame(draw);
  window.__snow = { men, bits, bank, ledges, flakes };   // 점검용
})();
