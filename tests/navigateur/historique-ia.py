# Scénarios « ✨ Développer avec Gemini » (réponses simulées, rien n'est envoyé) et « 📚 Historique ».
# Lancer depuis la racine du dépôt : python3 -m http.server 8766  puis  python3 tests/navigateur/historique-ia.py
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
FIX = "(()=>{const R=Date; const fx=new R(2026,11,14,23,0).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)} static now(){return R.now()+off}};})()"
GOOD = {"detail": "# Objectif\n- Présenter Zara en 10 slides\n# À vérifier\n- Le format attendu\n<img src=x onerror=window.__pwn=1>", "steps": ["Relire la consigne", "Faire le plan", "Créer les slides", "Répéter"]}
results = []
def ok(name, cond):
    results.append((name, bool(cond))); print(('✓ ' if cond else '✗ ') + name)

def day(m, d):
    return f"new Date(2026,{m},{d},12).getTime()"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris')
        await ctx.add_init_script(FIX)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        calls = []
        mode = {'v': 'good'}
        async def gemini(route):
            calls.append(json.loads(route.request.post_data)['contents'][0]['parts'][0]['text'])
            if mode['v'] == 'error':
                await route.fulfill(status=500, body='boom')
            else:
                await route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(GOOD)}]}}]}))
        await pg.route('https://generativelanguage.googleapis.com/**', gemini)
        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), energyAuto:true, energy:'auto', avail:60, ai:{on:true, key:'cle-de-test', model:''}}))")
        await pg.evaluate(f"""localStorage.setItem('cerveau-libre.v1', JSON.stringify({{version:1, profile:{{}}, tasks:[
          {{id:'d1', title:'Note de synthèse Zara', done:true, doneAt:{day(11,10)}, domainId:'etudes', detail:'constat analyse projection', createdAt:1, updatedAt:1}},
          {{id:'d2', title:'Devis client Massy', done:true, doneAt:{day(11,12)}, domainId:'alternance', createdAt:1, updatedAt:1}},
          {{id:'d3', title:'Dossier PAC Leroy Merlin', done:true, doneAt:{day(10,20)}, domainId:'etudes', steps:[{{id:'s1',text:'Plan',done:true}},{{id:'s2',text:'Rédiger',done:true}}], createdAt:1, updatedAt:1}}
        ]}}))""")
        await pg.reload()
        T = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")

        await pg.click('#fab'); await pg.fill('#dumpText', "Faire un PowerPoint pour vendredi : 10 slides sur Zara\nPréparer la réponse à l'appel d'offres pour jeudi"); await pg.click('#dumpGo'); await pg.wait_for_timeout(400)
        # éviter que l'IA de tri réécrive les tâches pendant ce test
        await pg.click('.tab[data-view=list]')
        await pg.click('#allTasks .task:has-text("PowerPoint")'); await pg.wait_for_timeout(150)
        ok('Bouton « ✨ Développer » visible (IA activée)', await pg.locator('[data-m=ai-develop]').count() == 1)

        # 1er usage : avertissement ; refuser = rien envoyé
        dialogs = []
        pg.once('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        n0 = len(calls)
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(200)
        ok('1er usage : avertissement Google / confidentialité', dialogs and 'Google' in dialogs[0] and 'confidentiel' in dialogs[0])
        ok('Refuser : rien n\'est envoyé', len(calls) == n0)

        # Accepter : détail + étapes ajoutés, marqués « à vérifier »
        pg.once('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(500)
        t = [x for x in await T() if x['title'] == 'Faire un PowerPoint'][0]
        ok('Gemini appelé avec la mission et la règle « n\'invente aucun fait »', calls and '« Faire un PowerPoint »' in calls[-1] and "n'invente AUCUN fait" in calls[-1])
        ok('Détail ajouté à la suite de l\'existant', t['detail'].startswith('10 slides sur Zara') and '# Objectif' in t['detail'] and 'à vérifier' in t['detail'])
        ok('Étapes proposées par Gemini', [x['text'] for x in t['steps']] == GOOD['steps'])
        ok('Code dans la réponse : jamais exécuté', not await pg.evaluate('window.__pwn') and '<img' not in await pg.inner_html('#mBody .m-detail'))
        await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
        t = [x for x in await T() if x['title'] == 'Faire un PowerPoint'][0]
        ok('Annuler : retour exact à avant', t['detail'] == '10 slides sur Zara' and len(t['steps']) == 7)

        # Plus d'avertissement ensuite (hors alternance)
        dialogs.clear(); pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.accept())))
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(400)
        ok('Ensuite : plus d\'avertissement', not dialogs)
        # Erreur : rien ne change
        before = [x for x in await T() if x['title'] == 'Faire un PowerPoint'][0]
        mode['v'] = 'error'
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(400)
        ok('Erreur Gemini : message clair, rien ne change', "Rien n'a changé" in await pg.inner_text('#toast') and [x for x in await T() if x['title'] == 'Faire un PowerPoint'][0] == before)
        ok('Après une erreur, le bouton est de nouveau utilisable', await pg.locator('[data-m=ai-develop]:not([disabled])').count() == 1)
        mode['v'] = 'good'
        await pg.keyboard.press('Escape')

        # Mission d'alternance : avertissement à chaque fois
        await pg.click('#allTasks .task:has-text("appel d")')
        await pg.click('[data-m=edit]'); await pg.select_option('#eDomain', 'alternance'); await pg.click('#eSave'); await pg.wait_for_timeout(150)
        await pg.click('#allTasks .task:has-text("appel d")')
        dialogs.clear()
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(400)
        await pg.click('[data-m=ai-develop]'); await pg.wait_for_timeout(400)
        ok('Alternance : avertissement « clients, prix » à chaque fois', len(dialogs) == 2 and all('clients' in d for d in dialogs))
        await pg.keyboard.press('Escape')

        # IA désactivée : pas de bouton
        await pg.evaluate("const l=JSON.parse(localStorage.getItem('cerveau-libre.local.v1')); l.ai.on=false; localStorage.setItem('cerveau-libre.local.v1', JSON.stringify(l))")
        await pg.reload(); await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("PowerPoint")')
        ok('IA désactivée : pas de bouton', await pg.locator('[data-m=ai-develop]').count() == 0)
        await pg.keyboard.press('Escape')

        # Historique
        await pg.click('#doneBox summary'); await pg.click('#openHist'); await pg.wait_for_timeout(150)
        ok('Historique : ouvert', await pg.is_visible('#histSheet'))
        stats = await pg.inner_text('#hStats')
        ok('Historique : compteurs', '3 missions terminées' in stats and '2 ce mois-ci' in stats)
        months = await pg.locator('.h-month').all_inner_texts()
        ok('Historique : par mois, récent d\'abord', len(months) == 2 and months[0].lower().startswith('décembre 2026') and months[1].lower().startswith('novembre 2026'))
        await pg.fill('#hSearch', 'analyse'); await pg.wait_for_timeout(100)
        ok('Historique : recherche dans le détail', await pg.locator('.h-item').count() == 1 and 'Note de synthèse' in await pg.inner_text('#hList'))
        await pg.fill('#hSearch', '')
        await pg.click('[data-hdom=alternance]'); await pg.wait_for_timeout(100)
        ok('Historique : filtre par domaine', await pg.locator('.h-item').count() == 1 and 'Devis' in await pg.inner_text('#hList'))
        await pg.click('[data-hdom=""]')
        await pg.click('.h-item:has-text("Dossier PAC")'); await pg.wait_for_timeout(150)
        ok('Historique → fiche de la mission (étapes 2/2)', await pg.is_visible('#missionSheet') and '2/2' in await pg.inner_text('#mBody') and await pg.locator('[data-m=reopen]').count() == 1)
        await pg.click('[data-m=back-hist]'); await pg.wait_for_timeout(100)
        ok('← Historique : retour à la liste', await pg.is_visible('#histSheet') and await pg.is_hidden('#missionSheet'))

        ok('Aucune erreur JavaScript', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())
n = sum(1 for _, c in results if c)
print(f"\n{n}/{len(results)} OK")
