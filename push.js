// 새 글 알림 켜기/끄기 (웹 푸시). 켠 기기에서만 오고, 앱을 닫아 둬도 온다
const Push = (() => {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const why = () => !ok ? (ios ? '아이폰은 공유 버튼의 "홈 화면에 추가"로 설치한 앱에서만 알림을 켤 수 있습니다.' : '이 브라우저는 알림을 지원하지 않습니다.')
    : Notification.permission === 'denied' ? '알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 알림을 허용해 주세요.' : '';
  const sub = async () => ok ? (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) || null : null;
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function save(s) { const { endpoint, keys } = s.toJSON(); await run(sb.rpc('push_on', { endpoint, p256dh: keys.p256dh, auth: keys.auth })); }
  async function on() {
    if (why()) throw new Error(why());
    if (await Notification.requestPermission() !== 'granted') throw new Error(why() || '알림을 허용해야 켤 수 있습니다.');
    let key;
    try {
      const r = await fetch(window.SUPABASE.url + '/functions/v1/push', { method: 'POST', headers: { apikey: window.SUPABASE.key, 'Content-Type': 'application/json' }, body: '{"action":"key"}' });
      key = (await r.json()).key;
    } catch { /* 아래에서 안내한다 */ }
    if (!key) throw new Error(OFFLINE);
    await navigator.serviceWorker.register('/sw.js'); const reg = await navigator.serviceWorker.ready;
    let s;
    try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); }
    catch (e) { console.error(e); throw new Error('이 기기에서 알림을 켜지 못했습니다. 다른 브라우저로 시도해 주세요.'); }
    try { await save(s); } catch (e) { await s.unsubscribe().catch(() => {}); throw e; }
  }
  async function off() {
    const s = await sub(); if (!s) return;
    await s.unsubscribe(); await run(sb.rpc('push_off', { endpoint: s.endpoint }));
  }
  // 브라우저가 주소를 바꿨을 수 있으므로 들어올 때마다 다시 등록해 둔다
  const sync = async () => { const s = await sub().catch(() => null); if (s && Notification.permission === 'granted') save(s).catch(() => {}); };
  return { ok, why, on, off, sync, isOn: async () => ok && Notification.permission === 'granted' && !!await sub() };
})();
