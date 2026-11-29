"""Generate the Figma-style, visual-first 3-slide deck (v4): deck.css + slide HTML with inline SVG.
Story: diagnose the leaks -> bets that plug leaks and build loops -> a 10-week plan with gates and tripwires."""
import pathlib
D = pathlib.Path('/home/claude/work/deck/project')
BLUE, BLUE2, BLUE3, NAVY = '#1F5BFF', '#7FA2FF', '#C9D7FF', '#0A2A78'
GREY, INK, MUTED, RED, GREEN, AMBER, ORANGE = '#B7C0CC', '#0D1117', '#5D6775', '#D92D20', '#12813A', '#9A6200', '#F47230'
F = 'Inter, Arial, sans-serif'; FT = 'Inter Tight, Inter, Arial, sans-serif'

CSS = """/* Figma-style board: dotted canvas, named frames, white cards, sticky notes, a multiplayer cursor. RISA-inspired blue. Candidate deck by Subham. */
:root{--ink:#0D1117;--body:#3A4350;--muted:#5D6775;--line:#E2E7F0;--blue:#1F5BFF;--navy:#0A2A78;--soft:#E8EFFF}
section{background-color:#F2F5FB;background-image:radial-gradient(#C8D2E3 1.4px,transparent 1.4px);background-size:28px 28px;color:var(--ink);font-family:Inter,Arial,sans-serif;padding:44px 72px 92px;display:flex;flex-direction:column;gap:20px;position:relative}
.top{display:flex;justify-content:space-between;align-items:center}
.frame{font-family:'JetBrains Mono','Courier New',monospace;font-size:24px;color:var(--blue);margin:0;display:flex;align-items:center;gap:12px}
.frame .sq{display:inline-block;width:16px;height:16px;border:2px solid var(--blue);border-radius:3px}
.who{background:var(--navy);color:#fff;border-radius:999px;padding:8px 20px;font-size:24px;font-weight:600;margin:0}
h2{font-family:'Inter Tight',Arial,sans-serif;font-size:58px;line-height:1.04;font-weight:700;margin:0;letter-spacing:-0.015em;color:var(--ink)}
h2 em{font-style:normal;color:var(--blue)}
.sub{font-size:28px;color:var(--muted);margin:-6px 0 0}
.row{display:flex;gap:22px;align-items:stretch}
.fw{display:flex;flex-direction:column;gap:8px}
.fl{font-family:'JetBrains Mono','Courier New',monospace;font-size:24px;color:var(--blue);margin:0 0 0 4px}
.card{background:#FFFFFF;border:1.5px solid var(--line);border-radius:20px;padding:20px 24px;box-shadow:0 1px 2px rgba(16,40,100,.06),0 8px 22px rgba(16,40,100,.06);display:flex;flex-direction:column;gap:10px;flex:1}
.card.sel{border:2px solid var(--blue);box-shadow:0 0 0 4px rgba(31,91,255,.10),0 8px 22px rgba(16,40,100,.06)}
.card h3{font-family:'Inter Tight',Arial,sans-serif;font-size:28px;font-weight:600;margin:0;color:var(--ink)}
p{font-size:24px;line-height:1.28;margin:0;color:var(--body)}
.cap{font-family:'JetBrains Mono','Courier New',monospace;font-size:24px;color:var(--muted);margin:0}
.big{font-family:'Inter Tight',Arial,sans-serif;font-size:60px;font-weight:700;color:var(--blue);margin:0;line-height:1}
.pill{display:inline-block;font-size:24px;font-weight:600;border-radius:999px;padding:3px 14px;white-space:nowrap}
.pb{background:var(--soft);color:var(--blue)}.pg{background:#E4F4E8;color:#12813A}.pa{background:#FFF1D6;color:#8A5A00}.pr{background:#FDE8E6;color:#B42318}.pk{background:#EEF1F5;color:#4A5462}
.sticky{border-radius:6px 6px 22px 6px;padding:14px 20px;box-shadow:0 10px 18px rgba(16,24,40,.10);display:flex;flex-direction:column;gap:8px;flex:1}
.sticky h4{font-family:'Inter Tight',Arial,sans-serif;font-size:26px;margin:0;color:var(--ink)}
.sticky p{color:#2B3340}
.sy{background:#FFE58A;transform:rotate(-1deg)}.sbl{background:#CFE0FF;transform:rotate(.8deg)}.sgr{background:#C8F0D2;transform:rotate(-.6deg)}.spk{background:#FFD3D0;transform:rotate(.7deg)}
.cursor{position:absolute;display:flex;align-items:flex-start;gap:2px;pointer-events:none}
.cursor span{background:#FF5C8A;color:#fff;font-size:24px;font-weight:600;border-radius:8px 8px 8px 2px;padding:3px 12px;margin-top:22px;white-space:nowrap}
.betc{display:flex;flex-direction:column;gap:8px;padding:18px 20px}
.betc .hd{display:flex;align-items:center;gap:12px}
.num{flex:none;width:44px;height:44px;border-radius:12px;background:var(--blue);color:#fff;font-family:'Inter Tight',Arial,sans-serif;font-size:26px;font-weight:700;display:flex;align-items:center;justify-content:center}
.num.dim{background:#8E99A8}
.betc h3{font-size:25px;line-height:1.1;white-space:nowrap}
.gate{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--line)}
.gate:last-child{border-bottom:none}
.gate .t{flex:1}
.source{position:absolute;left:72px;bottom:26px;width:1776px;font-size:24px;color:var(--muted);margin:0;line-height:1.2}
.model{display:flex;align-items:center;gap:10px;flex-wrap:nowrap}
.tile{display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--soft);border-radius:16px;padding:6px 10px;min-width:110px;text-align:center;flex:1}
.tile .e{font-size:30px;line-height:1.1}.tile p{font-size:24px;line-height:1.15;color:var(--ink);font-weight:600}.tile small{display:block;font-size:24px;color:var(--muted);font-weight:400;font-family:'JetBrains Mono','Courier New',monospace}
.tile.cap2{background:#FFF1D6}.tile.res{background:var(--blue)}.tile.res p,.tile.res small{color:#fff}
.op{font-family:'Inter Tight',Arial,sans-serif;font-size:36px;font-weight:700;color:var(--muted)}
.emo{font-size:30px;margin-right:6px}
@keyframes up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.row>.fw,.row>.card,.row>.sticky{animation:up .45s ease both}.row>:nth-child(2){animation-delay:.08s}.row>:nth-child(3){animation-delay:.16s}.row>:nth-child(4){animation-delay:.24s}.row>:nth-child(5){animation-delay:.32s}
"""

