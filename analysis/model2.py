"""Growth model v2 for the CampusFest Mumbai attendee target.
Changes from v1:
- College Partnerships (C04) is capacity-bound: attendees = colleges signed x registrations per college x register->attend,
  with colleges capped by coordinator bandwidth, instead of spend-elastic.
- Budgets reported as increments vs 2025 per bet; referral rewards and reminder messaging costed explicitly.
- Sensitivity includes the new key assumption (colleges covered in 2025 -> yield per college).
Every other channel keeps the v1 per-channel model built from observed 2025 rates.
"""
import json

H = {  # 2025 actuals from the dataset (deduped, external only): name, spend, identified, registrations, verified visitors
    'C01': ('Campus Ambassadors', 42000, 600, 520, 390), 'C02': ('Paid Social', 93000, 960, 680, 340),
    'C03': ('Creator Partners', 59000, 490, 350, 175), 'C04': ('College Partnerships', 31000, 500, 450, 385),
    'C05': ('Student Referrals', 19000, 410, 350, 275), 'C06': ('Organic Search', 14000, 290, 250, 195),
    'C07': ('Community Groups', 16000, 250, 200, 165)}
BETA = 0.263                      # +20% cost per identified person per doubling of spend (assumption)
COLLEGES_2025 = 15                # ASSUMPTION: colleges covered by College Partnerships in 2025 (no college field in data)
COST_PER_COLLEGE = 2200           # 2025: 31,000 / 15 = 2,067; +6% for Mumbai (assumption)
WAVE2_YIELD_FACTOR = 0.8          # later waves are farther / less engaged colleges (assumption)
BANDWIDTH_CAP = 40                # 4 coordinators x 10 colleges each (assumption)

def college_alliance(n_colleges, k_show, colleges_2025=COLLEGES_2025, wave_factor=WAVE2_YIELD_FACTOR, cost=COST_PER_COLLEGE):
    n = min(n_colleges, BANDWIDTH_CAP)
    _, s0, p0, r0, v0 = H['C04']
    y = r0 / colleges_2025                          # registrations per college observed in 2025
    regs = min(n, 10) * y + max(0, n - 10) * y * wave_factor
    show0 = v0 / r0; show = show0 + k_show * (0.90 - show0)
    return dict(c='C04', name='College Partnerships', spend=round(n * cost), colleges=n, yield_per_college=round(y, 1),
                people=round(regs / (r0 / p0)), reg_rate=round(r0 / p0, 3), show=round(show, 3), regs=round(regs), vis=round(regs * show),
                cpv=round(n * cost / (regs * show)))

def run(alloc, n_colleges, k_show, reg_uplift, walkin_ratio, referral_k, label, colleges_2025=COLLEGES_2025, beta=BETA, replay=False):
    rows = []; tot = dict(spend=0, people=0, regs=0, vis=0)
    for c, (n, s0, p0, r0, v0) in H.items():
        if c == 'C04':
            r = college_alliance(n_colleges, k_show, colleges_2025, 1.0, H['C04'][1] / colleges_2025) if replay else college_alliance(n_colleges, k_show, colleges_2025)
        else:
            S = alloc[c]; cpi = s0 / p0 * max(1, S / s0) ** beta; people = S / cpi
            reg = min(0.95, r0 / p0 + reg_uplift); show0 = v0 / r0; show = show0 + k_show * (0.90 - show0)
            regs = people * reg; vis = regs * show
            r = dict(c=c, name=n, spend=S, cpi=round(cpi), people=round(people), reg_rate=round(reg, 3), show=round(show, 3), regs=round(regs), vis=round(vis), cpv=round(S / vis) if vis else 0)
        rows.append(r)
        for k in tot: tot[k] += r['spend' if k == 'spend' else ('people' if k == 'people' else k)]
    tot['spend'] += alloc['SHOWUP']
    ref = tot['vis'] * referral_k; walk = (tot['vis'] + ref) * walkin_ratio; total = tot['vis'] + ref + walk
    return dict(label=label, rows=rows, campaign_vis=round(tot['vis']), referral_vis=round(ref), walkins=round(walk), total=round(total),
                spend=round(tot['spend']), people=round(tot['people']), regs=round(tot['regs']), blended_cpv=round(tot['spend'] / total))

BASE = dict(alloc={'C01': 50000, 'C02': 45000, 'C03': 15000, 'C05': 35000, 'C06': 22000, 'C07': 20000, 'SHOWUP': 15000}, n_colleges=30, k_show=.25, reg_uplift=.02, walkin_ratio=.06, referral_k=.05)
STRETCH = dict(alloc={'C01': 50000, 'C02': 45000, 'C03': 15000, 'C05': 45000, 'C06': 22000, 'C07': 20000, 'SHOWUP': 15000}, n_colleges=40, k_show=.45, reg_uplift=.05, walkin_ratio=.08, referral_k=.15)
HIST = dict(alloc={**{c: H[c][1] for c in H}, 'SHOWUP': 0}, n_colleges=15, k_show=0, reg_uplift=0, walkin_ratio=125 / 1925, referral_k=0)

if __name__ == '__main__':
    out = {}
    for lab, P in [('2025 replay', HIST), ('Base', BASE), ('Stretch', STRETCH)]:
        m = run(P['alloc'], P['n_colleges'], P['k_show'], P['reg_uplift'], P['walkin_ratio'], P['referral_k'], lab, replay=(P is HIST)); out[lab] = m
        print(lab, {k: v for k, v in m.items() if k != 'rows'})
        for r in m['rows']: print('   ', r)
    b = BASE
    print('\nSensitivity (base):')
    for lab, kw in [('show-up engine zero effect', dict(k_show=0)), ('no referral loop', dict(referral_k=0)), ('steeper saturation beta=0.5', dict(beta=0.5)),
                    ('2025 covered 20 colleges, not 15 (lower yield)', dict(colleges_2025=20)), ('2025 covered 25 colleges', dict(colleges_2025=25))]:
        P = dict(b); extra = {}
        for k, v in kw.items():
            if k in P: P[k] = v
            else: extra[k] = v
        m = run(P['alloc'], P['n_colleges'], P['k_show'], P['reg_uplift'], P['walkin_ratio'], P['referral_k'], lab, **extra)
        print(f'  {lab}: {m["total"]}')
    json.dump(out, open('model2.json', 'w'), indent=1)
