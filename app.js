/* Daybook: private log. All words shown for categories, people and goals come from the signed-in
   person's own data. Keep personal labels out of this file: the repository is public. */
'use strict';
const URL_ = 'https://rwgprhluuakkdejfhsbv.supabase.co', KEY = 'sb_publishable_wrpKvCZPKIfewG65Ew5M6g_XDcg2cK-';
const db = (window.__mock || window.supabase).createClient(URL_, KEY);
const $ = s => document.querySelector(s), app = $('#app');
const TZ = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const S = { user: null, entries: [], open: [], timers: [], plans: [], films: [], pos: [], pics: {}, early: false, key: null, links: null, set: {}, tab: 'home', sheet: null, limit: 40, q: '' };
const LISTS = ['list_a', 'list_c', 'list_d', 'list_b', 'list_e', 'list_f', 'list_g', 'list_h'];
const label = k => S.set.labels?.[k] || { timer: 'Timer', me: 'Me', them: 'Them', count: 'Count', list_a: 'What', list_b: 'More detail', list_c: 'Extras', list_d: 'Where', list_e: 'Finish', list_f: 'Watched', list_g: 'Tags', list_h: 'Wearing', lockTab: 'Lock', by: 'Started by', film: 'Film night', health: 'Daybook Health' }[k] || k;