CURSOR = '<svg width="30" height="34" viewBox="0 0 30 34" aria-hidden="true"><path d="M3 2l22 13-10 2-5 10z" fill="#FF5C8A" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
def cursor(x, y, name='Subham'):
    return f'<div class="cursor" style="left:{x}px;top:{y}px">{CURSOR}<span>{name}</span></div>'

def t(x, y, s, size=24, fill=INK, w=400, anchor='start', font=F):
    return f'<text x="{x:.0f}" y="{y:.0f}" font-size="{size}" font-family="{font}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}">{s}</text>'

# ---------------------------------------------------------------- slide 1
def leaks(w=900, h=330):
    """Where 2025 lost the people it already paid to find."""
    st = [('👀 Found', 3625), ('📝 Registered', 2800), ('✅ Confirmed', 2500), ('🎟️ Came', 1925)]
    lk = [('−825', 'never registered', 'Bet 4'), ('−300', 'dropped after reg.', 'Bet 4'), ('−575', 'no-shows', 'Bet 1')]
    top, bot = 96, h - 48; Y = lambda v: bot - (bot - top) * v / 3625
    bw, x0, step = 140, 30, 200
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="2025: found 3,625 people, 2,800 registered, 2,500 confirmed, 1,925 came plus 125 walk-ins. Lost 825, 300 and 575 along the way.">',
           '<defs><pattern id="hz" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#FDE8E6"/><line x1="0" y1="0" x2="0" y2="12" stroke="#F2A39B" stroke-width="5"/></pattern></defs>']
    out.append(f'<line x1="20" x2="{w - 10}" y1="{bot}" y2="{bot}" stroke="#D5DCE8" stroke-width="2"/>')
    for i, (lab, v) in enumerate(st):
        x = x0 + i * step
        out.append(f'<rect x="{x}" y="{Y(v):.0f}" width="{bw}" height="{bot - Y(v):.0f}" rx="10" fill="{BLUE if i == 3 else (BLUE3 if i == 0 else BLUE2)}"/>')
        out.append(t(x + bw / 2, Y(v) + 40, f'{v:,}', 30, '#fff' if i else NAVY, 700, 'middle', FT))
        out.append(t(x + bw / 2, bot + 36, lab, 24, INK, 600, 'middle'))
        if i:
            pv = st[i - 1][1]; a, why, bet = lk[i - 1]
            out.append(f'<rect x="{x}" y="{Y(pv):.0f}" width="{bw}" height="{Y(v) - Y(pv):.0f}" rx="10" fill="url(#hz)" stroke="{RED}" stroke-width="2" stroke-dasharray="6 5"/>')
            ly = Y(pv) - 62
            out.append(t(x + bw / 2, ly, a, 30, RED, 700, 'middle', FT))
            out.append(t(x + bw / 2, ly + 30, why, 24, RED, 500, 'middle'))
    # walk-ins chip
    xw = x0 + 3 * step + bw + 22
    out.append(f'<rect x="{xw}" y="{Y(2050):.0f}" width="88" height="{Y(1925) - Y(2050):.0f}" rx="6" fill="{GREY}"/>')
    out.append(t(xw + 44, Y(2050) - 44, '+125', 26, INK, 700, 'middle', FT)); out.append(t(xw + 44, Y(2050) - 16, 'walk-in', 24, MUTED, 400, 'middle'))
    out.append(t(xw + 44, bot + 36, '= 2,050', 24, INK, 700, 'middle'))
    out.append('</svg>'); return ''.join(out)

