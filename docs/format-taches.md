# Format d'une tâche (pour écrire directement dans `cerveau-libre.json`)

Ce document s'adresse à un assistant (ou à toi) qui écrit les tâches dans le fichier de synchronisation, par exemple Loulou.
**Règle d'or : titre court, tout le reste dans `detail`.** Le titre est ce qui s'affiche dans les rappels, le plan du jour et sur l'écran de verrouillage.

Tous les champs nouveaux sont **facultatifs** : un fichier ancien reste valide, rien n'est cassé.

## Exemple complet

```json
{
  "id": "acd109-pac",
  "title": "Dossier PAC Leroy Merlin",
  "detail": "# Contexte\nCas pratique ACD109, devant le comité de direction.\n\n# Consignes\n- 5 à 6 pages\n- **Rendu** sur Moodle : https://lecnam.net/...\n\n1. Diagnostic\n2. Objectifs\n3. Plan d'action",
  "steps": ["Relire la consigne", "Faire le plan", "Rédiger", "Relire", { "text": "Déposer sur Moodle", "done": false }],
  "links": [{ "label": "Sujet (Drive)", "url": "https://drive.google.com/..." }, "mailto:prof@exemple.fr"],
  "due": "2026-12-18",
  "time": "18:00",
  "durationMin": 240,
  "domainId": "etudes",
  "person": "Mme Durand",
  "place": "Athis-Mons",
  "reminderFreq": "day",
  "reminderTime": "09:00",
  "createdAt": 1765700000000,
  "updatedAt": 1765700000000
}
```

## Les champs

| Champ | Type | Rôle |
|---|---|---|
| `id` | texte (lettres, chiffres, `-`, `_`) | Identifiant unique et stable. Obligatoire. |
| `title` | texte, **120 caractères max conseillés** | L'intitulé, une phrase. Si un titre est plus long ou sur plusieurs lignes, l'appli le coupe à la première phrase et met le reste dans `detail` (rien n'est perdu). |
| `detail` | texte, 20 000 caractères max | Tout le détail : contexte, consignes, liens. Mise en forme légère : `# titre`, `- liste`, `1. liste`, `- [ ] case`, `**gras**`, `` `code` ``, liens `https://…` ou `[nom](https://…)`. |
| `steps` | liste (40 max) de textes ou de `{ "text", "done" }` | Les étapes cochables. La prochaine étape s'affiche sur la carte « Ta prochaine action » et dans le rappel. |
| `links` | liste (20 max) de liens ou de `{ "label", "url" }` | Fichiers et pages utiles. Seuls `https://`, `http://`, `mailto:` et `tel:` sont acceptés. |
| `due` | `AAAA-MM-JJ` | Échéance. |
| `time` | `HH:MM` | Heure, pour un rendez-vous. |
| `start` | `AAAA-MM-JJ` | Pas avant cette date (la tâche reste cachée jusque-là). |
| `durationMin` | nombre (1 à 1440) | Durée estimée en minutes. |
| `domainId` | texte | Domaine : `etudes`, `alternance`, `admin`, `sante`, `projets`, `perso`, `loisirs` (ou ceux créés dans Réglages). |
| `person` | texte, 60 max | La personne concernée. |
| `place` | texte, 80 max | Le lieu (ville d'Île-de-France, gare, ou un lieu perso comme « Maison », « École »). |
| `waitingFor` | `{ "who", "since", "followUp" }` ou simplement un nom | En attente de quelqu'un : la tâche sort de la liste d'actions jusqu'à `followUp` (par défaut 3 jours après `since`), puis revient avec « Relance … ». |
| `reminderFreq` | `"once"`, `"day"` ou `"week"` | Rappel court répété jusqu'à l'échéance (un seul événement calendrier, pas de doublons). |
| `reminderTime` | `HH:MM` | Heure du rappel répété (09:00 par défaut). |
| `pinned` | `true` | Épinglée : passe devant tout (grenouille du jour). Une seule à la fois. |
| `recur` | `{ "freq": "day" }`, `{ "freq": "week", "wd": 1 }`, `{ "freq": "month", "md": 5 }` | Tâche qui revient (le loyer le 5, le sport le lundi…). |
| `done`, `doneAt` | booléen, horodatage | Faite. Les tâches faites gardent leur détail (historique, recherche). |
| `createdAt`, `updatedAt` | horodatage en millisecondes | **Mettre à jour `updatedAt` à chaque modification** : en cas de conflit, la version la plus récente gagne. |

## Modèles d'étapes (dans `profile.templates`)

Facultatif. Les modèles se règlent dans l'appli (Réglages › Mes modèles d'étapes), mais peuvent aussi être écrits ici :

```json
"profile": {
  "templates": [
    { "id": "note-synthese", "name": "Note de synthèse", "keywords": ["note de synthese", "jacquet"], "steps": ["Lire l'article", "Constat", "Analyse", "Projection", "Rédiger", "Déposer"], "min": 120 },
    { "id": "voyage", "off": true }
  ]
}
```

- `keywords` : mots déclencheurs, sans accents. Une tâche qui en contient un reçoit ces étapes.
- Un `id` identique à un modèle de l'appli (`note-synthese`, `oral-groupe`, `diaporama`, `oral`, `dossier`, `revisions`, `candidature`, `entretien`, `devis`, `admin`, `voyage`, `demenagement`) le **remplace** ; `"off": true` le masque.
- Les modèles perso passent devant ceux de l'appli.

## Boîte de réception (ajout sans toucher au fichier)

Plus simple et sans risque de conflit : créer une **issue** dans le dépôt de données (titre = la phrase, corps facultatif = le détail). L'appli la transforme en tâche à sa prochaine synchro (titre court, détail, étapes), puis ferme l'issue. Exemple : `POST https://api.github.com/repos/PSEUDO/DEPOT/issues` avec `{"title": "Faire le diaporama pour vendredi", "body": "10 slides sur Zara"}`.

## Ce que l'appli fait toute seule

- **Étapes proposées** pour les missions reconnues (note de synthèse, oral de groupe, diaporama, dossier, révisions, candidature, devis, démarche administrative, voyage, déménagement, et tes propres modèles) quand `steps` est absent : bouton « ✨ Proposer des étapes » dans la fiche, ou automatiquement à la saisie.
- **Rappels** : le titre seul dans la notification ; dans l'événement du calendrier, la prochaine étape, le détail (résumé), les étapes et un lien « Ouvrir la fiche ».
- **Sécurité** : tout est filtré à l'import (longueurs, formats, liens). Aucun code (HTML, script) n'est jamais exécuté, même dans `detail`.
