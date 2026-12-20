'use strict';
// ---------- 주니어 출석 (타임트리 전용 — 회원 프로그램과 연동 없음, 횟수 차감 없음) ----------
// 표시: 출석 / 결석(연락 없음) / 취소(미리 연락 → 보강 대상) / 휴강(수업 전체 → 보강 대상)
// 보강 = 빠진 수업 대신 다른 날 수업에 그날만 넣기. 서버: cal_jr_* 함수 (app.js 보다 먼저 읽힌다 — 여기서는 함수만 만든다)
const JR_ST = { present: '출석', absent: '결석', canceled: '취소' };
const JR_DOWS = [1, 2, 3, 4, 5, 6, 0]; // 월 … 일
const jrMd = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const jrDow = (d) => DOW[toDate(d).getUTCDay()];

async function jrCall(fn, args) {
  const res = await sb.rpc(fn, args || {});
  if (res.error) { toast(res.error.message); throw res.error; }
  if (!/_(board|makeups|week|kids|kid)$/.test(fn)) scheduleReload(); // 바꿨으면 뒤의 달력 숫자도 새로
  return res.data;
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

// ---------- 주니어 출석 창: [출석] [보강] [시간표] [사진] ----------
function openJunior(day0) {
  let tab = 'day', day = day0 || today(), seq = 0;
  const tabs = h('div', { class: 'seg' });
  const box = h('div');
  const TABS = [['day', '출석'], ['makeup', '보강'], ['table', '시간표'], ['photo', '사진']];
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
        : tab === 'makeup' ? await jrMakeupView(draw) : await jrTableView();
    } catch { el = h('div', { class: 'empty' }, '불러오지 못했어요. 잠시 후 다시 열어 주세요'); }
    if (mine === seq) box.replaceChildren(el);
  }
  drawTabs();
  const s = openSheet({ title: '주니어 출석', tall: true, body: [tabs, box], refresh: draw });
  s.drawComments = draw; // 다른 기기에서 체크하면 바로 보이게
  draw();
}

// ----- 출석: 그날 수업 전부 -----
async function jrDayView(day, go, redraw) {
  const b = await jrCall('cal_jr_board', { p_from: day, p_to: day });
  const now = b.today;
  const slots = (b.days[0] || { slots: [] }).slots;
  const nav = jrNav(day, now, go);
  if (!slots.length) {
    return h('div', {}, nav, day < b.start
      ? h('div', { class: 'jr-note' }, h('b', {}, '주니어 시간표는 ' + fmtDay(b.start) + '부터예요'),
        h('button', { class: 'primary wide', onclick: () => go(b.start) }, jrMd(b.start) + ' 첫 수업 보기'))
      : h('div', { class: 'jr-note' }, '이날은 주니어 수업이 없어요'));
  }
  const all = slots.filter((s) => !s.closed).flatMap((s) => s.kids);
  const n = (st) => all.filter((k) => k.status === st).length;
  const left = all.filter((k) => !k.status).length;
  const tot = h('div', { class: 'jr-tot' },
    h('span', { class: 'st st-present' }, '출석 ' + n('present')),
    h('span', { class: 'st st-absent' }, '결석 ' + n('absent')),
    h('span', { class: 'st st-canceled' }, '취소 ' + n('canceled')),
    left ? h('span', { class: 'st' }, (day > now ? '예정 ' : '미체크 ') + left) : '',
    slots.some((s) => s.closed) ? h('span', { class: 'st st-absent' }, '휴강 ' + slots.filter((s) => s.closed).length) : '');
  return h('div', {}, nav, tot, ...slots.map((s) => jrSlotCard(day, s, now, redraw)));
}

