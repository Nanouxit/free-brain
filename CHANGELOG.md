# Historique des versions

## Version 11 : calendrier du mois et réglages en rubriques

- **📆 Agenda › Mois** : bascule « Liste | Mois » (retenue d'une fois sur l'autre). Grille du lundi au dimanche ; un point par tâche à la couleur de son quadrant sur téléphone, les titres directement dans les cases sur PC ; les périodes (absence, stage) en bande continue ; les jours passés avec une tâche non faite en rouge. Toucher un jour affiche ses tâches et ses périodes ; « ＋ Ajouter ce jour-là » ouvre la saisie avec la date déjà écrite. La recherche filtre aussi le calendrier.
- **⚙️ Réglages en rubriques** : sur téléphone, un sommaire de 7 rubriques (Priorités, Modèles, Lieux, Synchro et Siri, IA, Apparence, Sauvegarde) qui montre l'état de chacune sans l'ouvrir (« Synchro : active », « Sauvegarde : jamais faite » en orange…), puis « ← Réglages » pour revenir. Sur PC, le sommaire reste à gauche. Les liens « Activer la synchro » et « Renseigner mes lieux » ouvrent directement la bonne rubrique.
- **Dates mieux comprises** : une période déjà commencée (« ma mère part le 26 décembre et revient le 2 janvier », écrit le 29) garde son vrai début au lieu d'être repoussée à l'an prochain ; une date sans année passée depuis 7 jours ou moins est considérée comme **en retard**, plus comme l'année suivante.
- **Notifications** : elles prennent toute la largeur utile sur téléphone (elles s'affichaient en bandeau étroit).
- **Tests** : 266 tests du moteur, 29 scénarios « calendrier », 36 scénarios « design ».

---

## Version 10 : refonte complète de l'interface

- **Nouvelle identité « Encre & Iris »** : une seule palette (iris pour l'action, rouge = urgent, ambre = bientôt, vert = fait), espacements sur une grille de 4 px, 4 rayons, 3 ombres. Thème **Auto / Clair / Sombre** dans Réglages › Apparence. Tous les textes atteignent le contraste WCAG AA dans les deux thèmes (vérifié par un test).
- **Navigation au pouce** : sur téléphone, les onglets passent en bas avec des icônes ; sur PC, ils restent en haut et « Maintenant » s'affiche sur deux colonnes (ce que je fais | ce qui arrive). Réglages sur deux colonnes sur PC.
- **Écran « Maintenant » allégé** : boutons du plan regroupés, aide de saisie repliée, échéances en bande défilante sur téléphone.
- **Retours immédiats** : squelettes pendant le tri et le développement IA, boutons « occupé » (tri, synchro), notifications avec icône (succès, erreur, info), légère vibration en cochant, compteur en direct dans « Vide ta tête » (« 5 tâches détectées · 3 avec une date · 1 période »).
- **États vides utiles** : chaque écran vide propose l'action suivante ; recherche sans résultat avec « Effacer la recherche ».
- **Réglages plus sûrs** : pseudo, dépôt, jeton et clé vérifiés pendant la frappe ; espaces collés retirés ; plus de majuscule automatique de l'iPhone sur ces champs.
- **Accessibilité** : lien « Aller au contenu », focus gardé dans les fenêtres et rendu au bouton d'origine, onglets annoncés, animations coupées si le téléphone le demande.
- **Ouverture instantanée** : l'appli se charge depuis le cache ; une barre « Nouvelle version — Recharger » propose les mises à jour au lieu de les imposer.
- **Code** : `app.js` découpé (`ui.js`, `store.js`, `github.js`), index des tâches par identifiant, recherche sans recalcul à chaque lettre, une seule feuille de style organisée en jetons / base / mise en page / composants / écrans / mouvement. Charte dans `docs/design-system.md`.
- **Tests** : 57 tests du design (contrastes, grille), 30 nouveaux scénarios navigateur (navigation mobile et PC, thème, squelettes, validation, écran de 320 px sans débordement) ; toutes les suites existantes repassent.

---

## Version 9 : bilan de la semaine et ajout rapide (Siri, partage)

- **🗓 Bilan de la semaine** : une phrase de synthèse, ce qui est fait (par domaine), ce qui a glissé (en retard ou reporté au moins 2 fois) avec « Demain », « Lundi pro » ou « Lâcher » en un geste, qui tu attends (et qui relancer), les 7 prochains jours avec les **jours chargés** repérés (plus de 6 h prévues). Bandeau automatique le dimanche soir et le lundi ; toujours accessible depuis Agenda. « 📋 Copier le bilan » et « 🧭 Organiser demain ».
- **📥 Boîte de réception (raccourci Siri)** : un raccourci iPhone (guide pas à pas dans Réglages, adresse pré-remplie, bouton « Tester ») dépose ta phrase comme une issue dans ton dépôt de données privé. À chaque synchro (ouverture de l'appli, puis toutes les 10 min), l'appli la range (titre court, détail, étapes) et ferme l'issue. Même tâche sur tous tes appareils, jamais de doublon. Il faut ajouter au jeton le droit « Issues : Read and write ».
- **Partager vers l'appli** (PC avec Edge/Chrome, Android) : texte, lien ou titre partagés ouvrent la saisie déjà remplie ; `?ajout=texte` fait pareil (favori, raccourci). Sur iPhone, Apple ne le permet pas aux applis web : c'est le raccourci Siri qui prend le relais.
- **Tests** : 260 tests du moteur ; 26 scénarios navigateur avec un GitHub simulé (import, fermeture, doublons, droits manquants, partage piégé).

---

## Version 8 : « ✨ Développer avec Gemini » et historique des missions

- **✨ Développer** (dans la fiche, si l'IA est activée) : Gemini rédige l'objectif, ce qu'il faut vérifier (consignes, format, destinataire…), les points d'attention et 5 à 8 étapes. Règle stricte : aucun fait inventé ; ce qui manque est listé « à vérifier ». Le détail est **ajouté à la suite** du tien, les étapes ne remplacent jamais des étapes déjà commencées, et tout s'annule en un toucher.
- **Confidentialité** : avant le premier envoi, l'appli rappelle que l'offre gratuite de Gemini peut servir à Google pour améliorer ses modèles. Pour une mission du domaine Alternance / travail, l'avertissement (pas de noms de clients, de prix, d'appels d'offres) revient **à chaque fois**.
- **📚 Historique** (Agenda › Fait › Historique complet) : toutes les missions terminées, par mois, avec compteurs (ce mois-ci, cette semaine), recherche dans le détail et filtre par domaine. Un toucher rouvre la fiche, « ← Historique » pour revenir.
- **Détail** : une ligne « --- » s'affiche comme un séparateur.
- **Tests** : 251 tests du moteur ; 21 scénarios dans le navigateur avec des réponses Gemini simulées (rien n'est envoyé), dont les erreurs et l'avertissement Alternance.

---

## Version 7 : tes modèles d'étapes

- **Mes modèles d'étapes** (Réglages) : modifie les étapes proposées par l'appli, masque celles qui ne te servent pas, crée les tiennes (mots déclencheurs, étapes, durée habituelle). Tes modèles passent devant ceux de l'appli et se synchronisent entre tes appareils.
- **« 💾 En faire un modèle »** dans une fiche : les étapes d'une vraie mission deviennent le modèle des prochaines missions du même genre.
- **Deux modèles en plus** : note de synthèse (constat, analyse, projection) et oral de groupe (diaporama + conducteur : qui dit quoi, quand).
- **Sur PC, touche E** : modifier directement une tâche (depuis la liste ou depuis sa fiche) ; Entrée ou un clic ouvre toujours la fiche.
- **Tests** : 240 tests du moteur, 52 scénarios « fiche » dans le navigateur.

---

## Version 6 : titre court, fiche mission derrière

- **Titre court, détail derrière** : le titre est ce qui s'affiche dans les rappels et le plan ; un clic sur une tâche ouvre sa **fiche mission** : détail mis en forme (titres, listes, gras, liens), étapes à cocher avec barre de progression, liens et fichiers, personne, lieu.
- **Plus de titres de 300 lignes** : un titre trop long ou sur plusieurs lignes (écrit à la main ou par un assistant dans le fichier de synchro) est coupé à la première phrase ; tout le reste part dans le détail, rien n'est perdu.
- **Correctif important** : jusqu'ici, la synchronisation effaçait les champs inconnus de l'appli et coupait les titres à 300 caractères. Le détail, les étapes et les liens sont maintenant conservés.
- **Étapes proposées automatiquement** pour les missions reconnues (diaporama, oral, dossier, révisions, candidature, entretien, devis, démarche administrative, voyage, déménagement), avec une durée réaliste. Rien pour les actions ponctuelles (« envoyer le devis », « appeler la banque »).
- **Saisie** : « titre : détail » range le détail dans la fiche ; la personne (« appeler Sophie », « avec M. Dupont ») est repérée.
- **La prochaine étape partout** : sur la carte « Ta prochaine action » (avec « ✓ Étape faite »), en mode Focus et dans les rappels.
- **Rappels qui mènent à la fiche** : dans le calendrier, le titre seul s'affiche ; en ouvrant l'événement, la prochaine étape, le détail, les étapes et un lien « Ouvrir la fiche ». La fiche voyage dans le lien : elle s'affiche même dans Safari, qui ne voit pas les données de l'appli installée.
- **Rappels fréquents sans doublons** : « Me le rappeler chaque jour / chaque semaine » jusqu'à l'échéance, en un seul événement répété.
- **En attente de quelqu'un** : la tâche sort de ta liste d'actions jusqu'à la relance (3 jours par défaut), puis revient avec « Relance Karim ». Boutons « J'ai relancé » et « C'est reçu ».
- **Épingler** : une tâche épinglée passe devant tout (grenouille du jour).
- **Recherche plein texte** : titres, détails, étapes, personnes, liens, tâches faites comprises.
- **Format documenté** pour écrire directement dans le fichier de synchro : `docs/format-taches.md`.
- **Tests** : 33 tests du moteur en plus (232) et 43 scénarios dans le navigateur (`fiche.py`), dont la sécurité du détail (aucun code exécuté, liens dangereux refusés).

---

## Version 5 : organiser ma journée (ordre logique, lieux, trajets)

- **🧭 Organiser ma journée** : l'app enchaîne rendez-vous, trajets et tâches dans un ordre logique, et calcule l'heure de départ de chaque trajet.
- **Plusieurs idées, et « 🔀 Autres idées »** : Priorités d'abord, Moins de trajets, Un maximum de choses, Journée tranquille. Chaque clic propose des combinaisons nouvelles tant qu'il en existe ; sinon l'app le dit au lieu de répéter.
- **Alertes claires** : « il te manque ≈ 40 min pour aller de Paris à Évry », « c'est serré, 5 min d'avance (10 conseillées avant un train) ». La marge s'adapte : 5 min pour un rendez-vous, 10 min pour un train, 1 h pour un avion.
- **Les petites tâches trouvent leur place dans le flux** : courses, colis, pharmacie ou banque se font **en passant**, près de là où tu es ; appels et messages se font **pendant les trajets** en transports ; les grosses tâches sont **découpées** dans les créneaux libres.
- **Ne rien oublier** : ce qui est urgent mais ne rentre pas dans la journée est listé, et reste en tête de ta liste.
- **Ta journée organisée** sur l'écran Maintenant : bandeau « Pars à 13h00 → Paris », tâches à cocher, ta prochaine action suit le plan. **📅 Rappels** exporte les départs (alarme 10 min avant et à l'heure).
- **Mes lieux** : maison, école, travail et lieux perso (ville ou « 📍 Ici »). 1 270 communes d'Île-de-France et les grandes gares reconnues **hors ligne** : aucune donnée de position n'est envoyée sur Internet. Champ **Lieu** dans chaque tâche, pastille 📍 sur les cartes.
- **Dates mieux comprises** : « de 9h à 17h » (début 9h, durée 8 h), « entre 10h et 11h », « 18h-19h30 », et « 17h rdv à Evry » (heure en début de ligne). Avant, « cours de 9h à 17h » était compris « à 17h ».
- **Tests** : 71 tests du planificateur (lieux, trajets, ordre, retards, alternatives, sécurité) relancés par GitHub, et 31 scénarios dans le navigateur.

---

## Version 4 : les échéances au premier plan, périodes « du… au… »

- **Compte à rebours sur chaque tâche** : une pastille colorée à droite (rouge En retard, orange Aujourd'hui/Demain/J-2, bleu dans la semaine, gris plus tard). La carte « Ta prochaine action » l'affiche en grand.
- **Bandeau « Prochaines échéances »** sous la prochaine action : les 8 prochaines dates, à faire défiler du doigt. Un toucher ouvre la tâche.
- **Onglet Agenda** (remplace « Tout ») : tes tâches rangées par date (En retard, En cours, Aujourd'hui, Demain, Dans les 7 jours, Dans 8 à 14 jours, Plus tard, Sans date), avec recherche.
- **Périodes d'un point A à un point B** : « Ma mère part le 26 décembre et revient le 2 janvier » devient « Ma mère en déplacement », du 26 déc. au 2 janv., avec le statut Dans n j / En cours / Terminé. Comprend aussi « du 5 au 9 janvier », « du 24/12 au 02/01 », « entre le 12 et le 14 » et « de lundi à mercredi ». Les périodes ne sont pas des tâches : elles ne prennent pas la place de ta prochaine action ni de ta matrice, et s'archivent seules une fois terminées.
- **« À partir du… »** : une tâche qui ne peut pas commencer avant une date reste invisible jusque-là, puis apparaît toute seule.
- **Temps de préparation** : une tâche longue devient urgente plus tôt (1 jour d'avance par tranche de 2 h de travail).
- **Tout dans mon calendrier** : un seul bouton exporte toutes tes échéances et périodes. Une période devient un événement sur plusieurs jours, avec un rappel la veille du départ et un « Retour : … » le dernier jour.
- **Fiche d'une tâche** : champs Début, Échéance/fin et Type (tâche ou période), avec vérification (le début doit précéder la fin).
- **Correctif** : « Annuler » remet désormais une tâche exactement dans son état d'avant (les compteurs de report n'étaient pas toujours remis à zéro).

---

## Version 3 : moins de décisions, tri plus intelligent, sécurité

- **Intitulés propres** : « Réviser le partiel pour demain !! » devient « Réviser le partiel ». La date, l'heure, la durée et l'urgence sont rangées à part et affichées en pastilles. Résultat : plus de « demain » périmé le lendemain.
- **Énergie automatique** : haute le matin, normale l'après-midi, basse le soir. La prochaine action s'adapte sans que tu aies à choisir, et tu peux toujours forcer un autre niveau.
- **Un plan du jour qui tient dans ta journée** : il compte le temps qu'il te reste (6 h maximum), affiche la durée totale et garde le reste pour demain. Après 21 h, il te montre directement le plan de demain.
- **« À trancher »** : une tâche reportée 3 fois, en retard d'une semaine ou oubliée depuis 3 semaines remonte une seule fois, avec 3 choix : Demain, Plus tard ou Abandonner.
- **Les tâches importantes sans date ne s'enterrent plus** : elles remontent doucement avec le temps, sans jamais devenir « urgentes » à tort.
- **Priorités en 3 niveaux** : Essentiel, Important ou Secondaire pour chaque domaine, au lieu de curseurs. Les mots-clés et le réglage fin restent accessibles, repliés.
- **Confort de lecture** : taille du texte réglable (Normale, Grande, Très grande), explications en mots (« Études · essentiel ») plutôt qu'en chiffres, et la case « Plus tard » repliée dans la matrice.
- **Sécurité** : tout ce qui entre (stockage, import, synchro) est filtré. Une politique de sécurité du contenu (CSP) empêche aussi le chargement de tout script ou de toute ressource externe non prévue. L'app a été testée contre des fichiers piégés, des textes géants et 1 000 tâches.

---


## Version 2 : Focus, reporter, briefing, bilan, apprentissage

- **▶ Mode Focus** : un minuteur plein écran (15, 25 ou 50 min) sur ta prochaine action, avec pause et +5 min. Une alarme sonne à la fin. Si tu fermes l'app, le minuteur reprend où il en était.
- **Reporter en un geste** : « Demain → » sur la carte du haut, ou dans une tâche « Demain / Ce week-end / Lundi prochain / Sans date », avec un bouton Annuler.
- **L'app apprend de tes corrections** : si tu changes le domaine d'une tâche (par exemple « Envoyer le truc à Karim » passé dans Alternance), elle te propose d'apprendre « karim » pour ranger les prochaines toute seule.
- **🔊 Briefing vocal** : l'app te lit ta journée (retards, rendez-vous, priorité, puis la suite).
- **Bilan des 7 derniers jours** (onglet Tout) : tâches faites, temps de travail, répartition par domaine.
- **Répétition modifiable** dans chaque tâche (aucune, chaque jour, chaque semaine, chaque mois).
- **Rappel de sauvegarde** : sans synchronisation, l'app te propose une sauvegarde tous les 7 jours.
- **Raccourcis clavier (PC)** : `N` vider ma tête, `1` à `4` onglets, `/` rechercher, `F` Focus, `B` briefing, `Ctrl+Entrée` trier, `Échap` fermer. Au clavier, `Entrée` ouvre une tâche et `Espace` la coche.
- **Tests automatiques** : plus de 100 cas (dates en français, tri, récurrence, calendrier, synchro) sont relancés par GitHub à chaque modification. Pour les lancer toi-même : `node tests/engine.test.js`.


## Version 1 : première version
- Saisie en vrac, tri d'Eisenhower par règles en français, prochaine action, plan du jour, export calendrier.
- Application installable sur iPhone et PC, hors ligne, avec synchronisation GitHub et tri par IA facultatifs.
- Fiabilisation : dates en français élargies, récurrence, doublons, bouton Annuler, brouillon conservé, garde-fous IA.
