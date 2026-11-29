# CampusFest Mumbai: Attendee Growth

**Candidate:** Subham, IIT (BHU) Varanasi · RISA Labs Growth APM assignment · **Challenge A (attendee growth), Mumbai**
*Candidate submission. The RISA-style look is inspired by risalabs.ai; this is not an official RISA document or product.*

| Deliverable | Where |
|---|---|
| 3-slide strategy deck | [Subham_RISA_Growth_APM_Strategy.pdf](Subham_RISA_Growth_APM_Strategy.pdf) |
| Working product: dashboard + management + AI analyst | **CampusFest Growth Center** (interactive web app in [`growth-center/`](growth-center/)) |
| Evidence & Analysis | §4 tests, [`analysis/`](analysis/) scripts; in-app **20-question analyst evaluation** (Analyst → Settings) |

## 1. The answer

**Diagnosis:** 2025 wasn't short of reach. It found **3,625** people and lost **1,700** of them before the gate:
- **825** never registered.
- **300** cancelled or stayed on the waitlist.
- **575** confirmed but didn't come.

It missed the goal by only 150. So the north star is **cost per verified attendee**, not sign-ups or reach.

**Last cycle:** 2,050 verified attendees for ₹2.74L against a 2,200 goal. Paid Social + Creator Partners took **55% of spend for 25% of verified attendees** (27% of campaign-attributed) (₹274 / ₹337 per attendee, 59–60% show). Group and loop channels cost **₹69–97 per attendee** with **86–92% show**.

**Plan:** plug two leaks, build two loops, and fund it by cutting paid:
- **Plug no-shows** (Bet 1, Commitment Pass) and **lost leads** (Bet 4, lead recovery).
- **Build two loops** (Bets 2–3): a squad pass needs friends, friends earn College Cup points, and committees push their colleges up the table.
- **Fund it** by moving ₹92k out of paid and creators, which now pay only per verified attendee.

**Execution:** a 10-week plan with three decision gates:
- **Week 3:** referrals and paid.
- **Week 5:** colleges, which decides whether wave 2 goes ahead.
- **T-3:** the pass lift against the holdout.

A pre-mortem sets a tripwire for each of the three likeliest failures:

| Failure | Tripwire → response |
|---|---|
| Colleges stall | fewer than 6 registrations per college by week 5 → move the money to referrals |
| Reminders annoy people | opt-outs above 3% → cut to 2 reminders |
| Exam clash | date fails the MU check → move it before launch |

| | 2025 | **Base** | **Stretch** |
|---|---|---|---|
| Verified attendees | 2,050 | **2,628 ≈ 2,630** | **3,500** |
| Spend | ₹2.74L | ₹2.68L (+₹32k reserve) | ₹3.00L |
| ₹ per attendee | ₹134 | ₹102 | ₹86 |

**Why believe it:**
- **Back-test:** the model replays last year's allocation to exactly 2,050.
- **Forecast back-test:** the dashboard's forecast averaged **3.9% error** (vs 17.1% for a straight-line run-rate), and the actual sat inside its band at all 6 test dates.
- **Downside:** the worst single-assumption failure still gives **2,327 > 2,200**.

**Biggest risk outside the model, the date:**
- MU's 2025 commerce exams were moved to **5–16 April**, which clashes with the dataset's 12–13 April fest.
- February isn't automatically safe either: 2026 winter exams were pushed into **17–21 February** by local elections.
- Mumbai's big fests sit in August (Malhar) and December (Mood Indigo, Kshitij).
- Recommendation: **late January to early February**, confirmed against that year's MU exam circulars.

## 2. Model (first principles, bottom-up)

```
Attendees = Σ_channels identified × registration rate × register→attend  + referral loop + walk-ins     (≤ capacity)
identified = spend ÷ cost per identified(spend)     cost grows 20% per doubling of spend (β = 0.263)
College Partnerships (capacity-bound) = colleges × registrations per college × register→attend
```

- **Observed per channel** (2025 data): cost per identified person, registration rate, register→attend rate.
- **College Partnerships is limited by people, not money.**
  - 30 colleges in base, 40 in stretch (4 coordinators × 10 colleges each).
  - ~30 registrations per college: 450 registrations over an *assumed* 15 colleges in 2025, with later waves at 80%.
  - ₹2,200 per college.
