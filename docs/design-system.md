# Charte graphique et architecture de l'interface — « Encre & Iris »

Ce document décrit le design system de Cerveau Libre (version 10). Toute nouvelle fonction doit
réutiliser ces jetons et ces composants plutôt que créer des valeurs en dur.
Le test `tests/design.test.js` vérifie automatiquement les contrastes et la grille.

## 1. Principes

1. **Un écran, un objectif.** Maintenant = faire la prochaine chose. Agenda = retrouver. Matrice = arbitrer. Réglages = configurer une fois.
2. **Une couleur = un sens.** L'iris (accent) pour l'action et la sélection ; le rouge pour le retard et l'urgent ; l'ambre pour « bientôt / en attente » ; le vert pour « fait » ; le bleu-vert pour les périodes. Aucune couleur décorative.
3. **Calme par défaut.** Fond légèrement chaud, cartes blanches, ombres courtes. L'information forte (échéance, prochaine action) ressort parce que le reste est sobre.
4. **Le pouce d'abord.** Sur téléphone, la navigation et le bouton + sont en bas ; les cibles font au moins 40 px (48 px pour les actions principales).
5. **Toujours un retour.** Chaque action donne un signe en moins de 100 ms : bouton occupé, squelette, notification avec « Annuler », vibration légère.

## 2. Jetons (`styles.css`, section 1)

| Famille | Jetons | Règle |
|---|---|---|
| Espacements | `--s-1` 4 px … `--s-12` 48 px | grille de 4 px, jamais de valeur impaire en dur |
| Rayons | `--r-sm` 8, `--r-md` 12, `--r-lg` 16, `--r-xl` 24, `--r-full` | champs/boutons = md, cartes = lg, fenêtres = xl, pastilles = full |
| Ombres | `--e1` (repos), `--e2` (survol, carte mise en avant), `--e3` (fenêtres, notifications) | pas d'autre ombre |
| Texte | `--fs-xs` 12 → `--fs-3xl` 32 ; corps 16 px | multiplié par le réglage « Taille du texte » |
| Hauteurs | `--h-sm` 32, `--h-md` 40, `--h-lg` 48 | |
| Mouvement | `--d-1` 120 ms, `--d-2` 200 ms, `--d-3` 320 ms ; `--ease`, `--ease-spring` | coupé si « réduire les animations » |

### Couleurs

| Rôle | Clair | Sombre |
|---|---|---|
| Fond / carte / zone grisée | `#f7f7f5` / `#ffffff` / `#f0f0ec` | `#0f1014` / `#17181d` / `#1f2026` |
| Texte / secondaire | `#1b1b18` / `#64635c` | `#ededf0` / `#a2a3ad` |
| Accent (iris) | `#5651d8` | `#8f8cff` |
| Danger · Avertissement · Succès · Période | `#c8362c` · `#a35a00` · `#1c7c47` · `#0b7a6e` | versions éclaircies |

Chaque couleur d'état a sa variante `-soft` (fond de pastille). Toutes les paires texte/fond
utilisées atteignent **4,5:1 (WCAG AA)** dans les deux thèmes : c'est testé.
Le thème suit le téléphone (Auto) ou se force dans Réglages › Apparence (Clair / Sombre).

## 3. Composants

- **Bouton** `.btn` : neutre ; `.primary` (action principale, une seule par zone), `.ok` (terminer), `.ghost` (secondaire), `.danger`, tailles `.sm` / `.lg`, état `.is-busy` (spinner, clics bloqués).
- **Puce** `.chip` / `.chip.on` : choix parmi plusieurs (durée, énergie, thème, mode de transport).
- **Pastille** `.pill`, `.tag`, `.due-chip.lvl-*` : information, jamais cliquable seule.
- **Carte** `.card` ; **tâche** `.task` avec une barre de 3 px à gauche = quadrant.
- **Champ** : bordure `--line-strong`, anneau de focus iris ; `aria-invalid="true"` le passe en rouge ; message `.field-msg.ok|.err` dessous.
- **Fenêtre** `.sheet` : panneau qui monte du bas sur téléphone (poignée), fenêtre centrée à partir de 700 px. Focus piégé, Échap ferme, le focus revient au bouton d'origine, la page derrière ne défile plus.
- **Notification** `.toast.t-ok|t-err|t-info` : icône + message + action « Annuler » éventuelle (6 s), au-dessus de la barre d'onglets.
- **Squelette** `.sk` (lignes ou cartes) pendant l'IA ; **état vide** `.empty-state` : icône, titre, une phrase, une action.
- **Bascule** `.seg` / `.seg-btn[aria-pressed]` : deux ou trois vues d'un même contenu (Agenda : Liste | Mois).
- **Calendrier** `.cal-grid` / `.cal-d` : points de quadrant sur téléphone, titres sur PC, bande `--period` pour les périodes, cercle iris pour aujourd'hui, contour iris pour le jour choisi.
- **Sommaire** `.set-item` : icône, titre, état en une ligne (`.s-ok` vert, `.s-warn` ambre), chevron sur téléphone.
- **Barre de mise à jour** `.update-bar` : « Nouvelle version prête — Recharger ».

## 4. Mise en page

- **Téléphone (< 900 px)** : en-tête compact (logo, voyant de synchro), contenu sur une colonne, onglets en bas (icône + libellé), bouton + au-dessus des onglets.
- **PC (≥ 900 px)** : onglets centrés en haut ; « Maintenant » sur deux colonnes (action et plan | échéances, à expédier, à trancher ; la colonne de droite reste visible au défilement) ; Réglages : sommaire à gauche, rubrique à droite. Sur téléphone, Réglages s'ouvre sur le sommaire, puis une rubrique à la fois avec « ← Réglages ».
- Le même HTML sert les deux : sur téléphone, `display: contents` + `order` remettent les blocs de la colonne de droite à la bonne place dans le fil.

## 5. Architecture du code

| Fichier | Rôle | Dépend de |
|---|---|---|
| `ui.js` | outils d'interface sans état : `$`, échappement, notifications, fenêtres (focus), markdown sûr, squelettes, thème, vibration | rien |
| `store.js` | lecture/écriture locale sûre, copie d'annulation, index des tâches par identifiant | rien |
| `github.js` | client GitHub (fichier + issues), base64 UTF-8, validation des champs, messages d'erreur | rien |
| `core.js` | moteur de tri (texte → tâche, urgence, importance, plan) | rien |
| `planner.js` (+ `places-data.js`) | « Organiser ma journée » | `core.js` |
| `app.js` | état de l'appli, rendu des écrans, événements, synchro, IA | tout ce qui précède |

Les modules sans dépendance sont testables seuls et réutilisables ; `app.js` ne contient plus
que la logique propre à l'appli. Pas d'outil de compilation : de simples scripts chargés dans l'ordre,
compatibles avec la politique de sécurité (`script-src 'self'`).
