# Tests dans un vrai navigateur

Ces scénarios pilotent l'app dans Chromium : saisie, échéances et périodes (`echeances.py`), organiser ma journée (`organiser.py`), fiche mission (`fiche.py`), Gemini et historique (`historique-ia.py`, réponses simulées), bilan et boîte de réception (`bilan-boite.py`, GitHub simulé), refonte de l'interface (`design.py` : navigation mobile/PC, thème, squelettes, validation, rubriques des réglages, 320 px), calendrier du mois (`calendrier.py`), Focus, reporter, À trancher, IA simulée, pentest (fichiers piégés, synchro piégée, textes géants, 1 000 tâches).

```bash
pip install playwright && python -m playwright install chromium
python3 -m http.server 8766          # à lancer depuis la racine du dépôt
python3 tests/navigateur/securite.py  # dans un 2e terminal (idem pour les autres fichiers)
```

Les tests du moteur (`node tests/engine.test.js`) et du planificateur (`node tests/planner.test.js`) sont, eux, relancés automatiquement par GitHub à chaque modification.
