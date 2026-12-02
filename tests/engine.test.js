// Tests du moteur de tri — lancer avec : node tests/engine.test.js
// Date de référence fixe : lundi 30/11/2026 à 19h30 (heure locale).
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'core.js'));
const now = new Date(2026, 10, 30, 19, 30);
let pass = 0, fail = 0;
function check(name, got, exp) {
  if (JSON.stringify(got) === JSON.stringify(exp)) pass++;
  else { fail++; console.log(`✗ ${name} : attendu ${JSON.stringify(exp)}, obtenu ${JSON.stringify(got)}`); }
}
const recurStr = (t) => t.recur ? t.recur.freq + (t.recur.wd != null ? ':' + t.recur.wd : t.recur.md != null ? ':' + t.recur.md : '') : null;

// 1. Analyse de phrases (dates, heures, durées, domaines, récurrence)
const phrases = [
  // dates relatives
  ["réviser demain", "due", "2026-12-01"],
  ["rdv dmain 10h", "due", "2026-12-01"],
  ["appeler maman ce week end", "due", "2026-12-05"],
  ["courses ce weekend", "due", "2026-12-05"],
  ["payer le loyer le 5", "due", "2026-12-05"],
  ["rendre le dossier avant le 15", "due", "2026-12-15"],
  ["dossier pour le 28", "due", "2026-12-28"],
  ["facture le 1er", "due", "2026-12-01"],
  ["dans 15j relancer le client", "due", "2026-12-15"],
  ["appeler la banque dans 2h", "due", "2026-11-30"],
  ["mail au prof d'ici vendredi", "due", "2026-12-04"],
  ["lundi prochain réunion", "due", "2026-12-07"],
  ["le 3 janvier rendre le mémoire", "due", "2027-01-03"],
  ["passeport 12/01", "due", "2027-01-12"],
  ["rien de daté ici", "due", null],
  ["lire 20 pages", "due", null],
  ["acheter 2 baguettes", "due", null],
  ["finir le chapitre 3", "due", null],
  // heures
  ["appeler le médecin à 9h", "due", "2026-12-01"],   // 9h déjà passé -> demain
  ["appeler le médecin à 9h", "time", "09:00"],
  ["dîner ce soir 20h", "time", "20:00"],
  ["dîner ce soir 20h", "due", "2026-11-30"],
  ["réunion demain 14h30", "time", "14:30"],
  ["rdv jeudi 9h", "time", "09:00"],
  ["réviser 2h", "time", null],
  ["réviser 2h", "durationMin", 120],
  ["séance de sport 1h30", "durationMin", 90],
  ["regarder le cours (45 min)", "durationMin", 45],
  // domaines
  ["faire les courses", "domainId", "perso"],
  ["réviser le cours de droit", "domainId", "etudes"],
  ["relancer le client sur le devis", "domainId", "alternance"],
  ["payer les impôts", "domainId", "admin"],
  ["monter la vidéo youtube", "domainId", "projets"],
  ["jeudi aller à la salle de sport", "domainId", "sante"],
  ["livrer le colis", "domainId", "autre"],
  ["profiter du soleil", "domainId", "autre"],
  // récurrence
  ["sport tous les lundis", "recur", "week:1"],
  ["arroser les plantes tous les jours", "recur", "day"],
  ["payer le loyer le 5 de chaque mois", "recur", "month:5"],
  ["point hebdo chaque vendredi 9h", "recur", "week:5"],
  ["lundi réviser", "recur", null],

  ["préparer le 1er oral", "due", null],
  ["regarder le 2", "due", "2026-12-02"],
  ["lire le 3e chapitre", "due", null],
  ["payer le loyer le 5 au plus tard", "due", "2026-12-05"],
  ["payer le loyer le 5 de chaque mois", "due", "2026-12-05"],
  ["rendu le 15.", "due", "2026-12-15"],
  ["acheter le 2 pièces", "due", null],
  ["dans 2 semaines entretien", "due", "2026-12-14"],
  ["fin du mois déclarer", "due", "2026-11-30"],
  ["mardi 8h dentiste", "time", "08:00"],
  ["mardi 8h dentiste", "due", "2026-12-01"],
  ["à 18h appeler", "due", "2026-12-01"],
  ["à 21h appeler", "due", "2026-11-30"],
  ["vers midi manger avec Sami", "time", null],
  ["à midi manger", "time", "12:00"],
  ["réviser 30 min tous les jours", "durationMin", 30],
  ["réviser 30 min tous les jours", "due", "2026-11-30"],
  ["sport chaque mercredi", "due", "2026-12-02"],
  ["sport tous les lundis", "due", "2026-11-30"],
  ["URGENT envoyer le devis", "urgBonus", 25],
  ["peut-être un jour apprendre le piano", "impBonus", -35],
  ["appeler la banque dans 2h", "durationMin", 10],
  ["2h de révision demain", "durationMin", 120],
  ["2h de révision demain", "time", null],
];
for (const [txt, f, exp] of phrases) {
  const t = C.analyze(txt, null, now);
  check(`« ${txt} » ${f}`, f === 'recur' ? recurStr(t) : t[f], exp);
}

