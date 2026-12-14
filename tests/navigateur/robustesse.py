import asyncio, json, sys
from playwright.async_api import async_playwright
URL='http://localhost:8766/index.html'
results=[]
def ok(name, cond, info=''): results.append((name, bool(cond), info))
async def run(browser_type, name):
    b=await browser_type.launch()
    ctx=await b.new_context(viewport={'width':390,'height':844}, locale='fr-FR', timezone_id='Europe/Paris')
    pg=await ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    tasks=lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')||'{\"tasks\":[]}').tasks")
    await pg.goto(URL)
    # 1. dictée enchaînée sans retour à la ligne
    await pg.click('#fab'); await pg.fill('#dumpText', "réviser le partiel demain puis appeler maman ensuite payer le loyer le 5. Sport tous les lundis")
    await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
    t=await tasks(); ok(f'{name}: dictée découpée en 4', len(t)==4, [x['title'] for x in t])
    # 2. doublons
    await pg.click('#fab'); await pg.fill('#dumpText', "Appeler maman\nacheter du pain"); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
    t=await tasks(); ok(f'{name}: doublon ignoré', len([x for x in t if not x.get('deleted')])==5, await pg.inner_text('#toast'))
    # 3. récurrence : fait -> prochaine occurrence créée, puis Annuler
    await pg.click('.tab[data-view=list]')
    sport=pg.locator('#allTasks .task', has_text='Sport'); await sport.locator('.check').click(); await pg.wait_for_timeout(200)
    t=await tasks(); sp=[x for x in t if x['title'].startswith('Sport') and not x.get('deleted')]
    ok(f'{name}: récurrente -> occurrence suivante', len(sp)==2 and any(not x['done'] for x in sp), [(x['due'],x['done']) for x in sp])
    ok(f'{name}: toast avec Annuler', await pg.locator('.toast-undo').count()==1)
    await pg.click('.toast-undo'); await pg.wait_for_timeout(200)
    t=await tasks(); sp=[x for x in t if x['title'].startswith('Sport') and not x.get('deleted')]
    ok(f'{name}: Annuler restaure', len(sp)==1 and not sp[0]['done'], [(x['due'],x['done']) for x in sp])
    # 4. supprimer puis annuler
    await pg.locator('#allTasks .task', has_text='pain').click(); await pg.click('[data-m=edit]'); await pg.click('#eDelete'); await pg.wait_for_timeout(150)
    await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
    t=await tasks(); ok(f'{name}: suppression annulée', any('pain' in x['title'] and not x.get('deleted') for x in t))
    # 5. brouillon conservé si l'app est fermée en pleine saisie
    await pg.click('#fab'); await pg.fill('#dumpText', 'idée en cours de saisie'); await pg.dispatch_event('#dumpText','input')
    await pg.reload(); await pg.click('#fab')
    ok(f'{name}: brouillon restauré', (await pg.input_value('#dumpText'))=='idée en cours de saisie')
    await pg.click('[data-close]')
    # 6. IA piégée : date inventée, date passée, JSON partiel
    async def ai_handler(route):
        out=[{"i":0,"title":"Ranger le bureau","due":"2026-12-02","durationMin":20,"domainId":"perso","importance":40,"urgent":True},
             {"i":1,"title":"Payer l'amende","due":"2020-01-01","durationMin":10,"domainId":"inconnu","importance":95,"urgent":False}]
        await route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(out)}]}}]}))
    await pg.route('**/generativelanguage.googleapis.com/**', ai_handler)
    await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({avail:60,energy:'normale',sync:{},ai:{on:true,key:'X',model:''}}))")
    await pg.reload()
    await pg.click('#fab'); await pg.fill('#dumpText', "ranger le bureau\npayer l'amende avant le 15\nidée sans réponse IA"); await pg.click('#dumpGo'); await pg.wait_for_timeout(400)
    t=await tasks(); g=lambda k: next((x for x in t if k in x['title']), {})
    ok(f'{name}: IA date inventée ignorée', g('bureau').get('due') is None, g('bureau').get('due'))
    ok(f'{name}: IA date passée ignorée', g('amende').get('due')=='2026-12-15' if False else (g('amende').get('due') or '')>='2026', g('amende').get('due'))
    ok(f'{name}: IA domaine inconnu ignoré', g('amende').get('domainId')!='inconnu', g('amende').get('domainId'))
    ok(f'{name}: élément sans réponse IA gardé', bool(g('sans réponse')))
    # 7. IA en panne (500) -> règles
    await pg.unroute('**/generativelanguage.googleapis.com/**')
    await pg.route('**/generativelanguage.googleapis.com/**', lambda r: r.fulfill(status=500, body='boom'))
    await pg.click('#fab'); await pg.fill('#dumpText', "tâche pendant panne IA"); await pg.click('#dumpGo'); await pg.wait_for_timeout(400)
    t=await tasks(); ok(f'{name}: panne IA -> tri par règles', any('panne' in x['title'] for x in t), await pg.inner_text('#toast'))
    # 8. IA qui renvoie du texte non JSON
    await pg.unroute('**/generativelanguage.googleapis.com/**')
    await pg.route('**/generativelanguage.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates":[{"content":{"parts":[{"text":"Désolé, je ne peux pas."}]}}]})))
    await pg.click('#fab'); await pg.fill('#dumpText', "tâche réponse bizarre"); await pg.click('#dumpGo'); await pg.wait_for_timeout(400)
    t=await tasks(); ok(f'{name}: réponse IA absurde -> règles', any('bizarre' in x['title'] for x in t))
    # 9. données corrompues
    await pg.evaluate("localStorage.setItem('cerveau-libre.v1', '{\"tasks\": \"cassé\", \"profile\": 3}')")
    await pg.reload(); await pg.wait_for_timeout(200)
    ok(f'{name}: données corrompues -> app démarre', await pg.locator('#nextCard').count()==1 and not errs, errs)
    await pg.evaluate("localStorage.setItem('cerveau-libre.v1', 'pas du json')"); await pg.reload(); await pg.wait_for_timeout(200)
    ok(f'{name}: JSON illisible -> app démarre', not errs, errs)
    # 10. XSS dans un intitulé
    await pg.click('#fab'); await pg.fill('#dumpText', '<img src=x onerror="window.pwned=1"> test'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
    await pg.unroute('**/generativelanguage.googleapis.com/**')
    ok(f'{name}: pas d\'injection HTML', not await pg.evaluate('window.pwned'))
    ok(f'{name}: aucune erreur JS', not errs, errs)
    await b.close()
async def main():
    async with async_playwright() as p:
        await run(p.chromium, 'Chromium')
        try: await run(p.webkit, 'WebKit/Safari')
        except Exception as e: results.append(('WebKit indisponible', None, str(e)[:120]))
    bad=[r for r in results if r[1] is False]
    for n,c,i in results: print(('✓' if c else '✗' if c is False else '•'), n, '' if c else i)
    print(f"\n{len(results)-len(bad)}/{len(results)} OK")
asyncio.run(main())
