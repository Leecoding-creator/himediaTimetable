// 커뮤니티와 관리자 페이지가 함께 쓰는 로그인 처리
const $ = id => document.getElementById(id);
const el = (t, p, ...kids) => { const e = Object.assign(document.createElement(t), p); e.append(...kids); return e; };
const ICON = {
  back: '<path d="M19 12H5M11 5.500 4.500 12l6.500 6.500"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  note: '<path d="M6 3.500h8.500L19 8v12.500H6z"/><path d="M14 3.500V8.500h5M9 12.500h7M9 16.500h5"/>',
  paste: '<rect x="5" y="4.500" width="14" height="16.500" rx="2.500"/><rect x="9" y="2.800" width="6" height="3.800" rx="1.200"/><path d="M12 10.500v6M9 13.500h6"/>',
  trash: '<path d="M4.500 6.500h15M9.500 6.500v-2.500h5v2.500M6.500 6.500l1 14h9l1-14M10.200 10.500v6M13.800 10.500v6"/>',
  zoom: '<path d="M14.500 4.500h5v5M19.500 4.500l-6 6M9.500 19.500h-5v-5M4.500 19.500l6-6"/>',
  pen: '<path d="M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM13.500 7l3.500 3.500"/>',
  key: '<circle cx="8" cy="15.500" r="4"/><path d="M11 12.500l8-8M16 7.500l3 3"/>',
  ban: '<circle cx="12" cy="12" r="8"/><path d="M6.500 6.500l11 11"/>',
};
const icon = n => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`; return t.content.firstChild; };
// 아이콘만 있는 버튼 / 아이콘 아래 작은 글자가 있는 버튼
function iconBtn(n, label, onclick, p = {}) { const b = el('button', { type: 'button', onclick, title: label, ...p, className: 'ib ' + (p.className || '') }, icon(n)); b.setAttribute('aria-label', label); return b; }
const labelBtn = (n, label, onclick, p = {}) => el('button', { type: 'button', onclick, ...p, className: 'ico ' + (p.className || '') }, icon(n), label);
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
// 이름+비밀번호 입장, 관리자 비밀번호 초기화를 맡는 서버 함수 호출
async function server(body) {
  const { data } = await sb.auth.getSession();
  let r, j;
  try {
    r = await fetch(window.SUPABASE.url + '/functions/v1/enter', { method: 'POST', headers: { apikey: window.SUPABASE.key, 'Content-Type': 'application/json', ...(data.session && { Authorization: 'Bearer ' + data.session.access_token }) }, body: JSON.stringify(body) });
    j = await r.json();
  } catch { throw new Error(OFFLINE); }
  if (!r.ok) throw new Error(j.error || OFFLINE);
  return j;
}
// 입장 양식을 만들어 끼운다. 처음 쓰는 이름이면 서버가 자동으로 가입시킨다
function enterForm(box, done) {
  const name = el('input', { name: 'username', placeholder: '이름 (2~12자)', maxLength: 12, autocomplete: 'username', autocapitalize: 'none', required: true });
  const pw = el('input', { name: 'password', type: 'password', placeholder: '비밀번호 (6자 이상)', minLength: 6, maxLength: 72, autocomplete: 'current-password', required: true });
  name.setAttribute('aria-label', '이름'); pw.setAttribute('aria-label', '비밀번호');
  const see = el('input', { type: 'checkbox', onchange: () => { pw.type = see.checked ? 'text' : 'password'; } });
  const go = el('button', { className: 'b', textContent: '들어가기' }), msg = el('p', { className: 'msg' }); msg.setAttribute('role', 'status');
  box.replaceChildren(el('form', { className: 'enter', onsubmit: async e => {
    e.preventDefault(); go.disabled = true; msg.textContent = '확인하는 중';
    try {
      const r = await server({ name: name.value, password: pw.value });
      await run(sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token }));
      pw.value = ''; msg.textContent = ''; await done(r.joined);
    } catch (err) { msg.textContent = err.message; }
    go.disabled = false;
  } }, name, pw, el('label', { className: 'see' }, see, '비밀번호 보기'), go, msg));
}
function changePassword() {
  return new Promise(res => {
    const pw = el('input', { type: 'password', placeholder: '새 비밀번호 (6자 이상)', minLength: 6, maxLength: 72, autocomplete: 'new-password', required: true }); pw.setAttribute('aria-label', '새 비밀번호');
    const see = el('input', { type: 'checkbox', onchange: () => { pw.type = see.checked ? 'text' : 'password'; } });
    const no = el('button', { type: 'button', className: 'b line', textContent: '취소' }), ok = el('button', { className: 'b', textContent: '바꾸기' }), msg = el('p', { className: 'msg' });
    const d = el('dialog', {}, el('h2', { textContent: '비밀번호 바꾸기' }), el('form', { className: 'enter', onsubmit: async e => {
      e.preventDefault(); ok.disabled = true;
      const { error } = await sb.auth.updateUser({ password: pw.value }).catch(error => ({ error }));
      if (!error) { done = true; return d.close(); }
      msg.textContent = error.code === 'same_password' ? '지금 비밀번호와 다르게 적어 주세요.' : error.code === 'weak_password' ? '더 어려운 비밀번호로 해 주세요.' : OFFLINE; ok.disabled = false;
    } }, pw, el('label', { className: 'see' }, see, '비밀번호 보기'), msg, el('div', { className: 'two', style: 'margin-top:0' }, no, ok)));
    let done = false; no.onclick = () => d.close(); d.onclose = () => { d.remove(); res(done); };
    document.body.append(d); d.showModal();
  });
}
const when = t => {
  const m = (Date.now() - new Date(t)) / 6e4;
  if (m < 1) return '방금'; if (m < 60) return `${m | 0}분 전`; if (m < 1440) return `${m / 60 | 0}시간 전`;
  return new Date(t).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });
};
function confirmBox(text, yes, danger = true) {
  return new Promise(res => {
    const d = el('dialog'), no = el('button', { className: 'b line', textContent: '취소' }), ok = el('button', { className: danger ? 'b red' : 'b', textContent: yes });
    let v = false;
    no.onclick = () => d.close(); ok.onclick = () => { v = true; d.close(); };
    d.onclose = () => { d.remove(); res(v); };
    d.append(el('p', { textContent: text }), el('div', { className: 'two' }, no, ok)); document.body.append(d); d.showModal();
  });
}
