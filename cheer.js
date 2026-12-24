// 글귀 바꾸기 효과: 있던 글은 먼지처럼 흩어지고, 새 글은 연필로 쓰듯 나타난다
// 글자는 h1에 그대로 두고(화면 낭독기, 복사용) 움직이는 동안만 캔버스가 대신 보여준다
const rewrite = (() => {
  const PAD = 44, DUST = 1000, IN = 220, OUT = 260;   // 흩어지는 데 1초
  // 쓰는 데 3초. 글자 수(공백 제외 8자 기준)에 따라 ±0.5초
  const writeTime = n => Math.min(3500, Math.max(2500, 3000 + (n - 8) * 250));
  const slow = u => u * .4 + u * u * (3 - 2 * u) * .6;   // 획의 처음과 끝에서 느려진다
  let stop = null;

  // h1 안 글자 하나하나의 위치를 재서 캔버스에 같은 자리에 그릴 수 있게 한다
  function glyphs(h, ctx, ox, oy) {
    const node = h.firstChild, out = []; if (!node) return out;
    const r = document.createRange(), asc = ctx.measureText('가').fontBoundingBoxAscent, right = h.getBoundingClientRect().right;
    let i = 0;
    for (const ch of node.data) {
      r.setStart(node, i); r.setEnd(node, i += ch.length);
      const b = r.getBoundingClientRect();
      if (ch.trim() && b.width && b.left < right) out.push({ ch, x: b.left - ox, y: b.top - oy + asc, w: b.width });
    }
    return out;
  }
  const layer = (w, h, k, font, color) => {
    const c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    const x = c.getContext('2d'); x.scale(k, k); x.font = font; x.fillStyle = color; return [c, x];
  };

  return async function (h, next) {
    stop?.();
    if (!h.offsetWidth || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { h.textContent = next; return; }
    let dead = false, raf = 0, cv = null;
    const end = stop = () => { dead = true; cancelAnimationFrame(raf); cv?.remove(); h.style.color = ''; if (stop === end) stop = null; };
    if (!h.textContent) h.style.color = 'transparent';
    // 글꼴이 오기 전에 재면 글자 자리가 어긋난다. 오래 걸리면 기다리지 않는다
    await Promise.race([document.fonts.load('24px "Gowun Dodum"', next), new Promise(f => setTimeout(f, 800))]).catch(() => {});
    if (dead) return;

    h.style.color = '';
    const st = getComputedStyle(h), color = st.color, size = parseFloat(st.fontSize), font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const host = h.parentElement, hb = host.getBoundingClientRect(), b = h.getBoundingClientRect(), k = Math.min(3, Math.max(2, devicePixelRatio || 1));
    const W = b.width + PAD * 2, H = b.height + PAD * 2, ox = b.left - PAD, oy = b.top - PAD;
    let ctx; [cv, ctx] = layer(W, H, k, font, color);
    cv.style.cssText = `position:absolute;left:${ox - hb.left}px;top:${oy - hb.top}px;width:${W}px;height:${H}px;pointer-events:none;z-index:5`;
    cv.setAttribute('aria-hidden', 'true');

    // 1) 있던 글을 점으로 쪼갠다
    const old = glyphs(h, ctx, ox, oy), dust = []; let step = 1;
    if (old.length) {
      const [oc, o] = layer(W, H, k, font, '#000'); for (const g of old) o.fillText(g.ch, g.x, g.y);
      step = Math.max(1, Math.round(1.3 * k));
      const px = o.getImageData(0, 0, oc.width, oc.height).data, x0 = old[0].x, span = old.at(-1).x + old.at(-1).w - x0;
      for (let y = 0; y < oc.height; y += step) for (let x = 0; x < oc.width; x += step) if (px[(y * oc.width + x) * 4 + 3] > 110) {
        const cx = x / k, cy = y / k;
        dust.push({ x: cx, y: cy, t0: (cx - x0) / span * 420 + Math.random() * 100, life: 330 + Math.random() * 150, vx: 14 + Math.random() * 34, vy: -8 - Math.random() * 26, s: Math.random() * 6.28, r: step / k * (.75 + Math.random() * .5) });
      }
    }

    // 2) 새 글: 글자마다 획의 중심선을 찾아 순서대로 잇고, 잉크 점마다 "언제 써지는지"를 정한다
    h.textContent = next; h.style.color = 'transparent';
    const now = glyphs(h, ctx, ox, oy), [ic, ink] = layer(W, H, k, font, color), sheet = ink.createImageData(ic.width, ic.height);
    const moves = [], drops = []; let clock = 0, last = null;
    for (const g of now) for (const st of strokes(g, k, size, font, color)) {
      const a = st.pts[0];
      if (last) { const d = Math.hypot(a.x - last.x, a.y - last.y), t = size * .16 + d * .3; moves.push({ up: true, a: last, b: a, t0: clock, t1: clock += t }); }   // 획 사이에서는 연필을 살짝 든다
      const t = size * .1 + st.len; moves.push({ pts: st.pts, len: st.len, t0: clock, t1: clock + t });
      for (const p of st.ink) drops.push({ at: clock + t * slow(p.at / (st.len || 1)), i: (p.y * ic.width + p.x) * 4, x: p.x, y: p.y, c: p.c });
      clock += t; last = st.pts.at(-1);
    }
    drops.sort((a, b) => a.at - b.at);
    const from = dust.length ? DUST : IN, time = writeTime(now.length);
    let mv = 0, dr = 0, grip = null, before = 0;
    host.append(cv);

    const t0 = performance.now();
    const frame = () => {
      if (dead) return;
      const e = performance.now() - t0;
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = color;
      for (const d of dust) {
        const p = (e - d.t0) / d.life; if (p >= 1) continue;
        const q = Math.max(0, p), z = q * q;
        ctx.globalAlpha = 1 - q; const r = q ? d.r * (1 - q * .55) : step / k + .2;
        ctx.fillRect(d.x + d.vx * z + Math.sin(d.s + q * 5) * 5 * q, d.y + d.vy * z + Math.cos(d.s + q * 4) * 4 * q, r, r);
      }
      ctx.globalAlpha = 1;
      const T = (e - from) / time * clock;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (; dr < drops.length && drops[dr].at <= T; dr++) {
        const p = drops[dr]; if (p.c[3] <= sheet.data[p.i + 3]) continue;
        for (let n = 0; n < 4; n++) sheet.data[p.i + n] = p.c[n];
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      if (x1 >= 0) ink.putImageData(sheet, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      ctx.drawImage(ic, 0, 0, W, H);

      // 연필: 끝은 항상 지금 쓰는 획 위에 있고, 쥔 손은 조금 늦게 따라와서 획마다 기울기가 달라진다
      if (moves.length && e > from - IN) {
        while (mv < moves.length - 1 && moves[mv].t1 < T) mv++;
        const m = moves[mv], u = Math.min(1, Math.max(0, (T - m.t0) / (m.t1 - m.t0)));
        let tip, lift = 0;
        if (m.up) { const q = slow(u); tip = { x: m.a.x + (m.b.x - m.a.x) * q, y: m.a.y + (m.b.y - m.a.y) * q }; lift = Math.sin(u * Math.PI) * size * .13; }
        else tip = along(m.pts, slow(u) * m.len);
        const inn = Math.min(1, Math.max(0, 1 - (from - e) / IN)), out = Math.min(1, Math.max(0, (e - from - time) / OUT)), far = Math.max((1 - inn) ** 2, out * out);
        lift += far * size * .9;
        const hand = { x: tip.x + size * .82, y: tip.y - size * .6 }, f = 1 - Math.exp(-Math.min(50, e - before) / 95);
        grip = grip && far < .9 ? { x: grip.x + (hand.x - grip.x) * f, y: grip.y + (hand.y - grip.y) * f } : hand;
        const turn = Math.max(-1, Math.min(-.28, Math.atan2(grip.y - tip.y, Math.max(1, grip.x - tip.x))));
        pencil(ctx, tip.x + far * size * .7, tip.y, size, turn, lift, 1 - far);
      }
      before = e;
      if (e > from + time + OUT) return end();
      raf = requestAnimationFrame(frame);
    };
    frame();
  };

  function along(pts, d) {
    let i = 1; while (i < pts.length - 1 && pts[i].at < d) i++;
    const a = pts[i - 1], b = pts[i] || a, f = Math.min(1, Math.max(0, (d - a.at) / (b.at - a.at || 1)));
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  // 글자 하나 → 쓰는 순서대로 늘어놓은 획 [{ pts: 중심선, len, ink: 이 획에 딸린 점 }]
  function strokes(g, k, size, font, color) {
    const M = 3, w = Math.ceil(g.w * k) + M * 2, hh = Math.ceil(size * 1.5 * k), X = Math.floor(g.x * k) - M, Y = Math.floor((g.y - size * 1.12) * k);
    const c = document.createElement('canvas'); c.width = w; c.height = hh;
    const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(k, 0, 0, k, -X, -Y); x.font = font; x.fillStyle = color; x.fillText(g.ch, g.x, g.y);
    const px = x.getImageData(0, 0, w, hh).data, on = new Uint8Array(w * hh);
    for (let i = 0; i < on.length; i++) { const a = i % w, b = i / w | 0; on[i] = a && b && a < w - 1 && b < hh - 1 && px[i * 4 + 3] > 120 ? 1 : 0; }
    const N = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];   // 위에서부터 시계 방향

    // 덩어리(떨어진 부분)마다 번호를 매긴다: 초성·중성·종성을 가르는 데 쓴다
    const part = new Int16Array(w * hh), box = [null];
    for (let i = 0; i < on.length; i++) if (on[i] && !part[i]) {
      const id = box.length, q = [i], b = { l: w, r: 0, t: hh, b: 0 }; part[i] = id; box.push(b);
      while (q.length) { const p = q.pop(), a = p % w, y = p / w | 0; b.l = Math.min(b.l, a); b.r = Math.max(b.r, a); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y); for (const n of N) if (on[p + n] && !part[p + n]) { part[p + n] = id; q.push(p + n); } }
    }
    // 가장자리부터 깎아 한 점 굵기의 중심선만 남긴다 (Zhang-Suen)
    for (let go = true; go;) {
      go = false;
      for (const odd of [0, 1]) {
        const cut = [];
        for (let i = 0; i < on.length; i++) if (on[i]) {
          const v = N.map(n => on[i + n]), cnt = v.reduce((a, b) => a + b); if (cnt < 2 || cnt > 6) continue;
          let turns = 0; for (let n = 0; n < 8; n++) if (!v[n] && v[(n + 1) % 8]) turns++;
          if (turns === 1 && (odd ? !(v[0] && v[2] && v[6]) && !(v[0] && v[4] && v[6]) : !(v[0] && v[2] && v[4]) && !(v[2] && v[4] && v[6]))) cut.push(i);
        }
        for (const i of cut) on[i] = 0; if (cut.length) go = true;
      }
    }
    // 중심선을 끝점에서 시작해 되도록 곧게 따라간다. 끝점이 없으면(ㅇ, ㅁ) 맨 위에서 왼쪽으로 돈다
    const left = new Set(), lines = []; on.forEach((v, i) => v && left.add(i));
    const near = i => N.map(n => i + n).filter(n => left.has(n));
    while (left.size) {
      let s = -1; for (const i of left) if (near(i).length === 1) { s = i; break; }
      const loop = s < 0; if (loop) s = left.values().next().value;
      const line = [s]; left.delete(s);
      for (let at = s; ;) {
        const c = near(at); if (!c.length) break;
        const b = line[Math.max(0, line.length - 6)], dx = line.length > 1 ? at % w - b % w : loop ? -1 : 0, dy = line.length > 1 ? (at / w | 0) - (b / w | 0) : 0, dl = Math.hypot(dx, dy) || 1;
        const score = n => { const ex = n % w - at % w, ey = (n / w | 0) - (at / w | 0); return (ex * dx + ey * dy) / dl / Math.hypot(ex, ey); };
        at = c.reduce((a, n) => score(n) > score(a) ? n : a); line.push(at); left.delete(at);
      }
      if (loop && line.length > 8) line.push(s);
      lines.push({ line, loop, id: part[s] });
    }
    const min = size * k * .09, big = lines.filter(l => l.line.length > min), use = big.length ? big : lines.slice(0, 1);
    // 쓰는 순서: 초성 → 중성 → 종성, 그 안에서는 위에서 아래로, 왼쪽에서 오른쪽으로
    const code = g.ch.charCodeAt(0) - 0xac00, han = code >= 0 && code < 11172, final = han && code % 28, vowel = han ? code / 28 % 21 | 0 : 8, tall = ![8, 12, 13, 17, 18].includes(vowel);
    const all = box.slice(1).reduce((a, b) => ({ l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) }), { l: w, r: 0, t: hh, b: 0 });
    const group = id => { const b = box[id]; return final && (b.t + b.b) / 2 > all.t + (all.b - all.t) * .66 ? 2 : tall && (b.l + b.r) / 2 > all.l + (all.r - all.l) * .62 ? 1 : 0; };
    const out = use.map(({ line, loop, id }) => {
      const a = line[0], z = line.at(-1), dx = z % w - a % w, dy = (z / w | 0) - (a / w | 0);
      if (!loop && (Math.abs(dy) > Math.abs(dx) * 1.2 ? dy < 0 : dx < 0)) line.reverse();
      const pts = []; let len = 0, top = hh, lft = w;
      line.forEach((p, i) => {
        // 이웃 점과 평균을 내 계단 모양을 없앤다
        let sx = 0, sy = 0, c = 0; const r = Math.min(3, i, line.length - 1 - i); for (let n = i - r; n <= i + r; n++) { sx += line[n] % w; sy += line[n] / w | 0; c++; }
        const q = { x: (sx / c + X + .5) / k, y: (sy / c + Y + .5) / k }, b = pts.at(-1); if (b) len += Math.hypot(q.x - b.x, q.y - b.y);
        pts.push({ ...q, at: len }); top = Math.min(top, p / w | 0); lft = Math.min(lft, p % w);
      });
      return { pts, len, ink: [], key: group(id) * 1e4 + box[id].t * 4 + box[id].l * 1.5 + top + lft * .7 };
    }).sort((a, b) => a.key - b.key);
    // 잉크 점을 가장 가까운 획에 붙인다
    for (let i = 0; i < w * hh; i++) if (px[i * 4 + 3]) {
      const ax = i % w + X, ay = (i / w | 0) + Y, qx = (ax + .5) / k, qy = (ay + .5) / k; let best = 1e9, st, at;
      for (const s of out) for (const p of s.pts) { const d = (p.x - qx) ** 2 + (p.y - qy) ** 2; if (d < best) { best = d; st = s; at = p.at; } }
      if (st && ax >= 0 && ay >= 0) st.ink.push({ x: ax, y: ay, at, c: px.slice(i * 4, i * 4 + 4) });
    }
    return out;
  }

  // 끝이 (x, y)에 닿은 연필. lift만큼 종이에서 뜨고, 그만큼 그림자가 멀어진다
  function pencil(c, x, y, size, turn, lift, alpha) {
    if (alpha <= 0) return;
    const u = size / 24, R = 2.7, A = 8.5, B = 36, F = 40, E = 44.5;   // 반지름, 깎은 곳·몸통·쇠·지우개가 끝나는 자리
    const shape = (...p) => { c.beginPath(); p.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); };
    const fill = (col, ...p) => { c.fillStyle = col; shape(...p); c.fill(); };
    c.save(); c.globalAlpha = alpha * .11; c.translate(x + lift * .5, y + lift * .35); c.rotate(turn + .24); c.scale(u, u);
    fill('#000', [0, 0], [A, -R * .8], [E, -R * .8], [E, R * .8], [A, R * .8]); c.restore();
    c.save(); c.globalAlpha = alpha; c.translate(x, y - lift); c.rotate(turn); c.scale(u, u);
    fill('#ecd0a4', [0, 0], [A + 1.5, -R], [A + 1.5, R]); fill('#d9b684', [0, 0], [A + 1.5, R * .25], [A + 1.5, R]);          // 깎은 나무
    fill('#34383a', [0, 0], [2.7, -.86], [3.1, 0], [2.7, .86]);                                                             // 심
    const edge = [[A + 1.6, -R], [A - .5, -R * .66], [A + 1, -R * .34], [A - .9, 0], [A + 1, R * .34], [A - .5, R * .66], [A + 1.6, R]];   // 물결 모양 깎인 자리
    c.save(); shape(...edge, [B, R], [B, -R]); c.clip();
    c.fillStyle = '#3f8f7b'; c.fillRect(0, -R, B, R * 2); c.fillStyle = '#63b19d'; c.fillRect(0, -R, B, R * .68); c.fillStyle = '#2c6f5e'; c.fillRect(0, R * .34, B, R); c.restore();
    c.fillStyle = '#c9cfd1'; c.fillRect(B, -R, F - B, R * 2); c.fillStyle = '#eef1f2'; c.fillRect(B, -R * .7, F - B, R * .5); c.fillStyle = '#929b9e'; c.fillRect(B + 1, -R, .55, R * 2); c.fillRect(B + 2.5, -R, .55, R * 2);
    c.fillStyle = '#e79a93'; c.beginPath(); c.roundRect(F, -R, E - F, R * 2, [0, 1.8, 1.8, 0]); c.fill(); c.fillStyle = '#d17f78'; c.fillRect(F, R * .35, E - F - 1, R * .6);
    c.restore();
  }
})();
