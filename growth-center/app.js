/* CampusFest Growth Center — UI, persistence and management tool. */
(function () {
  'use strict';
  const E = window.Engine;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = v => v == null || !isFinite(v) ? '—' : (v < 0 ? '−₹' : '₹') + Math.abs(Math.round(v)).toLocaleString('en-IN');
  const n0 = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN');
  const pct = (v, d = 0) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d) + '%';
  const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const SLOT = { C01: 'var(--s1)', C02: 'var(--s2)', C03: 'var(--s3)', C04: 'var(--s4)', C05: 'var(--s5)', C06: 'var(--s6)', C07: 'var(--s7)', UNATTR: 'var(--s0)' };
  const color = id => SLOT[id] || 'var(--s0)';
  const ICON = { SCALE: '▲', HOLD: '■', FIX: '◆', STOP: '✕', 'N/A': '·', 'NO DATA': '·' };
  const DECISION_LABEL = { SCALE: 'Scale', HOLD: 'Hold', FIX: 'Fix', STOP: 'Stop', 'N/A': 'n/a', 'NO DATA': 'No data' };
  const pill = d => `<span class="pill ${d === 'N/A' || d === 'NO DATA' ? 'NA' : esc(d)}">${ICON[d] || ''} ${esc(DECISION_LABEL[d] || d)}</span>`;
  const START = '2025-01-15', END = '2025-04-20';
  const LS_KEY = 'campusfest-growth-center-v1';

  // ------------------------------------------------------------------ store
  const Store = {
    mode: 'loading', db: null, readOnlyShared: false, seed: null,
    data: { changes: [], tasks: [], bets: [], settings: null, plan: null, meta: null, dataset: null },
    async init(seed) {
      this.seed = seed;
      let db = null;
      try {
        if (window.claude && typeof window.claude.use === 'function') {
          db = await Promise.race([window.claude.use('db'), new Promise(r => setTimeout(() => r(null), 9000))]);
        }
      } catch (e) { db = null; }
      if (db) {
        this.db = db; this.mode = 'db';
        try { await this.loadDb(); this.subscribe(); return; } catch (e) { console.warn('db load failed, using browser storage', e); }
      }
      this.mode = 'local'; this.loadLocal();
    },
    async loadDb() {
      const db = this.db;
      const getAll = async c => (await db.collection(c).get()).docs.map(d => d.data());
      const [changes, tasks, bets] = await Promise.all([getAll('changes'), getAll('tasks'), getAll('bets')]);
      const cfg = async id => { const s = await db.doc('config/' + id).get(); return s.exists ? s.data() : null; };
      const [settings, plan, meta, dsmeta] = await Promise.all([cfg('settings'), cfg('plan'), cfg('meta'), cfg('dataset')]);
      Object.assign(this.data, { changes, tasks, bets, settings, plan, meta });
      if (dsmeta && dsmeta.chunks) {
        const parts = await getAll('dataset');
        parts.sort((a, b) => a.i - b.i);
        if (parts.length === dsmeta.chunks) { try { this.data.dataset = JSON.parse(parts.map(p => p.s).join('')); this.data.datasetName = dsmeta.name; } catch (e) { console.warn('bad dataset', e); } }
      }
      this.applySeedFallback();
    },
    applySeedFallback() {
      const seeded = this.data.meta && this.data.meta.seeded;
      if (!seeded && !this.data.bets.length) this.data.bets = JSON.parse(JSON.stringify(this.seed.bets));
      if (!seeded && !this.data.tasks.length) this.data.tasks = JSON.parse(JSON.stringify(this.seed.tasks));
      if (!this.data.plan) this.data.plan = JSON.parse(JSON.stringify(this.seed.plan));
    },
    subscribe() {
      const db = this.db; const self = this;
      const coll = name => db.collection(name).onSnapshot(s => { if (self.mode !== 'db') return; const docs = s.docs.map(d => d.data()); if (name !== 'changes' && !(self.data.meta && self.data.meta.seeded) && docs.length < self.data[name].length) return; self.data[name] = docs; App.queueRefresh(); }, e => console.warn('snapshot', name, e));
      ['changes', 'tasks', 'bets'].forEach(coll);
      ['settings', 'plan'].forEach(id => db.doc('config/' + id).onSnapshot(s => { if (self.mode !== 'db') return; self.data[id] = s.exists ? s.data() : (id === 'plan' ? self.data.plan : null); App.queueRefresh(); }, () => {}));
    },
    loadLocal() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { saved = null; }
      if (saved) Object.assign(this.data, saved);
      this.data.meta = this.data.meta || null;
      this.applySeedFallback();
    },
    saveLocal() {
      try { localStorage.setItem(LS_KEY, JSON.stringify(this.data)); return true; }
      catch (e) {
        try { const d = Object.assign({}, this.data, { dataset: null }); localStorage.setItem(LS_KEY, JSON.stringify(d)); toast('Imported dataset is too large for browser storage; it lasts until you reload.'); } catch (e2) { toast('Browser storage is unavailable; changes last until you reload.'); }
        return false;
      }
    },
    fallbackToLocal(err) {
      this.mode = 'local'; this.readOnlyShared = true;
      this.saveLocal();
      toast('You can read the shared workspace but not change it, so your edits are saved in this browser only.');
      App.updateBadge();
      console.warn('db write refused, switched to browser storage', err);
    },
    async write(coll, id, obj) {
      if (this.mode === 'db') {
        try { await this.markSeeded(); await this.db.collection(coll).doc(id).set(obj); return; }
        catch (e) { if (e && (e.code === 'invalid_argument' || e.code === 'not_granted' || e.code === 'revoked' || e.code === 'capability_disabled')) this.fallbackToLocal(e); else { toast('Save failed (' + (e && e.code || 'error') + '). Try again.'); throw e; } }
      }
      const arr = this.data[coll]; const i = arr.findIndex(x => x.id === id); if (i >= 0) arr[i] = obj; else arr.push(obj);
      this.data.meta = { seeded: true }; this.saveLocal();
    },
    async remove(coll, id) {
      if (this.mode === 'db') {
        try { await this.markSeeded(); await this.db.collection(coll).doc(id).delete(); return; }
        catch (e) { this.fallbackToLocal(e); }
      }
      this.data[coll] = this.data[coll].filter(x => x.id !== id); this.data.meta = { seeded: true }; this.saveLocal();
    },
    async setConfig(id, obj) {
      if (this.mode === 'db') {
        try { await this.db.doc('config/' + id).set(obj); return; } catch (e) { this.fallbackToLocal(e); }
      }
      this.data[id] = obj; this.saveLocal();
    },
    async markSeeded() {
      if (this.data.meta && this.data.meta.seeded) return;
      // First real edit in an empty shared store: persist the starter tasks/bets BEFORE flagging the store as seeded,
      // copying them first so live snapshots arriving mid-write cannot shrink the list.
      const tasksNow = this.data.tasks.slice(), betsNow = this.data.bets.slice();
      this.data.meta = { seeded: true };
      try {
        for (const t of tasksNow) await this.db.collection('tasks').doc(t.id).set(t);
        for (const b of betsNow) await this.db.collection('bets').doc(b.id).set(b);
        await this.db.doc('config/meta').set({ seeded: true, at: new Date().toISOString() });
      } catch (e) { this.data.meta = null; throw e; }
    },
    async saveDataset(ds, name) {
      if (this.mode === 'db') {
        try {
          const s = JSON.stringify(ds); const size = 180000; const n = Math.ceil(s.length / size);
          const old = (await this.db.collection('dataset').get()).docs;
          for (const d of old) await this.db.collection('dataset').doc(d.id).delete();
          for (let i = 0; i < n; i++) await this.db.collection('dataset').doc('chunk_' + String(i).padStart(3, '0')).set({ i, s: s.slice(i * size, (i + 1) * size) });
          await this.db.doc('config/dataset').set({ chunks: n, name, importedAt: new Date().toISOString() });
          this.data.dataset = ds; this.data.datasetName = name; return;
        } catch (e) { this.fallbackToLocal(e); }
      }
      this.data.dataset = ds; this.data.datasetName = name; this.saveLocal();
    },
    async clearDataset() {
      if (this.mode === 'db') { try { await this.db.doc('config/dataset').set({ chunks: 0 }); } catch (e) { this.fallbackToLocal(e); } }
      this.data.dataset = null; this.data.datasetName = null; if (this.mode !== 'db') this.saveLocal();
    }
  };

  // ------------------------------------------------------------------ app state
  const App = {
    raw: null, baseRaw: null, model: null, snap: null, modelKey: '', asOf: END, tab: 'home', selCampaign: null,
    taskFilter: { owner: '', campaign: '', bet: '' }, dailyFilter: { campaign: '', from: '' }, sort: { key: 'spend', dir: -1 },
    sim: null, Store, Engine: E,
    settings() {
      const s = Object.assign({}, E.DEFAULT_SETTINGS, Store.data.settings || {});
      s.thresholds = Object.assign({}, E.DEFAULT_SETTINGS.thresholds, (Store.data.settings && Store.data.settings.thresholds) || {});
      return s;
    },
    owners() { return this.model ? this.model.owners : {}; },
    ownerName(id) { return (this.model && this.model.owners[id]) || id || '—'; },
    campaigns() { return this.model ? this.model.T.campaigns : []; },
    refresh() {
      const raw = Store.data.dataset || this.baseRaw; this.raw = raw;
      const key = (Store.data.dataset ? 'imp:' + (Store.data.datasetName || '') : 'base') + '|' + Store.data.changes.map(c => c.id + ':' + c.ts).sort().join(',');
      if (key !== this.modelKey) { this.model = E.build(raw, Store.data.changes); this.modelKey = key; }
      this.snap = E.snapshot(this.model, this.asOf, this.settings());
      render();
    },
    queueRefresh() { clearTimeout(this._q); this._q = setTimeout(() => this.refresh(), 120); },
    updateBadge() {
      const b = $('#storeBadge'); if (!b) return;
      const m = Store.mode === 'db' ? ['ok', 'Shared workspace · saved'] : (Store.readOnlyShared ? ['local', 'View-only shared · edits kept in this browser'] : ['local', 'Saved in this browser']);
      b.innerHTML = `<span class="dot ${m[0]}"></span>${esc(m[1])}`;
    },
    // ---- mutations used by UI and copilot ----
    async addChange(table, op, key, data, label) {
      const ch = { id: uid('chg'), ts: Date.now(), table, op, key: key == null ? null : String(key), data: data || null, label: label || '' };
      await Store.write('changes', ch.id, ch); if (Store.mode !== 'db') Store.data.changes = Store.data.changes.slice();
      if (Store.mode === 'db' && !Store.data.changes.find(c => c.id === ch.id)) Store.data.changes.push(ch);
      this.refresh(); return ch;
    },
    async undoChange(id) {
      await Store.remove('changes', id);
      if (Store.mode === 'db') Store.data.changes = Store.data.changes.filter(c => c.id !== id);
      this.refresh();
    },
    async saveTask(t) {
      t = Object.assign({ status: 'todo', priority: 'medium', source: 'manual', notes: '' }, t);
      if (!t.id) { t.id = uid('task'); t.created_at = new Date().toISOString(); }
      t.updated_at = new Date().toISOString();
      await Store.write('tasks', t.id, t);
      if (Store.mode === 'db') { const i = Store.data.tasks.findIndex(x => x.id === t.id); if (i >= 0) Store.data.tasks[i] = t; else Store.data.tasks.push(t); }
      this.refresh(); return t;
    },
    async deleteTask(id) { await Store.remove('tasks', id); if (Store.mode === 'db') Store.data.tasks = Store.data.tasks.filter(x => x.id !== id); this.refresh(); },
    async saveBet(b) { await Store.write('bets', b.id, b); if (Store.mode === 'db') { const i = Store.data.bets.findIndex(x => x.id === b.id); if (i >= 0) Store.data.bets[i] = b; else Store.data.bets.push(b); } this.refresh(); },
    async saveSettings(s) { await Store.setConfig('settings', s); Store.data.settings = s; this.refresh(); },
    async savePlan(p) { await Store.setConfig('plan', p); Store.data.plan = p; this.refresh(); },
    async updateCampaign(id, patch, label) {
      const exists = this.model.campaignById.get(id);
      if (!exists) throw new Error('Unknown campaign ' + id);
      return this.addChange('campaigns', 'patch', id, patch, label || `Updated campaign ${id}`);
    },
    setAsOf(d) {
      if (d < START) d = START; if (d > END) d = END;
      this.asOf = d; $('#asof').value = d; if ($('#asofRange')) $('#asofRange').value = E.daysBetween(START, d); this.refresh();
    },
    go(tab, sub) { if (OLD_TAB[tab]) { sub = sub || OLD_TAB[tab][1]; tab = OLD_TAB[tab][0]; } if (sub && App.sub && App.sub[tab] !== undefined) App.sub[tab] = sub; this.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo({ top: 0 }); }
  };
  window.App = App;

  // ------------------------------------------------------------------ toast & modal
  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#0f1113;color:#fff;padding:10px 14px;border-radius:10px;z-index:80;max-width:min(560px,92vw);font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.3)'; document.body.appendChild(t); }
    t.textContent = msg; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => (t.style.display = 'none'), 4200);
  }
  App.toast = toast;
  function modal(html, onMount) {
    const bg = $('#modalBg'); const m = $('#modal'); m.innerHTML = html; bg.classList.add('on');
    const close = () => { bg.classList.remove('on'); m.innerHTML = ''; };
    bg.onclick = e => { if (e.target === bg) close(); };
    $$('[data-close]', m).forEach(b => (b.onclick = close));
    const f = m.querySelector('input,select,textarea'); if (f) setTimeout(() => f.focus(), 30);
    if (onMount) onMount(m, close);
    return close;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#modalBg').classList.remove('on'); });
  function formVals(root) { const o = {}; $$('[name]', root).forEach(el => (o[el.name] = el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value)); return o; }
  const ownerOptions = sel => Object.entries(App.owners()).map(([id, n]) => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const campaignOptions = (sel, blank = true) => (blank ? '<option value="">— none —</option>' : '') + App.campaigns().map(c => `<option value="${esc(c.campaign_id)}" ${c.campaign_id === sel ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('');
  const betOptions = sel => '<option value="">— none —</option>' + Store.data.bets.map(b => `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.id + ' · ' + b.name)}</option>`).join('');

  function taskModal(t, opts) {
    t = Object.assign({ title: '', campaign_id: '', owner_id: Object.keys(App.owners())[0] || '', due: E.addDays(App.asOf, 7), priority: 'medium', status: 'todo', notes: '', bet_id: '', source: 'manual' }, t || {});
    modal(`<h2>${t.id ? 'Edit task' : 'New task'}</h2>
      <form class="form" id="taskForm">
        <label class="field wide">Task<input name="title" required value="${esc(t.title)}"></label>
        <label class="field">Campaign<select name="campaign_id">${campaignOptions(t.campaign_id)}</select></label>
        <label class="field">Owner<select name="owner_id">${ownerOptions(t.owner_id)}</select></label>
        <label class="field">Due<input type="date" name="due" value="${esc(t.due)}"></label>
        <label class="field">Priority<select name="priority">${['high', 'medium', 'low'].map(p => `<option ${p === t.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label class="field">Status<select name="status">${[['todo', 'To do'], ['doing', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']].map(([v, l]) => `<option value="${v}" ${v === t.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">Growth bet<select name="bet_id">${betOptions(t.bet_id)}</select></label>
        <label class="field wide">Notes / evidence<textarea name="notes">${esc(t.notes)}</textarea></label>
      </form>
      ${opts && opts.context ? `<div class="note">${esc(opts.context)}</div>` : ''}
      <footer>${t.id ? '<button class="btn danger" id="delTask">Delete</button>' : ''}<button class="btn" data-close>Cancel</button><button class="btn primary" id="saveTask">Save task</button></footer>`,
      (m, close) => {
        $('#saveTask', m).onclick = async () => { const v = formVals($('#taskForm', m)); if (!v.title.trim()) { toast('Give the task a title.'); return; } await App.saveTask(Object.assign({}, t, v)); close(); toast('Task saved.'); };
        const d = $('#delTask', m); if (d) d.onclick = async () => { await App.deleteTask(t.id); close(); toast('Task deleted.'); };
      });
  }
  App.taskModal = taskModal;

  // ------------------------------------------------------------------ charts
  function lineChart(el, cfg) {
    // cfg: {x:[labels], series:[{name,color,values,dash,step}], yFmt, markers:[{x,label}], height}
    if (el._ro) el._ro.disconnect();
    el.innerHTML = '<svg role="img"></svg><div class="tip"></div>';
    const svg = el.querySelector('svg'); const tip = el.querySelector('.tip');
    const draw = () => {
      const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
      const narrow = W < 520; const m = { l: narrow ? 44 : 60, r: 14, t: 12, b: 26 };
      const n = cfg.x.length; const all = cfg.series.flatMap(s => s.values.filter(v => v != null));
      const ymax = Math.max(1, ...all) * 1.08; const ymin = Math.min(0, ...all);
      const X = i => m.l + (n <= 1 ? 0 : i * (W - m.l - m.r) / (n - 1));
      const Y = v => H - m.b - (v - ymin) / (ymax - ymin) * (H - m.t - m.b);
      const ticks = niceTicks(ymin, ymax, narrow ? 3 : 5);
      let g = ticks.map(t => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${m.l - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="var(--ink3)">${esc(cfg.yFmt ? cfg.yFmt(t) : n0(t))}</text>`).join('');
      const step = Math.max(1, Math.ceil(n / (narrow ? 4 : 8)));
      for (let i = 0; i < n; i += step) g += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--ink3)">${esc(shortDate(cfg.x[i]))}</text>`;
      for (const mk of (cfg.markers || [])) { const i = cfg.x.indexOf(mk.x); if (i < 0) continue; g += `<line x1="${X(i)}" x2="${X(i)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink3)" stroke-dasharray="3 3"/><text x="${X(i) + 4}" y="${m.t + 10}" font-size="11" fill="var(--ink2)">${esc(mk.label)}</text>`; }
      for (const s of cfg.series) {
        let d = ''; let pen = false;
        s.values.forEach((v, i) => { if (v == null) { pen = false; return; } if (s.step && pen) d += `H${X(i)}V${Y(v)}`; else d += (pen ? 'L' : 'M') + X(i) + ',' + Y(v); pen = true; });
        g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      g += `<line class="xh" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink2)" stroke-width="1" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" class="hit"/>`;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
      const xh = svg.querySelector('.xh'); const hit = svg.querySelector('.hit');
      hit.onmousemove = e => {
        const r = svg.getBoundingClientRect(); const px = e.clientX - r.left; const i = Math.max(0, Math.min(n - 1, Math.round((px - m.l) / ((W - m.l - m.r) / Math.max(1, n - 1)))));
        xh.setAttribute('x1', X(i)); xh.setAttribute('x2', X(i)); xh.setAttribute('visibility', 'visible');
        tip.innerHTML = `<b>${esc(cfg.x[i])}</b>` + cfg.series.map(s => `<div><span class="swatch" style="background:${s.color}"></span>${esc(s.name)}: <b>${esc(s.values[i] == null ? '—' : (cfg.yFmt ? cfg.yFmt(s.values[i]) : n0(s.values[i])))}</b></div>`).join('');
        tip.style.display = 'block'; const tx = X(i) + 12; tip.style.left = Math.min(tx, W - tip.offsetWidth - 4) + 'px'; tip.style.top = '8px';
      };
      hit.onmouseleave = () => { xh.setAttribute('visibility', 'hidden'); tip.style.display = 'none'; };
    };
    el._ro = new ResizeObserver(draw); el._ro.observe(el); draw();
  }
  function niceTicks(min, max, count) {
    const span = max - min || 1; const step0 = span / count; const mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= step0) || mag * 10;
    const out = []; for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(+v.toFixed(6)); return out;
  }
  const shortDate = d => { const [, mo, da] = String(d).split('-'); return da ? `${+da} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+mo - 1]}` : d; };
  const legend = items => `<div class="legend">${items.map(i => `<span><span class="swatch" style="background:${i.color}${i.dash ? ';background:repeating-linear-gradient(90deg,' + i.color + ' 0 4px,transparent 4px 7px)' : ''}"></span>${esc(i.name)}</span>`).join('')}</div>`;

  // ------------------------------------------------------------------ render root
  const TABS = [['home', 'Home'], ['campaigns', 'Campaigns'], ['plan', 'Plan & experiments'], ['tasks', 'Tasks'], ['data', 'Data']];
  const OLD_TAB = { overview: ['home'], decide: ['campaigns', 'calls'], experiments: ['plan', 'experiments'], execution: ['tasks', 'board'] };
  const SUBS = {
    campaigns: [['calls', 'Scale / stop calls'], ['table', 'All campaigns']],
    plan: [['bets', 'Five bets'], ['experiments', 'Experiments'], ['sim', 'Budget simulator']],
    tasks: [['board', 'Task board'], ['setup', 'Campaign setup & pacing']]
  };
  App.sub = { campaigns: 'calls', plan: 'bets', tasks: 'board' };
  const ICP = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
    megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 8a5 5 0 0 1 0 8"/>',
    flask: '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>',
    check: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12l3 3 5-6"/>',
    data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    ticket: '<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4 2 2 0 0 0 0-4V6H3z"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14c2.8 0 5 2.2 5 5"/>',
    rupee: '<path d="M6 4h12"/><path d="M6 9h12"/><path d="M8 4c4 0 6 1.5 6 5s-3 5-6 5h-1l8 7"/>'
  };
  const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICP[n] || ''}</svg>`;
  App.ic = ic;
  const TAB_IC = { home: 'home', campaigns: 'megaphone', plan: 'flask', tasks: 'check', data: 'data' };
  const info = t => `<span class="info" tabindex="0" title="${esc(t)}" aria-label="${esc(t)}">i</span>`;
  App.info = info;
  function segHtml(tab) { const subs = SUBS[tab]; if (!subs) return ''; return `<div class="seg" role="tablist">${subs.map(([id, l]) => `<button role="tab" data-sub="${id}" aria-selected="${App.sub[tab] === id}" class="${App.sub[tab] === id ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`; }
  function withSeg(main, tab, fn) {
    main.innerHTML = segHtml(tab) + '<div id="subview" style="display:grid;gap:16px"></div>';
    $$('[data-sub]', main).forEach(b => (b.onclick = () => { App.sub[tab] = b.dataset.sub; render(); }));
    fn($('#subview'));
  }
  let lastView = '';
  function render() {
    // Keep the reader's place: same view re-rendering (data refresh, an edit) keeps scroll and open sections.
    const viewKey = App.tab + '|' + ((App.sub && App.sub[App.tab]) || '');
    const same = viewKey === lastView; lastView = viewKey;
    const keep = same ? { y: window.scrollY, open: $$('#main details').map(d => d.open), sx: $$('#main .scroll').map(d => d.scrollLeft) } : null;
    $('#tabs').innerHTML = TABS.map(([id, l]) => `<button data-tab="${id}" class="${App.tab === id ? 'on' : ''}" aria-current="${App.tab === id ? 'page' : 'false'}" title="${esc(l)}">${ic(TAB_IC[id])}<span class="tl">${esc(l)}</span></button>`).join('');
    $$('#tabs button').forEach(b => (b.onclick = () => App.go(b.dataset.tab)));
    const presets = [['2025-02-15', 'Mid-Feb'], ['2025-03-20', '20 Mar'], ['2025-04-11', 'Day before fest'], ['2025-04-20', 'After fest']];
    $('#presets').innerHTML = presets.map(([d, l]) => `<button class="chip ${App.asOf === d ? 'on' : ''}" data-d="${d}">${l}</button>`).join('');
    $$('#presets button').forEach(b => (b.onclick = () => App.setAsOf(b.dataset.d)));
    App.updateBadge();
    const main = $('#main');
    try {
      const views = {
        home: overview,
        campaigns: m => withSeg(m, 'campaigns', el => (App.sub.campaigns === 'table' ? campaignsTab(el) : decide(el))),
        plan: m => withSeg(m, 'plan', el => (App.sub.plan === 'experiments' ? experiments(el) : plan(el, App.sub.plan))),
        tasks: m => withSeg(m, 'tasks', el => execution(el, App.sub.tasks)),
        data: dataTab
      };
      (views[App.tab] || overview)(main);
    }
    catch (e) { console.error(e); main.innerHTML = `<div class="panel">Something went wrong rendering this view: ${esc(e.message)}</div>`; }
    if (window.Copilot) window.Copilot.onRefresh();
    if (keep) {
      $$('#main details').forEach((d, i) => { if (keep.open[i] !== undefined) d.open = keep.open[i]; });
      $$('#main .scroll').forEach((d, i) => { if (keep.sx[i]) d.scrollLeft = keep.sx[i]; });
      window.scrollTo(0, keep.y);
    }
    document.documentElement.style.setProperty('--tabh', $('#tabs').offsetHeight + 'px');
  }
  window.addEventListener('resize', () => document.documentElement.style.setProperty('--tabh', ($('#tabs') || {}).offsetHeight + 'px'));
  App.render = render;

  // ------------------------------------------------------------------ OVERVIEW
  function headline(s) {
    const k = s.kpis; const g = k.visitors.goal;
    if (s.phase === 'post-event') {
      const short = g - k.visitors.actual;
      return { h: `${n0(k.visitors.actual)} verified attendees: ${pct(k.visitors.pctOfGoal)} of the ${n0(g)} goal${short > 0 ? `, ${n0(short)} short` : ''}`, short: `Registrations were the bottleneck: ${n0(k.registrations.actual)} of ${n0(k.registrations.goal)}. Paid and creator channels took ${pct(sumShare(s, ['C02', 'C03']))} of spend and showed up least.`, sub: `Registrations were the bottleneck (${n0(k.registrations.actual)} of ${n0(k.registrations.goal)}). ${pct(s.totals.showRate)} of confirmed registrants showed up. Paid Social and Creator Partners took ${pct(sumShare(s, ['C02', 'C03']))} of spend at the lowest show rates.` };
    }
    if (s.phase === 'live') return { h: `Festival live: ${n0(k.visitors.actual)} verified attendees so far (goal ${n0(g)})`, short: `Expected by close: ${n0(k.visitors.range[0])}–${n0(k.visitors.range[1])}.`, sub: `Projection for the full event: ~${n0(k.visitors.projected)} attendees, assuming a ${pct(s.pacing.showRateUsed)} show rate on confirmed registrations.` };
    const gap = k.visitors.projected - g;
    return { h: gap >= 0 ? `On track: heading for ${n0(k.visitors.range[0])}–${n0(k.visitors.range[1])} attendees (goal ${n0(g)})` : `At risk: heading for ${n0(k.visitors.range[0])}–${n0(k.visitors.range[1])} attendees (goal ${n0(g)})`, short: `Registrations are coming in at ${s.pacing.regPerDay14} a day${s.pacing.regsNeededPerDay != null ? `; ${s.pacing.regsNeededPerDay} a day would reach the registration goal` : ''}. ${gap >= 0 ? 'The middle of the range clears the goal.' : 'The middle of the range is ' + n0(-gap) + ' short.'}`, sub: `${gap >= 0 ? 'The midpoint clears the goal by ' + n0(gap) : 'The midpoint is ' + n0(-gap) + ' short'}. Registrations run at ${s.pacing.regPerDay14}/day (14-day average)${s.pacing.regsNeededPerDay != null ? `; ${s.pacing.regsNeededPerDay}/day are needed for ${n0(k.registrations.goal)} registrations` : ''}. ${n0(s.pacing.pendingLeads)} identified people are still in the 14-day registration window. Assumes a ${pct(s.settings.expectedShowRate)} ± ${pct(s.settings.showRateBand)} show rate.` };
  }
  const sumShare = (s, ids) => s.campaigns.filter(r => ids.includes(r.campaign_id)).reduce((a, r) => a + (r.shareSpend || 0), 0);

  function kpiTile(label, k, opts) {
    const goal = opts.goal; const actual = opts.actual; const proj = opts.projected;
    const w = goal ? Math.min(100, actual / goal * 100) : 0; const wp = goal && proj ? Math.min(100, proj / goal * 100) : 0;
    return `<div class="panel kpi"><span class="label">${opts.icon ? `<span class="kic">${ic(opts.icon)}</span>` : ''}${esc(label)} ${opts.tip ? info(opts.tip) : ''}</span><span class="fig-num">${esc(opts.fmt(actual))}</span>
      <div class="meter ${opts.over ? 'over' : ''}" title="${esc(opts.meterTitle || '')}">${proj && proj > actual ? `<i class="proj" style="width:${wp}%"></i>` : ''}<i style="width:${w}%"></i></div>
      <span class="small muted">${esc(opts.goalText)}</span>${opts.delta ? `<span class="delta">${esc(opts.delta)}</span>` : ''}</div>`;
  }

  function overview(main) {
    const s = App.snap; const k = s.kpis; const h = headline(s); const ser = E.series(App.model, App.asOf); const w = s.wow;
    const d7 = key => w ? `Last 7 days: ${key === 'spend' ? inr(w.total[key].last7) : n0(w.total[key].last7)} (prior 7: ${key === 'spend' ? inr(w.total[key].prev7) : n0(w.total[key].prev7)})` : '';
    const att = attention(s);
    main.innerHTML = `${welcomeHtml()}
      <section class="hero"><div><span class="phase ${esc(s.phase)}">${esc({ 'pre-event': 'Campaign running', live: 'Festival live', 'post-event': 'After the festival' }[s.phase])}</span> <span class="tiny">${esc(new Date(App.asOf + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))}</span></div><h2>${esc(h.h)}</h2><p class="lead">${esc(h.short)}</p></section>
      <div class="grid g3">
        ${kpiTile('Registered', k.registrations, { icon: 'ticket', actual: k.registrations.actual, goal: k.registrations.goal, projected: s.phase === 'pre-event' ? k.registrations.projected : null, fmt: n0, goalText: `of ${n0(k.registrations.goal)} goal${s.phase === 'pre-event' ? ` · heading for ${n0(k.registrations.range[0])}–${n0(k.registrations.range[1])}` : ''}`, meterTitle: 'Solid: so far. Hatched: forecast.', tip: 'Distinct external people with a registration on or before this date.' })}
        ${kpiTile('Verified attendees', k.visitors, { icon: 'people', actual: k.visitors.actual, goal: k.visitors.goal, projected: s.phase !== 'post-event' ? k.visitors.projected : null, fmt: n0, goalText: `of ${n0(k.visitors.goal)} goal${s.phase !== 'post-event' && k.visitors.range ? ` · forecast ${n0(k.visitors.range[0])}–${n0(k.visitors.range[1])}` : ` · ${pct(s.totals.showRate)} of confirmed showed up`}`, tip: 'Distinct external people admitted AND verified at the gate. The forecast is a range: sign-ups continuing at 50–100% of the recent pace, with a 73% ± 3% show rate.' })}
        ${kpiTile('Marketing spend', k.spend, { icon: 'rupee', actual: k.spend.actual, goal: k.spend.budget, projected: s.phase !== 'post-event' ? k.spend.projected : null, over: k.spend.projected > k.spend.budget, fmt: inr, goalText: `of ${inr(k.spend.budget)} budget${s.phase !== 'post-event' ? ` · on track for ${inr(k.spend.projected)}` : ` · ${inr(k.spend.remaining)} unspent`}`, tip: 'Net posted spend (debits minus vendor credits) against the approved budget in force on this date.' })}
      </div>
      <div class="grid homegrid">
        <section class="panel"><header><h3>Needs your attention</h3><span class="tiny">${att.length} item${att.length === 1 ? '' : 's'}</span></header><div class="attn">${att.map(a => `<div class="attn-item ${esc(a.kind)}"><span class="attn-ic" aria-hidden="true">${a.icon}</span><div><b>${esc(a.title)}</b><p class="small muted" style="margin:2px 0 0">${esc(a.text)}</p></div><div class="toolbar">${a.actions}</div></div>`).join('') || '<p class="muted small">All good. Nothing needs you right now.</p>'}</div></section>
        <section class="panel"><header><h3>Sign-ups and attendees vs goal</h3><span class="tiny">Hover the chart</span></header><div class="fig" id="cumFig"></div><div id="cumLegend"></div></section>
      </div>
      <details class="more"><summary>More detail (funnel, spend, forecast accuracy)</summary>
      <div class="grid g2" style="margin-top:14px">
        <section class="panel"><header><h3>Growth funnel</h3><span class="tiny">Grey rows are anonymous events, not people</span></header><div id="funnel"></div></section>
        <section class="panel"><header><h3>Spend vs approved budget</h3><span class="tiny">Net of vendor credits</span></header><div class="fig sm" id="spendFig"></div><div id="spendLegend"></div></section>
      </div>
      <section class="panel" style="margin-top:16px"><header><h3>How accurate is the forecast?</h3><span class="tiny">Forecast made at each date vs what actually happened</span></header><div id="fcAcc"></div></section>
      <section class="panel" style="margin-top:16px"><header><h3>How the numbers are counted</h3></header>${definitionsHtml(s)}</section>
      </details>`;
    const wc = $('#welcomeX'); if (wc) wc.onclick = () => { try { localStorage.setItem('cf-welcome-off', '1'); } catch (e) { /* ignore */ } $('#welcome').remove(); };
    bindCommon(main);
    // cumulative chart
    const days = ser.days.map(d => d.date); let cr = 0, ci = 0, cv = 0, cs = 0;
    const regs = [], ident = [], vis = [], goalR = [], goalV = [], spend = [], budget = [];
    for (const d of ser.days) {
      cr += d.total.registrations; ci += d.total.identified; cv += d.total.visitors; cs += d.total.spend;
      regs.push(cr); ident.push(ci); vis.push(cv); spend.push(cs);
      const t = targetFor(d.date); goalR.push(t ? +t.registration_goal : null); goalV.push(t ? +t.unique_external_visitors_goal : null); budget.push(t ? +t.marketing_budget_inr : null);
    }
    const markers = days.includes(s.event.startDate) ? [{ x: s.event.startDate, label: 'Fest' }] : [];
    lineChart($('#cumFig'), { x: days, markers, series: [
      { name: 'Registered', color: 'var(--s1)', values: regs },
      { name: 'Verified attendees', color: 'var(--s2)', values: vis }, { name: 'Registration goal', color: 'var(--s1)', values: goalR, dash: '5 4', step: true, width: 1.5 },
      { name: 'Attendee goal', color: 'var(--s2)', values: goalV, dash: '5 4', step: true, width: 1.5 }] });
    $('#cumLegend').innerHTML = legend([{ name: 'Registered', color: 'var(--s1)' }, { name: 'Verified attendees', color: 'var(--s2)' }, { name: 'Registration goal (dashed)', color: 'var(--s1)', dash: 1 }, { name: 'Attendee goal (dashed)', color: 'var(--s2)', dash: 1 }]);
    lineChart($('#spendFig'), { x: days, yFmt: v => '₹' + (v >= 1000 ? Math.round(v / 1000) + 'k' : v), series: [{ name: 'Cumulative spend', color: 'var(--s7)', values: spend }, { name: 'Approved budget', color: 'var(--crit)', values: budget, dash: '5 4', step: true, width: 1.5 }] });
    $('#spendLegend').innerHTML = legend([{ name: 'Cumulative spend', color: 'var(--s7)' }, { name: 'Approved budget (dashed)', color: 'var(--crit)', dash: 1 }]);
    // forecast back-test
    const bt = backtest();
    $('#fcAcc').innerHTML = !bt.available ? `<p class="muted small">${esc(bt.note)}</p>` : `<p class="small" style="margin-top:0"><b>Average attendee-forecast error: ${pct(bt.mean_abs_error_band_mid, 1)}</b> for this band's midpoint vs ${pct(bt.mean_abs_error_straight_line, 1)} for a straight-line run-rate. The actual result (${n0(bt.actual.visitors)}) fell inside the band at ${bt.rows.filter(r => r.actual_in_band).length} of ${bt.rows.length} dates.</p>
      <div class="scroll"><table class="stack"><thead><tr><th>Forecast made on</th><th class="num">Days to fest</th><th class="num">Band (attendees)</th><th class="num">Midpoint</th><th class="num">Error</th><th class="num">Straight-line</th><th class="num">Its error</th></tr></thead><tbody>
      ${bt.rows.map(r => `<tr><td>${esc(r.as_of)}</td><td class="num">${r.days_to_event}</td><td class="num">${n0(r.visitors_low)}–${n0(r.visitors_high)} ${r.actual_in_band ? '✓' : '✗'}</td><td class="num">${n0(r.visitors_mid)}</td><td class="num">${pct(r.visitors_error, 1)}</td><td class="num">${n0(r.straight_line_visitors)}</td><td class="num">${pct(r.straight_line_error, 1)}</td></tr>`).join('')}</tbody></table></div>
      <p class="tiny">${esc(bt.note)} Method: pending leads × matured 14-day registration rate, future sign-ups at 50–100% of the 14-day rate, matured confirm ratio, show rate ± band.</p>`;
    // funnel
    const f = s.funnel; const max = Math.max(...f.map(x => x.value), 1);
    $('#funnel').innerHTML = f.map((x, i) => {
      const anon = x.kind.startsWith('anonymous');
      const conv = i > 0 && f[i - 1].value ? `<div class="conv">↓ ${pct(x.value / f[i - 1].value, 1)}${i === 4 ? ' (people vs events: not a true rate)' : ''}</div>` : '';
      return `${conv}<div class="rowbar"><span>${esc(x.stage)}</span><span class="track"><i style="width:${Math.max(0.6, Math.sqrt(x.value / max) * 100)}%;background:${anon ? 'var(--s0)' : 'var(--s1)'}"></i></span><span class="num">${n0(x.value)}</span></div>`;
    }).join('') + `<p class="tiny">Bar length uses a square-root scale so the people stages stay visible next to ${n0(f[0].value)} impressions.</p>`;
  }
  function welcomeHtml() {
    let off = false; try { off = localStorage.getItem('cf-welcome-off') === '1'; } catch (e) { off = false; }
    if (off) return '';
    return `<section class="welcome" id="welcome"><div style="flex:1"><h3>New here? 3 steps</h3>
      <div class="steps"><div class="step"><span class="n">1</span><span><b>Pick a date</b> up top to replay 2025</span></div>
      <div class="step"><span class="n">2</span><span><b>Do</b> what “Needs your attention” says</span></div>
      <div class="step"><span class="n">3</span><span><b>Ask AI</b> (bottom right) anything</span></div></div></div>
      <button class="btn sm" id="welcomeX">Got it</button></section>`;
  }
  function attention(s) {
    const out = []; const rows = s.campaigns.filter(r => r.campaign_id !== 'UNATTR');
    const stop = rows.filter(r => r.decision === 'STOP').sort((a, b) => (b.cpvRatio || 0) - (a.cpvRatio || 0));
    const fix = rows.filter(r => r.decision === 'FIX');
    const scale = rows.filter(r => r.decision === 'SCALE').sort((a, b) => (a.cpvRatio || 9) - (b.cpvRatio || 9));
    const cpv = r => s.phase === 'pre-event' ? r.projCpv : r.cpv;
    if (stop.length) out.push({ kind: 'bad', icon: '✕', title: `Cut ${stop.map(r => r.campaign_name).join(' and ')}`, text: `${inr(cpv(stop[0]))} per attendee, ${stop[0].cpvRatio}× the average${stop[0].showRate != null ? `; only ${pct(stop[0].showRate)} show up` : ''}.`, actions: `<button class="btn sm" data-go="campaigns" data-gosub="calls">See why</button><button class="btn sm primary" data-newtask="${esc(stop[0].campaign_id)}" data-decision="STOP">Create task</button>` });
    if (scale.length) out.push({ kind: 'good', icon: '▲', title: `Scale ${scale[0].campaign_name}`, text: `Cheapest: ${inr(cpv(scale[0]))} per attendee.${scale.length > 1 ? ' +' + (scale.length - 1) + ' more worth scaling.' : ''}`, actions: `<button class="btn sm" data-go="plan" data-gosub="sim">Try in simulator</button><button class="btn sm primary" data-newtask="${esc(scale[0].campaign_id)}" data-decision="SCALE">Create task</button>` });
    if (fix.length) out.push({ kind: 'warn', icon: '◆', title: `Fix ${fix.map(r => r.campaign_name).join(', ')}`, text: (fix[0].reasons || [])[0] || '', actions: `<button class="btn sm" data-go="campaigns" data-gosub="calls">See why</button>` });
    if (s.phase !== 'post-event' && s.kpis.spend.projected > s.kpis.spend.budget) out.push({ kind: 'warn', icon: '₹', title: `On track to overspend by ${inr(s.kpis.spend.projected - s.kpis.spend.budget)}`, text: `At the recent pace of ${inr(s.pacing.spendPerDay14)} a day.`, actions: `<button class="btn sm" data-go="tasks" data-gosub="setup">Check pacing</button>` });
    if (s.phase === 'pre-event' && s.kpis.visitors.projected < s.kpis.visitors.goal) out.push({ kind: 'warn', icon: '!', title: 'Attendee goal at risk', text: `The middle of the forecast is ${n0(s.kpis.visitors.goal - s.kpis.visitors.projected)} short of ${n0(s.kpis.visitors.goal)}.`, actions: `<button class="btn sm" data-ask="We are forecast to miss the attendee goal. What are the 3 highest-impact moves this week, with numbers?">Ask AI</button>` });
    const over = Store.data.tasks.filter(t => t.status !== 'done' && t.due && t.due < App.asOf).length;
    if (over) out.push({ kind: 'warn', icon: '⏱', title: `${over} overdue task${over > 1 ? 's' : ''}`, text: 'Past due. Reassign or close them.', actions: `<button class="btn sm" data-go="tasks" data-gosub="board">Open tasks</button>` });
    return out.slice(0, 4);
  }
  function backtest() {
    const key = App.modelKey + '|' + JSON.stringify(App.settings());
    if (App._bt && App._bt.key === key) return App._bt.v;
    const v = E.forecastBacktest(App.model, ['2025-02-15', '2025-03-01', '2025-03-15', '2025-03-20', '2025-04-01', '2025-04-08'], App.settings());
    App._bt = { key, v }; return v;
  }
  App.backtest = backtest;
  function targetFor(date) { let t = null; const cut = E.endOfDay(date); for (const r of App.model.T.targets) if (r._t <= cut) t = r; return t; }
  function definitionsHtml(s) {
    const q = s.quality;
    return `<ul class="small" style="margin:0;padding-left:18px;display:grid;gap:4px">
      <li><b>As-of date</b> = end of that day in IST. Nothing that happened later is counted, including later status changes.</li>
      <li><b>Attendees</b> = distinct external people with an admitted <i>and</i> verified check-in. Excluded so far: ${n0(q.excluded.checkinsDenied)} denied, ${n0(q.excluded.checkinsPendingOrUnverified)} pending/unverified, ${n0(q.excluded.checkinsNonExternal)} internal/staff/test admissions.</li>
      <li><b>Registered</b> = distinct external people with a registration; status is the latest history version on or before the date.</li>
      <li><b>Duplicates removed</b> (import retries): ${Object.entries(q.duplicatesRemoved).filter(([, v]) => v.duplicates).map(([t, v]) => `${esc(t)} ${v.duplicates}`).join(', ') || 'none'}.</li>
      <li><b>Spend</b> is net posted ledger (debits − credits), including ${q.vendorCreditRows} vendor-credit rows.</li>
      <li><b>Attribution</b>: attendees credit the campaign on their registration. Walk-ins are unattributed. Summed reach and email opens don't prove incremental attendance.</li>
      <li><b>Edits applied</b>: ${q.changesApplied} change(s) on top of the source data (see Data & changes).</li></ul>`;
  }

  // ------------------------------------------------------------------ CAMPAIGNS
  const COLS = [
    ['campaign_name', 'Campaign', 0], ['decision', 'Call', 0], ['spend', 'Spend', 1], ['shareSpend', 'Spend share', 2], ['identified', 'Identified', 1], ['registrations', 'Registered', 1],
    ['confirmed', 'Confirmed', 1], ['visitors', 'Attendees', 1], ['regRate', 'Reg. rate', 2], ['showRate', 'Show rate', 2], ['optoutRate', 'Opt-out', 3], ['cpi', '₹/identified', 4], ['cpr', '₹/registration', 4], ['cpv', '₹/attendee', 4]
  ];
  function fmtCol(type, v) { return type === 1 ? n0(v) : type === 2 ? pct(v) : type === 3 ? pct(v, 1) : type === 4 ? inr(v) : esc(v); }
  function campaignsTab(main) {
    const s = App.snap; const rows = s.campaigns.slice();
    const COMPACT = ['campaign_name', 'decision', 'spend', 'registrations', 'visitors', 'showRate', 'cpv'];
    const cols = App.allCols ? COLS : COLS.filter(c => COMPACT.includes(c[0]));
    const { key, dir } = App.sort; rows.sort((a, b) => { const x = a[key], y = b[key]; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    const pre = s.phase === 'pre-event';
    main.innerHTML = `
      <section class="panel"><header><h2>Campaign scorecard</h2><button class="btn sm" id="colToggle">${App.allCols ? 'Show key metrics only' : 'Show all 14 metrics'}</button><span class="tiny">${pre ? '₹/attendee is blank before the event. The call uses projected cost per attendee at the assumed show rate.' : 'Click a row for its funnel, bottleneck and actions.'}</span></header>
      <div class="scroll"><table class="stack"><thead><tr>${cols.map(([k, l]) => `<th class="sortable ${['campaign_name', 'decision'].includes(k) ? '' : 'num'}" data-k="${k}">${esc(l)}${App.sort.key === k ? (dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr class="click" data-c="${esc(r.campaign_id)}">${cols.map(([k, , t]) => k === 'campaign_name' ? `<td><span class="swatch" style="background:${color(r.campaign_id)}"></span>${esc(r.campaign_name)}<div class="tiny">${esc(r.owner_name || '')}${r.status && r.status !== 'active' ? ' · ' + esc(r.status) : ''}</div></td>` : k === 'decision' ? `<td>${r.decision ? pill(r.decision) : ''}</td>` : `<td class="num">${fmtCol(t, r[k])}</td>`).join('')}</tr>`).join('')}
      <tr>${cols.map(([k, , t]) => { const T = { campaign_name: '<b>All campaigns + walk-ins</b>', decision: '', spend: `<b>${inr(s.totals.spend)}</b>`, shareSpend: '', identified: `<b>${n0(s.kpis.identified.actual)}</b>`, registrations: `<b>${n0(s.totals.registrations)}</b>`, confirmed: `<b>${n0(s.totals.confirmed)}</b>`, visitors: `<b>${n0(s.totals.visitors)}</b>`, regRate: pct(s.totals.regRate), showRate: pct(s.totals.showRate), optoutRate: pct(s.totals.optoutRate, 1), cpi: inr(s.totals.cpi), cpr: inr(s.totals.cpr), cpv: inr(s.totals.cpv) }; return `<td class="${k === 'campaign_name' || k === 'decision' ? '' : 'num'}">${T[k]}</td>`; }).join('')}</tr>
      </tbody></table></div></section>
      <section class="panel" id="campDetail"></section>
      <details class="more"><summary>Weekly registrations by campaign</summary><section class="panel" style="margin-top:14px"><header><h3>Weekly registrations by campaign</h3><span class="tiny">Distinct external people, by registration week (Mon start)</span></header><div class="fig" id="weeklyFig"></div><div id="weeklyLegend"></div></section></details>`;
    $('#colToggle').onclick = () => { App.allCols = !App.allCols; render(); };
    $$('th.sortable', main).forEach(th => (th.onclick = () => { const k = th.dataset.k; App.sort = { key: k, dir: App.sort.key === k ? -App.sort.dir : -1 }; render(); }));
    $$('tr.click', main).forEach(tr => (tr.onclick = () => { App.selCampaign = tr.dataset.c; renderCampDetail(); $('#campDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }));
    renderCampDetail();
    const wk = E.aggregate(E.series(App.model, App.asOf), 'week'); const ids = App.campaigns().map(c => c.campaign_id);
    lineChart($('#weeklyFig'), { x: wk.map(w => w.period), series: ids.map(id => ({ name: E.campaignName(App.model, id), color: color(id), values: wk.map(w => (w.by[id] || {}).registrations || 0) })) });
    $('#weeklyLegend').innerHTML = legend(ids.map(id => ({ name: E.campaignName(App.model, id), color: color(id) })));
  }
  function renderCampDetail() {
    const el = $('#campDetail'); if (!el) return; const s = App.snap;
    const id = App.selCampaign || (s.campaigns[0] && s.campaigns[0].campaign_id); const r = s.campaigns.find(x => x.campaign_id === id); if (!r) { el.innerHTML = ''; return; }
    const c = App.model.campaignById.get(id) || {};
    const anon = [['Impressions', r.impressions], ['Clicks', r.clicks], ['Landing-page sessions', r.sessions], ['Form starts (anonymous)', r.starts]];
    const ppl = [['Identified', r.identified], ['Registered', r.registrations], ['Confirmed', r.confirmed], ['Verified attendees', r.visitors]];
    const bars = (arr, col) => { const mx = Math.max(1, ...arr.map(a => a[1])); return arr.map(([l, v], i) => `${i ? `<div class="conv">↓ ${arr[i - 1][1] ? pct(v / arr[i - 1][1], 1) : '—'}</div>` : ''}<div class="rowbar"><span>${esc(l)}</span><span class="track"><i style="width:${v / mx * 100}%;background:${col}"></i></span><span class="num">${n0(v)}</span></div>`).join(''); };
    el.innerHTML = `<header><h3><span class="swatch" style="background:${color(id)}"></span>${esc(r.campaign_name)} ${r.decision ? pill(r.decision) : ''}</h3><span class="tiny">${esc(c.channel || '')} · owner ${esc(r.owner_name || '—')} · status ${esc(c.status || 'active')}${c.planned_budget_inr ? ' · planned budget ' + inr(c.planned_budget_inr) : ''}</span></header>
      ${c.objective ? `<p class="small muted" style="margin-top:0">Objective: ${esc(c.objective)} · Audience: ${esc(c.target_audience || '')}</p>` : ''}
      <div class="grid g2"><div><h3 class="small">Anonymous activity</h3>${bars(anon, 'var(--s0)')}<p class="tiny">CTR ${pct(r.ctr, 2)} · CPC ${inr(r.cpc)} · CPM ${inr(r.cpm)} · summed daily reach ${n0(r.reach)} (not unique)</p></div>
      <div><h3 class="small">Identified people</h3>${bars(ppl, color(id))}<p class="tiny">Opt-outs ${n0(r.optouts)} (${pct(r.optoutRate, 1)}) · nurture emails: ${n0(r.emailsSent)} sent, ${pct(r.emailOpenRate)} opened, ${pct(r.emailClickRate)} clicked · cancellations ${n0(r.cancelled)} · waitlisted ${n0(r.waitlisted)}</p></div></div>
      <div class="note"><b>Why this call:</b> ${esc((r.reasons || []).join('; ') || '—')}${r.bottleneck ? `<br><b>Weakest stage:</b> ${esc(r.bottleneck.stage)}: ${pct(r.bottleneck.value, 1)} vs portfolio median ${pct(r.bottleneck.portfolioMedian, 1)} (${pct(r.bottleneck.gap)})` : ''}</div>
      <div class="toolbar" style="margin-top:10px">${id !== 'UNATTR' ? `<button class="btn sm primary" data-newtask="${esc(id)}">Create task for this campaign</button><button class="btn sm" data-editcamp="${esc(id)}">Edit campaign</button><button class="btn sm" data-logday="${esc(id)}">Log daily results</button>` : ''}<button class="btn sm" data-ask="Diagnose ${esc(r.campaign_name)} using its funnel and compare it with the other campaigns. What should we change?">Ask the analyst about this campaign</button></div>`;
    bindCommon(el);
  }

  // ------------------------------------------------------------------ DECIDE
  function decide(main) {
    const s = App.snap; const rows = s.campaigns.filter(r => r.campaign_id !== 'UNATTR'); const th = s.settings.thresholds;
    const groups = ['SCALE', 'HOLD', 'FIX', 'STOP'];
    const blend = s.phase === 'pre-event' ? null : s.totals.blendedCampaignCpv;
    main.innerHTML = `
      <section class="finding"><h2>${esc(decisionHeadline(rows))}</h2><p class="muted small" style="margin:0">Judged on cost per ${s.phase === 'pre-event' ? 'expected ' : ''}attendee${blend ? ` (average ${inr(blend)})` : ''} and show-up. ${info('A channel is marked Stop when it costs far more than average AND fails a quality check; Scale when it is cheap with healthy quality. Before the festival, show-up is assumed (73%) and registration rates use people identified 14+ days ago, so late-converting channels are not judged too early.')}</p></section>
      <div class="board">${groups.map(g => `<div class="col"><h3>${pill(g)}<span class="tiny">${rows.filter(r => r.decision === g).length}</span></h3>${rows.filter(r => r.decision === g).map(r => decisionCard(r, s)).join('') || '<span class="tiny">None</span>'}</div>`).join('')}</div>
      <details class="more"><summary>Where the money goes · last 7 days</summary><div class="grid g2" style="margin-top:14px">
        <section class="panel"><header><h3>Where the money goes vs where the attendees come from</h3><span class="tiny">${s.phase === 'pre-event' ? 'Attendee share uses projected attendees' : 'Attributed verified attendees'}</span></header><div id="shareRows"></div>${legend([{ name: 'Share of spend', color: 'var(--ink3)' }, { name: 'Share of attendees (campaign colour)', color: 'var(--s1)' }])}</section>
        <section class="panel"><header><h3>What changed in the last 7 days</h3><span class="tiny">${s.wow ? esc(s.wow.window.last7.join(' → ')) + ' vs ' + esc(s.wow.window.prev7.join(' → ')) : ''}</span></header>${wowHtml(s)}</section>
      </div></details>
      <details class="more"><summary>Edit the rules</summary>
      <section class="panel" style="margin-top:14px"><header><h3>Decision thresholds</h3><span class="tiny">Changes re-score every campaign immediately</span></header>
        <form class="form" id="thForm">
          <label class="field">Scale if cost/attendee ≤ × blended<input type="number" step="0.05" name="scaleCpv" value="${th.scaleCpv}"></label>
          <label class="field">Stop/fix if cost/attendee ≥ × blended<input type="number" step="0.05" name="stopCpv" value="${th.stopCpv}"></label>
          <label class="field">Minimum show rate<input type="number" step="0.01" name="minShow" value="${th.minShow}"></label>
          <label class="field">Stop-level show rate<input type="number" step="0.01" name="stopShow" value="${th.stopShow}"></label>
          <label class="field">Max opt-out rate<input type="number" step="0.005" name="maxOptout" value="${th.maxOptout}"></label>
          <label class="field">Min matured registration rate<input type="number" step="0.01" name="minRegRate" value="${th.minRegRate}"></label>
        </form><div class="toolbar" style="margin-top:10px"><button class="btn primary sm" id="saveTh">Save thresholds</button><button class="btn sm" id="resetTh">Reset to defaults</button></div></section></details>`;
    bindCommon(main);
    const mx = Math.max(...rows.map(r => Math.max(r.shareSpend || 0, r.shareVisitors || 0)), 0.01);
    $('#shareRows').innerHTML = rows.map(r => `<div class="rowbar"><span><span class="swatch" style="background:${color(r.campaign_id)}"></span>${esc(r.campaign_name)}</span><span style="display:grid;gap:2px"><span class="track" style="height:9px"><i style="width:${(r.shareSpend || 0) / mx * 100}%;background:var(--ink3)"></i></span><span class="track" style="height:9px"><i style="width:${(r.shareVisitors || 0) / mx * 100}%;background:${color(r.campaign_id)}"></i></span></span><span class="num small">${pct(r.shareSpend)} / ${pct(r.shareVisitors)}</span></div>`).join('');
    $('#saveTh').onclick = async () => { const v = formVals($('#thForm')); const st = Object.assign({}, Store.data.settings || {}); st.thresholds = v; await App.saveSettings(st); toast('Thresholds saved.'); };
    $('#resetTh').onclick = async () => { const st = Object.assign({}, Store.data.settings || {}); delete st.thresholds; await App.saveSettings(st); toast('Thresholds reset.'); };
  }
  function decisionHeadline(rows) {
    const c = g => rows.filter(r => r.decision === g).length;
    return `${c('SCALE')} to scale · ${c('HOLD')} to hold · ${c('FIX')} to fix · ${c('STOP')} to stop`;
  }
  const cap = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  function decisionCard(r, s) {
    const cpv = s.phase === 'pre-event' ? r.projCpv : r.cpv; const th = s.settings.thresholds;
    const cq = r.cpvRatio == null ? '' : r.cpvRatio <= th.scaleCpv ? 'good' : r.cpvRatio >= th.stopCpv ? 'bad' : '';
    const sq = r.showRate == null ? '' : r.showRate < th.stopShow ? 'bad' : r.showRate >= th.minShow ? 'good' : '';
    return `<div class="card"><span class="t"><span class="swatch" style="background:${color(r.campaign_id)}"></span>${esc(r.campaign_name)}</span>
      <div class="stats"><span class="stat ${cq}"><b>${inr(cpv)}</b><span>${s.phase === 'pre-event' ? 'est. ' : ''}per attendee</span></span><span class="stat ${sq}"><b>${pct(r.showRate)}</b><span>showed up</span></span></div>
      ${(r.reasons || []).length || r.bottleneck ? `<details><summary>Why this call</summary><ul>${(r.reasons || []).map(x => `<li>${esc(cap(x))}</li>`).join('')}<li>Opt-out ${pct(r.optoutRate, 1)}</li></ul>${r.bottleneck ? `<span class="tiny">Weakest stage: ${esc(r.bottleneck.stage)} (${pct(r.bottleneck.gap)} vs median)</span>` : ''}</details>` : ''}
      <div class="toolbar"><button class="btn sm" data-newtask="${esc(r.campaign_id)}" data-decision="${esc(r.decision)}">Create task</button><button class="btn sm ghost" title="Ask AI why" data-ask="Why is ${esc(r.campaign_name)} marked ${esc(r.decision)}? Check the evidence, say what is assumption, and recommend a next step.">Why?</button></div></div>`;
  }
  function wowHtml(s) {
    if (!s.wow) return '<p class="muted small">Needs at least 14 days of history.</p>';
    const t = s.wow.total; const dl = (a, b) => { const d = a - b; return `${d >= 0 ? '+' : '−'}${n0(Math.abs(d))}`; };
    return `<table class="stack"><thead><tr><th>Metric</th><th class="num">Last 7</th><th class="num">Prior 7</th><th class="num">Change</th></tr></thead><tbody>
      ${[['Registrations', 'registrations'], ['Identified people', 'identified'], ['Cancellations', 'cancellations'], ['Spend', 'spend']].map(([l, k]) => `<tr><td>${l}</td><td class="num">${k === 'spend' ? inr(t[k].last7) : n0(t[k].last7)}</td><td class="num">${k === 'spend' ? inr(t[k].prev7) : n0(t[k].prev7)}</td><td class="num">${k === 'spend' ? inr(t[k].last7 - t[k].prev7) : dl(t[k].last7, t[k].prev7)}</td></tr>`).join('')}
      </tbody></table><h3 class="small" style="margin-top:12px">Biggest drivers of the registration change</h3>
      <table class="stack"><thead><tr><th>Campaign</th><th class="num">Regs last 7</th><th class="num">Δ regs</th><th class="num">Δ spend</th></tr></thead><tbody>
      ${s.wow.drivers.slice(0, 5).map(d => `<tr><td><span class="swatch" style="background:${color(d.campaign_id)}"></span>${esc(d.campaign_name)}</td><td class="num">${n0(d.regsLast7)}</td><td class="num">${dl(d.regsLast7, d.regsPrev7)}</td><td class="num">${inr(d.spendDelta)}</td></tr>`).join('')}</tbody></table>`;
  }

  // ------------------------------------------------------------------ PLAN & BETS
  function plan(main, mode) {
    const s = App.snap; const p = App.sim || JSON.parse(JSON.stringify(Store.data.plan || Store.seed.plan)); App.sim = p;
    const ids = App.campaigns().map(c => c.campaign_id);
    const presets = Store.seed.presets; const ca = Object.assign({ colleges2025: 15, costPerCollege: 2200, wave2Factor: 0.8, bandwidthCap: 40 }, Store.seed.college_assumptions || {});
    main.innerHTML = `
      <section class="panel" id="simSec" style="${mode === 'bets' ? 'display:none' : ''}"><header><h2>Budget allocation simulator</h2><span class="tiny">Uses each campaign's observed rates as of ${esc(App.asOf)} · cost rises ${Math.round((2 ** s.settings.beta - 1) * 100)}% per doubling of spend</span></header>
        <div class="toolbar" style="margin-bottom:10px">${Object.keys(presets).map(k => `<button class="btn sm" data-preset="${esc(k)}">${esc(k)}</button>`).join('')}<span class="grow"></span><button class="btn sm primary" id="savePlan">Save as team plan</button><button class="btn sm" id="planTasks">Turn budget changes into tasks</button></div>
        <div class="grid g2"><div><table class="stack"><thead><tr><th>Campaign</th><th class="num">Spent so far</th><th class="num">Plan (₹)</th></tr></thead><tbody>
          ${ids.map(id => { const r = s.campaigns.find(x => x.campaign_id === id) || {}; const nm = esc(E.campaignName(App.model, id));
            if (id === 'C04' && p.colleges != null) return `<tr><td><span class="swatch" style="background:${color(id)}"></span>${nm} ${r.decision ? pill(r.decision) : ''}<div class="tiny">Capacity-bound: colleges × ${inr(ca.costPerCollege)} each, max ${ca.bandwidthCap}</div></td><td class="num">${inr(r.spend)}</td><td class="num"><input class="cell" type="number" step="1" min="0" max="${ca.bandwidthCap}" id="colleges" value="${+p.colleges}" aria-label="Partner colleges"><div class="tiny">colleges</div></td></tr>`;
            return `<tr><td><span class="swatch" style="background:${color(id)}"></span>${nm} ${r.decision ? pill(r.decision) : ''}</td><td class="num">${inr(r.spend)}</td><td class="num"><input class="cell" type="number" step="1000" min="0" data-alloc="${esc(id)}" value="${+(p.alloc[id] || 0)}" aria-label="Planned spend for ${nm}"></td></tr>`; }).join('')}
          <tr><td>Commitment Pass (Bet 1, no direct attendees)</td><td></td><td class="num"><input class="cell" type="number" step="1000" min="0" id="showupBudget" value="${+(p.showupBudget || 0)}"></td></tr></tbody></table>
          <div class="form" style="margin-top:10px">
            <label class="field">Show-up lift (share of gap to 90% closed)<input type="number" step="0.05" min="0" max="1" id="showLift" value="${p.showLift}"></label>
            <label class="field">Registration-rate lift (pts)<input type="number" step="0.01" min="0" max="0.3" id="regLift" value="${p.regLift}"></label>
            <label class="field">Referral k-factor<input type="number" step="0.01" min="0" max="1" id="referralK" value="${p.referralK}"></label>
            <label class="field">Walk-ins as share of attendees<input type="number" step="0.01" min="0" max="0.5" id="walkinRate" value="${p.walkinRate != null ? p.walkinRate : s.settings.walkinRate}"></label>
          </div></div>
          <div id="simOut"></div></div></section>
      <section class="panel" id="betSec" style="${mode === 'sim' ? 'display:none' : ''}"><header><h2>Five growth bets, ranked</h2><span class="tiny">ICE = impact × confidence × ease (1–10 each). Edits re-rank and save for the team.</span></header><div id="bets" class="grid"></div></section>`;
    bindCommon(main);
    const readSim = () => { $$('[data-alloc]', main).forEach(i => (p.alloc[i.dataset.alloc] = +i.value || 0)); if ($('#colleges')) p.colleges = Math.min(ca.bandwidthCap, Math.max(0, +$('#colleges').value || 0)); p.showupBudget = +$('#showupBudget').value || 0; p.showLift = +$('#showLift').value || 0; p.regLift = +$('#regLift').value || 0; p.referralK = +$('#referralK').value || 0; p.walkinRate = +$('#walkinRate').value || 0; };
    const update = () => { readSim(); renderSim(p); };
    $$('input', main).forEach(i => i.addEventListener('input', update));
    $$('[data-preset]', main).forEach(b => (b.onclick = () => { App.sim = JSON.parse(JSON.stringify(Object.assign({ name: b.dataset.preset }, presets[b.dataset.preset]))); render(); }));
    $('#savePlan').onclick = async () => { readSim(); await App.savePlan(JSON.parse(JSON.stringify(p))); toast('Plan saved for the team.'); };
    $('#planTasks').onclick = async () => {
      readSim(); let n = 0;
      for (const id of ids) {
        const r = s.campaigns.find(x => x.campaign_id === id); const cur = r ? r.spend : 0; const nx = id === 'C04' && p.colleges != null ? p.colleges * ca.costPerCollege : (p.alloc[id] || 0); if (!cur && !nx) continue;
        const ch = cur ? (nx - cur) / cur : 1; if (Math.abs(ch) < 0.2) continue;
        const c = App.model.campaignById.get(id);
        await App.saveTask({ title: id === 'C04' && p.colleges != null ? `Sign ${p.colleges} partner colleges (${inr(nx)}) for College Partnerships` : `${ch > 0 ? 'Scale up' : 'Cut back'} ${E.campaignName(App.model, id)}: ${inr(cur)} → ${inr(nx)} next cycle`, campaign_id: id, owner_id: c ? c.owner_id : '', due: E.addDays(App.asOf, 7), priority: Math.abs(ch) > 0.5 ? 'high' : 'medium', source: 'plan', notes: `From the allocation simulator (as of ${App.asOf}). Change ${pct(ch)}.` }); n++;
      }
      toast(n ? `${n} task(s) created in Tasks & campaigns.` : 'No campaign budget moved by 20% or more.');
    };
    renderSim(p); renderBets();
  }
  function renderSim(p) {
    const s = App.snap; const ca = Object.assign({ colleges2025: 15, costPerCollege: 2200, wave2Factor: 0.8, bandwidthCap: 40 }, Store.seed.college_assumptions || {});
    const r = E.simulate(s, p.alloc, Object.assign({ showLift: p.showLift, regLift: p.regLift, referralK: p.referralK, walkinRate: p.walkinRate, extraSpend: p.showupBudget }, p.colleges != null ? { colleges: p.colleges, colleges2025: ca.colleges2025, costPerCollege: ca.costPerCollege, wave2Factor: ca.wave2Factor, bandwidthCap: ca.bandwidthCap } : {}));
    const goal = s.kpis.visitors.goal; const budget = s.kpis.spend.budget;
    const obsWalk = s.totals.regVisitors ? s.totals.walkins / s.totals.regVisitors : s.settings.walkinRate;
    const last = E.simulate(s, Object.fromEntries(s.campaigns.map(c => [c.campaign_id, c.spend])), { walkinRate: s.phase === 'post-event' ? obsWalk : s.settings.walkinRate });
    const mx = Math.max(1, ...r.rows.map(x => x.visitors));
    $('#simOut').innerHTML = `<div class="grid g3" style="margin-bottom:10px">
        <div class="kpi"><span class="label">Projected verified attendees</span><span class="fig-num">${n0(r.totalVisitors)}</span><span class="small muted">${pct(r.totalVisitors / goal)} of the ${n0(goal)} goal</span></div>
        <div class="kpi"><span class="label">Total spend</span><span class="fig-num" style="color:${r.spend > budget ? 'var(--crit)' : 'inherit'}">${inr(r.spend)}</span><span class="small muted">${r.spend > budget ? 'Over' : 'Within'} the ${inr(budget)} budget</span></div>
        <div class="kpi"><span class="label">Blended ₹ per attendee</span><span class="fig-num">${inr(r.blendedCpv)}</span><span class="small muted">Same spend replayed at current rates: ${n0(last.totalVisitors)} attendees</span></div></div>
      ${r.rows.map(x => `<div class="rowbar"><span><span class="swatch" style="background:${color(x.campaign_id)}"></span>${esc(x.campaign_name)}</span><span class="track"><i style="width:${(x.visitors || 0) / mx * 100}%;background:${color(x.campaign_id)}"></i></span><span class="num small">${n0(x.visitors)} · ${inr(x.cpv)}</span></div>`).join('')}
      ${p.colleges != null ? `<p class="tiny">College Partnerships: ${n0(p.colleges)} colleges × ${n0(r.rows.find(x => x.campaign_id === 'C04').regs_per_college)} registrations per college (wave 2 at ${pct(ca.wave2Factor)}), assuming 2025 covered ${ca.colleges2025} colleges. Validate in wave 1.</p>` : ''}
      <p class="tiny">Campaign attendees ${n0(r.campaignVisitors)} + referral loop ${n0(r.referralVisitors)} + walk-ins ${n0(r.walkins)}. These are projections: model assumptions, not observed outcomes.</p>`;
  }
  const PITCH = {
    B1: 'Sign-up = booking a timed squad slot, then WhatsApp nudges so people actually come.',
    B2: 'Colleges’ fest committees bring their students; a College Cup ranks them on who shows up.',
    B3: 'Every registrant gets an invite link; bring 3 friends and skip the queue.',
    B4: 'Catch people already searching, and win back those who started but didn’t register.',
    B5: 'Cut paid ads and creators to pay-per-verified-attendee only. Frees ₹92k for bets 1–4.'
  };
  function renderBets() {
    const el = $('#bets'); if (!el) return;
    const bets = Store.data.bets.slice().map(b => Object.assign({}, b, { ice: (+b.impact || 0) * (+b.confidence || 0) * (+b.ease || 0) })).sort((a, b) => b.ice - a.ice);
    const tasks = Store.data.tasks;
    el.innerHTML = bets.map((b, i) => {
      const bt = tasks.filter(t => t.bet_id === b.id); const done = bt.filter(t => t.status === 'done').length;
      const one = b.pitch || PITCH[b.id] || String(b.concept || '').split(/(?<=\.)\s/)[0];
      return `<div class="card betcard"><span class="rank ${b.base_visitors < 0 ? 'neg' : ''}">${i + 1}</span><div class="body"><div class="toolbar"><span class="t" style="font-size:16px">${esc(b.name)}</span><span class="tag">${esc(b.status)}</span></div>
        <p class="small muted" style="margin:0">${esc(one)}</p>
        <div class="stats"><span class="stat ${b.base_visitors < 0 ? 'bad' : 'good'}"><b>${b.base_visitors >= 0 ? '+' : ''}${n0(b.base_visitors)}</b><span>attendees (base)</span></span><span class="stat"><b>${inr(b.budget_inr)}</b><span>budget</span></span><span class="stat"><b>${esc(App.ownerName(b.owner_id).split(' ')[0])}</b><span>owner</span></span><span class="stat"><b>${done}/${bt.length}</b><span>tasks done</span></span></div>
        <details><summary>Details, evidence and scoring</summary><p class="small">${esc(b.concept)}</p><p class="small muted"><b>Evidence:</b> ${esc(b.why)}</p><p class="small muted">Stretch: ${b.stretch_visitors >= 0 ? '+' : ''}${n0(b.stretch_visitors)} attendees · ICE ${b.ice}</p>
          <p class="small"><b>Test:</b> ${esc(b.test)}<br><b>Leading KPIs:</b> ${esc((b.kpis || []).join(' · '))}<br><b>Scale:</b> ${esc(b.scale)}<br><b>Change:</b> ${esc(b.change)}<br><b>Stop:</b> ${esc(b.stop)}<br><b>Timeline:</b> ${esc(b.timeline)}${b.depends_on && b.depends_on.length ? '<br><b>Depends on:</b> ' + esc(b.depends_on.join(', ')) : ''}</p>
          ${bt.length ? `<ul class="small">${bt.map(t => `<li>${esc(t.title)} — ${esc(t.status)}</li>`).join('')}</ul>` : ''}
        <div class="toolbar"><label class="field" style="width:90px">Impact<input type="number" min="1" max="10" data-bet="${esc(b.id)}" data-f="impact" value="${b.impact}"></label><label class="field" style="width:110px">Confidence<input type="number" min="1" max="10" data-bet="${esc(b.id)}" data-f="confidence" value="${b.confidence}"></label><label class="field" style="width:90px">Ease<input type="number" min="1" max="10" data-bet="${esc(b.id)}" data-f="ease" value="${b.ease}"></label>
        <label class="field" style="width:160px">Status<select data-bet="${esc(b.id)}" data-f="status">${['testing', 'scaling', 'paused', 'deprioritised', 'stopped'].map(x => `<option ${x === b.status ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        </div></details><div class="toolbar"><button class="btn sm" data-newtask="" data-bet-task="${esc(b.id)}">Add task</button></div></div></div>`;
    }).join('');
    $$('[data-bet]', el).forEach(inp => (inp.onchange = async () => { const b = Store.data.bets.find(x => x.id === inp.dataset.bet); const nb = Object.assign({}, b, { [inp.dataset.f]: inp.type === 'number' ? Math.max(1, Math.min(10, +inp.value || 1)) : inp.value }); await App.saveBet(nb); toast('Bet updated.'); }));
    $$('[data-bet-task]', el).forEach(btn => (btn.onclick = () => { const b = Store.data.bets.find(x => x.id === btn.dataset.betTask); taskModal({ bet_id: b.id, owner_id: b.owner_id, campaign_id: (b.campaigns || [])[0] || '', title: '' }); }));
  }

  // ------------------------------------------------------------------ EXPERIMENTS
  const fmtU = (v, u) => v == null || v === '' ? '—' : (u === '₹' ? '₹' + n0(+v) : u === '%' ? v + '%' : v + (u && u !== 'index' && u !== '' ? ' ' + u : ''));
  function gateCall(b, v, g) {
    const m = b.metric; if (!m || v == null || v === '' || !isFinite(+v)) return { call: 'NO DATA', why: 'No reading logged yet' };
    v = +v; const gr = m.guardrail || {};
    if (g != null && g !== '' && isFinite(+g)) {
      if (gr.max != null && +g > gr.max) return { call: 'STOP', why: `Guardrail breached: ${gr.name} ${g}${gr.unit || ''} > ${gr.max}${gr.unit || ''}` };
      if (gr.min != null && +g < gr.min) return { call: 'CHANGE', why: `Guardrail below floor: ${gr.name} ${g}${gr.unit || ''} < ${gr.min}${gr.unit || ''}` };
    }
    if (m.direction === 'lower') { if (v <= m.scale) return { call: 'SCALE', why: `${v} ≤ ${m.scale}` }; if (v > m.stop) return { call: 'STOP', why: `${v} > ${m.stop}` }; return { call: 'CHANGE', why: `between ${m.scale} and ${m.stop}` }; }
    if (v >= m.scale) return { call: 'SCALE', why: `${v} ≥ ${m.scale}` };
    if (v < m.stop || (m.stop === 0 && v <= 0)) return { call: 'STOP', why: `${v} ${m.stop === 0 ? '≤' : '<'} ${m.stop}` };
    return { call: 'CHANGE', why: `between ${m.stop} and ${m.scale}` };
  }
  App.gateCall = gateCall;
  function dataSuggestion(b) {
    const s = App.snap; const row = id => s.campaigns.find(r => r.campaign_id === id) || {};
    const ca = Object.assign({ colleges2025: 15, rampShare: { 3: 0.16, 5: 0.2, 7: 0.39, 9: 0.77, 11: 1 } }, Store.seed.college_assumptions || {});
    if (b.id === 'B2') {
      const c = App.model.campaignById.get('C04'); if (!c) return null; const r = row('C04');
      const weeks = Math.floor(E.daysBetween(String(c.planned_start_at).slice(0, 10), App.asOf) / 7); if (weeks < 1) return { note: 'College Partnerships has not started by this date.' };
      const keys = Object.keys(ca.rampShare).map(Number).sort((a, b) => a - b); let share = ca.rampShare[keys[keys.length - 1]];
      for (let i = 0; i < keys.length; i++) { if (weeks <= keys[i]) { const k0 = i ? keys[i - 1] : 0, s0 = i ? ca.rampShare[k0] : 0; share = s0 + (ca.rampShare[keys[i]] - s0) * (weeks - k0) / (keys[i] - k0); break; } }
      const perCollege = r.registrations / ca.colleges2025; const expected = 30 * share;
      return { value: E.round(perCollege / expected, 2), guard: E.round(s.phase === 'pre-event' ? r.projCpv : r.cpv), n: ca.colleges2025, note: `Week ${weeks}: ${E.round(perCollege, 1)} registrations per college vs ${E.round(expected, 1)} expected on the 2025 curve (${ca.colleges2025} colleges assumed). In this replay the curve comes from the same season, so treat it as a demo of the mechanics.` };
    }
    if (b.id === 'B5') {
      const a = row('C02'), c = row('C03'); const sp = (a.spend || 0) + (c.spend || 0); const vis = (s.phase === 'pre-event' ? (a.projVisitors || 0) + (c.projVisitors || 0) : (a.visitors || 0) + (c.visitors || 0));
      return { value: vis ? Math.round(sp / vis) : null, guard: E.round(((a.optouts || 0) + (c.optouts || 0)) / Math.max(1, (a.identified || 0) + (c.identified || 0)) * 100, 1), n: (a.identified || 0) + (c.identified || 0), note: `${s.phase === 'pre-event' ? 'Projected' : 'Actual'} ₹ per attendee across Paid Social + Creator Partners; guardrail = combined opt-out %.` };
    }
    if (b.id === 'B4') { const a = row('C06'), c = row('C07'); return { value: null, guard: E.round(((a.optouts || 0) + (c.optouts || 0)) / Math.max(1, (a.identified || 0) + (c.identified || 0)) * 100, 1), n: s.pacing.pendingLeads, note: `The guardrail (opt-out %) comes from the data. Incremental registrations per 100 leads need the holdout split, which the source data does not record: log it from the nurture tool. ${n0(s.pacing.pendingLeads)} identified people are currently in the 14-day registration window.` }; }
    return { note: b.id === 'B1' ? 'Pass activation by arm comes from the WhatsApp/messaging tool, which is not in the source data. Log the treatment − holdout gap here.' : 'k-factor needs referral-link attribution, which is not in the source data. Log it from the referral tool.' };
  }
  function experiments(main) {
    const bets = Store.data.bets.slice().map(b => Object.assign({}, b, { ice: (+b.impact || 0) * (+b.confidence || 0) * (+b.ease || 0) })).sort((a, b) => b.ice - a.ice);
    main.innerHTML = `
      ${Store.data.bets.some(b => (b.log || []).some(l => l.demo)) ? `<div class="note" style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><span><b>“Demo” readings are examples</b> so you can see each rule work. Clear them before real use.</span><button class="btn sm" id="clearDemo">Clear demo readings</button></div>` : ''}
      <section class="finding"><h2>One number per bet. The rule decides.</h2><p class="muted small" style="margin:0">Log a reading → get Scale, Change or Stop.</p></section>
      <details class="more"><summary>Is my test big enough? (sample-size check)</summary><section class="panel" style="margin-top:12px"><header><h3>Can this test detect the effect?</h3><span class="tiny">Two-sided 5% significance, 80% power, two proportions</span></header>
        <div class="form"><label class="field">Baseline rate (%)<input type="number" id="mdeP" value="77" step="1"></label><label class="field">Treatment group size<input type="number" id="mdeN1" value="2200"></label><label class="field">Control / holdout size<input type="number" id="mdeN2" value="940"></label><div class="kpi"><span class="label">Smallest detectable lift</span><span class="fig-num" id="mdeOut">—</span><span class="small muted" id="mdeNote"></span></div></div></section></details>
      <div class="grid">${bets.map(expCard).join('')}</div>`;
    bindCommon(main);
    const mdeRun = () => { const p = (+$('#mdeP').value || 0) / 100, n1 = +$('#mdeN1').value, n2 = +$('#mdeN2').value; const m = E.mde(p, n1, n2); $('#mdeOut').textContent = m == null ? '—' : (m * 100).toFixed(1) + ' pts'; $('#mdeNote').textContent = m == null ? 'Enter a rate between 1 and 99 and both group sizes.' : `Effects smaller than this look like noise. A gate set below it can't be read reliably.`; };
    ['#mdeP', '#mdeN1', '#mdeN2'].forEach(id => $(id).addEventListener('input', mdeRun)); mdeRun();
    const cd = $('#clearDemo'); if (cd) cd.onclick = async () => { for (const b of Store.data.bets) if ((b.log || []).some(l => l.demo)) await App.saveBet(Object.assign({}, b, { log: b.log.filter(l => !l.demo) })); toast('Demo readings cleared.'); };
    $$('[data-logexp]', main).forEach(btn => (btn.onclick = async () => {
      const id = btn.dataset.logexp; const b = Store.data.bets.find(x => x.id === id); const f = $(`#lf-${id}`);
      const v = formVals(f); if (v.value == null && v.guard == null) { toast('Enter a reading or a guardrail value.'); return; }
      const entry = { id: 'L' + Date.now().toString(36), date: App.asOf, value: v.value, guard: v.guard, n: v.n, note: v.note || '', source: btn.dataset.src || 'manual', logged_at: new Date().toISOString() };
      await App.saveBet(Object.assign({}, b, { log: (b.log || []).concat([entry]) })); toast('Reading logged. Gate re-evaluated.');
    }));
    $$('[data-usedata]', main).forEach(btn => (btn.onclick = () => { const b = Store.data.bets.find(x => x.id === btn.dataset.usedata); const sug = dataSuggestion(b) || {}; const f = $(`#lf-${b.id}`); if (sug.value != null) f.value.value = sug.value; if (sug.guard != null) f.guard.value = sug.guard; if (sug.n != null) f.n.value = sug.n; f.note.value = sug.note || ''; $(`[data-logexp="${b.id}"]`).dataset.src = 'data'; }));
    $$('[data-dellog]', main).forEach(btn => (btn.onclick = async () => { const [bid, lid] = btn.dataset.dellog.split('|'); const b = Store.data.bets.find(x => x.id === bid); await App.saveBet(Object.assign({}, b, { log: (b.log || []).filter(l => l.id !== lid) })); toast('Reading removed.'); }));
    $$('[data-gatetask]', main).forEach(btn => (btn.onclick = () => { const b = Store.data.bets.find(x => x.id === btn.dataset.gatetask); const last = (b.log || []).slice(-1)[0] || {}; const g = gateCall(b, last.value, last.guard); const act = { SCALE: b.scale, CHANGE: b.change, STOP: b.stop }[g.call] || '';
      taskModal({ title: `${b.name}: ${g.call === 'SCALE' ? 'scale' : g.call === 'STOP' ? 'stop' : 'change'} (${act.split('→').pop().trim()})`, bet_id: b.id, owner_id: b.owner_id, campaign_id: (b.campaigns || [])[0] || '', priority: g.call === 'CHANGE' ? 'medium' : 'high', source: 'insight', notes: `Gate call ${g.call} on ${last.date}: ${b.metric.name} = ${last.value}${b.metric.unit ? ' ' + b.metric.unit : ''} (${g.why}). Rule: ${act}` }); }));
  }
  function expCard(b, i) {
    const m = b.metric || {}; const allLog = (b.log || []).slice().sort((x, y) => String(x.date).localeCompare(String(y.date))); const log = allLog.filter(l => String(l.date) <= App.asOf); const later = allLog.length - log.length;
    const last = log[log.length - 1] || {}; const g = gateCall(b, last.value, last.guard); const map = { SCALE: 'SCALE', CHANGE: 'FIX', STOP: 'STOP', 'NO DATA': 'NO DATA' };
    const act = { SCALE: b.scale, CHANGE: b.change, STOP: b.stop }[g.call];
    const gr = m.guardrail || {}; const canData = ['B2', 'B4', 'B5'].includes(b.id);
    return `<section class="panel"><header><h3>#${i + 1} ${esc(b.name)} <span class="tag">${esc(b.status)}</span></h3><span>${g.call === 'NO DATA' ? pill('NO DATA') : `<span class="pill ${map[g.call]}">${ICON[map[g.call]]} ${esc(g.call === 'CHANGE' ? 'Change' : DECISION_LABEL[g.call])}</span>`}</span></header>
      <p class="small" style="margin:0 0 4px"><b>Watch:</b> ${esc(m.name || '—')} · read ${esc(m.read || '')} ${info('Guardrail: ' + (gr.name || '—') + (gr.max != null ? ' must stay ≤ ' + fmtU(gr.max, gr.unit) : gr.min != null ? ' must stay ≥ ' + fmtU(gr.min, gr.unit) : '') + '. Power: ' + (m.power || ''))}</p>
      <p class="small" style="margin:0 0 8px"><span class="pill SCALE">▲ Scale</span> ${m.direction === 'lower' ? '≤' : '≥'} ${esc(fmtU(m.scale, m.unit))} &nbsp; <span class="pill FIX">◆ Change</span> in between &nbsp; <span class="pill STOP">✕ Stop</span> ${m.direction === 'lower' ? '>' : (m.stop === 0 ? '≤' : '<')} ${esc(fmtU(m.stop, m.unit))}</p>
      ${last.date ? `<div class="note"><b>${esc(last.date)}:</b> ${esc(fmtU(last.value, m.unit))}${last.guard != null ? ` · ${esc(gr.name || 'guardrail')} ${esc(fmtU(last.guard, gr.unit))}` : ''}${last.demo ? ' <span class="tag ai">demo</span>' : ''} → <b>${esc(act || '')}</b></div>` : `<div class="note">No reading yet. ${esc((dataSuggestion(b) || {}).note || '')}</div>`}
      ${later ? `<p class="tiny">${later} later reading(s) hidden: the date in the top bar is ${esc(App.asOf)}.</p>` : ''}
      <div class="toolbar" style="margin-top:8px"><button class="btn sm" data-gatetask="${esc(b.id)}" ${last.date ? '' : 'disabled'}>Turn the call into a task</button><button class="btn sm ghost" data-ask="Review the ${esc(b.name)} experiment: latest readings, the rule, and whether the data supports the call. Say what is missing.">Ask AI</button></div>
      <details class="more" style="margin-top:10px"><summary>Log a reading · history (${log.length})</summary><div class="grid g2" style="margin-top:10px"><div>
        <form class="form" id="lf-${esc(b.id)}" onsubmit="return false">
          <label class="field">Reading (${esc(m.unit || 'value')})<input type="number" step="any" name="value"></label>
          <label class="field">${esc(gr.name || 'Guardrail')} (${esc(gr.unit || '')})<input type="number" step="any" name="guard"></label>
          <label class="field">Sample size<input type="number" name="n"></label>
          <label class="field wide">Note<input name="note"></label></form>
        <div class="toolbar" style="margin-top:8px"><button class="btn sm primary" data-logexp="${esc(b.id)}">Log reading for ${esc(App.asOf)}</button>${canData ? `<button class="btn sm" data-usedata="${esc(b.id)}">Use data</button>` : ''}</div></div>
        <div>${log.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th class="num">Value</th><th class="num">Guardrail</th><th>Call</th><th></th></tr></thead><tbody>${log.slice().reverse().map(l => `<tr><td>${esc(l.date)}</td><td class="num">${esc(fmtU(l.value, m.unit))}</td><td class="num">${esc(fmtU(l.guard, gr.unit))}</td><td>${esc(gateCall(b, l.value, l.guard).call)}${l.source === 'data' ? ' <span class="tag">data</span>' : ''}${l.demo ? ' <span class="tag ai">demo</span>' : ''}</td><td><button class="btn sm ghost danger" data-dellog="${esc(b.id)}|${esc(l.id)}" aria-label="Remove reading">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No readings yet.</p>'}</div></div></details>
      </section>`;
  }

  // ------------------------------------------------------------------ EXECUTION
  function execution(main, mode) {
    const f = App.taskFilter; const asOf = App.asOf;
    let tasks = Store.data.tasks.slice();
    if (f.owner) tasks = tasks.filter(t => t.owner_id === f.owner); if (f.campaign) tasks = tasks.filter(t => t.campaign_id === f.campaign); if (f.bet) tasks = tasks.filter(t => t.bet_id === f.bet);
    const prio = { high: 0, medium: 1, low: 2 }; tasks.sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || prio[a.priority] - prio[b.priority]);
    const overdue = Store.data.tasks.filter(t => t.status !== 'done' && t.due && t.due < asOf).length;
    const cols = [['todo', 'To do'], ['doing', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']];
    const camps = App.campaigns();
    main.innerHTML = `
      <section class="panel" style="${mode === 'setup' ? 'display:none' : ''}"><header><h2>Action items</h2><span class="tiny">${n0(Store.data.tasks.length)} tasks · ${overdue} overdue as of ${esc(asOf)}</span></header>
      <div class="toolbar" style="margin-bottom:12px"><button class="btn primary" id="newTask">New task</button>
        <label class="field">Owner<select id="fOwner"><option value="">All</option>${ownerOptions(f.owner)}</select></label>
        <label class="field">Campaign<select id="fCamp"><option value="">All</option>${camps.map(c => `<option value="${esc(c.campaign_id)}" ${c.campaign_id === f.campaign ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
        <label class="field">Bet<select id="fBet">${betOptions(f.bet).replace('— none —', 'All')}</select></label></div>
      <div class="kanban">${cols.map(([st, l]) => `<div class="col"><h3>${esc(l)}<span class="tiny">${tasks.filter(t => t.status === st).length}</span></h3>${tasks.filter(t => t.status === st).map(taskCard).join('') || '<span class="tiny">Nothing here</span>'}</div>`).join('')}</div></section>
      <section class="panel" style="${mode === 'setup' ? '' : 'display:none'}"><header><h2>Campaign management</h2><span class="tiny">Pacing compares spend with the saved team plan, spread evenly over each campaign's window</span><button class="btn sm" id="newCamp">Add campaign</button></header>
      <div class="scroll"><table class="stack"><thead><tr><th>Campaign</th><th>Owner</th><th>Status</th><th class="num">Team plan</th><th class="num">Spent</th><th class="num">Expected by now</th><th>Pacing</th><th>Planned window</th><th>Open tasks</th><th></th></tr></thead><tbody>
      ${camps.map(c => { const r = App.snap.campaigns.find(x => x.campaign_id === c.campaign_id) || {}; const open = Store.data.tasks.filter(t => t.campaign_id === c.campaign_id && t.status !== 'done').length; const pc = pacing(c, r); return `<tr><td><span class="swatch" style="background:${color(c.campaign_id)}"></span>${esc(c.campaign_name)} <span class="tiny">${esc(c.campaign_id)} · ${esc(c.channel)}</span></td><td>${esc(App.ownerName(c.owner_id))}</td><td>${esc(c.status || 'active')}</td><td class="num">${inr(pc.plan)}</td><td class="num">${inr(r.spend)}</td><td class="num">${inr(pc.expected)}</td><td>${pc.flag}</td><td class="small">${esc(String(c.planned_start_at || '').slice(0, 10))} → ${esc(String(c.planned_end_at || '').slice(0, 10))}</td><td>${open}</td><td><button class="btn sm" data-editcamp="${esc(c.campaign_id)}">Edit</button></td></tr>`; }).join('')}
      </tbody></table></div></section>`;
    bindCommon(main);
    $('#newTask').onclick = () => taskModal();
    $('#fOwner').onchange = e => { f.owner = e.target.value; render(); }; $('#fCamp').onchange = e => { f.campaign = e.target.value; render(); }; $('#fBet').onchange = e => { f.bet = e.target.value; render(); };
    $$('[data-task]', main).forEach(b => (b.onclick = () => taskModal(Store.data.tasks.find(t => t.id === b.dataset.task))));
    $$('[data-move]', main).forEach(b => (b.onclick = async e => { e.stopPropagation(); const t = Store.data.tasks.find(x => x.id === b.dataset.id); await App.saveTask(Object.assign({}, t, { status: b.dataset.move })); }));
    $('#newCamp').onclick = () => campaignModal(null);
  }
  function pacing(c, r) {
    const plan = Store.data.plan || {}; const ca = Object.assign({ costPerCollege: 2200 }, Store.seed.college_assumptions || {});
    let p = c.planned_budget_inr || (c.campaign_id === 'C04' && plan.colleges != null ? plan.colleges * ca.costPerCollege : (plan.alloc || {})[c.campaign_id]);
    if (!p) return { plan: null, expected: null, flag: '<span class="tiny">no plan</span>' };
    const st = String(c.planned_start_at || '').slice(0, 10), en = String(c.planned_end_at || '').slice(0, 10) || App.model.event.endDate;
    const tot = Math.max(1, E.daysBetween(st, en)); const el = Math.min(tot, Math.max(0, E.daysBetween(st, App.asOf) + 1));
    const exp = p * el / tot; const ratio = exp ? (r.spend || 0) / exp : null;
    const flag = ratio == null ? '—' : ratio > 1.2 ? `<span class="pill STOP">▲ ${pct(ratio)} over-pacing</span>` : ratio < 0.8 ? `<span class="pill FIX">▼ ${pct(ratio)} under</span>` : `<span class="pill SCALE">● ${pct(ratio)} on pace</span>`;
    return { plan: p, expected: exp, flag };
  }
  function taskCard(t) {
    const over = t.status !== 'done' && t.due && t.due < App.asOf;
    const next = { todo: 'doing', doing: 'done', blocked: 'doing', done: 'todo' }[t.status]; const nl = { doing: 'Start', done: 'Mark done', todo: 'Reopen' }[next];
    return `<div class="card"><button class="btn ghost" style="justify-content:flex-start;text-align:left;border:0;padding:0;min-height:0;font-weight:600" data-task="${esc(t.id)}">${esc(t.title)}</button>
      <span class="toolbar small">${t.campaign_id ? `<span><span class="swatch" style="background:${color(t.campaign_id)}"></span>${esc(E.campaignName(App.model, t.campaign_id))}</span>` : ''}<span class="muted">${esc(App.ownerName(t.owner_id))}</span></span>
      <span class="toolbar"><span class="tag ${over ? 'over' : ''}">${over ? 'Overdue · ' : 'Due '}${esc(t.due || '—')}</span><span class="tag">${esc(t.priority)}</span>${t.bet_id ? `<span class="tag">${esc(t.bet_id)}</span>` : ''}${t.source === 'ai' ? '<span class="tag ai">from AI analyst</span>' : t.source === 'insight' ? '<span class="tag">from insight</span>' : ''}</span>
      <span class="toolbar">${next ? `<button class="btn sm" data-move="${next}" data-id="${esc(t.id)}">${nl}</button>` : ''}${t.status !== 'blocked' && t.status !== 'done' ? `<button class="btn sm ghost" data-move="blocked" data-id="${esc(t.id)}">Blocked</button>` : ''}</span></div>`;
  }
  function campaignModal(id) {
    const c = id ? App.model.campaignById.get(id) : { campaign_id: nextCampaignId(), campaign_name: '', channel: '', target_audience: '', objective: '', owner_id: Object.keys(App.owners())[0], planned_start_at: App.asOf + 'T09:00:00+05:30', planned_end_at: App.model.event.endDate + 'T20:00:00+05:30', status: 'active' };
    modal(`<h2>${id ? 'Edit campaign' : 'Add campaign'}</h2><form class="form" id="campForm">
      <label class="field wide">Name<input name="campaign_name" value="${esc(c.campaign_name)}" required></label>
      <label class="field">Channel<input name="channel" value="${esc(c.channel)}"></label>
      <label class="field">Owner<select name="owner_id">${ownerOptions(c.owner_id)}</select></label>
      <label class="field">Status<select name="status">${['active', 'paused', 'stopped', 'planned'].map(x => `<option ${x === (c.status || 'active') ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="field">Planned budget (₹)<input type="number" step="1000" name="planned_budget_inr" value="${c.planned_budget_inr || ''}"></label>
      <label class="field">Planned start<input type="date" name="planned_start" value="${esc(String(c.planned_start_at || '').slice(0, 10))}"></label>
      <label class="field">Planned end<input type="date" name="planned_end" value="${esc(String(c.planned_end_at || '').slice(0, 10))}"></label>
      <label class="field wide">Target audience<input name="target_audience" value="${esc(c.target_audience)}"></label>
      <label class="field wide">Objective<textarea name="objective">${esc(c.objective)}</textarea></label>
      <label class="field wide">Notes<textarea name="notes">${esc(c.notes || '')}</textarea></label></form>
      <footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="saveCamp">Save</button></footer>`, (m, close) => {
      $('#saveCamp', m).onclick = async () => {
        const v = formVals($('#campForm', m)); if (!v.campaign_name.trim()) { toast('Name the campaign.'); return; }
        const data = { campaign_name: v.campaign_name, channel: v.channel, owner_id: v.owner_id, owner_name: App.ownerName(v.owner_id), status: v.status, planned_budget_inr: v.planned_budget_inr, target_audience: v.target_audience, objective: v.objective, notes: v.notes, planned_start_at: v.planned_start ? v.planned_start + 'T09:00:00+05:30' : c.planned_start_at, planned_end_at: v.planned_end ? v.planned_end + 'T20:00:00+05:30' : c.planned_end_at };
        if (id) await App.addChange('campaigns', 'patch', id, data, `Edited campaign ${c.campaign_name}`);
        else await App.addChange('campaigns', 'add', c.campaign_id, Object.assign({ campaign_id: c.campaign_id, created_at: new Date().toISOString() }, data), `Added campaign ${v.campaign_name}`);
        close(); toast('Campaign saved. Analytics updated.');
      };
    });
  }
  function nextCampaignId() { const n = Math.max(0, ...App.campaigns().map(c => +String(c.campaign_id).replace(/\D/g, '') || 0)) + 1; return 'C' + String(n).padStart(2, '0'); }

  // ------------------------------------------------------------------ DATA
  function dataTab(main) {
    const M = App.model; const f = App.dailyFilter; const st = App.settings();
    let daily = M.T.daily.slice(); if (f.campaign) daily = daily.filter(r => r.campaign_id === f.campaign); if (f.from) daily = daily.filter(r => r.activity_date >= f.from);
    daily.sort((a, b) => b.activity_date.localeCompare(a.activity_date) || String(a.campaign_id).localeCompare(b.campaign_id));
    const shown = daily.slice(0, 60);
    const changes = Store.data.changes.slice().sort((a, b) => b.ts - a.ts);
    main.innerHTML = `
      <section class="hero"><h2>Change the data, and every number updates</h2><p class="muted" style="margin:0">Each edit is logged and can be undone. Open a section to edit it.</p></section>
      <details class="more"><summary>Targets & budget</summary><section class="panel" style="margin-top:12px"><header><h2>Targets & budget</h2><span class="tiny">The version in force on the as-of date applies · edit a cell to change it</span></header>
        <div class="scroll"><table><thead><tr><th>Version</th><th>Effective from</th><th class="num">Identified goal</th><th class="num">Registration goal</th><th class="num">Attendee goal</th><th class="num">Budget (₹)</th></tr></thead><tbody>
        ${M.T.targets.map(t => `<tr><td>${esc(t.target_version)}</td><td>${esc(String(t.effective_at).slice(0, 16).replace('T', ' '))}</td>${['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr'].map(k => `<td class="num"><input class="cell" type="number" data-tgt="${esc(t.target_version)}" data-k="${k}" value="${+t[k]}"></td>`).join('')}</tr>`).join('')}
        </tbody></table></div><button class="btn sm" id="addTarget" style="margin-top:8px">Add target version</button></section></details>
      <details class="more" open><summary>Daily campaign results (spend, clicks, sessions)</summary><section class="panel" style="margin-top:12px"><header><h2>Daily campaign results</h2><button class="btn sm primary" data-logday="">Log daily results</button></header>
        <div class="toolbar" style="margin-bottom:8px"><label class="field">Campaign<select id="dCamp"><option value="">All</option>${App.campaigns().map(c => `<option value="${esc(c.campaign_id)}" ${c.campaign_id === f.campaign ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label><label class="field">From date<input type="date" id="dFrom" value="${esc(f.from)}"></label><span class="tiny">Showing ${shown.length} of ${daily.length} rows (newest first). Edits save immediately and re-run every metric.</span></div>
        <div class="scroll" style="max-height:460px;overflow-y:auto"><table><thead><tr><th>Date</th><th>Campaign</th><th>Platform</th><th class="num">Impressions</th><th class="num">Clicks</th><th class="num">Reach</th><th class="num">Sessions</th><th class="num">Form starts</th><th class="num">Spend ₹</th><th></th></tr></thead><tbody>
        ${shown.map(r => `<tr><td>${esc(r.activity_date)}</td><td><span class="swatch" style="background:${color(r.campaign_id)}"></span>${esc(E.campaignName(M, r.campaign_id))}</td><td class="small">${esc(r.platform)}</td>${['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'].map(k => `<td class="num"><input class="cell" type="number" data-act="${esc(r.activity_id)}" data-k="${k}" value="${+r[k] || 0}" aria-label="${k} on ${esc(r.activity_date)}"></td>`).join('')}<td><button class="btn sm ghost danger" data-delact="${esc(r.activity_id)}" aria-label="Delete row">✕</button></td></tr>`).join('')}
        </tbody></table></div></section></details>
      <details class="more"><summary>Registrations, check-ins and model assumptions</summary><div class="grid g2" style="margin-top:12px">
        <section class="panel"><header><h2>Registrations & check-ins</h2></header>
          <div class="toolbar"><label class="field grow">Find by name, person ID or registration ID<input id="regSearch" placeholder="e.g. Leena Kapoor or R0001"></label></div><div id="regResults" class="small"></div>
          <div class="toolbar" style="margin-top:10px"><button class="btn sm" id="addReg">Add registration</button><button class="btn sm" id="addCheckin">Record an admission</button></div></section>
        <section class="panel"><header><h2>Model assumptions</h2><span class="tiny">Used for projections only, never for actuals</span></header>
          <form class="form" id="setForm"><label class="field">Expected show rate (pre-event)<input type="number" step="0.01" name="expectedShowRate" value="${st.expectedShowRate}"></label>
          <label class="field">Walk-ins as share of registered attendees<input type="number" step="0.01" name="walkinRate" value="${st.walkinRate}"></label>
          <label class="field">Diminishing-returns exponent<input type="number" step="0.01" name="beta" value="${st.beta}"></label></form>
          <div class="toolbar" style="margin-top:10px"><button class="btn sm primary" id="saveSet">Save assumptions</button></div></section>
      </div></details>
      <details class="more"><summary>Change log, undo, and import a dataset (${changes.length} change${changes.length === 1 ? '' : 's'})</summary><section class="panel" style="margin-top:12px"><header><h2>Change log</h2><span class="tiny">${changes.length} change(s) on top of ${esc(Store.data.datasetName ? 'imported file ' + Store.data.datasetName : 'the original source data')}</span></header>
        ${changes.length ? `<div class="scroll" style="max-height:320px;overflow-y:auto"><table class="stack"><thead><tr><th>When</th><th>Change</th><th>Table</th><th>Record</th><th></th></tr></thead><tbody>${changes.map(c => `<tr><td class="small">${esc(new Date(c.ts).toLocaleString('en-IN'))}</td><td>${esc(c.label || c.op)}</td><td>${esc(c.table)}</td><td class="small">${esc(c.key || '')}</td><td><button class="btn sm" data-undo="${esc(c.id)}">Undo</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No edits yet. The dashboard shows the original source data.</p>'}
        <div class="toolbar" style="margin-top:10px"><button class="btn sm danger" id="resetAll" ${changes.length ? '' : 'disabled'}>Undo all edits</button>
          <label class="btn sm" style="cursor:pointer">Import dataset (.xlsx or .json)<input type="file" id="importFile" accept=".xlsx,.json" hidden></label>${Store.data.dataset ? '<button class="btn sm" id="revertData">Revert to original dataset</button>' : ''}</div>
        <p class="tiny">Import expects the original workbook layout (sheets Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins). It replaces the base data; your edits still apply on top.</p></section></details>`;
    bindCommon(main);
    $$('[data-tgt]', main).forEach(i => (i.onchange = () => App.addChange('targets', 'patch', i.dataset.tgt, { [i.dataset.k]: +i.value }, `Set ${i.dataset.k} = ${i.value} (${i.dataset.tgt})`).then(() => toast('Target updated.'))));
    $$('[data-act]', main).forEach(i => (i.onchange = () => App.addChange('daily', 'patch', i.dataset.act, { [i.dataset.k]: +i.value }, `Set ${i.dataset.k} = ${i.value} on ${i.dataset.act}`).then(() => toast('Saved. Metrics updated.'))));
    $$('[data-delact]', main).forEach(b => (b.onclick = () => App.addChange('daily', 'delete', b.dataset.delact, null, `Deleted daily row ${b.dataset.delact}`).then(() => toast('Row removed (undo in the change log).'))));
    $$('[data-undo]', main).forEach(b => (b.onclick = () => App.undoChange(b.dataset.undo).then(() => toast('Change undone.'))));
    $('#dCamp').onchange = e => { f.campaign = e.target.value; render(); }; $('#dFrom').onchange = e => { f.from = e.target.value; render(); };
    $('#saveSet').onclick = async () => { const v = formVals($('#setForm')); await App.saveSettings(Object.assign({}, Store.data.settings || {}, v)); toast('Assumptions saved.'); };
    $('#resetAll').onclick = () => modal(`<h2>Undo all ${changes.length} edits?</h2><p>The dashboard will go back to the source data. Tasks, bets and settings are kept.</p><footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="okReset">Undo all</button></footer>`, (m, close) => { $('#okReset', m).onclick = async () => { for (const c of changes) await Store.remove('changes', c.id); if (Store.mode === 'db') Store.data.changes = []; App.refresh(); close(); toast('All edits undone.'); }; });
    $('#addTarget').onclick = () => targetModal();
    $('#regSearch').oninput = e => regSearch(e.target.value);
    $('#addReg').onclick = () => addRegModal(); $('#addCheckin').onclick = () => checkinModal();
    $('#importFile').onchange = e => importDataset(e.target.files[0]);
    const rv = $('#revertData'); if (rv) rv.onclick = async () => { await Store.clearDataset(); App.modelKey = ''; App.refresh(); toast('Back on the original dataset.'); };
  }
  function regSearch(q) {
    const el = $('#regResults'); q = q.trim().toLowerCase(); if (q.length < 2) { el.innerHTML = ''; return; }
    const M = App.model; const cut = E.endOfDay(App.asOf);
    const people = M.T.people.filter(p => p.person_id.toLowerCase() === q || (p.person_name || '').toLowerCase().includes(q));
    const regs = M.T.registrations.filter(r => r.registration_id.toLowerCase() === q || people.some(p => p.person_id === r.person_id)).slice(0, 8);
    if (!regs.length && !people.length) { el.innerHTML = '<p class="muted">No match.</p>'; return; }
    el.innerHTML = (regs.length ? regs : []).map(r => { const p = M.personById.get(r.person_id) || {}; const h = M.histByReg.get(r.registration_id) || []; const cur = E.latestStatus(M, r.registration_id, cut);
      return `<div class="card" style="margin:6px 0"><b>${esc(p.person_name)}</b> <span class="tiny">${esc(r.person_id)} · ${esc(r.registration_id)} · ${esc(p.person_type)} · ${esc(E.campaignName(M, r.campaign_id))}</span>
      <span>Status as of ${esc(App.asOf)}: <b>${esc(cur ? cur.status : 'none')}</b></span><span class="tiny">History: ${h.map(x => esc(x.status) + ' (' + esc(String(x.effective_at).slice(0, 10)) + ')').join(' → ')}</span>
      <div class="toolbar"><select id="ns-${esc(r.registration_id)}">${['confirmed', 'cancelled', 'waitlisted', 'interested'].map(s => `<option>${s}</option>`).join('')}</select><button class="btn sm" data-setstatus="${esc(r.registration_id)}">Set status (effective end of ${esc(App.asOf)})</button></div></div>`; }).join('') + (people.length > regs.length ? `<p class="tiny">${people.length - regs.length} matching people have no registration (e.g. ${esc(people.filter(p => !regs.some(r => r.person_id === p.person_id)).slice(0, 3).map(p => p.person_name + ' ' + p.person_id).join(', '))}).</p>` : '');
    $$('[data-setstatus]', el).forEach(b => (b.onclick = async () => {
      const rid = b.dataset.setstatus; const r = M.regById.get(rid); const status = $('#ns-' + rid).value;
      await App.addChange('registration_history', 'add', null, { history_id: uid('H'), registration_id: rid, person_id: r.person_id, campaign_id: r.campaign_id, owner_id: r.owner_id, effective_at: App.asOf + 'T23:00:00+05:30', status }, `Status of ${rid} → ${status} on ${App.asOf}`);
      toast('Status updated as a new history version.'); regSearch(q);
    }));
  }
  function addRegModal() {
    modal(`<h2>Add a registration</h2><p class="small muted">Creates an external person (if new) and a confirmed registration at the chosen time.</p><form class="form" id="rf">
      <label class="field wide">Full name<input name="name" required></label><label class="field">Campaign<select name="campaign_id">${campaignOptions('', false)}</select></label>
      <label class="field">Registered on<input type="date" name="date" value="${esc(App.asOf)}"></label><label class="field">Status<select name="status"><option>confirmed</option><option>interested</option><option>waitlisted</option></select></label></form>
      <footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="okReg">Add</button></footer>`, (m, close) => {
      $('#okReg', m).onclick = async () => {
        const v = formVals($('#rf', m)); if (!v.name.trim()) { toast('Enter a name.'); return; }
        const c = App.model.campaignById.get(v.campaign_id); const pid = uid('P'); const rid = uid('R'); const t = v.date + 'T12:00:00+05:30';
        await App.addChange('people', 'add', pid, { person_id: pid, person_name: v.name, person_type: 'external', first_seen_at: t, first_touch_source: 'campaign', first_campaign_id: v.campaign_id, owner_id: c && c.owner_id }, `Added person ${v.name}`);
        await App.addChange('registrations', 'add', rid, { registration_id: rid, person_id: pid, campaign_id: v.campaign_id, owner_id: c && c.owner_id, registered_at: t }, `Added registration ${rid}`);
        await App.addChange('registration_history', 'add', null, { history_id: uid('H'), registration_id: rid, person_id: pid, campaign_id: v.campaign_id, owner_id: c && c.owner_id, effective_at: t, status: v.status }, `Status ${rid} → ${v.status}`);
        close(); toast('Registration added. Metrics updated.');
      };
    });
  }
  function checkinModal() {
    modal(`<h2>Record an admission</h2><form class="form" id="cf"><label class="field wide">Person ID or registration ID<input name="id" required placeholder="E0001 or R0001"></label>
      <label class="field">Date<input type="date" name="date" value="${esc(App.asOf < App.model.event.startDate ? App.model.event.startDate : App.asOf)}"></label><label class="field">Time<input type="time" name="time" value="12:00"></label>
      <label class="field">Result<select name="result"><option>admitted</option><option>denied</option><option>pending</option></select></label><label class="field">Verification<select name="verification"><option>verified</option><option>unverified</option></select></label><label class="field">Source<select name="source"><option>scanner</option><option>manual</option></select></label></form>
      <footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="okCk">Record</button></footer>`, (m, close) => {
      $('#okCk', m).onclick = async () => {
        const v = formVals($('#cf', m)); const M = App.model; const reg = M.regById.get(v.id.trim()); const pid = reg ? reg.person_id : v.id.trim();
        if (!M.personById.get(pid)) { toast('No person or registration with that ID.'); return; }
        const r = reg || M.T.registrations.find(x => x.person_id === pid); const eid = uid('A');
        await App.addChange('checkins', 'add', eid, { event_id: eid, person_id: pid, registration_id: r ? r.registration_id : null, campaign_id: r ? r.campaign_id : null, owner_id: r ? r.owner_id : null, occurred_at: `${v.date}T${v.time}:00+05:30`, result: v.result, verification: v.verification, source: v.source }, `Admission ${v.result}/${v.verification} for ${pid}`);
        close(); toast('Admission recorded.');
      };
    });
  }
  function targetModal() {
    const last = App.model.T.targets[App.model.T.targets.length - 1] || {};
    modal(`<h2>Add target version</h2><form class="form" id="tf"><label class="field wide">Version name<input name="target_version" value="Attendee update ${esc(App.asOf)}"></label><label class="field">Effective from<input type="date" name="date" value="${esc(App.asOf)}"></label>
      <label class="field">Identified goal<input type="number" name="identified_external_people_goal" value="${+last.identified_external_people_goal || 0}"></label><label class="field">Registration goal<input type="number" name="registration_goal" value="${+last.registration_goal || 0}"></label>
      <label class="field">Attendee goal<input type="number" name="unique_external_visitors_goal" value="${+last.unique_external_visitors_goal || 0}"></label><label class="field">Budget (₹)<input type="number" name="marketing_budget_inr" value="${+last.marketing_budget_inr || 0}"></label></form>
      <footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="okT">Add</button></footer>`, (m, close) => {
      $('#okT', m).onclick = async () => { const v = formVals($('#tf', m)); const row = Object.assign({}, v, { effective_at: v.date + 'T09:00:00+05:30' }); delete row.date; await App.addChange('targets', 'add', row.target_version, row, `Added target version ${row.target_version}`); close(); toast('Target version added.'); };
    });
  }
  function logDayModal(cid) {
    modal(`<h2>Log daily results</h2><form class="form" id="lf"><label class="field">Campaign<select name="campaign_id">${campaignOptions(cid, false)}</select></label><label class="field">Date<input type="date" name="activity_date" value="${esc(App.asOf)}"></label>
      ${[['impressions', 'Impressions'], ['clicks', 'Clicks'], ['reported_reach', 'Reported reach'], ['landing_page_sessions', 'Landing-page sessions'], ['registration_starts', 'Form starts'], ['marketing_spend_inr', 'Spend (₹, net)']].map(([k, l]) => `<label class="field">${l}<input type="number" name="${k}" value="0"></label>`).join('')}</form>
      <footer><button class="btn" data-close>Cancel</button><button class="btn primary" id="okL">Save row</button></footer>`, (m, close) => {
      $('#okL', m).onclick = async () => { const v = formVals($('#lf', m)); const c = App.model.campaignById.get(v.campaign_id); const id = uid('D'); await App.addChange('daily', 'add', id, Object.assign({ activity_id: id, owner_id: c && c.owner_id, platform: 'manual entry' }, v), `Logged ${v.activity_date} results for ${E.campaignName(App.model, v.campaign_id)}`); close(); toast('Daily results saved. Metrics updated.'); };
    });
  }
  async function importDataset(file) {
    if (!file) return;
    try {
      let ds;
      if (file.name.endsWith('.json')) ds = JSON.parse(await file.text());
      else { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); ds = workbookToDataset(window.XLSX.read(await file.arrayBuffer(), { type: 'array' })); }
      E.build(ds, []); // validate
      await Store.saveDataset(ds, file.name); App.modelKey = ''; App.refresh(); toast(`Imported ${file.name}. All metrics now use it.`);
    } catch (e) { console.error(e); toast('Import failed: ' + e.message); }
  }
  function loadScript(src) { return new Promise((res, rej) => { if (window.XLSX) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('could not load the spreadsheet reader')); document.head.appendChild(s); }); }
  function workbookToDataset(wb) {
    const map = { Event: 'event', Targets: 'targets', Campaigns: 'campaigns', 'Daily Marketing': 'daily', People: 'people', 'Interest and Engagement': 'interactions', Registrations: 'registrations', 'Registration History': 'registration_history', 'Check-ins': 'checkins' };
    const dateOnly = new Set(['history_start', 'history_end', 'activity_date']);
    const out = { owners: {}, interaction_details: [] };
    for (const [sheet, key] of Object.entries(map)) {
      const ws = wb.Sheets[sheet]; if (!ws) throw new Error('Missing sheet ' + sheet);
      const rows = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }); const cols = rows[0].map(String);
      const isDateCol = c => dateOnly.has(c) || /_at$/.test(c);
      const data = rows.slice(1).filter(r => r.some(v => v != null && v !== '')).map(r => cols.map((c, i) => {
        let v = r[i]; if (v == null || v === '') return null;
        if (isDateCol(c)) { if (typeof v === 'number') { const iso = new Date(Math.round((v - 25569) * 86400000)).toISOString(); v = dateOnly.has(c) ? iso.slice(0, 10) : iso.slice(0, 19) + '+05:30'; } else { v = String(v).trim().replace(' ', 'T'); if (!dateOnly.has(c) && !/[+-]\d\d:\d\d$|Z$/.test(v)) v += '+05:30'; if (dateOnly.has(c)) v = v.slice(0, 10); } }
        return v;
      }));
      if (cols.includes('owner_id') && cols.includes('owner_name')) for (const r of data) if (r[cols.indexOf('owner_id')]) out.owners[r[cols.indexOf('owner_id')]] = r[cols.indexOf('owner_name')];
      out[key] = { cols, rows: data };
    }
    return out;
  }

  // ------------------------------------------------------------------ shared bindings
  function bindCommon(root) {
    $$('[data-go]', root).forEach(b => (b.onclick = () => App.go(b.dataset.go, b.dataset.gosub)));
    $$('[data-ask]', root).forEach(b => (b.onclick = () => window.Copilot && window.Copilot.ask(b.dataset.ask)));
    $$('[data-editcamp]', root).forEach(b => (b.onclick = () => campaignModal(b.dataset.editcamp)));
    $$('[data-logday]', root).forEach(b => (b.onclick = () => logDayModal(b.dataset.logday || App.campaigns()[0].campaign_id)));
    $$('[data-newtask]', root).forEach(b => { if (b.dataset.betTask) return; b.onclick = () => {
      const id = b.dataset.newtask; const r = App.snap.campaigns.find(x => x.campaign_id === id); const c = App.model.campaignById.get(id) || {};
      const verb = { SCALE: 'Scale', STOP: 'Cut / stop', FIX: 'Fix', HOLD: 'Review' }[b.dataset.decision || (r && r.decision)] || 'Follow up on';
      taskModal({ title: id ? `${verb} ${c.campaign_name}` : '', campaign_id: id, owner_id: c.owner_id, source: 'insight', priority: b.dataset.decision === 'STOP' || b.dataset.decision === 'SCALE' ? 'high' : 'medium', notes: r ? `Evidence as of ${App.asOf}: ${(r.reasons || []).join('; ')}${r.bottleneck ? '. Weakest stage: ' + r.bottleneck.stage : ''}.` : '' });
    }; });
  }

  // ------------------------------------------------------------------ boot
  async function boot() {
    const [raw, seed] = await Promise.all([fetch('data/attendee.json').then(r => r.json()), fetch('seed.json').then(r => r.json())]);
    App.baseRaw = raw; Store.seed = seed; Store.applySeedFallback();
    const h = location.hash.slice(1); if (TABS.some(t => t[0] === h)) App.tab = h; else if (OLD_TAB[h]) { App.tab = OLD_TAB[h][0]; if (OLD_TAB[h][1]) App.sub[App.tab] = OLD_TAB[h][1]; }
    $('#asof').onchange = e => e.target.value && App.setAsOf(e.target.value);
    if ($('#asofRange')) $('#asofRange').oninput = e => { const d = E.addDays(START, +e.target.value); $('#asof').value = d; clearTimeout(boot._t); boot._t = setTimeout(() => App.setAsOf(d), 60); };
    window.addEventListener('hashchange', () => { const x = location.hash.slice(1); if (TABS.some(t => t[0] === x) && x !== App.tab) { App.tab = x; render(); } });
    App.refresh();             // render immediately from the source data
    await Store.init(seed);     // then attach persistence (shared db or this browser)
    App.modelKey = ''; App.refresh();
  }
  boot().catch(e => { console.error(e); $('#main').innerHTML = `<div class="panel">Could not load the data: ${esc(e.message)}</div>`; });
})();
