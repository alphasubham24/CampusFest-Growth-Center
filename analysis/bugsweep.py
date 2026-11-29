"""Click every non-destructive button in every view at desktop and phone size; report page errors and oddities."""
import asyncio, sys
sys.path.insert(0,'.')
from uitest import main
VIEWS=[('home',None),('campaigns','calls'),('campaigns','table'),('plan','bets'),('plan','experiments'),('plan','sim'),('tasks','board'),('tasks','setup'),('data',None)]
SKIP=['Clear','Delete','Remove','Undo','Reset','Import','danger','✕','Clear demo','Got it','Run evaluation']
async def t(pg):
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    for vw in [(1440,900),(390,844)]:
        await pg.set_viewport_size({'width':vw[0],'height':vw[1]})
        for d in ['2025-02-15','2025-04-11','2025-04-20']:
            await pg.evaluate(f"App.setAsOf('{d}')"); await pg.wait_for_timeout(250)
            for tab,sub in VIEWS:
                await pg.evaluate(f"App.go('{tab}'{','+repr(sub) if sub else ''})"); await pg.wait_for_timeout(250)
                txt = await pg.evaluate("document.getElementById('main').innerText")
                for bad in ['undefined','NaN','null','Something went wrong','[object']:
                    if bad in txt: print('TEXT', vw[0], d, tab, sub, bad, txt[max(0,txt.find(bad)-60):txt.find(bad)+30].replace('\n',' | '))
                ov = await pg.evaluate("document.documentElement.scrollWidth - innerWidth")
                if ov>2: print('HSCROLL', vw[0], d, tab, sub, ov)
        # click buttons in each view at final date
        for tab,sub in VIEWS:
            await pg.evaluate(f"App.go('{tab}'{','+repr(sub) if sub else ''})"); await pg.wait_for_timeout(250)
            n = await pg.evaluate("document.querySelectorAll('#main button').length")
            for i in range(min(n,40)):
                await pg.evaluate(f"App.go('{tab}'{','+repr(sub) if sub else ''})"); await pg.wait_for_timeout(120)
                info = await pg.evaluate(f"(()=>{{const b=document.querySelectorAll('#main button')[{i}]; if(!b) return null; return [b.textContent.trim().slice(0,30), b.className, b.disabled, b.offsetParent!==null]}})()")
                if not info or info[2] or not info[3] or any(s in (info[0]+info[1]) for s in SKIP): continue
                try:
                    await pg.evaluate(f"document.querySelectorAll('#main button')[{i}].click()"); await pg.wait_for_timeout(200)
                except Exception as e: print('CLICKERR', tab, sub, info[0], e)
                # close any modal
                await pg.evaluate("document.getElementById('modalBg').classList.remove('on')")
                if await pg.evaluate("document.getElementById('shell').classList.contains('with-ai')"):
                    await pg.evaluate("Copilot.open(false)")
            print('clicked', vw[0], tab, sub, n)
    print('PAGE ERRORS', errs)
asyncio.run(main(t))