def scenarios(w=350, h=330):
    rows = [('2025', 2050, GREY, '₹134'), ('Base', 2630, BLUE2, '₹102'), ('Stretch', 3500, BLUE, '₹86')]
    top, bot, maxv = 56, h - 84, 3600; Y = lambda v: bot - (bot - top) * v / maxv
    bw, gap = 86, 26; x0 = 18
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="Verified attendees: 2,050 in 2025, 2,630 base, 3,500 stretch; cost per attendee 134, 102 and 86 rupees">']
    gy = Y(2200)
    for i, (lab, v, c, cpa) in enumerate(rows):
        x = x0 + i * (bw + gap)
        out.append(f'<rect x="{x}" y="{Y(v):.0f}" width="{bw}" height="{bot - Y(v):.0f}" rx="10" fill="{c}"/>')
        out.append(t(x + bw / 2, bot - 18, f'{v:,}', 24, INK if i == 0 else '#fff', 700, 'middle', FT))
        out.append(t(x + bw / 2, bot + 34, lab, 24, INK, 600, 'middle'))
        out.append(t(x + bw / 2, bot + 66, cpa, 24, MUTED, 400, 'middle'))
    out.append(f'<line x1="10" x2="{w - 6}" y1="{gy:.0f}" y2="{gy:.0f}" stroke="{RED}" stroke-width="3" stroke-dasharray="8 6"/>')
    out.append(f'<line x1="{x0}" x2="{x0 + 40}" y1="18" y2="18" stroke="{RED}" stroke-width="3" stroke-dasharray="8 6"/>' + t(x0 + 52, 26, '2025 goal 2,200', 24, RED, 600))
    out.append('</svg>'); return ''.join(out)

