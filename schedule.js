/* ===== 일정 데이터 (메인, 띄우기 창 공용): 바뀌면 여기만 고치면 됩니다 =====
   날짜 뒤에 M = 멘토링 데이(12~21시), D = 데모데이(11~17시), 없으면 강의(09~18시) */
const Schedule = (() => {
  const DATA = {
    '2026-12': '22 23 24 27 28 29 30M 31',
    '2027-01': '4 5M 6 7 8M 11 12M 13 14 15M 18 19M 20 21 22M 25 26M 27 28 29M',
    '2027-02': '1 2M 3 4 5M 10M 11 12M 15 16M 17 18 19M 22 23M 24D'
  };
  // 원래 과목명: 딥러닝을 활용한 영상, 음성, 자연어 인식 프로젝트 / 딥러닝 기반의 생성 모델 활용 프로젝트
  const REC = '영상·음성·언어 인식';
  const GEN = '생성 모델 활용';
  const REC_UNTIL = '2026-12-28';   // 이 날까지 인식 프로젝트
  const SPLIT = '2026-12-29';       // 이 날은 1교시만 인식 프로젝트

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
        out.push({ name: n + '교시', s: h * 60, e: h * 60 + 60, kind, text: type === 'D' ? '데모데이' : rec ? REC : GEN });
        n++;
      }
    }
    return type === 'D' ? out.filter(p => p.s >= 660 && p.e <= 1020) : out;
  }
  const days = []; let total = 0;
  for (const [ym, list] of Object.entries(DATA)) for (const t of list.split(' ')) {
    const date = ym + '-' + pad(parseInt(t)), type = t.replace(/\d/g, '') || 'L';
    const periods = build(date, type);
    total += periods.filter(p => p.kind !== 'meal').length;
    days.push({ date, type, periods, no: days.length + 1, cum: total, s: periods[0].s, e: periods.at(-1).e });
  }
  const byDate = Object.fromEntries(days.map(d => [d.date, d]));
  const last = days.at(-1);

  // 접속한 기기의 시간대와 무관하게 한국 시간 기준
  function kst() {
    const iso = new Date(Date.now() + 9 * 3600e3).toISOString();
    return { date: iso.slice(0, 10), min: +iso.slice(11, 13) * 60 + +iso.slice(14, 16) };
  }
  const dur = m => m >= 60 ? `${m / 60 | 0}시간${m % 60 ? ` ${m % 60}분` : ''}` : m + '분';

  // 남은 비율: 끝나기 전에는 0%가 되지 않게 올림
  const pct = (left, all) => Math.ceil(left / all * 100) + '%';

  // 지금 수업 상태: 메인의 위쪽 네모와 띄우기 창이 함께 쓴다
  function now() {
    const t = kst(), today = byDate[t.date], next = days.find(d => d.date > t.date);
    const cur = today && today.periods.find(p => t.min >= p.s && t.min < p.e), meal = today && today.periods.find(p => p.kind === 'meal');
    return {
      t, today, next, live: !!cur,
      label: cur ? '오늘 수업 진행 중' : '오늘 수업',
      big: cur ? cur.name : !today ? '없음' : t.min < today.s ? '시작 전' : '끝',
      rows: !cur ? [] : [[cur.name, dur(cur.e - t.min), pct(cur.e - t.min, cur.e - cur.s)], ...(t.min < meal.s ? [[meal.name + '까지', dur(meal.s - t.min), pct(meal.s - t.min, meal.s - today.s)]] : []), ['종료까지', dur(today.e - t.min), pct(today.e - t.min, today.e - today.s)]],
      range: today ? `${hm(today.s)}~${hm(today.e)}` : '',
      upcoming: today && t.min < today.s ? today : next
    };
  }
  return { DATA, DOW, days, total, byDate, last, pad, hm, utc, dow, label, kst, dur, now };
})();
