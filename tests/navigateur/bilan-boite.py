# Scénarios « bilan de la semaine », « boîte de réception (Siri) » et « partage vers l'appli ».
# GitHub est simulé : rien n'est envoyé. Lancer depuis la racine : python3 -m http.server 8766  puis  python3 tests/navigateur/bilan-boite.py
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
FIX = "(()=>{const R=Date; const fx=new R(2026,11,14,9,0).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)} static now(){return R.now()+off}};})()"
results = []
def ok(name, cond):
    results.append((name, bool(cond))); print(('✓ ' if cond else '✗ ') + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris')
        await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='http://localhost:8766')
        await ctx.add_init_script(FIX)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

        # --- GitHub simulé : fichier de synchro + issues ---
        gh = {'file': None, 'sha': 0, 'issues': [
            {'number': 7, 'title': 'Faire le diaporama pour vendredi : 10 slides sur Zara', 'body': 'Envoyer à Mme Durand'},
            {'number': 8, 'title': 'Acheter du pain', 'body': None},
            {'number': 9, 'title': 'une PR', 'pull_request': {}},
        ], 'closed': [], 'auth': [], 'perm': True, 'created': []}
        async def api(route):
            req = route.request; url = req.url; m = req.method
            gh['auth'].append(req.headers.get('authorization'))
            if '/contents/cerveau-libre.json' in url:
                if m == 'GET':
                    if gh['file'] is None: return await route.fulfill(status=404, body='{}')
                    import base64
                    return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'sha': str(gh['sha']), 'content': base64.b64encode(gh['file'].encode()).decode()}))
                body = json.loads(req.post_data); import base64
                gh['file'] = base64.b64decode(body['content']).decode(); gh['sha'] += 1
                return await route.fulfill(status=201, content_type='application/json', body='{}')
            if '/issues' in url:
                if not gh['perm']: return await route.fulfill(status=403, body='{"message":"Resource not accessible by personal access token"}')
                if m == 'GET':
                    return await route.fulfill(status=200, content_type='application/json', body=json.dumps([i for i in gh['issues'] if i['number'] not in gh['closed']]))
                if m == 'PATCH':
                    n = int(url.split('/issues/')[1].split('?')[0]); gh['closed'].append(n)
                    return await route.fulfill(status=200, content_type='application/json', body='{}')
                if m == 'POST':
                    body = json.loads(req.post_data); n = 100 + len(gh['created']); gh['created'].append(body)
                    gh['issues'].append({'number': n, 'title': body['title'], 'body': body.get('body')})
                    return await route.fulfill(status=201, content_type='application/json', body=json.dumps({'number': n}))
            await route.fulfill(status=404, body='{}')
        await pg.route('https://api.github.com/**', api)

        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), energyAuto:true, energy:'auto', avail:60, sync:{owner:'Nanouxit', repo:'cerveau-libre-data', token:'jeton-test'}}))")
        day = lambda d: f"new Date(2026,11,{d},12).getTime()"
        await pg.evaluate(f"""localStorage.setItem('cerveau-libre.v1', JSON.stringify({{version:1, profile:{{}}, tasks:[
          {{id:'f1', title:'Dossier PAC', done:true, doneAt:{day(12)}, domainId:'etudes', durationMin:120, createdAt:1, updatedAt:1}},
          {{id:'r1', title:'Rendre le rapport', due:'2026-12-11', domainId:'etudes', durationMin:60, createdAt:1, updatedAt:1}},
          {{id:'r2', title:'Appeler la mutuelle', snoozes:3, createdAt:1, updatedAt:1}},
          {{id:'h1', title:'Mémoire', due:'2026-12-17', durationMin:300, createdAt:1, updatedAt:1}},
          {{id:'h2', title:'Oral', due:'2026-12-17', durationMin:150, createdAt:1, updatedAt:1}}
        ]}}))""")
        await pg.reload(); await pg.wait_for_timeout(1500)
        T = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")

        # --- Boîte de réception relevée à l'ouverture ---
        t = await T()
        inbox = {x['id']: x for x in t if x['id'].startswith('inbox-')}
        ok('Boîte : 2 ajouts rangés (la PR ignorée)', sorted(inbox) == ['inbox-7', 'inbox-8'])
        ok('Boîte : titre court + détail (corps de l\'issue compris)', inbox.get('inbox-7', {}).get('title') == 'Faire le diaporama' and '10 slides sur Zara' in inbox['inbox-7'].get('detail', '') and 'Mme Durand' in inbox['inbox-7'].get('detail', ''))
        ok('Boîte : étapes proposées comme à la saisie', len(inbox.get('inbox-7', {}).get('steps', [])) == 7)
        ok('Boîte : issues fermées après import (une pull request n\'est jamais touchée)', sorted(gh['closed']) == [7, 8])
        ok('Boîte : jeton envoyé seulement à api.github.com', all(a == 'Bearer jeton-test' for a in gh['auth']))
        ok('Boîte : message « rangés depuis Siri »', 'depuis Siri' in await pg.inner_text('#toast'))
        # pas de doublon si l'issue revient (fermeture ratée) ou à la synchro suivante
        gh['closed'] = []
        await pg.click('.tab[data-view=settings]'); await pg.click('[data-sec-open=synchro]'); await pg.click('#syncNow'); await pg.wait_for_timeout(1200)
        t = await T()
        ok('Boîte : jamais de doublon', len([x for x in t if x['id'].startswith('inbox-')]) == 2)
        ok('Synchro : le fichier contient les ajouts', 'inbox-7' in (gh['file'] or ''))

        # --- Réglages : guide et test ---
        ok('Réglages : adresse du raccourci pré-remplie', 'https://api.github.com/repos/Nanouxit/cerveau-libre-data/issues' in await pg.text_content('#inboxUrl'))
        ok('Réglages : boîte active', 'active' in await pg.inner_text('#inboxStatus'))
        await pg.click('#inboxTest'); await pg.wait_for_timeout(1000)
        ok('Tester : crée une issue et la range aussitôt', gh['created'] and 'marche' in await pg.inner_text('#toast') and any('Tester la bo' in x['title'] for x in await T()))
        gh['perm'] = False
        await pg.click('#inboxTest'); await pg.wait_for_timeout(600)
        ok('Droit Issues manquant : explication claire', 'Issues' in await pg.inner_text('#inboxStatus'))
        gh['perm'] = True

        # --- Bilan de la semaine (lundi) ---
        await pg.click('.tab[data-view=now]'); await pg.wait_for_timeout(200)
        ok('Lundi : bandeau « bilan prêt »', await pg.is_visible('#reviewBanner') and 'bilan' in await pg.inner_text('#reviewBanner'))
        await pg.click('#reviewBanner [data-open-review]'); await pg.wait_for_timeout(200)
        body = await pg.inner_text('#rvBody')
        ok('Bilan : synthèse', 'tâche faite en 7 jours' in body)
        ok('Bilan : fait, a glissé, à venir', 'Dossier PAC' in body and 'Rendre le rapport' in body and 'reportée 3 fois' in body and 'chargé' in body)
        await pg.click('[data-rv=demain][data-id=r1]'); await pg.wait_for_timeout(200)
        r1 = [x for x in await T() if x['id'] == 'r1'][0]
        ok('« Demain » : la tâche est recasée', r1['due'] == '2026-12-15' and await pg.is_visible('#reviewSheet') and 'Rendre le rapport' not in await pg.inner_text('#rvBody .rv-slip'))
        await pg.click('[data-rv=lacher][data-id=r2]'); await pg.wait_for_timeout(200)
        ok('« Lâcher » : supprimée, annulable', [x for x in await T() if x['id'] == 'r2'][0].get('deleted') and await pg.locator('.toast-undo').count() == 1)
        await pg.click('#rvCopy'); await pg.wait_for_timeout(200)
        clip = await pg.evaluate('navigator.clipboard.readText()')
        ok('Copier le bilan', clip.startswith('Bilan de la semaine') and 'Dossier PAC' in clip)
        await pg.click('#rvPlan'); await pg.wait_for_timeout(300)
        ok('« Organiser demain » ouvre le planificateur sur demain', await pg.is_visible('#planSheet') and 'on' in (await pg.get_attribute('[data-plday="2026-12-15"]', 'class')))
        await pg.keyboard.press('Escape')
        ok('Bilan vu : le bandeau disparaît', await pg.is_hidden('#reviewBanner'))
        await pg.click('.tab[data-view=list]')
        ok('Bilan toujours accessible depuis l\'Agenda', await pg.locator('#weekStats [data-open-review]').count() == 1)

        # --- Partage vers l'appli (PC, Android) et ?ajout= ---
        await pg.goto(URL + '?titre=Article%20marketing&texte=Lire%20cet%20article%20pour%20le%20cours&lien=https%3A%2F%2Fexemple.fr%2Fa'); await pg.wait_for_timeout(400)
        v = await pg.input_value('#dumpText')
        ok('Partage : la saisie s\'ouvre, déjà remplie', await pg.is_visible('#dumpSheet') and 'Lire cet article pour le cours' in v and 'https://exemple.fr/a' in v)
        ok('Partage : adresse nettoyée', '?' not in pg.url)
        await pg.keyboard.press('Escape')
        await pg.goto(URL + '?ajout=Appeler%20le%20dentiste'); await pg.wait_for_timeout(400)
        ok('?ajout=… : saisie pré-remplie', 'Appeler le dentiste' in await pg.input_value('#dumpText'))
        await pg.goto(URL + '?texte=%3Cimg%20src%3Dx%20onerror%3Dwindow.__pwn%3D1%3E'); await pg.wait_for_timeout(300)
        ok('Partage piégé : texte brut, rien d\'exécuté', not await pg.evaluate('window.__pwn'))

        ok('Aucune erreur JavaScript', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())
n = sum(1 for _, c in results if c)
print(f"\n{n}/{len(results)} OK")
