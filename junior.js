'use strict';
// ---------- 주니어 출석 (회원관리 프로그램과 연결 — 회원관리가 기준) ----------
// 아이마다 회원관리 회원을 연결한다(cal_jr_kids.member_id). 출석(보강 포함)이 있는 날 = 회원관리 회원권 1회 차감(하루 1회), 결석·취소·휴강 = 0회.
// 출석 표시를 지우면 서버가 되돌린다 (cal_jr_marks 트리거 → jr_member_sync). 등록·재등록·정지는 회원관리 프로그램에서만 한다
// 표시: 출석 / 결석(연락 없음) / 취소(미리 연락 → 보강 대상) / 휴강(수업 전체 → 보강 대상)
// 보강 = 빠진 수업 대신 다른 날 수업에 그날만 넣기. 서버: cal_jr_* 함수 (app.js 보다 먼저 읽힌다 — 여기서는 함수만 만든다)
const JR_ST = { present: '출석', absent: '결석', canceled: '취소' };
const JR_DOWS = [1, 2, 3, 4, 5, 6, 0]; // 월 … 일
const jrMd = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const jrDow = (d) => DOW[toDate(d).getUTCDay()];

const JR_PAY = { card: '카드', transfer: '계좌이체', cash: '현금', etc: '기타' };
const jrWon = (n) => Number(n || 0).toLocaleString('ko-KR') + '원';

/** 그날 아이별 출석 표시 수 → 줄(k)에 dayPresent 로 붙인다 (회원관리는 하루 1회만 빠진다) */
function jrMarkDayPresent(slots) {
  const n = new Map();
  slots.forEach((s) => s.kids.forEach((k) => { if (k.status === 'present') n.set(k.kid, (n.get(k.kid) || 0) + 1); }));
  slots.forEach((s) => s.kids.forEach((k) => { k.dayPresent = n.get(k.kid) || 0; }));
}
/** 저장이 안 됐으면 반드시 알림창으로 알린다 (잠깐 뜨는 안내는 놓치기 쉽다) */
async function jrCall(fn, args) {
  const write = !/_(board|makeups|week|kids|kid|balances|grades|counts|search|pick)$/.test(fn);
  if (write && RO) { toast('보기 전용이에요. 등록·수정은 센터 PC 회원관리에서 해요'); throw new Error('read-only'); }
  let res;
  try { res = await sb.rpc(fn, args || {}); } catch (e) { res = { error: { message: String(e) } }; }
  if (res.error) {
    const msg = res.error.code ? res.error.message
      : write ? '인터넷 연결이 끊겨 저장됐는지 알 수 없어요.\n연결된 뒤 화면에서 표시를 확인하고 다시 눌러 주세요.' : '인터넷 연결을 확인해 주세요';
    if (!write) toast(msg);
    else if (msg !== 'DUP') { alert(msg); scheduleReload(); }
    throw res.error;
  }
  if (write) scheduleReload(); // 바꿨으면 뒤의 달력 숫자도 새로
  return res.data;
}
/** 남은 횟수 한 줄: {text, tone: ok|low|bad, renew: 재등록 필요, check: 확인 필요, unlinked: 회원관리 연결 안 됨} */
function jrBal(b, long) {
  if (!b) return { text: '', tone: 'ok' };
  if (b.linked === false) return { text: '회원관리 연결 안 됨 · 출석해도 횟수가 안 빠져요', tone: 'bad', renew: false, check: true, unlinked: true };
  let text, tone = 'ok', renew = false;
  const until = b.end ? `${jrMd(b.end)}까지` : '마감일 없음';
  if (b.state === 'none') { text = '회원권 없음'; tone = 'bad'; renew = true; }
  else if (b.state === 'done') { text = '횟수 다 씀'; tone = 'bad'; renew = true; }
  else if (b.state === 'closed') { text = '등록 종료됨'; tone = 'bad'; renew = true; }
  else if (b.state === 'paused') { text = `회원관리에서 정지 중 · ${until}`; tone = 'low'; }
  else if (b.state === 'expired') { text = `${jrMd(b.end)} 기간 끝남` + (b.left != null ? ` · ${b.left}회 남음` : ''); tone = 'bad'; renew = true; }
  else if (b.state === 'upcoming') text = `${jrMd(b.start)}부터` + (b.left != null ? ` ${b.left}회` : '');
  else {
    text = (b.period ? '기간권' : `남은 ${b.left}회 / ${b.total}회`) + ` · ${until}` + (long && b.end && b.days >= 0 ? ` (${b.days === 0 ? '오늘 마감' : b.days + '일 남음'})` : '');
    if (!b.more && ((!b.period && b.left <= 1) || (b.end && b.days <= 7))) { tone = 'low'; renew = true; }
  }
  if (b.more) text += ` · 다음 등록 ${b.more}회`;
  if (b.loose) { text += b.linked ? ` · 못 뺀 출석 ${b.loose}회` : ` · 등록 밖 출석 ${b.loose}회`; tone = 'bad'; }
  if (b.unpaid) { text += ' · 미결제'; tone = 'bad'; }
  return { text, tone, renew, check: !!(b.loose || b.unpaid) };
}
// ----- 학년: -2=5세 … 0=7세, 1~6=초, 7~9=중, 10~12=고 (한국 나이 기준, 서버가 해마다 1월 1일에 올려 준다) -----
const JR_GRADES = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const jrGradeName = (g) => (g == null ? '' : g <= 0 ? `${g + 7}세` : g <= 6 ? `초${g}` : g <= 9 ? `중${g - 6}` : g <= 12 ? `고${g - 9}` : '성인');
const JR_BANDS = [['all', '전체'], ['pre', '유아'], ['e12', '초1·2'], ['e34', '초3·4'], ['e56', '초5·6'], ['mid', '중·고']];
const JR_BAND_RANGE = { pre: [-2, 0], e12: [1, 2], e34: [3, 4], e56: [5, 6], mid: [7, 13] };
const jrInBand = (g, band) => band === 'all' || (g != null && g >= JR_BAND_RANGE[band][0] && g <= JR_BAND_RANGE[band][1]);
let jrGradeMap = new Map();
// 회원관리에 생년월일이 있는 아이는 서버가 학년을 계산한다 (2026-12-30~, 손으로 바꿀 수 없음)
let jrGradeAuto = new Set();
async function jrGradeLoad() {
  const list = await jrCall('cal_jr_grades');
  jrGradeMap = new Map(list.map((x) => [x.kid, x.grade]));
  jrGradeAuto = new Set(list.filter((x) => x.auto).map((x) => x.kid));
  return list;
}
const jrByGrade = (a, b) => (jrGradeMap.get(a.kid) ?? 99) - (jrGradeMap.get(b.kid) ?? 99);
/** 아이들의 평균 학년 (아무도 안 적었으면 null) */
const jrAvgGrade = (kids) => { const g = kids.map((k) => jrGradeMap.get(k.kid)).filter((x) => x != null); return g.length ? g.reduce((a, x) => a + x, 0) / g.length : null; };
function jrGradeSelect(kid, value, done) {
  if (jrGradeAuto.has(kid)) return h('span', { class: 'meta' }, `${jrGradeName(value)} · 회원관리 생년월일 기준`);
  const sel = h('select', { class: 'jr-grade-sel', 'aria-label': '학년' }, h('option', { value: '' }, '학년 선택'),
    JR_GRADES.map((g) => h('option', { value: g, selected: g === value }, jrGradeName(g))));
  sel.onchange = async () => {
    const g = sel.value === '' ? null : Number(sel.value);
    try { await jrCall('cal_jr_grade_set', { p_kid: kid, p_grade: g, p_by: state.name }); } catch { return; }
    jrGradeMap.set(kid, g);
    toast('학년을 저장했어요');
    done?.(g);
  };
  return sel;
}
/** 학년 한꺼번에 적기 */
function jrGradeSheet() {
  if (RO) return;
  const body = h('div');
  async function draw() {
    let list;
    try { list = await jrGradeLoad(); } catch { return; }
    const rows = list.filter((x) => x.active !== false).sort((a, b) => (a.grade ?? -99) - (b.grade ?? -99) || a.name.localeCompare(b.name));
    body.replaceChildren(h('div', { class: 'meta' }, '회원관리에 생년월일이 있으면 학년이 자동으로 나와요(한국 나이 8살 = 초1). 없는 아이만 여기서 적으면 돼요(해마다 1월 1일에 자동으로 올라가요). 안 적은 아이가 맨 위에 있어요.'),
      ...rows.map((x) => h('div', { class: 'jr-row flat' }, h('div', { class: 'jr-who' }, jrNameBtn({ kid: x.kid, name: x.name })), jrGradeSelect(x.kid, x.grade))),
      rows.length ? '' : h('div', { class: 'empty' }, '아직 아이가 없어요'));
  }
  openSheet({ title: '학년 적기', tall: true, body: [body], refresh: draw });
  draw();
}
/** 어디서든 아이 이름을 누르면 상세(남은 횟수·등록·출석·결석·보강) */
const jrNameBtn = (k, cls) => h('button', { type: 'button', class: cls || 'jr-name', onclick: (e) => { e.stopPropagation(); jrKidSheet(k.kid); } },
  k.name, jrGradeMap.get(k.kid) != null ? h('small', { class: 'jr-g' }, ' ' + jrGradeName(jrGradeMap.get(k.kid))) : '');
const jrBalEl = (b, long) => { const x = jrBal(b, long); return x.text ? h('small', { class: 'jr-bal ' + x.tone }, x.text) : ''; };
/** 출석 기록을 기간으로 세기: 출석(보강으로 온 것 포함) · 결석 · 취소 · 보강으로 온 횟수 · 잡아 둔 보강 */
function jrTally(marks, from, to) {
  const t = { present: 0, absent: 0, canceled: 0, makeup: 0, pending: 0 };
  for (const m of marks) {
    if ((from && m.day < from) || (to && m.day > to)) continue;
    if (m.status === 'present') { t.present++; if (m.makeup) t.makeup++; }
    else if (m.status === 'absent') t.absent++;
    else if (m.status === 'canceled') t.canceled++;
    else if (m.makeup) t.pending++;
  }
  return t;
}
const jrStats = (t) => h('div', { class: 'jr-stats' },
  [['출석', t.present, ''], ['결석', t.absent, t.absent ? 'red' : ''], ['취소', t.canceled, ''], ['보강', t.makeup, 'blue']].map(([l, n, c]) => h('div', { class: c }, h('b', {}, String(n)), h('small', {}, l))),
  t.pending ? h('div', { class: 'wait' }, h('b', {}, String(t.pending)), h('small', {}, '보강 예정')) : '');
