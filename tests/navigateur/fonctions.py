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
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        T=lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")
        await pg.goto(URL)
        await pg.click('#fab'); await pg.fill('#dumpText', "réviser le partiel demain !!\nmonter la vidéo youtube semaine prochaine\nsport tous les lundis\nEnvoyer le truc à Karim avant vendredi\nappeler maman\nfaire les courses")
        await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        # 1 Focus
        await pg.click('[data-focus]'); await pg.wait_for_timeout(1200)
        ok('Focus : écran ouvert', not await pg.locator('#focus').is_hidden())
        t1=await pg.inner_text('#focusTime'); await pg.wait_for_timeout(1100); t2=await pg.inner_text('#focusTime')
        ok('Focus : le minuteur défile', t1!=t2, (t1,t2))
        await pg.screenshot(path='/tmp/s2-focus.png')
        await pg.click('#focusPause'); a=await pg.inner_text('#focusTime'); await pg.wait_for_timeout(1300); b2=await pg.inner_text('#focusTime')
        ok('Focus : pause', a==b2, (a,b2))
        await pg.click('#focusPlus'); ok('Focus : +5 min', await pg.inner_text('#focusTime')>a, await pg.inner_text('#focusTime'))
        await pg.reload(); await pg.wait_for_timeout(300)
        ok('Focus : reprend après rechargement', not await pg.locator('#focus').is_hidden())
        # fin du minuteur
        await pg.evaluate("(()=>{const l=JSON.parse(localStorage.getItem('cerveau-libre.local.v1')); l.focus.pausedLeft=null; l.focus.endAt=Date.now()+1500; localStorage.setItem('cerveau-libre.local.v1', JSON.stringify(l));})()")
        await pg.reload(); await pg.wait_for_timeout(2600)
        ok('Focus : fin détectée', 'Terminé' in await pg.inner_text('#focusTime'), await pg.inner_text('#focusTime'))
        await pg.click('#focusDone'); await pg.wait_for_timeout(200)
        t=await T(); ok('Focus : « C\'est fait » coche la tâche', any(x['done'] for x in t))
        # 2 Reporter depuis la carte
        title=await pg.inner_text('#nextCard .title')
        tid=await pg.get_attribute('[data-snooze-next]','data-snooze-next')
        before=[x for x in await T() if x['id']==tid][0]
        await pg.click('[data-snooze-next]'); await pg.wait_for_timeout(200)
        t=await T(); tt=[x for x in t if x['title'] in title]
        ok('Reporter à demain (carte)', tt and tt[0]['due']==await pg.evaluate("Core.snoozeDate('demain', new Date())"), tt and tt[0]['due'])
        await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
        t=await T(); tt=[x for x in t if x['id']==tid]; ok('Reporter : Annuler (date et compteur restaurés)', tt and tt[0]['due']==before['due'] and tt[0].get('snoozes',0)==before.get('snoozes',0), (before.get('due'), tt and tt[0]['due'], tt and tt[0].get('snoozes')))
        # 3 Reporter depuis la fiche + récurrence modifiable
        await pg.click('.tab[data-view=list]')
        await pg.locator('#allTasks .task', has_text='courses').click(); await pg.click('[data-m=edit]')
        await pg.click('[data-snooze=weekend]'); await pg.wait_for_timeout(150)
        t=await T(); c=[x for x in t if 'courses' in x['title']][0]; ok('Reporter au week-end (fiche)', c['due']==await pg.evaluate("Core.snoozeDate('weekend', new Date())"), c['due'])
        await pg.locator('#allTasks .task', has_text='courses').click(); await pg.click('[data-m=edit]')
        await pg.select_option('#eRecur','week'); await pg.click('#eSave'); await pg.wait_for_timeout(150)
        t=await T(); c=[x for x in t if 'courses' in x['title']][0]; ok('Récurrence ajoutée', c.get('recur',{}) and c['recur']['freq']=='week', c.get('recur'))
        # 4 Récurrente cochée puis décochée : pas de doublon
        await pg.locator('#allTasks .task', has_text='Sport').locator('.check').click(); await pg.wait_for_timeout(150)
        await pg.click('#doneBox summary'); await pg.locator('#doneTasks .task', has_text='Sport').first.locator('.check').click(); await pg.wait_for_timeout(150)
        t=await T(); sp=[x for x in t if x['title'].startswith('Sport') and not x.get('deleted') and not x['done']]
        ok('Récurrente rouverte : pas de doublon', len(sp)==1, len(sp))
        # 5 Apprentissage
        await pg.locator('#allTasks .task', has_text='Karim').click(); await pg.click('[data-m=edit]')
        await pg.select_option('#eDomain','alternance'); await pg.click('#eSave'); await pg.wait_for_timeout(150)
        ok('Propose d\'apprendre « karim »', 'karim' in await pg.inner_text('#toast'), await pg.inner_text('#toast'))
        await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
        kw=await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).profile.domains.find(d=>d.id==='alternance').keywords")
        ok('Mot-clé appris', 'karim' in kw)
        await pg.click('#fab'); await pg.fill('#dumpText','rappeler Karim pour le devis'); await pg.click('#dumpGo'); await pg.wait_for_timeout(200)
        t=await T(); k=[x for x in t if 'rappeler Karim' in x['title'].lower() or 'Rappeler Karim' in x['title']]; ok('Nouvelle tâche « Karim » bien rangée', k and k[0]['domainId']=='alternance', k and k[0]['domainId'])
        # 6 Bilan
        await pg.click('.tab[data-view=list]'); await pg.wait_for_timeout(150)
        txt=await pg.inner_text('#weekStats'); ok('Bilan affiché', 'tâches faites' in txt, txt[:80])
        await pg.screenshot(path='/tmp/s2-list.png', full_page=True)
        # 7 Purge avec confirmation + annuler
        await pg.click('#doneBox summary') if not await pg.evaluate("document.getElementById('doneBox').open") else None
        await pg.click('#purgeDone'); await pg.wait_for_timeout(150)
        t=await T(); ok('Purge effectuée', not any(x['done'] and not x.get('deleted') for x in t))
        await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
        t=await T(); ok('Purge annulable', any(x['done'] and not x.get('deleted') for x in t))
        # 8 Raccourcis clavier
        await pg.click('body', position={'x':5,'y':300}); await pg.keyboard.press('3'); await pg.wait_for_timeout(100)
        ok('Raccourci 3 = matrice', await pg.evaluate("document.getElementById('view-matrix').classList.contains('active')"))
        await pg.keyboard.press('n'); await pg.wait_for_timeout(100); ok('Raccourci N = saisie', not await pg.locator('#dumpSheet').is_hidden())
        await pg.keyboard.press('Escape'); await pg.keyboard.press('/'); await pg.wait_for_timeout(100)
        ok('Raccourci / = recherche', await pg.evaluate("document.activeElement.id")=='search')
        # 9 Tâche au clavier
        await pg.click('.tab[data-view=list]'); await pg.focus('#allTasks .task'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(100)
        ok('Entrée ouvre la fiche de la tâche', not await pg.locator('#missionSheet').is_hidden()); await pg.keyboard.press('Escape')
        # 10 Briefing (sans synthèse vocale en headless -> texte)
        await pg.click('.tab[data-view=now]'); await pg.click('#briefBtn'); await pg.wait_for_timeout(200)
        ok('Briefing produit un texte', len(await pg.evaluate("Core.briefingText(JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks, null, new Date())"))>20)
        # 11 Bannière de sauvegarde
        await pg.evaluate("(()=>{const l=JSON.parse(localStorage.getItem('cerveau-libre.local.v1')); l.firstUse=Date.now()-9*86400000; delete l.lastBackup; localStorage.setItem('cerveau-libre.local.v1', JSON.stringify(l));})()")
        await pg.reload(); await pg.wait_for_timeout(200)
        ok('Bannière de sauvegarde visible', not await pg.locator('#backupBanner').is_hidden())
        await pg.screenshot(path='/tmp/s2-now.png', full_page=True)
        async with pg.expect_download() as dl: await pg.click('[data-backup-now]')
        await (await dl.value).save_as('/tmp/backup.json'); await pg.wait_for_timeout(100)
        ok('Sauvegarde → bannière masquée', await pg.locator('#backupBanner').is_hidden())
        ok('Aucune erreur JS', not errs, errs)
        # bureau + sombre
        ctx2=await b.new_context(viewport={'width':1280,'height':860}, color_scheme='dark', locale='fr-FR', device_scale_factor=1)
        p2=await ctx2.new_page(); await p2.goto(URL)
        await p2.click('#fab'); await p2.fill('#dumpText', "réviser le partiel demain\nmonter la vidéo (2h)"); await p2.click('#dumpGo'); await p2.wait_for_timeout(200)
        await p2.click('[data-focus]'); await p2.wait_for_timeout(300); await p2.screenshot(path='/tmp/s2-focus-desk.png')
        await b.close()
    for n,c,i in res: print('✓' if c else '✗', n, '' if c else i)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} OK")
asyncio.run(main())
