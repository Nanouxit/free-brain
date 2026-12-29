# Scénarios de la refonte : navigation, thème, squelettes, états vides, validation, focus, petits écrans.
# Lancer depuis la racine : python3 -m http.server 8766  puis  python3 tests/navigateur/design.py
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
results = []
def ok(name, cond, info=''):
    results.append((name, bool(cond))); print(('✓ ' if cond else '✗ ') + name + ('' if cond else f'  [{info}]'))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        # ---------- Mobile ----------
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', color_scheme='light')
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        await pg.goto(URL); await pg.wait_for_timeout(200)
        # Écran vide engageant
        ok('Premier lancement : état vide avec action', await pg.locator('#nextCard .empty-state [data-open-dump]').count() == 1)
        await pg.click('#nextCard [data-open-dump]'); await pg.wait_for_timeout(150)
        ok('L\'action de l\'état vide ouvre la saisie', await pg.is_visible('#dumpSheet'))
        ok('Fenêtre ouverte : page figée derrière', await pg.evaluate("document.documentElement.classList.contains('sheet-open')"))
        # Compteur en direct
        await pg.fill('#dumpText', 'réviser le partiel pour demain\nmaman part le 26 décembre et revient le 2 janvier\nFaire le diaporama pour vendredi : 10 slides')
        await pg.wait_for_timeout(300)
        cnt = await pg.inner_text('#dumpCount')
        ok('Saisie : compteur en direct (3 tâches, dates, période)', '3 tâches' in cnt and 'avec une date' in cnt and '1 période' in cnt)
        # Focus piégé dans la fenêtre
        inside = True
        for _ in range(12):
            await pg.keyboard.press('Tab')
            inside = inside and await pg.evaluate("!!document.activeElement.closest('#dumpSheet')")
        ok('Tab reste dans la fenêtre ouverte', inside)
        await pg.click('#dumpGo'); await pg.wait_for_timeout(400)
        ok('Après le tri : fenêtre fermée, page libérée', await pg.is_hidden('#dumpSheet') and not await pg.evaluate("document.documentElement.classList.contains('sheet-open')"))
        tw = (await pg.locator('#toast').bounding_box())['width']
        ok('Notification longue : utilise la largeur de l\'écran (pas un bandeau étroit)', tw >= 300, tw)
        await pg.click('#fab'); await pg.wait_for_timeout(100)
        ok('Compteur remis à zéro après le tri', (await pg.inner_text('#dumpCount')).strip() == '')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
        ok('Échap : le focus revient au bouton +', await pg.evaluate("document.activeElement && document.activeElement.id === 'fab'"))
        # Navigation en bas, à portée du pouce
        nav = await pg.locator('.tabs').bounding_box(); fab = await pg.locator('#fab').bounding_box()
        ok('Mobile : onglets en bas de l\'écran', nav['y'] + nav['height'] >= 844 - 1 and nav['y'] > 700)
        ok('Mobile : onglets assez hauts pour le doigt (≥ 44 px)', nav['height'] >= 44)
        ok('Mobile : bouton + au-dessus des onglets', fab['y'] + fab['height'] <= nav['y'])
        await pg.click('.tab[data-view=list]')
        ok('Onglet actif annoncé (aria-selected)', await pg.get_attribute('.tab[data-view=list]', 'aria-selected') == 'true' and await pg.get_attribute('.tab[data-view=now]', 'aria-selected') == 'false')
        # Recherche sans résultat : état vide + effacer
        await pg.fill('#search', 'zzzz introuvable'); await pg.wait_for_timeout(300)
        ok('Recherche sans résultat : message et bouton « Effacer »', 'Aucun résultat' in await pg.inner_text('#allTasks') and await pg.locator('[data-clear-search]').count() == 1)
        await pg.click('[data-clear-search]'); await pg.wait_for_timeout(150)
        ok('« Effacer la recherche » réaffiche tout', await pg.input_value('#search') == '' and await pg.locator('#allTasks .task').count() >= 2)
        # Thème
        await pg.click('.tab[data-view=settings]')
        ok('Réglages (mobile) : sommaire de 7 rubriques, aucune carte affichée', await pg.locator('#setNav [data-sec-open]').count() == 7 and await pg.locator('.set-card:visible').count() == 0)
        ok('Sommaire : état de la synchro visible sans ouvrir', 'Désactivée' in await pg.inner_text('[data-sec-open=synchro]'))
        await pg.click('[data-sec-open=apparence]')
        ok('Rubrique ouverte : seulement ses cartes + « ← Réglages »', await pg.locator('.set-card:visible').count() == 2 and await pg.is_visible('#setBack') and await pg.is_hidden('#setNav'))
        await pg.click('#setBack')
        ok('« ← Réglages » revient au sommaire', await pg.is_visible('#setNav') and await pg.locator('.set-card:visible').count() == 0)
        await pg.click('[data-sec-open=apparence]')
        await pg.click('[data-theme-set=dark]'); await pg.wait_for_timeout(150)
        bg = await pg.evaluate("getComputedStyle(document.body).backgroundColor")
        ok('Thème sombre forcé', await pg.get_attribute('html', 'data-theme') == 'dark' and bg == 'rgb(15, 16, 20)')
        await pg.reload(); await pg.wait_for_timeout(200)
        ok('Thème gardé après rechargement', await pg.get_attribute('html', 'data-theme') == 'dark')
        await pg.click('.tab[data-view=settings]'); await pg.click('[data-sec-open=apparence]'); await pg.click('[data-theme-set=auto]'); await pg.wait_for_timeout(100)
        ok('Thème automatique (suit le téléphone)', await pg.get_attribute('html', 'data-theme') is None and await pg.evaluate("getComputedStyle(document.body).backgroundColor") == 'rgb(247, 247, 245)')
        # Validation en direct
        await pg.click('#setBack'); await pg.click('[data-sec-open=synchro]')
        await pg.fill('#syncToken', 'abc'); await pg.wait_for_timeout(50)
        ok('Jeton incomplet signalé en direct', await pg.get_attribute('#syncToken', 'aria-invalid') == 'true' and 'github_pat_' in await pg.inner_text('#syncTokenMsg'))
        await pg.fill('#syncRepo', 'cerveau libre data'); await pg.wait_for_timeout(50)
        ok('Dépôt : espaces remplacés par des tirets (comme GitHub)', await pg.input_value('#syncRepo') == 'cerveau-libre-data' and await pg.get_attribute('#syncRepo', 'aria-invalid') == 'false')
        await pg.fill('#syncOwner', 'Nanouxit '); await pg.wait_for_timeout(50)
        ok('Pseudo : espace en trop retiré', await pg.input_value('#syncOwner') == 'Nanouxit')
        ok('Champs sans majuscule ni correction automatique (iPhone)', await pg.get_attribute('#syncRepo', 'autocapitalize') == 'off' and await pg.get_attribute('#syncToken', 'autocorrect') == 'off')
        # Notifications typées
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task >> nth=0'); await pg.click('[data-m=edit]'); await pg.click('#eSave'); await pg.wait_for_timeout(150)
        ok('Notification de succès (icône ✓)', 'ok' in (await pg.get_attribute('#toast', 'class')) and '✓' in await pg.inner_text('#toast .toast-ico'))
        await ctx.close()

        # ---------- Squelette pendant le tri IA (Gemini simulé, lent) ----------
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR')
        pg = await ctx.new_page()
        async def slow(route):
            await asyncio.sleep(1.2)
            await route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates": [{"content": {"parts": [{"text": "[]"}]}}]}))
        await pg.route('https://generativelanguage.googleapis.com/**', slow)
        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), ai:{on:true,key:'AIzaTEST',model:''}}))")
        await pg.reload(); await pg.click('#fab'); await pg.fill('#dumpText', 'Appeler la banque demain\nRéviser le partiel de droit\nAcheter du pain'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        ok('Tri IA : squelette de chargement et bouton occupé', await pg.locator('#dumpBusy .sk-card').count() == 3 and 'is-busy' in (await pg.get_attribute('#dumpGo', 'class')))
        await pg.wait_for_timeout(1500)
        ok('Tri IA terminé : squelette retiré', await pg.is_hidden('#dumpBusy') and 'is-busy' not in (await pg.get_attribute('#dumpGo', 'class')))
        await ctx.close()

        # ---------- Grand écran ----------
        ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='fr-FR')
        pg = await ctx.new_page(); await pg.goto(URL)
        await pg.click('#fab'); await pg.fill('#dumpText', 'Note de synthèse pour jeudi\nRdv dentiste demain 14h\nAppeler la mutuelle'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        nav = await pg.locator('.tabs').bounding_box()
        ok('PC : onglets en haut', nav['y'] < 30)
        m = await pg.locator('.now-main').bounding_box(); sd = await pg.locator('.now-side').bounding_box()
        ok('PC : deux colonnes (action et plan | échéances)', sd['x'] > m['x'] + m['width'] - 1 and abs(sd['y'] - m['y']) < 40)
        await pg.click('.tab[data-view=settings]'); await pg.wait_for_timeout(100)
        nb = await pg.locator('#setNav').bounding_box(); cb = await pg.locator('.set-card:visible >> nth=0').bounding_box()
        ok('PC : sommaire à gauche, rubrique « Priorités » à droite', nb['x'] + nb['width'] <= cb['x'] and 'Tes priorités' in await pg.inner_text('.set-card:visible >> nth=0') and await pg.is_hidden('#setBack'))
        await pg.click('[data-sec-open=ia]')
        ok('PC : changer de rubrique garde le sommaire', await pg.is_visible('#setNav') and await pg.get_attribute('[data-sec-open=ia]', 'aria-current') == 'true' and await pg.is_visible('#aiKey'))
        await ctx.close()

        # ---------- Très petit écran (320 px) : aucun débordement horizontal ----------
        ctx = await b.new_context(viewport={'width': 320, 'height': 640}, locale='fr-FR')
        pg = await ctx.new_page(); await pg.goto(URL)
        await pg.click('#fab'); await pg.fill('#dumpText', 'Préparer le dossier ACD109 PAC Leroy Merlin pour le comité de direction pour le 5 janvier\nRdv dentiste demain 14h30 à Palaiseau\nEn attente de Karim pour le devis'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        over = []
        for v in ['now', 'list', 'matrix', 'settings']:
            await pg.click(f'.tab[data-view={v}]'); await pg.wait_for_timeout(120)
            w = await pg.evaluate("document.documentElement.scrollWidth")
            if w > 320: over.append((v, w))
        for sec in ['priorites', 'modeles', 'lieux', 'synchro', 'ia', 'apparence', 'sauvegarde']:
            await pg.click('.tab[data-view=settings]'); await pg.click(f'[data-sec-open={sec}]'); await pg.wait_for_timeout(80)
            w = await pg.evaluate("document.documentElement.scrollWidth")
            if w > 320: over.append((sec, w))
        await pg.click('.tab[data-view=list]'); await pg.click('[data-amode=month]'); await pg.wait_for_timeout(120)
        w = await pg.evaluate("document.documentElement.scrollWidth")
        if w > 320: over.append(('mois', w))
        ok('320 px : aucun écran ne déborde', not over)
        if over: print(over)
        await ctx.close()

        # ---------- Mouvement réduit ----------
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        pg = await ctx.new_page(); await pg.goto(URL)
        d = await pg.evaluate("getComputedStyle(document.querySelector('.view.active')).animationDuration")
        ok('Mouvement réduit : animations coupées', d in ('1e-05s', '0.00001s', '0s'))
        await ctx.close()

        ok('Aucune erreur JavaScript', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())
n = sum(1 for _, c in results if c)
print(f"\n{n}/{len(results)} OK")