slide1 = f"""<section id="aim">
<div class="top"><p class="frame"><span class="sq"></span>01 · Diagnose → Target</p><p class="who">Subham · IIT (BHU) Varanasi</p></div>
<h2>We weren’t short of reach. <em>We lost people we’d already found.</em></h2>
<p class="sub">2025 missed by 150 but lost 1,700 people it had already found. <b style="color:#0D1117">Commit 2,630 · aim 3,500 · same ₹3 L.</b></p>
<div class="row">
<div class="fw" style="flex:none;width:960px"><p class="fl">Frame · Leak map, 2025</p><div class="card sel"><h3>Fix leaks before buying more reach</h3>{leaks()}</div></div>
<div class="fw" style="flex:none;width:400px"><p class="fl">Frame · Target</p><div class="card"><h3>Attendees, same ₹3 L</h3>{scenarios()}</div></div>
<div class="fw" style="flex:1"><p class="fl">Frame · North star</p><div class="card" style="gap:14px"><h3>🎯 Cost per verified attendee</h3><p class="big" style="font-size:50px;white-space:nowrap">₹134 → ₹86</p><p>2025 → stretch plan</p>
<p class="cap" style="margin-top:10px">Not sign-ups.<br>Not reach.</p></div></div>
</div>
<div class="fw"><p class="fl">Frame · The quant model, built per channel from 2025 data</p><div class="card" style="padding:14px 20px"><div class="model">
<div class="tile"><span class="e">💸</span><p>Spend</p><small>per channel</small></div><span class="op">×</span>
<div class="tile"><span class="e">👀</span><p>People per ₹</p><small>−20%/doubling</small></div><span class="op">×</span>
<div class="tile"><span class="e">📝</span><p>Register</p><small>71–90%</small></div><span class="op">×</span>
<div class="tile"><span class="e">📩</span><p>Confirm</p><small>83–93%</small></div><span class="op">×</span>
<div class="tile"><span class="e">🎟️</span><p>Show up</p><small>59–92%</small></div><span class="op">+</span>
<div class="tile cap2"><span class="e">🏫</span><p>Colleges</p><small>×30, cap 40</small></div><span class="op">+</span>
<div class="tile"><span class="e">👯</span><p>Referrals</p><small>+ walk-ins</small></div><span class="op">=</span>
<div class="tile res"><span class="e">✅</span><p>2,630</p><small>replays 2,050</small></div>
</div></div></div>
<div class="row">
<div class="sticky sy"><h4>🏙️ Why Mumbai</h4><p>8.5 L students · 800+ colleges</p></div>
<div class="sticky spk"><h4>📅 Move the date</h4><p>Mid-April exams → late Jan–Feb</p></div>
<div class="sticky sgr"><h4>🛡️ Worst case</h4><p>One assumption fails → 2,330</p></div>
<div class="sticky sbl"><h4>🔍 First check</h4><p>How many colleges in 2025?</p></div>
</div>
{cursor(1560, 620)}
<p class="source">Data: 2025 attendee dataset. Context: Careers360, Wikipedia, MU circulars. Candidate submission, not a RISA document.</p>
<aside>Start with the diagnosis, not the target. In 2025 the fest found 3,625 people and lost 1,700 of them before the gate: 825 never registered, 300 cancelled or sat on the waitlist, 575 confirmed but didn’t come. Missing the goal by 150 was a conversion and show-up problem, not a reach problem. So the north star is cost per verified attendee, which fell from ₹134 to ₹86 in the stretch plan. Target: 3,500 stretch, 2,630 base, same ₹3 lakh. The model replays 2025 exactly, and the worst single assumption failing still gives about 2,330. Date: MU exams ran to mid-April in 2025, and February 2026 exams moved because of elections, so aim for late January to early February. The model strip shows how the number is built, per channel: spend, times people found per rupee (each doubling of spend makes people 20% more expensive), times register, confirm and show-up rates from 2025 data. Colleges are added separately, capped by coordinator bandwidth, then referrals and walk-ins. I commit to 2,630 and aim for 3,500. The first number I’d verify is how many colleges were active in 2025.</aside>
</section>"""

