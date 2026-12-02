# Cerveau Libre

Tu vides ta tête, l'app trie toute seule (matrice d'Eisenhower + autres méthodes) et te dit **quoi faire maintenant**.
Gratuit, sans abonnement, sans pub, sans compte. Fonctionne sur **iPhone** et **Windows**, même hors ligne.

## Ce que fait l'app

| Tu fais | L'app fait |
|---|---|
| Tu touches **+** et tu écris ou dictes en vrac (« réviser le partiel pour demain », « payer loyer le 5/12 », « rdv dentiste jeudi à 14h30 », « regarder une série un jour peut-être »…) | Elle découpe en tâches et détecte la date, l'heure, la durée, le domaine et les mots qui signalent un enjeu (« urgent », « important », « !! », « peut-être »…) |
| Rien | Elle classe chaque tâche dans l'une des 4 cases colorées : 🔴 Faire maintenant · 🔵 Planifier · 🟠 Expédier/déléguer · ⚪ Plus tard |
| Tu indiques ton temps dispo et ton énergie | Elle te propose **une seule** prochaine action, avec la raison du choix |
| Rien | Elle prépare un **plan du jour** de 6 tâches maximum (méthode Ivy Lee), avec la tâche la plus dure en premier (🐸 *Eat the frog*), et regroupe les tâches de moins de 10 min (règle des 2 minutes) |
| Tu touches « Mettre dans mon calendrier » | Elle crée des créneaux dans le Calendrier de l'iPhone ou dans Outlook. **Ils sonnent à l'heure**, comme des rappels |

L'urgence se recalcule toute seule chaque jour : une tâche « à planifier » passe en « faire maintenant » à 3 jours de l'échéance.
Si un classement ne te convient pas, touche la tâche et corrige-la. Sur PC, tu peux aussi la glisser dans une autre case de la matrice.

**Le point clé : règle tes priorités une fois.** Va dans Réglages > Tes priorités. Le poids de chaque domaine (Études, Alternance, Admin…) est ce qui permet à l'app de juger l'importance à ta place. Ajoute tes propres mots-clés : noms de profs, de clients, de projets.

## Bien vider sa tête (ce que l'app comprend)

- **Plusieurs tâches d'un coup :** une par ligne, ou en dictée en disant « point » entre deux tâches, ou en enchaînant avec « puis » / « ensuite ».
- **Dates :** aujourd'hui, ce soir, demain, après-demain, lundi… dimanche, ce week-end, cette semaine, semaine prochaine, fin du mois, dans 3 jours, dans 2 semaines, dans 2h, le 5, avant le 15, le 1er, le 5 décembre, 12/01…
- **Heures :** à 9h, demain 14h30, vers 17h, à midi. « À 9h » dit le soir = demain 9h.
- **Durées :** (30 min), 1h30, réviser 2h. Sinon l'app estime (appeler = 10 min, réviser/rédiger = 1 h 30…).
- **Récurrent :** tous les jours, tous les lundis, chaque semaine, le 5 de chaque mois. Quand tu la coches, la suivante se crée toute seule.
- **Enjeu :** « urgent », « important », « !! » montent la priorité ; « peut-être », « un jour », « si j'ai le temps » la baissent.
- **Erreur de manip :** après « Fait » ou « Supprimer », un bouton **Annuler** reste 6 secondes.
- **Doublons :** si tu redis une tâche déjà dans ta liste, elle n'est pas recréée.
- **Brouillon :** si l'app se ferme pendant que tu écris, ton texte est conservé.

## Nouveautés (session 2)

- **▶ Mode Focus** : un minuteur plein écran (15, 25 ou 50 min) sur ta prochaine action, avec pause et +5 min. Une alarme sonne à la fin. Si tu fermes l'app, le minuteur reprend où il en était.
- **Reporter en un geste** : « Demain → » sur la carte du haut, ou dans une tâche « Demain / Ce week-end / Lundi prochain / Sans date », avec un bouton Annuler.
- **L'app apprend de tes corrections** : si tu changes le domaine d'une tâche (par exemple « Envoyer le truc à Karim » passé dans Alternance), elle te propose d'apprendre « karim » pour ranger les prochaines toute seule.
- **🔊 Briefing vocal** : l'app te lit ta journée (retards, rendez-vous, priorité, puis la suite).
- **Bilan des 7 derniers jours** (onglet Tout) : tâches faites, temps de travail, répartition par domaine.
- **Répétition modifiable** dans chaque tâche (aucune, chaque jour, chaque semaine, chaque mois).
- **Rappel de sauvegarde** : sans synchronisation, l'app te propose une sauvegarde tous les 7 jours.
- **Raccourcis clavier (PC)** : `N` vider ma tête, `1` à `4` onglets, `/` rechercher, `F` Focus, `B` briefing, `Ctrl+Entrée` trier, `Échap` fermer. Au clavier, `Entrée` ouvre une tâche et `Espace` la coche.
- **Tests automatiques** : plus de 100 cas (dates en français, tri, récurrence, calendrier, synchro) sont relancés par GitHub à chaque modification. Pour les lancer toi-même : `node tests/engine.test.js`.

