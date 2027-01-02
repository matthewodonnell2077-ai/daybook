'use strict';
/* Storage for Lift Log. Every document is kept on the phone first, so logging works with no signal, then sent to the
   account when there is one. app.js sees a small document store: doc(path) and collection(name). */
(() => {
  const URL_ = 'https://rwgprhluuakkdejfhsbv.supabase.co', KEY = 'sb_publishable_wrpKvCZPKIfewG65Ew5M6g_XDcg2cK-';
  const sb = (window.__mock || window.supabase).createClient(URL_, KEY, { auth: { storageKey: 'lift-auth' } });
  const $ = i => document.getElementById(i);
  const get = k => { try { return JSON.parse(localStorage.getItem('lift_' + k)); } catch { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem('lift_' + k) : localStorage.setItem('lift_' + k, JSON.stringify(v)); return true; } catch { return false; } };
  let docs = get('docs') || {}, out = get('out') || {}, since = get('since'), uid = get('uid'), subs = [], busy = null, open_;
  const ready = new Promise(r => open_ = r);

  const snap = p => ({ id: p.split('/')[1], exists: p in docs, data: () => docs[p], metadata: { fromCache: false, hasPendingWrites: p in out } });
  const list = c => ({ docs: Object.keys(docs).filter(p => p.startsWith(c + '/')).sort().map(snap), metadata: { fromCache: false } });
  const tell = paths => { const c = new Set(paths.map(p => p.split('/')[0])); for (const s of subs) if (paths.includes(s.path) || c.has(s.path)) s.f(); };
  const note = () => { const n = Object.keys(out).filter(p => p !== 'draft/current').length, e = $('net'); if (e) { e.hidden = !n; e.textContent = n ? 'Saved on this phone, waiting for signal to sync' : ''; } };

  async function write(path, data) {
    const old = docs[path], had = path in docs;
    if (data == null) delete docs[path]; else docs[path] = JSON.parse(JSON.stringify(data));
    out[path] = Date.now() + Math.random();
    if (!put('docs', docs) || !put('out', out)) { if (had) docs[path] = old; else delete docs[path]; throw { code: 'quota_exceeded' }; }
    tell([path]); note(); sync();
  }
  /* send what changed here, then fetch what changed elsewhere */
  function sync() {
    if (busy) { busy.again = true; return busy; }
    const run = (async () => {
      const { data: { session } } = await sb.auth.getSession(); if (!session) return false;
      for (const path of Object.keys(out)) {
        const mark = out[path], { error } = await sb.from('lift_docs').upsert({ path, user_id: session.user.id, data: path in docs ? docs[path] : null }, { onConflict: 'user_id,path' });
        if (error) { console.warn('sync', error.message); return false; }
        if (out[path] === mark) delete out[path]; put('out', out);
      }
      let from = since, changed = [], last = since;
      for (let at = 0; ; at += 500) {
        let s = sb.from('lift_docs').select('path,data,updated_at'); if (from) s = s.gte('updated_at', from);
        const { data, error } = await s.order('updated_at').order('path').range(at, at + 499); if (error) { console.warn('sync', error.message); return false; }
        for (const r of data) { last = r.updated_at; if (r.path in out || JSON.stringify(docs[r.path] ?? null) === JSON.stringify(r.data)) continue; if (r.data == null) delete docs[r.path]; else docs[r.path] = r.data; changed.push(r.path); }
        if (data.length < 500) break;
      }
      if (changed.length) put('docs', docs); since = last; put('since', since); if (changed.length) tell(changed); return true;
    })().catch(e => { console.warn('sync', e); return false; });
    busy = run; run.finally(() => { const again = busy.again; busy = null; note(); if (again) sync(); }); return run;
  }

  const DB = {
    doc: path => ({ get: async () => snap(path), set: d => write(path, d), delete: () => write(path, null), onSnapshot: f => { const s = { path, f: () => f(snap(path)) }; subs.push(s); setTimeout(s.f); return () => subs = subs.filter(x => x !== s); } }),
    collection: c => ({ limit() { return this; }, add: d => write(c + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), d), onSnapshot: f => { const s = { path: c, f: () => f(list(c)) }; subs.push(s); setTimeout(s.f); return () => subs = subs.filter(x => x !== s); } }),
  };
  window.claude = { use: async n => n === 'db' ? (await ready, DB) : null };

  /* sleep and daily health numbers uploaded by the iPhone Shortcuts */
  window.liftFeed = async () => {
    await ready; const rows = [], page = async q => { for (let a = 0; ; a += 1000) { const { data, error } = await q().range(a, a + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) return; } };
    await page(() => sb.from('sleep').select('night,asleep,updated_at').gte('night', '2026-12-27').order('night'));
    await page(() => sb.from('health_days').select('day,metric,value,updated_at').order('day').order('metric'));
    return rows.map(r => r.night ? { d: new Date(Date.parse(r.night + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10), m: 'sleep', v: +(r.asleep / 60).toFixed(2), u: r.updated_at } : { d: r.day, m: r.metric, v: +r.value, u: r.updated_at });
  };

  /* background signals for the Compare page, worked out in the database: neutral names and numbers only */
  window.liftSignals = async days => { await ready; const { data, error } = await sb.rpc('lift_signals', { p_days: days }); if (error) throw error; return data; };

  /* Apple Fitness workouts. from = '' loads everything. */
  window.liftWorkouts = async from => { await ready; const rows = []; for (let a = 0; ; a += 1000) { let q = sb.from('workouts').select('started,type,minutes,kj,km,hr,hrmax,effort,src'); if (from) q = q.gte('started', from); const { data, error } = await q.order('started').range(a, a + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) return rows; } };
  /* loads the workouts from the Apple Health export, once per account */
  window.liftHistory = async rows => {
    const old = rows.filter(r => r.src === 'import'), need = [!old.some(r => r.started < '2024') && 'history-a', !old.some(r => r.started >= '2024') && 'history-b'].filter(Boolean);
    for (const f of need) { const { error } = await sb.functions.invoke(f, { method: 'POST' }); if (error) throw error; }
    if (need.length) sync(); return need.length > 0;
  };

  /* ---- sign in ---- */
  function gate(msg) {
    const g = $('gate'); g.hidden = false;
    g.innerHTML = '<h1>Lift Log</h1><form><label>Email<input type="email" id="em" autocomplete="username" required></label><label>Password<input type="password" id="pw" autocomplete="current-password" required></label><p role="alert" id="er"></p><button>Sign in</button></form>';
    $('em').value = get('em') || ''; $('er').textContent = msg || 'Use your Daybook email and password.';
    g.querySelector('form').onsubmit = async ev => {
      ev.preventDefault(); const b = g.querySelector('button'), email = $('em').value.trim(); b.disabled = true; $('er').textContent = '';
      const { data, error } = await sb.auth.signInWithPassword({ email, password: $('pw').value }).catch(() => ({ error: { message: '' } })); b.disabled = false;
      if (error) { $('er').textContent = /invalid login/i.test(error.message) ? 'That email and password do not match.' : 'Could not sign in. Check your signal and try again.'; return; }
      if (uid && uid !== data.user.id) { docs = {}; out = {}; since = null; put('docs', null); put('out', null); put('since', null); }
      uid = data.user.id; put('uid', uid); put('em', email); g.hidden = true; g.innerHTML = ''; first();
    };
  }
  async function first() {
    if (!Object.keys(docs).length) { $('sub').textContent = 'Fetching your log'; await sync(); }
    if (!docs['config/program']) { $('sub').textContent = since ? 'No data here yet. Open the old Lift Log in Claude and tap Copy my data, then reopen this app.' : 'Could not fetch your log. Check your signal, then reopen the app.'; if (!Object.keys(docs).length) { setTimeout(first, 15000); return; } }
    open_(); note(); sync();
  }
  document.addEventListener('DOMContentLoaded', async () => {
    $('out').onclick = async () => { const b = $('out'); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = Object.keys(out).length ? 'Some changes have not synced and would be lost. Tap to sign out anyway' : 'Tap again to sign out'; return; } await sb.auth.signOut({ scope: 'local' }).catch(() => {}); for (const k of Object.keys(localStorage)) if (/^(lift_|ll_|lift-auth)/.test(k)) localStorage.removeItem(k); location.reload(); };
    if (uid) first();
    const { data: { session }, error } = await sb.auth.getSession().catch(() => ({ data: {}, error: 1 }));
    if (!session && !uid) gate(); else if (!session && !error && navigator.onLine) gate('Please sign in again. Nothing on this phone is lost.');
  });
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && uid) { sync(); build(); } });

  /* ---- updates: version.txt holds the newest build ---- */
  const BUILD = (document.currentScript.src.match(/[?&]v=([\w.-]+)/) || [])[1];
  function build() { fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { t = t.trim(); if (/^\d+$/.test(t) && t !== BUILD && get('reloaded') !== t) { put('reloaded', t); location.reload(); } }).catch(() => {}); }
  build(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