# ---------------------------------------------------------------- slide 2
def waterfall(w=980, h=330):
    steps = [('2025', 2050, 'total'), ('Paid', -326, 'neg'), ('Colleges', 357, 'pos'), ('Referrals', 278, 'pos'), ('Recovery', 161, 'pos'), ('Show-up', 120, 'pos'), ('Mix', -12, 'neg'), ('Base', 2628, 'total')]
    top, bot, lo0, maxv = 40, h - 46, 1600, 2800
    Y = lambda v: bot - (bot - top) * (v - lo0) / (maxv - lo0)
    n = len(steps); bw = 88; gap = (w - 60 - n * bw) / (n - 1)
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="Waterfall from 2,050 to 2,628 attendees: cut paid −326, colleges +357, referrals +278, recovery +161, show-up +120, mix −12. Axis starts at 1,600.">']
    for v in (1600, 2000, 2400, 2800):
        out.append(f'<line x1="56" x2="{w}" y1="{Y(v):.0f}" y2="{Y(v):.0f}" stroke="#E6EAF2" stroke-width="1.5"/>' + t(48, Y(v) + 8, f'{v / 1000:g}k', 24, MUTED, 400, 'end'))
    run = 0
    for i, (lab, v, k) in enumerate(steps):
        x = 64 + i * (bw + gap)
        if k == 'total': y0, y1, c = lo0, v, (GREY if i == 0 else NAVY); run = v
        else: y0, y1 = (run, run + v) if v > 0 else (run + v, run); c = BLUE if v > 0 else RED; run += v
        a, b = min(y0, y1), max(y0, y1)
        out.append(f'<rect x="{x:.0f}" y="{Y(b):.0f}" width="{bw}" height="{max(4, Y(a) - Y(b)):.0f}" rx="8" fill="{c}"/>')
        lbl = f'{v:,}' if k == 'total' else (f'+{v}' if v > 0 else f'−{-v}')
        out.append(t(x + bw / 2, Y(b) - 12, lbl, 26, c if k != 'total' else INK, 700, 'middle', FT))
        out.append(t(x + bw / 2, bot + 34, lab, 24, INK, 500, 'middle'))
    out.append('</svg>'); return ''.join(out)

def loop(w=660, h=330):
    """The flywheel on an ellipse: Pass -> invite 3 -> College Cup -> committees push -> more Passes."""
    import math
    cx, cy, RX, RY = w / 2, h / 2, 228, 118
    nodes = [('🎟️ Book a', 'squad Pass', -90), ('👯 Invite 3', 'friends', 0), ('🏆 College Cup', 'points', 90), ('📣 Committee', 'pushes more', 180)]
    P = lambda deg: (cx + RX * math.cos(math.radians(deg)), cy + RY * math.sin(math.radians(deg)))
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="Growth loop: book a squad pass, invite three friends, earn College Cup points, committees push more students, who book passes">',
           f'<defs><marker id="ar" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{BLUE}"/></marker></defs>']
    for i in range(4):
        a, b = nodes[i][2] + 30, nodes[i][2] + 60
        (x1, y1), (x2, y2) = P(a), P(b)
        out.append(f'<path d="M{x1:.0f},{y1:.0f} A{RX},{RY} 0 0 1 {x2:.0f},{y2:.0f}" fill="none" stroke="{BLUE}" stroke-width="4" marker-end="url(#ar)"/>')
    for l1, l2, ang in nodes:
        x, y = P(ang); bw2 = 200
        out.append(f'<rect x="{x - bw2 / 2:.0f}" y="{y - 36:.0f}" width="{bw2}" height="72" rx="16" fill="#fff" stroke="{BLUE}" stroke-width="2.5"/>')
        out.append(t(x, y - 5, l1, 24, INK, 700, 'middle')); out.append(t(x, y + 24, l2, 24, MUTED, 400, 'middle'))
    out.append(t(cx, cy - 18, '🔄', 34, BLUE, 700, 'middle')); out.append(t(cx, cy + 14, 'Each attendee', 24, BLUE, 700, 'middle')); out.append(t(cx, cy + 42, 'recruits the next', 24, BLUE, 700, 'middle'))
    out.append('</svg>'); return ''.join(out)

