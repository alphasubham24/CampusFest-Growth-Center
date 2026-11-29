/* CampusFest Growth Center — analytics engine (pure functions, no DOM).
   Runs in the browser and in Node (for tests). All "as of" logic follows the
   source guidance: a selected date = end of that day in Asia/Kolkata, dedupe by
   stable IDs, latest full-state history version <= cutoff, verified external
   admissions only, no later outcome leaking into an earlier snapshot. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const IST = 5.5 * 3600000;
  const UNATTR = 'UNATTR';
  const KEYS = {
    campaigns: 'campaign_id', daily: 'activity_id', people: 'person_id', interactions: 'interaction_id',
    registrations: 'registration_id', registration_history: 'history_id', checkins: 'event_id', targets: 'target_version'
  };
  const TIME_COL = {
    people: 'first_seen_at', interactions: 'occurred_at', registrations: 'registered_at',
    registration_history: 'effective_at', checkins: 'occurred_at', daily: 'activity_date', targets: 'effective_at'
  };

  const DEFAULT_SETTINGS = {
    expectedShowRate: 0.73,      // assumption for pre-event projections (free-event benchmark ~72% show)
    walkinRate: 0.06,            // walk-ins as share of registered attendees (2025 actual: 125/1925)
    showRateBand: 0.03,          // +/- uncertainty on the assumed show rate, used for the forecast band
    beta: 0.263,                 // diminishing returns: +20% cost per identified person per doubling of spend
    thresholds: { scaleCpv: 0.7, stopCpv: 1.8, minShow: 0.70, stopShow: 0.55, maxOptout: 0.05, minRegRate: 0.75 }
  };

  // ---------- small utils ----------
  const ts = s => (s == null || s === '') ? NaN : (typeof s === 'number' ? s : Date.parse(s));
  const endOfDay = d => Date.parse(d + 'T23:59:59.999+05:30');
  const istDate = ms => new Date(ms + IST).toISOString().slice(0, 10);
  const addDays = (d, n) => istDate(Date.parse(d + 'T12:00:00+05:30') + n * DAY);
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00+05:30') - Date.parse(a + 'T12:00:00+05:30')) / DAY);
  const weekStart = d => { const dt = new Date(Date.parse(d + 'T12:00:00+05:30') + IST); const wd = (dt.getUTCDay() + 6) % 7; return addDays(d, -wd); };
  const div = (a, b) => (b ? a / b : null);
  const round = (x, n = 0) => (x == null || !isFinite(x)) ? null : Math.round(x * 10 ** n) / 10 ** n;
  const median = arr => { const a = arr.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const toObjects = t => t.rows.map(r => { const o = {}; t.cols.forEach((c, i) => (o[c] = r[i])); return o; });
  const clone = o => JSON.parse(JSON.stringify(o));

  function dedupe(rows, key) {
    const seen = new Set(); const out = []; let dups = 0;
    for (const r of rows) { const k = r[key]; if (k != null && seen.has(k)) { dups++; continue; } if (k != null) seen.add(k); out.push(r); }
    return { rows: out, dups };
  }

  // ---------- build: raw source + persisted changes -> working model ----------
  function build(raw, changes) {
    const T = {};
    for (const k of ['event', 'targets', 'campaigns', 'daily', 'people', 'interactions', 'registrations', 'registration_history', 'checkins']) T[k] = toObjects(raw[k]);
    const details = raw.interaction_details || [];
    for (const r of T.interactions) if (r.detail_code != null) r.detail = details[r.detail_code];
    const owners = Object.assign({}, raw.owners || {});
    const applied = [];
    for (const ch of (changes || []).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
      const tbl = T[ch.table]; const key = KEYS[ch.table];
      if (!tbl || !key) continue;
      if (ch.op === 'add') tbl.push(Object.assign({}, ch.data));
      else if (ch.op === 'patch') { let n = 0; for (const r of tbl) if (String(r[key]) === String(ch.key)) { Object.assign(r, ch.data); n++; } if (!n) continue; }
      else if (ch.op === 'delete') { const before = tbl.length; T[ch.table] = tbl.filter(r => String(r[key]) !== String(ch.key)); if (T[ch.table].length === before) continue; }
      if (ch.data && ch.data.owner_id && ch.data.owner_name) owners[ch.data.owner_id] = ch.data.owner_name;
      applied.push(ch);
    }
    for (const c of T.campaigns) if (c.owner_id && c.owner_name) owners[c.owner_id] = c.owner_name;
    const quality = {};
    for (const [t, k] of Object.entries(KEYS)) { if (!T[t]) continue; const d = dedupe(T[t], k); quality[t] = { raw: T[t].length, duplicates: d.dups }; T[t] = d.rows; }
    for (const t of ['daily', 'people', 'interactions', 'registrations', 'registration_history', 'checkins']) {
      const col = TIME_COL[t];
      for (const r of T[t]) r._t = t === 'daily' ? endOfDay(r.activity_date) : ts(r[col]);
    }
    T.targets.forEach(r => (r._t = ts(r.effective_at)));
    T.targets.sort((a, b) => a._t - b._t);
    const ev = T.event[0];
    const personById = new Map(T.people.map(p => [p.person_id, p]));
    const campaignById = new Map(T.campaigns.map(c => [c.campaign_id, c]));
    const regById = new Map(T.registrations.map(r => [r.registration_id, r]));
    const histByReg = new Map();
    for (const h of T.registration_history) { if (!histByReg.has(h.registration_id)) histByReg.set(h.registration_id, []); histByReg.get(h.registration_id).push(h); }
    for (const a of histByReg.values()) a.sort((x, y) => x._t - y._t);
    return {
      T, owners, applied, quality, personById, campaignById, regById, histByReg,
      event: { name: ev.event_name, start: ts(ev.event_starts_at), end: ts(ev.event_ends_at), startDate: istDate(ts(ev.event_starts_at)), endDate: istDate(ts(ev.event_ends_at)), historyStart: ev.history_start, historyEnd: ev.history_end, currency: ev.currency }
    };
  }

  const isExternal = (M, pid) => { const p = M.personById.get(pid); return !!p && p.person_type === 'external'; };
  function latestStatus(M, regId, cut) {
    const a = M.histByReg.get(regId); if (!a) return null; let s = null;
    for (const h of a) { if (h._t <= cut) s = h; else break; }
    return s;
  }
  function targetAt(M, cut) {
    let t = null; for (const r of M.T.targets) if (r._t <= cut) t = r;
    return t ? { row: t, effective: true } : (M.T.targets[0] ? { row: M.T.targets[0], effective: false } : null);
  }
  function campaignList(M) { return M.T.campaigns.map(c => c.campaign_id); }
  function campaignName(M, id) { if (id === UNATTR || !id) return 'Unattributed (walk-in / no campaign)'; const c = M.campaignById.get(id); return c ? c.campaign_name : id; }

  // ---------- core snapshot ----------
  function blank() {
    return { spend: 0, impressions: 0, clicks: 0, reach: 0, sessions: 0, starts: 0, identified: 0, registrations: 0, confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, nostatus: 0, visitors: 0, regVisitors: 0, optouts: 0, emailsSent: 0, emailsOpened: 0, emailsClicked: 0, questions: 0, brochures: 0, pageVisits: 0, regStartsId: 0, spendDays: 0, matureIdentified: 0, matureRegistered: 0 };
  }

  function snapshot(M, asOf, settings) {
    settings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    settings.thresholds = Object.assign({}, DEFAULT_SETTINGS.thresholds, (settings && settings.thresholds) || {});
    const cut = endOfDay(asOf);
    const ids = campaignList(M);
    const C = {}; for (const id of ids) C[id] = blank(); C[UNATTR] = blank();
    const bucket = id => (id && C[id]) ? C[id] : (id ? (C[id] = blank()) : C[UNATTR]);
    const excluded = { checkinsNonExternal: 0, checkinsDenied: 0, checkinsPendingOrUnverified: 0, checkinsAfterCutoff: 0, nonExternalPeople: 0, nonExternalRegistrations: 0 };

    // anonymous daily activity
    let creditRows = 0;
    for (const r of M.T.daily) {
      if (r.activity_date > asOf) continue;
      const b = bucket(r.campaign_id);
      b.spend += +r.marketing_spend_inr || 0; b.impressions += +r.impressions || 0; b.clicks += +r.clicks || 0;
      b.reach += +r.reported_reach || 0; b.sessions += +r.landing_page_sessions || 0; b.starts += +r.registration_starts || 0;
      if ((+r.marketing_spend_inr || 0) < 0) creditRows++;
    }
    // identified people
    const peopleTypes = { external: 0, internal: 0, staff: 0, test: 0 };
    for (const p of M.T.people) {
      if (!(p._t <= cut)) continue;
      peopleTypes[p.person_type] = (peopleTypes[p.person_type] || 0) + 1;
      if (p.person_type !== 'external') { excluded.nonExternalPeople++; continue; }
      bucket(p.first_campaign_id).identified++;
    }
    // registrations (distinct external people)
    const regPeople = new Set(); const regsIncluded = [];
    for (const r of M.T.registrations) {
      if (!(r._t <= cut)) continue;
      if (!isExternal(M, r.person_id)) { excluded.nonExternalRegistrations++; continue; }
      if (regPeople.has(r.person_id)) continue;
      regPeople.add(r.person_id); regsIncluded.push(r);
      const b = bucket(r.campaign_id); b.registrations++;
      const st = latestStatus(M, r.registration_id, cut);
      const s = st ? st.status : null;
      if (s === 'confirmed') b.confirmed++; else if (s === 'cancelled') b.cancelled++; else if (s === 'waitlisted') b.waitlisted++; else if (s === 'interested') b.interested++; else b.nostatus++;
    }
    // matured cohort: people identified >= 14 days before cutoff (max observed identify->register lag is 14 days)
    const regPersonSet = regPeople; const matureCut = cut - 14 * DAY;
    for (const p of M.T.people) {
      if (!(p._t <= matureCut) || p.person_type !== 'external') continue;
      const b = bucket(p.first_campaign_id); b.matureIdentified++; if (regPersonSet.has(p.person_id)) b.matureRegistered++;
    }
    // verified external attendees
    const firstAdmit = new Map(); const dayVisitors = {}; const sources = { scanner: new Set(), manual: new Set() };
    for (const c of M.T.checkins) {
      if (!(c._t <= cut)) { excluded.checkinsAfterCutoff++; continue; }
      if (c.result === 'denied') { excluded.checkinsDenied++; continue; }
      if (c.result !== 'admitted' || c.verification !== 'verified') { excluded.checkinsPendingOrUnverified++; continue; }
      if (!isExternal(M, c.person_id)) { excluded.checkinsNonExternal++; continue; }
      const d = istDate(c._t); (dayVisitors[d] = dayVisitors[d] || new Set()).add(c.person_id);
      (sources[c.source] = sources[c.source] || new Set()).add(c.person_id);
      const prev = firstAdmit.get(c.person_id); if (!prev || c._t < prev._t) firstAdmit.set(c.person_id, c);
    }
    let regVisitorsTotal = 0;
    for (const [pid, c] of firstAdmit) {
      let camp = null; let viaReg = false;
      const reg = c.registration_id ? M.regById.get(c.registration_id) : null;
      if (reg && reg._t <= cut) { camp = reg.campaign_id; viaReg = true; }
      else camp = c.campaign_id || null;
      const b = bucket(camp); b.visitors++; if (viaReg) { b.regVisitors++; regVisitorsTotal++; }
    }
    const multiDay = [...firstAdmit.keys()].filter(pid => Object.values(dayVisitors).filter(s => s.has(pid)).length > 1).length;
    const manualOnly = [...(sources.manual || [])].filter(p => !(sources.scanner || new Set()).has(p)).length;
    // identified engagement
    const optSet = {};
    for (const i of M.T.interactions) {
      if (!(i._t <= cut) || !isExternal(M, i.person_id)) continue;
      const b = bucket(i.campaign_id);
      switch (i.event_type) {
        case 'opted_out': { const k = i.campaign_id || UNATTR; (optSet[k] = optSet[k] || new Set()).add(i.person_id); break; }
        case 'nurture_email_sent': b.emailsSent++; break;
        case 'nurture_email_opened': b.emailsOpened++; break;
        case 'nurture_email_clicked': b.emailsClicked++; break;
        case 'event_question_submitted': b.questions++; break;
        case 'brochure_download': b.brochures++; break;
        case 'page_visit': b.pageVisits++; break;
        case 'registration_start': b.regStartsId++; break;
      }
    }
    for (const [k, s] of Object.entries(optSet)) bucket(k === UNATTR ? null : k).optouts = s.size;

    // totals
    const tot = blank();
    for (const b of Object.values(C)) for (const k in tot) tot[k] += b[k];
    const tgtInfo = targetAt(M, cut); const tgt = tgtInfo ? tgtInfo.row : {};
    const phase = cut < M.event.start ? 'pre-event' : (cut <= M.event.end ? 'live' : 'post-event');

    // per-campaign derived metrics
    const attributedVisitors = ids.reduce((s, id) => s + C[id].visitors, 0);
    const campSpend = ids.reduce((s, id) => s + C[id].spend, 0);
    const campRegs = ids.reduce((s, id) => s + C[id].registrations, 0);
    const campIdent = ids.reduce((s, id) => s + C[id].identified, 0);
    const blendedCpv = div(campSpend, attributedVisitors);
    const blendedCpr = div(campSpend, campRegs);
    const showOf = b => phase === 'pre-event' ? null : div(b.regVisitors, b.confirmed); // during the live phase this is partial (event in progress)
    const rows = [...ids, UNATTR].map(id => {
      const b = C[id]; const camp = M.campaignById.get(id) || {};
      const show = showOf(b);
      const expShow = show != null ? show : settings.expectedShowRate;
      const projVisitors = phase === 'pre-event' ? b.confirmed * expShow : b.visitors;
      const r = {
        campaign_id: id, campaign_name: campaignName(M, id), channel: camp.channel || (id === UNATTR ? 'none' : ''), owner_name: M.owners[camp.owner_id] || '', status: camp.status || 'active',
        ...b,
        ctr: div(b.clicks, b.impressions), cpc: div(b.spend, b.clicks), cpm: b.impressions ? b.spend / b.impressions * 1000 : null,
        sessionPerClick: div(b.sessions, b.clicks), startPerSession: div(b.starts, b.sessions),
        regRate: div(b.registrations, b.identified), maturedRegRate: div(b.matureRegistered, b.matureIdentified), visitPerReg: phase === 'pre-event' ? null : div(b.regVisitors, b.registrations), confirmRate: div(b.confirmed, b.registrations), cancelRate: div(b.cancelled, b.registrations),
        showRate: show, optoutRate: div(b.optouts, b.identified), emailOpenRate: div(b.emailsOpened, b.emailsSent), emailClickRate: div(b.emailsClicked, b.emailsSent),
        cpi: b.spend ? div(b.spend, b.identified) : null, cpr: b.spend ? div(b.spend, b.registrations) : null, cpv: (phase === 'pre-event' || !b.spend) ? null : div(b.spend, b.visitors),
        projVisitors, projCpv: b.spend ? div(b.spend, projVisitors) : null, decision: id === UNATTR ? 'N/A' : undefined, reasons: id === UNATTR ? ['Walk-ins and unattributed records carry no campaign spend'] : undefined,
        shareSpend: div(b.spend, campSpend), shareVisitors: phase === 'pre-event' ? div(projVisitors, null) : div(b.visitors, attributedVisitors), shareRegs: div(b.registrations, campRegs)
      };
      return r;
    });
    const projTotalVisitorsAttrib = rows.filter(r => r.campaign_id !== UNATTR).reduce((s, r) => s + (r.projVisitors || 0), 0);
    rows.forEach(r => { if (phase === 'pre-event') r.shareVisitors = div(r.projVisitors, projTotalVisitorsAttrib); });
    decide(rows.filter(r => r.campaign_id !== UNATTR), { phase, blendedCpv: phase === 'pre-event' ? div(campSpend, projTotalVisitorsAttrib) : blendedCpv, blendedCpr, settings });
    bottlenecks(rows.filter(r => r.campaign_id !== UNATTR && r.identified > 0), phase);

    // pacing & projection: a band, not a point. Registrations = current + pending identified people x matured
    // registration rate + future identified people x matured rate, where future sign-ups either continue at the
    // 14-day rate (high) or run at half that rate (low). Attendees = registrations x matured confirm ratio
    // x expected show rate x (1 + walk-ins). No parameter is fitted to the data being forecast.
    const ser = series(M, asOf);
    const last14 = ser.days.slice(-14);
    const avg = k => last14.length ? last14.reduce((s, d) => s + d.total[k], 0) / last14.length : 0;
    const daysToStart = Math.max(0, daysBetween(asOf, M.event.startDate));
    const daysToEnd = Math.max(0, daysBetween(asOf, M.event.endDate));
    const regRate14 = avg('registrations'), spendRate14 = avg('spend'), identRate14 = avg('identified');
    const fc = forecastBand(M, asOf, cut, settings, { regs: tot.registrations, identRate14, daysToStart, phase });
    const confirmRatio = div(tot.confirmed, tot.registrations) || 0;
    const showForProj = phase === 'post-event' ? (div(regVisitorsTotal, tot.confirmed) || settings.expectedShowRate) : settings.expectedShowRate;
    const projRegs = phase === 'pre-event' ? fc.regs.mid : tot.registrations;
    const projVisitors = phase === 'post-event' ? firstAdmit.size : Math.max(firstAdmit.size, fc.visitors.mid);
    const projSpend = phase === 'post-event' ? tot.spend : tot.spend + spendRate14 * daysToEnd;
    const budget = +tgt.marketing_budget_inr || 0;

    const kpis = {
      identified: { actual: C ? ids.reduce((s, id) => s + C[id].identified, 0) + C[UNATTR].identified : 0, goal: +tgt.identified_external_people_goal || null },
      registrations: { actual: tot.registrations, goal: +tgt.registration_goal || null, projected: round(projRegs), range: phase === 'pre-event' ? [fc.regs.low, fc.regs.high] : null },
      visitors: { actual: firstAdmit.size, goal: +tgt.unique_external_visitors_goal || null, projected: round(projVisitors), range: phase === 'post-event' ? null : [Math.max(firstAdmit.size, fc.visitors.low), Math.max(firstAdmit.size, fc.visitors.high)] },
      spend: { actual: tot.spend, budget, projected: round(projSpend), remaining: budget - tot.spend }
    };
    for (const k of ['identified', 'registrations', 'visitors']) kpis[k].pctOfGoal = div(kpis[k].actual, kpis[k].goal);
    kpis.spend.pctOfBudget = div(tot.spend, budget);

    const totals = {
      ...tot, visitors: firstAdmit.size, regVisitors: regVisitorsTotal, walkins: firstAdmit.size - regVisitorsTotal,
      ctr: div(tot.clicks, tot.impressions), regRate: div(campRegs, campIdent), confirmRate: confirmRatio,
      showRate: phase === 'pre-event' ? null : div(regVisitorsTotal, tot.confirmed), cpv: phase === 'pre-event' ? null : div(tot.spend, firstAdmit.size),
      cpr: div(tot.spend, tot.registrations), cpi: div(tot.spend, kpis.identified.actual), blendedCampaignCpv: blendedCpv, blendedCampaignCpr: blendedCpr,
      multiDayVisitors: multiDay, manualOnlyVisitors: manualOnly, visitorsByDay: Object.fromEntries(Object.entries(dayVisitors).map(([d, s]) => [d, s.size])),
      peopleByType: peopleTypes, optoutRate: div(tot.optouts, kpis.identified.actual)
    };
    const funnel = [
      { stage: 'Impressions', value: tot.impressions, kind: 'anonymous events' },
      { stage: 'Clicks', value: tot.clicks, kind: 'anonymous events' },
      { stage: 'Landing-page sessions', value: tot.sessions, kind: 'anonymous sessions' },
      { stage: 'Registration form starts', value: tot.starts, kind: 'anonymous events' },
      { stage: 'Identified external people', value: kpis.identified.actual, kind: 'distinct people' },
      { stage: 'Registered', value: tot.registrations, kind: 'distinct people' },
      { stage: 'Confirmed (latest status)', value: tot.confirmed, kind: 'distinct people' },
      { stage: 'Verified attendees', value: firstAdmit.size, kind: 'distinct people' }
    ];
    const wow = weekOverWeek(ser, ids, M);
    const pacing = {
      phase, asOf, daysToStart, daysToEnd, daysElapsed: daysBetween(M.event.historyStart, asOf) + 1,
      regPerDay14: round(regRate14, 1), identifiedPerDay14: round(identRate14, 1), spendPerDay14: round(spendRate14),
      regsNeededPerDay: daysToStart > 0 && kpis.registrations.goal ? round(Math.max(0, kpis.registrations.goal - tot.registrations) / daysToStart, 1) : null,
      spendHeadroomPerDay: daysToEnd > 0 ? round(Math.max(0, budget - tot.spend) / daysToEnd) : null,
      showRateUsed: round(showForProj, 3), confirmRatio: round(confirmRatio, 3), maturedConfirmRatio: fc.maturedConfirmRatio, maturedRegRate: fc.maturedRegRate, pendingLeads: fc.pending, forecastMethod: 'band: future sign-ups at 50%-100% of the 14-day rate; matured (14-day) registration and confirm ratios; assumed show rate'
    };
    return {
      asOf, cutoffIST: asOf + ' 23:59:59 IST', phase, event: M.event, target: tgt, targetEffective: tgtInfo ? tgtInfo.effective : false,
      kpis, totals, funnel, campaigns: rows, pacing, wow,
      quality: { duplicatesRemoved: M.quality, excluded, vendorCreditRows: creditRows, changesApplied: M.applied.length },
      settings
    };
  }

  // ---------- forecast band ----------
  function forecastBand(M, asOf, cut, settings, ctx) {
    const regP = new Set(); for (const r of M.T.registrations) if (r._t <= cut && isExternal(M, r.person_id)) regP.add(r.person_id);
    let mI = 0, mR = 0, pend = 0;
    for (const p of M.T.people) {
      if (p.person_type !== 'external' || !(p._t <= cut) || !p.first_campaign_id) continue;
      if (p._t <= cut - 14 * DAY) { mI++; if (regP.has(p.person_id)) mR++; } else if (!regP.has(p.person_id)) pend++;
    }
    const rr = mI ? mR / mI : 0.8;
    let mr = 0, mc = 0;
    for (const r of M.T.registrations) { if (!(r._t <= cut - 14 * DAY) || !isExternal(M, r.person_id)) continue; mr++; const st = latestStatus(M, r.registration_id, cut); if (st && st.status === 'confirmed') mc++; }
    let cr = mr ? mc / mr : null;
    if (cr == null) { let a = 0, c = 0; for (const r of M.T.registrations) { if (!(r._t <= cut) || !isExternal(M, r.person_id)) continue; a++; const st = latestStatus(M, r.registration_id, cut); if (st && st.status === 'confirmed') c++; } cr = a ? c / a : 0.85; }
    const d = ctx.daysToStart; const tail = d > 14 ? 1 : 0.6;
    const reg = k => ctx.phase === 'pre-event' ? ctx.regs + pend * rr + ctx.identRate14 * d * k * rr * tail : ctx.regs;
    const sb = settings.showRateBand != null ? settings.showRateBand : 0.03;
    const vis = (r, ds) => r * cr * (settings.expectedShowRate + ds) * (1 + settings.walkinRate);
    const lo = reg(0.5), hi = reg(1);
    return { regs: { low: Math.round(lo), high: Math.round(hi), mid: Math.round((lo + hi) / 2) }, visitors: { low: Math.round(vis(lo, -sb)), high: Math.round(vis(hi, sb)), mid: Math.round(vis((lo + hi) / 2, 0)) }, maturedRegRate: round(rr, 3), maturedConfirmRatio: round(cr, 3), pending: pend };
  }
  // Forecast accuracy: forecast made at each date vs the outcome at the end of the data. Also reports the old
  // straight-line method (14-day run-rate x current confirm ratio) for comparison.
  function forecastBacktest(M, dates, settings) {
    settings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const fin = snapshot(M, M.event.historyEnd, settings);
    const actual = { registrations: fin.kpis.registrations.actual, visitors: fin.kpis.visitors.actual };
    if (fin.phase !== 'post-event') return { available: false, note: 'The data does not reach past the event yet, so there is no outcome to compare with.' };
    const rows = dates.filter(d => d < M.event.startDate).map(d => {
      const s = snapshot(M, d, settings); const ser = series(M, d).days.slice(-14);
      const rr14 = ser.reduce((a, x) => a + x.total.registrations, 0) / (ser.length || 1);
      const naiveRegs = s.kpis.registrations.actual + rr14 * s.pacing.daysToStart;
      const naiveVis = naiveRegs * s.pacing.confirmRatio * settings.expectedShowRate * (1 + settings.walkinRate);
      return { as_of: d, days_to_event: s.pacing.daysToStart, visitors_low: s.kpis.visitors.range[0], visitors_mid: s.kpis.visitors.projected, visitors_high: s.kpis.visitors.range[1], visitors_error: round(s.kpis.visitors.projected / actual.visitors - 1, 3), actual_in_band: actual.visitors >= s.kpis.visitors.range[0] && actual.visitors <= s.kpis.visitors.range[1], straight_line_visitors: Math.round(naiveVis), straight_line_error: round(naiveVis / actual.visitors - 1, 3), registrations_mid: s.kpis.registrations.projected, registrations_error: round(s.kpis.registrations.projected / actual.registrations - 1, 3) };
    });
    const mae = k => rows.length ? round(rows.reduce((a, r) => a + Math.abs(r[k]), 0) / rows.length, 3) : null;
    return { available: true, actual, rows, mean_abs_error_band_mid: mae('visitors_error'), mean_abs_error_straight_line: mae('straight_line_error'), note: 'Only one season of data exists, so this is a single back-test. No forecast parameter was fitted to it; the show rate is the configured assumption.' };
  }
  // Minimum detectable effect for a two-arm test on a proportion (two-sided alpha 5%, power 80%).
  function mde(p, n1, n2) { if (!(p > 0 && p < 1 && n1 > 0 && n2 > 0)) return null; return round(2.8016 * Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)), 4); }

  // ---------- decisions: scale / hold / fix / stop ----------
  function decide(rows, ctx) {
    const th = ctx.settings.thresholds;
    for (const r of rows) {
      const cpv = ctx.phase === 'pre-event' ? r.projCpv : r.cpv;
      const ratio = ctx.blendedCpv && cpv != null ? cpv / ctx.blendedCpv : null;
      const show = r.showRate; const reasons = []; let flags = 0;
      r.cpvRatio = round(ratio, 2);
      if (r.spend <= 0 && r.registrations === 0) { r.decision = 'NO DATA'; r.reasons = ['No spend or registrations yet']; continue; }
      const expensive = ratio != null && ratio >= th.stopCpv;
      const cheap = ratio != null && ratio <= th.scaleCpv;
      const lowShow = show != null && show < th.minShow;
      const veryLowShow = show != null && show < th.stopShow;
      const optHigh = r.optoutRate != null && r.optoutRate > th.maxOptout;
      const rr = r.maturedRegRate != null ? r.maturedRegRate : r.regRate; const regLow = rr != null && rr < th.minRegRate;
      if (expensive) reasons.push(`cost per ${ctx.phase === 'pre-event' ? 'projected ' : ''}attendee is ${ratio.toFixed(2)}× the blended campaign average`);
      if (lowShow) reasons.push(`show rate ${(show * 100).toFixed(0)}% is below the ${(th.minShow * 100).toFixed(0)}% floor`);
      if (optHigh) reasons.push(`opt-out rate ${(r.optoutRate * 100).toFixed(1)}% is above ${(th.maxOptout * 100).toFixed(0)}%`);
      if (regLow) reasons.push(`only ${(rr * 100).toFixed(0)}% of identified people register${ctx.phase === 'pre-event' ? ' (people identified 14+ days ago)' : ''} (floor ${(th.minRegRate * 100).toFixed(0)}%)`);
      flags = [lowShow, optHigh, regLow].filter(Boolean).length;
      if (expensive && (veryLowShow || flags >= 2)) r.decision = 'STOP';
      else if (expensive || flags >= 1) r.decision = 'FIX';
      else if (cheap) { r.decision = 'SCALE'; reasons.push(`cost per attendee is ${ratio.toFixed(2)}× the blended average with healthy quality signals`); }
      else { r.decision = 'HOLD'; reasons.push('efficiency and quality are within normal bands'); }
      if (ctx.phase === 'pre-event') reasons.push(`pre-event: show rate assumed at ${(ctx.settings.expectedShowRate * 100).toFixed(0)}%`);
      r.reasons = reasons;
    }
  }

  // ---------- bottleneck: weakest funnel stage vs portfolio median ----------
  function bottlenecks(rows, phase) {
    const stages = [
      ['ctr', 'Impression → click (CTR)'], ['sessionPerClick', 'Click → landing session'], ['startPerSession', 'Session → form start'],
      ['regRate', 'Identified → registered'], ['confirmRate', 'Registered → confirmed'], ...(phase === 'pre-event' ? [] : [['showRate', 'Confirmed → attended (show rate)']])
    ];
    const med = {}; for (const [k] of stages) med[k] = median(rows.map(r => r[k]));
    for (const r of rows) {
      let worst = null;
      for (const [k, label] of stages) {
        if (r[k] == null || !med[k]) continue; const rel = r[k] / med[k] - 1;
        if (!worst || rel < worst.gap) worst = { stage: label, metric: k, value: round(r[k], 4), portfolioMedian: round(med[k], 4), gap: round(rel, 3) };
      }
      r.bottleneck = worst && worst.gap < -0.05 ? worst : null;
    }
    return med;
  }

  // ---------- day series (event-time; sliced to asOf) ----------
  function series(M, asOf, campaignId) {
    const start = M.event.historyStart; const n = daysBetween(start, asOf) + 1;
    const cut = endOfDay(asOf);
    const days = []; const idx = {};
    const ids = [...campaignList(M), UNATTR];
    for (let i = 0; i < Math.max(0, n); i++) { const d = addDays(start, i); const o = { date: d, total: zero(), by: {} }; for (const id of ids) o.by[id] = zero(); days.push(o); idx[d] = o; }
    function zero() { return { registrations: 0, identified: 0, spend: 0, impressions: 0, clicks: 0, sessions: 0, starts: 0, visitors: 0, cancellations: 0, optouts: 0 }; }
    const add = (d, cid, k, v) => { const o = idx[d]; if (!o) return; const id = (cid && o.by[cid]) ? cid : UNATTR; if (campaignId && id !== campaignId) return; o.by[id][k] += v; o.total[k] += v; };
    for (const r of M.T.daily) if (r.activity_date <= asOf) { add(r.activity_date, r.campaign_id, 'spend', +r.marketing_spend_inr || 0); add(r.activity_date, r.campaign_id, 'impressions', +r.impressions || 0); add(r.activity_date, r.campaign_id, 'clicks', +r.clicks || 0); add(r.activity_date, r.campaign_id, 'sessions', +r.landing_page_sessions || 0); add(r.activity_date, r.campaign_id, 'starts', +r.registration_starts || 0); }
    for (const p of M.T.people) if (p._t <= cut && p.person_type === 'external') add(istDate(p._t), p.first_campaign_id, 'identified', 1);
    const seen = new Set();
    for (const r of M.T.registrations.slice().sort((a, b) => a._t - b._t)) if (r._t <= cut && isExternal(M, r.person_id) && !seen.has(r.person_id)) { seen.add(r.person_id); add(istDate(r._t), r.campaign_id, 'registrations', 1); }
    for (const h of M.T.registration_history) if (h._t <= cut && h.status === 'cancelled' && isExternal(M, h.person_id)) { const reg = M.regById.get(h.registration_id); add(istDate(h._t), reg ? reg.campaign_id : h.campaign_id, 'cancellations', 1); }
    const first = new Map();
    for (const c of M.T.checkins) if (c._t <= cut && c.result === 'admitted' && c.verification === 'verified' && isExternal(M, c.person_id)) { const p = first.get(c.person_id); if (!p || c._t < p._t) first.set(c.person_id, c); }
    for (const c of first.values()) { const reg = c.registration_id ? M.regById.get(c.registration_id) : null; add(istDate(c._t), reg ? reg.campaign_id : c.campaign_id, 'visitors', 1); }
    const optSeen = new Set();
    for (const i of M.T.interactions) if (i._t <= cut && i.event_type === 'opted_out' && isExternal(M, i.person_id) && !optSeen.has(i.person_id + i.campaign_id)) { optSeen.add(i.person_id + i.campaign_id); add(istDate(i._t), i.campaign_id, 'optouts', 1); }
    return { days, campaignIds: ids };
  }

  function aggregate(ser, gran) {
    if (gran !== 'week') return ser.days.map(d => ({ period: d.date, ...d.total, by: d.by }));
    const out = new Map();
    for (const d of ser.days) {
      const w = weekStart(d.date); if (!out.has(w)) out.set(w, { period: w, by: {}, ...Object.fromEntries(Object.keys(d.total).map(k => [k, 0])) });
      const o = out.get(w); for (const k in d.total) o[k] += d.total[k];
      for (const id in d.by) { o.by[id] = o.by[id] || {}; for (const k in d.by[id]) o.by[id][k] = (o.by[id][k] || 0) + d.by[id][k]; }
    }
    return [...out.values()];
  }

  function weekOverWeek(ser, ids, M) {
    const d = ser.days; if (d.length < 14) return null;
    const last = d.slice(-7), prev = d.slice(-14, -7);
    const sum = (arr, id, k) => arr.reduce((s, x) => s + (id ? x.by[id][k] : x.total[k]), 0);
    const metrics = ['registrations', 'identified', 'spend', 'cancellations', 'visitors'];
    const total = {}; for (const k of metrics) total[k] = { last7: sum(last, null, k), prev7: sum(prev, null, k) };
    const drivers = [...ids, UNATTR].map(id => ({ campaign_id: id, campaign_name: campaignName(M, id), regsLast7: sum(last, id, 'registrations'), regsPrev7: sum(prev, id, 'registrations'), spendLast7: sum(last, id, 'spend'), spendPrev7: sum(prev, id, 'spend') }))
      .map(x => ({ ...x, regsDelta: x.regsLast7 - x.regsPrev7, spendDelta: x.spendLast7 - x.spendPrev7 }))
      .sort((a, b) => Math.abs(b.regsDelta) - Math.abs(a.regsDelta));
    return { window: { last7: [last[0].date, last[6].date], prev7: [prev[0].date, prev[6].date] }, total, drivers };
  }

  // ---------- allocation simulator (same model as the strategy deck) ----------
  function simulate(snap, alloc, opts) {
    opts = Object.assign({ beta: snap.settings.beta, showLift: 0, regLift: 0, referralK: 0, walkinRate: snap.settings.walkinRate, extraSpend: 0, colleges: null, colleges2025: 15, costPerCollege: 2200, wave2Factor: 0.8, bandwidthCap: 40 }, opts || {});
    const rows = snap.campaigns.filter(r => r.campaign_id !== UNATTR);
    const medCpi = median(rows.map(r => r.cpi));
    const out = []; let tv = 0, ts_ = 0;
    for (const r of rows) {
      if (r.campaign_id === 'C04' && opts.colleges != null) {
        const n = Math.min(+opts.colleges || 0, opts.bandwidthCap); const y = (r.registrations || 0) / opts.colleges2025;
        const regs = Math.min(n, 10) * y + Math.max(0, n - 10) * y * opts.wave2Factor;
        const vpr0 = r.visitPerReg != null ? r.visitPerReg : (r.confirmRate || 0.9) * snap.settings.expectedShowRate; const vpr = vpr0 + opts.showLift * (0.9 - vpr0);
        const S = n * opts.costPerCollege; const vis = regs * vpr;
        out.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, spend: S, colleges: n, regs_per_college: round(y, 1), registrations: round(regs), visitors: round(vis), cpv: vis ? round(S / vis) : null, note: 'capacity-bound: colleges x registrations per college' });
        tv += vis; ts_ += S; continue;
      }
      const S = +alloc[r.campaign_id] || 0; if (S <= 0) { out.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, spend: 0, visitors: 0 }); continue; }
      const cpi0 = r.cpi || medCpi; const s0 = r.spend > 0 ? r.spend : S;
      const cpi = cpi0 * Math.pow(Math.max(1, S / s0), opts.beta);
      const people = S / cpi; const reg = Math.min(0.95, (r.regRate || 0.8) + opts.regLift);
      const vpr0 = r.visitPerReg != null ? r.visitPerReg : (r.confirmRate || 0.9) * snap.settings.expectedShowRate; // register -> attend
      const vpr = vpr0 + opts.showLift * (0.9 - vpr0); const vis = people * reg * vpr;
      out.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, spend: S, cpi: round(cpi), people: round(people), registrations: round(people * reg), visitors: round(vis), cpv: round(S / vis) });
      tv += vis; ts_ += S;
    }
    const ref = tv * opts.referralK; const walk = (tv + ref) * opts.walkinRate; const spendAll = ts_ + (+opts.extraSpend || 0);
    return { rows: out, campaignVisitors: round(tv), referralVisitors: round(ref), walkins: round(walk), totalVisitors: round(tv + ref + walk), spend: spendAll, blendedCpv: round(spendAll / (tv + ref + walk)), assumptions: { beta: opts.beta, showLift: opts.showLift, regLift: opts.regLift, referralK: opts.referralK, walkinRate: opts.walkinRate, extraSpend: opts.extraSpend, colleges: opts.colleges, colleges2025: opts.colleges2025, costPerCollege: opts.costPerCollege, note: 'Cost per identified person rises with spend (diminishing returns); conversion rates come from each campaign\'s observed data at the selected date.' } };
  }

  // ---------- generic query (used by the copilot) ----------
  const QUERY_TABLES = ['people', 'interactions', 'registrations', 'registration_status', 'checkins', 'daily', 'campaigns', 'targets'];
  function queryTable(M, asOf, q) {
    const cut = endOfDay(asOf);
    const t = q.table; if (!QUERY_TABLES.includes(t)) throw new Error('Unknown table ' + t + '. Use one of ' + QUERY_TABLES.join(', '));
    let rows;
    const person = pid => M.personById.get(pid) || {};
    if (t === 'registration_status') {
      rows = M.T.registrations.filter(r => r._t <= cut).map(r => { const s = latestStatus(M, r.registration_id, cut); return { registration_id: r.registration_id, person_id: r.person_id, campaign_id: r.campaign_id, registered_at: r.registered_at, status: s ? s.status : 'none', status_effective_at: s ? s.effective_at : null }; });
    } else if (t === 'campaigns' || t === 'targets') rows = M.T[t].map(r => ({ ...r }));
    else rows = M.T[t].filter(r => r._t <= cut).map(r => ({ ...r }));
    for (const r of rows) {
      delete r._t; delete r.detail_code;
      if (r.person_id && t !== 'people') { const p = person(r.person_id); r.person_type = p.person_type; r.person_name = p.person_name; }
      const cid = r.campaign_id !== undefined ? r.campaign_id : r.first_campaign_id;
      if (cid !== undefined) r.campaign_name = campaignName(M, cid);
      if (r.owner_id) r.owner_name = M.owners[r.owner_id] || r.owner_id;
      const tc = t === 'registration_status' ? 'registered_at' : TIME_COL[t];
      if (tc && r[tc]) { const d = t === 'daily' ? r[tc] : istDate(ts(r[tc])); r.date = d; r.week = weekStart(d); r.month = d.slice(0, 7); }
    }
    const ops = {
      '=': (a, b) => String(a) === String(b), '==': (a, b) => String(a) === String(b), '!=': (a, b) => String(a) !== String(b),
      '>': (a, b) => num(a) > num(b), '<': (a, b) => num(a) < num(b), '>=': (a, b) => num(a) >= num(b), '<=': (a, b) => num(a) <= num(b),
      in: (a, b) => (Array.isArray(b) ? b : [b]).map(String).includes(String(a)), not_in: (a, b) => !(Array.isArray(b) ? b : [b]).map(String).includes(String(a)),
      contains: (a, b) => String(a || '').toLowerCase().includes(String(b).toLowerCase()), is_empty: a => a == null || a === '', not_empty: a => !(a == null || a === '')
    };
    function num(v) { if (typeof v === 'number') return v; const n = Number(v); return isNaN(n) ? v : n; }
    for (const f of (q.filters || [])) { const op = ops[f.op || '=']; if (!op) throw new Error('Unsupported operator ' + f.op); rows = rows.filter(r => op(r[f.field], f.value)); }
    const fields = rows.length ? Object.keys(rows[0]) : [];
    const metrics = (q.metrics && q.metrics.length) ? q.metrics : [{ agg: 'count' }];
    const gb = (q.group_by || []).slice(0, 2);
    for (const g of gb) if (rows.length && !(g in rows[0])) throw new Error(`Field "${g}" is not in table ${t}. Available: ${fields.join(', ')}`);
    const groups = new Map();
    for (const r of rows) { const k = gb.map(g => r[g] == null ? '(empty)' : r[g]).join(' | '); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    if (!gb.length && !groups.size) groups.set('all', []);
    const result = [...groups.entries()].map(([k, arr]) => {
      const o = {}; gb.forEach((g, i) => (o[g] = k.split(' | ')[i])); if (!gb.length) o.group = 'all';
      for (const m of metrics) {
        const name = m.as || (m.agg + (m.field ? '_' + m.field : ''));
        const vals = m.field ? arr.map(r => r[m.field]) : arr;
        if (m.agg === 'count') o[name] = arr.length;
        else if (m.agg === 'count_distinct') o[name] = new Set(vals.filter(v => v != null)).size;
        else { const nums = vals.map(Number).filter(v => isFinite(v)); o[name] = m.agg === 'sum' ? nums.reduce((s, v) => s + v, 0) : m.agg === 'avg' ? round(nums.reduce((s, v) => s + v, 0) / (nums.length || 1), 3) : m.agg === 'min' ? Math.min(...nums) : m.agg === 'max' ? Math.max(...nums) : null; }
      }
      return o;
    });
    const sk = q.order_by || Object.keys(result[0] || {}).find(k => !gb.includes(k) && k !== 'group');
    if (sk) result.sort((a, b) => (q.order === 'asc' ? 1 : -1) * ((a[sk] > b[sk]) - (a[sk] < b[sk])));
    const limit = Math.min(q.limit || 50, 200);
    const sample = q.include_sample ? rows.slice(0, 5) : undefined;
    return { table: t, as_of: asOf, matched_rows: rows.length, groups: result.length, results: result.slice(0, limit), truncated: result.length > limit, available_fields: fields, sample_rows: sample,
      note: t === 'daily' ? 'daily rows are anonymous platform/session events, not distinct people; summed reach is not unique reach' : (t === 'checkins' ? 'raw admission events: filter result=admitted and verification=verified and person_type=external, and count_distinct person_id, for verified visitors' : undefined) };
  }

  // ---------- safe calculator ----------
  function calculate(expr) {
    if (!/^[\d\s+\-*/().,%^eE]+$/.test(expr)) throw new Error('Only numbers and + - * / ( ) % ^ are allowed');
    const js = expr.replace(/,/g, '').replace(/\^/g, '**').replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    // eslint-disable-next-line no-new-func
    const v = Function('"use strict";return (' + js + ')')();
    if (typeof v !== 'number' || !isFinite(v)) throw new Error('Expression did not produce a finite number');
    return v;
  }

  const api = { build, snapshot, series, forecastBacktest, mde, aggregate, simulate, queryTable, calculate, DEFAULT_SETTINGS, UNATTR, KEYS, endOfDay, istDate, addDays, daysBetween, weekStart, round, div, clone, campaignName, latestStatus, QUERY_TABLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