// 2. Découpage du vidage de tête
const splits = [
  ["Réviser le partiel. Appeler maman. Payer le loyer", 3],
  ["réviser le partiel\nappeler maman\n\n- payer le loyer", 3],
  ["réviser le partiel puis appeler maman ensuite payer le loyer", 3],
  ["acheter du pain; du lait", 2],
  ["réviser droit et CRM", 1],
  ["rdv à 14h30. Puis courses", 2],
  ["M. Dupont à rappeler", 1],
  ["1. faire ça 2. faire ceci", 1],
];
for (const [txt, n] of splits) check(`découpage « ${txt.replace(/\n/g, '⏎')} »`, C.splitDump(txt).length, n);

// 3. Récurrence : occurrence suivante
check('hebdo lundi', C.nextOccurrence({ freq: 'week', wd: 1 }, '2026-11-30', now), '2026-12-07');
check('quotidien', C.nextOccurrence({ freq: 'day' }, '2026-11-30', now), '2026-12-01');
check('mensuel 31 -> janvier', C.nextOccurrence({ freq: 'month', md: 31 }, '2026-12-31', now), '2027-01-31');
check('mensuel 31 -> février', C.nextOccurrence({ freq: 'month', md: 31 }, '2027-01-31', now), '2027-02-28');
check('quotidien en retard', C.nextOccurrence({ freq: 'day' }, '2026-11-20', now), '2026-12-01');

// 4. Reporter
const wed = new Date(2026, 11, 2, 23, 30);
check('reporter demain', C.snoozeDate('demain', wed), '2026-12-03');
check('reporter week-end (mercredi)', C.snoozeDate('weekend', wed), '2026-12-05');
check('reporter week-end (samedi)', C.snoozeDate('weekend', new Date(2026, 11, 5)), '2026-12-12');
check('reporter lundi (mercredi)', C.snoozeDate('semaine', wed), '2026-12-07');
check('reporter lundi (lundi)', C.snoozeDate('semaine', new Date(2026, 11, 7)), '2026-12-14');
check('reporter sans date', C.snoozeDate('sansdate', wed), null);

// 5. Apprentissage de mots-clés
check('apprend un prénom', C.suggestKeyword('Envoyer le truc à Karim', C.DEFAULT_DOMAINS), 'karim');
check('apprend un nom propre', C.suggestKeyword('Préparer la soutenance du projet Atlas', C.DEFAULT_DOMAINS), 'atlas');
check('apprend le mot le plus parlant', C.suggestKeyword('finir la plaquette commerciale', C.DEFAULT_DOMAINS), 'commerciale');
check('n\'apprend pas un mot connu', C.suggestKeyword('réviser le partiel', C.DEFAULT_DOMAINS), null);

// 6. Quadrants, prochaine action, plan du jour
const T = (s) => C.analyze(s, null, now);
check('partiel demain = faire maintenant', C.quadrant(T('réviser le partiel demain !!'), null, now), 1);
check('vidéo semaine prochaine = planifier', C.quadrant(T('monter la vidéo youtube semaine prochaine'), null, now), 2);
check('série un jour peut-être = plus tard', C.quadrant(T('regarder une série un jour peut-être'), null, now), 4);
const set = ['réviser le partiel demain !!', 'rdv dentiste jeudi à 14h30', 'regarder une série un jour peut-être', 'faire les courses'].map(T);
check('le rdv futur n\'est pas « la prochaine action »', C.nextAction(set, null, { avail: 60, energy: 'normale' }, now).task.title, 'Réviser le partiel');
check('le plan exclut « plus tard »', C.dayPlan(set, null, now, 6).some((r) => C.quadrant(r.task, null, now) === 4), false);