BETS = [('1', '🎟️ Commitment Pass', 'Book a squad slot + nudges', 'Plugs no-shows', '+120', '₹125 per extra'),
        ('2', '🏆 College Cup', '30 colleges, ranked on turnout', 'Loop: groups', '+357', '₹120 per extra'),
        ('3', '👯 Squad referrals', 'Bring 3 friends → fast lane', 'Loop: friends', '+278', '₹58 per extra'),
        ('4', '🔁 Lead recovery', 'Win back 1,125 lost leads', 'Plugs drop-offs', '+161', '₹75 per extra'),
        ('5', '💸 Pay per attendee', 'Pay only for check-ins', 'Funds bets 1–4', '−326', 'frees ₹92k')]
def bet_card(r, n, d, tag, a, cpa):
    neg = a.startswith('−')
    return f"""<div class="card betc{' sel' if r == '1' else ''}"><div class="hd"><span class="num{' dim' if neg else ''}">{r}</span><h3>{n}</h3></div>
<p>{d}</p><p><span class="pill {'pk' if neg else 'pb'}">{tag}</span></p>
<div style="margin-top:auto"><p class="big" style="font-size:46px;color:{RED if neg else BLUE}">{a}</p><p class="cap">{cpa}</p></div></div>"""

slide2 = f"""<section id="bets">
<div class="top"><p class="frame"><span class="sq"></span>02 · Bets</p><p class="who">Subham</p></div>
<h2>Plug two leaks, build two loops, <em>fund it by cutting paid</em></h2>
<p class="sub">Paid + creators: 55% of spend, 25% of attendees. Moved money buys attendees at ₹58–125, not ₹282.</p>
<div class="row" style="gap:16px">{''.join(bet_card(*b) for b in BETS)}</div>
<div class="row">
<div class="fw" style="flex:none;width:1040px"><p class="fl">Frame · How base adds up (attendees)</p><div class="card">{waterfall()}</div></div>
<div class="fw" style="flex:1"><p class="fl">Frame · The flywheel (bets 1–3)</p><div class="card" style="align-items:center;justify-content:center">{loop()}</div></div>
</div>
{cursor(250, 690)}
<p class="source">Ranked by ICE, then ₹ per extra attendee. Rejected: star headliner, train ads, SMS blasts. Stretch 3,500 = bigger lifts, same bets.</p>
<aside>Every bet maps to the diagnosis. Bet 1 turns registration into booking a timed squad slot, a small public commitment, plus WhatsApp nudges; it attacks the 575 no-shows, and the slots also manage crowds. Bet 4 wins back the 825 who never registered and the 300 who cancelled or sat on the waitlist. Bets 2 and 3 are loops, not campaigns: a squad pass needs friends, friends earn College Cup points, and committees push their colleges to climb the table, so each attendee recruits the next. Bet 5 pays for it: paid and creators move to pay-per-verified-attendee, freeing ₹92k. Each rupee moved loses an attendee at about ₹282 and buys one at ₹58–125. The flywheel also carries into next year: this year’s squads and committees are next edition’s seed list.</aside>
</section>"""

