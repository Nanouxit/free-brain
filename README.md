# Cerveau Libre

**Vide ta tête, l'appli trie pour toi.**

Tu écris (ou tu dictes) tout ce que tu as à faire, en vrac. Cerveau Libre le range tout seul selon la matrice d'Eisenhower (urgent / important), **met tes échéances en avant** (compte à rebours J-2, En retard…), te dit **quoi faire maintenant** et prépare un plan du jour qui tient dans ta journée.
Gratuite, sans compte ni abonnement, elle fonctionne sur iPhone et sur PC, même hors ligne.

👉 **[Ouvrir l'application](https://nanouxit.github.io/free-brain/)** &nbsp;·&nbsp; [![Tests](https://github.com/Nanouxit/free-brain/actions/workflows/tests.yml/badge.svg)](https://github.com/Nanouxit/free-brain/actions/workflows/tests.yml)

![Aperçu de Cerveau Libre sur iPhone : saisie en vrac, prochaine action, matrice d'Eisenhower, mode Focus](docs/apercu.png)

## Ce qu'elle fait

- **Tri automatique** : chaque tâche reçoit une case (Faire maintenant, Planifier, Expédier/déléguer, Plus tard) à partir de sa date, de son domaine de vie et des mots qui signalent un enjeu. L'urgence se recalcule chaque jour.
- **Échéances au premier plan** : chaque tâche affiche un compte à rebours coloré (En retard, Aujourd'hui, Demain, J-3…). Le bandeau « Prochaines échéances » et l'onglet **Agenda** (En retard, En cours, Aujourd'hui, Demain, Dans les 7 jours…) montrent tout d'un coup d'œil.
- **Périodes « du… au… »** : « Ma mère part le 26 décembre et revient le 2 janvier » ou « Stage du 5 au 9 janvier » deviennent une période avec son début, sa fin et son statut (Dans 3 j, En cours, Terminé). Une période n'encombre pas ta liste de tâches et s'archive toute seule une fois finie.
- **« À partir du… »** : une tâche qui ne peut pas commencer avant une date reste cachée jusque-là.
- **Fiche mission derrière chaque tâche** : le titre reste court (c'est lui qui s'affiche dans les rappels) ; un clic ouvre la fiche avec le détail mis en forme, les étapes à cocher, les liens et fichiers. Pour une note de synthèse, un oral de groupe, un diaporama, un dossier ou des révisions, l'appli propose seule les étapes ; **tes propres modèles** (Réglages › Mes modèles d'étapes, ou « 💾 En faire un modèle » depuis une fiche) passent devant. Avec l'IA activée, **✨ Développer** fait rédiger par Gemini l'objectif, ce qu'il faut vérifier et les étapes, sans rien inventer (marqué « à vérifier », annulable). **📚 Historique** (Agenda › Fait) retrouve toutes les missions terminées avec leur fiche, par mois. Les rappels du calendrier contiennent la prochaine étape, le détail et un lien « Ouvrir la fiche ».
- **🗓 Bilan de la semaine** (dimanche soir et lundi, ou Agenda › Tes 7 derniers jours) : ce qui est fait, ce qui a glissé (à recaser ou lâcher en un geste), qui tu attends, et les jours chargés qui arrivent. « Copier le bilan » pour le coller où tu veux.
- **📥 Ajout rapide sans ouvrir l'appli** : « Dis Siri, Cerveau Libre » (raccourci iPhone, guide dans Réglages) dépose ta phrase dans la boîte de réception de ton dépôt privé ; l'appli la trie à sa prochaine synchro. Sur PC (Edge, Chrome) et Android, l'appli installée apparaît aussi dans le menu « Partager ».
- **🧭 Organiser ma journée** : un bouton enchaîne tes rendez-vous, tes trajets et tes tâches dans un ordre logique. L'app calcule **quand partir** (« Pars à 13h00 → Paris »), te prévient si c'est serré ou impossible, case les courses **en chemin**, garde les appels pour **les trajets en transports** et découpe les grosses tâches dans les créneaux libres. **« Autres idées »** propose d'autres façons d'organiser la même journée (Priorités d'abord, Moins de trajets, Un maximum de choses, Journée tranquille). Rien d'urgent n'est oublié : ce qui ne rentre pas est signalé.
- **Une seule prochaine action**, avec la raison du choix, adaptée au temps disponible et à l'énergie (réglée automatiquement selon l'heure).
- **Plan du jour** : 6 tâches au maximum, qui tiennent dans le temps restant, la plus dure en premier (méthode Ivy Lee + *Eat the frog*). Il peut être envoyé dans le calendrier, et chaque créneau sonne à l'heure.
- **Zéro charge de décision** : tâches récurrentes, reports en un geste, et une carte « À trancher » pour ce qui traîne.
- **Elle apprend** : quand tu corriges le domaine d'une tâche, elle retient le mot-clé pour la prochaine fois.
- **Tout dans mon calendrier** : un bouton exporte toutes les échéances et périodes (avec rappels, dont un la veille d'un départ) vers le calendrier de l'iPhone ou d'Outlook.
- **Mode Focus**, briefing vocal, bilan de la semaine, synchronisation iPhone ⇄ PC facultative, tri par IA facultatif.

## Comment elle est construite

- **Application web installable (PWA)** en HTML, CSS et JavaScript, **sans aucune dépendance ni serveur**. Elle est hébergée gratuitement sur GitHub Pages et les données restent sur l'appareil.
- **Interface « Encre & Iris »** : un design system unique (couleurs, espacements sur 4 px, composants), thème clair/sombre automatique ou forcé, navigation au pouce sur téléphone et en haut sur PC. Charte complète dans [docs/design-system.md](docs/design-system.md).
- **Moteur de tri en français** (`core.js`) : il comprend les dates, les heures, les durées, les répétitions et les domaines, et il est déterministe, donc il marche sans IA.
- **Qualité et sécurité** : plus de 300 tests automatiques relancés par GitHub à chaque modification, des scénarios testés dans un vrai navigateur, un pentest (fichiers piégés, injections, textes géants) et une politique de sécurité du contenu (CSP).
- **Conception** : Naël Younes (besoin, règles de tri, tests d'usage). Le code a été développé avec l'assistance de Claude (IA d'Anthropic), en itérations testées.

---

# Guide d'utilisation

## Bien vider sa tête (ce que l'app comprend)

- **Plusieurs tâches d'un coup :** une par ligne, ou en dictée en disant « point » entre deux tâches, ou en enchaînant avec « puis » / « ensuite ».
- **Dates :** aujourd'hui, ce soir, demain, après-demain, lundi… dimanche, ce week-end, cette semaine, semaine prochaine, fin du mois, dans 3 jours, dans 2 semaines, dans 2h, le 5, avant le 15, le 1er, le 5 décembre, 12/01…
- **Heures :** à 9h, demain 14h30, vers 17h, à midi. « À 9h » dit le soir = demain 9h.
- **Durées :** (30 min), 1h30, réviser 2h. Sinon l'app estime (appeler = 10 min, réviser/rédiger = 1 h 30…).
- **Périodes :** « maman part le 26 décembre et revient le 2 janvier », « stage du 5 au 9 janvier », « vacances du 20/12 au 03/01 », « salon entre le 12 et le 14 mars », « absent de lundi à mercredi ». Mots compris : part/revient, du… au…, entre le… et le…, de… à…
- **Pas avant une date :** « à partir du 8 », « dès lundi ». La tâche n'apparaît qu'à ce moment-là.
- **Gros travail :** une tâche longue (« rédiger le mémoire 6h ») devient urgente plus tôt, pour te laisser le temps de la préparer.
- **Détail :** « Faire le diaporama pour vendredi : 10 slides sur Zara, l'envoyer à Mme Durand ». Le titre reste « Faire le diaporama », le reste va dans la fiche.
- **En attente de quelqu'un :** « en attente de Karim pour le devis, relancer jeudi ». La tâche sort de ta liste d'actions jusqu'au jour de la relance.
- **Lieux :** « rdv à Massy à 14h », « réunion à la Défense », « train à Massy TGV à 17h50 », « cours au cnam de 9h à 12h », « je finis l'école à 17h ». Les 1 270 communes d'Île-de-France et les grandes gares sont reconnues hors ligne ; ta maison, ton école et ton travail se règlent dans Réglages → Mes lieux.
- **Créneaux :** « de 9h à 17h », « entre 10h et 11h », « 18h-19h30 ».
- **Récurrent :** tous les jours, tous les lundis, chaque semaine, le 5 de chaque mois. Quand tu la coches, la suivante se crée toute seule.
- **Enjeu :** « urgent », « important », « !! » montent la priorité ; « peut-être », « un jour », « si j'ai le temps » la baissent.
- **Erreur de manip :** après « Fait » ou « Supprimer », un bouton **Annuler** reste 6 secondes.
- **Doublons :** si tu redis une tâche déjà dans ta liste, elle n'est pas recréée.
- **Brouillon :** si l'app se ferme pendant que tu écris, ton texte est conservé.

## Installer l'appli (1 minute)

L'appli s'ouvre directement à l'adresse **https://nanouxit.github.io/free-brain/**. Rien à télécharger, aucun compte.

**Sur iPhone**
1. Ouvre l'adresse dans **Safari**.
2. Touche **Partager** › **Sur l'écran d'accueil** › *Ajouter*.
3. Lance l'app depuis l'icône : elle s'ouvre en plein écran, comme une vraie app. Pour dicter, touche le 🎤 du clavier dans la zone « Vide ta tête ».

**Sur Windows**
1. Ouvre l'adresse dans **Edge** ou **Chrome**.
2. Clique sur l'icône **Installer** dans la barre d'adresse, ou passe par Menu › *Applications* › *Installer cette application*.
3. L'app apparaît dans le menu Démarrer. Le bouton 🎤 *Dicter* fonctionne directement, et **Ctrl + Entrée** lance le tri.

### Héberger ta propre copie (facultatif, gratuit)
1. Clique sur **Fork** en haut de cette page, ou crée un dépôt **public** et dépose-y tous les fichiers (dossier `icons` compris).
2. Dans **Settings › Pages**, choisis *Deploy from a branch*, branche `main`, dossier `/ (root)`, puis **Save**.
3. Après 1 à 2 minutes, ta copie est en ligne à `https://TON-PSEUDO.github.io/NOM-DU-DEPOT/`. Le dépôt ne contient que le code, **jamais tes tâches**.

---

## Synchroniser l'iPhone et le PC (optionnel, gratuit)

Sans synchronisation, chaque appareil garde ses propres tâches. Pour avoir les mêmes tâches partout, l'app enregistre un fichier dans un **dépôt privé à toi**.

1. Sur GitHub, crée un 2ᵉ dépôt nommé `cerveau-libre-data`, **Private**, en cochant *Add a README file*.
2. Va dans ton avatar › **Settings** › **Developer settings** › **Personal access tokens** › **Fine-grained tokens** › *Generate new token* :
   - **Expiration** : la durée la plus longue proposée.
   - **Repository access** : *Only select repositories* › `cerveau-libre-data` (et rien d'autre).
   - **Permissions › Repository permissions › Contents** : *Read and write*.
   - *Generate token*, puis copie le jeton (`github_pat_…`).
3. Dans l'app, sur **chaque appareil** : Réglages › Synchronisation › saisis ton pseudo, `cerveau-libre-data` et le jeton › *Synchroniser maintenant*.

Le point en haut à droite est vert quand c'est synchronisé, rouge en cas d'erreur (passe la souris ou regarde dans Réglages pour le détail).
La synchronisation se fait toute seule à chaque modification et à chaque ouverture de l'app. Si tu modifies la même tâche sur les deux appareils, la version la plus récente l'emporte.

**Sécurité :** ce jeton ne donne accès qu'à ce dépôt de données. Il reste stocké sur ton appareil et n'est jamais synchronisé. Quand il expire, la synchro passe en rouge (erreur 401) : recrée un jeton et recolle-le.

---

## Tri par IA (optionnel)

L'app trie **sans IA**, avec des règles en français : c'est ce qui la rend gratuite à vie et utilisable hors ligne.
Si tu veux qu'elle comprenne mieux les phrases floues, tu peux ajouter une clé **Gemini** gratuite :
1. Va sur [aistudio.google.com](https://aistudio.google.com), clique sur *Get API key* › *Create API key*.
2. Dans Réglages › Tri par IA : colle la clé, coche *Activer*, puis clique sur *Tester la clé*.
   - Si le test échoue à cause du modèle, recopie le nom exact d'un modèle « Flash » affiché dans AI Studio, car les noms changent.

Les limites à connaître :
- L'offre gratuite de Google peut changer, et les données envoyées peuvent servir à Google. N'y mets rien de confidentiel (par exemple des informations clients).
- Si la clé ne marche plus, l'app revient **automatiquement** au tri par règles. Tu ne perds rien.

---

## Organiser ma journée : comment ça marche

1. Dans **Réglages → Mes lieux et trajets**, indique la ville de ta maison (et de ton école, de ton travail si tu veux). Choisis ton moyen de transport.
2. Écris tes rendez-vous avec un lieu et une heure (« lundi 17h rdv à Evry »).
3. Touche **🧭 Organiser ma journée** (raccourci `O` sur PC), choisis le jour, puis l'idée qui te plaît. **🔀 Autres idées** en propose d'autres.
4. **C'est parti ✓** : la journée s'affiche sur l'écran Maintenant, avec le prochain départ en haut. **📅 Rappels** met chaque départ dans ton calendrier (alarme 10 min avant).

Les temps de trajet sont des **estimations hors ligne** (distance et vitesse moyenne réaliste en Île-de-France, volontairement un peu pessimistes) : ce n'est pas un calcul d'itinéraire en temps réel. Le lien **Itinéraire ↗** de chaque trajet ouvre Plans (iPhone) ou Google Maps pour l'horaire exact. Hors Île-de-France, ou pour un lieu inconnu (« chez Karim »), le trajet n'est pas compté et l'app le dit.

## Limites (à savoir)

- **Notifications :** l'app n'envoie pas elle-même de notifications push. Il faudrait un serveur payant ou à maintenir. Les rappels passent donc par ton calendrier : le bouton « Mettre dans mon calendrier » pour le plan du jour, ou « Rappel calendrier » sur une tâche. Sur iPhone, si le fichier ne s'ouvre pas depuis l'app installée, ouvre la même adresse dans Safari et refais l'opération.
- **Le tri par règles n'est pas magique.** Il se base sur des mots-clés et des dates. Une phrase sans indice (« truc pour Karim ») finira dans « Autre ». Enrichis tes mots-clés au fil du temps : c'est ce qui rend le tri vraiment automatique.
- **Lien d'un rappel sur iPhone :** il s'ouvre dans Safari, pas dans l'appli installée (Apple ne le permet pas aux applis web). La fiche s'affiche quand même, car elle voyage dans le lien ; pour cocher les étapes, ouvre l'appli depuis l'écran d'accueil.
- **Trajets estimés, pas en temps réel :** pas de grève, de bouchon ni d'horaire de train dans le calcul (il faudrait une API payante ou un serveur). L'app reste volontairement prudente et te donne le lien Itinéraire pour vérifier. Seule l'Île-de-France est connue hors ligne.
- **Sauvegarde :** sans synchronisation, tes tâches ne vivent que dans le navigateur. Fais de temps en temps Réglages › *Exporter (.json)*.

## Mise à jour de l'app
Remplace les fichiers dans le dépôt `cerveau-libre`, puis change `VERSION` dans `sw.js` (par exemple `cl-v17`). L'appli s'ouvre instantanément depuis le cache ; quand une nouvelle version est prête, une barre « Recharger » apparaît en bas.

## Fichiers du projet
- `docs/format-taches.md` : le format d'une tâche, pour écrire directement dans le fichier de synchronisation (assistant, script…)
- `index.html`, `styles.css` : l'interface
- `core.js` : le moteur de tri (dates en français, urgence, importance, quadrants, plan du jour, export calendrier)
- `planner.js` : le planificateur « Organiser ma journée » (lieux, temps de trajet estimés, ordre logique, alternatives)
- `places-data.js` : centres des communes d'Île-de-France, calculés à partir des contours IGN Admin Express (Licence ouverte Etalab, via gregoiredavid/france-geojson)
- `ui.js` : les briques d'interface (notifications, fenêtres, squelettes, thème, markdown sûr)
- `store.js` : le stockage local et l'index des tâches
- `github.js` : le client GitHub de la synchronisation et de la boîte de réception, avec la validation des champs
- `app.js` : l'état de l'appli, l'affichage des écrans, la synchronisation et l'IA optionnelle
- `docs/design-system.md` : la charte graphique et l'architecture de l'interface
- `sw.js`, `manifest.webmanifest`, `icons/` : l'installation comme app et le fonctionnement hors ligne
- `tests/engine.test.js`, `tests/planner.test.js`, `tests/design.test.js` : les tests du moteur, du planificateur et du design (contrastes WCAG, grille) ; `.github/workflows/tests.yml` les lance automatiquement ; `tests/navigateur/` : les scénarios dans un vrai navigateur


L'historique des versions est dans [CHANGELOG.md](CHANGELOG.md).

Licence MIT.
