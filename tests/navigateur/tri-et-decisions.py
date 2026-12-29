import asyncio, json
from playwright.async_api import async_playwright
URL='http://localhost:8766/index.html'
res=[]
def ok(n,c,i=''): res.append((n,bool(c),i))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':844}, locale='fr-FR', timezone_id='Europe/Paris', device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        T=lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")
        await pg.goto(URL)
        await pg.click('#fab'); await pg.fill('#dumpText', "Réviser le partiel de CRM pour demain !!\nrdv dentiste jeudi à 14h30\nmonter la vidéo YouTube (2h) semaine prochaine\nSport tous les lundis\nregarder une série un jour peut-être\nmettre à jour ma candidature master\nrédiger le rapport demain (2h)\nfaire le mémoire demain (3h)\npréparer l'oral demain (2h)")
        await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        titles=[t['title'] for t in await T()]
        ok('Intitulés nettoyés dans l\'app', 'Réviser le partiel de CRM' in titles and 'Rdv dentiste' in titles and 'Sport' in titles, titles)
        # énergie auto
        lbl=await pg.inner_text('[data-energy=auto]'); ok('Énergie Auto active par défaut', lbl.startswith('Auto ·'), lbl)
        # capacité : info plan
        info=await pg.inner_text('#planInfo'); ok('Plan : durée totale affichée', '≈' in info, info)
        # rdv futur jamais en « prochaine action »
        ok('Rdv futur pas en prochaine action', 'dentiste' not in (await pg.inner_text('#nextCard .title')).lower())
        # À trancher
        await pg.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('cerveau-libre.v1')); const t=s.tasks.find(x=>x.title.startsWith('Mettre à jour')); t.createdAt=t.updatedAt=Date.now()-40*86400000; const u=s.tasks.find(x=>x.title.startsWith('Monter')); u.snoozes=3; localStorage.setItem('cerveau-libre.v1', JSON.stringify(s));}""")
        await pg.reload(); await pg.wait_for_timeout(200)
        ok('Carte « À trancher » visible', not await pg.locator('#triage').is_hidden())
        n=await pg.locator('.triage-item').count(); ok('À trancher : 2 tâches', n==2, n)
        await pg.screenshot(path='/tmp/s3-now.png', full_page=True)
        await pg.locator('.triage-item', has_text='Monter').locator('[data-tri=plustard]').click(); await pg.wait_for_timeout(150)
        t=[x for x in await T() if x['title'].startswith('Monter')][0]
        ok('« Plus tard » : rangée en Q4, compteur remis à 0', t['manualQuadrant']==4 and t['snoozes']==0 and t['due'] is None, t)
        await pg.locator('.triage-item', has_text='Mettre à jour').locator('[data-tri=demain]').click(); await pg.wait_for_timeout(150)
        ok('Plus rien à trancher', await pg.locator('#triage').is_hidden())
        # compteur de reports
        tid=await pg.get_attribute('[data-snooze-next]','data-snooze-next')
        await pg.click('[data-snooze-next]'); await pg.wait_for_timeout(150)
        t=[x for x in await T() if x['id']==tid][0]; ok('Reporter incrémente le compteur', t['snoozes']==1, t.get('snoozes'))
        # niveaux de priorité
        await pg.click('.tab[data-view=settings]'); await pg.click('[data-sec-open=priorites]'); await pg.wait_for_timeout(150)
        row=pg.locator('.dom-row').nth(4)  # projets
        await row.locator('[data-level="85"]').click(); await pg.wait_for_timeout(150)
        w=await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).profile.domains[4].weight")
        ok('Niveau « Essentiel » appliqué', w==85, w)
        ok('Bouton actif mis à jour', 'on' in (await pg.locator('.dom-row').nth(4).locator('[data-level="85"]').get_attribute('class')))
        await pg.screenshot(path='/tmp/s3-settings.png', full_page=True)
        # taille du texte
        await pg.click('#setBack'); await pg.click('[data-sec-open=apparence]'); await pg.click('[data-size=grand]'); ok('Texte grand', await pg.evaluate("document.documentElement.classList.contains('text-grand')"))
        await pg.reload(); ok('Taille conservée', await pg.evaluate("document.documentElement.classList.contains('text-grand')"))
        await pg.click('.tab[data-view=matrix]'); await pg.wait_for_timeout(150)
        await pg.screenshot(path='/tmp/s3-matrix-big.png', full_page=True)
        ok('Aucune erreur', not errs, errs[:3])
        await b.close()
    for n,c,i in res: print('✓' if c else '✗', n, '' if c else i)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} OK")
asyncio.run(main())