# ---------------------------------------------------------------- slide 3
def timeline(w=1724, h=318):
    lanes = [('🏆 College Cup', [(0, 4, 'Wave 1 · 15 colleges'), (4, 9, 'Wave 2 · +15 if gate passes')], BLUE),
             ('🎟️ Commitment Pass', [(1, 10, 'Passes live · 70/30 reminder holdout')], NAVY),
             ('👯 Squad referrals', [(2, 10, 'Invite links + fast lane')], BLUE2),
             ('🔁 Lead recovery', [(1, 9, 'Weekly win-back, capped')], '#9DB4E8'),
             ('💸 Paid per attendee', [(3, 9, 'Retarget only')], GREY)]
    gates = [(3, 'referrals, paid'), (5, 'colleges: wave 2?'), (9.6, 'pass lift')]
    l, r, top = 290, w - 30, 52
    X = lambda wk: l + (r - l) * wk / 11; lh = 38
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="10-week plan: five lanes with gates at week 3, week 5 and three days before the fest">']
    for wk in range(12):
        out.append(f'<line x1="{X(wk):.0f}" x2="{X(wk):.0f}" y1="{top}" y2="{h - 4}" stroke="#EEF1F6" stroke-width="1.5"/>')
        if wk < 11: out.append(t(X(wk + .5), 30, f'Wk {wk + 1}' if wk < 10 else '🎉 Fest', 24, RED if wk == 10 else MUTED, 600 if wk == 10 else 400, 'middle'))
    out.append(f'<rect x="{X(10):.0f}" y="{top}" width="{X(11) - X(10):.0f}" height="{h - top - 4}" fill="#FDE8E6" rx="8"/>')
    for i, (name, bars, c) in enumerate(lanes):
        y = top + 12 + i * (lh + 6)
        out.append(t(0, y + 28, name, 24, INK, 600))
        for a, b, lab in bars:
            out.append(f'<rect x="{X(a) + 3:.0f}" y="{y}" width="{X(b) - X(a) - 6:.0f}" height="{lh}" rx="10" fill="{c}"/>')
            out.append(t(X(a) + 16, y + 28, lab, 24, '#fff' if c in (BLUE, NAVY) else INK, 500))
    gy = top + 12 + 5 * (lh + 6) + 30
    out.append(t(0, gy, '⚖️ Decide', 24, AMBER, 700))
    for wk, what in gates:
        x = X(wk); out.append(f'<line x1="{x:.0f}" x2="{x:.0f}" y1="{top}" y2="{gy - 26}" stroke="{AMBER}" stroke-width="3" stroke-dasharray="7 5"/>')
        out.append(f'<path d="M{x:.0f},{top - 14} l13,13 l-13,13 l-13,-13 z" fill="{AMBER}"/>')
        out.append(t(x, gy, '◆ ' + what, 24, AMBER, 600, 'end' if wk > 9 else 'middle'))
    out.append('</svg>'); return ''.join(out)