/* ---------- small helpers ---------- */
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter(x => x != null && x !== false).map(x => x.nodeType ? x : String(x)));
  return e;
}
const svg = (d, extra = '') => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${extra}</svg>`; return t.content.firstChild; };
/* new version check: index.html stamps the files with a build id; if the live one differs, reload once */
const BUILD = (document.currentScript?.src.match(/[?&]v=([\w.-]+)/) || [])[1];
function checkBuild() {
  if (!BUILD) return;
  fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { t = t.trim(); if (t && t !== BUILD && localStorage.getItem('reloadedFor') !== t) { localStorage.setItem('reloadedFor', t); location.reload(); } }).catch(() => {});
}
checkBuild(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkBuild(); });
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
/* "1 orgasm", "3 orgasms", "1 activity": a count with its plural label made singular when needed */
const nOf = (v, pl) => `${v.toLocaleString()} ${v === 1 ? pl.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : pl}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- time: every entry keeps the zone it happened in ---------- */
const FMT = {};
function parts(d, tz) {
  const o = {};
  for (const p of (FMT[tz] ||= new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })).formatToParts(d)) o[p.type] = p.value;
  return o;
}
const wall = (iso, tz) => { const p = parts(new Date(iso), tz); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
function fromWall(local, tz) {
  const want = Date.parse(local + ':00Z'); let t = want;
  for (let i = 0; i < 3; i++) t += want - Date.parse(wall(new Date(t).toISOString(), tz) + ':00Z');
  return new Date(t).toISOString();
}
const show = (iso, tz, o) => new Intl.DateTimeFormat('en-AU', { timeZone: tz, ...o }).format(new Date(iso));
const yearOf = e => +parts(new Date(e.started_at), e.tz).year;
function dur(ms) { const m = Math.max(0, Math.floor(ms / 6e4)); return { d: Math.floor(m / 1440), h: Math.floor(m % 1440 / 60), m: m % 60 }; }
const durText = ms => { const x = dur(ms); return x.d ? `${x.d}d${x.h ? ` ${x.h}h` : ''}` : x.h ? `${x.h}h${x.m ? ` ${x.m}m` : ''}` : `${x.m}m`; };

/* a break does not end a streak if it ends on the same calendar day or within 6.5 hours, whichever is later */
const dateIn = (x, tz) => wall(new Date(x).toISOString(), tz).slice(0, 10);
const keepUntil = (end, tz) => Math.max(+new Date(fromWall(addDay(dateIn(end, tz), 1) + 'T00:00', tz)), +new Date(end) + 6.5 * 36e5);
/* strict: a release also ends it, even when locked again in time */
function streaks(strict) {
  const out = []; let prev;
  for (const t of [...S.timers].sort((a, b) => a.started_at < b.started_at ? -1 : 1)) {
    const a = +new Date(t.started_at), b = t.ended_at ? +new Date(t.ended_at) : Date.now(), last = out.at(-1);
    const cut = strict && prev?.end_kind === 'release'; prev = t;
    if (last && !cut && a < keepUntil(last.b, t.tz)) { last.b = Math.max(last.b, b); last.open = !t.ended_at; } else out.push({ a, b, open: !t.ended_at });
  }
  return out;
}

/* locks joined the same way as streaks: a maintenance unlock (or any unlock relocked in time) stays inside one entry. Newest first. */
function lockGroups() {
  const out = [];
  for (const t of [...S.timers].sort((a, b) => a.started_at < b.started_at ? -1 : 1)) {
    const a = +new Date(t.started_at), b = t.ended_at ? +new Date(t.ended_at) : Date.now(), g = out.at(-1), last = g?.ts.at(-1);
    if (g && last.ended_at && a < keepUntil(last.ended_at, t.tz)) { g.gaps.push(a - +new Date(last.ended_at)); g.ts.push(t); g.on += b - a; g.b = Math.max(g.b, b); g.open = !t.ended_at; }
    else out.push({ ts: [t], gaps: [], a, b, on: b - a, open: !t.ended_at });
  }
  return out.reverse();
}
/* locked time so far in the current entry, maintenance gaps left out */
const lockedNow = () => { const g = lockGroups()[0]; return g?.open ? g.on + (Date.now() - g.b) : 0; };

/* ---------- data ---------- */
/* every row of a table, in pages: the server hands back at most 1,000 rows per request */
async function all(table, col = 'started_at', ascending = false) {
  const rows = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from(table).select('*').order(col, { ascending }).range(i, i + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
async function load() {
  const [e, t, s, k, pl, lb, po, sl] = await Promise.all([all('entries'), all('timers'), db.from('settings').select('data').maybeSingle(), db.from('keys').select('tz,created_at,used_at').maybeSingle(), db.from('plans').select('*').order('start_on', { ascending: false }), db.from('library').select('data').maybeSingle(), all('positions', 'ord', true).then(data => ({ data }), error => ({ error })), all('sleep', 'night', true).then(data => ({ data }), error => ({ error }))]);
  if (s.error) throw s.error;
  if (pl.error) throw pl.error;
  S.sleep = sl.error ? [] : sl.data || []; S.plans = pl.data; S.pos = po.error ? [] : po.data || []; signPics(S.pos);
  const lib = lb.data?.data || {};
  S.films = (lib.f || []).map(([title, mins, studio, seen, g, a, b]) => ({ title, mins, studio, seen: !!seen, genres: (g || '').split(',').filter(Boolean).map(x => lib.g?.[x] || x), stars: [...(a || '').split('|'), ...(b || '').split('|')].filter(Boolean) }));
  S.key = k.data || null;
  if (S.key && S.key.tz !== TZ()) db.from('keys').update({ tz: TZ() }).eq('user_id', S.user.id).then(() => {});
  /* started from the watch and not finished yet: kept out of the totals until saved */
  S.open = e.filter(x => x.state); S.entries = e.filter(x => !x.state); S.timers = t; S.set = s.data?.data || {};
}
async function saveSettings() {
  const { error } = await db.from('settings').upsert({ user_id: S.user.id, data: S.set });
  if (error) toast('Settings did not save. Check your connection.');
}
/* options ordered by how often they are used, most used first */
function options(k) {
  const n = new Map();
  for (const e of S.entries) for (const v of e[k] || []) n.set(v, (n.get(v) || 0) + (yearOf(e) >= new Date().getFullYear() - 1 ? 2 : 1));
  for (const v of S.set.extra?.[k] || []) if (!n.has(v)) n.set(v, 0);
  const hide = S.set.hide?.[k] || [];
  return [...n].filter(x => !hide.includes(x[0])).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

/* ---------- sign in ---------- */
function signIn(msg) {
  const err = h('p.err', { role: 'alert' }, msg || ''), em = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true, value: store.get('em') || '' }), pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
  let busy = false;
  const go = async create => {
    if (busy) return;
    if (!em.value || pw.value.length < (create ? 10 : 1)) { err.textContent = create ? 'Enter your email and a password of at least 10 characters.' : 'Enter your email and password.'; return; }
    busy = true; err.textContent = '';
    const c = { email: em.value.trim(), password: pw.value };
    const { data, error } = create ? await db.auth.signUp(c) : await db.auth.signInWithPassword(c);
    busy = false;
    if (error) {
      err.textContent = /not confirmed/i.test(error.message) ? 'Tap the link in the confirmation email first, then sign in.' : /invalid login/i.test(error.message) ? 'That email and password do not match.' : /database error|closed/i.test(error.message) ? 'This app already has its one account. Sign in instead.' : error.message;
      return;
    }
    store.set('em', c.email);
    if (create && !data.session) { err.textContent = 'Account made. Tap the link in the email (the page it opens may show an error, that is fine), then come back and sign in.'; return; }
    start();
  };
  const f = h('form', { onsubmit: e => { e.preventDefault(); go(false); } },
    h('label.f', null, h('span', null, 'Email'), em), h('label.f', null, h('span', null, 'Password'), pw), err,
    h('button.btn.main', { type: 'submit', style: 'margin-top:20px' }, 'Sign in'),
    h('button.link', { type: 'button', onclick: () => go(true), style: 'display:block;margin:10px auto' }, 'First time: create the account'));
  app.replaceChildren(h('main.page', { style: 'padding-top:18vh' }, h('h1', null, 'Daybook'), f));
}

/* ---------- screens ---------- */
function render() {
  if (!S.user) return;
  const y = window.scrollY;
  const page = S.tab === 'home' ? home() : S.tab === 'lock' ? lockPage() : S.tab === 'plan' ? planPage() : S.tab === 'trends' ? trendsPage() : S.tab === 'history' ? history_() : settings();
  const tab = (id, name, d, ex) => h('button', { onclick: () => { S.tab = id; render(); scrollTo(0, 0); }, 'aria-current': S.tab === id ? 'page' : null }, svg(d, ex), name);
  app.replaceChildren(page, h('nav.tabs', { 'aria-label': 'Main' }, h('div.bar4', null,
    tab('home', 'Today', 'M12 7.5V12l3 2', '<circle cx="12" cy="12" r="9"/>'),
    tab('lock', label('lockTab'), 'M8 11V8a4 4 0 0 1 8 0v3', '<rect x="5" y="11" width="14" height="10" rx="3"/>'),
    tab('plan', 'Plan', 'M4 10h16M8 3.5v3M16 3.5v3', '<rect x="4" y="5" width="16" height="15" rx="4"/>'),
    tab('trends', 'Trends', 'M4 16.5l5-5.5 4 3 7-7.5M15.5 6.5H20V11'),
    tab('history', 'History', 'M5 7h14M5 12h14M5 17h9')),
    h('button.add', { 'aria-label': 'Log', onclick: () => openEntry() }, svg('M12 5v14M5 12h14'))));
  scrollTo(0, y);
}

const TM = k => S.set.timer?.[k] ?? { release: 'Done', break: 'Break', kitLabel: 'Kit', kits: [], why: {} }[k];
const endText = t => t.end_kind ? [TM(t.end_kind), (t.end_why || []).join(', ')].filter(Boolean).join(': ') : '';
/* a target set earlier in the same streak still counts after a break */
/* time the keyholder has added during the current streak */
function addedNow() { const run = streaks().find(x => x.open); return run ? S.timers.filter(t => +new Date(t.started_at) >= run.a).flatMap(t => t.added || []) : []; }
const daysText = hrs => { const d = Math.floor(hrs / 24), hh = Math.round(hrs % 24); return [d && plural(d, 'day'), hh && plural(hh, 'hour')].filter(Boolean).join(' and ') || '0 hours'; };
function targetOf(open) {
  const run = streaks().find(x => x.open);
  return [...S.timers].filter(t => t.target_at && run && +new Date(t.started_at) >= run.a).sort((a, b) => a.started_at < b.started_at ? 1 : -1)[0]?.target_at || open.target_at;
}
/* ask once why it ended, also when it was stopped from the watch */
function endCard() {
  const t = S.timers.filter(x => x.ended_at).sort((a, b) => a.ended_at < b.ended_at ? 1 : -1)[0];
  if (!t || t.end_kind || t.ended_at < '2026-12-31T14:00') return null;
  return h('section.card.due', null, h('b', null, `${label('timer')} ended ${show(t.ended_at, t.tz, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`), h('div.dim', null, `After ${durText(new Date(t.ended_at) - new Date(t.started_at))}. What was it for?`),
    h('div.row', null, ['release', 'break'].map(k => h('button.btn', { onclick: () => openEnd(t, k) }, TM(k)))));
}
/* kind and reason, used when it ends and when editing */
function whyBox(v) {
  const box = h('div');
  const draw = () => {
    const k = v.end_kind, used = S.timers.filter(t => t.end_kind === k).flatMap(t => t.end_why || []), n = x => used.filter(y => y === x).length, opts = [...new Set([...(TM('why')?.[k] || []), ...used, ...v.end_why])].sort((a, b) => n(b) - n(a));
    box.replaceChildren(h('div.f', null, h('span', null, 'Why it ended'), h('div.seg', null, ['release', 'break'].map(x => h('button', { type: 'button', 'aria-pressed': String(k === x), onclick: () => { v.end_kind = k === x ? null : x; v.end_why = []; draw(); } }, TM(x))))),
      k ? h('div.f', null, h('span', null, k === 'release' ? 'What happened' : 'Reason'), h('div.chips', null, opts.map(x => h('button.chip', { type: 'button', 'aria-pressed': String(v.end_why.includes(x)), onclick: () => { v.end_why = v.end_why.includes(x) ? v.end_why.filter(y => y !== x) : [...v.end_why, x]; draw(); } }, x)),
        h('button.chip.new', { type: 'button', onclick: ev => { const i = h('input', { type: 'text', 'aria-label': 'New option', placeholder: 'Type it, then return', enterkeyhint: 'done', onkeydown: y => { if (y.key === 'Enter') { y.preventDefault(); i.blur(); } }, onblur: () => { const t = i.value.trim(); if (t) { const same = opts.find(z => z.toLowerCase() === t.toLowerCase()) || t; if (!v.end_why.includes(same)) v.end_why = [...v.end_why, same]; } draw(); } }); ev.currentTarget.replaceWith(i); i.focus(); } }, '+ New'))) : '');
  };
  draw(); return box;
}
function openEnd(t, kind) {
  const v = { end_kind: kind, end_why: [...(t.end_why || [])] }, err = h('p.err', { role: 'alert' });
  sheet(`Ended after ${durText(new Date(t.ended_at) - new Date(t.started_at))}`, [whyBox(v), err], async () => {
    if (!v.end_kind) return void (err.textContent = 'Pick one.');
    const { error } = await db.from('timers').update(v).eq('id', t.id);
    if (error) return void (err.textContent = 'Did not save. Check your connection and try again.');
    Object.assign(t, v); closeSheet(); render(); toast('Saved');
  });
}
function endStats() {
  const n = S.timers.filter(t => t.end_kind); if (!n.length) return null;
  return h('div', { style: 'margin-bottom:14px' }, ['release', 'break'].map(k => { const m = n.filter(t => t.end_kind === k), c = {}; m.forEach(t => (t.end_why || []).forEach(x => c[x] = (c[x] || 0) + 1)); return m.length ? h('div.past.wide', null, h('b', null, `${TM(k)}: ${m.length}`), h('span.dim', null, Object.entries(c).sort((a, b) => b[1] - a[1]).map(([x, y]) => `${x} ${y}`).join(', '))) : null; }));
}
function clockNode(ms) { const x = dur(ms); return h('div.clock' + (x.d ? '.long' : ''), { id: 'clock' }, x.d ? [x.d, h('small', null, 'd')] : null, x.h, h('small', null, 'h'), x.m, h('small', null, 'm')); }
/* Outer marks: one for each day of the cycle, longer on higher days. Dots: things planned. Inner line: this streak against the record. */
function dial(inner, frac, go) {
  const p = plan(), t = today(), n = p ? gap(p.start_on, t) : -1, len = p ? Math.max(gap(p.start_on, lastDay(p)) + 1, n + 1) : 60, C = 160, at = (deg, r) => [C + r * Math.sin(deg * Math.PI / 180), C - r * Math.cos(deg * Math.PI / 180)].map(x => x.toFixed(2)).join(' ');
  let o = '';
  for (let i = 0; i < len; i++) {
    const a = i * 360 / len, lv = p ? p.data.levels?.[i] || 1 : 1, r1 = 118 + (p ? 5 + lv * 5 : 6), now = i === n;
    o += `<path d="M${at(a, 118)}L${at(a, now ? 152 : r1)}" stroke="${now ? '#fff' : i < n || !p ? '#45454b' : '#ff4f7b'}" stroke-width="${p ? 5 : 2.5}" stroke-linecap="round"/>`;
  }
  /* dots at their day: amber = planned events, blue = asks, purple = themed days; grey once done or past. Tap one to open it. */
  const btns = [], hits = [], DOT = { plan: '#ffb545', ask: '#7fb2ff', day: '#c48bff' };
  if (p) {
    const all = [...(p.data.beats || []).map(b => ({ t: kind(b.kind).scored ? 'plan' : 'ask', date: b.date, done: !!b.result || b.date < t, name: kind(b.kind).label, icon: kind(b.kind).icon || '•', state: b.result ? resName(b.result) : b.date < t ? 'No result' : 'Coming up', open: () => beatView(p, b) })),
      ...Object.entries(S.set.days || {}).map(([d, nm]) => ({ t: 'day', date: d, done: d < t, name: nm, icon: '🎉', state: d < t ? 'Past' : 'Coming up', open: () => dayView(d, nm) }))];
    const byDay = {}; all.forEach(x => { const i = gap(p.start_on, x.date); if (i >= 0 && i < len) ((byDay[i] ||= {})[x.t] ||= []).push(x); });
    for (const [i, types] of Object.entries(byDay)) {
      /* one dot a day: planned events beat asks, asks beat themed days */
      const k = ['plan', 'ask', 'day'].find(k => types[k]), xs = types[k], every = ['plan', 'ask', 'day'].flatMap(k => types[k] || []), [cx, cy] = at(+i * 360 / len, 157).split(' ').map(Number), done = xs.every(x => x.done), x = xs.find(y => !y.done) || xs[0];
      const openDay = every.length > 1 ? () => dayAll(x.date, every) : x.open; hits.push({ i: +i, open: openDay });
      o += `<circle cx="${cx}" cy="${cy}" r="3.6" fill="${done ? '#5c5c63' : DOT[k]}"/>`;
      btns.push(h('button.ddot', { style: `left:${cx / 3.2}%;top:${cy / 3.2}%`, 'aria-label': `${every.map(y => y.name).join(' and ')}, ${showDay(x.date, { weekday: 'long', day: 'numeric', month: 'long' })}`, onclick: ev => { ev.stopPropagation(); openDay(); } }));
    }
  }
  const R = 102, L = 2 * Math.PI * R;
  o += `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#222226" stroke-width="4"/>` + (frac ? `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#46d3bd" stroke-width="4" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - Math.max(.004, Math.min(1, frac)))}" transform="rotate(-90 ${C} ${C})"/>` : '');
  const tp = document.createElement('template'); tp.innerHTML = `<svg viewBox="0 0 320 320" aria-hidden="true">${o}</svg>`;
  const near = ev => { const b = ev.currentTarget.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * 320 - 160, y = (ev.clientY - b.top) / b.height * 320 - 160; if (Math.hypot(x, y) < 96 || !hits.length) return;
    let a = Math.atan2(x, -y) * 180 / Math.PI; if (a < 0) a += 360; const di = a / 360 * len, dist = z => Math.min(Math.abs(z.i - di), len - Math.abs(z.i - di)), best = hits.reduce((m, z) => dist(z) < dist(m) ? z : m); if (dist(best) <= 1.5) best.open(); };
  return h('div.dial', { onclick: near }, tp.content.firstChild, h('div.face', null, inner), btns);
}
const dayLine = () => { const p = plan(); if (!p) return null; const n = gap(p.start_on, today()), lv = p.data.levels?.[n]; return `Day ${n + 1}${lv ? `, ${PL('level').toLowerCase()} ${lv} of 5` : ''}`; };
function timerCard(full) {
  const open = S.timers.find(t => !t.ended_at), st = streaks(), yr = new Date().getFullYear(), tm = x => show(x, TZ(), { hour: 'numeric', minute: '2-digit' });
  const hours = S.timers.filter(t => yearOf(t) === yr).reduce((n, t) => n + ((t.ended_at ? +new Date(t.ended_at) : Date.now()) - new Date(t.started_at)) / 36e5, 0);
  const last = S.timers[0], by = last?.ended_at && last.end_kind === 'break' ? keepUntil(last.ended_at, last.tz) : 0, brk = Date.now() < by;
  const go = full ? null : 'lock';
  if (!open) return h('section.timer.hero', null, full ? lockArt(null, last) : dial([h('div.n.off', null, `${label('timer')}: off`), h('div.clock', null, dayLine() ? dayLine().split(',')[0] : 'Ready'), dayLine()?.includes(',') ? h('div.u', null, dayLine().split(', ')[1].replace(/^./, x => x.toUpperCase())) : null], 0, go),
    h('p.said', null, brk ? `${endText(last)}, since ${tm(last.ended_at)}. Start again ${wall(new Date(by).toISOString(), last.tz).endsWith('T00:00') ? 'before midnight' : `by ${tm(by)}`} to keep the streak.` : last ? `Last one ended ${show(last.ended_at, last.tz, { day: 'numeric', month: 'long', year: 'numeric' })}. ${Math.round(hours).toLocaleString()}h in ${yr}.` : 'Nothing recorded yet.'),
    full ? h('div.acts', null, h('button.btn', { onclick: () => openTimer({}) }, 'Add past'), h('button.btn.go', { onclick: startTimer }, 'Start')) : null);
  const s = st.find(x => x.open) || { a: +new Date(open.started_at), b: Date.now() }, run = Date.now() - s.a, d1 = x => (x / 864e5).toFixed(1);
  const free = streaks(true).find(x => x.open), split = free && free.a > s.a;
  const rec = Math.max(0, ...st.filter(x => !x.open).map(x => x.b - x.a)), tg = targetOf(open), tl = tg && new Date(tg) - Date.now();
  return h('section.timer.hero', null, full ? lockArt(open, null, { run, rec, tg }) : dial([h('div.n', null, label('timer')), clockNode(lockedNow()), h('div.u', null, dayLine() || '')], run / (rec || run), go),
    h('p.said', null, tg ? [h('b', null, tl > 0 ? `${durText(tl)} to go. ` : 'Target reached. '), `Target ${show(tg, open.tz, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. `] : null,
      (() => { const g = lockGroups()[0], t0 = g?.open ? g.ts[0] : open; return `Since ${show(t0.started_at, t0.tz, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}${g?.ts.length > 1 ? `, ${durText(sum(g.gaps))} off for ${plural(g.ts.length - 1, 'unlock')}` : ''}. `; })(), addedNow().length ? h('b', null, `${open.holder || TM('holder') || label('them')} has added ${daysText(sum(addedNow().map(a => a.hours)))}. `) : null, run >= rec ? `Longest streak ever, ${d1(run)} days.` : `Streak ${d1(run)} days, record ${d1(rec)}.`, split ? ` ${d1(Date.now() - free.a)} days since the last ${TM('release').toLowerCase()}.` : null),
    full ? [h('div.acts', null, h('button.btn', { onclick: () => openTimer(open) }, 'Edit'), h('button.btn.go', { onclick: () => stopTimer(open) }, 'Stop')),
    h('button.btn.addt', { onclick: () => openAdd(open) }, '+ Add time')] : null);
}
/* what an emoji on the dial stands for */
function beatView(p, b) {
  const k = kind(b.kind), res = b.result ? `${({ win: '✅', first: '💫', miss: '❌', clash: '⚠️', done: '✅' })[b.result] || ''} ${resName ? resName(b.result) : b.result}` : b.date < today() ? 'No result yet' : 'Coming up';
  sheet(`${k.icon || ''} ${k.label}`.trim(), [h('p.dim', { style: 'margin:-14px 4px 18px' }, showDay(b.date, { weekday: 'long', day: 'numeric', month: 'long' })),
    h('div.list', null, [k.about ? h('div.kv', null, h('span.dim', null, 'What it is'), h('span', null, k.about)) : null, b.note ? h('div.kv', null, h('span.dim', null, 'Note'), h('span', null, b.note)) : null, h('div.kv', null, h('span.dim', null, 'Result'), h('span', null, res))].filter(Boolean))],
    () => openBeat(p, b), closeSheet, 'Edit');
}
function dayAll(date, xs) {
  sheet(showDay(date, { weekday: 'long', day: 'numeric', month: 'long' }), [h('div.list', null, xs.map(x => h('button.nx', { onclick: () => x.open() }, h('span', null, x.icon), h('b', null, x.name), h('span.dim', null, x.state))))], closeSheet, closeSheet, 'Done');
}
function dayView(d, nm) {
  const g = gap(today(), d);
  const when = `${showDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}. ${g === 0 ? 'Today!' : g > 0 ? `In ${plural(g, 'day')}.` : `${plural(-g, 'day')} ago.`}`;
  const card = { kicker: g < 0 ? 'Remember this one?' : g === 0 ? 'Today' : 'Coming up', title: nm, body: g === 0 ? 'All day today.' : g > 0 ? `In ${plural(g, 'day')}.` : `${plural(-g, 'day')} ago.`, file: nm, date: d }, img = h('img.cardpv', { alt: `${nm}. ${when}` }); drawCard(card).then(cv => { img.src = cv.toDataURL('image/png'); });
  sheet(`🎉 ${nm}`, [img], async () => { await shareCard(card); closeSheet(); render(); }, closeSheet, `Send to ${label('them')}`);
}
/* ---------- the lock tab ---------- */
/* the lock tab's own picture: the streak as a bar against the record (and target) */
function lockArt(open, last, x = {}) {
  const D = 864e5, now = Date.now();
  const head = open ? [h('div.ln', null, label('timer')), clockNode(lockedNow())]
    : [h('div.ln.off', null, `Not ${label('timer').toLowerCase()}`), last?.ended_at ? [clockNode(now - new Date(last.ended_at)), h('div.dim.small', null, 'since the last one ended')] : null];
  let bar = null;
  if (open && x.run) {
    const span = Math.max(x.rec || 0, x.run, x.tg ? +new Date(x.tg) - (now - x.run) : 0) * 1.06, at = ms => `${Math.min(100, 100 * ms / span)}%`;
    bar = h('div.sbar', { role: 'img', 'aria-label': `Streak ${(x.run / D).toFixed(1)} days${x.rec ? `, record ${(x.rec / D).toFixed(1)} days` : ''}` },
      h('div.strk', null, h('i', { style: `width:${at(x.run)}` }), x.rec ? h('u.rec', { style: `left:${at(x.rec)}` }) : null, x.tg ? h('u.tgt', { style: `left:${at(+new Date(x.tg) - (now - x.run))}` }) : null),
      h('div.slab', null, h('span', null, `Streak ${(x.run / D).toFixed(1)}d`), x.tg ? h('span.t', null, 'Target') : null, x.rec ? h('span', null, `Record ${(x.rec / D).toFixed(1)}d`) : null));
  }
  return h('div.lart', null, h('div.lhead', null, head), bar);
}
/* ---------- sleep, sent each morning from Apple Health by a shortcut ---------- */
/* a night counts as locked when a lock covers the middle of the sleep */
const sleepMid = n => (+new Date(n.start_at) + +new Date(n.end_at)) / 2;
const lockedAt = ms => S.timers.some(t => +new Date(t.started_at) <= ms && (t.ended_at ? +new Date(t.ended_at) : Date.now()) >= ms);
const lockedNights = () => (S.sleep || []).filter(n => n.start_at && lockedAt(sleepMid(n)));
const hm = m => { if (m == null) return '–'; m = Math.round(m); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const avgOf = (xs, f) => { const v = xs.map(f).filter(x => x != null); return v.length ? sum(v) / v.length : null; };
function sleepBox() {
  const D = 864e5, now = Date.now(), all = (S.sleep || []).filter(n => n.start_at), first = all.reduce((m, n) => !m || n.night < m ? n.night : m, null);
  if (!all.length) return h('div.card', null, h('p.dim', { style: 'margin:0' }, 'No sleep yet. It arrives each morning once the Sleep shortcut is set up.'));
  const on = all.filter(n => lockedAt(sleepMid(n))), off = all.filter(n => !lockedAt(sleepMid(n))), st = streaks(), run = st.find(x => x.open);
  const inStreak = n => { const m = sleepMid(n), x = st.find(y => y.a <= m && y.b >= m); return x ? Math.floor((m - x.a) / D) + 1 : 0; };
  const adds = S.timers.flatMap(t => t.added || []).map(a => +new Date(a.at)), afterAdd = n => adds.some(a => +new Date(n.start_at) > a && +new Date(n.start_at) - a < 30 * 36e5);
  const stat = (big, small, more) => h('div.tr', null, h('b', null, small), h('div.v', null, h('strong', null, big)), more ? h('div.dim.small', null, more) : null);
  const vs = (a, b, f, name, fmt = hm) => a.length >= 3 && b.length >= 3 ? `${name.replace(/^./, c => c.toUpperCase())}: ${fmt(avgOf(b, f))}.` : null;
  const staged = x => x.filter(n => n.deep != null), dr = n => n.deep != null ? n.deep + n.rem : null, early = on.filter(n => inStreak(n) <= 3), later = on.filter(n => inStreak(n) > 3), aft = on.filter(afterAdd), rest = on.filter(n => !afterAdd(n));
  const cur = run ? on.filter(n => sleepMid(n) >= run.a) : [], last = S.sleep.reduce((m, n) => !m || n.night > m.night ? n : m, null);
  return h('div.card.trs', null,
    on.length ? stat(hm(avgOf(on, n => n.asleep)), `Asleep, ${label('timer').toLowerCase()}`, `${plural(on.length, 'night')}. ${off.length ? `Not ${label('timer').toLowerCase()}: ${hm(avgOf(off, n => n.asleep))} over ${plural(off.length, 'night')}.` : ''}`) : stat(hm(avgOf(off, n => n.asleep)), 'Asleep', `${plural(off.length, 'night')}, none ${label('timer').toLowerCase()} yet.`),
    cur.length ? stat(hm(avgOf(cur, n => n.asleep)), 'This streak', `${plural(cur.length, 'night')} so far.`) : null,
    vs(staged(on), staged(off), dr, `not ${label('timer').toLowerCase()}`) ? stat(hm(avgOf(staged(on), dr)), `Deep and REM, ${label('timer').toLowerCase()}`, vs(staged(on), staged(off), dr, `not ${label('timer').toLowerCase()}`)) : null,
    vs(on, off, n => n.awake, `not ${label('timer').toLowerCase()}`) ? stat(hm(avgOf(on, n => n.awake)), `Awake in the night, ${label('timer').toLowerCase()}`, vs(on, off, n => n.awake, `not ${label('timer').toLowerCase()}`)) : null,
    vs(early, later, n => n.asleep, 'from night 4 on') ? stat(hm(avgOf(early, n => n.asleep)), 'First 3 nights of a streak', vs(early, later, n => n.asleep, 'from night 4 on')) : null,
    vs(aft, rest, n => n.asleep, `on other ${label('timer').toLowerCase()} nights`) ? stat(hm(avgOf(aft, n => n.asleep)), 'Night after time was added', vs(aft, rest, n => n.asleep, `on other ${label('timer').toLowerCase()} nights`)) : null,
    last ? h('p.dim.small', { style: 'margin:4px 0 0' }, `Every night since ${showDay(first, { day: 'numeric', month: 'short', year: 'numeric' })}. Last one in: ${showDay(last.night, { weekday: 'short', day: 'numeric', month: 'short' })}.`) : null);
}
function lockPage() {
  const now = Date.now(), y = new Date().getFullYear(), jan1 = startOf(jan(y)), H = 36e5, D = 864e5, st = streaks(), done = st.filter(x => !x.open), run = st.find(x => x.open);
  const open = S.timers.find(t => !t.ended_at), free = streaks(true).find(x => x.open), rec = Math.max(0, ...done.map(x => x.b - x.a));
  const d1 = ms => `${(ms / D).toFixed(1)} days`, pct = (a, b) => b ? `${Math.round(100 * a / b)}%` : '–';
  const yr = S.timers.filter(t => +new Date(t.ended_at || now) > jan1), hrsYear = timerHours(jan1, now), hrs30 = timerHours(now - 30 * D, now), hrs365 = timerHours(now - 365 * D, now);
  const ended = S.timers.filter(t => t.ended_at && +new Date(t.ended_at) > jan1), rel = ended.filter(t => t.end_kind === 'release'), brk = ended.filter(t => t.end_kind === 'break');
  const all = S.timers.flatMap(t => t.added || []), addYear = all.filter(a => +new Date(a.at) > jan1);
  /* gaps inside a streak are breaks; how long they last */
  const sorted = [...S.timers].filter(t => t.ended_at).sort((a, b) => a.started_at < b.started_at ? -1 : 1), gaps = [];
  sorted.forEach((t, i) => { const nx = S.timers.find(u => u.started_at > t.ended_at && +new Date(u.started_at) < keepUntil(t.ended_at, t.tz)); if (nx && +new Date(t.ended_at) > now - 365 * D) gaps.push(+new Date(nx.started_at) - new Date(t.ended_at)); });
  const avgStreak = ms => ms.length ? sum(ms) / ms.length : 0, last12 = done.filter(x => x.b > now - 365 * D).map(x => x.b - x.a), before = done.filter(x => x.b <= now - 365 * D).map(x => x.b - x.a);
  const stat = (big, small, more) => h('div.tr', null, h('b', null, small), h('div.v', null, h('strong', null, big)), more ? h('div.dim.small', null, more) : null);
  /* locked hours in each of the last 12 months */
  const months = [...Array(12)].map((_, i) => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - 11 + i); const a = +d, e = new Date(d); e.setMonth(e.getMonth() + 1); return { l: show(d.toISOString(), TZ(), { month: 'narrow' }), v: timerHours(a, Math.min(+e, now)), max: (Math.min(+e, now) - a) / H }; });
  const top = Math.max(1, ...months.map(m => m.max));
  const bars = h('div.mbars', { role: 'img', 'aria-label': 'Locked hours in each of the last 12 months' }, months.map(m => h('div.mb', null, h('div.mbt', null, h('i', { style: `height:${100 * m.max / top}%` }, h('u', { style: `height:${m.max ? 100 * m.v / m.max : 0}%` }))), h('span', null, m.l))));
  const topN = [...done, ...(run ? [run] : [])].sort((a, b) => (b.b - b.a) - (a.b - a.a)).slice(0, 5);
  return h('main.page', null, h('div.top', null, h('h1', null, label('lockTab'))),
    timerCard(true),
    h('h2', null, 'This streak'), h('div.card.trs', null,
      run ? [stat(d1(now - run.a), 'Length', rec ? `${pct(now - run.a, rec)} of your record, ${d1(rec)}.` : null), free && free.a > run.a ? stat(d1(now - free.a), `Since the last ${TM('release').toLowerCase()}`) : null,
        stat(daysText(sum(addedNow().map(a => a.hours))), `Added by ${open?.holder || TM('holder') || label('them')}`, `${plural(addedNow().length, 'time')} this streak.`)]
        : h('p.dim', { style: 'margin:0' }, `Not ${label('timer').toLowerCase()} right now.`)),
    h('h2', null, String(y)), h('div.card.trs', null,
      stat(`${Math.round(hrsYear).toLocaleString()}h`, `${label('timer')} hours`, `${pct(hrsYear, (now - jan1) / H)} of the year so far.`),
      stat(`${pct(hrs30, 30 * 24)}`, 'Last 30 days', `${Math.round(hrs30)}h ${label('timer').toLowerCase()}.`),
      stat(String(rel.length), `${TM('release') || 'Release'}s`, brk.length ? `And ${plural(brk.length, 'break')}.` : null),
      stat(daysText(sum(addYear.map(a => a.hours))), 'Time added', `${plural(addYear.length, 'time')} this year, ${daysText(sum(all.map(a => a.hours)))} in all.`)),
    h('h2', null, 'Last 12 months'), h('div.card', null, bars, h('p.dim.small', { style: 'margin:10px 0 0' }, `${Math.round(hrs365).toLocaleString()} hours, ${pct(hrs365, 365 * 24)} of the time. Average streak ${last12.length ? d1(avgStreak(last12)) : '–'}${before.length ? `, against ${d1(avgStreak(before))} before that` : ''}.${gaps.length ? ` Breaks averaged ${durText(avgStreak(gaps))}.` : ''}`)),
    h('h2', null, 'Sleep'), sleepBox(),
    lockRecordsBox(),
    h('h2', null, 'Longest streaks'), h('div.list', null, topN.map((x, i) => h('div.past.wide', null, h('b', null, `${i + 1}. ${d1(x.b - x.a)}${x.open ? ' (now)' : ''}`), h('span.dim', null, show(new Date(x.a).toISOString(), TZ(), { day: 'numeric', month: 'short', year: 'numeric' }))))),
    endStats() ? [h('h2', null, 'How they ended'), h('div.list', null, endStats())] : null,
    h('h2', null, 'Recent'), h('div.list', null, lockGroups().slice(0, 8).map(lockRow)));
}
/* ---------- lock records: gold, silver, bronze. On a tie the earlier one keeps the place ---------- */
let lrCache = null;
function lockRecords() {
  const key = S.timers.map(t => t.id + (t.ended_at || '') + (t.added || []).length).join() + S.entries.length + Math.floor(Date.now() / 36e5);
  if (lrCache?.key === key) return lrCache.out;
  const gs = lockGroups(), c = label('count').toLowerCase(), them = label('them'), L = label('timer').toLowerCase(), D = 864e5, when = g => show(g.ts[0].started_at, g.ts[0].tz, { day: 'numeric', month: 'short', year: 'numeric' });
  const per = (name, step, fmt) => { if (!S.timers.length) return []; const first = Math.min(...S.timers.map(t => +new Date(t.started_at))), out = [];
    let d = step(dateIn(first, TZ()), 0); while (startOf(d) <= Date.now()) { const n = step(d, 1), v = timerHours(startOf(d), Math.min(startOf(n), Date.now())); if (v > 0) out.push({ v, t: startOf(d), end: Math.min(startOf(n), Date.now()), when: fmt(d) }); d = n; } return out; };
  const weeks = per('week', (d, n) => n ? addDay(d, 7) : sunday(d), d => `Week of ${showDay(d, { day: 'numeric', month: 'short', year: 'numeric' })}`);
  const months = per('month', (d, n) => n ? (d.slice(5, 7) === '12' ? `${+d.slice(0, 4) + 1}-01-01` : `${d.slice(0, 4)}-${String(+d.slice(5, 7) + 1).padStart(2, '0')}-01`) : d.slice(0, 8) + '01', d => showDay(d.slice(0, 8) + '15', { month: 'long', year: 'numeric' }));
  const years = per('year', (d, n) => n ? `${+d.slice(0, 4) + 1}-01-01` : d.slice(0, 4) + '-01-01', d => d.slice(0, 4));
  const inLock = g => S.entries.filter(e => +new Date(e.started_at) >= g.a && +new Date(e.started_at) <= g.b);
  const lockItems = f => gs.map(g => ({ v: f(g), t: g.a, end: g.b, when: when(g), g })).filter(x => x.v > 0);
  const hrs = v => `${Math.round(v).toLocaleString()}h`;
  const defs = [
    { k: 'long', m: 'Longest lock', sc: 'lock', n: `Longest time ${L}`, items: lockItems(g => g.on / 36e5), f: v => durText(v * 36e5), card: v => `${durText(v * 36e5)} ${L}` },
    { k: 'her', m: `${them}'s ${c}`, sc: 'One lock', n: `Most ${c} for ${them} in one lock`, items: lockItems(g => sum(inLock(g).map(e => e.count_b || 0))), f: v => nOf(v, c), card: v => `${nOf(v, c)} for ${them} while ${label('me')} stayed ${L}` },
    { k: 'add', m: 'Time added', sc: 'One lock', n: 'Most time added to one lock', items: lockItems(g => sum(g.ts.flatMap(t => (t.added || []).map(a => a.hours)))), f: v => durText(v * 36e5), card: v => `${daysText(v)} added to one lock` },
    { k: 'wk', m: `Hours ${L}`, sc: 'In a week', n: `Most hours ${L} in a week`, items: weeks, f: hrs, card: v => `${hrs(v)} ${L} in a week` },
    { k: 'mo', m: `Hours ${L}`, sc: 'In a month', n: `Most hours ${L} in a month`, items: months, f: hrs, card: v => `${hrs(v)} ${L} in a month` },
    { k: 'yr', m: `Hours ${L}`, sc: 'In a year', n: `Most hours ${L} in a year`, items: years, f: hrs, card: v => `${hrs(v)} ${L} in a year` }];
  const out = defs.map(r => { const top = podiumOf([...r.items].sort((a, b) => b.v - a.v || a.t - b.t)), g0 = top[0], before = g0 ? r.items.filter(x => x.t < g0.t) : [];
    return { ...r, top, prev: before.length ? Math.max(...before.map(x => x.v)) : null }; }).filter(r => r.top.length);
  lrCache = { key, out }; return out;
}
/* the award card for a lock record's first place */
function lockCard(r, fresh) {
  const x = r.top[0], val = r.f(x.v), m = val.match(/^([\d,]+) (.+)$/);
  return { kicker: fresh ? 'New record' : 'Record holder', title: ['wk', 'mo', 'yr'].includes(r.k) ? '' : x.when, file: 'Record', items: [{ place: 0, num: m ? m[1] : val, unit: m ? m[2] : '', metric: r.m, scope: r.k === 'yr' ? `In ${x.when}` : r.sc === 'lock' ? '' : r.sc, v: x.v, cmp: r.prev, cmpText: r.prev ? `Old best ${r.f(r.prev)}` : null }] };
}
function lockRecordView(r) {
  sheet(r.n, [h('div.list', null, r.top.map((x, i) => h('div.recrow', null, h('div', null, h('b', null, `${MEDAL[i]} ${r.f(x.v)}`)), h('div.dim.small', null, `${x.when}${!i && r.prev ? `. The old best was ${r.f(r.prev)}.` : ''}`),
    null))), h('button.btn.addt', { onclick: () => { closeSheet(); cardSheet(r.n, lockCard(r)); } }, 'Record card')], closeSheet, closeSheet, 'Done');
}
function lockRecordsBox() {
  const rs = lockRecords(); if (!rs.length) return null;
  return [h('h2', null, 'Records'), h('div.list', null, rs.map(r => h('button.item', { onclick: () => lockRecordView(r) }, h('div.d', null, '🥇'), h('div.t', null, r.f(r.top[0].v)),
    h('div.m', null, [r.n, r.top[0].when, ...r.top.slice(1).map((x, i) => `${MEDAL[i + 1]} ${r.f(x.v)}`)].join(' · ')))))];
}
/* one row per lock, however many maintenance unlocks it had */
function lockRow(g) {
  const t0 = g.ts[0], last = g.ts.at(-1), mid = g.ts.slice(0, -1), kinds = {};
  mid.forEach(t => { const k = t.end_kind === 'release' ? TM('release') || 'Release' : TM('break') || 'Maintenance'; kinds[k] = (kinds[k] || 0) + 1; });
  const unl = Object.entries(kinds).map(([k, n]) => `${n} ${k.toLowerCase()} unlock${n === 1 ? '' : 's'}`).join(', '), add = sum(g.ts.flatMap(t => (t.added || []).map(a => a.hours)));
  return h('button.item', { onclick: () => g.ts.length > 1 ? lockParts(g) : openTimer(t0) },
    h('div.d', null, show(t0.started_at, t0.tz, { day: 'numeric' }), h('span', null, show(t0.started_at, t0.tz, { month: 'short' }))),
    h('div.t', null, (() => { const p = lockRecords().flatMap(r => r.top.map((x, i) => x.g?.a === g.a ? i : 9)); const m = Math.min(9, ...p); return m < 3 ? MEDAL[m] + ' ' : ''; })(), durText(g.on) + (g.open ? ' so far' : '')),
    h('div.m', null, [show(t0.started_at, t0.tz, { hour: 'numeric', minute: '2-digit' }), unl ? `${unl} (${durText(sum(g.gaps))} off)` : null, last.ended_at ? endText(last) : null, add ? `+${daysText(add)} added` : null].filter(Boolean).join(' · ')));
}
function lockParts(g) {
  sheet(`${durText(g.on)} ${label('timer').toLowerCase()}`, [h('p.dim', { style: 'margin:-14px 4px 18px' }, `${plural(g.ts.length, 'part')}, with ${durText(sum(g.gaps))} unlocked in between. Tap one to change it.`),
    h('div.list', null, [...g.ts].reverse().map(t => h('button.item', { onclick: () => openTimer(t) },
      h('div.d', null, show(t.started_at, t.tz, { day: 'numeric' }), h('span', null, show(t.started_at, t.tz, { month: 'short' }))),
      h('div.t', null, durText((t.ended_at ? new Date(t.ended_at) : new Date()) - new Date(t.started_at)) + (t.ended_at ? '' : ' so far')),
      h('div.m', null, [show(t.started_at, t.tz, { hour: 'numeric', minute: '2-digit' }), endText(t)].filter(Boolean).join(' · ')))))], closeSheet, closeSheet, 'Done');
}
/* the keyholder adds time. With a target it moves the target; without one it is kept as a running total. */
function openAdd(open, idx) {
  const cur = idx != null ? open.added[idx] : null, v = cur ? { d: Math.floor(cur.hours / 24), h: Math.round(cur.hours % 24), why: [...(cur.why || [])] } : { d: 1, h: 0, why: [] }, note = h('textarea', { id: 'an', placeholder: 'Anything to remember about it' }), when = h('input', { type: 'datetime-local', id: 'aw', value: wall(cur?.at || new Date().toISOString(), open.tz) }), err = h('p.err', { role: 'alert' }), why = h('div.chips'), by = open.holder || TM('holder') || label('them');
  const step = (k, name, max) => { const n = h('b', { 'aria-live': 'polite' }, v[k]), set = d => { v[k] = Math.max(0, Math.min(max, v[k] + d)); n.textContent = v[k]; }; return h('div', null, h('span.lab', null, name), h('div.step', null, h('button', { type: 'button', 'aria-label': `Less, ${name}`, onclick: () => set(-1) }, '−'), n, h('button', { type: 'button', 'aria-label': `More, ${name}`, onclick: () => set(1) }, '+'))); };
  const opts = () => [...new Set([...(TM('addWhy') || ['Punishment', 'Tease', 'Just because']), ...v.why])];
  const wd = () => why.replaceChildren(...opts().map(x => h('button.chip', { type: 'button', 'aria-pressed': String(v.why.includes(x)), onclick: () => { v.why = v.why.includes(x) ? v.why.filter(y => y !== x) : [...v.why, x]; wd(); } }, x)),
    h('button.chip.new', { type: 'button', onclick: ev => { const i = h('input', { type: 'text', placeholder: 'Type it, then return', onkeydown: y => { if (y.key === 'Enter') { y.preventDefault(); i.blur(); } }, onblur: () => { const t = i.value.trim().slice(0, 40); if (t) { v.why = [...v.why, t]; const l = ((S.set.timer ||= {}).addWhy ||= [...opts().filter(x => x !== t)]); if (!l.includes(t)) { l.push(t); saveSettings(); } } wd(); } }); ev.currentTarget.replaceWith(i); i.focus(); } }, '+ New')); wd();
  const save = async list => { const tg = targetOf(open), diff = sum(list.map(a => a.hours)) - sum((open.added || []).map(a => a.hours));
    const row = { added: list }; if (tg) row.target_at = new Date(+new Date(tg) + diff * 36e5).toISOString();
    const { error } = await db.from('timers').update(row).eq('id', open.id); if (error) { toast('Did not save. Check your connection.'); return false; }
    Object.assign(open, row); return true; };
  note.value = cur?.note || '';
  const past = cur ? [] : (open.added || []).map((a, i) => h('button.kv', { style: 'width:100%;text-align:left', 'aria-label': `Edit the time added ${show(a.at, open.tz, { day: 'numeric', month: 'long' })}`, onclick: () => openAdd(open, i) }, h('span.dim', null, show(a.at, open.tz, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })), h('span', null, `+${daysText(a.hours)}${a.why?.length ? `, ${a.why.join(', ')}` : ''}`, a.note ? h('span.dim', { style: 'display:block;font-size:15px' }, a.note) : null)));
  sheet(cur ? 'Edit added time' : 'Add time', [h('p.dim', { style: 'margin:-14px 4px 18px' }, targetOf(open) ? (cur ? 'Changing it moves the target by the difference.' : 'Pushes the target back.') : `No target set, so this is kept as a running total of what ${by} adds.`),
    h('div.row', null, step('d', 'Days', 60), step('h', 'Hours', 23)), h('label.f', null, h('span', null, 'When'), when), h('div.f', null, h('span', null, 'Why (optional)'), why), h('label.f', null, h('span', null, 'Notes'), note), err,
    cur ? del(async () => { if (await save(open.added.filter((_, j) => j !== idx))) { closeSheet(); render(); toast('Removed'); } }) : null,
    past.length ? [h('h2', null, 'Added so far'), h('p.dim.small', { style: 'margin:-6px 4px 10px' }, 'Tap one to change it.'), h('div.list', null, past)] : null],
  async () => { const hours = v.d * 24 + v.h; if (!hours) return void (err.textContent = 'Add at least an hour.'); if (!when.value) return void (err.textContent = 'Add when it was added.');
    const at = fromWall(when.value, open.tz); if (+new Date(at) > Date.now() + 6e4) return void (err.textContent = 'That time is in the future.');
    const entry = { at, hours, by: cur?.by || by, ...(v.why.length ? { why: v.why } : {}), ...(note.value.trim() ? { note: note.value.trim().slice(0, 500) } : {}) }, list = [...(open.added || [])];
    if (cur) list[idx] = entry; else list.push(entry); list.sort((a, b) => a.at < b.at ? -1 : 1);
    if (await save(list)) { closeSheet(); render(); toast(cur ? 'Saved' : `Added ${daysText(hours)}`); } });
}
async function startTimer(ev) {
  ev.currentTarget.disabled = true;
  const { data, error } = await db.from('timers').insert({ started_at: new Date().toISOString(), tz: TZ() }).select().single();
  if (error) { toast('Could not start it. Check your connection.'); return render(); }
  S.timers.unshift(data); render(); toast('Started');
}
async function stopTimer(t) {
  const end = new Date().toISOString();
  const { error } = await db.from('timers').update({ ended_at: end }).eq('id', t.id);
  if (error) return toast('Could not stop it. Check your connection.');
  t.ended_at = end; render(); openEnd(t, null);
}

