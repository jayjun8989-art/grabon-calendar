'use strict';
const VERSION = '1.0.59';
// 공휴일(센터는 쉬지 않음, 표시만). 해마다 추가
const HOLIDAYS = { '2026-01-01': '신정', '2026-02-16': '연휴', '2026-02-17': '설날', '2026-02-18': '연휴', '2026-03-01': '삼일절', '2026-03-02': '대체', '2026-05-01': '노동절', '2026-05-05': '어린이', '2026-05-24': '석탄일', '2026-05-25': '대체', '2026-06-03': '선거일', '2026-06-06': '현충일', '2026-07-17': '제헌절', '2026-08-15': '광복절', '2026-08-17': '대체', '2026-09-24': '연휴', '2026-09-25': '추석', '2026-09-26': '연휴', '2026-10-03': '개천절', '2026-10-05': '대체', '2026-10-09': '한글날', '2026-12-25': '성탄절', '2027-01-01': '신정', '2027-02-06': '연휴', '2027-02-07': '설날', '2027-02-08': '연휴', '2027-02-09': '대체', '2027-03-01': '삼일절', '2027-05-01': '노동절', '2027-05-03': '대체', '2027-05-05': '어린이', '2027-05-13': '석탄일', '2027-06-06': '현충일', '2027-07-17': '제헌절', '2027-07-19': '대체', '2027-08-15': '광복절', '2027-08-16': '대체', '2027-09-14': '연휴', '2027-09-15': '추석', '2027-09-16': '연휴', '2027-10-03': '개천절', '2027-10-04': '대체', '2027-10-09': '한글날', '2027-10-11': '대체', '2027-12-25': '성탄절', '2027-12-27': '대체', '2028-01-01': '신정', '2028-01-26': '연휴', '2028-01-27': '설날', '2028-01-28': '연휴', '2028-03-01': '삼일절', '2028-04-12': '선거일', '2028-05-01': '노동절', '2028-05-02': '석탄일', '2028-05-05': '어린이', '2028-06-06': '현충일', '2028-07-17': '제헌절', '2028-08-15': '광복절', '2028-10-02': '연휴', '2028-10-03': '추석', '2028-10-04': '연휴', '2028-10-05': '대체', '2028-10-09': '한글날', '2028-12-25': '성탄절', '2029-01-01': '신정', '2029-02-12': '연휴', '2029-02-13': '설날', '2029-02-14': '연휴', '2029-03-01': '삼일절', '2029-05-01': '노동절', '2029-05-05': '어린이', '2029-05-07': '대체', '2029-05-20': '석탄일', '2029-05-21': '대체', '2029-06-06': '현충일', '2029-07-17': '제헌절', '2029-08-15': '광복절', '2029-09-21': '연휴', '2029-09-22': '추석', '2029-09-23': '연휴', '2029-09-24': '대체', '2029-10-03': '개천절', '2029-10-09': '한글날', '2029-12-25': '성탄절', '2030-01-01': '신정', '2030-02-02': '연휴', '2030-02-03': '설날', '2030-02-04': '연휴', '2030-02-05': '대체', '2030-03-01': '삼일절', '2030-05-01': '노동절', '2030-05-05': '어린이', '2030-05-06': '대체', '2030-05-09': '석탄일', '2030-06-06': '현충일', '2030-07-17': '제헌절', '2030-08-15': '광복절', '2030-09-11': '연휴', '2030-09-12': '추석', '2030-09-13': '연휴', '2030-10-03': '개천절', '2030-10-09': '한글날', '2030-12-25': '성탄절' };
const SHARED_EMAIL = 'timetree@oncle.local';
const ADMIN_EMAIL = 'admin@oncle.local'; // 2026-12-26 그랩온 통합: 관리자 계정 grabon → admin
const SB_URL = 'https://iknidqosbmqzgkhfaktc.supabase.co';
const SB_KEY = 'sb_publishable_lFAVbxnln3D2qTNpYEObPw_IrMj1dfo';
// 센터 PC 회원관리 프로그램 안에서 연 화면(?host=pc): 로그인은 PC 프로그램이 넘겨 주고, 다른 로그인과 섞이지 않게 따로 저장한다
const HOST = new URLSearchParams(location.search).get('host');
const PC = window.parent !== window && HOST === 'pc';
// 센터 PC 회원관리 프로그램이 연 "새 창"(?host=pc, 2026-12-30~). 로그인은 주소 # 뒤로 받는다 (아래 takeHandoff)
const PC_WIN = window.parent === window && HOST === 'pc';
const PC_ORIGINS = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost', 'http://localhost:1420'];
// 보기 전용 적용 여부. 켜면 고칠 권한(cal_me().can_write)이 없는 로그인은 보기만 한다
const LOCK_VIEW = true;
let RO = false;
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { storageKey: PC || PC_WIN ? 'grabon-calendar-pc' : 'grabon-calendar-auth' } });
// PC 프로그램 새 창(?host=pc)·내 하루(?host=life): 엣지 함수 cal-handoff 가 만든 로그인을 주소 # 뒤로 받는다.
// 받자마자 주소에서 지운다 (토큰이 주소창·방문 기록에 남지 않게)
const HANDOFF = (() => {
  const p = new URLSearchParams(location.hash.slice(1));
  const at = p.get('grabon_at'), rt = p.get('grabon_rt');
  if (!at || !rt) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { at, rt, login: p.get('login') || '', name: (p.get('name') || '').slice(0, 20) };
})();

