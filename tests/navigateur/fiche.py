# Scénarios « fiche mission » : titre court dans les rappels, tout le détail derrière un clic.
# Lancer depuis la racine du dépôt : python3 -m http.server 8766  puis  python3 tests/navigateur/fiche.py
import asyncio, json, re
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
FIX = "(()=>{const R=Date; const fx=new R(2026,11,14,20,10).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)} static now(){return R.now()+off}};})()"
LONG = "Préparer le dossier ACD109 PAC Leroy Merlin pour le comité de direction. Reprendre le cas, les 4 axes et le budget.\n# Consignes\n- 5 à 6 pages\n- **Rendu** sur Moodle : https://lecnam.net/moodle/course/view.php?id=1234\n" + "\n".join(f"- point {i} à vérifier" for i in range(1, 120))
results = []
def ok(name, cond):
    results.append((name, bool(cond))); print(('✓ ' if cond else '✗ ') + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris', accept_downloads=True)
        await ctx.add_init_script(FIX)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), energyAuto:true, energy:'auto', avail:60}))")
        st = {"version": 1, "tasks": [{"id": "loulou1", "title": LONG, "due": "2026-12-18", "durationMin": 240, "domainId": "etudes", "createdAt": 1, "updatedAt": 1}], "profile": {}}
        await pg.evaluate("s => localStorage.setItem('cerveau-libre.v1', s)", json.dumps(st))
        await pg.reload()
        T = lambda: pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks")

        # Saisie : titre court + détail après « : »
        await pg.click('#fab')
        await pg.fill('#dumpText', "Faire un PowerPoint pour vendredi : 10 slides sur Zara, l'envoyer à Mme Durand\nEn attente de Karim pour le devis, relancer jeudi\nRanger le bureau")
        await pg.click('#dumpGo'); await pg.wait_for_timeout(500)
        t = await T(); pp = [x for x in t if x['title'] == 'Faire un PowerPoint'][0]
        ok('Saisie : titre court', pp['title'] == 'Faire un PowerPoint')
        ok('Saisie : détail rangé dans la fiche', pp.get('detail') == "10 slides sur Zara, l'envoyer à Mme Durand")
        ok('Saisie : 7 étapes proposées', len(pp.get('steps', [])) == 7)
        # Titre long (relu après le 1er enregistrement) écrit par un assistant : découpé, rien de perdu
        lou = [t for t in await T() if t['id'] == 'loulou1'][0]
        ok('Titre long découpé à la 1re phrase', lou['title'] == 'Préparer le dossier ACD109 PAC Leroy Merlin pour le comité de direction.')
        ok('Le reste est gardé dans le détail', lou['detail'].count('\n') >= 120 and 'Moodle' in lou['detail'])

        nxt = await pg.inner_text('#nextCard')
        ok('En attente : pas en prochaine action', 'Karim' not in nxt)

        # Carte : pastilles
        await pg.click('.tab[data-view=list]')
        card = await pg.inner_text('#allTasks .task:has-text("PowerPoint")')
        ok('Carte : étapes 0/7 et 📝 fiche', '0/7' in card and 'fiche' in card)
        ok('Carte : ⏳ en attente', '⏳ Karim' in await pg.inner_text('#allTasks .task:has-text("devis")'))

        # Recherche plein texte
        await pg.fill('#search', 'zara'); await pg.wait_for_timeout(250)  # recherche déclenchée après la frappe
        ok('Recherche dans le détail', 'PowerPoint' in await pg.inner_text('#allTasks') and 'Ranger' not in await pg.inner_text('#allTasks'))
        await pg.fill('#search', 'diapos'); await pg.wait_for_timeout(250)
        ok('Recherche dans les étapes', 'PowerPoint' in await pg.inner_text('#allTasks'))
        await pg.fill('#search', '')

        # Clic = fiche mission
        await pg.click('#allTasks .task:has-text("PowerPoint")'); await pg.wait_for_timeout(150)
        ok('Clic sur une tâche : la fiche s\'ouvre', await pg.is_visible('#missionSheet') and await pg.is_hidden('#editSheet'))
        ok('Fiche : titre, échéance, détail', 'Faire un PowerPoint' in await pg.inner_text('#mTitle') and 'J-4' in await pg.inner_text('#mEyebrow') and 'Zara' in await pg.inner_text('#mBody'))
        await pg.click('[data-step]'); await pg.wait_for_timeout(150)
        ok('Cocher une étape : 1/7', '1/7' in await pg.inner_text('#mBody'))
        ok('Toast : étape suivante annoncée', 'Suivante' in await pg.inner_text('#toast'))
        await pg.fill('#mStepNew', 'Demander le logo à Mme Durand'); await pg.press('#mStepNew', 'Enter'); await pg.wait_for_timeout(150)
        ok('Ajouter une étape (Entrée)', '1/8' in await pg.inner_text('#mBody') and 'logo' in await pg.inner_text('#mBody'))
        await pg.locator('.m-steps li', has_text='logo').locator('[data-step-del]').click(); await pg.wait_for_timeout(100)
        ok('Retirer une étape', '1/7' in await pg.inner_text('#mBody'))
        await pg.click('.toast-undo'); await pg.wait_for_timeout(100)
        ok('Annuler le retrait', '1/8' in await pg.inner_text('#mBody'))

        # Détail : écriture, mise en forme, sécurité
        await pg.click('[data-m=detail-edit]')
        await pg.fill('#mDetail', "# Attendus\n- **10 slides** max\n- [ ] demander le logo\n1. plan\nSujet : https://drive.google.com/file/abc\n<img src=x onerror=window.__pwn=1>\n[piège](javascript:alert(1))")
        await pg.click('[data-m=detail-save]'); await pg.wait_for_timeout(150)
        html = await pg.inner_html('#mBody .m-detail')
        ok('Détail : titres, listes, gras', '<h4>' in html and '<b>10 slides</b>' in html and '<ol>' in html and '☐' in html)
        ok('Détail : lien cliquable sûr', 'href="https://drive.google.com/file/abc"' in html and 'rel="noopener noreferrer"' in html)
        ok('Détail : aucun code exécuté, lien javascript neutralisé', not await pg.evaluate('window.__pwn') and 'javascript:' not in re.sub(r'>[^<]*<', '><', html) and '<img' not in html)

        # Liens
        await pg.fill('#mLinkUrl', 'javascript:alert(1)'); await pg.click('[data-m=link-add]'); await pg.wait_for_timeout(100)
        ok('Lien dangereux refusé', 'non valide' in await pg.inner_text('#toast'))
        await pg.fill('#mLinkUrl', 'https://docs.google.com/presentation/d/xyz'); await pg.fill('#mLinkLabel', 'Diaporama'); await pg.click('[data-m=link-add]'); await pg.wait_for_timeout(100)
        ok('Lien ajouté avec icône', '📁 Diaporama' in await pg.inner_text('.m-links'))

        # Rappel quotidien + fichier calendrier
        await pg.click('[data-freq=day]'); await pg.wait_for_timeout(100)
        ok('Rappel chaque jour : heure réglable', await pg.is_visible('#mRemTime'))
        async with pg.expect_download() as dl:
            await pg.click('[data-m=ics]')
        ics = open(await (await dl.value).path(), encoding='utf-8', newline='').read().replace('\r\n ', '')
        ok('Calendrier : titre court seul', 'SUMMARY:Faire un PowerPoint\r\n' in ics and 'SUMMARY:🔔 Faire un PowerPoint\r\n' in ics)
        ok('Calendrier : rappel quotidien jusqu\'à l\'échéance', 'RRULE:FREQ=DAILY;UNTIL=20261218T235959' in ics)
        ok('Calendrier : prochaine étape et étapes', 'Prochaine étape : Faire le plan' in ics and '☑ Relire la consigne' in ics)
        m = re.search(r'Ouvrir la fiche : (\S+?)(?:\\n|\r\n)', ics)
        ok('Calendrier : lien vers la fiche', bool(m))
        link = m.group(1).replace('http://localhost:8766/#', URL + '#') if m else URL

        # Épingler -> prochaine action
        await pg.keyboard.press('Escape'); await pg.click('.tab[data-view=list]')
        await pg.click('#allTasks .task:has-text("Ranger le bureau")'); await pg.click('[data-m=pin]'); await pg.wait_for_timeout(100)
        await pg.keyboard.press('Escape'); await pg.click('.tab[data-view=now]')
        ok('Épinglée : devient la prochaine action', 'Ranger le bureau' in await pg.inner_text('#nextCard .title'))
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("Ranger le bureau")'); await pg.click('[data-m=pin]'); await pg.keyboard.press('Escape')

        # Prochaine étape sur la carte « Ta prochaine action »
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("ACD109")'); await pg.click('[data-m=pin]'); await pg.keyboard.press('Escape')
        await pg.click('.tab[data-view=now]')
        ok('Long détail : la carte reste courte (pas de détail)', 'point 5' not in await pg.inner_text('#nextCard') and 'Moodle' not in await pg.inner_text('#nextCard'))
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("ACD109")')
        ok('Long détail : replié avec « Voir tout »', await pg.locator('.m-detail.clamp').count() == 1 and await pg.locator('[data-m=unclamp]').count() == 1)
        await pg.click('[data-m=suggest]'); await pg.wait_for_timeout(100)
        ok('Proposer des étapes (dossier)', await pg.locator('.m-steps li').count() >= 5)
        await pg.keyboard.press('Escape'); await pg.click('.tab[data-view=now]')
        ok('Carte : prochaine étape affichée', 'Étape 1/' in await pg.inner_text('#nextCard'))
        await pg.click('[data-step-next]'); await pg.wait_for_timeout(150)
        ok('« ✓ Étape faite » depuis la carte', 'Étape 2/' in await pg.inner_text('#nextCard'))

        # En attente : relance
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("devis")')
        ok('Fiche : bandeau en attente', 'En attente de Karim' in await pg.inner_text('#mBody'))
        await pg.click('[data-m=wait-relance]'); await pg.wait_for_timeout(100)
        t = await T(); w = [x for x in t if 'devis' in x['title']][0]
        ok('« J\'ai relancé » : relance dans 3 jours', w['waitingFor']['followUp'] == '2026-12-17' and w['waitingFor']['since'] == '2026-12-14')
        await pg.click('[data-m=wait-done]'); await pg.wait_for_timeout(100)
        t = await T(); w = [x for x in t if 'devis' in x['title']][0]
        ok('« C\'est reçu » : revient dans la liste', 'waitingFor' not in w)
        await pg.click('[data-m=edit]'); await pg.wait_for_timeout(100)
        ok('Fiche → modifier date, durée…', await pg.is_visible('#editSheet'))
        await pg.keyboard.press('Escape')

        # Lien du rappel, ouvert ici (tâche présente) : fiche vivante
        await pg.goto(link); await pg.wait_for_timeout(300)
        ok('Lien : fiche vivante si la tâche est sur l\'appareil', await pg.is_visible('#missionSheet') and await pg.locator('#mBody button[data-step]').count() >= 7)
        ok('Lien : adresse nettoyée après ouverture', '#m=' not in pg.url)

        # Lien ouvert dans un navigateur vide (comme Safari sur iPhone)
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR')
        pg2 = await ctx2.new_page(); errs2 = []
        pg2.on('pageerror', lambda e: errs2.append(str(e)))
        await pg2.goto(link); await pg2.wait_for_timeout(300)
        body = await pg2.inner_text('#mBody')
        ok('Lien sans données : la fiche s\'affiche quand même', await pg2.is_visible('#missionSheet') and 'Faire un PowerPoint' in await pg2.inner_text('#mTitle') and 'Faire le plan' in body)
        ok('Lien sans données : explication claire', 'écran d\'accueil' in body)
        await pg2.goto(URL + '#m=abime!!'); await pg2.wait_for_timeout(200)
        await pg2.goto(URL + '#m=QUJDRA'); await pg2.wait_for_timeout(200)
        ok('Lien abîmé : message, pas de plantage', 'abîmé' in await pg2.inner_text('#toast') and not errs2)

        # Mes modèles d'étapes : enregistrer depuis une fiche, puis réutilisation automatique
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-view=list]'); await pg.click('#allTasks .task:has-text("PowerPoint")')
        pg.once('dialog', lambda d: asyncio.ensure_future(d.accept('powerpoint, diapo')))
        await pg.click('[data-m=save-tpl]'); await pg.wait_for_timeout(200)
        ok('« En faire un modèle » depuis une fiche', 'Modèle enregistré' in await pg.inner_text('#toast'))
        await pg.keyboard.press('Escape')
        await pg.click('.tab[data-view=now]'); await pg.click('#fab'); await pg.fill('#dumpText', 'PowerPoint marketing pour lundi'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        t = await T(); nw = [x for x in t if x['title'].startswith('PowerPoint marketing')][0]
        ok('Nouvelle mission : reprend mes étapes (8, dont le logo)', len(nw.get('steps', [])) == 8 and any('logo' in x['text'] for x in nw['steps']))
        await pg.click('.tab[data-view=settings]'); await pg.click('[data-sec-open=modeles]')
        ok('Réglages : mes modèles listés', 'Diaporama' in await pg.inner_text('#templates') and 'modifié' in await pg.inner_text('#templates'))
        row = pg.locator('[data-tid=diaporama]')
        await row.locator('summary').click(); await row.locator('[data-tpl-reset]').click(); await pg.wait_for_timeout(150)
        ok('Rétablir le modèle d\'origine', 'modifié' not in await pg.inner_text('[data-tid=diaporama] summary'))
        row = pg.locator('[data-tid=voyage]')
        await row.locator('summary').click(); await row.locator('[data-tpl-hide]').click(); await pg.wait_for_timeout(150)
        ok('Masquer un modèle', await pg.locator('[data-tid=voyage]').count() == 0 and await pg.locator('[data-tpl-show=voyage]').count() == 1)
        await pg.click('#addTpl'); await pg.wait_for_timeout(100)
        nr = pg.locator('.tpl-row[open]')
        await nr.locator('[data-tf=name]').fill('Séance de sport'); await nr.locator('[data-tf=keywords]').fill('seance, salle')
        await nr.locator('[data-tf=steps]').fill('Préparer le sac\nÉchauffement\nSéance'); await nr.locator('[data-tpl-save]').click(); await pg.wait_for_timeout(150)
        ok('Créer un modèle à moi', 'Séance de sport' in await pg.inner_text('#templates') and 'à toi' in await pg.inner_text('#templates'))
        await pg.click('.tab[data-view=now]'); await pg.click('#fab'); await pg.fill('#dumpText', 'séance à la salle demain'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        t = await T(); se = [x for x in t if 'alle' in x['title'] and 'éance' in x['title']][0]
        ok('Mon modèle s\'applique à la saisie', [x['text'] for x in se.get('steps', [])] == ['Préparer le sac', 'Échauffement', 'Séance'])
        # Touche E : modifier directement (PC)
        await pg.click('.tab[data-view=list]'); await pg.focus('#allTasks .task'); await pg.keyboard.press('e'); await pg.wait_for_timeout(100)
        ok('Touche E : modification directe', await pg.is_visible('#editSheet'))
        await pg.keyboard.press('Escape')
        await pg.focus('#allTasks .task'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(100); await pg.keyboard.press('e'); await pg.wait_for_timeout(100)
        ok('Touche E depuis la fiche', await pg.is_visible('#editSheet') and await pg.is_hidden('#missionSheet'))
        await pg.keyboard.press('Escape')

        ok('Aucune erreur JavaScript', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())
n = sum(1 for _, c in results if c)
print(f"\n{n}/{len(results)} OK")
