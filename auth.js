// 커뮤니티와 관리자 페이지가 함께 쓰는 로그인 처리
const $ = id => document.getElementById(id);
const el = (t, p, ...kids) => { const e = Object.assign(document.createElement(t), p); e.append(...kids); return e; };
const sb = window.SUPABASE?.url && window.supabase ? window.supabase.createClient(window.SUPABASE.url, window.SUPABASE.key, { auth: { flowType: 'pkce' } }) : null;
const OFFLINE = '연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
async function run(q) {   // supabase 응답의 오류를 한국어 메시지로
  let r; try { r = await q; } catch { throw new Error(OFFLINE); }
  if (r.error) {
    console.error(r.error);
    const m = r.error.message || '';
    throw new Error(m.includes('rate_limit') ? '너무 자주 올리고 있습니다. 잠시 뒤 다시 시도해 주세요.' : m.includes('row-level security') ? '권한이 없습니다. 다시 로그인해 주세요.' : OFFLINE);
  }
  return r.data;
}
async function login() {
  // 카카오톡 같은 앱 안의 브라우저에서는 구글이 로그인을 막는다
  if (/KAKAOTALK/i.test(navigator.userAgent)) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href); return; }
  if (/Instagram|FBAN|FBAV|Line\/|NAVER\(/i.test(navigator.userAgent)) throw new Error('이 앱 안에서는 구글 로그인이 막혀 있습니다. 크롬이나 사파리에서 열어 주세요.');
  await run(sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }));
}
const when = t => {
  const m = (Date.now() - new Date(t)) / 6e4;
  if (m < 1) return '방금'; if (m < 60) return `${m | 0}분 전`; if (m < 1440) return `${m / 60 | 0}시간 전`;
  return new Date(t).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
};
function confirmBox(text, yes) {
  return new Promise(res => {
    const d = el('dialog'), no = el('button', { className: 'b line', textContent: '취소' }), ok = el('button', { className: 'b red', textContent: yes });
    let v = false;
    no.onclick = () => d.close(); ok.onclick = () => { v = true; d.close(); };
    d.onclose = () => { d.remove(); res(v); };
    d.append(el('p', { textContent: text }), el('div', { className: 'two' }, no, ok)); document.body.append(d); d.showModal();
  });
}