// ---------- 직원 로그인 (그랩온 운동일지 앱) ----------
// 운동일지 앱에 직원코드로 로그인한 직원은 공용 비밀번호 없이 바로 들어온다.
// 운동일지 앱과 주소(github.io)가 같아 그 로그인 정보(gb_tok)를 함께 본다. 운동일지 앱 안의 [타임트리] 탭은 이 화면을 iframe 으로 연다.
const EMBED = window.parent !== window;
if (EMBED) document.documentElement.classList.add('embed');
// 운동일지 안에서 열렸을 때: 아이폰은 창 속의 창을 내용만큼 넓혀 버리므로, 바깥 창 폭을 넘지 못하게 묶는다
if (EMBED) {
  const clampW = () => { try { document.documentElement.style.setProperty('--hostw', window.parent.innerWidth + 'px'); } catch {} };
  clampW(); window.addEventListener('resize', clampW);
  try { window.parent.addEventListener('resize', clampW); } catch {}
}
// 타임트리에서 직접 직원코드로 들어온 기기는 cal.staffTok, 운동일지 앱에서 들어온 기기는 gb_tok
const ownToken = () => { try { return localStorage.getItem('cal.staffTok') || ''; } catch { return ''; } };
const gbToken = () => { try { return ownToken() || localStorage.getItem('gb_tok') || ''; } catch { return ''; } };
/** 직원 확인 (+ needSession 이면 공용 계정 로그인까지). 직원이 아니면 {ok:false}, 연결 실패면 null */
async function staffLogin(needSession) {
  const token = gbToken();
  if (!token) return { ok: false };
  try {
    const res = await fetch(SB_URL + '/functions/v1/cal-staff', {
      method: 'POST', headers: { 'content-type': 'application/json', apikey: SB_KEY },
      body: JSON.stringify({ token, session: needSession }),
    });
    if (res.status === 403) {
      // 타임트리에서 받은 로그인이 끝났으면 지우고, 운동일지 앱 로그인이 있으면 그것으로 다시 확인
      if (token === ownToken()) { localStorage.removeItem('cal.staffTok'); return staffLogin(needSession); }
      return { ok: false };
    }
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// 타임트리와 비슷한 10색
const COLORS = ['#2ecc87', '#3dc2c8', '#47b2f7', '#948078', '#6b7a8f', '#e73b3b', '#f35f8c', '#fb7f77', '#fdc02d', '#b38bdc'];
const DEFAULT_NAMES = ['초록', '청록', '하늘', '갈색', '남회색', '빨강', '분홍', '살구', '노랑', '보라'];
const DOW = '일월화수목금토';
const REMIND = [['', '알림 없음'], ['0', '시작 시각'], ['10', '10분 전'], ['60', '1시간 전'], ['180', '3시간 전'], ['1440', '하루 전'], ['4320', '3일 전'], ['10080', '일주일 전']];

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('cal.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('cal.' + k, JSON.stringify(v)); },
};
let device = store.get('device', '');
if (!device) { device = crypto.randomUUID(); store.set('device', device); }

const state = { month: null, events: [], labels: [...DEFAULT_NAMES], hidden: new Set(store.get('hidden', [])), name: store.get('name', '') };

// ---------- 날짜 (YYYY-MM-DD 문자열) ----------
const toDate = (s) => new Date(s + 'T00:00:00Z');
const toStr = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); };
const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addMonths = (ym, n) => { const d = toDate(ym + '-01'); d.setUTCMonth(d.getUTCMonth() + n); return toStr(d).slice(0, 7); };
const fmtDay = (s) => { const d = toDate(s); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOW[d.getUTCDay()]})`; };
const hm = (t) => (t ? t.slice(0, 5) : '');
/** 시각 고르기: '오전/오후 ○시' 와 '○분' 두 칸 (폰 브라우저의 시계 모양 대신, 2027-01-02 대표 요청).
 *  el.value = 'HH:MM'. 분은 step 분 단위로 고르고, 원래 값이 그 단위가 아니면 그 값도 목록에 남긴다 */
function timePick(value, step = 5) {
  const hs = h('select', { 'aria-label': '시' }, Array.from({ length: 24 }, (_, i) => h('option', { value: String(i).padStart(2, '0') },
    i < 12 ? `오전 ${i || 12}시` : `오후 ${i === 12 ? 12 : i - 12}시`)));
  const ms = h('select', { 'aria-label': '분' });
  const el = h('span', { class: 'tp' }, hs, ms);
  Object.defineProperty(el, 'value', {
    get: () => `${hs.value}:${ms.value}`,
    set: (v) => {
      const [hh, mm] = String(v || '10:00').split(':');
      const m2 = String(parseInt(mm, 10) || 0).padStart(2, '0');
      const list = [];
      for (let m = 0; m < 60; m += step) list.push(String(m).padStart(2, '0'));
      if (!list.includes(m2)) list.push(m2), list.sort();
      ms.replaceChildren(...list.map((m) => h('option', { value: m }, m + '분')));
      hs.value = String(Math.min(23, parseInt(hh, 10) || 0)).padStart(2, '0');
      ms.value = m2;
    },
  });
  el.value = value || '10:00';
  return el;
}
// 달력 칸 앞에 붙이는 짧은 시간: 19:30 → 730, 20:00 → 8시 (2027년 일정부터)
const barTime = (t, day) => (t && day >= '2027-01-01' ? `${+t.slice(0, 2) % 12 || 12}${t.slice(3, 5) === '00' ? '시' : t.slice(3, 5)} ` : '');
const fmtStamp = (iso) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const fmtRange = (e) => {
  if (e.start_date === e.end_date) return fmtDay(e.start_date) + (e.start_time ? ` ${hm(e.start_time)}${e.end_time ? ' ~ ' + hm(e.end_time) : ''}` : ' · 하루 종일');
  return `${fmtDay(e.start_date)} ${hm(e.start_time)} ~ ${fmtDay(e.end_date)} ${hm(e.end_time)}`.replace(/ +/g, ' ');
};

// ---------- DOM ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}
function linkify(text) {
  return String(text).split(/(https?:\/\/[^\s]+)/g).map((part, i) => (i % 2 ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer' }, part) : part));
}
let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2800);
}
function check(res) {
  if (res.error) { toast('저장/불러오기 실패: ' + res.error.message); throw res.error; }
  return res.data;
}

// ---------- 시트(팝업) + 뒤로가기 ----------
const stack = [];
const WIDE = () => matchMedia('(min-width:900px)').matches;
function syncSide() {
  const on = stack.some((s) => s.side);
  if (document.body.classList.contains('side-open') === on) return;
  document.body.classList.toggle('side-open', on);
  requestAnimationFrame(() => state.month && render()); // 달력 폭이 바뀌므로 다시 그린다
}
function openSheet({ title, actions = [], body, footer, tall, refresh, side }) {
  const titleEl = h('h2', {}, title);
  const bodyEl = h('div', { class: 'sheet-body' }, body);
  const sheet = h('div', { class: 'sheet' + (tall ? ' tall' : '') + (side ? ' side' : '') },
    h('div', { class: 'sheet-head' }, h('button', { onclick: () => history.back(), 'aria-label': '닫기' }, '✕'), titleEl, actions),
    bodyEl, footer);
  // 뒤에 보이는 달력을 누르면 바로 닫는다. 쓰던 내용이 있으면 실수로 날리지 않게 그대로 둔다
  let dirty = false;
  const mark = (e) => { if (e.target.type !== 'search') dirty = true; };
  sheet.addEventListener('input', mark);
  sheet.addEventListener('change', mark);
  const scrim = h('div', { class: 'scrim' + (side ? ' side' : ''), onclick: (e) => { if (!side && e.target === scrim && !dirty) closeAll(); } }, sheet);
  $('sheets').append(scrim);
  const entry = { el: scrim, body: bodyEl, title: titleEl, refresh, side };
  stack.push(entry);
  history.pushState({ depth: stack.length }, '');
  syncSide();
  return entry;
}
function closeTop() { const s = stack.pop(); if (s) s.el.remove(); syncSide(); }
let afterPop = null;
let skipPop = false;
function closeAll() {
  const n = stack.length;
  if (!n) return;
  stack.splice(0).forEach((s) => s.el.remove());
  syncSide();
  skipPop = true;
  history.go(-n);
}
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop = false; return; }
  closeTop();
  const next = afterPop; afterPop = null;
  if (next) next();
  else stack.at(-1)?.refresh?.();
});
const closeThen = (fn) => { afterPop = fn; history.back(); };

// ---------- 데이터 ----------
function gridRange(ym = state.month) {
  const first = ym + '-01';
  const start = addDays(first, -toDate(first).getUTCDay());
  const lastDay = addDays(addMonths(ym, 1) + '-01', -1);
  const weeks = Math.ceil((diffDays(start, lastDay) + 1) / 7);
  return { start, end: addDays(start, weeks * 7 - 1), weeks };
}
const EVENT_COLS = '*, cal_comments(id, deleted_at)';
let loadSeq = 0;
// 달별 데이터를 기억해 두었다가 넘길 때 바로 보여 준다 (그 뒤에 새로 받아 맞춘다). 고치면 비운다
const monthCache = new Map();
let cacheGen = 0;
async function fetchMonth(ym) {
  const { start, end } = gridRange(ym);
  const [ev, lb, jr] = await Promise.all([
    sb.from('cal_events').select(EVENT_COLS).is('deleted_at', null).lte('start_date', end).gte('end_date', start).order('start_date').limit(1000),
    sb.from('cal_labels').select('color,name'),
    jrCounts(start, end), // 주니어 출석 숫자 (junior.js)
  ]);
  return { events: check(ev), jr, labels: lb.data || [] };
}
function applyMonth(d) {
  state.events = d.events;
  state.jr = d.jr;
  for (const l of d.labels) state.labels[l.color] = l.name || DEFAULT_NAMES[l.color];
}
// 앞뒤 달을 미리 받아 둔다 (조용히, 실패해도 무시)
function prefetch(ym) {
  if (monthCache.has(ym)) return;
  const gen = cacheGen;
  fetchMonth(ym).then((d) => { if (gen === cacheGen && !monthCache.has(ym)) monthCache.set(ym, d); }).catch(() => {});
}
async function load() {
  const seq = ++loadSeq;
  const ym = state.month;
  cacheGen++; monthCache.clear();
  const d = await fetchMonth(ym);
  if (seq !== loadSeq || ym !== state.month) return;
  monthCache.set(ym, d);
  applyMonth(d);
  render();
  setTimeout(() => { if (ym === state.month) { prefetch(addMonths(ym, 1)); prefetch(addMonths(ym, -1)); } }, 300);
}
const visible = () => state.events.filter((e) => !state.hidden.has(e.color));
const sortEvents = (a, b) =>
  a.start_date.localeCompare(b.start_date) || diffDays(b.start_date, b.end_date) - diffDays(a.start_date, a.end_date) ||
  hm(a.start_time).localeCompare(hm(b.start_time)) || a.created_at.localeCompare(b.created_at);

// ---------- 월간 화면 ----------
function render() {
  const [y, m] = state.month.split('-').map(Number);
  $('titleBtn').textContent = `${y}.${m}`;
  renderFilters();
  const { start, weeks } = gridRange();
  const grid = $('grid');
  grid.replaceChildren();
  const events = visible().sort(sortEvents);
  const now = today();
  const rows = [];
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(start, w * 7), we = addDays(ws, 6);
    const cells = h('div', { class: 'cells' });
    for (let i = 0; i < 7; i++) {
      const day = addDays(ws, i);
      cells.append(h('button', {
        class: 'cell' + (day.startsWith(state.month) ? '' : ' out') + (day === now ? ' today' : '') + (state.jr?.[day] ? ' jr' : ''),
        'aria-label': fmtDay(day), 'data-day': day,
        onclick: (ev) => {
          if (state.pick) return placeOn(day);
          if (jrHit(ev)) return openJunior(day); // 주니어 숫자를 누르면 바로 그날 출석
          // 일정 줄을 눌렀으면 바로 세부·댓글, 빈 곳이면 그날 목록
          const bar = (ev.clientX || ev.clientY) && !moreHit(ev.clientX, ev.clientY, ev.currentTarget) ? barAt(ev.clientX, ev.clientY, ev.currentTarget) : null;
          bar ? showEvent(bar.dataset.id) : openDay(day);
        },
      }, h('b', { class: HOLIDAYS[day] || i === 0 ? 'sun' : i === 6 ? 'sat' : '' }, String(toDate(day).getUTCDate())),
      HOLIDAYS[day] ? h('span', { class: 'hol' }, HOLIDAYS[day]) : '', jrBadge(day, now)));
    }
    const bars = h('div', { class: 'bars' });
    const row = h('div', { class: 'week' }, cells, bars);
    grid.append(row);
    rows.push({ row, bars, ws, we });
  }
  for (const { row, bars, ws, we } of rows) {
    const capacity = Math.max(1, Math.floor((row.clientHeight - 25) / (barH() + 2)));
    const lanes = [];
    const placed = [];
    for (const e of events.filter((x) => x.start_date <= we && x.end_date >= ws)) {
      const from = Math.max(0, diffDays(ws, e.start_date)), to = Math.min(6, diffDays(ws, e.end_date));
      let lane = 0;
      while (lanes[lane] && lanes[lane].slice(from, to + 1).some(Boolean)) lane++;
      lanes[lane] ||= Array(7).fill(false);
      lanes[lane].fill(true, from, to + 1);
      placed.push({ e, lane, from, to });
    }
    const overflow = lanes.length > capacity;
    const shown = overflow ? capacity - 1 : capacity;
    const hiddenCount = Array(7).fill(0);
    for (const p of placed) {
      if (p.lane >= shown) { for (let i = p.from; i <= p.to; i++) hiddenCount[i]++; continue; }
      const timed = p.e.start_time && p.e.start_date === p.e.end_date;
      const outside = !addDays(ws, p.to).startsWith(state.month) && !addDays(ws, p.from).startsWith(state.month);
      bars.append(h('div', {
        'data-id': p.e.id,
        class: 'bar' + (timed ? ' timed' : '') + (outside ? ' out' : ''),
        style: `grid-row:${p.lane + 1};grid-column:${p.from + 1}/${p.to + 2};` + (timed ? `border-color:${COLORS[p.e.color]}` : `background:${COLORS[p.e.color]}`),
      }, barTime(p.e.start_time, p.e.start_date) + p.e.title));
    }
    hiddenCount.forEach((n, i) => { if (n) bars.append(h('div', { class: 'more', style: `grid-row:${shown + 1};grid-column:${i + 1}` }, '+' + n)); });
  }
}
function renderFilters() {
  const used = new Set(state.events.map((e) => e.color));
  state.hidden.forEach((c) => used.add(c));
  $('filters').hidden = used.size < 2 && !state.hidden.size;
  $('filters').replaceChildren(...[...used].sort((a, b) => a - b).map((c) =>
    h('button', {
      class: 'chip' + (state.hidden.has(c) ? ' off' : ''),
      onclick: () => { state.hidden.has(c) ? state.hidden.delete(c) : state.hidden.add(c); store.set('hidden', [...state.hidden]); render(); },
    }, h('i', { style: `background:${COLORS[c]}` }), state.labels[c])));
}
async function goMonth(ym) {
  state.month = ym;
  const hit = monthCache.get(ym);
  if (hit) applyMonth(hit); else { state.events = []; state.jr = {}; } // 기억해 둔 달이면 바로, 아니면 빈 달력부터
  render();
  const seq = ++loadSeq;
  try {
    const d = await fetchMonth(ym);
    if (seq !== loadSeq || ym !== state.month) return;
    monthCache.set(ym, d); applyMonth(d); render();
    setTimeout(() => { if (ym === state.month) { prefetch(addMonths(ym, 1)); prefetch(addMonths(ym, -1)); } }, 300);
  } catch { /* 토스트는 check 가 이미 띄웠다 */ }
}

// ---------- 목록 항목 ----------
function eventItem(e, onclick, dayLabel) {
  const comments = (e.cal_comments || []).filter((c) => !c.deleted_at).length;
  return h('button', { class: 'item', onclick },
    h('i', { style: `background:${COLORS[e.color]}` }),
    h('time', {}, dayLabel ?? (e.start_time && e.start_date === e.end_date ? hm(e.start_time) : '종일')),
    h('div', {}, h('strong', {}, e.title),
      h('small', {}, [state.labels[e.color], e.location, comments ? `💬 ${comments}` : ''].filter(Boolean).join(' · '))));
}

// ---------- 하루 보기 ----------
function openDay(day) {
  if (stack.at(-1)?.side) { closeThen(() => openDay(day)); return; } // 오른쪽 패널은 닫고 목록을 연다
  const fill = (el) => {
    const list = visible().filter((e) => e.start_date <= day && e.end_date >= day).sort((a, b) => hm(a.start_time).localeCompare(hm(b.start_time)));
    el.replaceChildren(
      jrDayRow(day), // 그날 주니어 수업 (junior.js)
      ...(list.length ? list.map((e) => eventItem(e, () => (WIDE() ? closeThen(() => openEvent(e.id)) : openEvent(e.id)))) : [h('div', { class: 'empty' }, '일정이 없어요')]),
      h('button', { class: 'primary wide w', onclick: () => openForm(null, day) }, '＋ 일정 추가'));
  };
  const s = openSheet({ title: fmtDay(day), body: [], refresh: () => fill(s.body) });
  fill(s.body);
}

// ---------- 일정 상세 + 댓글 ----------
async function fetchEvent(id) {
  return check(await sb.from('cal_events').select(EVENT_COLS).eq('id', id).maybeSingle());
}
// 일정 줄을 눌렀을 때: 넓은 화면은 오른쪽 패널, 폰은 아래에서 올라오는 창
function showEvent(id) {
  const top = stack[stack.length - 1];
  if (top?.side && top.eventId !== id) { afterPop = () => openEvent(id); history.back(); return; }
  if (top?.side) return;
  openEvent(id);
}
async function openEvent(id) {
  const info = h('div'), comments = h('div');
  const text = h('textarea', { placeholder: '댓글 입력', rows: 1, maxLength: 4000 });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const photoBtn = h('button', { class: 'icon', 'aria-label': '사진 첨부', onclick: () => file.click() }, '📷');
  const send = h('button', { class: 'primary' }, '등록');
  let current = null;

  async function addComment(photo) {
    const body = text.value.trim();
    if (!body && !photo) return;
    send.disabled = true; photoBtn.disabled = true;
    try {
      let photo_path = null;
      if (photo) {
        toast('사진 올리는 중…');
        const blob = await shrink(photo);
        photo_path = `${id}/${crypto.randomUUID()}.jpg`;
        check(await sb.storage.from('cal-photos').upload(photo_path, blob, { contentType: 'image/jpeg' }));
      }
      check(await sb.from('cal_comments').insert({ event_id: id, author: state.name, body, photo_path, device }));
      text.value = '';
      await drawComments();
      s.body.scrollTop = s.body.scrollHeight;
      load();
    } catch (e) { if (!e?.message) toast('사진을 올리지 못했어요'); }
    finally { send.disabled = false; photoBtn.disabled = false; file.value = ''; }
  }
  send.onclick = () => addComment(null);
  file.onchange = () => file.files[0] && addComment(file.files[0]);

  async function drawComments() {
    const rows = check(await sb.from('cal_comments').select('*').eq('event_id', id).is('deleted_at', null).order('created_at'));
    const paths = rows.map((r) => r.photo_path).filter(Boolean);
    const urls = {};
    if (paths.length) for (const u of check(await sb.storage.from('cal-photos').createSignedUrls(paths, 3600))) urls[u.path] = u.signedUrl;
    comments.replaceChildren(...rows.map((c) => h('div', { class: 'cm' },
      h('header', {}, h('b', {}, c.author), h('span', {}, fmtStamp(c.created_at)),
        c.device === device ? h('button', { class: 'w', onclick: async () => {
          if (!confirm('이 댓글을 삭제할까요?')) return;
          check(await sb.from('cal_comments').update({ deleted_at: new Date().toISOString() }).eq('id', c.id));
          await drawComments(); load();
        } }, '삭제') : null),
      c.body ? h('p', {}, linkify(c.body)) : null,
      urls[c.photo_path] ? h('img', { src: urls[c.photo_path], alt: '첨부 사진', onclick: () => openViewer(urls[c.photo_path]) }) : null)));
  }

  async function draw(seed) {
    current = seed || await fetchEvent(id);
    if (!current || current.deleted_at) { info.replaceChildren(h('div', { class: 'empty' }, '삭제된 일정이에요')); comments.replaceChildren(); return; }
    const e = current;
    const remind = REMIND.find((r) => r[0] === String(e.remind_min ?? ''));
    info.replaceChildren(
      h('div', { class: 'dt', style: `border-color:${COLORS[e.color]}` }, e.title),
      h('div', { class: 'meta' }, '🗓 ' + fmtRange(e)),
      h('div', { class: 'meta' }, '🏷 ' + state.labels[e.color]),
      e.location ? h('div', { class: 'meta' }, '📍 ', linkify(e.location)) : '',
      e.remind_min !== null ? h('div', { class: 'meta' }, '⏰ ' + (remind ? remind[1] : e.remind_min + '분 전')) : '',
      e.memo ? h('div', { class: 'meta' }, linkify(e.memo)) : '',
      h('div', { class: 'by' }, `${e.author} 작성` + (e.updated_by && e.updated_by !== e.author ? ` · ${e.updated_by} 수정` : '')));
    info.firstChild.after(h('div', { class: 'acts w' },
      h('button', { onclick: () => startPick(e, 'move') }, '📅 옮기기'),
      h('button', { onclick: () => startPick(e, 'copy') }, '📄 복사')));
    await drawComments();
  }

  const s = openSheet({
    title: '일정', tall: true, side: WIDE(), body: [info, comments], refresh: () => draw(),
    footer: h('div', { class: 'composer w' }, photoBtn, file, text, send),
    actions: [
      h('button', { class: 'w', onclick: () => current && !current.deleted_at && openForm(current) }, '수정'),
      h('button', { class: 'w', style: 'color:#e5484d', onclick: async () => {
        if (!current || current.deleted_at || !confirm(`'${current.title}' 일정을 삭제할까요?`)) return;
        check(await sb.from('cal_events').update({ deleted_at: new Date().toISOString(), updated_by: state.name, device }).eq('id', id));
        state.events = state.events.filter((x) => x.id !== id); render();
        history.back(); load();
      } }, '삭제'),
    ],
  });
  s.eventId = id;
  s.drawComments = drawComments;
  // 달력에 이미 있는 일정은 바로 보여 주고, 최신인지는 뒤에서 확인한다 (예전엔 받아올 때까지 빈 창)
  const local = state.events.find((x) => x.id === id);
  if (local) {
    draw(local);
    fetchEvent(id).then((f) => { if (f && JSON.stringify(f) !== JSON.stringify(local)) draw(f); }).catch(() => {});
  } else await draw();
}

// 긴 변 1600px(출석부는 2200px) JPEG 로 줄여서 업로드
async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = h('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('사진 변환 실패'))), 'image/jpeg', 0.82));
}

// ---------- 옮기기 · 복사 (달력에서 날짜를 눌러서) ----------
function startPick(e, mode) {
  state.pick = { event: e, mode, made: new Map(), busy: false };
  closeAll();
  drawPickBar();
}
function endPick() { state.pick = null; drawPickBar(); }
function drawPickBar() {
  const p = state.pick, bar = $('pickBar');
  bar.hidden = !p;
  $('addBtn').hidden = !!p;
  if (p) {
    const what = p.mode === 'move' ? '옮길 날짜를 누르세요' : p.made.size ? `${p.made.size}곳에 복사됨 · 더 누르거나 완료` : '복사할 날짜를 누르세요 (여러 날 가능)';
    bar.replaceChildren(
      h('div', {}, h('strong', {}, p.event.title), h('span', {}, what)),
      h('button', { onclick: endPick }, p.made.size ? '완료' : '취소'));
  }
  if (state.month) render();
}
async function placeOn(day) {
  const p = state.pick;
  if (!p || p.busy) return;
  const e = p.event;
  p.busy = true;
  try {
    if (p.mode === 'move') {
      if (day === e.start_date) { toast('원래 날짜예요. 다른 날을 누르세요'); return; }
      if (!confirm(`'${e.title}'\n${fmtDay(e.start_date)} → ${fmtDay(day)} 로 옮길까요?`)) return;
      await moveEvent(e, day);
      endPick(); await load(); toast(fmtDay(day) + '로 옮겼어요');
    } else if (p.made.has(day)) {
      // 같은 날을 다시 누르면 방금 만든 복사본을 취소
      check(await sb.from('cal_events').update({ deleted_at: new Date().toISOString(), updated_by: state.name, device }).eq('id', p.made.get(day)));
      p.made.delete(day); drawPickBar(); await load(); toast(fmtDay(day) + ' 복사를 취소했어요');
    } else {
      p.made.set(day, await copyEvent(e, day)); drawPickBar(); await load(); toast(fmtDay(day) + '에 복사했어요');
    }
  } catch { /* check 가 안내함 */ }
  finally { p.busy = false; }
}

const spanEnd = (e, day) => addDays(day, diffDays(e.start_date, e.end_date));
async function moveEvent(e, day) {
  check(await sb.from('cal_events').update({ start_date: day, end_date: spanEnd(e, day), updated_by: state.name, device }).eq('id', e.id));
}
async function copyEvent(e, day) {
  const row = {
    title: e.title, start_date: day, end_date: spanEnd(e, day), start_time: e.start_time, end_time: e.end_time, color: e.color,
    location: e.location, memo: e.memo, remind_min: e.remind_min, author: state.name, updated_by: state.name, device,
  };
  return check(await sb.from('cal_events').insert(row).select('id').single()).id;
}

// ---------- 끌어서 옮기기: 일정을 끌어 다른 날짜에 놓으면 [이동]/[복사] ----------
// 휴대폰은 일정을 잠깐(0.35초) 누르면 잡히고, 마우스는 바로 끌면 된다.
let drag = null;
let swallowClick = false;
const cellAt = (x, y) => [...document.querySelectorAll('#grid .cell')].find((c) => {
  const r = c.getBoundingClientRect();
  return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
});
// 누른 칸에서 세로로 가장 가까운 일정 (글자 줄이 얇아서 정확히 안 눌러도 잡히게)
function barAt(x, y, cell) {
  let best = null, dist = Infinity;
  for (const bar of cell.closest('.week').querySelectorAll('.bar')) {
    const r = bar.getBoundingClientRect();
    if (x < r.left - 1 || x > r.right + 1) continue;
    const d = Math.abs(y - (r.top + r.bottom) / 2);
    if (d < dist) { best = bar; dist = d; }
  }
  return best && dist <= 30 ? best : null;
}
// "+3" 줄(과 그 아래)을 눌렀는지: 그러면 위 일정이 아니라 그날 전체 목록을 연다
function moreHit(x, y, cell) {
  return [...cell.closest('.week').querySelectorAll('.more')].some((m) => { const r = m.getBoundingClientRect(); return x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2; });
}
function liftDrag() {
  if (RO || !drag || drag.on) return;
  drag.on = true;
  navigator.vibrate?.(25);
  document.querySelectorAll(`.bar[data-id="${drag.event.id}"]`).forEach((b) => b.classList.add('lifted')); // 잡은 일정은 투명하게
  drag.ghost = h('div', { class: 'ghost', style: `background:${COLORS[drag.event.color]}` }, drag.event.title);
  document.body.append(drag.ghost);
  moveGhost(drag.x, drag.y);
}
function moveGhost(x, y) {
  drag.ghost.style.left = x + 'px';
  drag.ghost.style.top = y + 'px';
  document.querySelectorAll('.cell.drop').forEach((c) => c.classList.remove('drop'));
  cellAt(x, y)?.classList.add('drop');
}
function stopDrag() {
  if (!drag) return;
  clearTimeout(drag.timer);
  drag.ghost?.remove();
  document.querySelectorAll('.bar.lifted').forEach((b) => b.classList.remove('lifted'));
  document.querySelectorAll('.cell.drop').forEach((c) => c.classList.remove('drop'));
  drag = null;
}
function initDrag() {
  const grid = $('grid');
  grid.addEventListener('pointerdown', (ev) => {
    swallowClick = false;
    if (state.pick || ev.button > 0 || !ev.isPrimary) return;
    const cell = cellAt(ev.clientX, ev.clientY);
    const bar = cell && barAt(ev.clientX, ev.clientY, cell);
    const event = bar && state.events.find((e) => e.id === bar.dataset.id);
    if (!event) return;
    drag = { event, from: cell.dataset.day, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, touch: ev.pointerType !== 'mouse', on: false };
    // 손가락은 꾹(0.45초) 눌러야 잡힌다. 살짝 누르는 것은 일정 열기 (예전엔 0.1초라 보통 터치도 잡혀서 창이 안 열렸다). 마우스는 끌 때 잡힌다
    if (drag.touch) drag.timer = setTimeout(liftDrag, 450);
  });
  window.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    drag.x = ev.clientX; drag.y = ev.clientY;
    const far = Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0);
    if (!drag.on) {
      if (drag.touch) { if (far > 10) stopDrag(); return; } // 바로 미는 것은 달 넘기기
      if (far < 6) return;
      liftDrag();
    }
    moveGhost(ev.clientX, ev.clientY);
  });
  window.addEventListener('pointerup', (ev) => {
    if (!drag) return;
    const { on, event, from } = drag;
    stopDrag();
    if (!on) return;
    swallowClick = true;
    const day = cellAt(ev.clientX, ev.clientY)?.dataset.day;
    if (!day) return;
    // 여러 날 일정은 잡은 날과의 간격을 유지한다. 제자리에 놓으면 날짜를 골라서 옮긴다
    const start = addDays(event.start_date, diffDays(from, day));
    if (start === event.start_date) askHere(event);
    else askDrop(event, start);
  });
  window.addEventListener('pointercancel', stopDrag);
  grid.addEventListener('contextmenu', (ev) => ev.preventDefault());
  grid.addEventListener('click', (ev) => {
    if (!swallowClick) return;
    swallowClick = false;
    ev.stopPropagation(); ev.preventDefault();
  }, true);
}
// 작은 선택 창
function ask(title, sub, choices) {
  const close = () => box.remove();
  const box = h('div', { class: 'ask', onclick: (ev) => { if (ev.target === box) close(); } },
    h('div', {}, h('strong', {}, title), h('span', {}, sub),
      h('div', { class: 'row' }, choices.map(([label, fn]) => h('button', { class: 'primary grow', onclick: () => { close(); fn(); } }, label))),
      h('button', { class: 'cancel', onclick: close }, '취소')));
  document.body.append(box);
}
function askDrop(event, day) {
  const run = async (fn, done) => { try { await fn(event, day); await load(); toast(fmtDay(day) + done); } catch { await load(); } };
  ask(event.title, `${fmtDay(event.start_date)} → ${fmtDay(day)}`, [
    ['이동', () => run(moveEvent, '로 옮겼어요')],
    ['복사', () => run(copyEvent, '에 복사했어요')],
  ]);
}
function askHere(event) {
  ask(event.title, '누른 뒤 날짜를 고르세요', [['이동', () => startPick(event, 'move')], ['복사', () => startPick(event, 'copy')]]);
}

// ---------- 주니어 출석부 (사진) ----------
const SPLIT = [['GRABIT', '그랩잇'], ['ONCLE', '온클']];
// 2027년부터는 센터 구분 없이 '그랩온' 하나 (예전 사진도 함께 보임). 2027년 달력을 보고 있어도 마찬가지
const MERGED = () => Math.max(new Date().getFullYear(), Number((state.month || '0').slice(0, 4))) >= 2027;
const centers = () => (MERGED() ? [['GRABON', '그랩온']] : SPLIT);
function openSheets(first) {
  let center = MERGED() ? 'GRABON' : first, limit = 6, seq = 0;
  const tabs = h('div', { class: 'seg' });
  const note = h('input', { class: 'w', placeholder: '제목 (예: 12월 2주차)', maxLength: 100 });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const upload = h('button', { class: 'primary wide w', onclick: () => file.click() }, '📷 출석부 사진 올리기');
  const list = h('div');

  file.onchange = async () => {
    const files = [...file.files];
    if (!files.length) return;
    upload.disabled = true;
    const to = center;
    const title = note.value.trim() || `${Number(today().slice(5, 7))}월 ${centers().find((c) => c[0] === to)[1]} 주니어`;
    try {
      for (const [i, f] of files.entries()) {
        toast(`사진 올리는 중… (${i + 1}/${files.length})`);
        const blob = await shrink(f, 2200);
        const photo_path = `attendance/${crypto.randomUUID()}.jpg`;
        check(await sb.storage.from('cal-photos').upload(photo_path, blob, { contentType: 'image/jpeg' }));
        check(await sb.from('cal_sheets').insert({ center: to, photo_path, note: title, author: state.name, device }));
      }
      note.value = '';
      toast('올렸어요');
      await draw();
    } catch (e) { if (!e?.code) toast('사진을 올리지 못했어요'); }
    finally { upload.disabled = false; file.value = ''; }
  };

  async function draw() {
    const mine = ++seq;
    tabs.replaceChildren(...centers().map(([code, label]) => h('button', {
      class: code === center ? 'on' : '',
      onclick: () => { center = code; limit = 6; store.set('sheetCenter', code); list.replaceChildren(); draw(); },
    }, label)));
    const rows = check(await (MERGED() ? sb.from('cal_sheets').select('*') : sb.from('cal_sheets').select('*').eq('center', center)).is('deleted_at', null).order('created_at', { ascending: false }).limit(limit + 1));
    const shown = rows.slice(0, limit);
    const urls = {};
    if (shown.length) for (const u of check(await sb.storage.from('cal-photos').createSignedUrls(shown.map((r) => r.photo_path), 3600))) urls[u.path] = u.signedUrl;
    if (mine !== seq) return;
    list.replaceChildren(
      ...(shown.length ? shown.map((r) => h('div', { class: 'att' },
        h('header', {}, h('b', {}, r.note || '주니어 출석부'), h('span', {}, `${r.created_at.slice(2, 10).replaceAll('-', '.')} ${r.author}`),
          h('button', { class: 'w', onclick: async () => {
            if (!confirm('이 출석부 사진을 지울까요?')) return;
            check(await sb.from('cal_sheets').update({ deleted_at: new Date().toISOString() }).eq('id', r.id));
            draw();
          } }, '삭제')),
        urls[r.photo_path] ? h('img', { src: urls[r.photo_path], alt: r.note || '출석부 사진', loading: 'lazy', onclick: () => openViewer(urls[r.photo_path]) }) : h('div', { class: 'empty' }, '사진을 불러오지 못했어요')))
        : [h('div', { class: 'empty' }, '아직 올린 사진이 없어요')]),
      rows.length > limit ? h('button', { class: 'pill wide', onclick: () => { limit += 12; draw(); } }, '지난 출석부 더 보기') : '');
  }

  const s = openSheet({ title: '주니어 출석부', tall: true, body: [tabs, note, upload, file, list], refresh: () => draw() });
  s.drawComments = draw; // 다른 기기에서 올리면 바로 보이게
  draw();
}
// 사진 크게 보기: 누르면 확대/축소, ✕ 로 닫기
function openViewer(src) {
  const img = h('img', { src, alt: '', onclick: () => v.classList.toggle('zoom') });
  const v = h('div', { class: 'viewer' }, img, h('button', { 'aria-label': '닫기', onclick: () => v.remove() }, '✕'));
  document.body.append(v);
}

// ---------- 일정 작성/수정 ----------
function openForm(ev, day) {
  if (RO) return;
  const base = ev || { title: '', start_date: day || today(), end_date: day || today(), start_time: null, end_time: null, color: store.get('color', 0), location: '', memo: '', remind_min: null };
  let color = base.color;
  const title = h('input', { placeholder: '제목', value: base.title, maxLength: 200 });
  const allDay = h('input', { type: 'checkbox', checked: !base.start_time });
  const sd = h('input', { type: 'date', value: base.start_date, required: true });
  const ed = h('input', { type: 'date', value: base.end_date, required: true });
  const st = timePick(hm(base.start_time) || '10:00');
  const et = timePick(hm(base.end_time) || '11:00');
  const syncTime = () => { st.hidden = et.hidden = allDay.checked; };
  allDay.onchange = syncTime; syncTime();
  let span = diffDays(base.start_date, base.end_date);
  sd.onchange = () => { if (sd.value) ed.value = addDays(sd.value, span); };
  ed.onchange = () => { if (ed.value < sd.value) ed.value = sd.value; span = diffDays(sd.value, ed.value); };
  // 끝 시각은 시작 +1시간으로 따라간다. 끝 시각을 직접 고친 일정은 그대로 둔다
  const plusHour = (t) => (+t.slice(0, 2) >= 23 ? '23:59' : String(+t.slice(0, 2) + 1).padStart(2, '0') + t.slice(2, 5));
  let ownEnd = !!base.end_time && !!base.start_time && hm(base.end_time) !== plusHour(hm(base.start_time));
  et.onchange = () => { ownEnd = !!et.value; };
  st.onchange = () => { if (st.value && sd.value === ed.value && (!ownEnd || et.value <= st.value)) { et.value = plusHour(st.value); ownEnd = false; } };
  const colorName = h('span', {}, state.labels[color]);
  const swatches = h('div', { class: 'swatches' }, COLORS.map((c, i) => h('button', {
    class: 'swatch' + (i === color ? ' on' : ''), style: `background:${c}`, 'aria-label': state.labels[i],
    onclick: (e) => { color = i; colorName.textContent = state.labels[i]; swatches.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); },
  })));
  const remindValue = String(base.remind_min ?? '');
  const options = REMIND.some((r) => r[0] === remindValue) ? REMIND : [...REMIND, [remindValue, remindValue + '분 전']];
  const remind = h('select', {}, options.map(([v, l]) => h('option', { value: v, selected: v === remindValue }, l)));
  const location = h('input', { value: base.location || '', placeholder: '장소 또는 링크' });
  const memo = h('textarea', { rows: 4, value: base.memo || '', placeholder: '메모' });
  const field = (label, ...kids) => h('div', { class: 'field' }, h('label', {}, label), ...kids);

  const save = h('button', { class: 'primary', onclick: async () => {
    if (!title.value.trim()) { toast('제목을 입력하세요'); title.focus(); return; }
    if (!sd.value || !ed.value) { toast('날짜를 선택하세요'); return; }
    const timed = !allDay.checked && st.value;
    if (timed && sd.value === ed.value && et.value && et.value < st.value) { toast('끝나는 시각이 시작보다 빨라요'); return; }
    const row = {
      title: title.value.trim(), start_date: sd.value, end_date: ed.value < sd.value ? sd.value : ed.value,
      start_time: timed ? st.value : null, end_time: timed ? et.value || null : null, color,
      location: location.value.trim() || null, memo: memo.value.trim() || null,
      remind_min: remind.value === '' ? null : Number(remind.value), updated_by: state.name, device,
    };
    save.disabled = true;
    let saved = null;
    try {
      saved = check(ev
        ? await sb.from('cal_events').update(row).eq('id', ev.id).select(EVENT_COLS).maybeSingle()
        : await sb.from('cal_events').insert({ ...row, author: state.name }).select(EVENT_COLS).maybeSingle());
    } catch { save.disabled = false; return; }
    store.set('color', color);
    // 저장되면 바로 닫고 화면에 반영한다 (서버에서 다시 받는 건 뒤에서)
    if (saved) {
      if (row.start_date.slice(0, 7) !== state.month && !ev) { state.month = row.start_date.slice(0, 7); state.events = []; }
      const i = state.events.findIndex((x) => x.id === saved.id);
      if (i >= 0) state.events[i] = saved; else state.events.push(saved);
      render();
    } else if (row.start_date.slice(0, 7) !== state.month && !ev) state.month = row.start_date.slice(0, 7);
    history.back();
    load();
  } }, '저장');

  openSheet({
    title: ev ? '일정 수정' : '새 일정', tall: true, actions: [save],
    body: [
      h('div', { class: 'field' }, title),
      h('label', { class: 'check' }, allDay, '하루 종일'),
      field('시작', h('div', { class: 'row tp-row' }, sd, st)),
      field('끝', h('div', { class: 'row tp-row' }, ed, et)),
      h('div', { class: 'field' }, h('label', {}, '색상 · ', colorName), swatches),
      field('알림' , remind),
      field('장소', location),
      field('메모', memo),
    ],
  });
  if (!ev) title.focus();
}

// ---------- 검색 ----------
function openSearch() {
  const q = h('input', { type: 'search', placeholder: '제목·메모·장소 검색' });
  const out = h('div');
  let timer, seq = 0;
  async function run() {
    const mine = ++seq;
    const term = q.value.trim().replace(/[,()"\\%*]/g, ' ').trim();
    if (!term) { out.replaceChildren(); return; }
    const rows = check(await sb.from('cal_events').select(EVENT_COLS).is('deleted_at', null)
      .or(`title.ilike.%${term}%,memo.ilike.%${term}%,location.ilike.%${term}%`).order('start_date', { ascending: false }).limit(80));
    if (mine !== seq) return;
    out.replaceChildren(...(rows.length
      ? rows.map((e) => eventItem(e, () => openEvent(e.id), e.start_date.slice(2).replaceAll('-', '.')))
      : [h('div', { class: 'empty' }, '결과가 없어요')]));
  }
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 300); };
  openSheet({ title: '검색', tall: true, body: [q, out], refresh: run });
  q.focus();
}

// ---------- 알림 ----------
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64ToBytes = (s) => Uint8Array.from(atob((s + '==='.slice((s.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function currentSub() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
// 아이폰은 누른 즉시 알림을 신청해야 하므로, 설정을 열 때 필요한 것을 미리 받아 둔다
let pushReg = null, pushKey = null, pushSub = null;
async function preparePush() {
  if (!pushSupported()) return;
  try {
    pushReg = await navigator.serviceWorker.ready;
    pushSub = await pushReg.pushManager.getSubscription();
    pushKey ||= check(await sb.rpc('cal_push_key'));
  } catch {}
}
async function enablePush() {
  if (!pushReg || !pushKey) { await preparePush(); if (!pushReg || !pushKey) { toast('잠시 뒤 다시 눌러 주세요'); return false; } }
  let sub = pushSub;
  if (!sub) {
    try { sub = await pushReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushKey) }); }
    catch (e) { toast(e.name === 'NotAllowedError' ? '알림이 허용되지 않았어요. 휴대폰 설정에서 허용해 주세요' : '알림을 켜지 못했어요: ' + e.name + ' ' + e.message); return false; }
  }
  pushSub = sub;
  await savePush(sub);
  return true;
}
async function savePush(sub) {
  const j = sub.toJSON();
  const prefs = store.get('prefs', { changes: true, comments: true, reminders: true });
  const { data: user } = await sb.auth.getSession();
  check(await sb.from('cal_push').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device, name: state.name, user_id: user.session.user.id, ...prefs }));
}
async function disablePush() {
  const sub = await currentSub();
  if (!sub) return;
  check(await sb.from('cal_push').delete().eq('endpoint', sub.endpoint));
  await sub.unsubscribe(); pushSub = null;
}

// ---------- 화면 맞춤 (이 기기에서만): 일정 글씨 크기 · 위쪽 여백 ----------
// 예전 잘림 문제 때 늘려 둔 위쪽 여백은 한 번만 0 으로 되돌린다 (설정에서 다시 늘릴 수 있음)
if (!store.get('topReset1', false)) { store.set('top', 0); store.set('topReset1', true); }
const VIEW = { zoom: store.get('zoom', 100), top: store.get('top', 0) };
const barH = () => Math.round((21 * VIEW.zoom) / 100);
function applyView() {
  const root = document.documentElement;
  root.style.setProperty('--zoom', String(VIEW.zoom / 100));
  root.style.setProperty('--top', VIEW.top + 'px');
  root.style.setProperty('--bar', barH() + 'px');
  if (state.month) requestAnimationFrame(() => render());
}
function stepper(label, key, def, min, max, step, unit) {
  const val = h('b', { class: 'val' });
  const draw = () => { val.textContent = VIEW[key] + unit; };
  const set = (v) => { VIEW[key] = Math.max(min, Math.min(max, v)); store.set(key, VIEW[key]); applyView(); draw(); };
  draw();
  return h('div', { class: 'field' }, h('label', {}, label),
    h('div', { class: 'row stepper' },
      h('button', { class: 'pill', onclick: () => set(VIEW[key] - step) }, '－'), val,
      h('button', { class: 'pill', onclick: () => set(VIEW[key] + step) }, '＋'),
      h('button', { class: 'link', onclick: () => set(def) }, '기본값')));
}

// ---------- 설정 ----------
async function openMenu() {
  const name = h('input', { value: state.name, maxLength: 20, disabled: !!state.staff });
  preparePush();
  const sub = await currentSub().catch(() => null);
  const prefs = store.get('prefs', { changes: true, comments: true, reminders: true });
  const on = h('input', { type: 'checkbox', checked: !!sub && Notification.permission === 'granted' });
  const prefBoxes = [['changes', '새 일정·변경·삭제'], ['comments', '댓글·사진'], ['reminders', '일정 전 알림']].map(([k, label]) => {
    const box = h('input', { type: 'checkbox', checked: prefs[k] });
    box.onchange = async () => { prefs[k] = box.checked; store.set('prefs', prefs); const s = await currentSub(); if (s) await savePush(s); };
    return h('label', { class: 'check', style: 'padding-left:24px' }, box, label);
  });
  on.onchange = async () => {
    // 사파리 화면에서는 아이폰이 알림을 막는다: 눌리지 않게 두지 말고 켜는 방법을 알려 준다
    if (!pushSupported()) {
      on.checked = false;
      alert('사파리 화면에서는 아이폰이 알림을 막아요.\n\n① 사파리 아래 [공유] 버튼(네모에 화살표)\n② [홈 화면에 추가] → [추가]\n③ 홈 화면의 GRABON Time Tree 아이콘으로 열기\n④ 로그인 → ☰ 설정 → 이 기기에서 알림 받기');
      return;
    }
    on.disabled = true;
    try {
      if (on.checked) { on.checked = await enablePush(); if (on.checked) toast('이 기기에서 알림을 받아요'); }
      else await disablePush();
    } catch (e) { on.checked = false; toast('알림 설정 실패: ' + e.message); }
    on.disabled = false;
  };
  const labelInputs = COLORS.map((c, i) => h('div', { class: 'row', style: 'margin-bottom:6px' },
    h('i', { style: `width:18px;height:18px;border-radius:50%;flex:none;background:${c}` }),
    h('input', { value: state.labels[i], maxLength: 20, onchange: async (e) => {
      const value = e.target.value.trim();
      check(await sb.from('cal_labels').update({ name: value }).eq('color', i));
      state.labels[i] = value || DEFAULT_NAMES[i];
      render(); toast('색상 이름 저장됨');
    } })));
  name.onchange = async () => {
    const v = name.value.trim();
    if (!v) { name.value = state.name; return; }
    state.name = v; store.set('name', v);
    const s = await currentSub(); if (s) await savePush(s);
    toast('이름 저장됨');
  };
  openSheet({
    title: '설정', tall: true,
    body: [
      h('div', { class: 'field' }, h('label', {}, '내 이름 (일정·댓글에 표시)'), name),
      h('div', { class: 'field' }, h('button', { class: 'pill log-open', onclick: openChangeLog }, '📝 변경 기록 — 누가·언제·무엇을 바꿨는지')),
      h('div', { class: 'field' }, h('label', {}, '알림'),
        h('label', { class: 'check' }, on, '이 기기에서 알림 받기'),
        pushSupported() ? prefBoxes : h('div', { class: 'meta' }, '사파리 화면에서는 켤 수 없어요. [공유 → 홈 화면에 추가] 후 새 아이콘으로 열면 켤 수 있어요. (위 칸을 누르면 순서가 나와요)')),
      stepper('일정 글씨 크기 (달력을 두 손가락으로 벌리거나 모아도 돼요)', 'zoom', 100, 60, 160, 5, '%'),
      stepper('위쪽 여백 (맨 위 년월이 잘려 안 보일 때 늘리세요)', 'top', 0, 0, 120, 10, 'px'),
      h('div', { class: 'field w' }, h('label', {}, '색상 이름 (모든 직원에게 공통)'), labelInputs),
      PC ? '' : state.staff && !ownToken()
        ? h('div', { class: 'meta' }, '운동일지 앱에 직원코드로 로그인되어 있어요. 로그아웃은 운동일지 앱에서 하면 여기도 함께 풀려요.')
        : h('button', { class: 'pill', onclick: async () => {
          if (!confirm('로그아웃할까요?')) return;
          leaving = true;
          await disablePush().catch(() => {});
          localStorage.removeItem('cal.staffTok'); store.set('viaStaff', false);
          await sb.auth.signOut({ scope: 'local' });
          location.replace('./');
        } }, '로그아웃'),
      h('div', { class: 'by' }, 'GRABON Time Tree v' + VERSION),
    ],
  });
}

// ---------- 변경 기록 (2026-12-31 대표: "시간변경시 알림에 기록 모든 수정은 다 기록하게 시간이랑") ----------
// 서버 cal_change_log: 일정(새로·변경·삭제·댓글, 바뀐 내용) + 주니어(출석부·시간표·수업·등록·연기·아이) 모든 수정을 시각·사람과 함께
async function openChangeLog() {
  let cat = '전체', days = 31, rows = [];
  const body = h('div', {}, h('div', { class: 'empty' }, '불러오는 중…'));
  const seg = h('div', { class: 'jr-bands' });
  const kst = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString(); // 서울 시각
  const range = h('div', { class: 'meta' });
  const more = h('button', { class: 'pill', onclick: () => { days = days < 120 ? 120 : 400; load(); } }, '더 지난 기록 보기');
  function draw() {
    seg.replaceChildren(...['전체', '일정', '주니어'].map((k) => h('button', { type: 'button', class: k === cat ? 'on' : '', onclick: () => { cat = k; draw(); } }, k)));
    range.textContent = `지난 ${days}일 · ${rows.length >= 600 ? '최근 600건' : rows.length + '건'} · 누가·언제·무엇을 바꿨는지 모두 남아요`;
    more.hidden = days >= 400;
    const list = rows.filter((r) => cat === '전체' || r.cat === cat);
    if (!list.length) { body.replaceChildren(h('div', { class: 'empty' }, '기록이 없어요')); return; }
    const out = [];
    let last = '';
    for (const r of list) {
      const t = kst(r.at), d = t.slice(0, 10);
      if (d !== last) { out.push(h('h3', { class: 'log-day' }, fmtDay(d))); last = d; }
      out.push(h('div', { class: 'log-row' + (r.cat === '주니어' ? ' jr' : '') },
        h('time', {}, t.slice(11, 16)),
        h('div', { class: 'log-main' },
          h('div', { class: 'log-t' }, h('b', {}, r.what), r.title ? ' · ' + r.title : '', r.who ? h('small', {}, ' · ' + r.who) : ''),
          r.detail ? h('div', { class: 'log-d' }, r.detail) : '')));
    }
    body.replaceChildren(...out);
  }
  async function load() {
    const { data, error } = await sb.rpc('cal_change_log', { p_days: days });
    if (error) { body.replaceChildren(h('div', { class: 'err' }, '기록을 불러오지 못했어요. 잠시 후 다시 열어 주세요.')); return; }
    rows = data || [];
    draw();
  }
  openSheet({ title: '변경 기록', tall: true, body: [range, seg, body, more], refresh: load });
  load();
}

// ---------- 공용 비밀번호 설정 (관리자) ----------
function openPasswordSetup() {
  const input = (placeholder, autocomplete) => h('input', { type: 'password', placeholder, autocomplete, maxLength: 72 });
  const admin = input('관리자(admin) 비밀번호', 'off');
  const pw1 = input('새 공용 비밀번호 (8자 이상)', 'new-password');
  const pw2 = input('새 공용 비밀번호 다시 입력', 'new-password');
  const err = h('div', { class: 'err' });
  const save = h('button', { class: 'primary wide', onclick: async () => {
    err.textContent = '';
    if (!admin.value) { err.textContent = '관리자 비밀번호를 입력하세요.'; return; }
    if (pw1.value.length < 8) { err.textContent = '새 비밀번호는 8자 이상이어야 해요.'; return; }
    if (pw1.value !== pw2.value) { err.textContent = '새 비밀번호 두 칸이 서로 달라요.'; return; }
    save.disabled = true;
    // 관리자 로그인은 이 작업에만 쓰고 저장하지 않는다
    const temp = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'grabon-calendar-admin' } });
    try {
      const login = await temp.auth.signInWithPassword({ email: ADMIN_EMAIL, password: admin.value });
      if (login.error) { err.textContent = '관리자 비밀번호가 맞지 않아요.'; return; }
      const res = await temp.functions.invoke('cal-password', { body: { password: pw1.value } });
      await temp.auth.signOut({ scope: 'local' });
      if (res.error) { err.textContent = '저장하지 못했어요. 다른 비밀번호로 다시 해보세요.'; return; }
      admin.value = pw1.value = pw2.value = '';
      history.back();
      toast('공용 비밀번호를 저장했어요');
    } catch { err.textContent = '연결에 실패했어요. 잠시 후 다시 해보세요.'; }
    finally { save.disabled = false; }
  } }, '저장');
  openSheet({ title: '공용 비밀번호 설정', body: [admin, pw1, pw2].map((x) => h('div', { class: 'field' }, x)).concat(err, save) });
}

// ---------- 실시간 ----------
let reloadTimer;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(async () => {
    await load();
    const top = stack.at(-1);
    if (!top) return;
    if (top.drawComments) top.drawComments();
    else if (!top.el.querySelector('input,textarea')) top.refresh?.();
  }, 400);
}
async function checkUpdate() {
  try {
    const v = (await (await fetch('version.json', { cache: 'no-store' })).json()).version;
    if (v !== VERSION && !stack.length && store.get('reloadedFor') !== v) { store.set('reloadedFor', v); location.reload(); }
  } catch { /* 오프라인 */ }
}

function openFromUrl(url) {
  const id = new URL(url, location.href).searchParams.get('e');
  if (id && /^[0-9a-f-]{36}$/i.test(id)) openEvent(id);
}

// ---------- 시작 ----------
let started = false;
async function start() {
  if (started) return;
  started = true;
  $('login').hidden = true; $('app').hidden = false;
  state.month = today().slice(0, 7);
  if (LOCK_VIEW) {
    const me = (await sb.rpc('cal_me').then((r) => r.data, () => null));
    RO = !!me && !me.can_write;
    document.documentElement.classList.toggle('ro', RO);
    if (RO && !$('roTag')) $('app').append(h('span', { id: 'roTag' }, '보기 전용'));
  }
  render();
  await load();
  sb.channel('cal')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_events' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_comments' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_labels' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_sheets' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_marks' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_slots' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_roster' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_kids' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_passes' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_jr_holds' }, scheduleReload)
    .subscribe();
  const deep = location.href;
  history.replaceState({ depth: 0 }, '', location.pathname + (PC || PC_WIN ? '?host=pc' : ''));
  openFromUrl(deep);
  if (!PC && !PC_WIN) currentSub().then((s) => s && savePush(s)).catch(() => {});
}

let byPassword = false;
$('loginModeBtn').onclick = () => {
  byPassword = !byPassword;
  $('loginCode').hidden = byPassword; $('loginPw').hidden = !byPassword;
  $('loginHelp').textContent = byPassword ? '공용 비밀번호와 내 이름을 입력하세요.' : '내 이름과 직원코드를 입력하세요.';
  $('loginModeBtn').textContent = byPassword ? '직원코드로 로그인' : '공용 비밀번호로 로그인';
  $('loginErr').textContent = '';
};
const CODE_ERRORS = {
  name_mismatch: '직원코드와 이름이 맞지 않아요.', locked: '여러 번 틀려서 잠겼어요. 5분 뒤에 다시 해보세요.',
  slow_down: '시도가 너무 많아요. 10분 뒤에 다시 해보세요.',
};
/** 직원코드 + 이름 → 운동일지 앱과 같은 확인(gb_login) → 직원이면 타임트리 로그인을 받아 온다 */
async function codeLogin(code, name) {
  const { data, error } = await sb.rpc('gb_login', { p_num: code, p_name: name, p_pin: '' });
  if (error && !/bad_credentials|name_mismatch|inactive/.test(error.message)) { $('loginErr').textContent = '연결에 실패했어요. 잠시 후 다시 해보세요.'; return; }
  if (error || !data?.staff || !data.token) { $('loginErr').textContent = CODE_ERRORS[data?.error || error?.message] || '직원코드와 이름을 확인하세요.'; return; }
  localStorage.setItem('cal.staffTok', data.token);
  const r = await staffLogin(true);
  if (!r?.ok || !r.access_token) { $('loginErr').textContent = '로그인하지 못했어요. 잠시 후 다시 해보세요.'; return; }
  const set = await sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
  if (set.error) { $('loginErr').textContent = '로그인하지 못했어요. 잠시 후 다시 해보세요.'; return; }
  store.set('viaStaff', true); store.set('name', r.name);
  $('loginCode').value = '';
  state.staff = true; state.name = r.name;
  start();
}

// 관리자 로그인: 아이디 admin + 관리자 비밀번호 → 모든 권한
let asAdmin = false;
$('adminBtn').onclick = () => {
  asAdmin = !asAdmin;
  $('loginName').hidden = asAdmin; $('loginName').required = !asAdmin; $('loginModeBtn').hidden = asAdmin; $('setPwBtn').hidden = asAdmin;
  $('loginCode').hidden = asAdmin || byPassword; $('loginPw').hidden = !asAdmin && !byPassword;
  $('loginPw').placeholder = asAdmin ? '관리자(admin) 비밀번호' : '공용 비밀번호'; $('loginPw').value = '';
  $('loginHelp').textContent = asAdmin ? '관리자 비밀번호를 입력하세요.' : byPassword ? '공용 비밀번호와 내 이름을 입력하세요.' : '내 이름과 직원코드를 입력하세요.';
  $('adminBtn').textContent = asAdmin ? '직원 로그인으로 돌아가기' : '관리자 로그인';
  $('loginErr').textContent = '';
};

$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  if (asAdmin) {
    const { error } = await sb.auth.signInWithPassword({ email: ADMIN_EMAIL, password: $('loginPw').value });
    if (error) { $('loginErr').textContent = '비밀번호를 확인하세요.'; return; }
    $('loginPw').value = '';
    store.set('viaStaff', false);
    state.staff = true; state.name = '관리자';
    start();
    return;
  }
  const name = $('loginName').value.trim();
  if (!name) { $('loginErr').textContent = '이름을 입력하세요.'; return; }
  $('loginErr').textContent = '';
  if (!byPassword) {
    const code = $('loginCode').value.trim();
    if (!code) { $('loginErr').textContent = '직원코드를 입력하세요.'; return; }
    await codeLogin(code, name);
    return;
  }
  const { error } = await sb.auth.signInWithPassword({ email: SHARED_EMAIL, password: $('loginPw').value });
  if (error) { $('loginErr').textContent = '비밀번호를 확인하세요.'; return; }
  $('loginPw').value = '';
  state.name = name; store.set('name', name);
  start();
};
$('setPwBtn').onclick = openPasswordSetup;
$('prevBtn').onclick = () => goMonth(addMonths(state.month, -1));
$('nextBtn').onclick = () => goMonth(addMonths(state.month, 1));
$('todayBtn').onclick = () => goMonth(today().slice(0, 7));
$('titleBtn').onclick = () => { const p = $('monthPick'); p.value = state.month; try { p.showPicker(); } catch { p.focus(); } };
$('monthPick').onchange = (e) => e.target.value && goMonth(e.target.value);
$('addBtn').onclick = () => openForm(null, state.month === today().slice(0, 7) ? today() : state.month + '-01');
$('searchBtn').onclick = openSearch;
$('menuBtn').onclick = openMenu;
applyView();
// 운동일지 앱 안에서 위쪽이 잘리면 ☰ 도 안 보이므로, 설정으로 가는 작은 버튼을 따로 둔다
if (EMBED) document.body.append(h('button', { id: 'viewBtn', 'aria-label': '화면 설정', onclick: openMenu }, '⚙'));
initDrag();
$('attBtn').onclick = () => openJunior(); // 주니어 출석 (사진 출석부는 그 안의 [사진] 탭)
// 코치 앱에서 온전한 화면으로 넘어온 경우: 맨 위에 돌아가기 버튼
const FROM_COACH = !EMBED && (() => { try { if (new URLSearchParams(location.search).get('from') === 'coach') sessionStorage.setItem('fromCoach', '1'); return sessionStorage.getItem('fromCoach') === '1'; } catch { return false; } })();
if (FROM_COACH) {
  $('attBtn').textContent = '📋 주니어';
  $('attBtn').before(h('button', { class: 'pill', id: 'coachBtn', onclick: () => { location.href = '/grabon-diary/'; } }, '‹ 코치'));
}

let touch = null;
// 달 넘기기: 손가락으로 밀거나 마우스로 누른 채 좌우로 끌기
$('grid').addEventListener('pointerdown', (e) => (touch = e.isPrimary && e.button <= 0 ? [e.clientX, e.clientY] : null));
window.addEventListener('pointercancel', () => (touch = null));
window.addEventListener('pointerup', (e) => {
  if (!touch || drag?.on || swallowClick) { touch = null; return; }
  const dx = e.clientX - touch[0], dy = e.clientY - touch[1];
  touch = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    swallowClick = true; // 끈 뒤의 클릭으로 날짜가 열리지 않게
    goMonth(addMonths(state.month, dx < 0 ? 1 : -1));
  }
});
// 두 손가락(엄지·검지)으로 벌리면 일정 글씨가 커지고, 모으면 작아진다. 설정의 "일정 글씨 크기"와 같은 값
let pinch = null;
const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$('grid').addEventListener('touchstart', (e) => {
  if (e.touches.length !== 2) return;
  stopDrag(); touch = null;
  pinch = { d: spread(e.touches) || 1, zoom: VIEW.zoom };
}, { passive: true });
$('grid').addEventListener('touchmove', (e) => {
  if (!pinch || e.touches.length < 2) return;
  const z = Math.max(60, Math.min(160, Math.round((pinch.zoom * spread(e.touches)) / pinch.d / 5) * 5));
  if (z === VIEW.zoom) return;
  VIEW.zoom = z;
  const root = document.documentElement; // 벌리는 동안은 글씨만 바로 바꾸고, 손을 떼면 다시 배치한다
  root.style.setProperty('--zoom', String(z / 100));
  root.style.setProperty('--bar', barH() + 'px');
  toast('일정 글씨 ' + z + '%');
}, { passive: true });
const endPinch = (e) => {
  if (!pinch || e.touches.length >= 2) return;
  const changed = pinch.zoom !== VIEW.zoom;
  pinch = null; touch = null; swallowClick = true;
  if (changed) { store.set('zoom', VIEW.zoom); render(); }
};
$('grid').addEventListener('touchend', endPinch);
$('grid').addEventListener('touchcancel', endPinch);
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state.month && render(), 150); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && started) { checkUpdate(); scheduleReload(); recheckStaff(); } });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'open' && started) openFromUrl(e.data.url); });
}
let leaving = false;
let staffCheckedAt = Date.now();
/** 직원코드로 들어온 기기: 운동일지 앱에서 로그아웃했거나 직원에서 빠졌으면 여기서도 로그아웃 */
async function recheckStaff() {
  if (PC || PC_WIN || !store.get('viaStaff', false)) return;
  if (gbToken() && Date.now() - staffCheckedAt < 30 * 60000) return;
  staffCheckedAt = Date.now();
  const r = await staffLogin(false);
  if (r && r.ok === false) {
    leaving = true;
    store.set('viaStaff', false);
    await sb.auth.signOut({ scope: 'local' });
    location.reload();
  }
}
// 공용 계정 로그인이 끊기면(비밀번호 교체 등) 직원은 운동일지 로그인으로 바로 다시 들어온다
sb.auth.onAuthStateChange((event) => {
  if (!PC && event === 'SIGNED_OUT' && started && !leaving && gbToken()) { leaving = true; location.reload(); }
});

/** PC 프로그램 안: 지금 로그인한 아이디를 알리고(PC 가 같으면 새 로그인을 만들지 않는다), 넘겨 받은 로그인으로 시작한다 */
const pcLogin = (session) => { const id = String(session?.user?.email || '').split('@')[0]; return id === 'admin' || id === 'staff' ? id : null; };
const pcReady = (login) => window.parent.postMessage({ type: 'grabon-ready', login }, '*');
const pcStart = (login) => { state.staff = true; state.name = login === 'admin' ? '관리자' : '센터 PC'; start(); };
let pcLost = false; // 로그인이 만료돼 다시 받아야 함
async function bootPc() {
  window.addEventListener('message', async (e) => {
    if (e.source !== window.parent || !PC_ORIGINS.includes(e.origin)) return;
    if (e.data?.type === 'grabon-signout') { leaving = true; await sb.auth.signOut({ scope: 'local' }); location.reload(); return; }
    if (e.data?.type !== 'grabon-handoff') return;
    const set = await sb.auth.setSession({ access_token: e.data.access_token, refresh_token: e.data.refresh_token });
    const me = set.error ? null : (await sb.rpc('cal_me')).data;
    if (!me?.can_read) { toast('타임트리를 열 권한이 없어요'); return; }
    if (started) { location.reload(); return; } // 다른 아이디로 바뀌었거나 다시 받은 로그인: 새로 시작
    pcStart(e.data.login);
  });
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && started && !leaving && !pcLost) { pcLost = true; pcReady(null); }
  });
  const { data } = await sb.auth.getSession();
  const login = pcLogin(data.session);
  if (login) pcStart(login);
  pcReady(login);
}

/** # 뒤로 받은 로그인으로 시작 (PC 새 창: 관리자·확인된 직원 이름 / 내 하루: 대표) */
async function bootHandoff(hd) {
  const old = (await sb.auth.getSession()).data.session;
  if (old) { leaving = true; await sb.auth.signOut({ scope: 'local' }).catch(() => {}); leaving = false; } // 이 기기의 이전 로그인만 정리
  const set = await sb.auth.setSession({ access_token: hd.at, refresh_token: hd.rt });
  const me = set.error ? null : await sb.rpc('cal_me').then((r) => r.data, () => null);
  if (!me?.can_read) {
    $('login').hidden = false;
    $('loginErr').textContent = PC_WIN ? '로그인을 받지 못했어요. 회원관리 프로그램에서 [타임트리]를 다시 눌러 주세요.' : '로그인을 받지 못했어요. 다시 열어 주세요.';
    return;
  }
  const name = hd.name || (hd.login === 'admin' ? (HOST === 'life' ? '대표' : '관리자') : '센터 PC');
  store.set('viaStaff', false);
  store.set(PC_WIN ? 'pcName' : 'adminName', name);
  state.staff = true; state.name = name;
  start();
}

async function boot() {
  if (HANDOFF) { await bootHandoff(HANDOFF); return; }
  if (PC) { bootPc(); return; }
  const { data } = await sb.auth.getSession();
  if (PC_WIN) {
    // 창을 새로 고친 경우: 받아 둔 로그인 그대로. 없으면 프로그램에서 다시 열어야 한다
    if (data.session) { state.staff = true; state.name = store.get('pcName', '센터 PC'); start(); return; }
    $('login').hidden = false;
    $('loginErr').textContent = '회원관리 프로그램에서 [타임트리]를 다시 눌러 주세요.';
    return;
  }
  if (data.session?.user.email === ADMIN_EMAIL) { state.staff = true; state.name = store.get('adminName', '관리자'); start(); return; }
  let has = !!(data.session && data.session.user.email === SHARED_EMAIL);
  const viaStaff = store.get('viaStaff', false);
  const r = gbToken() || viaStaff ? await staffLogin(!has) : { ok: false };
  if (r && r.ok) {
    if (r.access_token) {
      const { error } = await sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
      if (!error) { has = true; store.set('viaStaff', true); }
    }
    if (has) {
      state.staff = true;
      state.name = r.name; store.set('name', r.name);
      start();
      return;
    }
  } else if (r && has && viaStaff) {
    // 운동일지 앱에서 로그아웃했거나 직원에서 빠짐 → 이 기기의 타임트리도 로그아웃
    store.set('viaStaff', false);
    await sb.auth.signOut({ scope: 'local' });
    has = false;
  }
  if (has && state.name) { state.staff = store.get('viaStaff', false); start(); return; }
  $('loginName').value = state.name;
  $('login').hidden = false;
  if (EMBED) $('loginErr').textContent = '직원은 운동일지 앱에 직원코드로 로그인하면 바로 열려요.';
}
boot();

// ---------- 아이폰: 키보드가 올라와도 창이 화면 안에 보이게 ----------
// ---------- 화면 고정: 손가락에 끌려 밀리거나 튕기거나 두 손가락으로 확대되지 않게. 목록처럼 스크롤되는 곳 안에서만 움직인다 ----------
(() => {
  let sx = 0, sy = 0;
  const canScroll = (el, dx, dy) => {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const st = getComputedStyle(el);
      if (Math.abs(dy) >= Math.abs(dx)) {
        if (/auto|scroll/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 1
          && ((dy > 0 && el.scrollTop > 0) || (dy < 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1))) return true;
      } else if (/auto|scroll/.test(st.overflowX) && el.scrollWidth > el.clientWidth + 1
        && ((dx > 0 && el.scrollLeft > 0) || (dx < 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1))) return true;
    }
    return false;
  };
  document.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) { if (e.cancelable) e.preventDefault(); return; }
    const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    sx = t.clientX; sy = t.clientY;
    const el = e.target;
    if (el === document.activeElement && /INPUT|TEXTAREA/.test(el.tagName)) return; // 글자 커서 옮기기
    if (e.cancelable && !canScroll(el, dx, dy)) e.preventDefault();
  }, { passive: false });
  for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('focusout', () => setTimeout(() => window.scrollTo(0, 0), 100)); // 키보드 닫힌 뒤 밀린 채로 남지 않게
})();

// 키보드가 올라오면 보이는 영역(visualViewport)만 줄어든다. 창을 그 영역에 맞추고, 누른 입력칸을 보이는 곳으로 올린다
(() => {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let last = '';
  const fit = () => {
    const key = Math.round(vv.height) + ':' + Math.round(vv.offsetTop);
    if (key === last) return;
    last = key;
    if (vv.height < 200) return;
    root.style.setProperty('--vvh', vv.height + 'px');
    root.style.setProperty('--vvt', vv.offsetTop + 'px');
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
  // 폰에서 글자를 쓰는 동안은 창을 화면 위에 붙이고 누른 칸을 맨 위로 올린다.
  // 키보드는 늘 아래에서 올라오므로, 키보드 높이를 못 알아내는 브라우저에서도 쓰는 글씨가 보인다
  const writes = (el) => el && el.closest && el.closest('.sheet')
    && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/checkbox|radio|file|date|time|month|button|range|color/.test(el.type)));
  const lift = (el) => {
    fit();
    const box = el.closest('.sheet-body');
    // 창 안쪽만 스크롤한다 (scrollIntoView 는 화면 전체까지 밀어 버린다)
    if (box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 36;
    window.scrollTo(0, 0);
  };
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!writes(el) || !matchMedia('(pointer: coarse)').matches) return;
    el.closest('.scrim').classList.add('typing');
    for (const ms of [60, 400]) setTimeout(() => { if (document.activeElement === el) lift(el); }, ms);
  });
  document.addEventListener('focusout', (e) => {
    const scrim = e.target.closest?.('.scrim');
    // 바로 내리면 누르려던 버튼이 움직여 버리므로 조금 기다린다
    if (scrim) setTimeout(() => { const a = document.activeElement; if (!(writes(a) && scrim.contains(a))) scrim.classList.remove('typing'); }, 300);
  });
})();