/** 마감까지 남은 날 */
const jrLeftDays = (today, end) => { const n = diffDays(today, end); return n > 0 ? `${n}일 남음` : n === 0 ? '오늘 마감' : `${-n}일 지남`; };
/** 하나 고르기 단추 줄 */
function jrSeg(options, value, onpick) {
  const el = h('div', { class: 'seg' });
  const draw = () => el.replaceChildren(...options.map(([v, label]) => h('button', { class: v === value ? 'on' : '', onclick: () => { value = v; draw(); onpick(v); } }, label)));
  el.pick = (v) => { value = v; draw(); };
  draw();
  return el;
}
/** 달력 칸 숫자 {날짜: [출석, 인원, 미체크]} — 실패해도 달력은 그대로 */
async function jrCounts(from, to) {
  try { const { data, error } = await sb.rpc('cal_jr_counts', { p_from: from, p_to: to }); return error ? {} : data || {}; } catch { return {}; }
}
function jrBadge(day, now) {
  const c = state.jr?.[day];
  if (!c) return '';
  const [p, n, left] = c;
  const past = day < now;
  return h('span', { class: 'jrb' + (past ? (left ? ' short' : ' done') : '') }, day <= now ? `${p}/${n}` : String(n));
}
/** 달력 칸에서 주니어 숫자(둘레 조금 포함)를 눌렀는지 */
function jrHit(ev) {
  const b = ev.currentTarget.querySelector('.jrb');
  if (!b || !(ev.clientX || ev.clientY)) return false;
  const r = b.getBoundingClientRect();
  return ev.clientX >= r.left - 4 && ev.clientY <= r.bottom + 3;
}
/** 하루 목록 맨 위: 그날 주니어 수업 */
function jrDayRow(day) {
  const c = state.jr?.[day];
  if (!c) return '';
  const now = today();
  return h('button', { class: 'jr-day', onclick: () => openJunior(day) },
    h('b', {}, '📋 주니어 출석'),
    h('span', {}, day <= now ? `출석 ${c[0]} / ${c[1]}명` + (day < now && c[2] ? ` · 미체크 ${c[2]}` : '') : `${c[1]}명 예정`),
    h('i', {}, '›'));
}

// 날짜 고르기 (창 밖에 숨긴 입력칸 — 창 안에 두면 '쓰던 내용'으로 여겨져 닫히지 않는다)
let jrDateInput = null;
function jrPickDate(value, cb) {
  if (!jrDateInput) { jrDateInput = h('input', { type: 'date', class: 'jr-hidden', 'aria-hidden': 'true', tabIndex: -1 }); document.body.append(jrDateInput); }
  jrDateInput.value = value;
  jrDateInput.onchange = () => jrDateInput.value && cb(jrDateInput.value);
  try { jrDateInput.showPicker(); } catch { jrDateInput.focus(); }
}
function jrNav(day, now, go) {
  return h('div', { class: 'jr-nav' },
    h('button', { class: 'icon', 'aria-label': '전날', onclick: () => go(addDays(day, -1)) }, '‹'),
    h('button', { class: 'jr-date', onclick: () => jrPickDate(day, go) }, fmtDay(day), h('small', {}, ' ▾')),
    h('button', { class: 'icon', 'aria-label': '다음날', onclick: () => go(addDays(day, 1)) }, '›'),
    day !== now ? h('button', { class: 'pill', onclick: () => go(now) }, '오늘') : '');
}

// ---------- 주니어 출석 창: [출석] [보강] [등록] [시간표] [사진] ----------
function openJunior(day0) {
  let tab = 'day', day = day0 || today(), seq = 0;
  const tabs = h('div', { class: 'seg jr-tabs' });
  const box = h('div');
  const TABS = [['day', '출석'], ['makeup', '보강'], ['pass', '남은 횟수'], ['table', '시간표'], ['photo', '사진']];
  function drawTabs() {
    tabs.replaceChildren(...TABS.map(([k, label]) => h('button', {
      class: k === tab ? 'on' : '',
      onclick: () => {
        if (k === 'photo') { openSheets(store.get('sheetCenter', 'GRABIT')); return; } // 예전 사진 출석부
        tab = k; drawTabs(); box.replaceChildren(); draw();
      },
    }, label)));
  }
  async function draw() {
    const mine = ++seq;
    let el;
    try {
      el = tab === 'day' ? await jrDayView(day, (d) => { day = d; draw(); }, draw)
        : tab === 'makeup' ? await jrMakeupView(draw) : tab === 'pass' ? await jrPassView() : await jrTableView();
    } catch { el = h('div', {}, h('div', { class: 'empty' }, '불러오지 못했어요'), h('button', { class: 'pill wide', onclick: draw }, '다시 불러오기')); }
    if (mine === seq) box.replaceChildren(el);
  }
  drawTabs();
  const s = openSheet({ title: '주니어 출석', tall: true, body: [tabs, box], refresh: draw });
  s.drawComments = draw; // 다른 기기에서 체크하면 바로 보이게
  draw();
}

// ----- 출석: 그날 수업 전부 -----
async function jrDayView(day, go, redraw) {
  const t = today();
  const [b, bal, past] = await Promise.all([
    jrCall('cal_jr_board', { p_from: day, p_to: day }), jrCall('cal_jr_balances'), jrCounts(addDays(t, -45), addDays(t, -1)),
  ]);
  const bals = new Map(bal.map((x) => [x.kid, x]));
  const missed = Object.entries(past).filter(([d, c]) => c[2] && d !== day).sort();
  const now = b.today;
  const slots = (b.days[0] || { slots: [] }).slots;
  jrMarkDayPresent(slots);
  const nav = h('div', {}, missed.length ? h('div', { class: 'jr-warn' }, h('b', {}, '체크 안 한 지난 수업이 있어요'),
    h('div', {}, missed.map(([d, c]) => h('button', { class: 'pill', onclick: () => go(d) }, `${jrMd(d)} (${jrDow(d)}) ${c[2]}명`)))) : '', jrNav(day, now, go));
  if (!slots.length) {
    return h('div', {}, nav, day < b.start
      ? h('div', { class: 'jr-note' }, h('b', {}, '주니어 시간표는 ' + fmtDay(b.start) + '부터예요'),
        h('button', { class: 'primary wide', onclick: () => go(b.start) }, jrMd(b.start) + ' 첫 수업 보기'))
      : h('div', { class: 'jr-note' }, HOLIDAYS[day] && ![0, 6].includes(toDate(day).getUTCDay())
        ? HOLIDAYS[day] + ' · 평일 공휴일은 주니어 수업이 없어요' : '이날은 주니어 수업이 없어요'));
  }
  const all = slots.filter((s) => !s.closed).flatMap((s) => s.kids);
  const n = (st) => all.filter((k) => k.status === st).length;
  const left = all.filter((k) => !k.status && !k.hold).length, hold = all.filter((k) => k.hold).length;
  const tot = h('div', { class: 'jr-tot' },
    h('span', { class: 'st st-present' }, '출석 ' + n('present')),
    h('span', { class: 'st st-absent' }, '결석 ' + n('absent')),
    h('span', { class: 'st st-canceled' }, '취소 ' + n('canceled')),
    left ? h('span', { class: 'st' }, (day > now ? '예정 ' : '미체크 ') + left) : '',
    hold ? h('span', { class: 'st' }, '연기 ' + hold) : '',
    slots.some((s) => s.closed) ? h('span', { class: 'st st-absent' }, '휴강 ' + slots.filter((s) => s.closed).length) : '');
  // 아이 없는 수업(시간표 틀만 있는 칸)은 한 줄로 모은다 — 누르면 그 수업 칸이 열린다 (이날만 아이 추가·휴강)
  const used = slots.filter((s) => s.closed || s.kids.length), empty = slots.filter((s) => !s.closed && !s.kids.length);
  const emptyBox = empty.length ? h('div', { class: 'jr-empty-slots' }, h('small', {}, '아이 없는 수업'),
    ...empty.map((s) => h('button', { class: 'pill', onclick: (e) => {
      const box = e.currentTarget.parentElement;
      box.before(jrSlotCard(day, s, now, redraw, bals));
      e.currentTarget.remove();
      if (!box.querySelector('button')) box.remove();
    } }, s.time))) : '';
  return h('div', {}, nav, tot, ...used.map((s) => jrSlotCard(day, s, now, redraw, bals)), emptyBox);
}

function jrSlotCard(day, s, now, redraw, bals) {
  const future = day > now;
  const kids = s.kids;
  const todo = kids.filter((k) => !k.status && !k.hold);
  const allPresent = async () => {
    if (!confirm(`${fmtDay(day)} ${s.time}\n${todo.map((k) => k.name).join(', ')}\n\n${todo.length}명 모두 출석으로 할까요? (회원관리에서 아이마다 하루 1회 차감)`)) return;
    let r;
    try { r = await jrCall('cal_jr_all_present', { p_day: day, p_slot: s.id, p_by: state.name }); } catch { return; }
    toast(`${s.time} ${r.count}명 출석`);
    if (r.need.length) alert(`출석은 저장했어요.\n\n등록이 없거나 횟수·기간이 지난 아이: ${r.need.join(', ')}\n[등록] 탭에서 확인해 주세요.`);
    redraw();
  };
  const run = async (fn, args, done) => { try { await jrCall(fn, args); } catch { return; } if (done) toast(done); redraw(); };
  const menu = () => ask(`${fmtDay(day)} ${s.time}`, s.closed ? '휴강을 풀까요?' : '이 수업만 바꿔요', s.closed
    ? [['휴강 풀기', () => run('cal_jr_close', { p_day: day, p_slot: s.id, p_on: false, p_by: state.name }, '휴강을 풀었어요')]]
    : [['아이 추가', () => jrKidPick(`${jrMd(day)} ${s.time} 이날만 추가`, async (kid, name) => {
      const id = kid ?? (await jrCall('cal_jr_kid_save', { p_id: null, p_name: name, p_center: 'GRABON', p_memo: null, p_by: state.name })).kid;
      await jrCall('cal_jr_extra', { p_day: day, p_slot: s.id, p_kid: id, p_on: true, p_by: state.name });
      toast(name + ' 이날만 추가했어요');
    }, jrAvgGrade(s.kids))],
    ['휴강', () => { if (confirm(`${fmtDay(day)} ${s.time} 수업을 휴강할까요?\n이 수업 아이들은 [보강] 탭에 모여요.`)) run('cal_jr_close', { p_day: day, p_slot: s.id, p_on: true, p_by: state.name }, '휴강으로 바꿨어요'); }]]);
  const info = [s.kind === '1:1' ? '1:1' : kids.length + '명', s.coaches > 1 ? '코치 ' + s.coaches : '', s.memo].filter(Boolean).join(' · ');
  return h('div', { class: 'jr-slot' + (s.closed ? ' closed' : '') },
    h('div', { class: 'jr-sh' }, h('b', {}, s.time), h('span', {}, info), h('span', { class: 'grow' }),
      !s.closed && !future && todo.length ? h('button', { class: 'pill', onclick: allPresent }, '남은 아이 모두 출석') : '',
      h('button', { class: 'icon', 'aria-label': '수업 메뉴', onclick: menu }, '⋯')),
    s.closed ? h('div', { class: 'jr-closed' }, '휴강 — 이 수업 아이들은 [보강] 탭에서 보강을 잡아요') : '',
    kids.length ? kids.map((k) => jrKidRow(day, s, k, now, redraw, bals.get(k.kid))) : h('div', { class: 'jr-row' }, h('div', { class: 'jr-who' }, h('small', {}, '아이가 없어요 (⋯ → 아이 추가)'))));
}

