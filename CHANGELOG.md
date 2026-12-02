# Historique des versions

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