check('pas de tâche de fond devant une urgence', (() => { const p = C.dayPlan([T('monter la vidéo youtube (2h) semaine prochaine'), T('envoyer le devis au client demain')], null, now, 6); return p[0].task.title; })(), 'Envoyer le devis au client');
check('grenouille de fond sans urgence', (() => { const p = C.dayPlan([T('appeler la banque semaine prochaine'), T('monter la vidéo youtube (2h) semaine prochaine')], null, now, 6); return p[0].frog; })(), true);

// 7. Calendrier : lignes ≤ 75 octets (norme RFC 5545)
const ics = C.buildICS([{ uid: 'x', title: '🐸 Réviser le très long partiel de gestion de la relation client et le droit des contrats', start: now, durationMin: 30, alarms: [0] }]);
check('ics plié', ics.split('\r\n').filter((l) => Buffer.byteLength(l) > 75).length, 0);

// 8. Fusion de synchronisation
const m = C.mergeStates({ tasks: [{ id: 'x', updatedAt: 1, title: 'A' }], settingsUpdatedAt: 1, profile: { p: 1 } }, { tasks: [{ id: 'x', updatedAt: 2, title: 'B' }, { id: 'y', updatedAt: 1 }], settingsUpdatedAt: 0, profile: { p: 2 } });
check('fusion : version la plus récente', m.tasks.find((t) => t.id === 'x').title, 'B');
check('fusion : union', m.tasks.length, 2);
check('fusion : réglages les plus récents', m.profile.p, 1);

// 9. Bilan et briefing
const done = T('monter la vidéo youtube (2h)'); done.done = true; done.doneAt = now.getTime() - 86400000;
const late = T('payer la facture'); late.due = '2026-11-28';
const st = C.weekStats([done, late], null, now);
check('bilan : faites', st.doneCount, 1);
check('bilan : minutes', st.doneMinutes, 120);
check('bilan : en retard', st.overdue, 1);
check('briefing mentionne le retard', /en retard/.test(C.briefingText([done, late], null, now)), true);


// 10. Intitulés nettoyés (la date est rangée à part : pas de « demain » périmé)
const titles = [
 ["Réviser le partiel de CRM pour demain !!","Réviser le partiel de CRM"],
 ["rdv dentiste jeudi à 14h30","Rdv dentiste"],
 ["Envoyer la réponse à l'appel d'offres Scoping avant vendredi","Envoyer la réponse à l'appel d'offres Scoping"],
 ["payer la facture d'électricité le 5 décembre","Payer la facture d'électricité"],
 ["monter la vidéo YouTube (2h) semaine prochaine","Monter la vidéo YouTube"],
 ["Sport tous les lundis","Sport"],
 ["payer le loyer le 5 de chaque mois","Payer le loyer"],
 ["payer le loyer le 5 au plus tard","Payer le loyer"],
 ["réviser 2h ce soir","Réviser"],
 ["URGENT envoyer le devis","Envoyer le devis"],
 ["appeler maman ce week-end","Appeler maman"],
 ["Demander à Maxime les slides du cours aujourd'hui","Demander à Maxime les slides du cours"],
 ["Réunion tuteur demain 9h","Réunion tuteur"],
 ["lire 20 pages","Lire 20 pages"],
 ["préparer le 1er oral","Préparer le 1er oral"],
 ["dans 15j relancer le client","Relancer le client"],
 ["à 18h appeler","Appeler"],
 ["le 3 janvier rendre le mémoire","Rendre le mémoire"],
 ["passeport 12/01","Passeport"],
 ["point hebdo chaque vendredi 9h","Point hebdo"],
 ["acheter 2 baguettes","Acheter 2 baguettes"],
 ["demain","Demain"],
 ["séance de sport 1h30","Séance de sport"],
 ["regarder le cours (45 min)","Regarder le cours"],
 ["appeler la banque dans 2h","Appeler la banque"],
 ["mail au prof d'ici vendredi","Mail au prof"],
 ["finir le chapitre 3 du livre","Finir le chapitre 3 du livre"],
 ["rendre le dossier avant le 15","Rendre le dossier"],
 ["regarder une série un jour peut-être","Regarder une série un jour peut-être"],
 ["préparer le cours du lundi","Préparer le cours"],
 ["vite fait appeler Sami","Vite fait appeler Sami"],
];
for (const [txt, exp] of titles) check(`intitulé « ${txt} »`, C.analyze(txt, null, now).title, exp);
check('« vite fait » n\'est pas urgent', C.analyze('vite fait appeler Sami', null, now).urgBonus, 0);

