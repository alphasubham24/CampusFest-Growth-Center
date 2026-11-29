from model2 import *
def tot(alloc, n, k, ru, wr, rk, replay=False): return run(alloc, n, k, ru, wr, rk, 'x', replay=replay)
for case, P in [('base', BASE), ('stretch', STRETCH)]:
    cur = dict(HIST['alloc']); n = 15; k = 0; ru = 0; rk = 0; wr = 125 / 1925; replay = True
    prev = tot(cur, n, k, ru, wr, rk, replay); steps = []
    def step(name):
        global prev
        t = tot(cur, n, k, ru, wr, rk, replay); steps.append((name, t['total'] - prev['total'], t['spend'] - prev['spend'])); prev = t
    cur['C02'] = P['alloc']['C02']; cur['C03'] = P['alloc']['C03']; step('B5 Paid/Creator -> performance')
    n = P['n_colleges']; replay = False; cur['C01'] = P['alloc']['C01']; step('B2 College Club Alliance')
    cur['C05'] = P['alloc']['C05']; rk = P['referral_k']; step('B3 Squad Referral Loop')
    cur['C06'] = P['alloc']['C06']; cur['C07'] = P['alloc']['C07']; ru = P['reg_uplift']; step('B4 Intent + recovery')
    cur['SHOWUP'] = P['alloc']['SHOWUP']; k = P['k_show']; step('B1 Show-Up Engine')
    wr = P['walkin_ratio']; step('Walk-in rate')
    print(case, prev['total'], prev['spend'])
    for s_ in steps: print('  %-32s %+5d  %+8d' % s_)