## Nouveautés (session 3) : moins de décisions, tri plus intelligent

- **Intitulés propres** : « Réviser le partiel pour demain !! » devient « Réviser le partiel ». La date, l'heure, la durée et l'urgence sont rangées à part et affichées en pastilles. Résultat : plus de « demain » périmé le lendemain.
- **Énergie automatique** : haute le matin, normale l'après-midi, basse le soir. La prochaine action s'adapte sans que tu aies à choisir, et tu peux toujours forcer un autre niveau.
- **Un plan du jour qui tient dans ta journée** : il compte le temps qu'il te reste (6 h maximum), affiche la durée totale et garde le reste pour demain. Après 21 h, il te montre directement le plan de demain.
- **« À trancher »** : une tâche reportée 3 fois, en retard d'une semaine ou oubliée depuis 3 semaines remonte une seule fois, avec 3 choix : Demain, Plus tard ou Abandonner.
- **Les tâches importantes sans date ne s'enterrent plus** : elles remontent doucement avec le temps, sans jamais devenir « urgentes » à tort.
- **Priorités en 3 niveaux** : Essentiel, Important ou Secondaire pour chaque domaine, au lieu de curseurs. Les mots-clés et le réglage fin restent accessibles, repliés.
- **Confort de lecture** : taille du texte réglable (Normale, Grande, Très grande), explications en mots (« Études · essentiel ») plutôt qu'en chiffres, et la case « Plus tard » repliée dans la matrice.
- **Sécurité** : tout ce qui entre (stockage, import, synchro) est filtré. Une politique de sécurité du contenu (CSP) empêche aussi le chargement de tout script ou de toute ressource externe non prévue. L'app a été testée contre des fichiers piégés, des textes géants et 1 000 tâches.

---

## Installation (environ 10 minutes, une seule fois)

### 1. Mettre l'app en ligne gratuitement (GitHub Pages)
1. Crée un compte sur [github.com](https://github.com) si tu n'en as pas.
2. Crée un dépôt : bouton **New** › nom `cerveau-libre` › **Public** › *Create repository*.
   (Le dépôt doit être public pour que GitHub Pages soit gratuit. Il ne contient que le code, **jamais tes tâches**.)
3. Clique sur **uploading an existing file** et glisse **tous les fichiers** du dossier, dossier `icons` compris. Clique ensuite sur *Commit changes*.
4. Va dans **Settings › Pages** › *Source : Deploy from a branch* › branche `main`, dossier `/ (root)` › **Save**.
5. Attends 1 à 2 minutes. Ton app est en ligne à l'adresse `https://TON-PSEUDO.github.io/free-brain/`

### 2. Installer sur iPhone
1. Ouvre l'adresse ci-dessus dans **Safari**.
2. Touche **Partager** › **Sur l'écran d'accueil** › *Ajouter*.
3. Lance l'app depuis l'icône : elle s'ouvre en plein écran, comme une vraie app.

Pour dicter, touche le 🎤 du clavier dans la zone « Vide ta tête ».

### 3. Installer sur Windows
1. Ouvre l'adresse dans **Edge** ou **Chrome**.
2. Clique sur l'icône **Installer** dans la barre d'adresse, ou passe par Menu › *Applications* › *Installer cette application*.
3. L'app apparaît dans le menu Démarrer, et tu peux l'épingler à la barre des tâches.

Sur PC, le bouton 🎤 *Dicter* fonctionne directement. **Ctrl + Entrée** lance le tri.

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

## Limites (à savoir)

- **Notifications :** l'app n'envoie pas elle-même de notifications push. Il faudrait un serveur payant ou à maintenir. Les rappels passent donc par ton calendrier : le bouton « Mettre dans mon calendrier » pour le plan du jour, ou « Rappel calendrier » sur une tâche. Sur iPhone, si le fichier ne s'ouvre pas depuis l'app installée, ouvre la même adresse dans Safari et refais l'opération.
- **Le tri par règles n'est pas magique.** Il se base sur des mots-clés et des dates. Une phrase sans indice (« truc pour Karim ») finira dans « Autre ». Enrichis tes mots-clés au fil du temps : c'est ce qui rend le tri vraiment automatique.
- **Sauvegarde :** sans synchronisation, tes tâches ne vivent que dans le navigateur. Fais de temps en temps Réglages › *Exporter (.json)*.

## Mise à jour de l'app
Remplace les fichiers dans le dépôt `cerveau-libre`, puis change `VERSION` dans `sw.js` (par exemple `cl-v2`) pour que les appareils récupèrent la nouvelle version.

## Fichiers
- `index.html`, `styles.css` : l'interface
- `core.js` : le moteur de tri (dates en français, urgence, importance, quadrants, plan du jour, export calendrier)
- `app.js` : l'affichage, le stockage, la synchronisation et l'IA optionnelle
- `sw.js`, `manifest.webmanifest`, `icons/` : l'installation comme app et le fonctionnement hors ligne
- `tests/engine.test.js` : les tests du moteur ; `.github/workflows/tests.yml` les lance automatiquement

Licence MIT : fais-en ce que tu veux.
