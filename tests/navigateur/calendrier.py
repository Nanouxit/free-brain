# Agenda › Mois : grille, périodes, jour choisi, navigation, ajout sur un jour, mobile et PC.
# Lancer depuis la racine : python3 -m http.server 8766  puis  python3 tests/navigateur/calendrier.py
import asyncio
from playwright.async_api import async_playwright
URL = 'http://localhost:8766/index.html'
res = []
def ok(n, c, i=''):
    res.append((n, bool(c))); print(('✓ ' if c else '✗ ') + n + ('' if c else f'  [{i}]'))
def fixed(y, m, d, h): return f"(()=>{{const R=Date; const fx=new R({y},{m},{d},{h},0).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{{constructor(...a){{if(a.length)super(...a);else super(R.now()+off)}} static now(){{return R.now()+off}}}};}})()"
DUMP = """Rdv dentiste aujourd'hui à 14h30
Rendre le dossier PAC le 5 janvier
Payer le loyer le 5 janvier
Appeler la banque le 5 janvier
Envoyer le CV le 5 janvier
ma mère part le 26 décembre et revient le 2 janvier
Réviser le partiel de droit le 28 décembre
acheter du pain"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris')
        await ctx.add_init_script(fixed(2026, 11, 29, 10))  # mardi 29 déc. 2026, 10 h
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        await pg.goto(URL)
        await pg.click('#fab'); await pg.fill('#dumpText', DUMP); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-view=list]')
        ok('Liste par défaut', await pg.is_visible('#allTasks') and await pg.is_hidden('#monthCal') and await pg.get_attribute('[data-amode=list]', 'aria-pressed') == 'true')
        await pg.click('[data-amode=month]'); await pg.wait_for_timeout(100)
        ok('Mois : grille affichée, liste masquée', await pg.is_visible('#monthCal') and await pg.is_hidden('#allTasks'))
        ok('Titre du mois', 'décembre 2026' in (await pg.inner_text('.cal-head h2')).lower())
        ok('Semaine commence le lundi', (await pg.locator('.cal-wd').first.inner_text()).lower().startswith('lun'))
        cells = await pg.locator('.cal-d').count()
        ok('Grille de semaines complètes (35 ou 42 cases)', cells in (35, 42), cells)
        ok("Aujourd'hui marqué et choisi", await pg.locator('.cal-d.today').get_attribute('data-cal-day') == '2026-12-29' and await pg.locator('.cal-d.sel').get_attribute('data-cal-day') == '2026-12-29')
        ok("Rdv d'aujourd'hui : 1 point le 29", await pg.locator('[data-cal-day="2026-12-29"] .cal-dots i').count() == 1)
        ok('Partiel du 28 : passé, marqué en retard', 'late' in (await pg.get_attribute('[data-cal-day="2026-12-28"]', 'class')))
        per = [await pg.locator(f'[data-cal-day="2026-12-{d}"]').get_attribute('class') for d in (25, 26, 29, 31)]
        ok('Période : bande du 26 au 31 décembre, pas le 25', 'per' not in per[0].split() and 'per-start' in per[1] and 'per' in per[2].split() and 'per' in per[3].split(), per)
        aria = await pg.get_attribute('[data-cal-day="2026-12-29"]', 'aria-label')
        ok('Case lisible au lecteur d\'écran', 'mardi 29 décembre' in aria and '1 tâche' in aria and '1 période' in aria, aria)
        panel = await pg.inner_text('#calDay')
        ok('Panneau du jour : rendez-vous et période en cours', 'Rdv dentiste' in panel and 'déplacement' in panel.lower(), panel[:120])
        # Mois suivant
        await pg.click('[data-cal=next]'); await pg.wait_for_timeout(80)
        ok('Mois suivant : janvier 2027 + bouton « Aujourd\'hui »', 'janvier 2027' in (await pg.inner_text('.cal-head h2')).lower() and await pg.locator('[data-cal=today]').count() == 1)
        ok('Période continue en janvier, finit le 2', 'per-end' in await pg.get_attribute('.cal-d:not(.out)[data-cal-day="2027-01-02"]', 'class') and 'per' not in (await pg.get_attribute('[data-cal-day="2027-01-03"]', 'class')).split())
        d5 = pg.locator('[data-cal-day="2027-01-05"]')
        ok('5 janvier : 3 points + « +1 »', await d5.locator('.cal-dots i').count() == 3 and '+1' in await d5.locator('.cal-dots').inner_text())
        await d5.click(); await pg.wait_for_timeout(80)
        ok('Choisir un jour : ses 4 tâches dessous', await pg.locator('#calDay .task').count() == 4 and 'mardi 5 janvier' in (await pg.inner_text('#calDay h3')).lower())
        await pg.locator('#calDay .task').first.click(); await pg.wait_for_timeout(150)
        ok('Toucher une tâche ouvre sa fiche', await pg.is_visible('#missionSheet'))
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(80)
        d7 = pg.locator('[data-cal-day="2027-01-07"]'); await d7.click()
        ok('Jour vide : message clair', 'Rien de prévu' in await pg.inner_text('#calDay'))
        await pg.click('[data-add-day="2027-01-07"]'); await pg.wait_for_timeout(150)
        val = await pg.input_value('#dumpText'); caret = await pg.evaluate("document.getElementById('dumpText').selectionStart")
        ok('« Ajouter ce jour-là » : date pré-écrite, curseur devant', val == ' le 7 janvier 2027' and caret == 0, (val, caret))
        await pg.keyboard.type('Acheter un cadeau pour Inès'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        t = await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).tasks.find(x => x.title.startsWith('Acheter un cadeau'))")
        ok('La tâche ajoutée tombe le bon jour', t and t['due'] == '2027-01-07', t and t.get('due'))
        await pg.click('.tab[data-view=list]'); await pg.wait_for_timeout(80)
        ok('Le jour reste choisi après l\'ajout', await pg.locator('#calDay .task').count() == 1)
        await pg.click('[data-cal=today]'); await pg.wait_for_timeout(80)
        ok('« Aujourd\'hui » revient à décembre', 'décembre 2026' in (await pg.inner_text('.cal-head h2')).lower() and await pg.locator('[data-cal=today]').count() == 0)
        await pg.click('[data-cal=prev]'); await pg.wait_for_timeout(80)
        ok('Mois précédent : novembre 2026 (sans tâche, sans erreur)', 'novembre 2026' in (await pg.inner_text('.cal-head h2')).lower())
        # Recherche dans le mois
        await pg.click('[data-cal=today]'); await pg.fill('#search', 'dentiste'); await pg.wait_for_timeout(300)
        ok('La recherche filtre aussi le calendrier', await pg.locator('[data-cal-day="2026-12-28"] .cal-dots i').count() == 0 and await pg.locator('[data-cal-day="2026-12-29"] .cal-dots i').count() == 1)
        await pg.fill('#search', ''); await pg.wait_for_timeout(200)
        # Mémorisé
        await pg.reload(); await pg.click('.tab[data-view=list]'); await pg.wait_for_timeout(100)
        ok('Mode « Mois » retenu au rechargement', await pg.is_visible('#monthCal'))
        await pg.click('[data-amode=list]')
        ok('Retour à la liste', await pg.is_visible('#allTasks') and await pg.is_hidden('#monthCal'))
        await ctx.close()

        # PC : titres dans les cases
        ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='fr-FR', timezone_id='Europe/Paris')
        await ctx.add_init_script(fixed(2026, 11, 29, 10))
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.click('#fab'); await pg.fill('#dumpText', DUMP); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-view=list]'); await pg.click('[data-amode=month]'); await pg.click('[data-cal=next]'); await pg.wait_for_timeout(100)
        d5 = pg.locator('[data-cal-day="2027-01-05"]')
        ok('PC : titres visibles dans la case (2 + « +2 »)', await d5.locator('.cal-t').count() == 2 and await d5.locator('.cal-t').first.is_visible() and '+2' in await d5.locator('.cal-more').inner_text())
        ok('PC : points masqués au profit des titres', await d5.locator('.cal-dots').is_hidden())
        # Données piégées : un titre avec du HTML ne s'exécute pas
        await pg.click('#fab'); await pg.fill('#dumpText', '<img src=x onerror="window.__pwn=1"> le 5 janvier'); await pg.click('#dumpGo'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-view=list]'); await pg.wait_for_timeout(100)
        ok('Titre piégé affiché comme du texte', not await pg.evaluate('window.__pwn') and await pg.locator('.cal-t img').count() == 0)
        await ctx.close()
        ok('Aucune erreur JavaScript', not errs, errs[:3])
        await b.close()

asyncio.run(main())
n = sum(1 for _, c in res if c)
print(f"\n{n}/{len(res)} OK")