def ramp(w=500, h=250):
    c04 = [3, 10, 16, 19, 20, 20, 39, 58, 77, 95, 100]; c02 = [18, 35, 53, 69, 75, 81, 86, 92, 98, 100, 100]
    l, r, tp, b = 86, w - 14, 20, h - 46
    X = lambda i: l + (r - l) * i / 10; Y = lambda v: b - (b - tp) * v / 100
    out = [f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-label="Share of final registrations by week: Paid Social 53% by week 3, College Partnerships 16%">']
    for v in (0, 50, 100):
        out.append(f'<line x1="{l}" x2="{r}" y1="{Y(v):.0f}" y2="{Y(v):.0f}" stroke="#E6EAF2" stroke-width="1.5"/>' + t(l - 10, Y(v) + 8, f'{v}%', 24, MUTED, 400, 'end'))
    for i in (0, 4, 10):
        out.append(t(X(i), b + 34, f'wk {i + 1}', 24, MUTED, 400, 'end' if i == 10 else 'middle'))
    out.append(f'<rect x="{X(2) - 16:.0f}" y="{tp}" width="32" height="{b - tp}" fill="#FFF1D6" rx="6"/>')
    for ser, c in ((c02, ORANGE), (c04, BLUE)):
        out.append(f'<path d="M' + ' L'.join(f'{X(i):.0f},{Y(v):.0f}' for i, v in enumerate(ser)) + f'" fill="none" stroke="{c}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>')
    out.append(f'<circle cx="{X(2):.0f}" cy="{Y(53):.0f}" r="8" fill="{ORANGE}"/><circle cx="{X(2):.0f}" cy="{Y(16):.0f}" r="8" fill="{BLUE}"/>')
    out.append(t(l + 8, Y(86), 'Paid 53% by wk 3', 24, '#C2541B', 700, 'start', FT))
    out.append(t(X(2) + 22, Y(16) + 30, 'Colleges 16%', 24, BLUE, 700, 'start', FT))
    out.append('</svg>'); return ''.join(out)

GATES = [('🎟️ Pass', 'activation lift', '≥ 6 pts', '≤ 0'), ('🏆 Colleges', 'wk-5 pace', '≥ 1.0×', '< 0.6×'),
         ('👯 Referrals', 'k, wk 3', '≥ 0.15', '< 0.05'), ('🔁 Recovery', 'regs / 100 leads', '≥ 4', '< 2'), ('💸 Paid', '₹ per attendee', '≤ ₹150', '> ₹250')]
gate_html = ''.join(f'<div class="gate"><div class="t"><p><b style="color:#0D1117">{n}</b> <span style="color:#5D6775">· {m}</span></p></div><span class="pill pg">▲ {s}</span><span class="pill pr">✕ {x}</span></div>' for n, m, s, x in GATES)

slide3 = f"""<section id="signals">
<div class="top"><p class="frame"><span class="sq"></span>03 · Signals</p><p class="who">Subham</p></div>
<h2>Know by week 3, act by week 5, <em>judged on the right curve</em></h2>
<div class="fw"><p class="fl">Frame · 10-week plan · ◆ = decision gate</p><div class="card sel" style="padding:16px 24px">{timeline()}</div></div>
<div class="row">
<div class="fw" style="flex:none;width:548px"><p class="fl">Frame · Don’t judge too early</p><div class="card">{ramp()}<p class="cap">Wk 3 says cut colleges. They won.</p></div></div>
<div class="fw" style="flex:none;width:640px"><p class="fl">Frame · Scale ▲ / stop ✕ · between = change</p><div class="card" style="gap:0;padding:14px 24px">{gate_html}</div></div>
<div class="fw" style="flex:1"><p class="fl">Frame · Pre-mortem</p>
<div class="sticky spk" style="flex:none"><h4>🏫 Colleges stall</h4><p>&lt; 6 regs/college by wk 5 → move ₹</p></div>
<div class="sticky sy" style="flex:none;margin-top:8px"><h4>📵 Nudges annoy</h4><p>Opt-out &gt; 3% → cut to 2 reminders</p></div>
<div class="sticky sbl" style="flex:none;margin-top:8px"><h4>📚 Exam clash</h4><p>Fails MU check → move before launch</p></div></div>
</div>
{cursor(1640, 470)}
<p class="source">Gates use 2025 ramp curves and 14-day cohorts. Holdout detects ≥ 4.6 pts. Forecast back-test: 3.9% error vs 17% straight-line.</p>
<aside>The plan runs ten weeks with three decision gates. At week 3 I read referral k-factor and paid cost per attendee. At week 5 I read College Cup wave 1 against last year’s ramp curve, because at week 3 a snapshot would have cut colleges, which finished as the best channel. Three days before the fest I read the Commitment Pass lift against a 70/30 holdout, which can detect 4.6 points or more. Every bet has one scale rule and one stop rule agreed up front; anything in between changes the bet. The pre-mortem names the three most likely failures and the tripwire for each, so the team knows the response before it happens. The Growth Center applies these rules to each reading and creates the task.</aside>
</section>"""

(D / 'deck.css').write_text(CSS)
(D / 'slides' / 'aim.html').write_text(slide1)
(D / 'slides' / 'bets.html').write_text(slide2)
(D / 'slides' / 'signals.html').write_text(slide3)
print('ok')
