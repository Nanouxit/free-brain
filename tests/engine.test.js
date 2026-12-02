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
check('le rdv futur n\'est pas « la prochaine action »', C.nextAction(set, null, { avail: 60, energy: 'normale' }, now).task.title, 'Réviser le partiel demain');
check('le plan exclut « plus tard »', C.dayPlan(set, null, now, 6).some((r) => C.quadrant(r.task, null, now) === 4), false);

check('pas de tâche de fond devant une urgence', (() => { const p = C.dayPlan([T('monter la vidéo youtube (2h) semaine prochaine'), T('envoyer le devis au client demain')], null, now, 6); return p[0].task.title; })(), 'Envoyer le devis au client demain');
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

console.log(fail ? `\n${fail} échec(s), ${pass} réussi(s)` : `OK : ${pass} tests réussis`);
process.exit(fail ? 1 : 0);