function openCard(e) {
  const run = e.state === 'running', at = show(e.started_at, e.tz, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return h('section.card.pend', null, h('div', null, h('b', null, run ? 'Running now' : 'Ready to finish'), h('div.dim', null, run ? `Started ${at}` : `${at}${e.minutes != null ? `, ${e.minutes} min` : '. Never stopped, so add the length.'}`)),
    run ? h('button.btn.go', { onclick: () => stopEntry(e) }, 'Stop') : h('button.btn.go', { onclick: () => openEntry(e) }, 'Add the details'));
}
async function stopEntry(e) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(e.started_at)) / 6e4));
  const { data, error } = await db.from('entries').update({ state: 'review', minutes: mins }).eq('id', e.id).select().single();
  if (error) return toast('Could not stop it. Check your connection.');
  Object.assign(e, data); render(); openEntry(e);
}

/* ---------- plan: a cycle of days with things planned on them. All names come from settings ---------- */
const PL = k => S.set.plan?.[k] || { quiet: 'Quiet days', quietIcon: '•', level: 'Level' }[k], RES = ['win', 'first', 'miss', 'clash'];
const resName = k => S.set.results?.[k] || { win: 'Landed', first: 'They got in first', miss: 'Missed', clash: 'Clash' }[k], resIcon = { win: '✅', first: '💃', miss: '❌', clash: '⤬' };
const kind = k => (S.set.kinds || []).find(x => x.key === k) || { key: k, label: k, icon: '•' };
const day0 = d => Date.parse(d + 'T00:00:00Z'), addDay = (d, n) => new Date(day0(d) + n * 864e5).toISOString().slice(0, 10), gap = (a, b) => Math.round((day0(b) - day0(a)) / 864e5);
const showDay = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => show(d + 'T12:00:00Z', 'UTC', o);
const today = () => wall(new Date().toISOString(), TZ()).slice(0, 10);
/* anything before 4 am belongs to the night before */
const nightOf = e => wall(new Date(+new Date(e.started_at) - 4 * 36e5).toISOString(), e.tz).slice(0, 10);
const plan = () => S.plans.find(p => p.start_on <= today());
const lastDay = p => p.data.next ? addDay(p.data.next, -1) : addDay(p.start_on, 27);
async function savePlan(p) {
  const { error } = await db.from('plans').update({ data: p.data, updated_at: new Date().toISOString() }).eq('id', p.id);
  if (error) toast('Did not save. Check your connection.');
  return !error;
}
/* what the log says about a planned thing */
function suggest(b) {
  const auto = kind(b.kind).auto, on = S.entries.filter(e => nightOf(e) === b.date).reverse();
  if (auto === 'film') { const e = on.find(x => x.film_night); return e && { result: 'win', e }; }
  const tagged = on.find(x => (x.nights || []).includes(b.kind));
  if (auto === 'by') { const e = on.find(x => x.started_by === label('me')) || on.find(x => x.started_by === label('them')); return e ? { result: e.started_by === label('me') ? 'win' : 'first', e } : tagged && { result: 'win', e: tagged }; }
  return tagged && { result: 'win', e: tagged };
}
function tally(p, assume) {
  if (p.data.results) return p.data.results;
  const t = {};
  for (const b of p.data.beats || []) if (kind(b.kind).scored) { const x = t[b.kind] ||= [0, 0, 0, 0], res = b.result || assume; if (res === 'win') { x[0]++; x[1]++; } else if (res === 'miss') x[1]++; else if (res === 'clash') x[2]++; else if (res === 'first') x[3]++; }
  return t;
}
/* two clean cycles in a row: one more. Each miss: one fewer, and at none it goes to the back of the pool.
   A cycle with a win and no misses brings the first one back. Clashes and "got in first" change nothing. */
function nextState(p, assume) {
  const st = p.data.state; if (!st) return null;
  const t = tally(p, assume), events = {}, pool = [...st.pool], out = [], v = Object.values(t), clean = v.some(x => x[0]) && !v.some(x => x[1] > x[0]);
  for (const [k, { n, s }] of Object.entries(st.events)) {
    const [w = 0, all = 0] = t[k] || [], miss = all - w;
    if (miss) { if (n - miss > 0) events[k] = { n: n - miss, s: 0 }; else out.push(k); }
    else if (w) events[k] = s + 1 >= 2 ? { n: n + 1, s: 0 } : { n, s: s + 1 };
    else events[k] = { n, s };
  }
  let back = null;
  if (clean && pool.length) { back = pool.shift(); events[back] = { n: 1, s: 0 }; }
  return { events, pool: [...pool, ...out], back, clean };
}
const icons = (p, d) => [...(p.data.beats || []).filter(b => b.date === d).map(b => kind(b.kind).icon + (b.result && b.result !== 'done' ? resIcon[b.result] : b.result ? '✓' : '')), p.data.quiet && d >= p.data.quiet[0] && d <= p.data.quiet[1] ? PL('quietIcon') : null].filter(Boolean).join(' ');
function planCard() {
  const p = plan(); if (!p) return null;
  const t = today(), up = (p.data.beats || []).filter(b => !b.result && b.date >= t).slice(0, 2), hol = Object.keys(S.set.days || {}).filter(d => d >= t && gap(t, d) <= 14).sort()[0];
  const when = d => { const g = gap(t, d); return g === 0 ? 'Today' : g === 1 ? 'Tomorrow' : g < 7 ? showDay(d, { weekday: 'long' }) : showDay(d); };
  const rows = [...up.map(b => [b.date, kind(b.kind).icon, kind(b.kind).label]), ...(hol ? [[hol, '🎉', S.set.days[hol]]] : [])].sort((a, b) => a[0] < b[0] ? -1 : 1);
  return rows.length ? h('button.plan', { onclick: () => { S.tab = 'plan'; render(); scrollTo(0, 0); } }, h('div.list', null, rows.map(([d, i, n]) => h('div.nx', null, h('span', null, i), h('b', null, n), h('span.dim', null, when(d)))))) : null;
}
async function setResult(p, b, result, entry) {
  const old = { ...b }; Object.assign(b, { result, entry: entry?.id });
  if (!await savePlan(p)) Object.assign(b, { result: old.result, entry: old.entry });
  render();
}
/* asks for a result once the day is here and the log has an answer, or the day has passed */
function dueCards() {
  const p = plan(); if (!p) return null;
  return (p.data.beats || []).filter(b => !b.result && (b.date < today() || (b.date === today() && (suggest(b) || !kind(b.kind).scored)))).map(b => {
    const k = kind(b.kind), s = suggest(b);
    return h('section.card.due', null, h('b', null, `${k.icon} ${k.label}, ${showDay(b.date)}`), b.note ? h('div.dim', null, b.note) : null,
      !k.scored ? h('div.row', null, h('button.btn.go', { onclick: () => setResult(p, b, 'done') }, 'Done'), h('button.btn', { onclick: () => openBeat(p, b) }, 'Change'))
      : s ? [h('div.dim', null, `${s.e.started_by || 'A session'}${s.e.started_by ? ' started one' : ''} at ${show(s.e.started_at, s.e.tz, { hour: 'numeric', minute: '2-digit' })}. Count it as "${resName(s.result)}"?`), h('div.row', null, h('button.btn.go', { onclick: () => setResult(p, b, s.result, s.e) }, 'Yes'), h('button.btn', { onclick: () => openBeat(p, b) }, 'Something else'))]
      : [h('div.dim', null, 'How did it go?'), h('div.res', null, RES.map(x => h('button.btn', { onclick: () => setResult(p, b, x) }, `${resIcon[x]} ${resName(x)}`))), h('button.link', { onclick: () => openBeat(p, b) }, 'It moved to another day')]);
  });
}
function openBeat(p, b) {
  const v = b ? { ...b } : { id: String(Date.now()), date: today() < p.start_on ? p.start_on : today(), kind: null, result: null }, err = h('p.err', { role: 'alert' });
  const on = h('input', { type: 'date', id: 'bd', value: v.date, onchange: e => { v.date = e.target.value; } }), nt = h('input', { type: 'text', id: 'bn', value: v.note || '' }), resBox = h('div'), kinds = h('div.chips');
  const draw = () => {
    kinds.replaceChildren(...(S.set.kinds || []).map(k => h('button.chip', { type: 'button', 'aria-pressed': String(v.kind === k.key), onclick: () => { v.kind = k.key; v.result = null; draw(); } }, `${k.icon} ${k.label}`)));
    const opts = kind(v.kind).scored ? RES.map(x => [x, `${resIcon[x]} ${resName(x)}`]) : [['done', '✓ Done']];
    resBox.replaceChildren(...(v.kind ? [kind(v.kind).about ? h('p.dim.small', null, kind(v.kind).about) : '', h('div.f', null, h('span', null, 'Result'), h('div.res', null, opts.map(([x, t]) => h('button.chip', { type: 'button', 'aria-pressed': String(v.result === x), onclick: () => { v.result = v.result === x ? null : x; draw(); } }, t))))] : []));
  };
  draw();
  sheet(b ? kind(b.kind).label : 'Add to the plan', [b ? null : kinds, h('label.f', null, h('span', null, 'Day'), on), resBox, h('label.f', null, h('span', null, 'Note'), nt), err,
    b ? del(async () => { const old = p.data.beats; p.data.beats = old.filter(x => x !== b); if (!await savePlan(p)) { p.data.beats = old; return; } closeSheet(); render(); }) : null], async () => {
    if (!v.kind) return void (err.textContent = 'Pick what it is.');
    if (!v.date || v.date < p.start_on) return void (err.textContent = `Pick a day from ${showDay(p.start_on)} on.`);
    v.note = nt.value.trim() || undefined;
    const old = p.data.beats || []; p.data.beats = [...old.filter(x => x !== b), v].sort((x, y) => x.date < y.date ? -1 : 1);
    if (!await savePlan(p)) { p.data.beats = old; return; }
    closeSheet(); render(); toast('Saved');
  });
}
function planPage() {
  const p = plan(), top = h('div.top', null, h('h1', null, 'Plan'), p ? h('button.link', { onclick: () => openBeat(p) }, '+ Add') : null);
  if (!p) return h('main.page', null, top, h('p.dim', null, 'No plan yet.'));
  const t = today(), n = gap(p.start_on, t), end = [lastDay(p), t].sort().at(-1), rows = [];
  for (let d = S.early || t > end ? p.start_on : t; d <= end; d = addDay(d, 1)) {
    const i = gap(p.start_on, d), lv = p.data.levels?.[i] || 0, bs = (p.data.beats || []).filter(b => b.date === d), q = p.data.quiet && d >= p.data.quiet[0] && d <= p.data.quiet[1];
    rows.push(h('div.day' + (d === t ? '.now' : ''), null, h('div.dd', null, h('b', null, showDay(d, { weekday: 'short', day: 'numeric' })), h('span', null, `Day ${i + 1}`)),
      h('div.lv', { role: 'img', 'aria-label': `${PL('level')} ${lv} of 5` }, [1, 2, 3, 4, 5].map(x => h('i' + (x <= lv ? '.f' : '')))),
      h('div.dx', null, bs.map(b => h('button.beat', { onclick: () => openBeat(p, b) }, `${kind(b.kind).icon} ${kind(b.kind).label}${b.result === 'done' ? ' ✓' : b.result ? ` ${resIcon[b.result]} ${resName(b.result)}` : ''}`)),
        S.set.days?.[d] ? h('div', null, `🎉 ${S.set.days[d]}`) : null, p.data.notes?.[d] ? h('div.dim.small', null, p.data.notes[d]) : null, q ? h('div.dim.small', null, `${PL('quietIcon')} ${PL('quiet')}`) : null)));
  }
  const left = (p.data.beats || []).some(b => kind(b.kind).scored && !b.result), ns = nextState(p, left ? 'win' : undefined), line = s => Object.entries(s.events).map(([k, x]) => `${kind(k).icon} ${kind(k).label} ${x.n}`).join(', ');
  const score = q => Object.entries(tally(q)).map(([k, [w, a, c, f]]) => `${kind(k).icon} ${[a ? `${w}/${a}` : null, c ? '⤬' : null, f ? '💃' : null].filter(Boolean).join(' ') || '–'}`).join('   ');
  const past = S.plans.filter(q => q.start_on < p.start_on);
  /* how often things happened by part of the cycle, over finished cycles inside the log */
  const first = S.entries.at(-1) && nightOf(S.entries.at(-1)), groups = [[1, 6], [7, 12], [13, 21], [22, 99]].map(([a, b]) => ({ a, b, days: 0, n: 0, them: 0 }));
  past.filter(q => first && q.start_on >= S.set.plan?.since || false).forEach(q => { const stop = S.plans[S.plans.indexOf(q) - 1].start_on, len = gap(q.start_on, stop); for (const g of groups) g.days += Math.max(0, Math.min(g.b, len) - g.a + 1); S.entries.forEach(e => { const i = gap(q.start_on, nightOf(e)) + 1; if (i >= 1 && i <= len) { const g = groups.find(x => i >= x.a && i <= x.b); g.n++; if (e.started_by === label('them')) g.them++; } }); });
  return h('main.page', null, top, h('section.card', null, h('b', null, `Day ${n + 1}`), h('div.dim', null, `Day 1 was ${showDay(p.start_on)}.${p.data.next ? ` Next one expected ${showDay(p.data.next)}.` : ''}`)),
    dueCards(),
    h('div.top', { style: 'margin:24px 0 6px' }, h('h2', { style: 'margin:0' }, 'This cycle'), t > p.start_on ? h('button.link', { onclick: () => { S.early = !S.early; render(); } }, S.early ? 'Hide earlier' : 'Show earlier') : null), h('div.list', null, rows),
    ns ? [h('h2', null, 'Next cycle'), h('div.card', null, h('div', null, left ? 'If the rest land: ' : '', line(ns) || 'Nothing carried over'), ns.back ? h('div.dim', null, `${kind(ns.back).label} comes back from the pool.`) : null, ns.pool.length ? h('div.dim', null, `Pool: ${ns.pool.map(k => kind(k).label).join(', ')}`) : null)] : null,
    h('h2', null, 'Results'), h('div.list', null, [p, ...past].filter(q => Object.keys(tally(q)).length).map(q => h('div.past', null, h('b', null, showDay(q.start_on, { month: 'short', day: 'numeric' })), h('span', null, score(q)), h('span.dim', null, q === p ? 'Now' : q.data.results ? (q.data.clean ? 'Clean' : '') : nextState(q)?.clean ? 'Clean' : '')))),
    groups[0].days ? [h('h2', null, 'When it happens'), h('div.list', null, groups.map(g => h('div.past', null, h('b', null, g.b === 99 ? `Day ${g.a}+` : `${g.a} to ${g.b}`), h('span', null, `${(g.n / g.days * 7).toFixed(1)} a week`), h('span.dim', null, `${g.n ? Math.round(100 * g.them / g.n) : 0}% ${label('them')}`)))), h('p.dim.small', null, `Sessions by day of the cycle, and how many ${label('them')} started. Finished cycles since ${showDay(S.set.plan.since, { month: 'long', year: 'numeric' })}.`)] : null);
}

