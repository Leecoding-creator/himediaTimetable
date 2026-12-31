/* ===== 일정 데이터 (메인, 띄우기 창 공용): 바뀌면 여기만 고치면 됩니다 =====
   날짜 뒤에 M = 멘토링 데이(12~21시), D = 데모데이(11~17시), 없으면 강의(09~18시) */
const Schedule = (() => {
  const DATA = {
    '2026-12': '22 23 24 27 28 29 30M 31',
    '2027-01': '4 5M 6 7 8M 11 12M 13 14 15M 18 19M 20 21 22M 25 26M 27 28 29M',
    '2027-02': '1 2M 3 4 5M 10M 11 12M 15 16M 17 18 19M 22 23M 24D'
  };
  // 주요 일정. 발표와 딥러닝 특강, 휴강은 운영 일정표(2026년 12월 31일에 받은 '반 확정'안) 기준이고, 취업·협업·현직자 특강은 취몽 일정표 기준(12월 27일 확인)
  // 수업이 없는 토요일 특강도 달력에 표시된다
  const EVENTS = {
    '2026-12-27': '딥러닝 특강', '2026-12-28': '딥러닝 특강', '2027-01-08': 'MVP 발표 · 취업특강', '2027-01-15': '기획 발표',
    '2027-01-16': '협업특강', '2027-01-30': '현직자 특강', '2027-02-02': '중간 발표', '2027-02-24': '최종 발표'
  };
  // 멘토링 회차별 주제 (1회차부터 16회차까지, 같은 일정표 기준)
  const TOPICS = ['MVP', 'MVP', 'MVP 발표', '기획', '기획 발표', '프로젝트', '프로젝트', '프로젝트', '프로젝트', '중간 발표', '프로젝트', '프로젝트', '프로젝트', '프로젝트', '프로젝트', '프로젝트'];
  // 평일인데 수업이 없는 날
  const HOLIDAYS = { '2026-12-25': '성탄절 휴강', '2027-01-01': '신정 휴강', '2027-02-08': '설 휴강', '2027-02-09': '대체 휴강' };
  // 원래 과목명: 딥러닝을 활용한 영상, 음성, 자연어 인식 프로젝트 / 딥러닝 기반의 생성 모델 활용 프로젝트
  const REC = '영상·음성·언어 인식';
  const GEN = '생성 모델 활용';
  const REC_UNTIL = '2026-12-28';   // 이 날까지 인식 프로젝트
  const SPLIT = '2026-12-29';       // 이 날은 1교시만 인식 프로젝트
  const REST = 10;                  // 교시마다 마지막 10분은 쉬는 시간

  const pad = n => String(n).padStart(2, '0');
  const hm = m => pad(m / 60 | 0) + ':' + pad(m % 60);
  const DOW = '일월화수목금토';
  const utc = d => Date.parse(d + 'T00:00:00Z');
  const dow = d => DOW[new Date(utc(d)).getUTCDay()];
  const label = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${dow(d)})`;

  function build(date, type) {
    const first = type === 'M' ? 12 : 9, meal = type === 'M' ? 18 : 13, out = [];
    let n = 1;
    for (let h = first; h < first + 9; h++) {
      if (h === meal) out.push({ name: type === 'M' ? '저녁' : '점심', s: h * 60, e: h * 60 + 60, kind: 'meal', text: '' });
      else {
        const rec = date <= REC_UNTIL || (date === SPLIT && n === 1);
        const kind = type === 'D' ? 'demo' : rec ? 'rec' : 'gen';
        out.push({ name: n + '교시', s: h * 60, e: h * 60 + 60, kind, text: type === 'D' ? '데모데이 (최종 발표)' : rec ? REC : GEN });
        n++;
      }
    }
    return type === 'D' ? out.filter(p => p.s >= 660 && p.e <= 1020) : out;
  }
  const days = []; let total = 0, round = 0;
  for (const [ym, list] of Object.entries(DATA)) for (const t of list.split(' ')) {
    const date = ym + '-' + pad(parseInt(t)), type = t.replace(/\d/g, '') || 'L';
    const periods = build(date, type);
    total += periods.filter(p => p.kind !== 'meal').length;
    const mt = type === 'M' ? { round: ++round, topic: TOPICS[round - 1] || '' } : {};   // 멘토링 데이는 몇 회차인지와 주제를 함께 둔다
    days.push({ date, type, periods, no: days.length + 1, cum: total, s: periods[0].s, e: periods.at(-1).e, ...mt });
  }
  const byDate = Object.fromEntries(days.map(d => [d.date, d]));
  const last = days.at(-1);

  // 기기 시계가 틀려도 맞게 보이도록 서버 시각과의 차이(skew)를 더해서 쓴다
  let skew = 0;
  try { skew = +sessionStorage.getItem('skew') || 0; } catch { /* 저장소를 못 쓰는 환경 */ }
  async function sync() {
    try {
      const t0 = performance.now(), r = await fetch('/api/time', { cache: 'no-store' });
      const { t } = await r.json(), took = performance.now() - t0;
      if (!r.ok || !Number.isFinite(t) || took > 4000) return;   // 너무 느린 응답은 오차가 커서 버린다
      const s = Math.round(t + took / 2 - Date.now());
      skew = Math.abs(s) < 1000 ? 0 : s;   // 1초 안쪽 차이는 측정 오차로 본다
      try { sessionStorage.setItem('skew', skew); } catch { /* 무시 */ }
    } catch { /* 서버에 닿지 않으면 기기 시계를 그대로 쓴다 */ }
  }
  if (typeof fetch === 'function' && typeof document !== 'undefined') {
    sync(); setInterval(sync, 10 * 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  }
  const clock = () => Date.now() + skew;
  // 접속한 기기의 시간대와 무관하게 한국 시간 기준
  function kst() {
    const iso = new Date(clock() + 9 * 3600e3).toISOString();
    return { date: iso.slice(0, 10), min: +iso.slice(11, 13) * 60 + +iso.slice(14, 16) };
  }
  const dur = m => m >= 60 ? `${m / 60 | 0}시간${m % 60 ? ` ${m % 60}분` : ''}` : m + '분';

  // 지금 수업 상태: 메인의 위쪽 네모와 띄우기 창이 함께 쓴다
  function now() {
    const t = kst(), today = byDate[t.date], next = days.find(d => d.date > t.date);
    const cur = today && today.periods.find(p => t.min >= p.s && t.min < p.e), meal = today && today.periods.find(p => p.kind === 'meal');
    // 한 교시는 수업 50분 + 쉬는 시간 10분. 식사 시간도 쉬는 시간으로 본다
    const isMeal = cur?.kind === 'meal', brk = cur && !isMeal ? cur.e - REST : null, rest = !!cur && (isMeal || t.min >= brk);
    const after = cur && today.periods[today.periods.indexOf(cur) + 1];
    const first = !cur ? null : !rest ? ['쉬는 시간까지', dur(brk - t.min)] : after && after.kind !== 'meal' ? [after.name + '까지', dur(cur.e - t.min)] : null;
    const up = today && t.min < today.s ? today : next;
    const wait = up ? Math.round((utc(up.date) - utc(t.date)) / 60e3) + up.s - t.min : 0;   // 다음 수업 시작까지 남은 분
    const span = m => m >= 1440 ? `${m / 1440 | 0}일 ${m % 1440 / 60 | 0}시간 ${m % 60}분` : m >= 60 ? `${m / 60 | 0}시간 ${m % 60}분` : m + '분';
    return {
      t, today, next, live: !!cur, rest, cur, brk,
      // 쉬는 중이면 쉬는 시간이, 수업 중이면 수업 50분이 얼마나 지났는지 (0~1)
      part: !cur ? 0 : isMeal ? (t.min - cur.s) / (cur.e - cur.s) : rest ? (t.min - brk) / REST : (t.min - cur.s) / (brk - cur.s),
      label: !cur ? '오늘 수업' : rest ? '지금은' : '수업 중',
      big: cur ? (isMeal ? cur.name + ' 시간' : rest ? '쉬는 시간' : cur.name) : !today ? '없음' : t.min < today.s ? '시작 전' : '끝',
      rows: !cur ? [] : [...(first ? [first] : []), ...(t.min < meal.s ? [[meal.name + '까지', dur(meal.s - t.min)]] : []), ['종료까지', dur(today.e - t.min)]],
      range: today ? `${hm(today.s)}~${hm(today.e)}` : '',
      upcoming: today && t.min < today.s ? today : next,
      // 수업 중이 아닐 때 위쪽 네모에 보여 줄 줄: 다음 수업 시작까지 남은 시간
      idle: cur || !up ? [] : [['수업까지', span(wait)]]
    };
  }
  return { DATA, EVENTS, HOLIDAYS, DOW, REST, days, total, byDate, last, pad, hm, utc, dow, label, kst, dur, now, clock, sync };
})();
