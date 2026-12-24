// 글귀 바꾸기 효과: 있던 글은 먼지처럼 흩어지고, 새 글은 연필로 쓰듯 나타난다
// 글자는 h1에 그대로 두고(화면 낭독기, 복사용) 움직이는 동안만 캔버스가 대신 보여준다
const rewrite = (() => {
  const PAD = 44, DUST = 1000;   // 흩어지는 데 1초
  // 쓰는 데 3초. 글자 수(공백 제외 8자 기준)에 따라 ±0.5초
  const writeTime = n => Math.min(3500, Math.max(2500, 3000 + (n - 8) * 250));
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
    const host = h.parentElement, hb = host.getBoundingClientRect(), b = h.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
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

    // 2) 새 글: 글자마다 지그재그로 지나가는 붓길을 만들고, 붓이 지나간 만큼만 글자를 드러낸다
    h.textContent = next; h.style.color = 'transparent';
    const now = glyphs(h, ctx, ox, oy), [tc, t] = layer(W, H, k, font, color), [mc, m] = layer(W, H, k, font, '#000');
    for (const g of now) t.fillText(g.ch, g.x, g.y);
    const path = []; let len = 0;
    for (const g of now) for (const [fx, fy] of [[.02, -.72], [.96, -.78], [.04, -.40], [.98, -.42], [.06, -.04], [.98, -.02]]) {
      const p = { x: g.x + g.w * fx, y: g.y + size * fy }, q = path.at(-1), hop = q && fx === .02;   // 글자 사이를 건너갈 때는 붓을 뗀다
      len += q ? Math.hypot(p.x - q.x, p.y - q.y) * (hop ? .35 : 1) : 0;
      path.push({ ...p, at: len, hop });
    }
    m.lineWidth = size * .56; m.lineCap = m.lineJoin = 'round';
    const from = dust.length ? DUST : 60, time = writeTime(now.length);
    let seg = 1, tip = path[0];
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
      const w = Math.min(1, Math.max(0, (e - from) / time)), L = w * len;
      if (w > 0 && path.length) {
        m.beginPath(); m.moveTo(tip.x, tip.y);
        while (seg < path.length && path[seg].at <= L) { path[seg].hop ? m.moveTo(path[seg].x, path[seg].y) : m.lineTo(path[seg].x, path[seg].y); tip = path[seg++]; }
        if (seg < path.length) {
          const a = path[seg - 1], c = path[seg], f = (L - a.at) / (c.at - a.at || 1);
          tip = { x: a.x + (c.x - a.x) * f, y: a.y + (c.y - a.y) * f }; c.hop ? m.moveTo(tip.x, tip.y) : m.lineTo(tip.x, tip.y);
        }
        m.stroke();
        const s = ctx.getTransform(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        const [vc, v] = frame.v ||= layer(W, H, k, font, color); v.setTransform(1, 0, 0, 1, 0, 0);
        v.globalCompositeOperation = 'copy'; v.drawImage(mc, 0, 0); v.globalCompositeOperation = 'source-in'; v.drawImage(tc, 0, 0);
        ctx.drawImage(vc, 0, 0); ctx.setTransform(s);
        if (w < 1) pencil(ctx, tip.x, tip.y, size);
      }
      if (e > from + time + 40) return end();
      raf = requestAnimationFrame(frame);
    };
    frame();
  };

  function pencil(c, x, y, size) {   // 끝이 (x, y)에 닿은 작은 연필
    const u = size / 24; c.save(); c.translate(x, y); c.rotate(-.72); c.scale(u, u);
    const part = (col, ...p) => { c.fillStyle = col; c.beginPath(); p.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.fill(); };
    part('#e8c79a', [0, 0], [7, -3.4], [7, 3.4]); part('#2b2b2b', [0, 0], [2.6, -1.25], [2.6, 1.25]);
    part('#f0b429', [7, -3.4], [24, -3.4], [24, 3.4], [7, 3.4]); part('#d99a16', [7, .9], [24, .9], [24, 3.4], [7, 3.4]);
    part('#b9c2c4', [24, -3.4], [26.5, -3.4], [26.5, 3.4], [24, 3.4]); part('#e58b84', [26.5, -3.4], [30.5, -3.4], [30.5, 3.4], [26.5, 3.4]);
    c.restore();
  }
})();