let jrBusy = false;
function jrKidRow(day, s, k, now, redraw, bal, title) {
  const future = day > now;
  const set = async (st) => {
    if (jrBusy) return; // 두 번 눌림 방지
    const next = k.status === st ? null : st;
    if (k.status) { // 이미 체크한 것을 바꾸거나 지울 때는 꼭 묻는다 (남은 횟수가 바뀜)
      const effect = k.status === 'present' ? (k.dayPresent > 1 ? '같은 날 다른 수업 출석이 있어서 남은 횟수는 그대로예요.' : '남은 횟수가 1회 돌아와요.')
        : next === 'present' ? (k.dayPresent > 0 ? '같은 날 이미 출석이 있어서 더 빠지지 않아요.' : '1회 차감돼요.') : '남은 횟수는 그대로예요.';
      if (!confirm(`${k.name} · ${fmtDay(day)} ${s.time}\n\n${JR_ST[k.status]} → ${next ? JR_ST[next] : '표시 지움'}\n${effect} 바꿀까요?`)) return;
    }
    jrBusy = true;
    try {
      const r = await jrCall('cal_jr_set', { p_day: day, p_slot: s.id, p_kid: k.kid, p_status: next, p_by: state.name, p_expect: k.status || '' });
      toast(`${k.name} ${next ? JR_ST[next] : '표시 지움'}` + (next === 'present' || k.status === 'present' ? ' · ' + jrBal(r.sum).text : '') + (r.makeup_removed ? ' · 잡아 둔 보강도 뺐어요' : ''));
    } catch { /* 알림창으로 이미 알림 */ } finally { jrBusy = false; }
    redraw();
  };
  const tags = [];
  if (k.extra) tags.push(h('span', { class: 'jr-tag' }, k.makeup_for ? `보강 · ${jrMd(k.makeup_for.day)} ${k.makeup_for.time} 대신` : '이날만'));
  if (k.hold) tags.push(h('span', { class: 'jr-tag hold' }, `연기 중 ~${jrMd(k.hold)}`));
  const missed = !k.hold && (k.status === 'canceled' || k.status === 'absent' || (s.closed && k.status !== 'present'));
  const sub = k.makeup
    ? h('small', { class: 'jr-mk' }, `보강 ${jrMd(k.makeup.day)} (${jrDow(k.makeup.day)}) ${k.makeup.time}` + (k.makeup.status ? ' · ' + JR_ST[k.makeup.status] : ''))
    : missed ? h('button', { class: 'jr-mkbtn', onclick: () => jrMakeupPick({ kid: k.kid, name: k.name, day, slot: s.id, time: s.time }) }, '보강 잡기 ›') : '';
  return h('div', { class: 'jr-row' },
    h('div', { class: 'jr-who' }, title ? h('b', {}, title, tags) : h('button', { class: 'jr-name', onclick: () => jrKidSheet(k.kid) }, k.name, tags), jrBalEl(bal), sub,
      k.note && k.note !== '보강' ? h('small', {}, k.note) : ''),
    s.closed || k.hold ? '' : h('div', { class: 'jr-st' }, Object.entries(JR_ST)
      .filter(([st]) => !(future && st === 'present'))
      .map(([st, label]) => h('button', { class: st + (k.status === st ? ' on' : ''), onclick: () => set(st) }, label))),
    k.extra && !k.status ? h('button', { class: 'icon', 'aria-label': '이날 추가 빼기', onclick: async () => {
      if (!confirm(`${k.name} 을(를) 이 수업에서 뺄까요?`)) return;
      try { await jrCall('cal_jr_extra', { p_day: day, p_slot: s.id, p_kid: k.kid, p_on: false, p_by: state.name }); } catch { return; }
      redraw();
    } }, '✕') : '');
}

// ----- 보강 잡기: 앞으로 2주 수업을 한 번에 보여 주고 하나를 누른다 -----
function jrMakeupPick(src) {
  if (RO) return;
  const box = h('div');
  let from = null, to = null, seq = 0, busy = false;
  const pick = async (day, s) => {
    if (busy) return;
    busy = true;
    try { await jrCall('cal_jr_makeup', { p_src_day: src.day, p_src_slot: src.slot, p_kid: src.kid, p_day: day, p_slot: s.id, p_by: state.name }); } catch { busy = false; return; }
    toast(`${src.name} 보강: ${fmtDay(day)} ${s.time}`);
    history.back();
  };
  async function draw() {
    const mine = ++seq;
    const now = today();
    if (!from) { from = now; to = addDays(now, 13); }
    let b;
    try { b = await jrCall('cal_jr_board', { p_from: from, p_to: to }); } catch { return; }
    if (mine !== seq) return;
    if (to < b.start) { from = b.start; to = addDays(b.start, 13); draw(); return; } // 시간표 시작 전이면 시작하는 주부터
    const days = b.days.map((d) => [d.day, d.slots.filter((s) => !s.closed && !s.kids.some((k) => k.kid === src.kid))]).filter(([, l]) => l.length);
    box.replaceChildren(
      from >= now ? h('button', { class: 'link', onclick: () => { from = addDays(now, -14); draw(); } }, '이미 보강을 했어요 (지난 2주 보기)') : '',
      ...days.map(([day, list]) => h('div', { class: 'jr-sec' }, h('h3', {}, fmtDay(day) + (day === now ? ' · 오늘' : '')),
        list.map((s) => h('button', { class: 'item', onclick: () => pick(day, s) }, h('time', {}, s.time), h('div', {},
          h('strong', {}, [s.kind === '1:1' ? '1:1' : s.kids.length + '명', s.coaches > 1 ? '코치 ' + s.coaches : ''].filter(Boolean).join(' · ')),
          h('small', {}, s.kids.map((k) => k.name).join(', ') || '아이 없음')))))),
      days.length ? '' : h('div', { class: 'jr-note' }, '넣을 수 있는 수업이 없어요'),
      diffDays(from, to) < 28 ? h('button', { class: 'pill wide', onclick: () => { to = addDays(to, 13); draw(); } }, '더 뒤 날짜 보기') : '');
  }
  openSheet({ title: src.name + ' 보강 잡기', tall: true, refresh: draw,
    body: [h('div', { class: 'meta' }, `빠진 수업: ${fmtDay(src.day)} ${src.time}\n보강할 수업을 누르세요`), box] });
  draw();
}

// ----- 보강 탭 -----
async function jrMakeupView(redraw) {
  const m = await jrCall('cal_jr_makeups');
  const sec = (title, rows, empty) => h('div', { class: 'jr-sec' }, h('h3', {}, title, rows.length ? h('span', {}, ' ' + rows.length) : ''),
    rows.length ? rows : h('div', { class: 'empty small' }, empty));
  const pickBtn = (x) => h('button', { class: 'pill red w', onclick: () => jrMakeupPick({ kid: x.kid, name: x.name, day: x.day, slot: x.slot, time: x.time }) }, '보강 잡기');
  const who = (x, line) => h('div', { class: 'jr-who' }, h('button', { class: 'jr-name', onclick: () => jrKidSheet(x.kid) }, x.name), h('small', {}, line));
  const owed = m.owed.map((x) => h('div', { class: 'jr-row' },
    who(x, `${jrMd(x.day)} (${jrDow(x.day)}) ${x.time} · ${x.status === 'closed' ? '휴강' : '취소'}` + (x.note && x.note !== '휴강' ? ' · ' + x.note : '')), pickBtn(x)));
  const planned = m.planned.map((x) => h('div', { class: 'jr-row' },
    who(x, `${jrMd(x.day)} (${jrDow(x.day)}) ${x.time} 보강` + (x.for ? ` · ${jrMd(x.for.day)} ${x.for.time} 대신` : '')),
    x.status ? h('em', { class: 'st st-' + x.status }, JR_ST[x.status]) : h('button', { class: 'link w', onclick: async () => {
      if (!confirm(`${x.name} ${jrMd(x.day)} ${x.time} 보강을 뺄까요?\n빠진 수업은 다시 '보강 잡아야 할 아이'로 가요.`)) return;
      try { await jrCall('cal_jr_extra', { p_day: x.day, p_slot: x.slot, p_kid: x.kid, p_on: false, p_by: state.name }); } catch { return; }
      redraw();
    } }, '빼기')));
  const absent = m.absent.map((x) => h('div', { class: 'jr-row' },
    who(x, `${jrMd(x.day)} (${jrDow(x.day)}) ${x.time} · 결석` + (x.note ? ' · ' + x.note : '')), pickBtn(x)));
  return h('div', {},
    sec('보강 잡아야 할 아이 (취소·휴강)', owed, '없어요'),
    sec('잡아 둔 보강', planned, '없어요'),
    sec('최근 30일 결석 (연락 없음 — 필요하면 보강)', absent, '없어요'));
}

