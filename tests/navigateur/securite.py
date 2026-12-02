import asyncio, json, time
from playwright.async_api import async_playwright
URL='http://localhost:8766/index.html'
res=[]
def ok(n,c,i=''): res.append((n,bool(c),i))
def safe(n, fn):
    try:
        c, i = fn(); ok(n, c, i)
    except Exception as e: ok(n, False, 'plantage du contrôle : '+repr(e)[:120])
EVIL = {
  "version":1,
  "settingsUpdatedAt": 9999999999999,
  "profile":{"domains":[
     {"id":"x\" onmouseover=\"window.p1=1","name":"<img src=x onerror=window.p2=1>","weight":"9999","color":"red;background:url(https://evil.example/leak)","keywords":"pas un tableau"},
     {"id":"etudes","name":"Études","weight":80,"color":"#7c5cff","keywords":["cnam", {"a":1}, "x"*5000]}
  ]},
  "tasks":[
     {"id":"a1","title":"<svg/onload=window.p3=1>","raw":"x","due":"2026-12-03\"><script>window.p4=1</script>","time":"25:99","durationMin":-5,"domainId":"etudes","createdAt":1,"updatedAt":2},
     {"id":"__proto__","title":"proto","updatedAt":3},
     {"id":"a2","title":"ok","__proto__":{"polluted":True},"constructor":{"prototype":{"polluted2":True}},"updatedAt":4,"recur":{"freq":"<b>","wd":"1;alert(1)"}},
     {"id":"a3","title":"A"*200000,"updatedAt":5,"manualQuadrant":"1 onclick=alert(1)","durationMin":1e12},
     "chaine", None, 42
  ]
}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1280,'height':900}, locale='fr-FR')
        pg=await ctx.new_page(); errs=[]; reqs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: reqs.append(r.url) if 'evil' in r.url else None)
        pg.on('console', lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
        await pg.goto(URL)
        # 1) import piégé
        open('/tmp/evil.json','w').write(json.dumps(EVIL))
        await pg.click('.tab[data-view=settings]')
        await pg.set_input_files('#importJson','/tmp/evil.json'); await pg.wait_for_timeout(400)
        for v in ['now','matrix','list','settings']:
            await pg.click(f'.tab[data-view={v}]'); await pg.wait_for_timeout(150)
            await pg.mouse.move(300,300); await pg.mouse.move(600,500)
        pw=await pg.evaluate("[window.p1,window.p2,window.p3,window.p4].filter(Boolean).length")
        ok('Import piégé : aucun script exécuté', pw==0, pw)
        ok('Import piégé : aucune requête vers un site tiers (CSS)', not reqs, reqs)
        ok('Pas de pollution de prototype', not await pg.evaluate("({}).polluted || ({}).polluted2"))
        st=await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1'))")
        safe('Import : couleurs assainies', lambda: (all(__import__('re').match(r'^#[0-9a-fA-F]{6}$', d['color']) for d in st['profile']['domains']), [d['color'] for d in st['profile']['domains']]))
        safe('Import : poids bornés', lambda: (all(0<=d['weight']<=100 for d in st['profile']['domains']), [d['weight'] for d in st['profile']['domains']]))
        safe('Import : dates invalides rejetées', lambda: (all(t.get('due') in (None,) or __import__('re').match(r'^\d{4}-\d{2}-\d{2}$', t['due']) for t in st['tasks']), ''))
        safe('Import : heures invalides rejetées', lambda: (all(t.get('time') in (None,) or __import__('re').match(r'^([01]\d|2[0-3]):[0-5]\d$', t['time']) for t in st['tasks']), ''))
        safe('Import : intitulés tronqués', lambda: (max(len(t.get('title','')) for t in st['tasks'])<=300, ''))
        safe('Import : durées bornées', lambda: (all(1<=t['durationMin']<=1440 for t in st['tasks'] if not t.get('deleted')), [t['durationMin'] for t in st['tasks']]))
        safe('Import : entrées non-objets ignorées', lambda: (all(isinstance(t,dict) for t in st['tasks']), ''))
        # 2) synchro distante piégée (GitHub simulé)
        import base64
        enc=base64.b64encode(json.dumps(EVIL).encode()).decode()
        async def gh(route):
            if route.request.method=='GET': await route.fulfill(status=200, content_type='application/json', body=json.dumps({"sha":"abc","content":enc}))
            else: await route.fulfill(status=200, content_type='application/json', body='{}')
        await pg.route('**/api.github.com/**', gh)
        await pg.evaluate("localStorage.clear()"); await pg.reload()
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({sync:{owner:'o',repo:'r',token:'t'},ai:{}}))")
        await pg.reload(); await pg.wait_for_timeout(800)
        for v in ['now','matrix','list','settings']:
            await pg.click(f'.tab[data-view={v}]'); await pg.wait_for_timeout(120)
        pw=await pg.evaluate("[window.p1,window.p2,window.p3,window.p4].filter(Boolean).length")
        ok('Synchro piégée : aucun script exécuté', pw==0, pw)
        st=await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1'))")
        safe('Synchro piégée : données assainies', lambda: (all(__import__('re').match(r'^#[0-9a-fA-F]{6}$', d['color']) for d in st['profile']['domains']), ''))
        await pg.unroute('**/api.github.com/**')
        await pg.evaluate("localStorage.clear()"); await pg.reload()
        # 3) ReDoS / textes géants
        big = ("réviser le partiel demain à 14h30 (2h) tous les lundis le 5 décembre !! " * 400)
        t0=time.time()
        dur=await pg.evaluate("(s)=>{const t=performance.now(); Core.splitDump(s).forEach(l=>Core.analyze(l)); Core.analyze(s); return performance.now()-t}", big)
        ok('Texte géant (30 000 car.) analysé en < 1 s', dur<1000, f'{dur:.0f} ms')
        evil_re = "a"*50000 + "!"
        dur=await pg.evaluate("(s)=>{const t=performance.now(); Core.analyze(s); Core.splitDump(s); return performance.now()-t}", evil_re)
        ok('Chaîne pathologique (50 000 car.) < 500 ms', dur<500, f'{dur:.0f} ms')
        dur=await pg.evaluate("(s)=>{const t=performance.now(); Core.analyze(s); return performance.now()-t}", "1"*20000+"h")
        ok('Chiffres en rafale < 500 ms', dur<500, f'{dur:.0f} ms')
        # 4) 1000 tâches : rendu fluide
        await pg.evaluate("""()=>{const n=new Date(); const tasks=[]; const ph=['réviser le cours de droit demain','payer la facture le 5','appeler maman','monter la vidéo youtube semaine prochaine','rdv dentiste jeudi à 14h']; for(let i=0;i<1000;i++){const t=Core.analyze(ph[i%5]+' n°'+i,null,n); tasks.push(t);} const s=JSON.parse(localStorage.getItem('cerveau-libre.v1'))||{version:1,profile:{domains:Core.DEFAULT_DOMAINS},settingsUpdatedAt:0}; s.tasks=tasks; localStorage.setItem('cerveau-libre.v1', JSON.stringify(s));}""")
        await pg.reload()
        times={}
        for v in ['now','matrix','list']:
            t0=time.time(); await pg.click(f'.tab[data-view={v}]'); await pg.wait_for_timeout(10); times[v]=await pg.evaluate("(()=>{const t=performance.now(); document.querySelector('.tab.active').click(); return performance.now()-t})()")
        ok('1000 tâches : chaque vue s\'affiche en < 300 ms', all(x<300 for x in times.values()), {k:round(v) for k,v in times.items()})
        ok('Aucune erreur JS', not [e for e in errs if 'Content Security Policy' not in e], errs[:3])
        ok('Aucune violation CSP', not [e for e in errs if 'Content Security Policy' in e], [e for e in errs if 'Content Security Policy' in e][:2])
        await b.close()
    for n,c,i in res: print('✓' if c else '✗', n, '' if c else i)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} OK")
asyncio.run(main())