function yearCard() {
  const yr = new Date().getFullYear(), n = S.entries.filter(e => yearOf(e) === yr).length, g = S.set.goals?.[yr] || {}, goal = g.goal, str = g.stretch;
  const target = goal && n >= goal && str ? str : goal, k = target ? Math.min(1, n / target) : 0;
  const day = Math.floor((Date.UTC(yr, new Date().getMonth(), new Date().getDate()) - Date.UTC(yr, 0, 1)) / 864e5) + 1, pace = target ? target * day / 365 : 0;
  const line = !target ? 'No goal set for this year.' : n >= goal ? (str && n < str ? `Goal closed. Stretch is ${str}.` : 'Closed.') : n >= pace ? (n - pace >= 1 ? `${Math.floor(n - pace)} ahead of pace.` : 'On pace.') : `${Math.ceil(pace - n)} behind pace.`;
  return h('section.card.year', null, h('div.big', null, h('b', null, n), h('span.dim', null, target ? (n > target ? `in ${yr}, goal was ${target}` : `of ${target} in ${yr}`) : `in ${yr}`)),
    target ? h('div.bar', { role: 'img', 'aria-label': `${n} of ${target}` }, h('i', { style: `width:${100 * k}%` }), n < target ? h('u', { style: `left:${Math.min(99.4, 100 * pace / target)}%` }) : null) : null, h('div.dim', null, line));
}
function item(e) {
  const where = e.place_name && e.place_name !== 'Home' ? e.place_name : null, unsent = !e.health_at;
  return h('button.item', { onclick: () => viewEntry(e) },
    h('div.d', null, show(e.started_at, e.tz, { day: 'numeric' }), h('span', null, show(e.started_at, e.tz, { month: 'short' }))),
    h('div.t', null, podium().of.has(e.id) ? h('span.recb', null, MEDAL[Math.min(...podium().of.get(e.id).map(x => x.place))] + ' ') : null, (e.list_a || []).join(', ') || 'Entry'),
    h('div.m', null, [show(e.started_at, e.tz, { weekday: 'short', hour: 'numeric', minute: '2-digit' }), e.minutes != null && `${e.minutes} min`, (e.list_b || []).join(', '), where, e.film].filter(Boolean).join(' · '), unsent ? h('span.tag', null, ' · Not in Health') : null));
}
function home() {
  return h('main.page', null, h('div.top', null, h('h1', null, show(Date.now(), TZ(), { weekday: 'long' }), h('small', null, show(Date.now(), TZ(), { day: 'numeric', month: 'long' }))), h('button.round', { 'aria-label': 'Settings', onclick: () => { S.tab = 'settings'; render(); scrollTo(0, 0); } }, svg('M4 8h10M18 8h2M4 16h2M10 16h10', '<circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>'))),
    !S.entries.length && !S.timers.length ? h('p.card', null, 'You are signed in. Your history has not been attached to this account yet.') : null,
    recordAlerts().map(recordAlert), featAlert(), S.open.map(openCard), endCard(), dueCards(), timerCard(), planCard(), featCard(), yearCard(), syncCard(),
    S.entries.length ? [h('h2', null, 'Latest'), h('div.list', null, S.entries.slice(0, 4).map(item))] : null);
}
function history_() {
  const box = h('div'), q = h('input', { type: 'search', id: 'q', placeholder: 'Search anything, like a place or film', value: S.q, 'aria-label': 'Search history', oninput: e => { S.q = e.target.value; S.limit = 40; fill(); } });
  const FILTERS = [['all', 'All sessions'], ['film', label('film')], ['porn', `With ${label('list_f').toLowerCase()}`], ['them', `${label('them')} started it`], ['me', `${label('me')} started it`], ['came', `${label('them')}: ${label('count').toLowerCase()}`], ['onlyThem', `Only ${label('them')} finished`], ['locked', `While ${label('timer').toLowerCase()}`]];
  const SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['long', 'Longest first'], ['short', 'Shortest first'], ['most', `Most ${label('count').toLowerCase()} for ${label('them')}`]];
  const pick = (id, name, list, key) => h('label.pick', null, h('span.dim.small', null, name), h('select', { id, 'aria-label': name, onchange: e => { S[key] = e.target.value; S.limit = 40; render(); } }, list.map(([v, t]) => { const o = h('option', { value: v }, t); if ((S[key] || list[0][0]) === v) o.selected = true; return o; })));
  const hf = (['all','film','porn','them','me','came','onlyThem','locked'].includes(S.hf) ? S.hf : 'all'), hs = S.hs || 'new';
  const keep = { all: () => true, film: e => e.film_night, porn: e => e.list_f?.length, them: e => e.started_by === label('them'), me: e => e.started_by === label('me'), came: e => e.count_b > 0, onlyThem: e => e.count_b > 0 && !e.count_a, locked: e => { const a = +new Date(e.started_at); return S.timers.some(t => +new Date(t.started_at) <= a && (t.ended_at ? +new Date(t.ended_at) : Date.now()) > a); } }[hf] || (() => true);
  const order = { new: (a, b) => a.started_at < b.started_at ? 1 : -1, old: (a, b) => a.started_at < b.started_at ? -1 : 1, long: (a, b) => (b.minutes ?? -1) - (a.minutes ?? -1), short: (a, b) => (a.minutes ?? 1e9) - (b.minutes ?? 1e9), most: (a, b) => (b.count_b || 0) - (a.count_b || 0) || (a.started_at < b.started_at ? 1 : -1) }[hs];
  const fill = () => {
    const w = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = S.entries.filter(keep).filter(e => { if (!w.length) return true; const t = [...LISTS.flatMap(k => e[k] || []), e.place_name, e.address, e.film, ...(filmOf(e.film) ? [...filmOf(e.film).genres, ...filmOf(e.film).stars] : []), e.notes, e.started_by, show(e.started_at, e.tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })].join(' ').toLowerCase(); return w.every(x => t.includes(x)); }).sort(order);
    const extra = hf === 'film' ? filmStats() : hf === 'porn' ? seenStats() : null; if (extra) extra.open = true;
    const out = [extra ? h('div.list', { style: 'margin-bottom:14px' }, extra) : null, h('p.dim', null, `${rows.length} of ${S.entries.length}`)].filter(Boolean); let last;
    const byMonth = hs === 'new' || hs === 'old'; if (!byMonth && rows.length) out.push(h('div.list'));
    for (const e of rows.slice(0, S.limit)) { if (byMonth) { const m = show(e.started_at, e.tz, { month: 'long', year: 'numeric' }); if (m !== last) out.push(h('h2', null, last = m), h('div.list')); } out.at(-1).append(item(e)); }
    if (rows.length > S.limit) out.push(h('button.btn', { style: 'margin-top:16px', onclick: () => { S.limit += 60; fill(); } }, 'Show more'));
    box.replaceChildren(...out);
  };
  fill();
  return h('main.page', null, h('div.top', null, h('h1', null, 'History')), q, h('div.row.picks', null, pick('hf', 'Filter', FILTERS, 'hf'), pick('hs', 'Sort', SORTS, 'hs')), box);
}
function settings() {
  const yr = new Date().getFullYear(), num = (y, k) => h('input', { type: 'number', inputmode: 'numeric', id: `${k}${y}`, value: S.set.goals?.[y]?.[k] ?? '', onchange: e => { ((S.set.goals ||= {})[y] ||= {})[k] = +e.target.value || null; saveSettings(); } });
  const years = [...new Set([yr, new Date().getMonth() === 11 ? yr + 1 : yr])], face = store.get('face');
  return h('main.page', null, h('div.top', null, h('h1', null, 'Settings'), h('button.round', { 'aria-label': 'Close settings', onclick: () => { S.tab = 'home'; render(); scrollTo(0, 0); } }, svg('M6 6l12 12M18 6L6 18'))),
    years.map(y => [h('h2', null, `${y} goal`), h('div.row', null, h('label', null, h('span.lab', null, 'Goal'), num(y, 'goal')), h('label', null, h('span.lab', null, 'Stretch'), num(y, 'stretch')))]),
    h('h2', null, 'Privacy'),
    window.PublicKeyCredential ? h('button.sw', { style: 'margin-top:0', 'aria-pressed': String(!!face), onclick: () => face ? (store.set('face', null), render()) : faceOn() }, 'Ask for Face ID when opened', h('i')) : null,
    h('p.dim.small', null, 'The screen is always covered when you switch apps.'),
    h('h2', null, 'Watch buttons'), watchBox(),
    h('h2', null, `${label('list_b')} pictures`), picsBox(),
    h('h2', null, `${label('them')}'s other partner`), partnerBox(),
    h('h2', null, 'Saved places'),
    (S.set.places || []).map((p, i) => h('div.top', { style: 'margin:0;gap:12px' }, h('div', null, p.name, h('div.dim.small', null, p.address || '', p.lat == null ? ' (spot not learned yet)' : '')), h('button.link', { onclick: () => { S.set.places.splice(i, 1); saveSettings(); render(); } }, 'Remove'))),
    h('h2', null, 'Your data'),
    h('button.btn', { onclick: exportAll }, 'Export everything'),
    h('button.btn.bad', { style: 'margin-top:10px', onclick: async () => { await db.auth.signOut(); store.set('face', null); store.set('draft', null); store.set('sent', null); Object.assign(S, { user: null, entries: [], open: [], timers: [], plans: [], films: [], pos: [], pics: {}, early: false, key: null, links: null, set: {}, tab: 'home' }); signIn(); } }, 'Sign out'));
}
/* the private key is made here, on the phone. Only its hash is saved, so it can be shown once. */
function watchBox() {
  const make = async () => {
    const raw = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))].map(x => x.toString(16).padStart(2, '0')).join('');
    const row = { user_id: S.user.id, hash, tz: TZ(), created_at: new Date().toISOString(), used_at: null }, { error } = await db.from('keys').upsert(row);
    if (error) return toast('Could not make the links. Check your connection.');
    S.key = row; S.links = w => `${URL_}/functions/v1/tap?do=${w}&k=${raw}`; render();
  };
  const copy = (w, name) => h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(S.links(w)); toast(`Copied the ${name} link`); } catch { toast('Could not copy it. Try again.'); } } }, `Copy ${name} link`);
  const sure = (text, fn) => { let armed; const b = h('button.link', { onclick: () => { if (armed) return fn(); armed = true; b.textContent = 'Old links stop working. Tap again.'; } }, text); return b; };
  if (S.links) return h('div', null, h('p.dim.small', { style: 'margin-top:0' }, 'Copy each link into its shortcut now. They are only shown until you close the app. Treat them like a password.'), h('div.row', null, copy('entry', 'session'), copy('timer', label('timer').toLowerCase())));
  if (S.key) return h('div', null, h('p.dim.small', { style: 'margin-top:0' }, S.key.used_at ? `On. Last used ${show(S.key.used_at, TZ(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'On. Not used yet.'),
    h('div.row', null, sure('Make new links', make), sure('Turn off', async () => { const { error } = await db.from('keys').delete().eq('user_id', S.user.id); if (error) return toast('Could not turn it off.'); S.key = null; render(); })));
  return h('div', null, h('p.dim.small', { style: 'margin-top:0' }, 'Start and stop from your watch with two private links. They can only start and stop, never read anything.'), h('button.btn', { onclick: make }, 'Set up watch buttons'));
}
async function exportAll() {
  const f = new File([JSON.stringify({ exported: new Date().toISOString(), entries: [...S.open, ...S.entries], timers: S.timers, plans: S.plans, positions: S.pos, settings: S.set }, null, 1)], 'daybook-export.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = h('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
}

/* ---------- sheets ---------- */
function sheet(title, body, onsave, close = closeSheet, done = 'Save') {
  S.sheet?.remove();
  const save = h('button.btn.main', { onclick: async () => { save.disabled = true; try { await onsave(); } finally { save.disabled = false; } } }, done);
  S.sheet = h('div.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div.page', null, h('div.top', null, h('h1', null, title), h('button.round', { 'aria-label': 'Cancel', onclick: close }, svg('M6 6l12 12M18 6L6 18'))), body), h('div.save', null, save));
  document.body.append(S.sheet); document.body.style.overflow = 'hidden';
}
function closeSheet() { S.sheet?.remove(); S.sheet = null; document.body.style.overflow = ''; }
/* two taps to delete, so nothing goes by accident */
const del = (fn) => { let armed; const b = h('button.btn.bad', { style: 'margin-top:28px', onclick: () => { if (armed) return fn(); armed = true; b.textContent = 'Tap again to delete for good'; setTimeout(() => { armed = false; b.textContent = 'Delete'; }, 4e3); } }, 'Delete'); return b; };

function openTimer(t) {
  const tz = t.tz || TZ(), a = h('input', { type: 'datetime-local', id: 'ta', value: t.started_at ? wall(t.started_at, tz) : '' }), b = h('input', { type: 'datetime-local', id: 'tb', value: t.ended_at ? wall(t.ended_at, tz) : '' }), tgI = h('input', { type: 'datetime-local', id: 'tt', value: t.target_at ? wall(t.target_at, tz) : '' }), v = { end_kind: t.end_kind || null, end_why: [...(t.end_why || [])] }, kits = [...new Set([...(TM('kits') || []), t.kit].filter(Boolean))], nt = h('textarea', { id: 'tn' }), err = h('p.err', { role: 'alert' });
  nt.value = t.notes || '';
  let kit = t.kit || TM('kits')?.[0] || null; const kitBox = h('div.chips'), kd = () => kitBox.replaceChildren(...kits.map(x => h('button.chip', { type: 'button', 'aria-pressed': String(x === kit), onclick: () => { kit = x; kd(); } }, x))); kd();
  sheet(t.id ? `Edit ${label('timer').toLowerCase()}` : 'Add a past one', [h('label.f', null, h('span', null, 'Started'), a), h('label.f', null, h('span', null, t.id && !t.ended_at ? 'Ended (leave empty if still going)' : 'Ended'), b), t.id && !t.ended_at ? h('label.f', null, h('span', null, 'Target or release date (optional)'), tgI) : whyBox(v), kits.length > 1 ? h('div.f', null, h('span', null, TM('kitLabel')), kitBox) : null, h('label.f', null, h('span', null, 'Notes'), nt), err,
    t.id ? del(async () => { const { error } = await db.from('timers').delete().eq('id', t.id); if (error) return toast('Could not delete it.'); S.timers = S.timers.filter(x => x.id !== t.id); closeSheet(); render(); }) : null],
  async () => {
    if (!a.value) return void (err.textContent = 'Add a start time.');
    if (!b.value && (!t.id || t.ended_at)) return void (err.textContent = 'Add an end time.');
    const row = { started_at: fromWall(a.value, tz), ended_at: b.value ? fromWall(b.value, tz) : null, tz, notes: nt.value.trim() || null, kit, target_at: tgI.value ? fromWall(tgI.value, tz) : null, end_kind: b.value ? v.end_kind : null, end_why: b.value ? v.end_why : [] };
    if (row.ended_at && row.ended_at <= row.started_at) return void (err.textContent = 'The end has to be after the start.');
    if (row.target_at && row.target_at <= row.started_at) return void (err.textContent = 'The target has to be after the start.');
    const end = row.ended_at || '9999';
    if (S.timers.some(x => x.id !== t.id && x.started_at && new Date(x.started_at) < new Date(end === '9999' ? 8e15 : end) && new Date(x.ended_at || 8e15) > new Date(row.started_at))) return void (err.textContent = 'That overlaps another one.');
    if (t.id) row.hours_logged = null;
    const q = t.id ? db.from('timers').update(row).eq('id', t.id) : db.from('timers').insert(row);
    const { data, error } = await q.select().single();
    if (error) return void (err.textContent = 'Did not save. Check your connection and try again.');
    S.timers = [data, ...S.timers.filter(x => x.id !== data.id)].sort((x, y) => x.started_at < y.started_at ? 1 : -1);
    closeSheet(); render(); toast('Saved');
  });
}

/* ---------- location ---------- */
const metres = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371e3; };
function here() { return new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: p.coords.accuracy }), no, { enableHighAccuracy: true, timeout: 12e3, maximumAge: 6e4 }) : no(new Error('none'))); }
async function whereAmI(spot) {
  const p = spot || await here();
  const near = (S.set.places || []).filter(x => x.lat != null).map(x => ({ x, d: metres(p, x) })).filter(o => o.d < Math.max(120, Math.min(300, p.acc || 0))).sort((a, b) => a.d - b.d)[0];
  if (near) return { place_name: near.x.name, address: near.x.address, lat: p.lat, lng: p.lng };   // known spot: nothing is sent anywhere
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=en&lat=${p.lat}&lon=${p.lng}`, { referrerPolicy: 'origin' });
    const a = (await r.json()).address || {}, town = a.city || a.town || a.suburb || a.village || a.county || '';
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    return { place_name: town, address: [street, a.suburb && a.suburb !== town ? a.suburb : null, town, [a.state, a.postcode].filter(Boolean).join(' '), a.country].filter(Boolean).join(', '), lat: p.lat, lng: p.lng };
  } catch { return { place_name: '', address: '', lat: p.lat, lng: p.lng }; }
}

/* same house number, street and postcode counts as the same place, so "Cr" and "Crescent" both match */
function fromAddress(text) {
  const key = t => { const m = (t || '').toLowerCase().match(/(?:^|,\s*|\/)(\d+[a-z]?)\s+(\p{L}+)/u); return m && `${m[1]} ${m[2]}`; }, post = t => (t || '').match(/\b\d{4}\b(?!.*\b\d{4}\b)/)?.[0];
  const p = (S.set.places || []).find(x => key(x.address) && key(x.address) === key(text) && (!post(text) || !post(x.address) || post(text) === post(x.address)));
  if (p) return { place_name: p.name, address: p.address, lat: p.lat ?? null, lng: p.lng ?? null };
  const seg = text.split(',').map(x => x.trim()), i = seg.findIndex(x => /^(\d|.*\/\d)/.test(x)), town = (seg[i + 1] || '').replace(/\s+(QLD|NSW|VIC|SA|WA|TAS|NT|ACT)?\s*\d{4}$/i, '').trim();
  return { place_name: town, address: text };
}

/* ---------- trends: rates only count days that were being logged, so gaps in the log do not look like quiet spells ---------- */
const DAY = new Map(), dayOf = e => { const k = e.started_at + e.tz; if (!DAY.has(k)) DAY.set(k, wall(e.started_at, e.tz).slice(0, 10)); return DAY.get(k); }, sum = a => a.reduce((x, y) => x + y, 0), pct = (a, f) => a.length ? 100 * a.filter(f).length / a.length : null;
const windows = () => S.set.logged || (S.entries.length ? [[dayOf(S.entries.at(-1)), null]] : []);
const overlap = (a, b) => sum(windows().map(([x, y]) => Math.max(0, gap(a > x ? a : x, [b, y || today()].sort()[0]) + 1)));
const isLogged = d => windows().some(([x, y]) => d >= x && d <= (y || today()));
const between = (a, b) => S.entries.filter(e => { const d = dayOf(e); return d >= a && d <= b; });
/* hours on the timer between two moments */
const timerHours = (a, b) => sum(S.timers.map(t => Math.max(0, Math.min(b, t.ended_at ? +new Date(t.ended_at) : Date.now()) - Math.max(a, +new Date(t.started_at))))) / 36e5;
const startOf = d => +new Date(fromWall(d + 'T00:00', TZ()));
const avgMin = es => { const m = es.filter(e => e.minutes != null); return m.length ? sum(m.map(e => e.minutes)) / m.length : null; };
const METRICS = () => [
  ['Sessions', (es, d) => es.length / d * 7, v => `${v.toFixed(1)} a week`],
  ['Average length', es => avgMin(es), v => `${Math.round(v)} min`],
  ['Time together', (es, d) => sum(es.map(e => e.minutes || 0)) / 60 / d * 7, v => `${v.toFixed(1)}h a week`],
  [`${label('them')} finished`, es => pct(es, e => e.count_b), v => `${Math.round(v)}% of sessions`, 1],
  [`${label('me')} finished`, es => pct(es, e => e.count_a), v => `${Math.round(v)}% of sessions`, 1],
  [`${label('them')} started it`, es => pct(es.filter(e => e.started_by), e => e.started_by === label('them')), v => `${Math.round(v)}% of sessions`, 1],
  [label('list_f'), es => pct(es, e => e.list_f?.length), v => `${Math.round(v)}% of sessions`, 1],
  [label('film'), (es, d) => es.filter(e => e.film_night).length / d * 30.4, v => `${v.toFixed(1)} a month`]];
/* Trends the way the Health app does them: for each measure, find the point where it last changed and say how long it has been going that way.
   Weeks run back from today. It finds the split of the past 52 weeks where the recent part differs most from the rest. A change needs a clear statistical gap (|t| of 2 or more) and a real size (10%, or 5 points for percentages). */
const TREND = () => [
  { n: 'Sessions', k: 'rate', w: e => 1, u: v => `${v.toFixed(1)} a week` },
  { n: 'Average length', k: 'avg', w: e => e.minutes, u: v => `${Math.round(v)} min` },
  { n: 'Time together', k: 'rate', w: e => (e.minutes || 0) / 60, u: v => `${v.toFixed(1)}h a week` },
  { n: `${label('them')} finished`, k: 'pct', ok: e => e.count_b > 0, u: v => `${Math.round(v)}% of sessions` },
  { n: `${label('me')} finished`, k: 'pct', ok: e => e.count_a > 0, u: v => `${Math.round(v)}% of sessions` },
  { n: `${label('them')} started it`, k: 'pct', has: e => !!e.started_by, ok: e => e.started_by === label('them'), u: v => `${Math.round(v)}% of sessions` },
  { n: label('list_f'), k: 'pct', ok: e => e.list_f?.length > 0, u: v => `${Math.round(v)}% of sessions` },
  { n: label('film'), k: 'rate', w: e => e.film_night ? 1 : 0, u: v => `${(v * 30.4 / 7).toFixed(1)} a month` },
  { n: label('timer'), k: 'timer', u: v => `${v.toFixed(v < 10 ? 1 : 0)}h a week` },
  { n: `Sleep while ${label('timer').toLowerCase()}`, k: 'sleep', u: v => `${hm(v).replace(' ', '\u00a0')} a night` }];
function welch(a, b) { if (a.length < 3 || b.length < 3) return 0; const m = x => sum(x) / x.length, v = x => { const mm = m(x); return sum(x.map(y => (y - mm) ** 2)) / (x.length - 1); }, se = Math.sqrt(v(a) / a.length + v(b) / b.length); return se ? (m(a) - m(b)) / se : 0; }
function trendRows() {
  const LN = lockedNights(), t = today(), D = 864e5, W = [...Array(78)].map((_, w) => { const end = addDay(t, -7 * w), start = addDay(end, -6), d = overlap(start, end); return { start, end, d, es: d ? between(start, end) : [], hrs: timerHours(startOf(start), startOf(end) + D), sl: LN.filter(n => n.night >= start && n.night <= end).map(n => n.asleep) }; });
  const first = S.timers.length ? Math.min(...S.timers.map(x => +new Date(x.started_at))) : Infinity;
  const stats = (m, ws) => {
    const live = m.k === 'timer' ? ws.filter(w => startOf(w.start) >= first) : ws.filter(w => w.d >= 4), es = live.flatMap(w => w.es);
    if (m.k === 'timer') return { list: live.map(w => w.hrs), val: live.length ? sum(live.map(w => w.hrs)) / live.length : null, n: live.length };
    if (m.k === 'sleep') { const wk = ws.map(w => w.sl).filter(x => x.length >= 2), all = wk.flat(); return { list: wk.map(x => sum(x) / x.length), val: all.length ? sum(all) / all.length : null, n: wk.length }; }
    if (m.k === 'rate') { const days = sum(live.map(w => w.d)); return { list: live.map(w => sum(w.es.map(m.w)) / w.d * 7), val: days ? sum(es.map(m.w)) / days * 7 : null, n: live.length }; }
    if (m.k === 'avg') { const x = es.map(m.w).filter(v => v != null); return { list: x, val: x.length ? sum(x) / x.length : null, n: x.length }; }
    const pool = es.filter(m.has || (() => true)); return { k: pool.filter(m.ok).length, tot: pool.length, val: pool.length ? 100 * pool.filter(m.ok).length / pool.length : null, n: pool.length };
  };
  const rows = [];
  for (const m of TREND()) {
    let best = null;
    for (let s = 4; s <= 48; s++) {
      const a = stats(m, W.slice(0, s)), b = stats(m, W.slice(s, 52));
      if (a.val == null || b.val == null || (m.k === 'avg' || m.k === 'pct' ? a.n < 5 || b.n < 5 : a.n < 3 || b.n < 3)) continue;
      let z; if (m.k === 'pct') { const pp = (a.k + b.k) / (a.tot + b.tot), se = Math.sqrt(pp * (1 - pp) * (1 / a.tot + 1 / b.tot)); z = se ? (a.val - b.val) / 100 / se : 0; } else z = welch(a.list, b.list);
      const big = m.k === 'pct' ? Math.abs(a.val - b.val) >= 5 : m.k === 'sleep' ? Math.abs(a.val - b.val) >= 15 : b.val ? Math.abs(a.val / b.val - 1) >= 0.1 : a.val > 0;
      if (big && Math.abs(z) >= 2 && (!best || Math.abs(z) > Math.abs(best.z))) best = { s, z, x: a.val, y: b.val };
    }
    const ctx = { m, W, stats, LN };
    if (best) rows.push({ ctx, n: m.n, u: m.u, x: best.x, y: best.y, dir: Math.sign(best.x - best.y), weeks: best.s, p: m.k === 'pct' });
    else { const a = stats(m, W.slice(0, 12)), b = stats(m, W.slice(12, 52)); if (a.val != null) rows.push({ ctx, n: m.n, u: m.u, x: a.val, y: b.val ?? a.val, dir: 0, weeks: 12, p: m.k === 'pct' });
      /* locks come in bursts: with no locked nights lately, show the past year instead of nothing */
      else if (m.k === 'sleep') { const y = stats(m, W.slice(0, 52)); if (y.val != null) rows.push({ ctx, n: m.n, u: m.u, x: y.val, y: y.val, dir: 0, weeks: 52, p: false, note: `Too few ${label('timer').toLowerCase()} nights in the last 12 weeks to compare. Average over the past year.` }); } }
  }
  return rows;
}
/* ---------- one trend, in detail ----------
   The weekly history for the past year with the two averages drawn over it (the way the Health app shows a trend),
   then the numbers behind it, month by month and year by year. */