// ----- 시간표 탭: [한눈에] 요일×시간 표 / [요일별] 목록 -----
let jrTableMode = null; // junior.js 는 app.js 보다 먼저 읽히므로 store 는 화면을 열 때 읽는다
async function jrTableView() {
  let [w, grades, bals] = await Promise.all([jrCall('cal_jr_week'), jrGradeLoad(), jrCall('cal_jr_balances').catch(() => [])]);
  jrTableMode = jrTableMode || store.get('jrTable', 'grid');
  const noGrade = grades.filter((x) => x.active !== false && x.grade == null).length;
  let band = 'all';
  const kidsAll = new Set(w.slots.flatMap((s) => s.kids.map((k) => k.kid)));
  const body = h('div');
  const draw = () => body.replaceChildren(jrTableMode === 'grid' ? jrWeekGrid(w.slots, jrSlotEdit, w.ref === w.today ? new Date(w.today + 'T12:00').getDay() : -1, band, RO ? undefined : onMove) : jrWeekList(w.slots, band));
  const reload = async () => {
    try { [w, bals] = await Promise.all([jrCall('cal_jr_week'), jrCall('cal_jr_balances').catch(() => bals)]); } catch { return; }
    draw();
  };
  // 이름을 끌어 다른 수업에 놓으면: 확인 → 옮기기. 등록·남은 횟수·결제·지난 출석은 아이에게 붙어 있어 그대로 따라간다
  function onMove({ roster, kid, name, from, to }) {
    const a = w.slots.find((s) => s.id === from), b = w.slots.find((s) => s.id === to);
    if (!a || !b) return;
    if (b.kids.some((k) => k.kid === kid)) { toast(`${name}은(는) 이미 그 수업에 있어요`); return; }
    const cap = b.kind === '1:1' ? 1 : 5 * (Number(b.coaches) || 1), n = b.kids.length + 1;
    const bal = bals.find((x) => x.kid === kid), bt = bal ? jrBal(bal) : null;
    ask(`${name} 옮기기`, [
      h('b', { class: 'jr-mv-to' }, `${DOW[Number(a.dow)]} ${a.time}  →  ${DOW[Number(b.dow)]} ${b.time}`),
      h('div', {}, `${w.ref === w.today ? '오늘' : fmtDay(w.ref)}부터 바뀌고, 지난 출석은 그대로 남아요.`),
      h('div', { class: 'jr-mv-bal' }, '등록·남은 횟수·결제는 그대로 따라가요', bt?.text ? h('small', { class: 'jr-bal ' + bt.tone }, bt.text) : ''),
      n > cap ? h('div', { class: 'jr-mv-warn' }, `옮기면 ${n}명 — 정원 ${cap}명을 넘어요`) : '',
    ], [['옮기기', async () => {
      let r;
      try { r = await jrCall('cal_jr_roster_move', { p_id: roster, p_slot: to, p_by: state.name }); } catch { reload(); return; }
      toast(`${name} → ${DOW[Number(b.dow)]} ${b.time} (${r.from === w.today ? '오늘' : jrMd(r.from)}부터)`);
      reload();
    }]]);
  }
  const bands = h('div', { class: 'jr-bands' });
  const drawBands = () => bands.replaceChildren(...JR_BANDS.map(([k, label]) => h('button', { type: 'button', class: k === band ? 'on' : '', onclick: () => { band = k; drawBands(); draw(); } }, label)),
    h('button', { type: 'button', class: 'edit', onclick: jrGradeSheet }, noGrade ? `학년 적기 (${noGrade}명)` : '학년 고치기'));
  drawBands();
  const seg = jrSeg([['grid', '한눈에 보기'], ['list', '요일별 목록']], jrTableMode, (v) => { jrTableMode = v; store.set('jrTable', v); draw(); });
  draw();
  return h('div', {},
    seg,
    bands,
    h('div', { class: 'meta' }, `${fmtDay(w.ref)} 기준 · 수업 ${w.slots.length}개 · 아이 ${kidsAll.size}명 · ${RO ? '보기 전용이에요' : `수업을 누르면 고치고, 이름을 꾹 눌러 끌면 다른 수업으로 옮겨요\n고치면 ${w.ref === w.today ? '오늘' : fmtDay(w.ref)}부터 적용되고, 지난 출석 기록은 그대로 남아요.`}`),
    body,
    h('button', { class: 'primary wide w', onclick: () => jrSlotEdit(null) }, '＋ 수업 추가'));
}
/** 일주일 표: 가로 요일, 세로 시각, 칸마다 아이 이름 */
function jrWeekGrid(slots, onPick, todayDow, band = 'all', onMove) {
  const days = JR_DOWS.filter((d) => slots.some((s) => Number(s.dow) === d));
  const times = [...new Set(slots.map((s) => s.time))].sort();
  if (!days.length) return h('div', { class: 'empty' }, '아직 수업이 없어요');
  const kidsOn = (d) => new Set(slots.filter((s) => Number(s.dow) === d).flatMap((s) => s.kids.map((k) => k.kid))).size;
  // 칸의 학년 범위: 3학년 넘게 벌어지면 빨갛게
  const range = (kids) => {
    const g = kids.map((k) => jrGradeMap.get(k.kid)).filter((x) => x != null);
    if (!g.length) return '';
    const lo = Math.min(...g), hi = Math.max(...g);
    return h('i', { class: 'jr-rg' + (hi - lo >= 3 ? ' wide' : '') }, lo === hi ? jrGradeName(lo) : `${jrGradeName(lo)}~${jrGradeName(hi)}`);
  };
  const off = (s) => band !== 'all' && !s.kids.some((k) => jrInBand(jrGradeMap.get(k.kid), band));
  const nameBtn = (k, cls) => { const b = jrNameBtn(k, cls); if (onMove) Object.assign(b.dataset, { roster: k.roster, kid: k.kid, name: k.name }); return b; };
  const wrap = h('div', { class: 'jr-wk-wrap' }, h('table', { class: 'jr-wk', style: '--n:' + days.length },
    h('thead', {}, h('tr', {}, h('th', {}, ''), days.map((d) => h('th', { class: (d === 0 ? 'sun' : d === 6 ? 'sat' : '') + (d === todayDow ? ' today' : '') }, DOW[d], h('small', {}, d === todayDow ? '오늘' : kidsOn(d) + '명'))))),
    h('tbody', {}, times.map((t) => h('tr', {}, h('th', {}, t),
      days.map((d) => h('td', {}, slots.filter((s) => Number(s.dow) === d && s.time === t).map((s) =>
        h('div', { class: 'jr-wk-c' + (s.kind === '1:1' ? ' one' : '') + (s.kids.length ? '' : ' empty') + (off(s) ? ' off' : ''), 'data-slot': s.id, onclick: () => onPick(s) },
          h('button', { type: 'button', class: 'jr-wk-h', 'aria-label': `${DOW[d]} ${t} 수업 고치기` },
            h('b', {}, s.kind === '1:1' ? '1:1' : s.kids.length + '명'), s.coaches > 1 ? h('i', {}, '코치 ' + s.coaches) : '', range(s.kids)),
          [...s.kids].sort(jrByGrade).map((k) => nameBtn(k, 'jr-wk-n' + (jrInBand(jrGradeMap.get(k.kid), band) ? '' : ' off'))))))))))));
  if (onMove) jrGridDrag(wrap, onMove);
  return wrap;
}
/** 표에서 이름 끌어 옮기기. 손가락은 0.45초 꾹 눌러야 잡히고(바로 밀면 스크롤, 살짝 누르면 상세), 마우스는 끌면 잡힌다 */
function jrGridDrag(wrap, onDrop) {
  let d = null, swallow = false, raf = 0;
  const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.jr-wk-c[data-slot]') || null;
  const move = (x, y) => {
    d.x = x; d.y = y;
    d.ghost.style.left = x + 'px'; d.ghost.style.top = y + 'px';
    const c = cellAt(x, y), over = c && c !== d.from ? c : null;
    if (over !== d.over) { d.over?.classList.remove('drop'); d.over = over; over?.classList.add('drop'); }
  };
  const tick = () => { // 창 위·아래 끝으로 끌면 저절로 스크롤
    if (!d?.on) return;
    if (!wrap.isConnected) { stop(); return; }
    const sc = wrap.closest('.sheet-body');
    if (sc) {
      const r = sc.getBoundingClientRect(), edge = 56;
      const v = d.y < r.top + edge ? -Math.ceil((r.top + edge - d.y) / 5) : d.y > r.bottom - edge ? Math.ceil((d.y - r.bottom + edge) / 5) : 0;
      if (v) { sc.scrollTop += v; move(d.x, d.y); }
    }
    raf = requestAnimationFrame(tick);
  };
  const lift = () => {
    if (!d || d.on) return;
    d.on = true;
    navigator.vibrate?.(25);
    d.el.classList.add('lifted'); d.from.classList.add('jr-from'); wrap.classList.add('jr-dnd');
    d.ghost = h('div', { class: 'ghost jr-ghost' }, d.name);
    document.body.append(d.ghost);
    move(d.x, d.y);
    raf = requestAnimationFrame(tick);
  };
  const onMouseMove = (ev) => drag(ev.clientX, ev.clientY);
  const onMouseUp = () => end();
  function stop() {
    if (!d) return;
    clearTimeout(d.timer); cancelAnimationFrame(raf);
    d.ghost?.remove();
    d.el.classList.remove('lifted'); d.from.classList.remove('jr-from'); d.over?.classList.remove('drop'); wrap.classList.remove('jr-dnd');
    window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp);
    d = null;
  }
  function start(target, x, y, touch) {
    const el = target.closest?.('.jr-wk-n[data-roster]');
    if (!el || d) return;
    d = { el, from: el.closest('.jr-wk-c'), roster: Number(el.dataset.roster), kid: Number(el.dataset.kid), name: el.dataset.name, x, y, x0: x, y0: y, touch, on: false, over: null };
    if (touch) d.timer = setTimeout(lift, 450);
    else { window.addEventListener('mousemove', onMouseMove); window.addEventListener('mouseup', onMouseUp); }
  }
  function drag(x, y) {
    if (!d) return false;
    if (!d.on) {
      const far = Math.hypot(x - d.x0, y - d.y0);
      if (d.touch) { if (far > 10) stop(); return false; }
      if (far < 6) return false;
      lift();
    }
    move(x, y);
    return true;
  }
  function end() {
    if (!d) return;
    const { on, over, roster, kid, name, from } = d;
    stop();
    if (!on) return;
    swallow = true; setTimeout(() => (swallow = false), 400);
    if (over) onDrop({ roster, kid, name, from: Number(from.dataset.slot), to: Number(over.dataset.slot) });
  }
  wrap.addEventListener('touchstart', (ev) => { if (ev.touches.length === 1) start(ev.target, ev.touches[0].clientX, ev.touches[0].clientY, true); else stop(); }, { passive: true });
  wrap.addEventListener('touchmove', (ev) => { if (d && drag(ev.touches[0].clientX, ev.touches[0].clientY) && ev.cancelable) ev.preventDefault(); }, { passive: false });
  wrap.addEventListener('touchend', (ev) => { if (d?.on && ev.cancelable) ev.preventDefault(); end(); });
  wrap.addEventListener('touchcancel', () => stop());
  wrap.addEventListener('mousedown', (ev) => { if (ev.button === 0 && !d) start(ev.target, ev.clientX, ev.clientY, false); });
  wrap.addEventListener('click', (ev) => { if (swallow) { swallow = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
  wrap.addEventListener('contextmenu', (ev) => { if (ev.target.closest?.('.jr-wk-n')) ev.preventDefault(); });
}
function jrWeekList(slots, band = 'all') {
  slots = slots.filter((s) => band === 'all' || s.kids.some((k) => jrInBand(jrGradeMap.get(k.kid), band)));
  const groups = JR_DOWS.map((d) => [d, slots.filter((s) => Number(s.dow) === d)]).filter(([, l]) => l.length);
  return h('div', {}, groups.map(([d, list]) => h('div', { class: 'jr-sec' }, h('h3', {}, DOW[d] + '요일'),
    list.map((s) => h('div', { class: 'item', onclick: () => jrSlotEdit(s) }, h('time', {}, s.time),
      h('div', {}, h('button', { type: 'button', class: 'jr-slot-t' }, [s.kind === '1:1' ? '1:1' : s.kids.length + '명', s.coaches > 1 ? '코치 ' + s.coaches : '', s.memo].filter(Boolean).join(' · '), ' · 고치기 ›'),
        h('div', { class: 'jr-names' }, s.kids.length ? [...s.kids].sort(jrByGrade).map((k) => jrNameBtn(k, 'jr-chip' + (jrInBand(jrGradeMap.get(k.kid), band) ? '' : ' off'))) : h('small', {}, '아이 없음'))))))));
}

function jrSlotEdit(slot) {
  if (RO) return;
  let cur = slot || { id: null, dow: 6, time: '11:00', minutes: 60, kind: 'group', coaches: 1, memo: '' };
  let kind = cur.kind;
  const dow = h('select', {}, JR_DOWS.map((d) => h('option', { value: d, selected: d === Number(cur.dow) }, DOW[d] + '요일')));
  const time = timePick(cur.time, 10);
  const minutes = h('input', { type: 'number', value: cur.minutes, min: 10, max: 300, step: 10, inputMode: 'numeric' });
  const coaches = h('input', { type: 'number', value: cur.coaches, min: 1, max: 9, inputMode: 'numeric' });
  const memo = h('input', { value: cur.memo || '', maxLength: 60, placeholder: '메모 (선택)' });
  const kindSeg = h('div', { class: 'seg' });
  const drawKind = () => kindSeg.replaceChildren(...[['group', '그룹'], ['1:1', '1:1']].map(([k, label]) =>
    h('button', { class: k === kind ? 'on' : '', onclick: () => { kind = k; drawKind(); } }, label)));
  drawKind();
  const kidsBox = h('div');
  async function drawKids() {
    if (!cur.id) { kidsBox.replaceChildren(h('div', { class: 'meta' }, '수업을 저장하면 아이를 넣을 수 있어요')); return; }
    let w;
    try { w = await jrCall('cal_jr_week'); } catch { return; }
    const kids = (w.slots.find((x) => x.id === cur.id) || { kids: [] }).kids;
    kidsBox.replaceChildren(
      ...kids.map((k) => h('div', { class: 'jr-row flat' }, h('div', { class: 'jr-who' }, jrNameBtn(k)),
        h('button', { class: 'link', onclick: async () => {
          if (!confirm(`${k.name} 을(를) 이 수업에서 뺄까요?\n오늘부터 빠지고 지난 출석은 남아요.`)) return;
          try { await jrCall('cal_jr_roster_end', { p_id: k.roster, p_by: state.name }); } catch { return; }
          drawKids();
        } }, '빼기'))),
      kids.length ? '' : h('div', { class: 'empty small' }, '아직 아이가 없어요'),
      h('button', { class: 'pill wide', onclick: () => jrKidPick('수업에 아이 넣기', async (kid, name) => {
        await jrCall('cal_jr_roster_add', { p_slot: cur.id, p_kid: kid, p_name: name, p_center: 'GRABON', p_by: state.name });
        toast(name + ' 넣었어요');
      }, jrAvgGrade(kids)) }, '＋ 아이 넣기'));
  }
  const save = h('button', { class: 'primary', onclick: async () => {
    if (!time.value) { toast('시작 시각을 넣어 주세요'); return; }
    save.disabled = true;
    let r;
    try {
      r = await jrCall('cal_jr_slot_save', { p_id: cur.id, p_dow: Number(dow.value), p_time: time.value, p_minutes: Number(minutes.value) || 60,
        p_kind: kind, p_coaches: Number(coaches.value) || 1, p_memo: memo.value, p_by: state.name });
    } catch { save.disabled = false; return; }
    save.disabled = false;
    if (!cur.id) { cur = { ...cur, id: r.id }; toast('수업을 만들었어요. 이제 아이를 넣으세요'); drawKids(); return; }
    toast('저장했어요');
    history.back();
  } }, '저장');
  const field = (label, ...kids) => h('div', { class: 'field' }, h('label', {}, label), ...kids);
  openSheet({
    title: slot ? `${DOW[Number(slot.dow)]}요일 ${slot.time} 수업` : '새 수업', tall: true, actions: [save], refresh: drawKids,
    body: [
      h('div', { class: 'row' }, field('요일', dow), field('시작', time)),
      h('div', { class: 'row' }, field('수업 시간(분)', minutes), field('코치 수', coaches)),
      field('종류', kindSeg), field('메모', memo), field('아이', kidsBox),
      slot ? h('button', { class: 'link', onclick: async () => {
        if (!confirm('이 수업을 없앨까요?\n오늘부터 시간표에서 빠지고 지난 출석 기록은 남아요.')) return;
        try { await jrCall('cal_jr_slot_end', { p_id: slot.id, p_by: state.name }); } catch { return; }
        toast('수업을 없앴어요');
        history.back();
      } }, '이 수업 없애기') : '',
    ],
  });
  drawKids();
}

// ----- 아이 고르기 (명단 찾기 · 새 아이) -----
function jrKidPick(title, onPick, near = null) {
  const q = h('input', { type: 'search', placeholder: '이름 찾기 · 없으면 새 이름 입력' });
  const out = h('div');
  let timer, seq = 0, busy = false;
  const pick = async (kid, name) => {
    if (busy) return;
    busy = true;
    try { await onPick(kid, name); } catch { busy = false; return; }
    history.back();
  };
  async function run() {
    const mine = ++seq;
    const term = q.value.trim();
    let rows, mems;
    try {
      [rows, mems] = await Promise.all([jrCall('cal_jr_kids', { p_q: term }), jrCall('cal_jr_member_pick', { p_q: term }).catch(() => []), jrGradeLoad()]);
    } catch { return; }
    if (mine !== seq) return;
    rows = rows.filter((r) => r.active !== false || r.name === term); // 삭제한 아이는 이름을 다 적었을 때만 다시 보인다
    const far = (r) => (jrGradeMap.get(r.kid) == null ? 99 : Math.abs(jrGradeMap.get(r.kid) - near));
    if (near != null) rows = [...rows].sort((a, b) => far(a) - far(b));
    // 회원관리 회원을 고르면 타임트리 아이를 만들면서 연결까지 (출석하면 그 회원권에서 1회씩 빠진다)
    const pickMember = async (m) => {
      if (busy) return;
      busy = true;
      let r;
      try { r = await jrCall('cal_jr_kid_from_member', { p_member: m.id, p_by: state.name }); } catch { busy = false; return; }
      busy = false;
      await pick(r.kid, r.name);
    };
    const memInfo = (m) => [m.no ? '회원번호 ' + m.no : '', m.junior ? '주니어' : '일반',
      m.pass === 'count' && m.left != null ? `남은 ${m.left}회` : m.pass === 'period' ? '기간권' : '',
      m.end ? jrMd(m.end) + '까지' : '', m.full && m.full !== m.name ? '회원관리 이름: ' + m.full : ''].filter(Boolean).join(' · ');
    const memList = mems.length ? h('div', { class: 'jr-sec' },
      h('h3', {}, term ? '회원관리에서 고르기' : '회원관리 주니어 · 아직 타임트리에 없음', h('span', {}, ' ' + mems.length)),
      h('small', { class: 'jr-pick-hint' }, '고르면 회원관리 회원과 바로 연결돼요. 출석하면 그 회원권에서 1회씩 빠져요'),
      ...mems.map((m) => h('button', { class: 'item', onclick: () => pickMember(m) }, h('div', {}, h('strong', {}, m.name), h('small', {}, memInfo(m)))))) : '';
    const fresh = term && !rows.some((r) => r.name === term)
      ? h('button', { class: mems.length ? 'pill wide' : 'primary wide', onclick: () => pick(null, term) }, `＋ '${term}' 새 아이로 (회원관리 연결은 나중에)`) : '';
    out.replaceChildren(
      ...rows.map((r) => h('button', { class: 'item', onclick: () => pick(r.kid, r.name) },
        h('div', {}, h('strong', {}, r.name, jrGradeMap.get(r.kid) != null ? h('small', { class: 'jr-g' }, ' ' + jrGradeName(jrGradeMap.get(r.kid))) : ''), r.memo || !r.active ? h('small', {}, [r.memo, r.active ? '' : '쉬는 중'].filter(Boolean).join(' · ')) : ''))),
      memList, fresh,
      !rows.length && !term && !mems.length ? h('div', { class: 'empty' }, '아직 명단이 없어요') : '');
  }
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
  openSheet({ title, tall: true, body: [q, out], refresh: run });
  run();
}

/** 타임트리 아이 ↔ 회원관리 회원 연결 (출석하면 그 회원 회원권에서 빠진다) */
function jrLinkSheet(kid, name, cur) {
  if (RO) return;
  const q = h('input', { type: 'search', placeholder: '회원 이름 또는 회원번호', value: name.replace(/\s+/g, ''), enterkeyhint: 'search' });
  const out = h('div');
  let timer, seq = 0, busy = false;
  const save = async (m) => {
    if (busy) return;
    const msg = m
      ? `타임트리 '${name}' ↔ 회원관리 '${m.name}' (${m.no || '번호 없음'})\n\n연결할까요? 앞으로 출석을 누르면 이 회원의 회원권에서 1회씩 빠져요.`
      : `'${name}' 의 회원관리 연결을 끊을까요?\n타임트리에서 체크해서 빠진 횟수는 모두 회원관리로 돌아가요.`;
    if (!confirm(msg)) return;
    busy = true;
    let r;
    try { r = await jrCall('cal_jr_link', { p_kid: kid, p_member: m ? m.id : null, p_by: state.name }); } catch { busy = false; return; }
    toast(m ? `${name} 연결했어요 · ${jrBal(r.sum).text}` : '연결을 끊었어요');
    history.back();
  };
  async function run() {
    const mine = ++seq;
    let rows;
    try { rows = await jrCall('cal_jr_member_search', { p_q: q.value }); } catch { return; }
    if (mine !== seq) return;
    out.replaceChildren(
      ...rows.map((m) => {
        const taken = m.kid && (!cur || m.id !== cur.id);
        const info = [m.no ? '회원번호 ' + m.no : '', m.junior ? '주니어' : '일반',
          m.pass === 'count' && m.left != null ? `남은 ${m.left}회` : m.pass === 'period' ? '기간권' : '',
          m.end ? jrMd(m.end) + '까지' : '', taken ? `이미 '${m.kid}' 와 연결됨` : ''].filter(Boolean).join(' · ');
        return h('button', { class: 'item', disabled: !!taken, onclick: () => save(m) }, h('div', {}, h('strong', {}, m.name), h('small', {}, info)));
      }),
      !rows.length ? h('div', { class: 'empty' }, q.value.trim() ? '그런 회원이 없어요 (회원관리 프로그램에 먼저 등록해 주세요)' : '이름을 넣어 주세요') : '',
      cur ? h('button', { class: 'pill wide', onclick: () => save(null) }, '연결 끊기') : '');
  }
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
  openSheet({ title: `${name} · 회원관리 연결`, tall: true, body: [h('div', { class: 'meta' }, '회원관리 프로그램에 등록된 회원을 고르세요. 주니어 회원이 먼저 나와요.'), q, out], refresh: run });
  run();
}

// ----- 남은 횟수 탭 (보기만): 누가 확인·재등록이 필요한지. 등록은 회원관리 프로그램에서만 -----
async function jrPassView() {
  const list = (await jrCall('cal_jr_balances')).map((b) => ({ ...b, x: jrBal(b) }));
  // 이름을 치면 그 아이만: 남은 횟수·마감일 한 줄 + 누르면 등록 이력·결석·보강까지
  const q = h('input', { type: 'search', placeholder: '이름 검색 (예: 김민)', class: 'jr-search', autocomplete: 'off', enterkeyhint: 'search' });
  const found = h('div');
  const all = h('div');
  const row = (b, btn) => h('div', { class: 'jr-row' },
    h('div', { class: 'jr-who' }, h('button', { class: 'jr-name', onclick: () => jrKidSheet(b.kid) }, b.name, b.hold ? h('span', { class: 'jr-tag hold' }, `연기 중 ~${jrMd(b.hold)}`) : ''), jrBalEl(b)), btn);
  const sec = (title, rows) => (rows.length ? h('div', { class: 'jr-sec' }, h('h3', {}, title, h('span', {}, ' ' + rows.length)), rows) : '');
  const check = list.filter((b) => b.x.check), renew = list.filter((b) => !b.x.check && b.x.renew), ok = list.filter((b) => !b.x.check && !b.x.renew);
  const open = (b, cls, label) => h('button', { class: 'pill ' + cls, onclick: () => jrKidSheet(b.kid) }, label);
  all.append(
    h('div', { class: 'meta' }, '보기만 하는 곳이에요. 등록·재등록·정지는 회원관리 프로그램(노트북·폰 관리 앱)에서만 해요.\n남은 횟수·마감일은 회원관리 프로그램 숫자예요. 출석 1번 = 1회 (같은 날 두 번 와도 1회), 결석·취소·휴강은 안 빠져요.'),
    sec('확인 필요 (회원관리 연결 안 됨 · 못 뺀 출석)', check.map((b) => row(b, b.x.unlinked ? h('button', { class: 'pill red w', onclick: () => jrLinkSheet(b.kid, b.name) }, '연결') : open(b, 'red', '확인')))),
    sec('재등록 필요 (회원관리에서 등록)', renew.map((b) => row(b, open(b, 'red', '보기')))),
    sec('이용 중', ok.map((b) => row(b, open(b, '', '보기')))));
  const norm = (v) => v.normalize('NFC').replace(/\s+/g, '').toLowerCase();
  q.oninput = () => {
    const term = norm(q.value);
    all.hidden = !!term;
    if (!term) { found.replaceChildren(); return; }
    const hit = list.filter((b) => norm(b.name).includes(term));
    found.replaceChildren(...(hit.length
      ? [h('div', { class: 'meta' }, `${hit.length}명 · 이름을 누르면 등록 이력·출석·결석·보강이 나와요`),
        ...hit.map((b) => h('div', { class: 'jr-row flat' },
          h('div', { class: 'jr-who' }, h('button', { class: 'jr-name', onclick: () => jrKidSheet(b.kid) }, b.name, b.hold ? h('span', { class: 'jr-tag hold' }, `연기 중 ~${jrMd(b.hold)}`) : ''), jrBalEl(b, true)),
          open(b, '', '보기')))]
      : [h('div', { class: 'empty' }, `'${q.value.trim()}' 이름의 주니어가 없어요`)]));
  };
  return h('div', {}, q, found, all);
}

// ----- 아이 한 명: 남은 횟수 · 등록(결제)·연기 · 출석 기록 · 바뀐 내역 -----
function jrKidSheet(kid) {
  const body = h('div');
  let day = today();
  async function draw() {
    let k, board;
    try { [k, board] = await Promise.all([jrCall('cal_jr_kid', { p_kid: kid }), jrCall('cal_jr_board', { p_from: day, p_to: day }), jrGradeLoad()]); } catch { body.replaceChildren(h('div', { class: 'empty' }, '불러오지 못했어요'), h('button', { class: 'pill wide', onclick: draw }, '다시 불러오기')); return; }
    if (!k) { body.replaceChildren(h('div', { class: 'empty' }, '찾을 수 없어요')); return; }
    s.title.textContent = k.name;
    const L = k.ledger, b = jrBal(L.sum);
    const why = { none: '회원권 없음', full: '횟수 다 씀', period: '기간 밖', paused: '정지 중', deleted: '회원 삭제됨' };
    const M = L.member;
    const recent = k.marks.filter((m) => m.day > addDays(k.today, -366));
    const seenDay = new Set();
    body.replaceChildren(
      h('div', { class: 'jr-big ' + jrBal(L.sum, true).tone }, jrBal(L.sum, true).text, L.sum.hold ? h('div', {}, `연기 중 ~${jrMd(L.sum.hold)}`) : ''),
      h('div', { class: 'jr-card' }, h('h3', {}, '수업 체크 · 출석을 누르면 회원관리에서 1회 차감 (하루 1회)'),
        jrNav(day, board.today, (d) => { day = d; draw(); }),
        (() => {
          jrMarkDayPresent((board.days[0] || {}).slots || []);
          const mine = ((board.days[0] || {}).slots || []).flatMap((x) => x.kids.filter((c) => c.kid === k.kid).map((c) => jrKidRow(day, x, c, board.today, draw, null, x.time + (x.closed ? ' · 휴강' : ' 수업'))));
          return mine.length ? mine : h('div', { class: 'empty small' }, '이날은 수업이 없어요 (‹ › 로 날짜를 옮기거나 [출석] 탭에서 ⋯ → 아이 추가)');
        })()),
      h('div', { class: 'jr-row flat' }, h('div', { class: 'jr-who' }, h('b', {}, '학년')), jrGradeSelect(k.kid, jrGradeMap.get(k.kid), draw)),
      jrSummary(k, L),
      L.loose.length ? h('div', { class: 'jr-warn' }, h('b', {}, M ? '회원관리에서 못 뺀 출석' : '어느 등록에도 안 들어간 출석'),
        h('div', {}, L.loose.map((x) => `${jrMd(x.day)} ${x.time || ''} (${why[x.why] || x.why})`).join(', ')),
        h('div', {}, M ? '회원관리에서 재등록하거나 기간·횟수를 고치면 자동으로 빠져요.' : '새로 등록하거나, 등록의 기간·횟수를 고치면 자동으로 들어가요.')) : '',
      h('div', { class: 'meta' }, '수업: ' + (k.slots.map((x) => `${DOW[Number(x.dow)]} ${x.time}`).join(', ') || '없음') + (k.memo ? '\n메모: ' + k.memo : '')),
      M ? h('div', { class: 'jr-card' }, h('h3', {}, '회원관리 연결'),
          h('div', { class: 'jr-line' }, h('b', {}, M.name), M.no ? ` · 회원번호 ${M.no}` : '', M.deleted ? ' · 삭제된 회원' : ''),
          h('div', { class: 'meta' }, '여기서 출석을 누르면 회원관리 횟수에서 바로 빠져요 (같은 날 두 번 와도 1회).\n등록·재등록·정지는 회원관리 프로그램(노트북·폰 관리 앱)에서 해요.'),
          h('button', { class: 'link', onclick: () => jrLinkSheet(k.kid, k.name, M) }, '연결 바꾸기'))
        : h('div', { class: 'jr-warn' }, h('b', {}, '회원관리 회원과 연결 안 됨'),
          h('div', {}, '연결 전에는 출석을 눌러도 회원관리 횟수가 빠지지 않아요.'),
          h('div', {}, h('button', { class: 'pill w', onclick: () => jrLinkSheet(k.kid, k.name) }, '회원관리 회원 연결'))),
      ...[...L.passes].reverse().map((p) => jrPassCard(k, p, draw)),
      h('div', { class: 'jr-sec' }, h('h3', {}, '출석 기록 (최근 1년)'),
        recent.length ? recent.map((m) => h('div', { class: 'jr-row flat' },
          h('div', { class: 'jr-who' }, h('b', {}, `${jrMd(m.day)} (${jrDow(m.day)}) ${m.time || ''}`),
            h('small', {}, [m.makeup ? '보강' : m.extra ? '이날만' : '', m.note && m.note !== '보강' ? m.note : '', m.by ? '체크: ' + m.by : ''].filter(Boolean).join(' · '))),
          m.status === 'present' ? jrUseTag(m, M, L.synced || {}, seenDay) : '',
          h('em', { class: 'st' + (m.status ? ' st-' + m.status : '') }, m.status ? JR_ST[m.status] || m.status : '예정')))
          : h('div', { class: 'empty small' }, '아직 기록이 없어요')),
      h('details', { class: 'jr-log' }, h('summary', {}, '바뀐 내역 (누가 · 언제)'),
        k.log.map(jrLogLine).filter(Boolean).map(([t, g]) => h('div', {}, h('b', {}, t), h('small', {}, `${fmtStamp(g.at)} ${g.by || ''}`)))),
      h('button', { class: 'pill wide w', onclick: async () => {
        const name = prompt('이름', k.name);
        if (name === null || !name.trim()) return;
        const memo = prompt('메모 (보호자 연락처·특이사항 등, 비워도 돼요)', k.memo || '');
        if (memo === null) return;
        try { await jrCall('cal_jr_kid_save', { p_id: k.kid, p_name: name, p_center: k.center, p_memo: memo, p_by: state.name }); } catch { return; }
        toast('저장했어요');
        draw();
      } }, '이름·메모 고치기'));
  }
  const s = openSheet({ title: '주니어', tall: true, body: [body], refresh: draw });
  s.drawComments = draw; // 다른 기기에서 체크해도 바로 보이게
  draw();
}
/** 출석 기록 한 줄의 차감 표시: 회원관리에서 실제로 빠졌는지 (하루 1회) */
function jrUseTag(m, M, synced, seen) {
  if (!M) return h('small', {}, '연결 전 · 안 빠짐');
  const st = synced[m.day];
  if (st === 'skipped') return h('small', { class: 'jr-red' }, '못 뺌');
  if (st === 'covered') return h('small', {}, '노트북·폰 출석으로 차감');
  if (st !== 'deducted') return '';
  if (seen.has(m.day)) return h('small', {}, '같은 날 · 추가 차감 없음');
  seen.add(m.day);
  return h('small', {}, '−1회');
}
/** 아이 화면 맨 위: 지금 등록(마감·남은 날) + 지금까지의 등록 이력 · 출석/결석/취소/보강 합계 */
function jrSummary(k, L) {
  const M = L.member;
  if (M) {
    const live = M.left != null || M.end;
    return h('div', { class: 'jr-card' },
      h('h3', {}, '지금 회원권 (회원관리)'),
      live ? [h('div', { class: 'jr-line' }, h('b', {}, M.pass === 'period' ? '기간권' : `${M.total}회`), ` · ${M.start ? jrYmd(M.start) : ''} ~ ${M.end ? jrYmd(M.end) : '마감일 없음'}`),
        h('div', { class: 'jr-line' }, '마감 ', h('b', {}, M.end ? jrMd(M.end) : '없음'), M.end ? ` (${jrLeftDays(k.today, M.end)})` : '', M.pass === 'period' ? '' : [' · 남은 ', h('b', {}, `${M.left}회`)]),
        M.start ? jrStats(jrTally(k.marks, M.start, M.end || '9999-12-31')) : '']
        : h('div', { class: 'empty small' }, '회원관리에 회원권이 없어요'),
      h('h3', {}, '타임트리 전체 기록'),
      jrStats(jrTally(k.marks)));
  }
  const ps = L.passes;
  const live = ps.filter((p) => p.state !== 'closed');
  const cur = live.find((p) => p.state === 'active') || live.find((p) => p.state === 'upcoming') || live[live.length - 1];
  const paid = ps.reduce((a, p) => a + (p.paid_on ? Number(p.amount || 0) - Number(p.refund || 0) : 0), 0);
  const total = ps.filter((p) => p.state !== 'closed').reduce((a, p) => a + p.total, 0);
  const first = ps.length ? ps.map((p) => p.start).sort()[0] : null;
  return h('div', { class: 'jr-card' },
    h('h3', {}, '지금 등록'),
    cur
      ? [h('div', { class: 'jr-line' }, h('b', {}, `${cur.total}회`), ` · ${jrRange(cur.start, cur.end)}`),
        h('div', { class: 'jr-line' }, `등록 마감 `, h('b', {}, jrMd(cur.end)), ` (${jrLeftDays(k.today, cur.end)}) · 남은 `, h('b', {}, `${cur.left}회`)),
        jrStats(jrTally(k.marks, cur.start, cur.end))]
      : h('div', { class: 'empty small' }, '진행 중인 등록이 없어요'),
    h('h3', {}, '전체 이력'),
    h('div', { class: 'jr-line' }, ps.length ? `등록 ${ps.length}번 · 합계 ${total}회 · 결제 ${jrWon(paid)}` + (first ? ` · 처음 ${jrYmd(first)}` : '') : '등록 이력 없음'),
    jrStats(jrTally(k.marks)));
}
const jrYmd = (d) => d.slice(2).replaceAll('-', '.');
const jrRange = (a, b) => `${jrYmd(a)} ~ ${jrYmd(b)}`;
function jrPassCard(k, p, redraw) {
  const ST = { active: '이용 중', upcoming: '시작 전', done: '다 씀', expired: '기간 끝', closed: '종료' };
  const closed = p.state === 'closed';
  return h('div', { class: 'jr-pass' + (p.state === 'active' ? ' on' : '') },
    h('div', { class: 'jr-ph' }, h('b', {}, `${p.total}회`), h('span', {}, closed ? `${p.used}회 쓰고 종료` : `${p.used}회 씀 · ${p.left}회 남음`), h('span', { class: 'grow' }), h('em', { class: 'st' }, ST[p.state])),
    h('div', {}, '기간 ' + jrRange(p.start, p.end) + (p.end !== p.end0 ? ` (원래 ${jrMd(p.end0)}, 연기 +${diffDays(p.end0, p.end)}일)` : '')
      + (p.state === 'active' || p.state === 'upcoming' ? ` · 마감 ${jrMd(p.end)} (${jrLeftDays(k.today, p.end)})` : '')),
    closed ? '' : jrStats(jrTally(k.marks, p.start, p.end)),
    h('div', p.paid_on || closed ? {} : { class: 'jr-red' }, jrWon(p.amount) + (p.paid_on ? ` · ${JR_PAY[p.method]} · ${jrYmd(p.paid_on)} 결제` : ' · 미결제') + (p.memo ? ' · ' + p.memo : '')),
    closed ? h('div', { class: 'jr-red' }, `${jrYmd(p.closed_on)} 종료 · 환불 ${jrWon(p.refund)}` + (p.close_reason ? ' · ' + p.close_reason : '')) : '',
    p.holds.map((x) => h('div', { class: 'jr-hold' }, `연기 ${jrMd(x.from)}~${jrMd(x.to)} (${x.days}일)` + (x.reason ? ' · ' + x.reason : ''),
      closed ? '' : h('button', { class: 'link', onclick: async () => {
        if (!confirm(`연기 ${jrMd(x.from)}~${jrMd(x.to)} 를 풀까요?\n끝나는 날이 ${x.days}일 당겨져요.`)) return;
        try { await jrCall('cal_jr_hold_cancel', { p_id: x.id, p_by: state.name }); } catch { return; }
        toast('연기를 풀었어요');
        redraw();
      } }, '연기 풀기'))),
    h('div', { class: 'jr-uses' }, p.uses.map((u) => h('span', { class: u.for ? 'mk' : '' }, h('i', {}, u.n), jrMd(u.day) + (u.for ? ' 보강' : ''))),
      Array.from({ length: Math.min(p.left, 40) }, (_, i) => h('span', { class: 'free' }, h('i', {}, p.used + i + 1), '—'))),
    h('div', { class: 'jr-pa' },
      closed ? h('button', { class: 'link', onclick: async () => {
        if (!confirm('종료·환불을 되돌릴까요?')) return;
        try { await jrCall('cal_jr_pass_close', { p_id: p.id, p_day: null, p_refund: null, p_reason: null, p_by: state.name }); } catch { return; }
        toast('되돌렸어요');
        redraw();
      } }, '종료 되돌리기')
        : [h('button', { class: 'link', onclick: () => jrPassForm(k.kid, p) }, p.paid_on ? '고치기' : '결제·고치기'),
          h('button', { class: 'link', onclick: () => jrCloseForm(k, p) }, '환불·종료'),
          h('button', { class: 'link', onclick: async () => {
            const why = prompt(`${k.name} ${p.total}회 (${jrWon(p.amount)}) 등록을 지울까요?\n잘못 입력했을 때만 쓰세요. 환불은 [환불·종료]예요.\n\n지우는 이유:`, '잘못 입력');
            if (why === null) return;
            try { await jrCall('cal_jr_pass_delete', { p_id: p.id, p_reason: why, p_by: state.name }); } catch { return; }
            toast('지웠어요 (바뀐 내역에는 남아요)');
            redraw();
          } }, '잘못 입력·지우기')]));
}
/** 바뀐 내역 한 줄 → [글, 기록] (보여 줄 것이 없으면 null) */
function jrLogLine(g) {
  const o = g.o, n = g.n, r = n || o, S = (x) => (x ? JR_ST[x] : '표시 없음');
  if (g.tbl === 'cal_jr_marks') {
    const at = `${jrMd(r.day)} ${g.time || ''}`;
    if (g.op === 'INSERT') return [r.status ? `${at} ${S(r.status)}` : `${at} ${r.makeup_of ? '보강 잡음' : '이날만 추가'}`, g];
    if (g.op === 'DELETE') return o.status ? [`${at} ${S(o.status)} 지움`, g] : o.extra ? [`${at} ${o.makeup_of ? '보강' : '이날만 추가'} 뺌`, g] : null;
    return o.status !== n.status ? [`${at} ${S(o.status)} → ${S(n.status)}`, g] : null;
  }
  if (g.tbl === 'cal_jr_holds') return [`연기 ${jrMd(r.from_day)}~${jrMd(r.to_day)}` + (g.op === 'INSERT' ? '' : ' 풀음'), g];
  if (g.op === 'INSERT') return [`등록 ${n.total}회 ${jrRange(n.start_date, n.end_date)} ${jrWon(n.amount)} ${n.paid_on ? JR_PAY[n.method] : '미결제'}`, g];
  if (n.deleted_at && !o.deleted_at) return [`등록 ${n.total}회 지움` + (n.delete_reason ? ` (${n.delete_reason})` : ''), g];
  if (n.closed_on !== o.closed_on) return [n.closed_on ? `${n.total}회 종료 · 환불 ${jrWon(n.refund)}` : `${n.total}회 종료 되돌림`, g];
  const F = { total: ['횟수', (v) => v + '회'], start_date: ['시작', jrYmd], end_date: ['끝', jrYmd], amount: ['금액', jrWon], paid_on: ['결제일', (v) => (v ? jrYmd(v) : '미결제')], method: ['방법', (v) => JR_PAY[v] || '없음'], memo: ['메모', (v) => v || '없음'] };
  return ['등록 고침: ' + Object.entries(F).filter(([f]) => o[f] !== n[f]).map(([f, [label, fmt]]) => `${label} ${fmt(o[f])} → ${fmt(n[f])}`).join(', '), g];
}

const jrField = (label, ...kids) => h('div', { class: 'field' }, h('label', {}, label), ...kids);
/** 1,000 단위 쉼표를 찍어 주는 금액 칸 */
function jrMoney(value) {
  const el = h('input', { inputMode: 'numeric', placeholder: '예: 240,000', value: value === null ? '' : Number(value).toLocaleString('ko-KR'), maxLength: 11 });
  el.oninput = () => { const d = el.value.replace(/\D/g, ''); el.value = d ? Number(d).toLocaleString('ko-KR') : ''; };
  el.won = () => (el.value ? Number(el.value.replace(/\D/g, '')) : null);
  return el;
}
/** n개월 이용의 마지막 날: 1/1 + 1개월 = 1/31, 1/15 + 1개월 = 2/14 */
function jrMonthsEnd(start, n) {
  const ym = addMonths(start.slice(0, 7), n), last = Number(addDays(addMonths(ym, 1) + '-01', -1).slice(8));
  const d = Number(start.slice(8));
  return d > last ? `${ym}-${last}` : addDays(`${ym}-${String(d).padStart(2, '0')}`, -1);
}

// ----- 등록·결제 입력 -----
async function jrPassForm(kid, pass) {
  if (RO) return;
  let k;
  try { k = await jrCall('cal_jr_kid', { p_kid: kid }); } catch { return; }
  const key = crypto.randomUUID(); // 같은 저장이 두 번 가도 한 번만 들어간다
  const prev = pass ? null : k.ledger.passes.at(-1);
  const loose = k.ledger.loose[0]?.day;
  const first = pass ? pass.start : loose && loose < k.today ? loose : k.today;
  let paid = pass ? !!pass.paid_on : null, method = pass?.method || null, months = null;
  const total = h('input', { type: 'number', inputMode: 'numeric', min: 1, max: 200, value: pass ? pass.total : '', placeholder: '횟수' });
  const start = h('input', { type: 'date', value: first });
  const end = h('input', { type: 'date', value: pass ? pass.end0 : '' });
  const amount = jrMoney(pass ? pass.amount : null);
  const paidOn = h('input', { type: 'date', value: pass?.paid_on || k.today, max: k.today });
  const memo = h('input', { value: pass?.memo || '', maxLength: 100, placeholder: '메모 (선택)' });
  const fit = () => { if (months && start.value) end.value = jrMonthsEnd(start.value, months); };
  const mSeg = jrSeg([[1, '1개월'], [2, '2개월'], [3, '3개월'], [6, '6개월']], null, (v) => { months = v; fit(); });
  start.onchange = fit;
  end.onchange = () => { months = null; mSeg.pick(null); };
  const tSeg = jrSeg([4, 8, 12, 16].map((n) => [n, n + '회']), pass?.total ?? null, (v) => { total.value = v; });
  total.oninput = () => tSeg.pick(Number(total.value));
  const way = jrSeg(Object.entries(JR_PAY), method, (v) => { method = v; });
  const payBox = h('div', {}, jrField('결제 방법', way), jrField('결제한 날', paidOn));
  payBox.hidden = !paid;
  const pSeg = jrSeg([[true, '결제 완료'], [false, '아직 미결제']], paid, (v) => { paid = v; payBox.hidden = !v; });
  const bad = (m, el) => { toast(m); el?.focus(); };
  const save = h('button', { class: 'primary', onclick: async () => {
    const t = Number(total.value), won = amount.won();
    if (!Number.isInteger(t) || t < 1 || t > 200) return bad('횟수를 넣어 주세요', total);
    if (!start.value || !end.value) return bad('시작일과 끝나는 날을 정해 주세요');
    if (end.value < start.value) return bad('끝나는 날이 시작일보다 빨라요');
    if (won === null) return bad('금액을 넣어 주세요 (무료면 0)', amount);
    if (paid === null) return bad('결제했는지 골라 주세요');
    if (paid && !method) return bad('결제 방법을 골라 주세요');
    if (paid && !paidOn.value) return bad('결제한 날을 넣어 주세요');
    if (!confirm(`${k.name} ${pass ? '등록 고치기' : '새 등록'}\n\n횟수: ${t}회\n기간: ${jrRange(start.value, end.value)}\n금액: ${jrWon(won)}\n결제: ${paid ? `${JR_PAY[method]} · ${fmtDay(paidOn.value)}` : '미결제'}\n\n맞으면 확인을 누르세요.`)) return;
    save.disabled = true;
    const args = { p_id: pass?.id ?? null, p_key: key, p_kid: kid, p_total: t, p_start: start.value, p_end: end.value, p_amount: won,
      p_paid_on: paid ? paidOn.value : null, p_method: paid ? method : null, p_memo: memo.value, p_by: state.name, p_seen: pass?.seen ?? null, p_force: false };
    let r;
    try { r = await jrCall('cal_jr_pass_save', args); } catch (e) {
      if (e.message !== 'DUP' || !confirm(`${k.name}: 비슷한 등록이 이미 있어요.\n두 번 입력한 게 아닌지 확인해 주세요.\n\n그래도 하나 더 등록할까요?`)) { save.disabled = false; return; }
      try { r = await jrCall('cal_jr_pass_save', { ...args, p_force: true }); } catch { save.disabled = false; return; }
    }
    toast(`${k.name} 저장 · ${jrBal(r.sum).text}`);
    history.back();
  } }, '저장');
  openSheet({ title: k.name + (pass ? ' 등록 고치기' : ' 등록·결제'), tall: true, actions: [save], body: [
    prev ? h('button', { class: 'pill wide jr-same', onclick: () => {
      total.value = prev.total; tSeg.pick(prev.total);
      const m = [1, 2, 3, 6].find((n) => jrMonthsEnd(prev.start, n) === prev.end0);
      months = m || null; mSeg.pick(months);
      if (m) fit(); else if (start.value) end.value = addDays(start.value, diffDays(prev.start, prev.end0));
      amount.value = Number(prev.amount).toLocaleString('ko-KR');
    } }, `지난번과 같게: ${prev.total}회 · ${jrWon(prev.amount)}`) : '',
    jrField('횟수', tSeg, total),
    jrField('시작일', start),
    jrField('끝나는 날', mSeg, end),
    jrField('금액 (원)', amount),
    jrField('결제', pSeg), payBox, jrField('메모', memo),
  ] });
}

// ----- 연기: 쉬는 날수만큼 끝나는 날이 늘어난다 -----
async function jrHoldForm(kid) {
  if (RO) return;
  let k;
  try { k = await jrCall('cal_jr_kid', { p_kid: kid }); } catch { return; }
  const list = k.ledger.passes.filter((p) => p.state !== 'closed');
  let p = list.find((x) => x.state === 'active') || list.find((x) => x.state === 'upcoming') || list.at(-1);
  const from = h('input', { type: 'date', value: k.today > p.start ? k.today : p.start });
  const to = h('input', { type: 'date' });
  const why = h('input', { maxLength: 60, placeholder: '예: 여행, 부상 (선택)' });
  const out = h('div', { class: 'jr-note' });
  let len = null;
  const days = () => (from.value && to.value && to.value >= from.value ? diffDays(from.value, to.value) + 1 : 0);
  const show = () => {
    const d = days();
    out.replaceChildren(d ? h('b', {}, `${d}일 연기 · 끝나는 날 ${jrMd(p.end)} → ${jrMd(addDays(p.end, d))}`) : '쉬는 마지막 날을 골라 주세요',
      h('div', {}, `남은 횟수 ${p.left}회는 그대로예요. 쉬는 동안 수업은 출석 체크에서 빠져요.`));
  };
  const fit = () => { if (len && from.value) to.value = addDays(from.value, len - 1); show(); };
  const seg = jrSeg([[7, '1주'], [14, '2주'], [21, '3주'], [28, '4주']], null, (v) => { len = v; fit(); });
  from.onchange = fit;
  to.onchange = () => { len = null; seg.pick(null); show(); };
  show();
  const save = h('button', { class: 'primary', onclick: async () => {
    const d = days();
    if (!d) { toast('연기 기간을 확인해 주세요'); return; }
    if (!confirm(`${k.name} 연기\n\n쉬는 기간: ${fmtDay(from.value)} ~ ${fmtDay(to.value)} (${d}일)\n끝나는 날: ${jrMd(p.end)} → ${jrMd(addDays(p.end, d))}\n\n이 기간에 표시한 결석·취소는 지워지고, 보강 대신 기간이 늘어나요.\n맞으면 확인을 누르세요.`)) return;
    save.disabled = true;
    try { await jrCall('cal_jr_hold_add', { p_pass: p.id, p_from: from.value, p_to: to.value, p_reason: why.value, p_by: state.name }); } catch { save.disabled = false; return; }
    toast(`${k.name} ${d}일 연기했어요`);
    history.back();
  } }, '저장');
  openSheet({ title: k.name + ' 연기', tall: true, actions: [save], body: [
    list.length > 1 ? jrField('어느 등록을 연기할까요?', jrSeg(list.map((x) => [x.id, `${x.total}회 ~${jrMd(x.end)}`]), p.id, (v) => { p = list.find((x) => x.id === v); show(); }))
      : h('div', { class: 'meta' }, `${p.total}회 등록 · ${jrRange(p.start, p.end)}`),
    jrField('쉬는 첫날', from), jrField('쉬는 마지막 날', seg, to), jrField('이유', why), out,
  ] });
}

// ----- 환불·중도 종료 (기록만) -----
function jrCloseForm(k, p) {
  if (RO) return;
  const day = h('input', { type: 'date', value: k.today, max: k.today });
  const money = jrMoney(p.paid_on ? null : 0);
  const why = h('input', { maxLength: 60, placeholder: '이유 (선택)' });
  const save = h('button', { class: 'primary', onclick: async () => {
    const won = money.won();
    if (!day.value) { toast('종료일을 넣어 주세요'); return; }
    if (won === null) { toast('환불 금액을 넣어 주세요 (없으면 0)'); money.focus(); return; }
    if (!confirm(`${k.name} ${p.total}회 등록 종료\n\n쓴 횟수: ${p.used}회 / 남은 ${p.left}회는 없어져요\n결제: ${jrWon(p.amount)}\n환불: ${jrWon(won)}\n종료일: ${fmtDay(day.value)}\n\n맞으면 확인을 누르세요.`)) return;
    save.disabled = true;
    try { await jrCall('cal_jr_pass_close', { p_id: p.id, p_day: day.value, p_refund: won, p_reason: why.value, p_by: state.name }); } catch { save.disabled = false; return; }
    toast('종료했어요');
    history.back();
  } }, '저장');
  openSheet({ title: k.name + ' 환불·종료', tall: true, actions: [save], body: [
    h('div', { class: 'meta' }, `${p.total}회 · ${jrWon(p.amount)} 중 ${p.used}회 씀\n여기에는 기록만 해요. 실제 환불은 따로 해 주세요.`),
    jrField('종료일', day), jrField('환불 금액 (원)', money), jrField('이유', why),
  ] });
}