function jrSlotCard(day, s, now, redraw) {
  const future = day > now;
  const kids = s.kids;
  const unchecked = kids.filter((k) => !k.status).length;
  const run = async (fn, args, done) => { try { await jrCall(fn, args); } catch { return; } if (done) toast(done); redraw(); };
  const menu = () => ask(`${fmtDay(day)} ${s.time}`, s.closed ? '휴강을 풀까요?' : '이 수업만 바꿔요', s.closed
    ? [['휴강 풀기', () => run('cal_jr_close', { p_day: day, p_slot: s.id, p_on: false, p_by: state.name }, '휴강을 풀었어요')]]
    : [['아이 추가', () => jrKidPick(`${jrMd(day)} ${s.time} 이날만 추가`, async (kid, name) => {
      const id = kid ?? (await jrCall('cal_jr_kid_save', { p_id: null, p_name: name, p_center: 'GRABON', p_memo: null, p_by: state.name })).kid;
      await jrCall('cal_jr_extra', { p_day: day, p_slot: s.id, p_kid: id, p_on: true, p_by: state.name });
      toast(name + ' 이날만 추가했어요');
    })],
    ['휴강', () => { if (confirm(`${fmtDay(day)} ${s.time} 수업을 휴강할까요?\n이 수업 아이들은 [보강] 탭에 모여요.`)) run('cal_jr_close', { p_day: day, p_slot: s.id, p_on: true, p_by: state.name }, '휴강으로 바꿨어요'); }]]);
  const info = [s.kind === '1:1' ? '1:1' : kids.length + '명', s.coaches > 1 ? '코치 ' + s.coaches : '', s.memo].filter(Boolean).join(' · ');
  return h('div', { class: 'jr-slot' + (s.closed ? ' closed' : '') },
    h('div', { class: 'jr-sh' }, h('b', {}, s.time), h('span', {}, info), h('span', { class: 'grow' }),
      !s.closed && !future && unchecked ? h('button', { class: 'pill', onclick: () => run('cal_jr_all_present', { p_day: day, p_slot: s.id, p_by: state.name }, `${s.time} ${unchecked}명 출석`) }, '남은 아이 모두 출석') : '',
      h('button', { class: 'icon', 'aria-label': '수업 메뉴', onclick: menu }, '⋯')),
    s.closed ? h('div', { class: 'jr-closed' }, '휴강 — 이 수업 아이들은 [보강] 탭에서 보강을 잡아요') : '',
    kids.length ? kids.map((k) => jrKidRow(day, s, k, now, redraw)) : h('div', { class: 'jr-row' }, h('div', { class: 'jr-who' }, h('small', {}, '아이가 없어요 (⋯ → 아이 추가)'))));
}