- **Assumptions, each benchmarked or gated:**

  | Assumption | Base | Stretch | Basis |
  |---|---|---|---|
  | Show-up lift | 25% of the gap to 90% closed | 45% | Reminders cut free-event no-shows 15–30% (Ticket Fairy); PheedLoop: free events ~28% median no-show |
  | Registration-rate lift | +2 pts | +5 pts | — |
  | Referral k | 0.05 | 0.15 | — |
  | Walk-in share | 6% | 8% | — |
  | Venue capacity | 4,000/day | | 1.35 days per visitor (2025) → ~5,900 unique |
- **Costs made explicit:**
  - Reminders: ~3,100 × 4 WhatsApp messages at ₹0.12 (utility) to ₹0.86 (marketing) → ₹1.5k–11k, inside ₹15k.
  - Referral merch: ~4% of registrants × ₹80 ≈ ₹10k, inside ₹35k.
- **Bottom-up pool:** MU has ~1,060 students per college (8.5L ÷ 800). Partner colleges are larger, ~1,600 each, so 30 colleges ≈ 48k students. The base needs ~26 registrations per college, about 1.6% penetration.

**Contribution by bet (base waterfall, added in sequence so overlap isn't double-counted):** 2,050 − 326 (Bet 5) + 357 (Bet 2) + 278 (Bet 3) + 161 (Bet 4) + 120 (Bet 1) − 12 (walk-in mix) = **2,628**.

**Sensitivity (base):**

| One assumption fails | Attendees |
|---|---|
| Show-up lift zero | 2,509 |
| No referral loop | 2,503 |
| β = 0.5 (steeper saturation) | 2,493 |
| 2025 covered 20 colleges (not 15) | 2,440 |
| 2025 covered 25 colleges | **2,327** |

## 3. Bets, framework, experiments

Framework: **ICE → ₹ per extra attendee → dependencies.**

| # | Bet | Δ budget | +Attendees base / stretch | ₹ per extra | Gate (leading metric) |
|---|---|---|---|---|---|
| 1 | Commitment Pass + Show-Up Engine (book a timed squad slot, then reminders) | +₹15k | +120 / +253 | ₹125 | Activation lift vs 70/30 holdout at T-3: **scale ≥ 6 pts** (detectable effect ≈ 4.6–5 pts) |
| 2 | College Club Alliance + College Cup (colleges scored on verified attendees) | +₹43k (+₹65k stretch) | +357 / +576 | ₹120 | Week-5 registrations per college vs the 2025 ramp: **index ≥ 1.0** (≥ 6 each); stop < 0.6 |
| 3 | Squad Referral Loop | +₹16k | +278 / +644 | ₹58 | **k ≥ 0.15** by week 3; stop < 0.05 after 2 variants |
| 4 | Intent + Lead Recovery | +₹12k | +161 / +254 | ₹75 | ≥ 4 regs per 100 leads. *Underpowered* (~6 pt MDE): roll out on cost + opt-out ≤ 3% |
| 5 | Paid + Creator → pay for attendance | −₹92k | −326 | saves ₹282 | Projected ₹/attendee ≤ ₹150 scale, > ₹250 stop |

- **Ramp curves matter.** By week 3, Paid Social had **53%** of its 2025 registrations, College Partnerships only **16%** (39% by week 7). A week-3 snapshot flatters paid and kills the best channel. On 20 March the rules rated College Partnerships "Hold"; it finished best.
- **Holdout cost is explicit.** Release Bet 1's holdout after the T-3 readout, so the learning costs ~15 attendees instead of ~40.
- **Rejected:** star headliner (budget, crowd risk); local-train ads (no attribution); creator retainers; SMS blasts.
- **Held back:** a ₹49 refundable deposit, used only if Bet 1 misses its gate (it cuts no-shows but costs registrations).

## 4. The Growth Center

**Consistent with the deck:**
- **Same names:** the app uses the deck's bet names (Commitment Pass, College Cup, Squad Referrals, Lead Recovery, Pay per Attendee).
- **Same metric word:** it says "verified attendees" throughout. The AI assistant is told to use the same word.
- **Replay matches 2025:** the simulator's "same spend replayed" line now uses 2025's actual walk-in rate, so it shows exactly 2,050.

**Bug sweep (automated):**
- **What it covered:** every non-destructive button in all 9 views, at desktop and phone sizes, on three different dates.
- **Result:** 0 page errors, no "undefined/NaN" text, and no sideways overflow.

**Designed for student organisers, not analysts:**
- **Blue look, fewer words:** a RISA-inspired blue theme, icon tabs, number chips instead of sentences, and short plain-English copy.
- **Ask AI anywhere:** a floating button on every screen; on phones the assistant opens full-screen.
- **Scrolling keeps your place:** the tab bar stays pinned, and data refreshes or edits no longer jump you back to the top or close open sections.
- **Five tabs:** Home, Campaigns, Plan & experiments, Tasks, Data.
- **Home** shows a first-visit guide, one headline, three numbers, and up to four "needs your attention" items, each with a one-click action. Everything else sits behind "More detail".
- **Sub-views** split dense areas into pieces: scale/stop calls vs the full table; bets vs experiments vs simulator; task board vs campaign setup.
- **Compact by default:** the scorecard shows 7 key columns (all 14 on demand), decision cards show one reason, and experiment cards show the rule and the latest reading.
- **Plain language:** jargon carries hover explanations (i), and the layout works on phones.
- **Demo readings:** the Experiments tab includes **demo readings, clearly tagged** and removable with one click, so every Scale, Change and Stop call is visible on first load.

| Brief requirement | Built |
|---|---|
| Measure | As-of clock driving every number; KPI tiles vs targets with **forecast bands**; full funnel (anonymous events greyed); cumulative charts; campaign scorecard |
| Diagnose | Scale/Hold/Fix/Stop board with reasons; weakest funnel stage; spend share vs visitor share; week-over-week drivers; **forecast-accuracy back-test** |
| Decide | Editable thresholds; **simulator with capacity-bound colleges** and deck presets (reproduces 2,050 / 2,628 / 3,499); **Experiments tab** (log readings → gate call → task; sample-size calculator) |
| Execute | Kanban tasks; campaign management with **plan vs actual pacing**; data editing (targets, daily results, statuses, registrations, admissions, .xlsx import) with change log and undo; everything recalculates |
| AI analyst | 17 tools over live data (overview, scorecard, time series, generic query, compare dates, simulate, forecast, experiments, MDE, calculator, tasks, data dictionary + 4 confirm-first actions); says when data can't answer; **built-in 20-question evaluation** |

**Run it:**
- **Local:** `cd growth-center && python -m http.server 8000` (or `python3 -m http.server 8000`). Open [http://localhost:8000](http://localhost:8000). For the AI analyst, paste a free Gemini API key in **Analyst → Settings**.
- **Vercel (for reviewers / live demo):** import `growth-center/` as a static/serverless project. Set environment variable `GEMINI_API_KEY` (free key from Google AI Studio), and optionally `GEMINI_MODEL` (default: `gemini-2.5-flash`). `api/chat.js` relays calls server-side with rate limiting, so reviewers can chat with the AI analyst without providing their own key.

**Tests performed:**
- Engine = independent pandas analysis (3,625 / 2,800 / 2,500 / 2,050 / ₹2,74,000).
- Simulator = deck model.
- Forecast back-test.
- Headless-Chrome run of all 7 tabs with no script errors.
- Edits persist across reload; a status change becomes a history version.
- Experiments gate (B5 from data: ₹295, 11% opt-out → STOP).
- Proxy unit test (key in header, never in the URL; rate limit after 60 calls).
- Mocked-model tool loop and confirm cards.
- The evaluation harness discriminates: a scripted mock passes only 4/20. It also caught a false positive that I fixed.
- **Not testable here:** live model answers. Run the 20-question evaluation once in the web app or on Vercel, and keep the copied results.

**3-minute demo script:**
1. Overview at **20 Mar**: forecast band vs goal.
2. Diagnose: College Partnerships on "Hold", then switch to post-fest, where it's the best channel.
3. Experiments: B5 → Use data → STOP → task.
4. Ask the analyst *"Which campaign should we cut, and where should the money go?"* → confirm the task.
5. Edit a Paid Social spend cell, then ask *"What's Paid Social's total spend now?"*
6. Ask *"What's the gender split?"* → it declines.

## 5. Limitations

- Attribution is the recorded source, not causal, which is why every bet carries a holdout or a wave design.
- Only one season of data exists: the forecast and ramp gates are single back-tests (no parameters were fitted to them).
- In the replay, the College ramp index uses the same season, so it demonstrates mechanics, not prediction.
- Mumbai inputs are assumptions, marked *: commute share, venue capacity, colleges covered in 2025, college size.
- Shared edits are last-writer-wins. The in-memory rate limit resets with the serverless instance.

## Appendix A: Data rules

- As-of = end of day IST; no future leakage.
- Deduplicate by stable IDs: 2 daily rows, 4 history rows and 20 check-ins were import retries.
- Status = latest version on or before the date.
- Visitors = distinct external people with an admitted **and** verified check-in. Excluded: 50 denied, 30 pending, 40 internal/staff/test.
- Spend is net of 4 credit rows.
- Show rate = visitors via registration ÷ confirmed (77%). Register→attend = ÷ registrations (69%).

## Appendix B: 2025 by campaign

| Campaign | Spend | Identified | Reg | Conf | Visitors | Show | Opt-out | ₹/visitor |
|---|---|---|---|---|---|---|---|---|
| Campus Ambassadors | ₹42,000 | 600 | 520 | 480 | 390 | 81% | 3.0% | ₹108 |
| Paid Social | ₹93,000 | 960 | 680 | 580 | 340 | 59% | 12.2% | ₹274 |
| Creator Partners | ₹59,000 | 490 | 350 | 290 | 175 | 60% | 8.8% | ₹337 |
| College Partnerships | ₹31,000 | 500 | 450 | 420 | 385 | 92% | 3.2% | ₹81 |
| Student Referrals | ₹19,000 | 410 | 350 | 320 | 275 | 86% | 3.4% | ₹69 |
| Organic Search | ₹14,000 | 290 | 250 | 225 | 195 | 87% | 3.8% | ₹72 |
| Community Groups | ₹16,000 | 250 | 200 | 185 | 165 | 89% | 4.0% | ₹97 |
| Walk-ins | — | 125 | — | — | 125 | — | — | — |

## Appendix C: Forecast back-test (visitors)

| Forecast made on | Band | Midpoint | Error | Straight-line | Its error |
|---|---|---|---|---|---|
| 15 Feb | 1,476–2,503 | 1,972 | −3.8% | 1,384 | −32.5% |
| 1 Mar | 1,483–2,170 | 1,815 | −11.5% | 1,780 | −13.2% |
| 15 Mar | 1,680–2,245 | 1,954 | −4.7% | 1,520 | −25.9% |
| 20 Mar | 1,808–2,344 | 2,068 | +0.9% | 1,671 | −18.5% |
| 1 Apr | 1,904–2,170 | 2,035 | −0.7% | 1,919 | −6.4% |
| 8 Apr | 1,924–2,115 | 2,019 | −1.5% | 1,929 | −5.9% |

## Appendix D: Tools, files, transfer to RISA

- **Tools:**
  - Claude: analysis, model, code, deck, README. I reviewed the numbers against the data.
  - Python + pandas: `analysis/model2.py`, `waterfall2.py`.
  - Vanilla JS: the app. SheetJS 0.18.5 is loaded only for .xlsx import.
  - Claude artifacts (db, in-page Claude), Vercel function, Playwright tests.
- **Transfer to RISA:**
  - Institution-first acquisition (Bet 2) is RISA's motion with oncology practices.
  - Show-up is activation ("signed isn't live").
  - Referral is a growth loop measured by k.
  - The Growth Center is the weekly operating rhythm: matured cohorts, pre-agreed gates, an analyst that turns evidence into owned actions.

**Sources:**
- Careers360: Mumbai University, 800+ colleges and 8.5 lakh students
- Wikipedia: Mood Indigo (150k+)
- Careers360 (19 Mar 2025): MU exams moved to 5–16 April
- Careers360 (Dec 2025): Mood Indigo crowding
- OneIndia: Mumbai suburban rail
- Montymobile: WhatsApp India rates
- PheedLoop Report #05
- Ticket Fairy no-show estimator
- upGrowth Instagram CPM 2026
- risalabs.ai (voice and visual cues)
- The provided brief and dataset
