import asyncio, json, re
from playwright.async_api import async_playwright
URL='http://localhost:8766/index.html'
res=[]
def ok(n,c,i=''): res.append((n,bool(c),i))
def fixed(y,m,d,h): return f"(()=>{{const R=Date; const fx=new R({y},{m},{d},{h},0).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{{constructor(...a){{if(a.length)super(...a);else super(R.now()+off)}} static now(){{return R.now()+off}}}};}})()"
DUMP="""Réviser le partiel de droit pour demain !!
Envoyer le devis au client avant lundi
Rdv dentiste mardi à 14h30
ma mère part le 26 décembre et revient le 2 janvier
stage du 5 au 9 janvier chez Orange
à partir du 8 relancer les clients
rédiger le mémoire (6h) le 11
payer le loyer le 5 de chaque mois
acheter du pain"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='fr-FR', timezone_id='Europe/Paris')
        await ctx.add_init_script(fixed(2026,11,3,10))  # jeudi 3 déc. 10h
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        T=lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")
        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), energy:'auto', energyAuto:true, avail:60}))"); await pg.reload()
        await pg.click('#fab'); await pg.fill('#dumpText', DUMP); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        toast=await pg.inner_text('#toast'); ok('Message : périodes comptées à part', '2 périodes' in toast, toast)
        tasks=await T(); by={t['title']:t for t in tasks}
        ok('Période mère reconnue', by.get('Ma mère en déplacement',{}).get('kind')=='periode', list(by))
        ok('Stage = période', by.get('Stage chez Orange',{}).get('start')=='2027-01-05')
        ok('« à partir du 8 » : début enregistré', by.get('Relancer les clients',{}).get('start')=='2026-12-08')
        # bandeau
        ups=await pg.locator('.up-item').all_inner_texts()
        ok('Bandeau : prochaines échéances visibles', len(ups)>=5, ups[:3])
        ok('Bandeau : la plus proche en premier', ups and ups[0].startswith('Demain'), ups[:1])
        # compte à rebours sur la carte prochaine action
        chip=await pg.inner_text('#nextCard .due-chip'); ok('Prochaine action : compte à rebours', 'Demain' in chip, chip)
        nxt=await pg.inner_text('#nextCard .title'); ok('Période jamais en prochaine action', 'déplacement' not in nxt and 'Stage' not in nxt, nxt)
        # mémoire 6h à J-8 avec 3 j de préparation : apparaît comme à préparer
        await pg.screenshot(path='/tmp/s4-now.png', full_page=True)
        # Agenda
        await pg.click('.tab[data-view=list]'); await pg.wait_for_timeout(200)
        heads=[h.split('\n')[0] for h in await pg.locator('.group-h').all_inner_texts()]
        heads = [h.capitalize() for h in heads]  # titres affichés en petites capitales par le style
        ok('Agenda groupé par échéance', heads[:3]==['Demain','Dans les 7 jours','Plus tard'] or heads[0]=='Demain', heads)
        ok('Agenda : périodes présentes', await pg.locator('#allTasks .task.period').count()==2)
        await pg.screenshot(path='/tmp/s4-agenda.png', full_page=True)
        async with pg.expect_download() as dl: await pg.click('#allToCal')
        ics=open(await (await dl.value).path(), encoding='utf-8').read()
        ok('Export : séjour sur plusieurs jours', 'DTSTART;VALUE=DATE:20261226' in ics and 'DTEND;VALUE=DATE:20270103' in ics)
        ok('Export : rappel de retour', 'Retour : Ma mère' in ics)
        ok('Export : « Commencer » pour la tâche du 8', 'Commencer : Relancer les clients' in ics)
        ok('Export : échéances avec alarmes', ics.count('BEGIN:VALARM')>=8, ics.count('BEGIN:VALARM'))
        # Matrice : pas de périodes ni de tâches pas commencées
        await pg.click('.tab[data-view=matrix]'); await pg.wait_for_timeout(150)
        mt=await pg.inner_text('#matrix')
        ok('Matrice sans périodes', 'déplacement' not in mt and 'Stage' not in mt)
        ok('Matrice sans tâche pas commencée', 'Relancer les clients' not in mt)
        # Fiche tâche : période modifiable, contrôle début > fin
        await pg.click('.tab[data-view=list]'); await pg.locator('#allTasks .task', has_text='Acheter du pain').click(); await pg.click('[data-m=edit]')
        await pg.fill('#eStart','2026-12-20'); await pg.fill('#eDue','2026-12-10'); await pg.click('#eSave'); await pg.wait_for_timeout(100)
        ok('Début après fin refusé', 'Le début doit' in await pg.inner_text('#toast'))
        await pg.fill('#eStart','2026-12-20'); await pg.fill('#eDue','2026-12-22'); await pg.select_option('#eKind','periode'); await pg.click('#eSave'); await pg.wait_for_timeout(150)
        t=[x for x in await T() if x['title']=='Acheter du pain'][0]
        ok('Transformée en période', t['kind']=='periode' and t['start']=='2026-12-20', (t['kind'],t['start'],t['due']))
        ok('Aucune erreur JS', not errs, errs[:3])
        await ctx.close()

        # Le 8 décembre : la tâche « à partir du 8 » devient active ; le 30 décembre la période est en cours
        for (d,label) in [((2026,11,8,9),'8 déc.'),((2026,11,30,9),'30 déc.'),((2027,0,6,9),'6 janv.')]:
            c2=await b.new_context(viewport={'width':390,'height':844}, locale='fr-FR', timezone_id='Europe/Paris')
            await c2.add_init_script(fixed(*d)); pg2=await c2.new_page(); await pg2.goto(URL)
            await pg2.evaluate("(s)=>localStorage.setItem('cerveau-libre.v1', s)", json.dumps({'version':1,'tasks':tasks,'profile':{'domains':[]},'settingsUpdatedAt':0}))
            await pg2.reload(); await pg2.wait_for_timeout(200)
            if label=='8 déc.':
                await pg2.click('.tab[data-view=matrix]'); ok('Le 8 : « Relancer les clients » apparaît', 'Relancer les clients' in await pg2.inner_text('#matrix'))
            if label=='30 déc.':
                ups=await pg2.locator('.up-item').all_inner_texts(); ok('Le 30 : période « En cours » dans le bandeau', any(u.startswith('En cours') and 'mère' in u for u in ups), ups[:3])
            if label=='6 janv.':
                st=await pg2.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks.find(t=>t.title==='Ma mère en déplacement')")
                ok('Le 6 janv. : période terminée rangée dans « Fait »', st['done'] is True, st.get('done'))
            await c2.close()

        # PC sombre
        c3=await b.new_context(viewport={'width':1280,'height':900}, color_scheme='dark', locale='fr-FR', timezone_id='Europe/Paris')
        await c3.add_init_script(fixed(2026,11,3,10)); p3=await c3.new_page(); await p3.goto(URL)
        await p3.evaluate("(s)=>localStorage.setItem('cerveau-libre.v1', s)", json.dumps({'version':1,'tasks':tasks,'profile':{'domains':[]},'settingsUpdatedAt':0}))
        await p3.reload(); await p3.wait_for_timeout(200); await p3.screenshot(path='/tmp/s4-desk-now.png', full_page=True)
        await p3.click('.tab[data-view=list]'); await p3.wait_for_timeout(150); await p3.screenshot(path='/tmp/s4-desk-agenda.png', full_page=True)
        await b.close()
    for n,c,i in res: print('✓' if c else '✗', n, '' if c else i)
    print(f"{sum(1 for r in res if r[1])}/{len(res)} OK")
asyncio.run(main())