// 11. Énergie automatique selon l'heure
check('énergie 8h', C.autoEnergy(new Date(2026, 11, 2, 8)), 'haute');
check('énergie 15h', C.autoEnergy(new Date(2026, 11, 2, 15)), 'normale');
check('énergie 22h', C.autoEnergy(new Date(2026, 11, 2, 22)), 'basse');

// 12. Une tâche importante sans date remonte avec le temps
const fresh = T('préparer ma candidature master'); const old = T('préparer ma candidature master');
old.createdAt = now.getTime() - 30 * 86400000;
check('vieillissement : plus prioritaire', C.score(old, null, now) > C.score(fresh, null, now), true);
check('vieillissement plafonné (+12 max)', Math.round(C.score(old, null, now) - C.score(fresh, null, now)), 12);
check('vieillissement : ne rend pas urgent', C.quadrant(old, null, now), C.quadrant(fresh, null, now));

// 13. Plan du jour qui tient dans le temps restant
const many = ['réviser le partiel demain (2h)', 'rédiger le rapport demain (2h)', 'envoyer le devis demain', 'payer le loyer demain'].map(T);
const fit = C.dayPlan(many, null, now, 6, 150);
check('plan limité au temps dispo', fit.reduce((s, r) => s + r.task.durationMin, 0) <= 150, true);
check('plan garde au moins une tâche', C.dayPlan([T('réviser le partiel demain (3h)')], null, now, 6, 30).length, 1);

// 14. À trancher
const stale = T('trier mes photos'); stale.createdAt = stale.updatedAt = now.getTime() - 40 * 86400000;
const snoozed = T('appeler le garage'); snoozed.snoozes = 3;
const late7 = T('renvoyer le formulaire'); late7.due = '2026-11-20';
const freshT = T('acheter du pain');
const nd = C.needsDecision([stale, snoozed, late7, freshT], null, now).map((x) => x.task.title).sort();
check('à trancher : les 3 qui traînent', nd, ['Appeler le garage', 'Renvoyer le formulaire', 'Trier mes photos']);

// 15. Niveaux de priorité
check('niveau 85', C.levelOf(85).key, 'essentiel');
check('niveau 65', C.levelOf(65).key, 'important');
check('niveau 30', C.levelOf(30).key, 'secondaire');

// 16. Sécurité : filtrage des données entrantes
const evil = C.sanitizeState({ profile: { domains: [{ id: 'x"><b>', name: '<i>', color: 'red;background:url(x)', weight: '999' }, { id: 'ok', name: 'OK', color: 'blue', weight: 50 }] }, tasks: [{ id: '__proto__', title: 'x' }, { id: 'a', title: 'A'.repeat(5000), due: 'demain', time: '99:99', durationMin: -3, recur: { freq: 'x' } }, 'texte', null] });
check('sécurité : id piégé rejeté', evil.profile.domains.map((d) => d.id), ['ok']);
check('sécurité : couleur assainie', evil.profile.domains[0].color, '#94a3b8');
check('sécurité : __proto__ rejeté', evil.tasks.map((t) => t.id), ['a']);
check('sécurité : champs bornés', [evil.tasks[0].title.length, evil.tasks[0].due, evil.tasks[0].time, evil.tasks[0].durationMin, evil.tasks[0].recur], [300, null, null, 1, null]);
check('sécurité : état vide -> domaines par défaut', C.sanitizeState(null).profile.domains.length, C.DEFAULT_DOMAINS.length);

console.log(fail ? `\n${fail} échec(s), ${pass} réussi(s)` : `OK : ${pass} tests réussis`);
process.exit(fail ? 1 : 0);