function jrKidRow(day, s, k, now, redraw) {
  const future = day > now;
  const set = async (st) => {
    let r;
    try { r = await jrCall('cal_jr_set', { p_day: day, p_slot: s.id, p_kid: k.kid, p_status: k.status === st ? null : st, p_by: state.name }); } catch { return; }
    if (r.makeup_removed) toast(`${k.name} 잡아 둔 보강도 함께 뺐어요`);
    redraw();
  };
  const tags = [];
  if (k.extra) tags.push(h('span', { class: 'jr-tag' }, k.makeup_for ? `보강 · ${jrMd(k.makeup_for.day)} ${k.makeup_for.time} 대신` : '이날만'));
  const missed = k.status === 'canceled' || k.status === 'absent' || (s.closed && k.status !== 'present');
  const sub = k.makeup
    ? h('small', { class: 'jr-mk' }, `보강 ${jrMd(k.makeup.day)} (${jrDow(k.makeup.day)}) ${k.makeup.time}` + (k.makeup.status ? ' · ' + JR_ST[k.makeup.status] : ''))
    : missed ? h('button', { class: 'jr-mkbtn', onclick: () => jrMakeupPick({ kid: k.kid, name: k.name, day, slot: s.id, time: s.time }) }, '보강 잡기 ›') : '';
  return h('div', { class: 'jr-row' },
    h('div', { class: 'jr-who' }, h('button', { class: 'jr-name', onclick: () => jrKidSheet(k.kid) }, k.name, tags), sub,
      k.note && k.note !== '보강' ? h('small', {}, k.note) : ''),
    s.closed ? '' : h('div', { class: 'jr-st' }, Object.entries(JR_ST)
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
  const pickBtn = (x) => h('button', { class: 'pill red', onclick: () => jrMakeupPick({ kid: x.kid, name: x.name, day: x.day, slot: x.slot, time: x.time }) }, '보강 잡기');
  const who = (x, line) => h('div', { class: 'jr-who' }, h('button', { class: 'jr-name', onclick: () => jrKidSheet(x.kid) }, x.name), h('small', {}, line));
  const owed = m.owed.map((x) => h('div', { class: 'jr-row' },
    who(x, `${jrMd(x.day)} (${jrDow(x.day)}) ${x.time} · ${x.status === 'closed' ? '휴강' : '취소'}` + (x.note && x.note !== '휴강' ? ' · ' + x.note : '')), pickBtn(x)));
  const planned = m.planned.map((x) => h('div', { class: 'jr-row' },
    who(x, `${jrMd(x.day)} (${jrDow(x.day)}) ${x.time} 보강` + (x.for ? ` · ${jrMd(x.for.day)} ${x.for.time} 대신` : '')),
    x.status ? h('em', { class: 'st st-' + x.status }, JR_ST[x.status]) : h('button', { class: 'link', onclick: async () => {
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

// ----- 시간표 탭 -----
async function jrTableView() {
  const w = await jrCall('cal_jr_week');
  const kidsAll = new Set(w.slots.flatMap((s) => s.kids.map((k) => k.kid)));
  const groups = JR_DOWS.map((d) => [d, w.slots.filter((s) => Number(s.dow) === d)]).filter(([, l]) => l.length);
  return h('div', {},
    h('div', { class: 'meta' }, `${fmtDay(w.ref)} 기준 · 수업 ${w.slots.length}개 · 아이 ${kidsAll.size}명\n고치면 ${w.ref === w.today ? '오늘' : fmtDay(w.ref)}부터 적용되고, 지난 출석 기록은 그대로 남아요.`),
    ...groups.map(([d, list]) => h('div', { class: 'jr-sec' }, h('h3', {}, DOW[d] + '요일'),
      list.map((s) => h('button', { class: 'item', onclick: () => jrSlotEdit(s) }, h('time', {}, s.time),
        h('div', {}, h('strong', {}, [s.kind === '1:1' ? '1:1' : s.kids.length + '명', s.coaches > 1 ? '코치 ' + s.coaches : '', s.memo].filter(Boolean).join(' · ')),
          h('small', {}, s.kids.map((k) => k.name).join(', ') || '아이 없음')))))),
    h('button', { class: 'primary wide', onclick: () => jrSlotEdit(null) }, '＋ 수업 추가'));
}

function jrSlotEdit(slot) {
  let cur = slot || { id: null, dow: 6, time: '11:00', minutes: 60, kind: 'group', coaches: 1, memo: '' };
  let kind = cur.kind;
  const dow = h('select', {}, JR_DOWS.map((d) => h('option', { value: d, selected: d === Number(cur.dow) }, DOW[d] + '요일')));
  const time = h('input', { type: 'time', value: cur.time, step: 600 });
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
      ...kids.map((k) => h('div', { class: 'jr-row flat' }, h('div', { class: 'jr-who' }, h('b', {}, k.name)),
        h('button', { class: 'link', onclick: async () => {
          if (!confirm(`${k.name} 을(를) 이 수업에서 뺄까요?\n오늘부터 빠지고 지난 출석은 남아요.`)) return;
          try { await jrCall('cal_jr_roster_end', { p_id: k.roster, p_by: state.name }); } catch { return; }
          drawKids();
        } }, '빼기'))),
      kids.length ? '' : h('div', { class: 'empty small' }, '아직 아이가 없어요'),
      h('button', { class: 'pill wide', onclick: () => jrKidPick('수업에 아이 넣기', async (kid, name) => {
        await jrCall('cal_jr_roster_add', { p_slot: cur.id, p_kid: kid, p_name: name, p_center: 'GRABON', p_by: state.name });
        toast(name + ' 넣었어요');
      }) }, '＋ 아이 넣기'));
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
function jrKidPick(title, onPick) {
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
    let rows;
    try { rows = await jrCall('cal_jr_kids', { p_q: term }); } catch { return; }
    if (mine !== seq) return;
    out.replaceChildren(
      term && !rows.some((r) => r.name === term) ? h('button', { class: 'primary wide', onclick: () => pick(null, term) }, `＋ '${term}' 새 아이로`) : '',
      ...rows.map((r) => h('button', { class: 'item', onclick: () => pick(r.kid, r.name) },
        h('div', {}, h('strong', {}, r.name), r.memo || !r.active ? h('small', {}, [r.memo, r.active ? '' : '쉬는 중'].filter(Boolean).join(' · ')) : ''))),
      !rows.length && !term ? h('div', { class: 'empty' }, '아직 명단이 없어요') : '');
  }
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
  openSheet({ title, tall: true, body: [q, out], refresh: run });
  run();
}

// ----- 아이 한 명: 수업 · 최근 6개월 기록 -----
function jrKidSheet(kid) {
  const body = h('div');
  async function draw() {
    let k;
    try { k = await jrCall('cal_jr_kid', { p_kid: kid }); } catch { return; }
    if (!k) { body.replaceChildren(h('div', { class: 'empty' }, '찾을 수 없어요')); return; }
    s.title.textContent = k.name;
    const cnt = (f) => k.marks.filter(f).length;
    body.replaceChildren(
      h('div', { class: 'meta' }, '수업: ' + (k.slots.map((x) => `${DOW[Number(x.dow)]} ${x.time}`).join(', ') || '없음') + (k.memo ? '\n메모: ' + k.memo : '')),
      h('div', { class: 'jr-sum' }, ...[['출석', cnt((m) => m.status === 'present')], ['결석', cnt((m) => m.status === 'absent')],
        ['취소', cnt((m) => m.status === 'canceled')], ['보강', cnt((m) => m.makeup)]].map(([label, n]) => h('div', {}, h('b', {}, n), h('span', {}, label)))),
      h('div', { class: 'jr-sec' }, h('h3', {}, '최근 6개월'),
        k.marks.length ? k.marks.map((m) => h('div', { class: 'jr-row flat' },
          h('div', { class: 'jr-who' }, h('b', {}, `${jrMd(m.day)} (${jrDow(m.day)}) ${m.time || ''}`), m.makeup || (m.note && m.note !== '보강') ? h('small', {}, [m.makeup ? '보강' : '', m.note !== '보강' ? m.note : ''].filter(Boolean).join(' · ')) : ''),
          h('em', { class: 'st' + (m.status ? ' st-' + m.status : '') }, m.status ? JR_ST[m.status] || m.status : '보강 예정')))
          : h('div', { class: 'empty small' }, '아직 기록이 없어요')),
      h('button', { class: 'pill wide', onclick: async () => {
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
  draw();
}
