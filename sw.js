// 화면은 네트워크 우선(새 배포가 바로 보임), 끊기거나 3초 넘게 느리면 저장본 사용
const CACHE = 'timetable-v7';
const SHELL = ['/', '/schedule.js', '/float.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

async function page(req, e) {
  const c = await caches.open(CACHE);
  const net = fetch(req).then(async r => { if (r.ok) await c.put('/', r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise(f => setTimeout(f, 3000)).then(() => c.match('/'));
  try { return (await Promise.race([net, slow])) || await net; }
  catch { return (await c.match('/')) || Response.error(); }
}
async function asset(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}
// 항상 최신을 받되, 인터넷이 없으면 저장본을 쓴다
async function fresh(req) {
  const c = await caches.open(CACHE);
  try { const r = await fetch(req); if (r.ok) await c.put(req, r.clone()); return r; }
  catch { return (await c.match(req)) || Response.error(); }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), own = u.origin === location.origin;
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') { if (own && u.pathname === '/') e.respondWith(page(e.request, e)); return; }
  // 내용이 바뀌지 않는 파일만 저장본을 쓴다. 커뮤니티, 의견, 설정은 항상 서버에서 받는다
  if ((own && /^\/(icons|vendor)\//.test(u.pathname)) || u.host === 'cdn.jsdelivr.net') e.respondWith(asset(e.request));
  else if (own && ['/schedule.js', '/float.js', '/manifest.webmanifest'].includes(u.pathname)) e.respondWith(fresh(e.request));
});


// 새 글 알림
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* 내용이 없어도 알림은 띄워야 한다 */ }
  e.waitUntil(self.registration.showNotification(d.title || '새 글이 올라왔습니다', { body: d.body || '커뮤니티에서 확인해 보세요', tag: d.tag, icon: '/icons/icon-192.png', data: { url: d.url || '/community' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/community', location.origin).href;
  e.waitUntil(self.clients.openWindow(url));
});