function trendView(row) {
  const { m, W, stats, LN } = row.ctx, D = 864e5, first = S.timers.length ? Math.min(...S.timers.map(x => +new Date(x.started_at))) : Infinity;
  /* any span of days as one "week-like" bucket; rates and hours come out per week so every row reads in the same unit */
  const span = (a, b) => { const days = gap(a, b) + 1, d = overlap(a, b); return { start: a, end: b, d: m.k === 'rate' ? d : Math.max(d, 4), es: d ? between(a, b) : [], hrs: timerHours(Math.max(startOf(a), first), startOf(b) + D) / days * 7, sl: LN.filter(n => n.night >= a && n.night <= b).map(n => n.asleep) }; };
  const one = w => { if (m.k === 'sleep') return w.sl.length ? sum(w.sl) / w.sl.length : null; /* the detail shows any locked night; the trend itself still needs 2 a week */
    if (m.k === 'rate' && w.d > 0 && w.d < 4) return sum(w.es.map(m.w)) / w.d * 7; const s = stats(m, [w]); return m.k === 'avg' || m.k === 'pct' ? (s.n ? s.val : null) : s.val; };
  const weeks = W.slice(0, 52).map(w => ({ w, v: one(w) })).reverse(), vals = weeks.map(x => x.v).filter(v => v != null);
  const num = v => v == null ? '–' : row.u(v).split(' ')[0], unit = row.u(row.x).split(' ').slice(1).join(' ');
  /* chart: 52 weekly bars, recent ones in colour, both averages as lines */
  const Wd = 340, Hd = 170, top = Math.max(...vals, row.x, row.y, 0) * 1.12 || 1, bw = Wd / 52, yv = v => Hd - (v / top) * Hd, cut = 52 - row.weeks;
  const bars = weeks.map((x, i) => x.v == null ? '' : `<rect x="${(i * bw + 1).toFixed(1)}" y="${yv(x.v).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(Hd - yv(x.v)).toFixed(1)}" rx="1.5" fill="${i >= cut ? 'var(--trc)' : '#3a3a40'}"/>`).join('');
  const line = (a, b, v, col) => `<line x1="${a * bw}" x2="${b * bw}" y1="${yv(v).toFixed(1)}" y2="${yv(v).toFixed(1)}" stroke="${col}" stroke-width="3" stroke-linecap="round"/>`;
  const chart = h('div.tchart'); chart.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd + 22}" role="img" aria-label="Weekly ${row.n.toLowerCase()} over the past year">${bars}${row.weeks < 52 ? line(0, cut, row.y, '#8e8e96') : ''}${line(Math.min(cut, 51), 52, row.x, '#fff')}
    <text x="${row.weeks >= 8 ? cut * bw + 2 : Wd}" y="${Math.max(12, yv(row.x) - 7).toFixed(1)}" text-anchor="${row.weeks >= 8 ? 'start' : 'end'}" class="lv">${num(row.x)}</text>${row.weeks < 52 && Math.abs(yv(row.y) - yv(row.x)) > 16 ? `<text x="0" y="${Math.max(12, yv(row.y) - 7).toFixed(1)}" class="lv dimv">${num(row.y)}</text>` : ''}
    <text x="0" y="${Hd + 18}" class="ax">${showDay(weeks[0].w.start, { month: 'short', year: 'numeric' })}</text><text x="${Wd}" y="${Hd + 18}" text-anchor="end" class="ax">This week</text></svg>`;
  /* the numbers */
  const best = weeks.filter(x => x.v != null).sort((a, b) => b.v - a.v)[0], last4 = weeks.slice(-4).reverse();
  const months = [...Array(12)].map((_, i) => { const d = new Date(today() + 'T12:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); const a = d.toISOString().slice(0, 10), e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); e.setUTCDate(0); const b = [e.toISOString().slice(0, 10), today()].sort()[0];
    return { name: i ? showDay(a, { month: 'short', year: 'numeric' }) : `${showDay(a, { month: 'short' })}, so far`, v: one(span(a, b)) }; });
  const y0 = +today().slice(0, 4), years = [y0, y0 - 1, y0 - 2, y0 - 3].map(y => ({ y, v: one(span(`${y}-01-01`, [`${y}-12-31`, today()].sort()[0])) })).filter(x => x.v != null);
  const mTop = Math.max(...months.map(x => x.v || 0), 1e-9), pct = row.y ? Math.round((row.x / row.y - 1) * 100) : null;
  const kv2 = (a, b, c) => h('div.kv', null, h('span', null, a), h('span', null, h('b', null, b), c ? h('span.dim', null, ` ${c}`) : null));
  const said = row.note || (row.dir ? `${row.dir > 0 ? 'Up' : 'Down'} over the last ${plural(row.weeks, 'week')}: ${row.u(row.x)}, from ${row.u(row.y)} in the ${plural(52 - row.weeks, 'week')} before.` : `No clear change over the past year. The last 12 weeks averaged ${row.u(row.x)}${row.y !== row.x ? `, against ${row.u(row.y)} before` : ''}.`);
  sheet(row.n, [
    h('div.tview', null,
      h('div.tbig', null, h('strong', null, num(row.x)), h('span.dim', null, ` ${unit}`), row.dir ? h('span.tchip', null, arrow(row.dir), pct != null && !row.p ? ` ${pct > 0 ? '+' : ''}${pct}%` : ` ${row.x > row.y ? '+' : ''}${Math.round(row.x - row.y)} points`) : null),
      h('p.dim', { style: 'margin:4px 0 14px' }, said), chart,
      h('div.tleg', null, h('span', null, h('i', { style: 'background:var(--trc)' }), row.weeks < 52 ? `Last ${plural(row.weeks, 'week')}` : 'Past year'), row.weeks < 52 ? h('span', null, h('i', { style: 'background:#3a3a40' }), 'Before that') : null)),
    h('h2', null, 'The numbers'), h('div.list.tnum', null,
      kv2(row.weeks < 52 ? `Last ${plural(row.weeks, 'week')}` : 'Past year', num(row.x), unit), row.weeks < 52 ? kv2(`${plural(52 - row.weeks, 'week')} before`, num(row.y), unit) : null,
      best ? kv2('Best week', num(best.v), `week of ${showDay(best.w.start, { day: 'numeric', month: 'short' })}`) : null,
      ...last4.map((x, i) => kv2(i ? `${i + 1} weeks ago` : 'This week', num(x.v), x.v == null ? (m.k === 'sleep' ? `no ${label('timer').toLowerCase()} nights` : m.k === 'timer' ? '' : 'not enough logged') : ''))),
    h('h2', null, 'By month'), h('div.list.mbl', null, months.map(x => h('div.mrow', null, h('span', null, x.name), h('span.mbar', null, h('i', { style: `width:${x.v ? Math.max(2, 100 * x.v / mTop) : 0}%` })), h('b', null, num(x.v))))),
    years.length > 1 ? [h('h2', null, 'By year'), h('div.list', null, years.map(x => kv2(String(x.y), num(x.v), x.y === y0 ? `${unit}, so far` : unit)))] : null,
    h('p.dim.small', { style: 'margin:18px 4px 0' }, `${m.k === 'pct' ? 'Shares count logged sessions.' : m.k === 'avg' ? 'Averages count sessions with a length.' : m.k === 'sleep' ? `Sleep counts nights when a lock covered the middle of the night, from Apple Health.` : m.k === 'timer' ? 'Hours are per week, from the first lock on record.' : 'Weekly figures count logged days only.'} A trend needs a clear, lasting change, not just a good or bad week.`)
  ], closeSheet, closeSheet, 'Done');
  S.sheet.style.setProperty('--trc', m.k === 'timer' || m.k === 'sleep' ? '#46d3bd' : '#ff4f7b'); /* the app's data colours; up and down are not good or bad */
}
const arrow = d => d ? svg(d > 0 ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6') : null;
/* running totals through each year, one line a year */
const CHARTS = () => ({ sessions: ['Sessions', e => 1], time: ['Hours together', e => (e.minutes || 0) / 60], them: [`${label('them')}: ${label('count')}`, e => e.count_b || 0], timer: [`${label('timer')} hours`, null] });
const YCOL = y => ['#b98514', '#1fa08d', '#ff4f7b'][y % 3];
const jan = y => `${y}-01-01`, yLen = y => gap(jan(y), jan(y + 1));
function running(k, y) {
  const t = today(), end = y === +t.slice(0, 4) ? gap(jan(y), t) : yLen(y) - 1, out = []; let c = 0;
  if (k === 'timer') { const s = startOf(jan(y)); if (!S.timers.some(x => +new Date(x.started_at) < startOf(jan(y + 1)))) return []; for (let i = 0; i <= end; i++) { const a = s + i * 864e5; c += timerHours(a, a + 864e5); out.push(c); } return out; }
  const by = {}, f = CHARTS()[k][1]; for (const e of S.entries) if (yearOf(e) === y) { const i = gap(jan(y), dayOf(e)); by[i] = (by[i] || 0) + f(e); }
  let any = false; for (let i = 0; i <= end; i++) { const on = isLogged(addDay(jan(y), i)); if (on) { any = true; c += by[i] || 0; out.push(c); } else out.push(null); }
  return any ? out : [];
}
/* where the year lands if things carry on as they have been */
function project(k) {
  const t = today(), y = +t.slice(0, 4), left = yLen(y) - 1 - gap(jan(y), t);
  if (k === 'timer') { const from = startOf(addDay(t, -364)), done = timerHours(startOf(jan(y)), Date.now()), rate = timerHours(from, Date.now()) / 365; return { done, rate, left, end: done + rate * left }; }
  const f = CHARTS()[k][1], per = (a, b) => { const d = overlap(a, b); return d >= 60 ? sum(between(a, b).map(f)) / d : null; }, rate = per(addDay(t, -89), t); if (rate == null) return null;
  const all = []; for (let i = 0; i <= 275; i += 15) { const v = per(addDay(t, -89 - i), addDay(t, -i)); if (v != null) all.push(v); }
  const done = sum(between(jan(y), t).map(f)); return { done, rate, left, end: done + rate * left, lo: done + Math.min(...all) * left, hi: done + Math.max(...all) * left };
}
function yearChart() {
  const k = S.chart || 'sessions', y = +today().slice(0, 4), yrs = [y, y - 1, y - 2].map(x => [x, running(k, x)]).filter(x => x[1].length), p = project(k), g = k === 'sessions' ? S.set.goals?.[y]?.goal : null;
  const W = 340, H = 190, L = 40, R = 8, T = 10, B = 22, hi = Math.max(1, g || 0, p ? p.end : 0, ...yrs.flatMap(x => x[1].filter(v => v != null))), raw = hi / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => m >= raw && (m >= 1)) || 1, top = Math.ceil(hi / step) * step;
  const X = i => L + i / 365 * (W - L - R), Y = v => T + (1 - v / top) * (H - T - B), f1 = n => n.toFixed(1), fmt = v => v == null ? 'not logged' : Math.round(v).toLocaleString();
  let o = ''; for (let v = 0; v <= top + 1e-6; v += step) o += `<path d="M${L} ${f1(Y(v))}H${W - R}" stroke="#2e2e33" stroke-width="1"/><text x="${L - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${v.toLocaleString()}</text>`;
  ['Jan', 'Apr', 'Jul', 'Oct'].forEach((m, i) => { o += `<text x="${f1(X([0, 90, 181, 273][i]))}" y="${H - 5}">${m}</text>`; });
  if (g) o += `<path d="M${L} ${f1(Y(g))}H${W - R}" stroke="#a1a1aa" stroke-width="1"/><text x="${L + 4}" y="${f1(Y(g) - 5)}">Goal ${g}</text>`;
  for (const [yr, a] of [...yrs].reverse()) { let d = '', on = false; a.forEach((v, i) => { if (v == null) { on = false; return; } d += `${on ? 'L' : 'M'}${f1(X(i))} ${f1(Y(v))}`; on = true; }); o += `<path d="${d}" fill="none" stroke="${YCOL(yr)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`; }
  const n = yrs[0]?.[0] === y ? yrs[0][1] : null;
  if (n && p) o += `<path d="M${f1(X(n.length - 1))} ${f1(Y(n.at(-1)))}L${f1(X(yLen(y) - 1))} ${f1(Y(p.end))}" fill="none" stroke="${YCOL(y)}" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/><circle cx="${f1(X(n.length - 1))}" cy="${f1(Y(n.at(-1)))}" r="4.5" fill="${YCOL(y)}" stroke="#161618" stroke-width="2"/>`;
  const tpl = document.createElement('template'); tpl.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${CHARTS()[k][0].replace(/[<>"&]/g, '')} through the year, one line for each year. Use the arrow keys to move.">${o}<path class="hair" d="" stroke="#ffffff" stroke-width="1" opacity=".7"/></svg>`;
  const el = tpl.content.firstChild, key = h('div.key'), hair = el.querySelector('.hair'); let at = gap(jan(y), today());
  const read = (i, mark) => { at = Math.max(0, Math.min(364, i)); hair.setAttribute('d', mark ? `M${f1(X(at))} ${T}V${H - B}` : ''); key.replaceChildren(h('b', null, showDay(addDay(jan(y), at), { day: 'numeric', month: 'short' })), ...yrs.map(([yr, a]) => h('span', null, h('i', { style: `background:${YCOL(yr)}` }), `${yr} `, h('b', null, yr === y && at >= a.length ? (p ? `about ${fmt(p.done + p.rate * (at - a.length + 1))}` : '–') : fmt(a[at]))))); };
  const move = ev => { const b = el.getBoundingClientRect(); read(Math.round(((ev.clientX - b.left) / b.width * W - L) / (W - L - R) * 365), true); };
  el.addEventListener('pointerdown', move); el.addEventListener('pointermove', move); el.addEventListener('keydown', ev => { const d = { ArrowLeft: -7, ArrowRight: 7 }[ev.key]; if (d) { ev.preventDefault(); read(at + d, true); } });
  read(at);
  return h('section.card', null, key, el, h('div.dim.small', null, 'Touch the chart to compare a date. The dotted line is where this year is heading.'));
}
function yearTable() {
  const t = today(), y = +t.slice(0, 4), first = Math.min(...S.entries.map(yearOf)), yrs = [y - 2, y - 1, y].filter(x => x >= first), col = yrs.map(x => { const a = jan(x), b = x === y ? t : `${x}-12-31`, es = between(a, b), d = overlap(a, b); return { x, a, b, es, d, early: d < 14 }; });
  const tl = st => { const m = col.map(c => Math.max(0, ...streaks().filter(s => { const q = wall(new Date(s.a).toISOString(), TZ()).slice(0, 4); return +q === c.x; }).map(s => (s.b - s.a) / 864e5))); return m; }, st = tl();
  const row = (n, f) => h('tr', null, h('th', { scope: 'row' }, n), col.map((c, i) => h('td', null, f(c, i)))), rate = f => c => c.early || !c.es.length ? '–' : f(c);
  return h('div.card', null, h('table.yoy', null, h('thead', null, h('tr', null, h('td'), col.map(c => h('th', { scope: 'col' }, String(c.x))))), h('tbody', null,
    row('Sessions', c => String(c.es.length)), row('A week', rate(c => (c.es.length / c.d * 7).toFixed(1))), row('Average length', rate(c => `${Math.round(avgMin(c.es))}m`)), row('Hours together', c => (sum(c.es.map(e => e.minutes || 0)) / 60).toFixed(1)),
    row(`${label('them')}: ${label('count')}`, c => String(sum(c.es.map(e => e.count_b)))), row(`${label('me')}: ${label('count')}`, c => String(sum(c.es.map(e => e.count_a)))), row(`${label('them')} started it`, rate(c => `${Math.round(pct(c.es.filter(e => e.started_by), e => e.started_by === label('them')))}%`)), row(label('film'), c => String(c.es.filter(e => e.film_night).length)),
    row(`${label('timer')} hours`, c => Math.round(timerHours(startOf(c.a), Math.min(Date.now(), startOf(jan(c.x + 1))))).toLocaleString()), row('Longest streak', (c, i) => st[i] ? `${st[i].toFixed(1)}d` : '–'), row('Days logged', c => String(c.d)))));
}
function headed() {
  const t = today(), y = +t.slice(0, 4), s = project('sessions'), m = project('time'), l = project('timer'), g = S.set.goals?.[y] || {}, n = v => Math.round(v).toLocaleString(), when = goal => { if (!goal || !s || s.done >= goal || !s.rate) return null; const d = Math.ceil((goal - s.done) / s.rate); return d <= s.left ? showDay(addDay(t, d), { day: 'numeric', month: 'long' }) : null; };
  const out = [], card = (big, small, more) => h('div.proj', null, h('b', null, big), h('span', null, small), more ? h('span.dim.small', null, more) : null);
  if (s) { const a = when(g.goal), b = when(g.stretch); out.push(card(`About ${n(s.end)} sessions`, a ? `You would reach ${g.goal} around ${a}${b ? ` and ${g.stretch} around ${b}` : ''}.` : g.goal && s.done < g.goal ? `Short of the goal of ${g.goal}.` : '', `At ${(s.rate * 7).toFixed(1)} a week, your last 90 days. ${n(s.lo)} to ${n(s.hi)} going by your slowest and busiest 90 days of the past year.`)); }
  if (m) out.push(card(`About ${n(m.end)} hours together`, '', 'From the last 90 days.'));
  if (l && l.rate) out.push(card(`About ${n(l.end)} ${label('timer').toLowerCase()} hours`, '', 'From the last 12 months, because it comes in bursts.'));
  const st = streaks(), run = st.find(x => x.open), rec = Math.max(0, ...st.filter(x => !x.open).map(x => x.b - x.a)); if (run && rec && Date.now() - run.a < rec) out.push(card(`New record streak on ${show(run.a + rec, TZ(), { weekday: 'long', day: 'numeric', month: 'long' })}`, 'If this one keeps going.', `That is when it passes ${(rec / 864e5).toFixed(1)} days.`));
  return out;
}
function trendsPage() {
  const rows = trendRows(), y = today().slice(0, 4), grp = (t, rs) => rs.length ? [h('h2', null, t), h('div.card.trs', null, rs.map(m => h('button.tr.trb', { onclick: () => trendView(m) }, h('b', null, m.n), h('div.v', null, h('strong', null, m.u(m.x).split(' ')[0]), h('span.dim', null, m.u(m.x).split(' ').slice(1).join(' ')), arrow(m.dir)), h('div.cmp' + (m.n === label('timer') ? '.t' : ''), { 'aria-hidden': 'true' }, h('i', { style: `width:${100 * m.x / Math.max(m.x, m.y, 1e-9)}%` }), h('i.w', { style: `width:${100 * m.y / Math.max(m.x, m.y, 1e-9)}%` })), h('div.dim.small', null, m.note || (m.dir ? `${m.dir > 0 ? 'Up' : 'Down'} over the last ${m.weeks} weeks, from ${m.u(m.y)} in the rest of the year.` : `No clear change over the past year. Last 12 weeks against the rest of the year, which was ${m.u(m.y)}.`)))))] : null, pj = headed();
  return h('main.page', null, h('div.top', null, h('h1', null, 'Trends')), h('p.dim', { style: 'margin:-10px 4px 0' }, 'Each one shows how long it has been heading that way, the way the Health app does it.'),
    rows.length ? [grp('Going up', rows.filter(m => m.dir > 0)), grp('Going down', rows.filter(m => m.dir < 0)), grp('Steady', rows.filter(m => !m.dir))] : h('p.card', null, 'Trends show once there are a few months logged.'),
    pj.length ? [h('h2', null, `Where ${y} is heading`), h('div.card.trs', null, pj)] : null,
    wornStats(),
    recordsBox(),
    h('h2', null, 'Through the year'), h('div.chips', { style: 'margin-bottom:12px' }, Object.entries(CHARTS()).map(([k, [n]]) => h('button.chip', { type: 'button', 'aria-pressed': String((S.chart || 'sessions') === k), onclick: () => { S.chart = k; render(); } }, n))), yearChart(),
    S.entries.length ? [h('h2', null, 'Year on year'), yearTable(), h('p.dim.small', null, `${S.set.loggedNote || ''} Weekly figures only count logged days. A dash means under two weeks so far.`.trim())] : null);
}

/* which of these was worn when they started it, against when I did */
function wornRows() {
  const by = new Map();
  for (const e of S.entries) for (const x of e.list_h || []) { const r = by.get(x) || { item: x, them: 0, me: 0 }; if (e.started_by === label('them')) r.them++; else if (e.started_by === label('me')) r.me++; by.set(x, r); }
  return [...by.values()].filter(r => r.them + r.me).sort((a, b) => b.them - a.them || a.me - b.me);
}
function wornStats() {
  const rows = wornRows(), n = sum(rows.map(r => r.them)); if (!rows.length) return null;
  return [h('h2', null, `${label('list_h')} and ${label('them')}`), h('div.card.trs', null, rows.map(r => h('div.tr', null, h('b', null, r.item), h('div.v', null, h('strong', null, r.them), h('span.dim', null, `started by ${label('them')}${n ? `, ${Math.round(100 * r.them / n)}%` : ''}`)), h('div.cmp', { 'aria-hidden': 'true' }, h('i', { style: `width:${100 * r.them / Math.max(1, rows[0].them)}%` })), h('div.dim.small', null, `${r.me} started by ${label('me')}`))),
    h('div.dim.small', null, n < 30 ? `${plural(n, 'start')} by ${label('them')} so far. Too few to call a favourite before about 30.` : 'This assumes you wear each one about as often as the others.'))];
}

/* ---------- positions ----------
   The list lives in the private database. Sessions store names in list_b, so a name is tried once any session has it. */
const pkey = n => (n || '').trim().toLowerCase();
const partners = () => S.set.partners || [];
const partnerOn = () => partners().find(p => p.on);
const partnersOn = () => partners().filter(p => p.on), menOn = () => partnersOn().filter(p => p.sex !== 'f'), womenOn = () => partnersOn().filter(p => p.sex === 'f');
const amLocked = () => S.timers.some(t => !t.ended_at);
const needsMe = p => p.who === 'both' || p.who === 'oral_him' || p.who === 'solo_him';
const needsOther = p => p.who === 'ff' || p.who === 'group';
/* while locked, only what he can still do, unless she has another partner for the rest */
/* with another woman: once she has one active other partner. Threesomes: once she has two. */
const canNow = p => p.who === 'group' ? partnersOn().length >= 2 : p.who === 'ff' ? womenOn().length > 0 : !amLocked() || p.who === 'oral_her' || p.who === 'solo_her' || (menOn().length > 0 && p.who !== 'solo_him');
function usage() { const m = new Map(); for (const e of S.entries) for (const x of e.list_b || []) { const k = pkey(x), o = m.get(k) || { n: 0, last: '' }; o.n++; if (e.started_at > o.last) o.last = e.started_at; m.set(k, o); } return m; }
async function signPics(list) {
  const paths = list.filter(p => p.pic && !p.pic.startsWith('data:')).map(p => p.pic); if (!paths.length || !db.storage) return;
  const { data } = await db.storage.from('pics').createSignedUrls(paths, 6 * 3600).catch(() => ({}));
  for (const x of data || []) if (x.signedUrl) S.pics[x.path] = x.signedUrl;
  document.querySelectorAll('[data-pic]').forEach(el => { const u = S.pics[el.dataset.pic]; if (u && el.tagName === 'IMG' && el.src !== u) el.src = u; });
}
const picUrl = p => p.pic?.startsWith('data:') ? p.pic : p.pic && S.pics[p.pic];
const picNode = (p, big) => { const u = picUrl(p); return u ? h('img.pic' + (big ? '.big' : ''), { src: u, alt: '', 'data-pic': p.pic }) : h('span.pic.none' + (big ? '.big' : ''), { 'aria-hidden': 'true' }, (p.name || '?').replace(/^the /i, '').slice(0, 1).toUpperCase()); };
async function shrink(file, max = 900) {
  const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .86));
}
async function setPic(p, file) {
  const blob = await shrink(file).catch(() => null); if (!blob) return toast('That picture could not be read.');
  const path = `${S.user.id}/${p.id}.jpg`, up = await db.storage.from('pics').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (up.error) return toast('Picture did not save. Check your connection.');
  const { error } = await db.from('positions').update({ pic: path }).eq('id', p.id); if (error) return toast('Picture did not save. Check your connection.');
  p.pic = path; delete S.pics[path]; await signPics([p]); return true;
}
const picButton = (p, after) => { const f = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { if (f.files[0] && await setPic(p, f.files[0])) { toast('Picture saved'); after?.(); } } }); return h('span', null, f, h('button.btn', { type: 'button', style: 'margin-top:12px', onclick: () => f.click() }, p.pic ? 'Change picture' : 'Add a picture')); };

/* one position you have not done yet. It stays until you do it, skip it, can't do it right now, or 30 days pass.
   Skipped ones wait until "Start again"; ones that moved on for the other reasons go back into the pool. */
function featured() {
  const u = usage(), skip = new Set(S.set.posSkip || []), pool = S.pos.filter(p => !u.has(pkey(p.name)) && canNow(p)), live = pool.filter(p => !skip.has(p.id));
  const sh = S.set.posShown, cur = sh && live.find(p => p.id === sh.id && Date.now() - sh.since <= 30 * 864e5);
  return { p: cur || null, pool, live };
}
/* pick a new one at random from everything available */
function rotateFeatured() {
  const { p, live } = featured(); if (p || !live.length) return;
  const recent = S.set.posRecent || [], fresh = live.filter(x => !recent.includes(x.id)), from = fresh.length ? fresh : live;
  const pick = from[Math.floor(Math.random() * from.length)];
  if (S.set.posShown?.id) S.set.posRecent = [S.set.posShown.id, ...recent.filter(x => x !== S.set.posShown.id)].slice(0, 12);
  S.set.posShown = { id: pick.id, since: Date.now() }; saveSettings();
}
const withWho = p => p.who === 'group' ? partnersOn().slice(0, 2).map(x => x.name).join(' and ') : p.who === 'ff' ? womenOn()[0]?.name : menOn()[0]?.name;
const forOther = p => (needsOther(p) || amLocked() && needsMe(p)) && !!withWho(p);
const forWho = p => forOther(p) ? `For ${label('them')}, ${withWho(p)}` : 'Not tried yet';
function featCard() {
  if (!S.pos.length) return null;
  rotateFeatured();
  const { p, pool } = featured();
  if (!p) return pool.length ? h('section.card.feat', null, h('b', null, `You have skipped all ${pool.length} you can do right now.`), h('button.btn', { style: 'margin-top:14px', onclick: () => { S.set.posSkip = []; S.set.posShown = null; rotateFeatured(); S.set.posSeen = S.set.posShown?.id; saveSettings(); render(); } }, 'Start again')) : null;
  const skip = () => { (S.set.posSkip ||= []).push(p.id); S.set.posShown = null; rotateFeatured(); S.set.posSeen = S.set.posShown?.id; saveSettings(); render(); toast(`Skipped ${p.name}`); };
  return h('section.card.feat', null, h('button.fhead', { onclick: () => openPos(p) }, picNode(p, true), h('div', null, h('div.dim.small', null, forWho(p)), h('b', null, p.name), h('p.dim', null, p.about || ''))),
    h('div.acts', null, h('button.btn', { onclick: skip }, 'Skip'), h('button.btn.go', { onclick: () => sharePos(p) }, `Send to ${label('them')}`)));
}
function openPos(p) {
  const feat = featured().p?.id === p.id, u = usage().get(pkey(p.name)), box = h('div'), draw = () => box.replaceChildren(...[p.pic ? h('div.hero', { style: 'margin:0 0 18px' }, picNode(p, true)) : null, h('p.dim', { style: 'margin:0 4px' }, p.grp), h('p', { style: 'margin:10px 4px 0' }, p.about || ''), h('p.dim.small', { style: 'margin:12px 4px 0' }, u ? `Done ${plural(u.n, 'time')}, last on ${show(u.last, TZ(), { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Not tried yet.'),
    feat ? h('button.btn.go', { type: 'button', style: 'margin-top:12px', onclick: () => sharePos(p) }, `Send to ${label('them')}`) : null].filter(Boolean));
  draw(); sheet(p.name, [box], closeSheet, closeSheet, 'Done');
}
/* a picture card to send from the share sheet */
/* a new featured position that arrived by itself (after 30 days, or when a lock changed what can be done) shows on Today until opened */
function featAlert() {
  if (!S.pos.length) return null;
  rotateFeatured(); const { p } = featured();
  if (!('posSeen' in S.set)) { S.set.posSeen = p?.id || null; saveSettings(); return null; }
  if (!p || S.set.posSeen === p.id) return null;
  return h('button.card.due.recal.featal', { onclick: () => { S.set.posSeen = p.id; saveSettings(); sharePos(p); } },
    h('b', null, 'New featured position'), h('div', null, p.name), h('div.dim.small', null, 'Tap to open and share'));
}
async function sharePos(p) {
  const kicker = forOther(p) ? `Featured: one for you and ${withWho(p)}` : 'Featured position, not tried yet';
  cardSheet(p.name, { pic: picUrl(p), kicker, title: p.name, body: p.about, file: p.name });
}
/* shows the card exactly as it will be sent, with the send button under it */
function cardSheet(head, card) {
  const img = h('img.cardpv', { alt: [card.kicker, card.title, card.body].filter(Boolean).join('. ') }); drawCard(card).then(cv => { img.src = cv.toDataURL('image/png'); });
  sheet(head, [img], async () => { await shareCard(card); closeSheet(); render(); }, () => { closeSheet(); render(); }, `Send to ${label('them')}`);
}
/* a picture card to send from the share sheet: optional picture (or an emoji), a coloured line, a big title and a few lines of text */
/* ---------- the records card (shared with Jemma, so it gets the most care) ----------
   Four layouts, chosen by how many medals the session holds, each sized to its content so there is never empty space:
   1 = an award: one drawn medal, one huge number, before/after;  2-3 = stacked panels;  4-6 = tiles (an odd count gives the top record a wide tile);
   7+ = a medal tally and a leaderboard. Medals are drawn, not emoji, so they look the same everywhere. */
const CARD_TONES = [
  { disc: ['#fff4c2', '#ffcf4d', '#d99a1f', '#9c6510'], ink: '#7a4d08', ribbon: ['#ff4f7b', '#c93a60'], tint: '#ffc23d' },
  { disc: ['#ffffff', '#e3e6ee', '#aab0bd', '#6f7684'], ink: '#4f5563', ribbon: ['#7fb2ff', '#5284cc'], tint: '#d4d8e2' },
  { disc: ['#ffe0c4', '#e6a06a', '#b96a35', '#7c4019'], ink: '#62300f', ribbon: ['#46d3bd', '#2b9a89'], tint: '#e59a68' }];
/* a very fine grain over the card, the way printed cards have, so the glows don't band */
let GRAIN = null;
function grain(x, W, H) {
  if (!GRAIN) { const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'), im = g.createImageData(200, 200);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 10; } g.putImageData(im, 0, 0); GRAIN = c; }
  x.save(); x.fillStyle = x.createPattern(GRAIN, 'repeat'); x.fillRect(0, 0, W, H); x.restore();
}
function drawMedal(x, cx, cy, r, place, NUM) {
  const t = CARD_TONES[place], P = (a, b) => [cx + a * r, cy + b * r];
  /* ribbon: two bands, lighter at the top, shaded where they tuck behind the medal */
  const band = (pts, col) => { const g = x.createLinearGradient(cx, cy - 1.8 * r, cx, cy - .6 * r); g.addColorStop(0, col); g.addColorStop(.75, col); g.addColorStop(1, 'rgba(0,0,0,.55)');
    x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...P(...p)) : x.moveTo(...P(...p))); x.closePath(); x.fillStyle = col; x.fill(); x.fillStyle = g; x.globalAlpha = .35; x.fill(); x.globalAlpha = 1; };
  band([[-0.66, -1.78], [-0.16, -1.78], [0.16, -0.62], [-0.34, -0.62]], t.ribbon[0]);
  band([[0.66, -1.78], [0.16, -1.78], [-0.16, -0.62], [0.34, -0.62]], t.ribbon[1]);
  const metal = (x0, y0, x1, y1, rad) => { const g = x.createRadialGradient(x0, y0, rad * .05, x1, y1, rad * 1.05); t.disc.forEach((col, i) => g.addColorStop(i / (t.disc.length - 1), col)); return g; };
  /* the loop the ribbon runs through */
  x.fillStyle = metal(cx - r * .1, cy - r * 1.1, cx, cy - r, r * .3); x.beginPath(); x.roundRect(cx - r * .2, cy - r * 1.13, r * .4, r * .26, r * .1); x.fill();
  /* outer rim, with a soft drop shadow */
  x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = r * .35; x.shadowOffsetY = r * .12;
  x.fillStyle = metal(cx - r * .38, cy - r * .42, cx, cy, r); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.restore();
  /* the face sits slightly lower than the rim: light from the other side gives the bevel */
  const face = x.createRadialGradient(cx + r * .3, cy + r * .35, r * .05, cx, cy, r * .9); [...t.disc].reverse().forEach((col, i) => face.addColorStop(i / (t.disc.length - 1), col));
  x.fillStyle = face; x.beginPath(); x.arc(cx, cy, r * .84, 0, Math.PI * 2); x.fill();
  x.fillStyle = metal(cx - r * .3, cy - r * .35, cx, cy, r * .8); x.beginPath(); x.arc(cx, cy, r * .8, 0, Math.PI * 2); x.fill();
  x.lineWidth = r * .03; x.strokeStyle = 'rgba(0,0,0,.14)'; x.beginPath(); x.arc(cx, cy, r * .7, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = r * .025; x.beginPath(); x.arc(cx, cy, r * .92, Math.PI * 1.08, Math.PI * 1.7); x.stroke();
  /* the number, pressed in: a light edge below, dark face */
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${Math.round(r * .92)}px ${NUM}`;
  x.fillStyle = 'rgba(255,255,255,.55)'; x.fillText(String(place + 1), cx, cy + r * .06 + Math.max(1, r * .025)); x.fillStyle = t.ink; x.fillText(String(place + 1), cx, cy + r * .06);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}
function drawRecords(c, x, F, { kicker, title, items }) {
  const W = 1080, P = 96, n = items.length, NUM = 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif', DIM = 'rgba(235,235,245,.6)', FAINT = 'rgba(235,235,245,.38)';
  const font = (w, px, fam) => { x.font = `${w} ${px}px ${fam || F}`; };
  const fit = (t, w, px, max, fam) => { font(w, px, fam); const m = x.measureText(t).width; return m > max ? Math.floor(px * max / m) : px; };
  const text = (t, X, Y, w, px, col, o = {}) => { const p = o.max ? fit(t, w, px, o.max, o.fam) : px; font(w, p, o.fam); x.fillStyle = col; x.textAlign = o.align || 'left'; x.fillText(t, X, Y); const wd = x.measureText(t).width; x.textAlign = 'left'; return { p, wd }; };
  const clip = (t, w, px, max) => { font(w, px); if (x.measureText(t).width <= max) return t; while (t.length > 4 && x.measureText(t + '…').width > max) t = t.slice(0, -1); return t.trimEnd() + '…'; };
  const rr = (X, Y, w, hh, r) => { x.beginPath(); x.roundRect(X, Y, w, hh, r); };
  const panel = (X, Y, w, hh, r, tone) => { rr(X, Y, w, hh, r); const g = x.createLinearGradient(X, Y, X, Y + hh); g.addColorStop(0, '#19191c'); g.addColorStop(1, '#111113'); x.fillStyle = g; x.fill();
    x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.07)'; x.stroke(); if (tone) { x.save(); rr(X, Y, w, hh, r); x.clip(); const gl = x.createRadialGradient(X, Y, 0, X, Y, w * .7); gl.addColorStop(0, tone + '2e'); gl.addColorStop(1, tone + '00'); x.fillStyle = gl; x.fillRect(X, Y, w, hh); x.restore(); } };
  const bars = (X, Y, w, a, b, la, lb, tone) => { const top = Math.max(a, b); [[a, la, tone], [b, lb, '#3b3b42']].forEach(([v, lab, col], k) => { const y = Y + k * 92; rr(X, y, w, 26, 13); x.fillStyle = '#212125'; x.fill(); rr(X, y, Math.max(26, w * v / top), 26, 13); x.fillStyle = col; x.fill(); text(lab, X, y + 66, 500, 32, DIM); }); };
  const best = items.reduce((m, i) => Math.min(m, i.place), 2), tone = CARD_TONES[best].tint, golds = items.filter(i => !i.place).length;
  const start = hh => { c.height = Math.round(hh); x.textBaseline = 'alphabetic'; x.fillStyle = '#000'; x.fillRect(0, 0, W, hh);
    const g = x.createRadialGradient(W * .78, -60, 0, W * .78, -60, 1000); g.addColorStop(0, tone + '40'); g.addColorStop(1, tone + '00'); x.fillStyle = g; x.fillRect(0, 0, W, hh);
    const g2 = x.createRadialGradient(0, hh, 0, 0, hh, 900); g2.addColorStop(0, '#ff4f7b1a'); g2.addColorStop(1, '#ff4f7b00'); x.fillStyle = g2; x.fillRect(0, 0, W, hh); grain(x, W, hh); };
  const foot = hh => { x.lineWidth = 5; x.strokeStyle = '#ff4f7b'; x.beginPath(); x.arc(P + 14, hh - 70, 13, -Math.PI / 2, Math.PI * 1.4); x.stroke(); text('Daybook', P + 42, hh - 59, 600, 30, FAINT); };
  const head = () => { text(kicker, P, 150, 600, 40, '#ff4f7b'); text(title, P, 236, 800, 80, '#fff', { max: W - 2 * P }); };
  const val = i => i.unit ? `${i.num} ${i.unit}` : i.num;

  if (n === 1) { /* the award */
    const i = items[0], H = i.cmpText ? 1290 : 1200; start(H);
    const g = x.createRadialGradient(W / 2, 360, 0, W / 2, 360, 420); g.addColorStop(0, CARD_TONES[i.place].tint + '55'); g.addColorStop(1, CARD_TONES[i.place].tint + '00'); x.fillStyle = g; x.fillRect(0, 0, W, 800);
    drawMedal(x, W / 2, 400, 150, i.place, NUM);
    text(kicker, W / 2, 650, 600, 40, '#ff4f7b', { align: 'center' });
    text(i.num, W / 2, 900, 800, 270, '#fff', { align: 'center', max: W - 2 * P, fam: NUM });
    text(i.metric, W / 2, 985, 700, 56, CARD_TONES[i.place].tint, { align: 'center', max: W - 2 * P });
    text([i.scope, title].filter(Boolean).join(' · '), W / 2, 1048, 500, 34, DIM, { align: 'center', max: W - 2 * P });
    if (i.cmpText) { font(500, 32); const tw = x.measureText(i.cmpText).width + 64, y = 1096; rr(W / 2 - tw / 2, y, tw, 62, 31); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.16)'; x.stroke(); text(i.cmpText, W / 2, y + 42, 500, 32, DIM, { align: 'center' }); }
    foot(H); return c;
  }
  if (n <= 3) { /* stacked panels */
    const ph = 236, gap = 22, top = 300, H = top + n * ph + (n - 1) * gap + 150; start(H); head();
    items.forEach((i, k) => { const Y = top + k * (ph + gap), X = P - 36, w = W - 2 * P + 72, t = CARD_TONES[i.place], x0 = P + 150;
      panel(X, Y, w, ph, 40, t.tint); drawMedal(x, P + 52, Y + ph / 2 + 30, 56, i.place, NUM);
      const a = text(i.num, x0, Y + 112, 800, 100, '#fff', { max: w - 230, fam: NUM });
      text(clip(i.metric, 700, 40, X + w - 40 - (x0 + a.wd + 22)), x0 + a.wd + 22, Y + 112, 700, 40, t.tint);
      text(clip(i.scope, 600, 36, X + w - 40 - x0), x0, Y + 164, 600, 36, '#fff');
      if (i.cmpText) text(clip(i.cmpText, 400, 30, X + w - 40 - x0), x0, Y + 206, 400, 30, DIM); });
    foot(H); return c;
  }
  if (n <= 6) { /* tiles; an odd count gives the top record a wide tile with a before/after bar */
    const gap = 22, X0 = P - 36, tw = (W - 2 * X0 - gap) / 2, th = 358, top = 300, wide = n % 2, rows = wide + (n - wide) / 2, H = top + rows * th + (rows - 1) * gap + 150; start(H); head();
    items.forEach((i, k) => { const full = wide && k === 0, j = wide ? k - 1 : k, X = full ? X0 : X0 + (j % 2) * (tw + gap), Y = top + (full ? 0 : Math.floor(j / 2) + wide) * (th + gap), w = full ? W - 2 * X0 : tw, t = CARD_TONES[i.place], half = full ? w / 2 - 40 : w - 64;
      panel(X, Y, w, th, 38, t.tint); drawMedal(x, X + 66, Y + 96, 34, i.place, NUM);
      text(i.num, X + 32, Y + 222, 800, 92, '#fff', { max: half, fam: NUM });
      text(clip(i.metric, 700, 30, half), X + 32, Y + 266, 700, 30, t.tint); text(clip(i.scope, 500, 27, half), X + 32, Y + 302, 500, 27, '#fff'); if (i.cmpText && !full) text(clip(i.cmpText, 400, 25, half), X + 32, Y + 336, 400, 25, DIM);
      if (full && i.cmp) bars(X + w / 2 + 8, Y + 126, w / 2 - 48, i.v, i.cmp, `${i.place ? 'This one' : 'New best'}: ${i.num}`, `${i.place ? 'Record' : 'Old best'}: ${i.cmpNum}`, t.tint); });
    foot(H); return c;
  }
  /* seven or more: a tally, then a leaderboard */
  const rh = 104, top = 420, H = top + n * rh + 140; start(H); head();
  let tx = P; [0, 1, 2].forEach(p => { const k = items.filter(i => i.place === p).length; if (!k) return; drawMedal(x, tx + 30, 334, 30, p, NUM); const a = text(String(k), tx + 76, 352, 800, 58, CARD_TONES[p].tint, { fam: NUM }); tx += 76 + a.wd + 52; });
  items.forEach((i, k) => { const Y = top + k * rh, t = CARD_TONES[i.place]; if (k) { x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(P, Y - 2, W - 2 * P, 2); }
    drawMedal(x, P + 26, Y + 62, 25, i.place, NUM);
    const v = i.num, vp = fit(v, 800, 52, 320, NUM); font(800, vp, NUM); const vw = x.measureText(v).width, room = W - 2 * P - 76 - vw - 28;
    text(clip(i.metric, 600, 34, room), P + 76, Y + 50, 600, 34, '#fff'); text(clip(i.place ? `${i.scope} · ${i.cmpText}` : i.scope, 400, 26, room), P + 76, Y + 86, 400, 26, DIM);
    text(v, W - P, Y + 70, 800, vp, t.tint, { align: 'right', fam: NUM }); });
  foot(H); return c;
}
/* the position and day cards, in the same family as the records card: glow, rounded numerals, Daybook mark, sized to content */
/* position pictures are small two-colour files. Scaled up they go jagged, so redraw them at the card's size:
   smooth the scale, then sharpen each edge back to plum and white with a narrow soft ramp. */
function crisp(img, k) {
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  try { const W = c.width, H = c.height, im = g.getImageData(0, 0, W, H), d = im.data, A = [95, 0, 66], L = new Float32Array(W * H), T = new Float32Array(W * H), r = Math.max(1, Math.round(k * .9));
    for (let i = 0; i < L.length; i++) L[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
    /* two passes of a separable box blur turn the pixel steps into curves */
    const pass = (src, dst, horiz) => { const n = horiz ? W : H, m = horiz ? H : W, st = horiz ? 1 : W, ln = horiz ? W : 1;
      for (let j = 0; j < m; j++) { const o = j * ln; let acc = 0; for (let q = -r; q <= r; q++) acc += src[o + Math.min(n - 1, Math.max(0, q)) * st];
        for (let q = 0; q < n; q++) { dst[o + q * st] = acc / (2 * r + 1); acc += src[o + Math.min(n - 1, q + r + 1) * st] - src[o + Math.max(0, q - r) * st]; } } };
    for (let p = 0; p < 2; p++) { pass(L, T, true); pass(T, L, false); }
    for (let i = 0; i < L.length; i++) { let t = (L[i] - 150) / 36; t = t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
      d[i * 4] = A[0] + (255 - A[0]) * t; d[i * 4 + 1] = A[1] + (255 - A[1]) * t; d[i * 4 + 2] = A[2] + (255 - A[2]) * t; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); } catch { }
  return c;
}
/* where the white figures sit in a position picture, so the card can frame them tightly */
function inkBox(img) {
  try { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const i = (y * c.width + x) * 4; if (d[i] + d[i + 1] + d[i + 2] > 600) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    return x1 < 0 ? { x: 0, y: 0, w: img.width, h: img.height } : { x: x0, y: y0, w: x1 - x0 + 2, h: y1 - y0 + 2 };
  } catch { return { x: 0, y: 0, w: img.width, h: img.height }; }
}
async function drawFeature(c, x, F, { pic, emoji, kicker, title, body, date }) {
  const W = 1080, P = 96, NUM = 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif', DIM = 'rgba(235,235,245,.62)', FAINT = 'rgba(235,235,245,.38)', ROSE = '#ff4f7b';
  const font = (w, px, fam) => { x.font = `${w} ${px}px ${fam || F}`; };
  const lines = (t, w, px, max, width) => { font(w, px); const out = []; let line = ''; for (const wd of String(t || '').split(/\s+/).filter(Boolean)) { const tryL = line ? line + ' ' + wd : wd; if (x.measureText(tryL).width > width && line) { out.push(line); line = wd; } else line = tryL; } if (line) out.push(line);
    if (out.length > max) { out.length = max; let l = out[max - 1]; while (l.length > 4 && x.measureText(l + '…').width > width) l = l.slice(0, -1); out[max - 1] = l.trimEnd() + '…'; } return out; };
  /* titles break into lines of even length, so no word is left alone on the last line */
  const even = (t, w, px, max, width) => { const base = lines(t, w, px, max, width); if (base.length < 2) return base; let lo = width * .4, hi = width;
    for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; lines(t, w, px, 99, mid).length > base.length ? lo = mid : hi = mid; } return lines(t, w, px, max, hi + 1); };
  const head1 = (t, w, px, max, width) => { font(w, px); const m = x.measureText(t).width; if (m <= width) return [[t], px]; if (m * .8 <= width) return [[t], Math.floor(px * width / m)]; return [even(t, w, px, max, width), px]; };
  const put = (ls, X, Y, w, px, lh, col, align) => { font(w, px); x.fillStyle = col; x.textAlign = align || 'left'; ls.forEach((l, i) => x.fillText(l, X, Y + i * lh)); x.textAlign = 'left'; return Y + (ls.length - 1) * lh; };
  const glow = (X, Y, r, col, a, hh) => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, col + a); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, W, hh); };
  const foot = hh => { x.lineWidth = 5; x.strokeStyle = ROSE; x.beginPath(); x.arc(P + 14, hh - 70, 13, -Math.PI / 2, Math.PI * 1.4); x.stroke(); font(600, 30); x.fillStyle = FAINT; x.fillText('Daybook', P + 42, hh - 59); };
  const size = hh => { c.height = Math.round(hh); x.textBaseline = 'alphabetic'; x.fillStyle = '#000'; x.fillRect(0, 0, W, hh); };
  let img = null;
  if (pic) img = await new Promise(ok => { const i = new Image(); if (!pic.startsWith('data:')) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = pic; });
  if (date) { /* a day to look forward to (or back on): a calendar page */
    const d = new Date(date + 'T12:00:00Z'), mon = d.toLocaleString('en-AU', { month: 'short', timeZone: 'UTC' }), wk = d.toLocaleString('en-AU', { weekday: 'long', timeZone: 'UTC' }), PUR = '#c48bff';
    const [tl, tp] = head1(title, 800, 92, 3, W - 2 * P), bl = lines(body, 400, 38, 3, W - 2 * P), H = 760 + (tl.length - 1) * 100 + 84 + (bl.length - 1) * 54 + 140;
    size(H); glow(W / 2, 330, 560, PUR, '55', H); glow(0, H, 800, ROSE, '14', H); grain(x, W, H);
    const tw = 380, th = 420, X = (W - tw) / 2, Y = 120;
    x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 60; x.shadowOffsetY = 24; x.beginPath(); x.roundRect(X, Y, tw, th, 70); const g = x.createLinearGradient(0, Y, 0, Y + th); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e6e6ee'); x.fillStyle = g; x.fill(); x.restore();
    x.save(); x.beginPath(); x.roundRect(X, Y, tw, th, 70); x.clip(); x.fillStyle = PUR; x.fillRect(X, Y, tw, 120); x.restore();
    font(700, 58); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(mon, W / 2, Y + 82);
    font(800, 230, NUM); x.fillStyle = '#111114'; x.fillText(String(d.getUTCDate()), W / 2, Y + 340); font(600, 36); x.fillStyle = '#6b6b75'; x.fillText(wk, W / 2, Y + 396); x.textAlign = 'left';
    font(600, 40); x.fillStyle = ROSE; x.textAlign = 'center'; x.fillText(kicker, W / 2, 660); x.textAlign = 'left';
    let y = put(tl, W / 2, 760, 800, tp, 100, '#fff', 'center');
    put(bl, W / 2, y + 84, 400, 38, 54, DIM, 'center'); foot(H); return c;
  }
  /* a position: the picture on its plum panel, then the name and what it is */
  const ib = img && inkBox(img), ph = img ? Math.round(Math.max(440, Math.min(760, (W - 2 * (P - 36) - 140) * ib.h / ib.w + 150))) : 0, [tl, tp] = head1(title, 800, 88, 2, W - 2 * P), bl = lines(body, 400, 38, 7, W - 2 * P), top = 200;
  const H = top + (ph ? ph + 110 : 80) + (tl.length - 1) * 96 + 70 + (bl.length - 1) * 54 + 140; size(H); glow(W * .8, -40, 900, ROSE, '33', H); glow(0, H, 900, '#5f0042', '66', H); grain(x, W, H);
  font(600, 40); x.fillStyle = ROSE; x.fillText(kicker, P, 150);
  if (img) { const X = P - 36, w = W - 2 * X;
    x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 50; x.shadowOffsetY = 20; x.beginPath(); x.roundRect(X, top, w, ph, 52); x.fillStyle = '#5f0042'; x.fill(); x.restore();
    x.save(); x.beginPath(); x.roundRect(X, top, w, ph, 52); x.clip(); const b = ib, k = Math.min((w - 140) / b.w, (ph - 120) / b.h, 4); x.imageSmoothingQuality = 'high';
      x.drawImage(crisp(img, k), X + w / 2 - (b.x + b.w / 2) * k, top + ph / 2 - (b.y + b.h / 2) * k); x.restore();
    x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.roundRect(X, top, w, ph, 52); x.stroke(); }
  let y = put(tl, P, top + (ph ? ph + 110 : 80), 800, tp, 96, '#fff');
  put(bl, P, y + 70, 400, 38, 54, DIM); foot(H); return c;
}
async function drawCard({ pic, emoji, kicker, title, body, items, date }) {
  const W = 1080, H = 1350, c = document.createElement('canvas'), x = c.getContext('2d'), F = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  c.width = W; c.height = H; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (items) return drawRecords(c, x, F, { kicker, title, items });
  return drawFeature(c, x, F, { pic, emoji, kicker, title, body, date });
}
async function shareCard(o) {
  const c = await drawCard(o), file = o.file;
  let blob = await new Promise(ok => { try { c.toBlob(ok, 'image/png'); } catch { ok(null); } });
  if (!blob) return toast('Could not make the card.');
  const f = new File([blob], `${(file || '').replace(/[^\w ]+/g, '').trim() || 'card'}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = h('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
}
/* the log screen: chosen positions, and a full list to pick from */
function posField(v, keep) {
  const wrap = h('div.chips'), draw = () => wrap.replaceChildren(...(v.list_b ||= []).map(n => h('button.chip', { type: 'button', 'aria-pressed': 'true', 'aria-label': `Remove ${n}`, onclick: () => { v.list_b = v.list_b.filter(x => x !== n); keep(); draw(); } }, n)),
    h('button.chip.new', { type: 'button', onclick: () => posPicker(v.list_b, sel => { v.list_b = sel; keep(); draw(); }) }, v.list_b.length ? 'Change' : 'Choose'));
  draw(); return h('div.f', null, h('span', null, label('list_b')), wrap);
}
function posPicker(chosen, done) {
  let sel = [...chosen], q = '', open = null, making = false; const u = usage();
  const known = new Set(S.pos.map(p => pkey(p.name))), other = [...u.keys()].filter(k => !known.has(k)).map(k => { const n = S.entries.flatMap(e => e.list_b || []).find(x => pkey(x) === k); return { id: 'x:' + k, name: n, grp: 'Other', who: 'both', about: 'Logged before this list existed.' }; });
  const all = [...S.pos, ...other], minOrd = g => Math.min(...all.filter(p => p.grp === g).map(p => p.grp === 'Other' ? 1e9 : p.ord ?? 0)), groups = ['Recent', ...[...new Set(all.map(p => p.grp))].sort((a, b) => minOrd(a) - minOrd(b))];
  let tab = u.size ? 'Recent' : groups[1];
  const list = h('div.list'), tabs = h('div.tabs2'), search = h('input', { type: 'search', placeholder: 'Search', 'aria-label': `Search ${label('list_b')}`, oninput: e => { q = e.target.value; draw(); } });
  const close = () => { ov.remove(); }, finish = () => { close(); done(sel); };
  const row = p => { const on = sel.some(x => pkey(x) === pkey(p.name)), n = u.get(pkey(p.name))?.n, isOpen = open === p.id;
    return h('div.prow', null, h('div.pline', null,
      h('button.pick', { type: 'button', 'aria-pressed': String(on), onclick: () => { sel = on ? sel.filter(x => pkey(x) !== pkey(p.name)) : [...sel, p.name]; draw(); } }, picNode(p), h('span.pt', null, h('b', null, p.name), h('span.dim', null, n ? `${n}×` : 'Not tried yet')), h('span.tick', { 'aria-hidden': 'true' }, on ? svg('M5 12.5l4.5 4.5L19 7') : null)),
      h('button.info', { type: 'button', 'aria-label': `About ${p.name}`, 'aria-expanded': String(isOpen), onclick: () => { open = isOpen ? null : p.id; draw(); } }, svg('M12 11v6M12 7.5v.01', '<circle cx="12" cy="12" r="9"/>'))),
      isOpen ? h('div.pabout', null, h('p', null, p.about || 'No description yet.'), p.id.startsWith('x:') || p.pic ? null : picButton(p, draw)) : null); };
  const form = () => { const name = h('input', { type: 'text', id: 'pnm', placeholder: 'Name' }), about = h('textarea', { id: 'pab', placeholder: 'How it works, in a line or two' }), err = h('p.err', { role: 'alert' }), file = h('input', { type: 'file', accept: 'image/*', id: 'ppic' });
    let grp = tab === 'Recent' || tab === 'Other' ? groups.find(g => g !== 'Recent' && g !== 'Other') || 'Mine' : tab, who = 'both';
    const gbox = h('div.chips'), gd = () => gbox.replaceChildren(...[...new Set([...groups.filter(g => g !== 'Recent' && g !== 'Other'), grp])].map(g => h('button.chip', { type: 'button', 'aria-pressed': String(g === grp), onclick: () => { grp = g; gd(); } }, g)), h('button.chip.new', { type: 'button', onclick: ev => { const i = h('input', { type: 'text', placeholder: 'New group, then return', onkeydown: y => { if (y.key === 'Enter') { y.preventDefault(); i.blur(); } }, onblur: () => { if (i.value.trim()) grp = i.value.trim().slice(0, 40); gd(); } }); ev.currentTarget.replaceWith(i); i.focus(); } }, '+ New')); gd();
    const wbox = h('div.chips'), WHO = [['both', 'Together'], ['oral_her', `Oral for ${label('them')}`], ['oral_him', `Oral for ${label('me')}`], ['solo_her', `${label('them')} solo`], ['solo_him', `${label('me')} solo`], ['ff', `${label('them')} with another woman`], ['group', 'Three or more']], wd = () => wbox.replaceChildren(...WHO.map(([k, t]) => h('button.chip', { type: 'button', 'aria-pressed': String(k === who), onclick: () => { who = k; wd(); } }, t))); wd();
    const save = async () => { const n = name.value.trim().slice(0, 80); if (!n) return void (err.textContent = 'Give it a name.'); if (all.some(p => pkey(p.name) === pkey(n))) return void (err.textContent = 'That name is already on the list.');
      const { data, error } = await db.from('positions').insert({ name: n, grp, who, about: about.value.trim().slice(0, 1500) || null, mine: true, ord: 1000 + S.pos.length }).select().single();
      if (error) return void (err.textContent = 'Did not save. Check your connection and try again.');
      S.pos.push(data); all.push(data); if (!groups.includes(grp)) groups.push(grp); if (file.files[0]) await setPic(data, file.files[0]); sel = [...sel, data.name]; making = false; tab = grp; draw(); toast(`Added ${data.name}`); };
    return h('div', null, h('label.f', { style: 'margin-top:0' }, h('span', null, 'Name'), name), h('div.f', null, h('span', null, 'Group'), gbox), h('div.f', null, h('span', null, 'Who it involves'), wbox), h('label.f', null, h('span', null, 'Description'), about), h('label.f', null, h('span', null, 'Picture (optional)'), file), err,
      h('div.row', { style: 'margin-top:22px' }, h('button.btn', { type: 'button', onclick: () => { making = false; draw(); } }, 'Cancel'), h('button.btn.go', { type: 'button', onclick: save }, 'Add it'))); };
  const draw = () => {
    if (making) { list.hidden = tabs.hidden = search.hidden = mk.hidden = bar.hidden = true; body.replaceChildren(form()); return; }
    list.hidden = tabs.hidden = search.hidden = mk.hidden = bar.hidden = false; body.replaceChildren();
    tabs.replaceChildren(...groups.filter(g => g !== 'Recent' || u.size).map(g => h('button.chip', { type: 'button', 'aria-pressed': String(!q && g === tab), onclick: () => { tab = g; q = search.value = ''; draw(); } }, g)));
    const w = pkey(q), rows = w ? all.filter(p => pkey(p.name).includes(w) || pkey(p.about).includes(w)) : tab === 'Recent' ? all.filter(p => u.has(pkey(p.name))).sort((a, b) => u.get(pkey(b.name)).last < u.get(pkey(a.name)).last ? -1 : 1).slice(0, 20) : all.filter(p => p.grp === tab).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0) || a.name.localeCompare(b.name));
    list.replaceChildren(...(rows.length ? rows.map(row) : [h('p.dim', { style: 'padding:16px 0' }, 'Nothing matches.')]));
    cnt.textContent = sel.length ? `${sel.length} chosen` : '';
  };
  const bar = h('div.save', null, h('button.btn.main', { onclick: () => finish() }, 'Done')), body = h('div'), cnt = h('span.dim.small'), mk = h('button.btn', { type: 'button', style: 'margin-top:18px', onclick: () => { making = true; draw(); } }, 'Make your own');
  const ov = h('div.sheet.picker', { role: 'dialog', 'aria-modal': 'true', 'aria-label': label('list_b') }, h('div.page', null, h('div.top', null, h('h1', null, label('list_b'), h('small', null, cnt)), h('button.round', { 'aria-label': 'Close without changes', onclick: close }, svg('M6 6l12 12M18 6L6 18'))),
    search, tabs, list, body, mk), bar);
  document.body.append(ov); draw();
}
/* pictures for many positions at once, matched by file name: Anvil.png goes on Anvil */
function picsBox() {
  const out = h('p.dim.small', { style: 'margin:10px 4px 0' }), norm = t => pkey(t).replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '');
  const f = h('input', { type: 'file', accept: 'image/*,.json,application/json', multiple: true, hidden: true, onchange: async () => {
    const pack = [...f.files].find(x => /\.json$/i.test(x.name));
    /* a picture pack: one file of { position name: picture } */
    if (pack) { let data; try { data = JSON.parse(await pack.text()); } catch { out.textContent = 'That file could not be read.'; f.value = ''; return; }
      const list = Object.entries(data).filter(([, v]) => typeof v === 'string' && v.startsWith('data:image/')), miss = []; let ok = 0, fail = 0;
      for (const [n, pic] of list) { const p = S.pos.find(q => pkey(q.name) === pkey(n)); if (!p) { miss.push(n); continue; } if (p.pic === pic) { ok++; continue; }
        const { error } = await db.from('positions').update({ pic }).eq('id', p.id); if (error) fail++; else { p.pic = pic; ok++; } out.textContent = `Saving ${ok} of ${list.length}…`; }
      const msg = `${ok} pictures saved.${fail ? ` ${fail} did not save: check your connection and load the file again.` : ''}${miss.length ? ` No match for ${plural(miss.length, 'name')}.` : ''}`; f.value = ''; render(); toast(msg); return; }
    const files = [...f.files], miss = []; let ok = 0; out.textContent = `Saving 0 of ${files.length}…`;
    for (const x of files) { const p = S.pos.find(q => norm(q.name) === norm(x.name)); if (!p) { miss.push(x.name); continue; } if (await setPic(p, x)) ok++; out.textContent = `Saving ${ok} of ${files.length}…`; }
    out.textContent = `${ok} saved.${miss.length ? ` No match for: ${miss.join(', ')}.` : ''}`; f.value = ''; } });
  return h('div', null, f, h('p.dim.small', { style: 'margin:0 4px 12px' }, `${S.pos.filter(p => p.pic).length} of ${S.pos.length} have one. Name each file after its position, like "Anvil.png", and choose them all at once. A picture pack file (.json) works too.`), h('button.btn', { onclick: () => f.click() }, 'Add pictures'), out);
}
/* her other partners. Men: positions that need a man can be featured while you are locked. Women: girl-girl ones. Two or more: threesomes. */
function partnerBox() {
  let sex = 'm';
  const name = h('input', { type: 'text', placeholder: 'Their name', 'aria-label': 'Partner name', enterkeyhint: 'done', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
  const add = () => { const n = name.value.trim().slice(0, 60); if (!n) return; (S.set.partners ||= []).push({ name: n, sex, on: true }); saveSettings(); render(); };
  const sx = h('div.seg', { role: 'group', 'aria-label': 'Partner is a' }), sd = () => sx.replaceChildren(...[['m', 'Man'], ['f', 'Woman']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(sex === k), onclick: () => { sex = k; sd(); } }, t))); sd();
  return h('div', null, partners().map((p, i) => h('div', null, h('button.sw', { 'aria-pressed': String(!!p.on), onclick: () => { p.on = !p.on; saveSettings(); render(); } }, `${p.name} (${p.sex === 'f' ? 'woman' : 'man'}) is active`, h('i')), h('button.link', { onclick: () => { S.set.partners.splice(i, 1); saveSettings(); render(); } }, `Remove ${p.name}`))),
    h('p.dim.small', { style: 'margin:10px 4px 12px' }, `An active man lets positions that need a man be featured while you are ${label('timer').toLowerCase()}. An active woman lets girl-girl ones be featured. Threesomes need two active. The log screen asks who it was with.`),
    sx, h('div.row', { style: 'margin-top:10px' }, name, h('button.btn', { style: 'flex:0 0 auto;width:auto', onclick: add }, 'Add')));
}

/* films come from the guide app: picking one brings its genres and stars along */
const filmOf = t => t && S.films.find(f => f.title.toLowerCase() === t.trim().toLowerCase());
const filmLine = f => [f.mins && `${f.mins} min`, f.studio, f.genres.join(', ')].filter(Boolean).join(' · ');
function filmPicker(v, keep) {
  const box = h('div'), i = h('input', { type: 'text', id: 'film', autocomplete: 'off', placeholder: S.films.length ? 'Type a film or pick one' : '', value: v.film || '', oninput: x => { v.film = x.target.value; keep(); draw(); } });
  const draw = () => {
    const f = filmOf(v.film), q = (v.film || '').toLowerCase().trim(), logged = new Set(S.entries.map(e => e.film?.toLowerCase()));
    if (f) return box.replaceChildren(h('p.dim.small', { style: 'margin:8px 0 0' }, filmLine(f)));
    const hit = S.films.filter(x => !q || x.title.toLowerCase().includes(q)).sort((a, b) => (a.seen || logged.has(a.title.toLowerCase())) - (b.seen || logged.has(b.title.toLowerCase())) || a.title.localeCompare(b.title));
    box.replaceChildren(h('div.chips', { style: 'margin-top:10px' }, hit.slice(0, 6).map(x => h('button.chip', { type: 'button', onclick: () => { v.film = i.value = x.title; keep(); draw(); } }, x.title))), hit.length > 6 ? h('p.dim.small', { style: 'margin:8px 0 0' }, `${hit.length - 6} more. Type part of the name to find one.`) : '');
  };
  draw(); return h('div.f', null, h('label', null, h('span.lab', null, 'Film'), i), box);
}
/* what was watched, and how those sessions went */
function seenStats() {
  const n = S.entries.filter(e => e.list_f?.length); if (!n.length) return null;
  const rows = (k, min) => { const m = new Map(), hide = S.set.hide?.[k] || []; for (const e of n) for (const x of e[k] || []) if (!hide.includes(x)) m.set(x, [...(m.get(x) || []), e]); return [...m].filter(x => x[1].length >= min).sort((a, b) => b[1].length - a[1].length); };
  const line = es => { const m = es.map(e => e.minutes).filter(x => x != null); return `${es.length}×${m.length ? `, ${Math.round(m.reduce((a, b) => a + b, 0) / m.length)} min average` : ''}, ${label('them')} ${Math.round(100 * es.filter(e => e.count_b).length / es.length)}%`; };
  const table = (t, rs) => rs.length ? [t ? h('h2', null, t) : null, rs.map(([x, es]) => h('div.past.wide', null, h('b', null, x), h('span.dim', null, line(es))))] : null;
  const rest = S.entries.filter(e => !e.list_f?.length && yearOf(e) >= yearOf(n.at(-1)));
  return h('details', null, h('summary.link', null, `${label('list_f')}: ${n.length} recorded`), table('', [['With', n], ['Without', rest]].filter(x => x[1].length)), table('Kinds', rows('list_f', 1)), table(label('list_g'), rows('list_g', 2)),
    h('p.dim.small', null, `The last figure is how often ${label('them')} had at least one under ${label('count')}. Tags show once they come up twice.`));
}
/* what the film nights add up to */
function filmStats() {
  const n = S.entries.filter(e => e.film_night); if (!n.length) return null;
  const avg = a => { const m = a.map(e => e.minutes).filter(x => x != null); return m.length ? Math.round(m.reduce((x, y) => x + y, 0) / m.length) : null; };
  const group = k => { const m = new Map(); for (const e of n) for (const x of filmOf(e.film)?.[k] || []) m.set(x, [...(m.get(x) || []), e]); return [...m].filter(x => x[1].length > 1).sort((a, b) => b[1].length - a[1].length || (avg(b[1]) || 0) - (avg(a[1]) || 0)).slice(0, 8); };
  const table = (t, rows) => rows.length ? [h('h2', null, t), rows.map(([x, es]) => h('div.past.wide', null, h('b', null, x), h('span.dim', null, `${es.length} nights, ${avg(es) ?? '?'} min average`)))] : null;
  return h('details', null, h('summary.link', null, `${label('film')}: ${n.length} recorded`), h('p.dim', null, `${avg(n) ?? '?'} min average, against ${avg(S.entries.filter(e => !e.film_night && yearOf(e) >= yearOf(n.at(-1)))) ?? '?'} for the rest.`),
    n.map(e => h('button.item', { onclick: () => viewEntry(e) }, h('div.d', null, show(e.started_at, e.tz, { day: 'numeric' }), h('span', null, show(e.started_at, e.tz, { month: 'short' }))), h('div.t', null, e.film || 'No film added'), h('div.m', null, [show(e.started_at, e.tz, { year: 'numeric' }), e.minutes != null && `${e.minutes} min`].filter(Boolean).join(' · ')))),
    table('Genres', group('genres')), table('Stars', group('stars')), h('p.dim.small', null, 'Genres and stars show once they come up on two nights.'));
}

/* ---------- log or edit an entry ---------- */
/* a finished session, read only; Edit opens the form */
/* ---------- records ----------
   Session records, plus day, week and month records. Each has gold, silver and bronze: higher value first, on a tie the earlier one keeps the place.
   A day, week or month record shows on the last session of that period. */
const MEDAL = ['🥇', '🥈', '🥉'], PLACE = ['1st', '2nd', '3rd'];
const sunday = d => addDay(d, -new Date(d + 'T12:00:00Z').getUTCDay());
const SCOPES = { session: [e => e.id, 'one session'], day: [e => dayOf(e), 'a day'], week: [e => sunday(dayOf(e)), 'a week'], month: [e => dayOf(e).slice(0, 7), 'a month'] };
function RECS() {
  const c = label('count').toLowerCase(), them = label('them'), per = [];
  for (const s of ['day', 'week', 'month']) per.push(
    { k: 's_' + s, scope: s, m: 'Sessions', n: `Most sessions in ${SCOPES[s][1]}`, v: es => es.length, f: v => plural(v, 'session') },
    { k: 't_' + s, scope: s, m: `${them}'s ${c}`, n: `Most ${c} for ${them} in ${SCOPES[s][1]}`, v: es => sum(es.map(e => e.count_b || 0)), f: v => nOf(v, c) },
    { k: 'm_' + s, scope: s, m: 'Time together', n: `Most time together in ${SCOPES[s][1]}`, v: es => sum(es.map(e => e.minutes || 0)), f: v => durText(v * 6e4) });
  return [
    { k: 'them', scope: 'session', m: `${them}'s ${c}`, n: `Most ${c} for ${them} in one session`, v: es => es[0].count_b || 0, f: v => nOf(v, c) },
    { k: 'long', scope: 'session', m: 'Session length', n: 'Longest session', v: es => es[0].minutes || 0, f: v => durText(v * 6e4) },
    { k: 'pos', scope: 'session', m: label('list_b'), n: `Most ${label('list_b').toLowerCase()} in one session`, v: es => (es[0].list_b || []).length, f: v => nOf(v, label('list_b').toLowerCase()) },
    { k: 'act', scope: 'session', m: label('list_a'), n: `Most ${label('list_a').toLowerCase()} in one session`, v: es => (es[0].list_a || []).length, f: v => nOf(v, label('list_a').toLowerCase()) }, ...per];
}
const whenOf = (g) => g.scope === 'session' ? show(g.es[0].started_at, g.es[0].tz, { day: 'numeric', month: 'short', year: 'numeric' }) : g.scope === 'day' ? showDay(g.key, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : g.scope === 'week' ? `Week of ${showDay(g.key, { day: 'numeric', month: 'short', year: 'numeric' })}` : showDay(g.key + '-15', { month: 'long', year: 'numeric' });
/* three places from a sorted list: gold, then at most one tie with gold, then each place must be lower than the one before,
   so a medal always means something (ten days with 2 sessions don't all get medals). */
function podiumOf(sorted) {
  /* and a medal has to beat the typical result: the middle value of everything logged for that record */
  const vs = sorted.map(g => g.v).sort((a, b) => a - b), mid = vs.length ? (vs[(vs.length - 1) >> 1] + vs[vs.length >> 1]) / 2 : 0, top = [];
  for (const g of sorted) { if (top.length === 3 || g.v <= mid) break; const last = top.at(-1);
    if (!last || (top.length === 1 && g.v === last.v) || g.v < last.v) top.push(g); }
  return top;
}
let podCache = null;
function podium() {
  if (podCache?.arr === S.entries) return podCache;
  const rs = RECS(), groups = {}, top = {}, of = new Map();
  for (const [sc, [key]] of Object.entries(SCOPES)) { const m = new Map(); for (const e of [...S.entries].sort((a, b) => a.started_at < b.started_at ? -1 : 1)) { const k = key(e); (m.get(k) || m.set(k, { key: k, scope: sc, es: [] }).get(k)).es.push(e); } groups[sc] = [...m.values()]; }
  for (const r of rs) {
    const gs = groups[r.scope].map(g => ({ ...g, v: r.v(g.es) })).filter(g => g.v > 0), t0 = g => g.es[0].started_at;
    top[r.k] = podiumOf([...gs].sort((a, b) => b.v - a.v || (t0(a) < t0(b) ? -1 : 1)));
    top[r.k].forEach((g, i) => { const last = g.es.at(-1), before = gs.filter(x => t0(x) < t0(g)), prev = i ? null : before.length ? Math.max(...before.map(x => x.v)) : null;
      (of.get(last.id) || of.set(last.id, []).get(last.id)).push({ r, place: i, v: g.v, g, prev }); });
  }
  return podCache = { arr: S.entries, rs, top, of };
}
/* new first places show on Today until opened; that is where the share card lives */
function recordAlerts() {
  const out = [], { rs, top } = podium();
  for (const r of rs) { const g = top[r.k][0]; if (!g) continue; const e = g.es.at(-1), x = podium().of.get(e.id)?.find(y => y.r.k === r.k && !y.place); if (!x) continue;
    out.push({ key: `s|${r.k}|${g.key}`, at: +new Date(e.started_at), e, title: recordTitle(x) }); }
  for (const r of lockRecords()) { const x = r.top[0];
    out.push({ key: `l|${r.k}|${x.t}`, at: x.end || x.t, title: r.card(x.v), body: `${x.when}.${r.prev ? ` The old best was ${r.f(r.prev)}.` : ''}`, open: () => lockRecordView(r), card: lockCard(r, true) }); }
  if (!S.set.recSeen) { S.set.recSeen = out.filter(a => a.at < Date.now() - 36 * 36e5).map(a => a.key); saveSettings(); }
  /* session records are grouped: one notification per session, opening its card */
  const fresh = out.filter(a => !S.set.recSeen.includes(a.key)), bySes = new Map(), rest = [];
  for (const a of fresh) a.e ? (bySes.get(a.e.id) || bySes.set(a.e.id, []).get(a.e.id)).push(a) : rest.push(a);
  return [...[...bySes.values()].map(as => ({ keys: as.map(a => a.key), title: as.length > 1 ? `${as.length} new records, ${show(as[0].e.started_at, as[0].e.tz, { weekday: 'long' })}` : as[0].title, session: as[0].e })), ...rest.map(a => ({ ...a, keys: [a.key] }))];
}
function recordAlert(a) {
  const seen = () => { S.set.recSeen = [...S.set.recSeen, ...a.keys].slice(-300); saveSettings(); };
  const card = a.card || { emoji: '🏆', kicker: 'New record', title: a.title, body: a.body, file: 'Record' };
  return h('button.card.due.recal', { onclick: () => { seen(); if (a.session) return openSessionCard(a.session); const img = h('img.cardpv', { alt: `${a.title}. ${a.body}` }); drawCard(card).then(c => { img.src = c.toDataURL('image/png'); });
    sheet('🏆 New record', [img, h('button.btn', { style: 'margin-top:14px', onclick: () => { closeSheet(); a.open(); } }, 'See the details')],
    async () => { await shareCard(card); closeSheet(); render(); }, () => { closeSheet(); render(); }, `Send to ${label('them')}`); } },
    h('b', null, `🏆 New record`), h('div', null, a.title), h('div.dim.small', null, 'Tap to open and share'));
}
const recordLine = (x, short) => {
  const best = podium().top[x.r.k][0], n = x.r.n.replace(/^./, c => c.toLowerCase()),
    when = x.r.scope === 'session' || (short && x.r.scope === 'day') ? '' : short ? `, ${x.r.scope === 'week' ? 'week of ' + showDay(x.g.key, { day: 'numeric', month: 'short' }) : showDay(x.g.key + '-15', { month: 'long' })}` : `, ${whenOf(x.g)}`;
  if (x.place && x.v === best.v) return `Equals the record${when}. ${whenOf(best)} got there first.`;
  return `${PLACE[x.place]}: ${n}${when}.${x.place ? ` The best is ${x.r.f(best.v)}.` : x.prev ? ` The old best was ${x.r.f(x.prev)}.` : ''}`;
};
const sessionMedals = e => [...(podium().of.get(e.id) || [])].sort((a, b) => a.place - b.place || podium().rs.indexOf(a.r) - podium().rs.indexOf(b.r));
const sessionCard = e => { const ms = sessionMedals(e); return { kicker: ms.some(x => !x.place) ? (Date.now() - new Date(e.started_at) < 7 * 864e5 ? (ms.filter(x => !x.place).length > 1 ? 'New records' : 'New record') : 'Record holder') : 'On the podium', title: show(e.started_at, e.tz, { weekday: 'long', day: 'numeric', month: 'long' }), file: 'Records',
  items: ms.map(x => { const val = x.r.f(x.v), m = val.match(/^([\d,]+) (.+)$/), best = podium().top[x.r.k][0];
    return { place: x.place, num: m ? m[1] : val, unit: m ? m[2] : '', metric: x.r.m, scope: { session: 'One session', day: 'In a day', week: 'In a week', month: 'In a month' }[x.r.scope],
      note: recordLine(x, true), v: x.v, cmpNum: (c => c == null ? null : (x.r.f(c).match(/^([\d,]+) /) || [, x.r.f(c)])[1])(x.place ? best.v : x.prev), cmp: x.place ? best.v : x.prev, cmpText: x.place ? (x.v === best.v ? `Ties the record of ${x.r.f(best.v)}` : `Record is ${x.r.f(best.v)}`) : x.prev ? `Old best ${x.r.f(x.prev)}` : null }; }) }; };
/* the session's card: a preview, then send */
function openSessionCard(e) {
  const card = sessionCard(e), img = h('img.cardpv', { alt: card.items.map(i => `${MEDAL[i.place]} ${i.num} ${i.unit}, ${i.metric}, ${i.scope}. ${i.note}`).join(' ') }); drawCard(card).then(c => { img.src = c.toDataURL('image/png'); });
  sheet('🏆 Records', [img, h('button.btn', { style: 'margin-top:14px', onclick: () => { closeSheet(); viewEntry(e); } }, 'See the session')], async () => { await shareCard(card); closeSheet(); render(); }, () => { closeSheet(); render(); }, `Send to ${label('them')}`);
}
const recordTitle = x => `${x.r.f(x.v)} in ${SCOPES[x.r.scope][1]}`.replace(/^(\d+h \d+m|\d+m) in one session$/, '$1, our longest session');
function recordsBox() {
  if (!S.entries.length) return null;
  const { rs, top } = podium(), short = (r, v) => r.f(v).replace(/ .*/, m => /\d/.test(m) ? m : '');
  return [h('h2', null, 'Records'), h('div.list', null,
    rs.filter(r => top[r.k].length).map(r => h('button.item', { onclick: () => viewEntry(top[r.k][0].es.at(-1)) }, h('div.d', null, '🥇'), h('div.t', null, r.f(top[r.k][0].v)),
      h('div.m', null, [r.n, whenOf(top[r.k][0]), ...top[r.k].slice(1).map((g, i) => `${MEDAL[i + 1]} ${short(r, g.v)}`)].join(' · ')))),
    h('p.dim.small', null, `${label('timer')} records are on the ${label('lockTab')} tab.`))];
}
function viewEntry(e) {
  const kv = (k, v) => v == null || v === '' || (Array.isArray(v) && !v.length) ? null : h('div.kv', null, h('span.dim', null, k), h('span', null, Array.isArray(v) ? v.join(', ') : String(v)));
  const pos = (e.list_b || []).map(n => S.pos.find(p => pkey(p.name) === pkey(n)) || { id: 'x', name: n, about: '' });
  const f = e.film && filmOf(e.film), place = [e.place_name, e.address && e.address !== e.place_name ? e.address : null].filter(Boolean).join(', ');
  sheet(show(e.started_at, e.tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), [
    h('p.dim', { style: 'margin:-14px 4px 18px' }, [show(e.started_at, e.tz, { hour: 'numeric', minute: '2-digit' }), e.minutes != null ? `${e.minutes} min` : null].filter(Boolean).join(', ')),
    sessionMedals(e).length ? [h('h2', { style: 'margin-top:0' }, 'Records'), h('div.list', null, sessionCard(e).items.map(i => h('div.recrow', null,
      h('div', null, h('b', null, `${MEDAL[i.place]} ${i.num}${i.unit ? ' ' + i.unit : ''}`)), h('div.dim.small', null, `${i.metric}, ${i.scope.toLowerCase()}.${i.cmpText ? ` ${i.cmpText}.` : ''}`)))),
      h('button.btn.addt', { onclick: () => { closeSheet(); openSessionCard(e); } }, 'Records card')] : null,
    pos.length ? [h('h2', { style: 'margin-top:0' }, label('list_b')), h('div.list', null, pos.map(p => h('div.vpos', null, picNode(p, true), h('div', null, h('b', null, p.name), p.about ? h('p.dim', null, p.about) : null))))] : null,
    h('h2', null, 'Details'), h('div.list', null, [
      kv(label('list_a'), e.list_a), kv(label('by'), e.started_by), e.partner ? kv('With', e.partner) : null,
      kv(`${label('them')}: ${label('count')}`, e.count_b), kv(`${label('me')}: ${label('count')}`, e.count_a),
      kv(label('list_e'), e.list_e), kv(label('list_c'), e.list_c), kv(label('list_h'), e.list_h), kv(label('list_f'), e.list_f), kv(label('list_g'), e.list_g),
      (e.nights || []).length ? kv('Night', e.nights.map(x => kind(x).night || kind(x).label || x)) : null, e.film ? kv('Film', e.film) : e.film_night ? kv(label('film'), 'Yes') : null, f ? kv('Film details', filmLine(f)) : null,
      kv(label('list_d'), e.list_d), kv('Place', place), kv('Notes', e.notes),
      kv('Apple Health', e.health_at ? 'Sent' : 'Not sent yet')].filter(Boolean))
  ], () => openEntry(e), closeSheet, 'Edit');
}
function openEntry(e, draft) {
  const isNew = !e, tz = e?.tz || draft?.tz || TZ();
  const v = draft ? { ...draft } : e ? structuredClone(e) : { list_a: [], list_b: [], list_c: [], list_d: [], list_e: [], list_f: [], list_g: [], list_h: [], count_a: 0, count_b: 0, minutes: null, started_by: null, film_night: false, film: '', notes: '', place_name: '', address: '', lat: null, lng: null };
  v.tz = tz;
  if (isNew && !draft) v.start = wall(new Date(Date.now() - (v.minutes || 0) * 6e4).toISOString(), tz); else if (!isNew) v.start = wall(e.started_at, tz);
  let touchedStart = !!draft || !isNew;
  /* a film can be picked on a movie night, or any time a porn movie was on */
  const wantsFilm = () => !!v.film_night || !!(S.set.filmTag && (v.list_f || []).includes(S.set.filmTag));
  let filmBox;
  const keep = () => { if (filmBox) filmBox.hidden = !wantsFilm(); if (isNew) store.set('draft', v); };
  const err = h('p.err', { role: 'alert' });

  const start_ = h('input', { type: 'datetime-local', id: 'start', value: v.start, oninput: x => { v.start = x.target.value; touchedStart = true; keep(); } });
  const mins = h('input', { type: 'number', id: 'mins', inputmode: 'numeric', min: 0, max: 1440, placeholder: 'Minutes', value: v.minutes ?? '', oninput: x => { v.minutes = x.target.value === '' ? null : Math.max(0, Math.round(+x.target.value)); if (!touchedStart) start_.value = v.start = wall(new Date(Date.now() - (v.minutes || 0) * 6e4).toISOString(), tz); keep(); } });
  const seg = (k, opts) => { const w = h('div.seg', { role: 'group' }), draw = () => w.replaceChildren(...opts.map(([val, t]) => h('button', { type: 'button', 'aria-pressed': String(v[k] === val), onclick: () => { v[k] = v[k] === val ? null : val; keep(); draw(); } }, t))); draw(); return w; };
  const step = (k, name) => { const n = h('b', { 'aria-live': 'polite' }, v[k]), set = d => { v[k] = Math.max(0, Math.min(50, v[k] + d)); n.textContent = v[k]; keep(); }; return h('div', null, h('span.lab', null, name), h('div.step', null, h('button', { type: 'button', 'aria-label': `Less, ${name}`, onclick: () => set(-1) }, '−'), n, h('button', { type: 'button', 'aria-label': `More, ${name}`, onclick: () => set(1) }, '+'))); };
  const chips = (k, first, one) => {
    const wrap = h('div.chips'); let open = false;
    const draw = () => {
      const o = options(k), on = (v[k] ||= []), list = open ? [...new Set([...on, ...o])] : [...new Set([...on, ...o.slice(0, first)])].sort((a, b) => o.indexOf(a) - o.indexOf(b));
      wrap.replaceChildren(...list.map(x => h('button.chip', { type: 'button', 'aria-pressed': String(on.includes(x)), onclick: () => { v[k] = on.includes(x) ? on.filter(y => y !== x) : one ? [x] : [...on, x]; keep(); draw(); } }, x)),
        ...(o.length > first ? [h('button.chip.new', { type: 'button', onclick: () => { open = !open; draw(); } }, open ? 'Show fewer' : `All ${o.length}`)] : []),
        h('button.chip.new', { type: 'button', onclick: ev => { const i = h('input', { type: 'text', 'aria-label': 'New option', placeholder: 'Type it, then return', enterkeyhint: 'done', onkeydown: y => { if (y.key === 'Enter') { y.preventDefault(); i.blur(); } }, onblur: () => { const t = i.value.trim(); if (t) { const same = o.find(z => z.toLowerCase() === t.toLowerCase()) || t; if (!o.includes(same)) { ((S.set.extra ||= {})[k] ||= []).push(same); saveSettings(); } if (!v[k].includes(same)) v[k] = one ? [same] : [...v[k], same]; keep(); } draw(); } }); ev.currentTarget.replaceWith(i); i.focus(); } }, '+ New'));
    };
    draw(); return h('div.f', null, h('span', null, label(k)), wrap);
  };
  /* film night */
  filmBox = h('div', { hidden: !wantsFilm() }, filmPicker(v, keep));
  let seen_ = chips('list_f', 6);
  const filmSw = h('button.sw', { type: 'button', 'aria-pressed': String(!!v.film_night), onclick: () => { v.film_night = !v.film_night; const ft = S.set.filmTag; if (ft && v.film_night && !(v.list_f ||= []).includes(ft)) { v.list_f = [...v.list_f, ft]; seen_.replaceWith(seen_ = chips('list_f', 6)); } filmSw.setAttribute('aria-pressed', String(v.film_night)); keep(); } }, label('film'), h('i'));
  /* themed nights from the plan (movie night, initiation night, ...). Movie night also sets film_night */
  const NK = (S.set.kinds || []).filter(k => k.night);
  v.nights = [...new Set([...(v.nights || []), ...(v.film_night ? ['movie'] : [])])];
  const nightWrap = h('div.chips'), drawNights = () => nightWrap.replaceChildren(...NK.map(k => h('button.chip', { type: 'button', 'aria-pressed': String(v.nights.includes(k.key)), onclick: () => {
    v.nights = v.nights.includes(k.key) ? v.nights.filter(x => x !== k.key) : [...v.nights, k.key];
    if (k.key === 'movie') { v.film_night = v.nights.includes('movie'); const ft = S.set.filmTag; if (ft && v.film_night && !(v.list_f ||= []).includes(ft)) { v.list_f = [...v.list_f, ft]; seen_.replaceWith(seen_ = chips('list_f', 6)); } }
    keep(); drawNights(); } }, k.night))); drawNights();
  const nightBox = NK.length ? h('div.f', null, h('span', null, 'Night'), nightWrap) : filmSw;
  /* place */
  const pn = h('input', { type: 'text', id: 'pn', placeholder: 'Name', value: v.place_name || '', oninput: x => { v.place_name = x.target.value; keep(); } }), pa = h('input', { type: 'text', id: 'pa', placeholder: 'Address', value: v.address || '', style: 'margin-top:8px', oninput: x => { v.address = x.target.value; keep(); } }), note = h('p.dim.small', { style: 'margin:8px 0' });
  const setPlace = p => { Object.assign(v, p); pn.value = v.place_name || ''; pa.value = v.address || ''; keep(); };
  let spot = null;
  const locate = async from => { note.textContent = 'Finding where you are…'; try { const p = await whereAmI(from); if (!S.sheet?.contains(note)) return; spot = { lat: p.lat, lng: p.lng }; setPlace(p); note.textContent = from ? 'Filled in from where you started it.' : 'Filled in from where you are now.'; } catch (x) { note.textContent = x.code === 1 ? 'Location is off for this app. Pick a place or type it.' : 'Could not find where you are. Pick a place or type it.'; } };
  const placeBox = h('div.f', null, h('span', null, 'Location'), h('div.chips', { style: 'margin-bottom:10px' }, (S.set.places || []).map(p => h('button.chip', { type: 'button', onclick: () => { setPlace({ place_name: p.name, address: p.address || '', lat: p.lat ?? spot?.lat ?? null, lng: p.lng ?? spot?.lng ?? null }); note.textContent = ''; } }, p.name)), h('button.chip.new', { type: 'button', onclick: () => locate() }, 'Where I am')), pn, pa, note);
  const notes = h('textarea', { id: 'notes', oninput: x => { v.notes = x.target.value; keep(); } }); notes.value = v.notes || '';


  sheet(isNew ? 'Log' : show(e.started_at, tz, { day: 'numeric', month: 'long', year: 'numeric' }), [
    h('div.row', null, h('label.f', { style: 'flex:2.3;margin-top:0' }, h('span', null, 'Started'), start_), h('label.f', { style: 'margin-top:0' }, h('span', null, 'Length'), mins)),
    tz !== TZ() ? h('p.dim.small', null, `Times are for ${tz.split('/')[1].replace('_', ' ')}.`) : null,
    nightBox,
    chips('list_a', 8),
    h('div.f', null, h('span', null, label('by')), seg('started_by', [[label('them'), label('them')], [label('me'), label('me')]])),
    partners().length ? h('div.f', null, h('span', null, 'With'), seg('partner', [[null, label('me')], ...partners().map(p => [p.name, p.name])])) : null,
    h('div.row.f', null, step('count_b', `${label('them')}: ${label('count')}`), step('count_a', `${label('me')}: ${label('count')}`)),
    S.set.labels?.list_h ? chips('list_h', 5, true) : null, chips('list_c', 6), seen_, v.list_g?.length ? chips('list_g', 8) : null, filmBox, chips('list_d', 5), posField(v, keep), chips('list_e', 5), placeBox,
    h('label.f', null, h('span', null, 'Notes'), notes), err,
    isNew ? null : [e.state ? null : healthLink(e), del(async () => { const { error } = await db.from('entries').delete().eq('id', e.id); if (error) return toast('Could not delete it.'); S.entries = S.entries.filter(x => x.id !== e.id); S.open = S.open.filter(x => x.id !== e.id); closeSheet(); render(); toast('Deleted'); })]
  ], async () => {
    if (!v.start) return void (err.textContent = 'Add a start time.');
    if (!v.list_a.length) return void (err.textContent = `Pick at least one under "${label('list_a')}".`);
    const at = fromWall(v.start, tz);
    if (new Date(at) > Date.now() + 6e4) return void (err.textContent = 'That start time is in the future.');
    const uniq = k => [...new Set(v[k] || [])];
    const row = { state: null, started_at: at, tz, minutes: v.minutes, started_by: v.started_by, partner: v.partner || null, count_a: v.count_a, count_b: v.count_b, list_a: uniq('list_a'), list_b: uniq('list_b'), list_c: uniq('list_c'), list_d: uniq('list_d'), list_e: uniq('list_e'), list_f: uniq('list_f'), list_g: uniq('list_g'), list_h: uniq('list_h'), film_night: !!v.film_night, nights: (v.nights || []).filter(x => x !== 'movie' || v.film_night), film: wantsFilm() && v.film?.trim() || null, notes: v.notes?.trim() || null, place_name: v.place_name?.trim() || null, address: v.address?.trim() || null, lat: v.lat ?? null, lng: v.lng ?? null };
    const { data, error } = isNew ? await db.from('entries').insert(row).select().single() : await db.from('entries').update(row).eq('id', e.id).select().single();
    if (error) return void (err.textContent = 'Did not save. Nothing is lost: check your connection and tap Save again.');
    S.entries = [data, ...S.entries.filter(x => x.id !== data.id)].sort((a, b) => a.started_at < b.started_at ? 1 : -1);
    S.open = S.open.filter(x => x.id !== data.id);
    if (isNew) store.set('draft', null);
    learnPlace(row);
    if (isNew || e.state) S.tab = 'home';
    closeSheet(); render(); toast('Saved');
  }, () => { if (isNew) store.set('draft', null); closeSheet(); });
  if (isNew && !v.place_name) locate();
  else if (e?.state && !v.place_name && v.address) { setPlace(fromAddress(v.address)); note.textContent = 'Filled in from where you started it.'; }
  else if (e?.state && !v.place_name && v.lat != null) locate({ lat: v.lat, lng: v.lng });
}
/* remember a named spot the first time it is used with a location */
function learnPlace(r) {
  if (!r.place_name) return;
  const ps = (S.set.places ||= []), p = ps.find(x => x.name.toLowerCase() === r.place_name.toLowerCase());
  if (p) { if (p.lat != null || r.lat == null) return; p.lat = r.lat; p.lng = r.lng; if (!p.address) p.address = r.address; }
  else ps.push({ name: r.place_name, address: r.address, lat: r.lat, lng: r.lng });
  saveSettings();
}

/* ---------- Apple Health, through a Shortcut on the phone ---------- */
const healthUrl = list => `shortcuts://run-shortcut?name=${encodeURIComponent(label('health'))}&input=text&text=${encodeURIComponent(list.map(e => wall(e.started_at, TZ()).replace('T', ' ')).join('\n'))}`;
async function markSent(ids, at) {
  const { error } = await db.from('entries').update({ health_at: at }).in('id', ids);
  if (error) { toast('Could not update Daybook. Check your connection.'); return false; }
  for (const e of S.entries) if (ids.includes(e.id)) e.health_at = at;
  return true;
}
function healthLink(e) {
  return h('a.btn', { style: 'margin-top:20px', href: healthUrl([e]), onclick: async () => { await markSent([e.id], new Date().toISOString()); closeSheet(); render(); } }, e.health_at ? 'Send to Health again' : 'Add to Apple Health');
}
/* one button for everything not sent yet, oldest first, with a way to take it back */
function syncCard() {
  const todo = S.entries.filter(e => !e.health_at).reverse(), last = store.get('sent');
  if (todo.length) return h('a.btn.go', { id: 'sync', style: 'margin-top:14px', href: healthUrl(todo), onclick: async ev => {
    if (ev.currentTarget.dataset.busy) return ev.preventDefault();
    ev.currentTarget.dataset.busy = 1;
    const ids = todo.map(e => e.id);
    if (await markSent(ids, new Date().toISOString())) store.set('sent', ids);
    render();
  } }, `Sync ${todo.length} to Apple Health`);
  if (last?.length) return h('div.card', { id: 'sent', style: 'margin-top:14px' }, h('div', null, `Sent ${last.length} to Apple Health. Did the shortcut finish?`),
    h('div.row', { style: 'margin-top:12px' }, h('button.btn', { onclick: async () => { if (await markSent(last, null)) store.set('sent', null); render(); } }, 'No, undo'), h('button.btn', { onclick: () => { store.set('sent', null); render(); } }, 'Yes')));
  return null;
}

/* ---------- cover and Face ID ---------- */
const cover = $('#cover'); let locked = false;
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function faceOn() {
  try {
    const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Daybook' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Daybook', displayName: 'Daybook' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 6e4 } });
    store.set('face', b64(c.rawId)); render(); toast('Face ID is on');
  } catch { toast('Face ID was not set up.'); }
}
async function unlock() {
  try { await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: un64(store.get('face')) }], userVerification: 'required', timeout: 6e4 } }); locked = false; cover.hidden = true; if (S.user && !S.sheet) load().then(render).catch(() => {}); } catch {}
}
function lock() { if (S.user && store.get('face')) { locked = true; $('#unlock').hidden = $('#unlockOut').hidden = false; } cover.hidden = false; }
$('#unlock').onclick = unlock;
$('#unlockOut').onclick = async () => { await db.auth.signOut(); store.set('face', null); location.reload(); };
let away = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { away = Date.now(); cover.hidden = false; $('#unlock').hidden = $('#unlockOut').hidden = true; }
  else if (locked || (store.get('face') && Date.now() - away > 6e4)) { lock(); unlock(); }
  else { cover.hidden = true; if (S.user && !S.sheet && Date.now() - away > 1e4) load().then(render).catch(() => {}); }
});
setInterval(() => { const o = S.timers.find(t => !t.ended_at), c = $('#clock'); if (o && c && !document.hidden) c.replaceWith(clockNode(lockedNow())); }, 15e3);

/* ---------- start ---------- */
async function start() {
  const { data } = await db.auth.getSession();
  if (!data.session) return signIn();
  S.user = data.session.user;
  if (store.get('face')) { lock(); }
  app.replaceChildren(h('main.page', { style: 'padding-top:40vh;text-align:center' }, h('p.dim', null, 'Loading…')));
  try { await load(); } catch { app.replaceChildren(h('main.page', { style: 'padding-top:35vh;text-align:center' }, h('p', null, 'Could not load. Check your connection.'), h('button.btn', { onclick: start }, 'Try again'))); return; }
  render();
  const d = store.get('draft'); if (d?.start) { openEntry(null, d); toast('Picked up where you left off'); }
}
start();
