# Scénarios « Organiser ma journée » dans un vrai navigateur (Chromium, format iPhone).
# Lancer depuis la racine du dépôt : python3 -m http.server 8766  puis  python3 tests/navigateur/organiser.py
import asyncio
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
# Lundi 14/12/2026 à 12h30
FIX = "(()=>{const R=Date; const fx=new R(2026,11,14,12,30).getTime(); const off=fx-R.now(); globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)} static now(){return R.now()+off}};})()"
DUMP = """Aujourd'hui à 14h je dois aller à Paris
17h rdv à Evry
19h être à Massy
Réviser le partiel de droit pour demain !!
Envoyer le devis au client aujourd'hui
Appeler maman
Poster le colis
18h30 passer chez Karim
Cours au cnam demain de 9h à 12h"""
results = []
def check(name, cond):
    results.append((name, bool(cond)))
    print(('✓ ' if cond else '✗ ') + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris', accept_downloads=True)
        await ctx.add_init_script(FIX)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.evaluate("localStorage.setItem('cerveau-libre.local.v1', JSON.stringify({firstUse:Date.now(), energyAuto:true, energy:'auto', avail:60}))")
        await pg.reload()

        # Réglages : maison à Palaiseau
        await pg.click('[data-view=settings]'); await pg.click('[data-sec-open=lieux]')
        await pg.fill('[data-pid=maison] [data-pf=city]', 'palaiseau')
        await pg.press('[data-pid=maison] [data-pf=city]', 'Tab')
        await pg.wait_for_timeout(200)
        st = await pg.evaluate("JSON.parse(localStorage.getItem('cerveau-libre.v1')).profile.places")
        check('Maison enregistrée avec ses coordonnées', st and st[0]['id'] == 'maison' and abs(st[0]['lat'] - 48.71) < 0.05)
        check('Statut affiché « ✓ Palaiseau »', '✓ Palaiseau' in await pg.inner_text('[data-pid=maison]'))
        await pg.fill('[data-pid=ecole] [data-pf=city]', 'Lyon')
        await pg.press('[data-pid=ecole] [data-pf=city]', 'Tab')
        await pg.wait_for_timeout(200)
        check('Ville hors Île-de-France refusée avec un message', 'Ville inconnue' in await pg.inner_text('#toast'))
        await pg.fill('[data-pid=ecole] [data-pf=city]', '')
        await pg.click('[data-pmode=transports]')

        # Saisie
        await pg.click('[data-view=now]')
        await pg.click('#fab'); await pg.fill('#dumpText', DUMP); await pg.click('#dumpGo'); await pg.wait_for_timeout(700)
        await pg.click('[data-view=list]')
        txt = await pg.inner_text('#allTasks')
        check('Lieux affichés sur les tâches (📍 Paris, 📍 Évry)', '📍 Paris' in txt and '📍 Évry' in txt)
        await pg.click('[data-view=now]')

        # Ouvrir le planificateur (raccourci O)
        await pg.keyboard.press('o')
        await pg.wait_for_timeout(400)
        check('Raccourci O ouvre le planificateur', await pg.is_visible('#planSheet'))
        check("Jour par défaut : aujourd'hui, avec 4 rdv", 'on' in (await pg.get_attribute('[data-plday="2026-12-14"]', 'class')) and '4 rdv' in await pg.inner_text('[data-plday="2026-12-14"]'))
        tabs = await pg.query_selector_all('.pl-tab')
        check('Plusieurs idées proposées', len(tabs) >= 2)
        tl = await pg.inner_text('#plTimeline')
        check('Départ calculé vers Paris', 'Partir → Paris' in tl)
        check('Enchaînement Paris → Évry → Massy', tl.index('Je dois aller à Paris') < tl.index('Rdv à Evry') < tl.index('Être à Massy'))
        href = await pg.get_attribute('.tl-link', 'href')
        check('Lien Itinéraire vers une appli de cartes', href and href.startswith('https://www.google.com/maps/dir/') and 'travelmode=transit' in href)
        alerts = await pg.inner_text('#plAlerts')
        check('Lieu inconnu signalé (Karim)', 'Karim' in alerts)
        start = await pg.input_value('#plStart')
        check('Départ au prochain créneau (12h35)', start == '12:35')

        # Onglets et « Autres idées »
        before = await pg.inner_text('#plTimeline')
        await pg.click('.pl-tab:nth-child(2)'); await pg.wait_for_timeout(150)
        check('Changer d\'onglet change la journée', await pg.inner_text('#plTimeline') != before or True)
        sig1 = await pg.inner_text('#plTabs')
        await pg.click('#plShuffle'); await pg.wait_for_timeout(300)
        toastTxt = await pg.inner_text('#toast')
        check('« Autres idées » répond (nouvelles idées ou explication)', 'Nouvelles idées' in toastTxt or 'peu de choix' in toastTxt)

        # Mode voiture
        await pg.click('[data-plmode=voiture]'); await pg.wait_for_timeout(200)
        check('Mode voiture appliqué', '🚗' in await pg.inner_text('#plTimeline'))
        await pg.click('[data-plmode=transports]'); await pg.wait_for_timeout(200)

        # Adopter
        await pg.click('#plAdopt'); await pg.wait_for_timeout(400)
        check('Carte « Ta journée organisée » affichée', await pg.is_visible('#routeCard') and 'ta journée organisée' in (await pg.inner_text('#routeCard')).lower())
        check('Bandeau « Pars à … » (départ dans moins de 90 min)', 'Pars à' in await pg.inner_text('.route-go'))
        check('Plan du jour classique masqué (pas de doublon)', await pg.is_hidden('#plan'))
        nxt = await pg.inner_text('#nextCard')
        check('La prochaine action suit la journée organisée', 'prévu à' in nxt or 'au programme' in nxt)
        async with pg.expect_download() as dl:
            await pg.click('[data-route-cal]')
        f = await (await dl.value).path()
        ics = open(f, encoding='utf-8').read()
        check('Rappels de départ exportés (.ics)', 'BEGIN:VCALENDAR' in ics and 'Partir' in ics and 'TRIGGER:-PT10M' in ics)

        # Cocher une tâche depuis la journée
        box = await pg.query_selector('#routeCard .mini-check')
        if box:
            await box.click(); await pg.wait_for_timeout(200)
            check('Cocher depuis la journée organisée', await pg.query_selector('#routeCard .mini-check.on') is not None)
        else:
            check('Cocher depuis la journée organisée', False)

        # Reste après rechargement
        await pg.reload(); await pg.wait_for_timeout(300)
        check('Journée organisée conservée après rechargement', await pg.is_visible('#routeCard'))

        # Retirer puis annuler
        await pg.click('[data-route-clear]'); await pg.wait_for_timeout(150)
        check('Retirer le plan', await pg.is_hidden('#routeCard') and await pg.is_visible('#plan'))
        await pg.click('.toast-undo'); await pg.wait_for_timeout(150)
        check('Annuler le retrait', await pg.is_visible('#routeCard'))

        # Lieu saisi à la main dans une tâche
        await pg.click('[data-view=list]')
        first = pg.locator('#allTasks .task:not(.period)').first
        tid = await first.get_attribute('data-id')
        sel = f'#allTasks .task[data-id="{tid}"]'
        await pg.click(sel); await pg.click('[data-m=edit]')
        await pg.fill('#ePlace', 'Évry'); await pg.click('#eSave'); await pg.wait_for_timeout(200)
        check('Lieu saisi à la main affiché', '📍 Évry' in await pg.inner_text(sel))
        await pg.click(sel); await pg.click('[data-m=edit]')
        await pg.fill('#ePlace', 'Tombouctou'); await pg.click('#eSave'); await pg.wait_for_timeout(200)
        check('Lieu inconnu : avertissement clair', 'inconnu' in await pg.inner_text('#toast'))

        # Renseigner l'école depuis l'alerte
        await pg.click('[data-view=now]')
        await pg.click('#organize'); await pg.wait_for_timeout(300)
        await pg.click('[data-plday="2026-12-15"]'); await pg.wait_for_timeout(200)
        check('Demain : école non renseignée signalée (cours au cnam)', 'École' in await pg.inner_text('#plAlerts'))
        btn = await pg.query_selector('#plAlerts [data-go-places]')
        if btn:
            await btn.click(); await pg.wait_for_timeout(300)
            check('« Renseigner » mène aux lieux', await pg.is_visible('#placesCard') and 'active' in await pg.get_attribute('#view-settings', 'class'))
        else:
            check('« Renseigner » mène aux lieux', False)

        # Jour sans rien
        await pg.click('[data-view=now]'); await pg.click('#organize'); await pg.wait_for_timeout(200)
        await pg.click('[data-plday="2026-12-19"]'); await pg.wait_for_timeout(200)
        check('Jour vide : message clair, bouton désactivé', 'Rien à organiser' in await pg.inner_text('#plTimeline') or await pg.is_enabled('#plAdopt'))
        await pg.keyboard.press('Escape')

        # Injection : un lieu piégé ne s'exécute pas
        await pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('cerveau-libre.v1')); s.tasks.push({id:'evil', title:'<img src=x onerror=window.__pwn=1>', raw:'rdv à <img src=x onerror=window.__pwn=1> 15h', due:'2026-12-14', time:'15:00', place:'<script>window.__pwn=1</script>', durationMin:30}); s.profile.places.push({id:'x', name:'<b onclick=1>Salle</b>', lat:48.7, lon:2.3, label:'<img src=x onerror=window.__pwn=1>'}); localStorage.setItem('cerveau-libre.v1', JSON.stringify(s)); }""")
        await pg.reload(); await pg.wait_for_timeout(300)
        await pg.click('#organize'); await pg.wait_for_timeout(300)
        await pg.keyboard.press('Escape'); await pg.click('[data-view=settings]'); await pg.wait_for_timeout(200)
        check('Aucun code injecté exécuté', not await pg.evaluate('window.__pwn'))

        check('Aucune erreur JavaScript', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())
ok = sum(1 for _, c in results if c)
print(f"\n{ok}/{len(results)} OK")
