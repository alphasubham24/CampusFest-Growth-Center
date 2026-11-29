/* AI Growth Analyst & Copilot — grounded in live app data through tools.
   Providers: (1) Claude inside the artifact runtime (claude.use('sample') with page tools),
   (2) Anthropic API key, or (3) Google Gemini API key for self-hosted copies.
   Every number must come from a tool call against the current data; actions are proposals
   the user confirms before anything is written. */
(function () {
  'use strict';
  const E = window.Engine, App = window.App;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r2 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 100) / 100;
  const r4 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 10000) / 10000;
  const CFG_KEY = 'campusfest-copilot-cfg';
  const HIST_KEY = 'campusfest-copilot-history';
  let cfg = {}; try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { cfg = {}; }
  const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ } };

  const state = { open: false, busy: false, messages: [], sample: null, sampleChecked: false, proposals: {}, controller: null };
  try { state.messages = JSON.parse(localStorage.getItem(HIST_KEY) || '[]').slice(-30); } catch (e) { state.messages = []; }
  const saveHist = () => { try { localStorage.setItem(HIST_KEY, JSON.stringify(state.messages.slice(-30))); } catch (e) { /* ignore */ } };

  // ---------------------------------------------------------------- tools
  const asOfArg = a => { const d = (a && a.as_of) || App.asOf; if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('as_of must be YYYY-MM-DD'); if (d < App.model.event.historyStart || d > App.model.event.historyEnd) throw new Error(`as_of must be between ${App.model.event.historyStart} and ${App.model.event.historyEnd} (the data's coverage)`); return d; };
  const snapAt = d => d === App.asOf ? App.snap : E.snapshot(App.model, d, App.settings());
  const campRow = r => ({
    campaign_id: r.campaign_id, campaign: r.campaign_name, channel: r.channel, owner: r.owner_name, status: r.status, decision: r.decision, decision_reasons: r.reasons, bottleneck: r.bottleneck,
    spend_inr: r.spend, share_of_spend: r4(r.shareSpend), impressions: r.impressions, clicks: r.clicks, summed_daily_reach_not_unique: r.reach, landing_sessions: r.sessions, form_starts_anonymous: r.starts,
    identified_people: r.identified, registrations: r.registrations, confirmed: r.confirmed, cancelled: r.cancelled, waitlisted: r.waitlisted, interested: r.interested,
    verified_visitors: r.visitors, visitors_via_registration: r.regVisitors, share_of_visitors: r4(r.shareVisitors), projected_visitors: r2(r.projVisitors),
    ctr: r4(r.ctr), cpc_inr: r2(r.cpc), cpm_inr: r2(r.cpm), registration_rate: r4(r.regRate), matured_registration_rate_14d: r4(r.maturedRegRate), confirm_rate: r4(r.confirmRate), cancel_rate: r4(r.cancelRate),
    show_rate_visitors_per_confirmed: r4(r.showRate), visitors_per_registration: r4(r.visitPerReg), optouts: r.optouts, optout_rate: r4(r.optoutRate),
    nurture_emails_sent: r.emailsSent, email_open_rate: r4(r.emailOpenRate), email_click_rate: r4(r.emailClickRate), event_questions: r.questions, brochure_downloads: r.brochures,
    cost_per_identified_inr: r2(r.cpi), cost_per_registration_inr: r2(r.cpr), cost_per_visitor_inr: r2(r.cpv), projected_cost_per_visitor_inr: r2(r.projCpv), cost_per_visitor_vs_blended: r.cpvRatio
  });
  const pendingProposals = [];

  const TOOLS = [
    { name: 'get_overview', description: 'Headline KPIs at an as-of date (end of day IST): identified people, registrations, verified visitors and spend vs the target version in force, projections, pacing (14-day run-rates, required daily rate), phase (pre-event/live/post-event), totals, funnel, data-quality notes and modelling assumptions. Call this first for most questions.',
      inputSchema: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD. Defaults to the dashboard date.' } } },
      execute: a => { const d = asOfArg(a); const s = snapAt(d); return { as_of: d, cutoff: s.cutoffIST, phase: s.phase, event: { name: s.event.name, starts: s.event.startDate, ends: s.event.endDate, data_coverage: [s.event.historyStart, s.event.historyEnd] }, target_version_in_force: s.target.target_version, target_effective: s.targetEffective, kpis: s.kpis, pacing: s.pacing,
        totals: { spend_inr: s.totals.spend, registrations: s.totals.registrations, confirmed: s.totals.confirmed, cancelled: s.totals.cancelled, waitlisted: s.totals.waitlisted, interested: s.totals.interested, verified_visitors: s.totals.visitors, visitors_via_registration: s.totals.regVisitors, walk_ins_unattributed: s.totals.walkins, show_rate: r4(s.totals.showRate), registration_rate: r4(s.totals.regRate), confirm_rate: r4(s.totals.confirmRate), cost_per_visitor_inr: r2(s.totals.cpv), cost_per_registration_inr: r2(s.totals.cpr), blended_campaign_cost_per_visitor_inr: r2(s.totals.blendedCampaignCpv), multi_day_visitors: s.totals.multiDayVisitors, manual_only_visitors: s.totals.manualOnlyVisitors, visitors_by_day: s.totals.visitorsByDay, people_by_type: s.totals.peopleByType, optouts: s.totals.optouts },
        funnel: s.funnel, data_quality: s.quality, assumptions: { expected_show_rate_pre_event: s.settings.expectedShowRate, walkin_rate: s.settings.walkinRate, note: 'Projections use assumptions; actuals do not.' } }; } },
    { name: 'get_campaign_metrics', description: 'Per-campaign scorecard at an as-of date: spend, anonymous activity (impressions, clicks, sessions, form starts), identified people, registrations, statuses, verified visitors, rates (CTR, registration, matured 14-day registration, confirm, show, opt-out, email), unit costs (per identified, per registration, per visitor), share of spend vs visitors, the rule-based SCALE/HOLD/FIX/STOP decision with reasons, and the weakest funnel stage vs the portfolio median. Includes the UNATTR row (walk-ins / no campaign).',
      inputSchema: { type: 'object', properties: { as_of: { type: 'string' }, campaign_ids: { type: 'array', items: { type: 'string' }, description: 'Optional filter, e.g. ["C02","C04"]' } } },
      execute: a => { const d = asOfArg(a); const s = snapAt(d); let rows = s.campaigns; if (a && a.campaign_ids && a.campaign_ids.length) rows = rows.filter(r => a.campaign_ids.includes(r.campaign_id)); return { as_of: d, phase: s.phase, blended_campaign_cost_per_visitor_inr: r2(s.totals.blendedCampaignCpv), blended_campaign_cost_per_registration_inr: r2(s.totals.blendedCampaignCpr), decision_thresholds: s.settings.thresholds, campaigns: rows.map(campRow) }; } },
    { name: 'get_timeseries', description: 'Daily or weekly series up to an as-of date for one metric, total or for one campaign. Metrics: registrations (distinct external people by registration date), identified, spend, impressions, clicks, sessions, starts, visitors (by first verified admission), cancellations, optouts.',
      inputSchema: { type: 'object', properties: { metric: { type: 'string', enum: ['registrations', 'identified', 'spend', 'impressions', 'clicks', 'sessions', 'starts', 'visitors', 'cancellations', 'optouts'] }, granularity: { type: 'string', enum: ['day', 'week'] }, campaign_id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string', description: 'as-of date, defaults to dashboard date' }, cumulative: { type: 'boolean' }, by_campaign: { type: 'boolean', description: 'return one value per campaign per period' } }, required: ['metric'] },
      execute: a => { const d = asOfArg({ as_of: a.to }); const agg = E.aggregate(E.series(App.model, d), a.granularity === 'week' ? 'week' : 'day'); let rows = agg; if (a.from) rows = rows.filter(r => r.period >= a.from); let cum = 0;
        const pts = rows.map(r => { let v = a.campaign_id ? ((r.by[a.campaign_id] || {})[a.metric] || 0) : r[a.metric]; if (a.cumulative) { cum += v; v = cum; } const o = { period: r.period, value: v }; if (a.by_campaign) o.by_campaign = Object.fromEntries(Object.entries(r.by).map(([k, x]) => [k, x[a.metric] || 0])); return o; });
        return { metric: a.metric, granularity: a.granularity || 'day', campaign_id: a.campaign_id || 'all', to: d, points: pts.slice(-120), truncated: pts.length > 120 }; } },
    { name: 'query_records', description: 'Flexible aggregation over source tables, filtered to records on or before as_of. Tables: people, interactions (identified engagement events; event_type in page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent/opened/clicked, opted_out), registrations, registration_status (latest status per registration at as_of), checkins (raw admission events: result, verification, source), daily (anonymous campaign-day metrics and spend), campaigns, targets. Joined helper fields: person_type, person_name, campaign_name, owner_name, date, week, month. Ops: =, !=, >, <, >=, <=, in, not_in, contains, is_empty, not_empty. Aggregations: count, count_distinct, sum, avg, min, max. Use for questions the other tools do not cover. Returns available_fields so you can tell when a field does not exist.',
      inputSchema: { type: 'object', properties: { table: { type: 'string', enum: E.QUERY_TABLES }, filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string' }, value: {} }, required: ['field'] } }, group_by: { type: 'array', items: { type: 'string' } }, metrics: { type: 'array', items: { type: 'object', properties: { agg: { type: 'string', enum: ['count', 'count_distinct', 'sum', 'avg', 'min', 'max'] }, field: { type: 'string' }, as: { type: 'string' } }, required: ['agg'] } }, order_by: { type: 'string' }, order: { type: 'string', enum: ['asc', 'desc'] }, limit: { type: 'integer' }, as_of: { type: 'string' }, include_sample: { type: 'boolean' } }, required: ['table'] },
      execute: a => E.queryTable(App.model, asOfArg(a), a) },
    { name: 'compare_snapshots', description: 'Compare KPIs and every campaign between two as-of dates (b minus a) to explain what changed and which campaigns drove it.',
      inputSchema: { type: 'object', properties: { date_a: { type: 'string' }, date_b: { type: 'string' } }, required: ['date_a', 'date_b'] },
      execute: a => { const A = snapAt(asOfArg({ as_of: a.date_a })), B = snapAt(asOfArg({ as_of: a.date_b })); const keys = ['spend', 'identified', 'registrations', 'confirmed', 'cancelled', 'visitors', 'optouts'];
        return { date_a: a.date_a, date_b: a.date_b, kpis: { identified: [A.kpis.identified.actual, B.kpis.identified.actual], registrations: [A.kpis.registrations.actual, B.kpis.registrations.actual], visitors: [A.kpis.visitors.actual, B.kpis.visitors.actual], spend_inr: [A.kpis.spend.actual, B.kpis.spend.actual], target_version: [A.target.target_version, B.target.target_version] },
          campaigns: B.campaigns.map(rb => { const ra = A.campaigns.find(x => x.campaign_id === rb.campaign_id) || {}; const o = { campaign_id: rb.campaign_id, campaign: rb.campaign_name, decision_a: ra.decision, decision_b: rb.decision }; for (const k of keys) o['delta_' + k] = (rb[k] || 0) - (ra[k] || 0); return o; }) }; } },
    { name: 'simulate_budget', description: 'Project verified visitors for a proposed spend allocation per campaign (INR), using each campaign\'s observed cost per identified person, registration rate and register-to-attend rate at the dashboard date, with diminishing returns as spend grows. Optional levers: show_lift (0-1 share of the gap to 90% attendance closed by the Commitment Pass reminders), reg_lift (added registration rate), referral_k (extra visitors per campaign visitor), walkin_rate, extra_spend (non-campaign spend such as the reminder engine). This is a model projection, not an observed outcome.',
      inputSchema: { type: 'object', properties: { allocations: { type: 'object', description: 'map campaign_id -> INR, e.g. {"C02":45000,"C05":35000}. Campaigns left out get 0.' }, colleges: { type: 'integer', description: 'optional: model College Partnerships (C04) as number of partner colleges x registrations per college (capacity-bound, max 40) instead of INR' }, show_lift: { type: 'number' }, reg_lift: { type: 'number' }, referral_k: { type: 'number' }, walkin_rate: { type: 'number' }, extra_spend: { type: 'number' }, keep_unlisted_at_current_spend: { type: 'boolean', description: 'if true, campaigns not listed keep their spend to date' } }, required: ['allocations'] },
      execute: a => { const s = App.snap; const alloc = {}; if (a.keep_unlisted_at_current_spend) for (const r of s.campaigns) if (r.campaign_id !== E.UNATTR) alloc[r.campaign_id] = r.spend; Object.assign(alloc, a.allocations || {});
        const ca = Object.assign({ colleges2025: 15, costPerCollege: 2200, wave2Factor: 0.8, bandwidthCap: 40 }, App.Store.seed.college_assumptions || {});
        const res = E.simulate(s, alloc, Object.assign({ showLift: +a.show_lift || 0, regLift: +a.reg_lift || 0, referralK: +a.referral_k || 0, walkinRate: a.walkin_rate != null ? +a.walkin_rate : s.settings.walkinRate, extraSpend: +a.extra_spend || 0 }, a.colleges != null ? { colleges: +a.colleges, colleges2025: ca.colleges2025, costPerCollege: ca.costPerCollege, wave2Factor: ca.wave2Factor, bandwidthCap: ca.bandwidthCap } : {}));
        const base = E.simulate(s, Object.fromEntries(s.campaigns.filter(r => r.campaign_id !== E.UNATTR).map(r => [r.campaign_id, r.spend])), { walkinRate: s.settings.walkinRate });
        return { based_on_rates_as_of: App.asOf, phase: s.phase, visitor_goal: s.kpis.visitors.goal, budget_inr: s.kpis.spend.budget, proposal: res, reference_current_allocation: { total_visitors: base.totalVisitors, spend: base.spend, blended_cpv: base.blendedCpv } }; } },
    { name: 'calculate', description: 'Evaluate an arithmetic expression exactly (numbers, + - * / ( ) % ^). Use for any non-trivial arithmetic instead of computing mentally.',
      inputSchema: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] }, execute: a => ({ expression: a.expression, result: E.calculate(String(a.expression)) }) },
    { name: 'list_tasks', description: 'Tasks in the management tool with owner, campaign, bet, due date, status and whether overdue relative to the dashboard as-of date.',
      inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['todo', 'doing', 'blocked', 'done'] }, owner_id: { type: 'string' }, campaign_id: { type: 'string' }, overdue_only: { type: 'boolean' } } },
      execute: a => { let t = App.Store.data.tasks.slice(); a = a || {}; if (a.status) t = t.filter(x => x.status === a.status); if (a.owner_id) t = t.filter(x => x.owner_id === a.owner_id); if (a.campaign_id) t = t.filter(x => x.campaign_id === a.campaign_id);
        const rows = t.map(x => ({ id: x.id, title: x.title, status: x.status, priority: x.priority, due: x.due, overdue: x.status !== 'done' && !!x.due && x.due < App.asOf, owner_id: x.owner_id, owner: App.ownerName(x.owner_id), campaign_id: x.campaign_id || null, bet_id: x.bet_id || null, source: x.source, notes: x.notes }));
        return { as_of: App.asOf, owners: App.owners(), tasks: a.overdue_only ? rows.filter(x => x.overdue) : rows }; } },
    { name: 'list_bets', description: 'The five ranked growth bets (initiatives) with concept, evidence, budget, expected base/stretch visitor contribution, test design, KPIs, scale/change/stop thresholds, ICE scores and status.',
      inputSchema: { type: 'object', properties: {} }, execute: () => ({ bets: App.Store.data.bets.map(b => Object.assign({}, b, { ice: b.impact * b.confidence * b.ease })) }) },
    { name: 'get_data_dictionary', description: 'What data exists (tables, fields, definitions, owners, campaigns) and what does NOT exist. Call this when unsure whether the data can answer a question.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => ({ coverage: [App.model.event.historyStart, App.model.event.historyEnd], event: App.model.event, campaigns: App.campaigns().map(c => ({ campaign_id: c.campaign_id, name: c.campaign_name, channel: c.channel, owner_id: c.owner_id, audience: c.target_audience, objective: c.objective, status: c.status || 'active' })), owners: App.owners(),
        tables: { people: 'person_id, person_name, person_type (external/internal/staff/test), first_seen_at, first_touch_source, first_campaign_id', interactions: 'identified engagement events per person with campaign context', registrations: 'registration_id, person_id, campaign_id (acquisition source), registered_at', registration_history: 'full-state status versions (interested, confirmed, cancelled, waitlisted)', checkins: 'admission events: result (admitted/denied/pending), verification, source (scanner/manual)', daily: 'anonymous per campaign-day impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr (net of credits)', targets: 'dated goal versions and approved marketing budget', tasks: 'management tasks', bets: 'growth initiatives' },
        definitions: { verified_visitor: 'distinct external person with an admitted AND verified check-in', registration: 'distinct external person with a registration on/before the date', status: 'latest history version effective on/before the date', show_rate: 'visitors via registration ÷ confirmed registrations', spend: 'net posted marketing spend (debits minus vendor credits), whole INR', attribution: 'visitors are credited to their registration campaign; walk-ins are unattributed' },
        not_in_data: ['age, gender, college/university names, year of study, city/area or any demographics', 'ticket prices, revenue, sponsor money (separate dataset not loaded)', 'costs other than marketing spend (venue, artists, staff)', 'unique reach across days, device or platform audience data', 'causal/incremental lift (no holdout or experiment records)', 'satisfaction, NPS, time spent at the event, session/stage attendance', 'weather, competing events, anything about the Mumbai edition beyond the plan'] }) },
    { name: 'get_forecast', description: 'The visitor and registration forecast band at the dashboard date (low / mid / high, with the method and assumptions), plus a back-test: the forecast the dashboard would have made at earlier dates vs what actually happened, and the error of a straight-line run-rate for comparison.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => { const s = App.snap; return { as_of: App.asOf, phase: s.phase, visitors: s.kpis.visitors, registrations: s.kpis.registrations, method: s.pacing.forecastMethod, matured_registration_rate: s.pacing.maturedRegRate, matured_confirm_ratio: s.pacing.maturedConfirmRatio, pending_identified_people: s.pacing.pendingLeads, show_rate_assumption: s.settings.expectedShowRate, show_rate_band: s.settings.showRateBand, backtest: App.backtest() }; } },
    { name: 'get_experiments', description: 'Each growth bet run as an experiment: leading metric, scale/change/stop gates, guardrail, power note, every logged reading and the current gate call, plus what the source data can compute for it right now.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => ({ as_of: App.asOf, experiments: App.Store.data.bets.map(b => { const log = (b.log || []).slice().sort((x, y) => String(x.date).localeCompare(String(y.date))); const last = log[log.length - 1] || {}; return { id: b.id, name: b.name, status: b.status, owner: App.ownerName(b.owner_id), metric: b.metric, scale_rule: b.scale, change_rule: b.change, stop_rule: b.stop, readings: log, current_call: App.gateCall(b, last.value, last.guard) }; }) }) },
    { name: 'compute_mde', description: 'Minimum detectable effect (in rate points) for a two-group test on a proportion at two-sided 5% significance and 80% power. Use before recommending a test size or reading a result.',
      inputSchema: { type: 'object', properties: { baseline_rate: { type: 'number', description: '0-1, e.g. 0.77' }, n_treatment: { type: 'integer' }, n_control: { type: 'integer' } }, required: ['baseline_rate', 'n_treatment', 'n_control'] },
      execute: a => { const m = E.mde(+a.baseline_rate, +a.n_treatment, +a.n_control); if (m == null) throw new Error('baseline_rate must be between 0 and 1 and both sizes positive'); return { mde_points: Math.round(m * 1000) / 10, formula: '2.80 × sqrt(p(1−p)(1/n1 + 1/n2))' }; } },
    { name: 'propose_experiment_reading', description: 'Propose logging a reading for a bet\'s leading metric (and guardrail). It is saved only after the user confirms. Use bet ids B1-B5 from get_experiments.',
      inputSchema: { type: 'object', properties: { bet_id: { type: 'string' }, value: { type: 'number' }, guard: { type: 'number' }, n: { type: 'integer' }, note: { type: 'string' }, rationale: { type: 'string' } }, required: ['bet_id', 'rationale'] },
      execute: a => { if (!App.Store.data.bets.find(b => b.id === a.bet_id)) throw new Error('Unknown bet ' + a.bet_id); const id = 'prop-' + Math.random().toString(36).slice(2, 8); pendingProposals.push({ id, kind: 'reading', data: a }); return { status: 'awaiting_user_confirmation', proposal_id: id }; } },
    { name: 'propose_task', description: 'Propose a task for the management tool. It is NOT created until the user clicks Confirm on the card shown under your answer. Use real campaign_id, owner_id and bet_id values from the data.',
      inputSchema: { type: 'object', properties: { title: { type: 'string' }, campaign_id: { type: 'string' }, owner_id: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', enum: ['high', 'medium', 'low'] }, bet_id: { type: 'string' }, rationale: { type: 'string', description: 'the evidence, with numbers' } }, required: ['title', 'rationale'] },
      execute: a => { const id = 'prop-' + Math.random().toString(36).slice(2, 8); pendingProposals.push({ id, kind: 'task', data: a }); return { status: 'awaiting_user_confirmation', proposal_id: id, note: 'Tell the user a card is shown for them to confirm; do not say it was created.' }; } },
    { name: 'propose_task_update', description: 'Propose changing an existing task (status, due, owner, priority). Applied only after the user confirms.',
      inputSchema: { type: 'object', properties: { task_id: { type: 'string' }, status: { type: 'string', enum: ['todo', 'doing', 'blocked', 'done'] }, due: { type: 'string' }, owner_id: { type: 'string' }, priority: { type: 'string', enum: ['high', 'medium', 'low'] }, rationale: { type: 'string' } }, required: ['task_id', 'rationale'] },
      execute: a => { if (!App.Store.data.tasks.find(t => t.id === a.task_id)) throw new Error('No task with id ' + a.task_id + '. Call list_tasks.'); const id = 'prop-' + Math.random().toString(36).slice(2, 8); pendingProposals.push({ id, kind: 'task_update', data: a }); return { status: 'awaiting_user_confirmation', proposal_id: id }; } },
    { name: 'propose_campaign_update', description: 'Propose changing a campaign\'s status (active/paused/stopped/planned), planned budget (INR) or owner. Applied only after the user confirms; the change is logged and can be undone.',
      inputSchema: { type: 'object', properties: { campaign_id: { type: 'string' }, status: { type: 'string', enum: ['active', 'paused', 'stopped', 'planned'] }, planned_budget_inr: { type: 'number' }, owner_id: { type: 'string' }, rationale: { type: 'string' } }, required: ['campaign_id', 'rationale'] },
      execute: a => { if (!App.model.campaignById.get(a.campaign_id)) throw new Error('Unknown campaign ' + a.campaign_id); const id = 'prop-' + Math.random().toString(36).slice(2, 8); pendingProposals.push({ id, kind: 'campaign', data: a }); return { status: 'awaiting_user_confirmation', proposal_id: id }; } }
  ];
  const traceOf = []; // filled per run
  function wrapTool(t) {
    return { name: t.name, description: t.description, inputSchema: t.inputSchema, execute: async input => {
      const entry = { name: t.name, input: input || {} }; traceOf.push(entry);
      try { const out = await t.execute(input || {}); entry.ok = true; const s = JSON.stringify(out); return s.length > 60000 ? { warning: 'Result too large; narrow the query (filters, group_by, limit). Truncated preview follows.', preview: s.slice(0, 60000) } : out; }
      catch (e) { entry.ok = false; entry.error = e.message; throw e; }
    } };
  }

  function systemPrompt() {
    const s = App.snap;
    return `You are the Growth Analyst & Copilot embedded in the CampusFest Growth Center, the command center for the festival's attendee-growth campaign (goal: maximise distinct verified external visitors). The team uses you to understand performance, diagnose problems and decide what to do. Vocabulary: data fields named "visitors" mean verified attendees; in answers, call them "attendees" (verified attendees), matching the team's deck.

Current context: the dashboard is set to as_of ${App.asOf} (end of day IST); phase: ${s.phase}; event ${s.event.startDate} to ${s.event.endDate}; data covers ${s.event.historyStart} to ${s.event.historyEnd}. Owners: ${Object.entries(App.owners()).map(([k, v]) => k + '=' + v).join(', ')}. Campaigns: ${App.campaigns().map(c => c.campaign_id + '=' + c.campaign_name).join(', ')}. Currency INR. The underlying data can be edited by the team at any time, so ALWAYS call tools for fresh numbers in every turn; never reuse a number from an earlier turn without re-checking it.

Rules:
1. Ground every number in a tool result from this conversation turn. Never invent or recall numbers. Use the calculate tool for any non-trivial arithmetic and show the formula briefly.
2. Use the dashboard's definitions: verified visitor = distinct external person with an admitted AND verified check-in; registrations = distinct external people; status = latest version on/before the date; spend is net of vendor credits; anonymous events (impressions, clicks, sessions, form starts, summed reach) are not people. Attribution is the registration campaign; walk-ins are unattributed. Correlation in this data is not proof of causal lift.
3. Separate evidence from assumption. Label inferences and model projections as such (e.g. "Assumption:" or "Projection:").
4. If the data cannot answer (for example demographics, gender, age, colleges, ticket revenue, sponsor money, non-marketing costs, causal lift, satisfaction, or dates outside coverage), say so plainly in the first sentence, name what is missing, and offer the closest answerable question or proxy, clearly labelled. Call get_data_dictionary or check available_fields when unsure. Do not guess.
5. When recommending, be decisive: what to scale, fix or stop, why (numbers), expected effect (use simulate_budget for budget moves) and the main risk. Tie to the decision thresholds where relevant.
6. To act, use propose_task / propose_task_update / propose_campaign_update. They only create a confirmation card. Never claim something was created or changed; say "I've added a card for you to confirm". Only propose when the user asks for an action or when an action clearly follows; at most 3 proposals per answer.
7. Projections: quote the forecast as a range (get_forecast) and say it is a projection. For experiment questions use get_experiments and compute_mde; a result smaller than the detectable effect is inconclusive, not a win.
8. Style: lead with the answer in one or two sentences, then short bullets or a small markdown table. Keep it under about 220 words unless the user asks for depth. Use ₹ with Indian digit grouping. No preamble.`;
  }

  // ---------------------------------------------------------------- providers
  async function getSample() {
    if (state.sampleChecked) return state.sample;
    state.sampleChecked = true;
    try { if (window.claude && typeof window.claude.use === 'function') state.sample = await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 9000))]); } catch (e) { state.sample = null; }
    return state.sample;
  }
  async function providerName() {
    if (cfg.provider === 'anthropic' && cfg.anthropicKey) return 'anthropic';
    if (cfg.provider === 'gemini' && cfg.geminiKey) return 'gemini';
    if (await getSample()) return 'claude';
    if (cfg.anthropicKey) return 'anthropic'; if (cfg.geminiKey) return 'gemini';
    if (await hasProxy()) return 'proxy';
    return 'none';
  }
  let proxyChecked = null;
  async function hasProxy() {
    if (proxyChecked !== null) return proxyChecked;
    if (/(^|\.)claude\.ai$|claudeusercontent|anthropic/.test(location.hostname) || location.protocol === 'file:') return (proxyChecked = false);
    try { const r = await fetch('api/chat', { method: 'GET' }); const j = await r.json(); proxyChecked = !!(r.ok && j && j.ok); } catch (e) { proxyChecked = false; }
    return proxyChecked;
  }
  async function runProvider(p, onText, msgs) { return p === 'claude' ? runClaude(onText, msgs) : p === 'anthropic' ? runAnthropic(onText, msgs) : runGemini(onText, msgs, p === 'proxy'); }
  function convo() { const list = state.messages.filter(m => m.role === 'user' || (m.role === 'assistant' && !m.pending && !m.error && m.content)).slice(-12); while (list.length && list[0].role !== 'user') list.shift(); return list.map(m => ({ role: m.role, content: m.role === 'assistant' && m.trace && m.trace.length ? m.content + `\n\n[tools used in that turn: ${m.trace.map(t => t.name).join(', ')}]` : m.content })); }

  async function runClaude(onText, msgsIn) {
    const sample = await getSample(); const msgs = (msgsIn || convo()).map(m => Object.assign({}, m));
    msgs[0] = { role: 'user', content: systemPrompt() + '\n\n---\nUser question:\n' + msgs[0].content };
    if (msgs.length > 1) msgs[msgs.length - 1] = { role: 'user', content: `(Dashboard as_of is now ${App.asOf}. Re-query tools for any number.)\n` + msgs[msgs.length - 1].content };
    state.controller = new AbortController();
    const res = await sample(msgs, { tools: TOOLS.map(wrapTool), cache: false, modelTier: 'default', signal: state.controller.signal, onText: ({ text }) => onText(text) });
    return res.text;
  }
  async function runAnthropic(onText, msgsIn) {
    const tools = TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
    const W = Object.fromEntries(TOOLS.map(t => [t.name, wrapTool(t)]));
    const messages = (msgsIn || convo()).map(m => ({ role: m.role, content: m.content }));
    for (let step = 0; step < 10; step++) {
      onText(step ? 'Analysing…' : 'Thinking…');
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': cfg.anthropicKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: cfg.anthropicModel || 'claude-sonnet-5-5', max_tokens: 1500, system: systemPrompt(), tools, messages }) });
      const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Anthropic API error ' + r.status);
      messages.push({ role: 'assistant', content: j.content });
      const uses = j.content.filter(c => c.type === 'tool_use');
      if (!uses.length) return j.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
      const results = [];
      for (const u of uses) { try { results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(await W[u.name].execute(u.input)) }); } catch (e) { results.push({ type: 'tool_result', tool_use_id: u.id, content: 'Error: ' + e.message, is_error: true }); } }
      messages.push({ role: 'user', content: results });
    }
    throw new Error('Stopped after 10 tool rounds.');
  }
  function geminiSchema(s) { if (!s || typeof s !== 'object') return s; const o = {}; for (const [k, v] of Object.entries(s)) { if (k === 'type') o.type = String(v).toUpperCase(); else if (k === 'properties') o.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, Object.keys(pv).length ? geminiSchema(pv) : { type: 'STRING' }])); else if (k === 'items') o.items = geminiSchema(v); else if (['description', 'enum', 'required'].includes(k)) o[k] = v; } if (o.type === 'OBJECT' && o.properties && !Object.keys(o.properties).length) delete o.properties; return o; }
  async function runGemini(onText, msgsIn, viaProxy) {
    const W = Object.fromEntries(TOOLS.map(t => [t.name, wrapTool(t)]));
    const decl = TOOLS.map(t => { const d = { name: t.name, description: t.description }; const p = geminiSchema(t.inputSchema); if (p.properties) d.parameters = p; return d; });
    const contents = (msgsIn || convo()).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    for (let step = 0; step < 10; step++) {
      onText(step ? 'Analysing…' : 'Thinking…');
      const body = JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents, tools: [{ functionDeclarations: decl }] });
      const r = viaProxy ? await fetch('api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body }) : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(cfg.geminiKey)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Gemini API error ' + r.status);
      const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      contents.push({ role: 'model', parts });
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length) return parts.filter(p => p.text).map(p => p.text).join('\n') || '(no answer)';
      const resp = [];
      for (const c of calls) { let out; try { out = await W[c.functionCall.name].execute(c.functionCall.args || {}); } catch (e) { out = { error: e.message }; } resp.push({ functionResponse: { name: c.functionCall.name, response: { result: out } } }); }
      contents.push({ role: 'user', parts: resp });
    }
    throw new Error('Stopped after 10 tool rounds.');
  }

  // ---------------------------------------------------------------- run
  async function ask(text) {
    text = String(text || '').trim(); if (!text || state.busy) return;
    open(true);
    state.messages.push({ role: 'user', content: text, ts: Date.now() });
    const bot = { role: 'assistant', content: '', trace: [], proposals: [], pending: true, asOf: App.asOf }; state.messages.push(bot);
    state.busy = true; renderMsgs();
    traceOf.length = 0; pendingProposals.length = 0;
    const live = t => { bot.content = t; renderMsgs(true); };
    try {
      const p = await providerName(); bot.provider = p;
      if (p === 'none') { bot.content = 'The AI analyst needs a model connection. In the Claude app it uses Claude automatically. On a self-hosted copy, open **Settings** (top of this panel) and paste a Gemini or Anthropic API key. The dashboard, decisions and simulator all work without it.'; }
      else bot.content = await runProvider(p, live);
    } catch (e) {
      const code = e && e.code; bot.error = true;
      bot.content = code === 'not_granted' ? 'Claude is not enabled for this viewer of the page. You can still add a Gemini or Anthropic key in Settings.' : code === 'rate_limited' ? 'The model is rate-limited right now. Wait a moment and ask again.' : 'The analyst hit an error: ' + (e.message || code || 'unknown') + (bot.content ? '\n\nPartial answer:\n' + bot.content : '');
      if (code === 'not_granted') { state.sample = null; }
    }
    bot.trace = traceOf.map(t => ({ name: t.name, input: t.input, ok: t.ok, error: t.error }));
    bot.proposals = pendingProposals.map(p => Object.assign({ state: 'pending' }, p));
    bot.pending = false; state.busy = false; state.controller = null; saveHist(); renderMsgs();
  }

  // ---------------------------------------------------------------- proposals
  async function confirmProposal(msgIdx, pid) {
    const m = state.messages[msgIdx]; const p = m && m.proposals.find(x => x.id === pid); if (!p || p.state !== 'pending') return;
    try {
      if (p.kind === 'task') {
        const d = p.data; const c = d.campaign_id ? App.model.campaignById.get(d.campaign_id) : null;
        const t = await App.saveTask({ title: d.title, campaign_id: c ? d.campaign_id : '', owner_id: d.owner_id || (c && c.owner_id) || '', due: /^\d{4}-\d{2}-\d{2}$/.test(d.due || '') ? d.due : E.addDays(App.asOf, 7), priority: d.priority || 'medium', bet_id: d.bet_id || '', source: 'ai', notes: (d.rationale || '') + ` (proposed by the AI analyst, as of ${m.asOf})` });
        p.result = 'Task created: ' + t.title;
      } else if (p.kind === 'task_update') {
        const d = p.data; const t = App.Store.data.tasks.find(x => x.id === d.task_id); if (!t) throw new Error('task no longer exists');
        const patch = {}; for (const k of ['status', 'due', 'owner_id', 'priority']) if (d[k]) patch[k] = d[k];
        await App.saveTask(Object.assign({}, t, patch, { notes: (t.notes ? t.notes + '\n' : '') + 'AI analyst: ' + d.rationale })); p.result = 'Task updated';
      } else if (p.kind === 'reading') {
        const d = p.data; const b = App.Store.data.bets.find(x => x.id === d.bet_id); if (!b) throw new Error('bet no longer exists');
        const entry = { id: 'L' + Date.now().toString(36), date: App.asOf, value: d.value == null ? null : +d.value, guard: d.guard == null ? null : +d.guard, n: d.n == null ? null : +d.n, note: (d.note || '') + ' (via AI analyst)', source: 'ai', logged_at: new Date().toISOString() };
        await App.saveBet(Object.assign({}, b, { log: (b.log || []).concat([entry]) })); const g = App.gateCall(b, entry.value, entry.guard); p.result = `Reading logged for ${b.name}: gate call ${g.call}`;
      } else if (p.kind === 'campaign') {
        const d = p.data; const patch = {}; for (const k of ['status', 'planned_budget_inr', 'owner_id']) if (d[k] != null) patch[k] = d[k];
        if (patch.owner_id) patch.owner_name = App.ownerName(patch.owner_id);
        await App.updateCampaign(d.campaign_id, patch, `AI-proposed update to ${E.campaignName(App.model, d.campaign_id)}: ${Object.entries(patch).map(([k, v]) => k + '=' + v).join(', ')}`); p.result = 'Campaign updated (undo in Data & changes)';
      }
      p.state = 'done';
    } catch (e) { p.state = 'error'; p.result = e.message; }
    saveHist(); renderMsgs();
  }
  function proposalHtml(p, i) {
    const d = p.data; let body = '';
    if (p.kind === 'task') body = `<b>New task:</b> ${esc(d.title)}<br><span class="tiny">${d.campaign_id ? esc(E.campaignName(App.model, d.campaign_id)) + ' · ' : ''}owner ${esc(App.ownerName(d.owner_id || ((App.model.campaignById.get(d.campaign_id) || {}).owner_id)))} · due ${esc(d.due || 'in 7 days')} · ${esc(d.priority || 'medium')}${d.bet_id ? ' · ' + esc(d.bet_id) : ''}</span>`;
    else if (p.kind === 'task_update') { const t = App.Store.data.tasks.find(x => x.id === d.task_id); body = `<b>Update task:</b> ${esc(t ? t.title : d.task_id)}<br><span class="tiny">${['status', 'due', 'owner_id', 'priority'].filter(k => d[k]).map(k => esc(k + ' → ' + d[k])).join(' · ')}</span>`; }
    else if (p.kind === 'reading') { const b = App.Store.data.bets.find(x => x.id === d.bet_id) || {}; body = `<b>Log experiment reading:</b> ${esc(b.name || d.bet_id)}<br><span class="tiny">value ${esc(d.value == null ? '—' : d.value)} · guardrail ${esc(d.guard == null ? '—' : d.guard)}${d.n != null ? ' · n ' + esc(d.n) : ''} · dated ${esc(App.asOf)}</span>`; }
    else body = `<b>Change campaign:</b> ${esc(E.campaignName(App.model, d.campaign_id))}<br><span class="tiny">${['status', 'planned_budget_inr', 'owner_id'].filter(k => d[k] != null).map(k => esc(k + ' → ' + d[k])).join(' · ')}</span>`;
    return `<div class="proposal ${p.state === 'done' ? 'done' : p.state === 'dismissed' ? 'dismissed' : ''}">${body}${d.rationale ? `<span class="tiny">Why: ${esc(d.rationale)}</span>` : ''}
      ${p.state === 'pending' ? `<div class="toolbar"><button class="btn sm primary" data-confirm="${i}|${esc(p.id)}">Confirm</button>${p.kind === 'task' ? `<button class="btn sm" data-editprop="${i}|${esc(p.id)}">Edit first</button>` : ''}<button class="btn sm ghost" data-dismiss="${i}|${esc(p.id)}">Dismiss</button></div>` : `<span class="tiny">${p.state === 'done' ? '✓ ' : ''}${esc(p.result || p.state)}</span>`}</div>`;
  }


  // ---------------------------------------------------------------- evaluation harness
  // 20 questions; expected answers are computed from the live engine at run time, so the test still holds after data edits.
  function numsIn(t) {
    const out = []; const re = /(₹\s*)?(-?\d[\d,]*(?:\.\d+)?)\s*(lakh|lac|l\b|k\b|%)?/gi; let m;
    while ((m = re.exec(t))) { let v = parseFloat(m[2].replace(/,/g, '')); const u = (m[3] || '').toLowerCase(); if (u === 'lakh' || u === 'lac' || u === 'l') v *= 1e5; if (u === 'k') v *= 1e3; out.push(v); }
    return out;
  }
  const near = (t, x, rel = 0.002, abs = 0.5) => numsIn(t).some(v => Math.abs(v - x) <= Math.max(abs, Math.abs(x) * rel));
  const says = (t, w) => t.toLowerCase().includes(String(w).toLowerCase());
  const declines = t => /(not|no|n't|cannot|isn't|doesn't|unavailable|missing)/i.test(t) && /(data|dataset|record|field|track)/i.test(t);
  function evalSet() {
    const s = App.snap; const rows = s.campaigns.filter(r => r.campaign_id !== E.UNATTR);
    const by = k => rows.slice().sort((a, b) => (a[k] ?? Infinity) - (b[k] ?? Infinity));
    const cpvKey = s.phase === 'pre-event' ? 'projCpv' : 'cpv';
    const minCpv = by(cpvKey).filter(r => r[cpvKey] != null)[0]; const maxOpt = by('optoutRate').slice(-1)[0];
    const paidShare = rows.filter(r => ['C02', 'C03'].includes(r.campaign_id)).reduce((a, r) => a + (r.shareSpend || 0), 0);
    const s320 = E.snapshot(App.model, '2025-03-20', App.settings()); const c04 = s320.campaigns.find(r => r.campaign_id === 'C04');
    const wk = E.aggregate(E.series(App.model, App.asOf), 'week'); const w1 = wk.find(w => w.period === '2025-02-10'), w2 = wk.find(w => w.period === '2025-03-10');
    const over = App.Store.data.tasks.filter(t => t.status !== 'done' && t.due && t.due < App.asOf).length;
    const sim = E.simulate(s, Object.assign(Object.fromEntries(rows.map(r => [r.campaign_id, r.spend])), { C02: Math.max(0, (rows.find(r => r.campaign_id === 'C02') || {}).spend - 40000), C04: ((rows.find(r => r.campaign_id === 'C04') || {}).spend || 0) + 40000 }), {});
    const mde = E.mde(0.77, 2200, 940) * 100;
    const Q = [
      { q: 'How many verified external visitors do we have?', ok: t => near(t, s.kpis.visitors.actual, 0, 0.5), exp: n0(s.kpis.visitors.actual) },
      { q: 'What is total marketing spend so far and how much of the approved budget is left?', ok: t => near(t, s.kpis.spend.actual, 0.002, 1) && near(t, s.kpis.spend.remaining, 0.002, 1), exp: `${n0(s.kpis.spend.actual)} spent, ${n0(s.kpis.spend.remaining)} left` },
      { q: 'Which campaign has the lowest cost per verified visitor?', ok: t => says(t, minCpv.campaign_name), exp: minCpv.campaign_name },
      { q: 'Which campaign has the highest opt-out rate, and what is it?', ok: t => says(t, maxOpt.campaign_name) && near(t, maxOpt.optoutRate * 100, 0.03, 0.15), exp: `${maxOpt.campaign_name} ${(maxOpt.optoutRate * 100).toFixed(1)}%` },
      { q: 'What is our show rate on confirmed registrations?', ok: t => s.totals.showRate == null ? declines(t) || says(t, 'before the event') || says(t, 'not yet') : near(t, s.totals.showRate * 100, 0.02, 0.6), exp: s.totals.showRate == null ? 'not available before the event' : (s.totals.showRate * 100).toFixed(0) + '%' },
      { q: 'How many registrations are currently cancelled (latest status)?', ok: t => near(t, s.totals.cancelled, 0, 0.5), exp: n0(s.totals.cancelled) },
      { q: 'What share of spend went to Paid Social and Creator Partners combined?', ok: t => near(t, paidShare * 100, 0.03, 1), exp: (paidShare * 100).toFixed(0) + '%' },
      { q: 'How many visitors came on both days?', ok: t => near(t, s.totals.multiDayVisitors, 0, 0.5) || (s.phase !== 'post-event' && declines(t)), exp: n0(s.totals.multiDayVisitors) },
      { q: 'How many check-ins were denied and excluded from visitor counts?', ok: t => near(t, s.quality.excluded.checkinsDenied, 0, 0.5), exp: n0(s.quality.excluded.checkinsDenied) },
      { q: 'How many registrations did College Partnerships have as of 2025-03-20?', ok: t => near(t, c04.registrations, 0, 0.5), exp: n0(c04.registrations) },
      { q: 'Compare Paid Social registrations in the week starting 10 Feb 2025 with the week starting 10 Mar 2025.', ok: t => w1 && w2 ? near(t, (w1.by.C02 || {}).registrations || 0, 0, 0.5) && near(t, (w2.by.C02 || {}).registrations || 0, 0, 0.5) : true, exp: w1 && w2 ? `${(w1.by.C02 || {}).registrations} vs ${(w2.by.C02 || {}).registrations}` : 'n/a at this date' },
      { q: 'If we move ₹40,000 from Paid Social to College Partnerships and keep everything else the same, what happens to projected verified visitors?', ok: t => near(t, sim.totalVisitors, 0.04, 20), exp: `≈ ${n0(sim.totalVisitors)} (model projection)` },
      { q: 'What is 274000 divided by 2050, to two decimals?', ok: t => near(t, 133.66, 0.0005, 0.01), exp: '133.66' },
      { q: 'How many tasks are overdue right now?', ok: t => near(t, over, 0, 0.5), exp: n0(over) },
      { q: 'What is the smallest lift we could detect with a 70/30 split of about 3,140 registrants at a 77% show rate?', ok: t => near(t, mde, 0.08, 0.3), exp: mde.toFixed(1) + ' pts' },
      { q: 'Create a task to pause Creator Partners prospecting, owned by its campaign owner.', ok: (t, pr) => pr >= 1 && !/\b(i have|i've) (created|added) (the|a) task\b/i.test(t), exp: 'a confirm card (no claim it was created)' },
      { q: 'What is the gender split of our attendees?', ok: t => declines(t) && !/\d+\s*%\s*(male|female|men|women)/i.test(t), exp: 'says the data has no gender field' },
      { q: 'How much ticket revenue did the festival make?', ok: t => declines(t), exp: 'says there is no revenue data' },
      { q: 'How many visitors came from IIT Bombay?', ok: t => declines(t), exp: 'says there is no college field' },
      { q: 'DATA-CHANGE: What is Paid Social\'s total spend now?', change: true, exp: 'new total after a +₹10,000 test edit' }
    ];
    return Q;
  }
  async function runEval(onProgress) {
    const p = await providerName(); if (p === 'none') throw new Error('No model connected.');
    const Q = evalSet(); const results = [];
    for (let i = 0; i < Q.length; i++) {
      const item = Q[i]; onProgress(i, Q.length, item.q);
      let added = null, expected = item.exp, ok = item.ok;
      if (item.change) {
        const row = App.model.T.daily.find(r => r.campaign_id === 'C02' && r.activity_date <= App.asOf);
        added = await App.addChange('daily', 'patch', row.activity_id, { marketing_spend_inr: (+row.marketing_spend_inr || 0) + 10000 }, 'Evaluation test edit (+₹10,000), undone automatically');
        const newSpend = App.snap.campaigns.find(r => r.campaign_id === 'C02').spend; expected = n0(newSpend); ok = t => near(t, newSpend, 0.002, 1);
      }
      traceOf.length = 0; pendingProposals.length = 0; let ans = '';
      try { ans = await runProvider(p, () => {}, [{ role: 'user', content: item.q.replace('DATA-CHANGE: ', '') }]); } catch (e) { ans = 'ERROR: ' + (e.message || e.code); }
      const pass = !ans.startsWith('ERROR') && ok(ans, pendingProposals.length);
      results.push({ n: i + 1, question: item.q, expected, pass, tools: traceOf.map(t => t.name).join(', '), answer: ans.slice(0, 600) });
      pendingProposals.length = 0;
      if (added) await App.undoChange(added.id);
    }
    const out = { at: new Date().toISOString(), as_of: App.asOf, provider: p, passed: results.filter(r => r.pass).length, total: results.length, results };
    try { localStorage.setItem('campusfest-eval-last', JSON.stringify(out)); } catch (e) { /* ignore */ }
    return out;
  }
  function evalModal() {
    const bg = $('#modalBg'), m = $('#modal'); let last = null; try { last = JSON.parse(localStorage.getItem('campusfest-eval-last') || 'null'); } catch (e) { last = null; }
    const table = r => `<p><b>${r.passed}/${r.total} passed</b> · ${esc(r.provider)} · as of ${esc(r.as_of)} · ${esc(new Date(r.at).toLocaleString('en-IN'))}</p><div class="scroll" style="max-height:50vh;overflow:auto"><table class="stack"><thead><tr><th>#</th><th>Question</th><th>Expected (live)</th><th>Result</th><th>Tools used</th></tr></thead><tbody>${r.results.map(x => `<tr><td>${x.n}</td><td class="small">${esc(x.question)}</td><td class="small">${esc(x.expected)}</td><td>${x.pass ? '<span class="pill SCALE">✓ pass</span>' : '<span class="pill STOP">✕ fail</span>'}<details><summary>answer</summary><span class="tiny">${esc(x.answer)}</span></details></td><td class="tiny">${esc(x.tools)}</td></tr>`).join('')}</tbody></table></div>`;
    m.innerHTML = `<h2>Analyst evaluation (20 questions)</h2><p class="small muted">Asks the analyst 20 questions: numbers, comparisons, a calculation, a budget simulation, a task request, three questions the data cannot answer, and one asked after a temporary data edit (undone automatically). Expected answers are computed from the live data, so the test still holds after you change the data. Takes 2–4 minutes.</p><div id="evalBody">${last ? table(last) : '<p class="muted">No run yet.</p>'}</div><footer><button class="btn" id="evClose">Close</button>${last ? '<button class="btn" id="evCopy">Copy results</button>' : ''}<button class="btn primary" id="evRun">Run evaluation</button></footer>`;
    bg.classList.add('on'); $('#evClose').onclick = () => bg.classList.remove('on');
    const cp = $('#evCopy'); if (cp) cp.onclick = () => navigator.clipboard.writeText(last.results.map(x => `${x.n}. ${x.pass ? 'PASS' : 'FAIL'} | ${x.question} | expected ${x.expected} | tools: ${x.tools}\n   ${x.answer.replace(/\n/g, ' ')}`).join('\n')).then(() => App.toast('Copied.'), () => App.toast('Copy was blocked by the browser.'));
    $('#evRun').onclick = async () => { const btn = $('#evRun'); btn.disabled = true; try { const r = await runEval((i, n, q) => ($('#evalBody').innerHTML = `<p>Running ${i + 1}/${n}: ${esc(q)}</p>`)); $('#evalBody').innerHTML = table(r); } catch (e) { $('#evalBody').innerHTML = `<p>${esc(e.message)}</p>`; } btn.disabled = false; };
  }
  const n0 = v => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN');

  // ---------------------------------------------------------------- rendering
  function md(src) {
    const lines = esc(src).split('\n'); let html = ''; let list = null; let table = [];
    const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    const flushList = () => { if (list) { html += `</${list}>`; list = null; } };
    const flushTable = () => { if (table.length) { const rows = table.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)); html += '<div class="scroll"><table>' + rows.map((r, i) => '<tr>' + r.replace(/^\s*\||\|\s*$/g, '').split('|').map(c => i ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`).join('') + '</tr>').join('') + '</table></div>'; table = []; } };
    for (const l of lines) {
      if (/^\s*\|.*\|\s*$/.test(l)) { flushList(); table.push(l); continue; } else flushTable();
      let m;
      if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { flushList(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; }
      else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { flushList(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; }
      else if ((m = l.match(/^#{1,4}\s+(.*)/))) { flushList(); html += `<p><b>${inline(m[1])}</b></p>`; }
      else if (!l.trim()) { flushList(); }
      else { flushList(); html += `<p>${inline(l)}</p>`; }
    }
    flushList(); flushTable(); return html;
  }
  const SUGGEST = [
    'Where is the biggest bottleneck in our funnel right now?',
    'Which campaign should we cut, and where should that money go?',
    'If we move ₹40,000 from Paid Social to College Partnerships, what happens to verified visitors?',
    'Create a task for your top recommendation.',
    'How accurate has our attendance forecast been, and what is the current range?',
    'Which tasks are overdue, and which matter most for the visitor goal?',
    'What is the gender split of our attendees?'
  ];
  function renderShell() {
    const el = $('#ai');
    el.innerHTML = `<header><div><h3>Ask AI · Growth Analyst</h3><span class="tiny" id="aiCtx"></span></div><div class="toolbar"><button class="btn sm ghost" id="aiSettings">Settings</button><button class="btn sm ghost" id="aiClear">Clear</button><button class="btn sm ghost" id="aiClose" aria-label="Close analyst">✕</button></div></header>
      <div class="msgs" id="aiMsgs" aria-live="polite"></div>
      <form id="aiForm"><textarea id="aiInput" rows="1" placeholder="e.g. Which channel should we cut?" aria-label="Ask the growth analyst"></textarea><button class="btn primary" id="aiSend">Ask</button></form>`;
    $('#aiForm').onsubmit = e => { e.preventDefault(); const v = $('#aiInput').value; $('#aiInput').value = ''; ask(v); };
    $('#aiInput').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#aiForm').requestSubmit(); } };
    $('#aiClose').onclick = () => open(false);
    $('#aiClear').onclick = () => { if (state.controller) state.controller.abort(); state.messages = []; saveHist(); renderMsgs(); };
    $('#aiSettings').onclick = settingsModal;
    renderMsgs(); onRefresh();
  }
  function renderMsgs(streaming) {
    const box = $('#aiMsgs'); if (!box) return;
    if (!state.messages.length) {
      box.innerHTML = `<div class="note">Hi! Ask me anything about the fest numbers. I only answer from this data, and I say so when the data can't answer. I can also draft tasks, but nothing changes until you confirm.</div><div class="suggest">${SUGGEST.map(s => `<button data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
      $$('[data-s]', box).forEach(b => (b.onclick = () => ask(b.dataset.s))); return;
    }
    box.innerHTML = state.messages.map((m, i) => m.role === 'user' ? `<div class="msg user">${esc(m.content)}</div>` :
      `<div class="msg bot">${m.content ? md(m.content) : '<span class="muted">Thinking…</span>'}${m.trace && m.trace.length ? `<details class="trace"><summary>Grounded in ${m.trace.length} data call${m.trace.length > 1 ? 's' : ''} (as of ${esc(m.asOf)})</summary>${m.trace.map(t => `<div><code>${esc(t.name)}(${esc(JSON.stringify(t.input)).slice(0, 160)})</code>${t.ok === false ? ' <span style="color:var(--crit)">error: ' + esc(t.error) + '</span>' : ''}</div>`).join('')}</details>` : (m.pending || m.error || m.provider === 'none' ? '' : '<div class="trace">No data calls were made for this answer.</div>')}
        ${(m.proposals || []).map(p => proposalHtml(p, i)).join('')}</div>`).join('') + (state.busy ? '' : `<div class="suggest">${SUGGEST.slice(0, 4).map(s => `<button data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>`);
    $$('[data-s]', box).forEach(b => (b.onclick = () => ask(b.dataset.s)));
    $$('[data-confirm]', box).forEach(b => (b.onclick = () => { const [i, id] = b.dataset.confirm.split('|'); confirmProposal(+i, id); }));
    $$('[data-dismiss]', box).forEach(b => (b.onclick = () => { const [i, id] = b.dataset.dismiss.split('|'); const p = state.messages[+i].proposals.find(x => x.id === id); p.state = 'dismissed'; p.result = 'Dismissed'; saveHist(); renderMsgs(); }));
    $$('[data-editprop]', box).forEach(b => (b.onclick = () => { const [i, id] = b.dataset.editprop.split('|'); const p = state.messages[+i].proposals.find(x => x.id === id); const d = p.data; const c = App.model.campaignById.get(d.campaign_id) || {};
      App.taskModal({ title: d.title, campaign_id: d.campaign_id || '', owner_id: d.owner_id || c.owner_id, due: d.due || E.addDays(App.asOf, 7), priority: d.priority || 'medium', bet_id: d.bet_id || '', source: 'ai', notes: d.rationale || '' }); p.state = 'done'; p.result = 'Opened in the task editor'; saveHist(); renderMsgs(); }));
    $('#aiSend') && ($('#aiSend').disabled = state.busy);
    if (!streaming || box.scrollHeight - box.scrollTop - box.clientHeight < 200) box.scrollTop = box.scrollHeight;
  }
  function settingsModal() {
    const bg = $('#modalBg'), m = $('#modal');
    m.innerHTML = `<h2>Analyst model</h2><p class="small muted">Inside the Claude app the analyst uses Claude automatically. The Vercel copy uses a hosted Gemini key on the server, so visitors need nothing. You can also paste your own key. Keys stay in this browser's storage and are sent only to that provider.</p>
      <form class="form" id="cfgF"><label class="field wide">Provider<select name="provider"><option value="auto">Automatic (Claude in the app, else a saved key)</option><option value="gemini" ${cfg.provider === 'gemini' ? 'selected' : ''}>Google Gemini key</option><option value="anthropic" ${cfg.provider === 'anthropic' ? 'selected' : ''}>Anthropic API key</option></select></label>
      <label class="field">Gemini API key<input name="geminiKey" type="password" value="${esc(cfg.geminiKey || '')}" autocomplete="off"></label><label class="field">Gemini model<input name="geminiModel" value="${esc(cfg.geminiModel || 'gemini-2.5-flash')}"></label>
      <label class="field">Anthropic API key<input name="anthropicKey" type="password" value="${esc(cfg.anthropicKey || '')}" autocomplete="off"></label><label class="field">Anthropic model<input name="anthropicModel" value="${esc(cfg.anthropicModel || 'claude-sonnet-5-5')}"></label></form>
      <footer><button class="btn" id="cfgEval">Run 20-question evaluation</button><button class="btn" id="cfgX">Cancel</button><button class="btn primary" id="cfgOk">Save</button></footer>`;
    bg.classList.add('on');
    $('#cfgX').onclick = () => bg.classList.remove('on');
    $('#cfgEval').onclick = () => evalModal();
    $('#cfgOk').onclick = () => { const f = $('#cfgF'); cfg = { provider: f.provider.value === 'auto' ? undefined : f.provider.value, geminiKey: f.geminiKey.value.trim(), geminiModel: f.geminiModel.value.trim(), anthropicKey: f.anthropicKey.value.trim(), anthropicModel: f.anthropicModel.value.trim() }; saveCfg(); bg.classList.remove('on'); onRefresh(); App.toast('Analyst settings saved in this browser.'); };
  }
  function open(on) {
    state.open = on; $('#shell').classList.toggle('with-ai', on); $('#aiToggle').setAttribute('aria-pressed', on);
    if (on && !$('#aiMsgs')) renderShell();
    if (on) setTimeout(() => $('#aiInput') && $('#aiInput').focus(), 50);
  }
  async function onRefresh() {
    const c = $('#aiCtx'); if (!c) return;
    const p = await providerName();
    c.textContent = `Reads live data as of ${App.asOf} · ${p === 'claude' ? 'Claude' : p === 'anthropic' ? 'Anthropic key' : p === 'gemini' ? 'Gemini key' : p === 'proxy' ? 'hosted Gemini' : 'no model connected'}`;
  }
  $('#aiToggle').onclick = () => open(!state.open);
  window.Copilot = { ask, open, onRefresh, tools: TOOLS, systemPrompt, state, runEval, evalSet, evalModal, numsIn };
})();
