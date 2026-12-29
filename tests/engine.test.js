// Tests du moteur de tri — lancer avec : node tests/engine.test.js
// Date de référence fixe : lundi 30/11/2026 à 19h30 (heure locale).
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'core.js'));
const now = new Date(2026, 10, 30, 19, 30);
let pass = 0, fail = 0;
const ok = (name, cond) => check(name, !!cond, true);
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
check('sécurité : champs bornés', [evil.tasks[0].title.length, evil.tasks[0].due, evil.tasks[0].time, evil.tasks[0].durationMin, evil.tasks[0].recur], [120, null, null, 1, null]);
check('sécurité : titre trop long -> le reste part dans le détail, borné', evil.tasks[0].detail.length > 0 && evil.tasks[0].detail.length <= 20000, true);
check('sécurité : état vide -> domaines par défaut', C.sanitizeState(null).profile.domains.length, C.DEFAULT_DOMAINS.length);

// 17. Périodes et fenêtres de dates (référence : jeudi 3/12/2026)
const thu = new Date(2026, 11, 3, 21, 15);
const ranges = [
 // [phrase, start, due, kind, title]
 ["ma mère part le 26 décembre et revient le 2 janvier","2026-12-26","2027-01-02","periode","Ma mère en déplacement"],
 ["Papa part le 20/12 et rentre le 27/12","2026-12-20","2026-12-27","periode","Papa en déplacement"],
 ["je pars le 22 décembre, retour le 5 janvier","2026-12-22","2027-01-05","periode","Mon déplacement"],
 ["vacances du 19 décembre au 4 janvier","2026-12-19","2027-01-04","periode","Vacances"],
 ["stage du 5 au 9 janvier chez Orange","2027-01-05","2027-01-09","periode","Stage chez Orange"],
 ["salon de l'étudiant du 9 au 11 janvier","2027-01-09","2027-01-11","periode","Salon de l'étudiant"],
 ["réviser le partiel du 7 au 11 décembre","2026-12-07","2026-12-11","tache","Réviser le partiel"],
 ["préparer le dossier entre le 10 et le 15 décembre","2026-12-10","2026-12-15","tache","Préparer le dossier"],
 ["rédiger le mémoire à partir du 8 jusqu'au 20","2026-12-08","2026-12-20","tache","Rédiger le mémoire"],
 ["à partir du 8 relancer les clients","2026-12-08",null,"tache","Relancer les clients"],
 ["dès lundi commencer le sport","2026-12-07",null,"tache","Commencer le sport"],
 ["du lundi au vendredi télétravail","2026-12-07","2026-12-11","tache","Télétravail"],
 ["congés du 24/12 au 02/01","2026-12-24","2027-01-02","periode","Congés"],
 ["du 26 au 2 janvier ski","2026-12-26","2027-01-02","tache","Ski"],
 ["Karim absent du 14 au 18 décembre","2026-12-14","2026-12-18","periode","Karim absent"],
 // pièges : ne pas inventer de période
 ["réunion de 9h à 12h demain",null,"2026-12-04","tache","Réunion"],
 ["acheter des pommes",null,null,"tache","Acheter des pommes"],
 ["acheter des 2 baguettes",null,null,"tache","Acheter des 2 baguettes"],
 ["lire du 1er chapitre au 3e",null,null,"tache","Lire du 1er chapitre au 3e"],
 ["payer le loyer le 5",null,"2026-12-05","tache","Payer le loyer"],
 ["départ de Sami demain",null,"2026-12-04","tache","Départ de Sami"],
];
for (const [s, st, du, k, ti] of ranges) {
  const x = C.analyze(s, null, thu);
  check(`période « ${s} »`, [x.start, x.due, x.kind, x.title], [st, du, k, ti]);
}

// 18. Les périodes et les tâches pas encore commencées ne sont pas « à faire »
const P = (s) => C.analyze(s, null, thu);
const mom = P('ma mère part le 26 décembre et revient le 2 janvier');
const later = P('à partir du 8 relancer les clients');
const urgentT = P('envoyer le devis demain');
check('période exclue de la prochaine action', C.nextAction([mom, later, urgentT], null, { avail: 60 }, thu).task.title, 'Envoyer le devis');
check('période et tâche future exclues du plan', C.dayPlan([mom, later, urgentT], null, thu, 6).map((r) => r.task.title), ['Envoyer le devis']);
check('tâche « à partir du 8 » active le 8', C.isActionable(later, new Date(2026, 11, 8, 9)), true);
check('période en cours', C.periodStatus(mom, new Date(2026, 11, 28)), 'encours');
check('période terminée', C.periodStatus(mom, new Date(2027, 0, 3)), 'fini');

// 19. Comptes à rebours
const dl = (s, n) => C.deadlineInfo(C.analyze(s, null, n || thu), thu);
check('compte à rebours : demain', dl('envoyer le devis demain').label, 'Demain');
check('compte à rebours : J-3', dl('payer le loyer le 6').label, 'J-3');
check('compte à rebours : niveau proche', dl('payer le loyer le 6').level, 'soon');
check('compte à rebours : J-6 = semaine', dl('payer le loyer le 9').level, 'week');
const lateTask = P('payer la facture'); lateTask.due = '2026-12-01';
check('compte à rebours : retard', [C.deadlineInfo(lateTask, thu).label, C.deadlineInfo(lateTask, thu).level], ['En retard', 'late']);
check('compte à rebours : période à venir', C.deadlineInfo(mom, thu).label, 'Dans 23 j');
check('compte à rebours : période en cours', C.deadlineInfo(mom, new Date(2026, 11, 31)).label, 'En cours');
check('compte à rebours : pas encore commencée', C.deadlineInfo(later, thu).label, 'Dès le 8 déc.');
check('date courte', C.fmtDay('2027-01-01'), 'ven. 1er janv.');

// 20. Agenda groupé par échéance
const groups = C.agendaGroups([mom, later, urgentT, lateTask, P('acheter du pain')], null, thu).map((g) => [g.key, g.items.length]);
check('agenda : groupes', groups, [['retard', 1], ['demain', 1], ['semaine', 1], ['plustard', 1], ['sansdate', 1]]);
check('bandeau : retard en premier', C.upcoming([mom, urgentT, lateTask], thu).map((x) => x.title), ['Payer la facture', 'Envoyer le devis', 'Ma mère en déplacement']);

// 21. Délai de préparation : une grosse tâche devient urgente plus tôt
const big = P('rédiger le mémoire (6h) le 9'), small = P('envoyer le mail le 9');
check('6 h de travail : 3 j de préparation', C.leadDays(big), 3);
check('grosse tâche à J-6 déjà urgente', C.quadrant(big, null, thu), 1);
check('petite tâche à J-6 pas encore urgente', C.quadrant(small, null, thu) === 1, false);

// 22. Calendrier : période sur plusieurs jours + rappel de retour
const evs = C.periodToEvents(mom);
const momIcs = C.buildICS(evs);
check('période : 2 événements (séjour + retour)', evs.length, 2);
check('période : du 26/12 au 3/01 exclu', /DTSTART;VALUE=DATE:20261226[\s\S]*DTEND;VALUE=DATE:20270103/.test(momIcs), true);
check('période : rappel de retour', evs[1].title, 'Retour : Ma mère');
check('export global : échéances + périodes + débuts', C.allDeadlineEvents([mom, later, urgentT, lateTask], null, thu).length, 4);

// 23. Sécurité des nouveaux champs
const s2 = C.sanitizeState({ tasks: [{ id: 'p', title: 'x', kind: 'periode', start: '2026-12-10', due: '2026-12-01' }, { id: 'q', title: 'y', kind: '<b>', start: 'bientôt' }] });
check('période sans fin cohérente : début retiré', s2.tasks[0].start, null);
check('type inconnu -> tâche', [s2.tasks[1].kind, s2.tasks[1].start], ['tache', null]);

// 24. Fiche mission : titre court + détail (session 6)
{
  const N = new Date(2026, 11, 14, 20, 0);
  const pp = C.analyze("Faire un PowerPoint pour vendredi : 10 slides sur Zara, l'envoyer à Mme Durand", null, N);
  check('fiche : titre court', pp.title, 'Faire un PowerPoint');
  check('fiche : la suite va dans le détail', pp.detail, "10 slides sur Zara, l'envoyer à Mme Durand");
  check('fiche : étapes de diaporama proposées', [pp.steps.length, pp.steps[0].done], [7, false]);
  check('fiche : durée réaliste et pas « à abandonner »', [pp.durationMin, C.quadrant(pp, null, N) <= 2], [150, true]);
  check('fiche : personne repérée', pp.person, 'Mme Durand');
  check('action ponctuelle = pas d\'étapes', [C.analyze('Envoyer le devis au client', null, N).steps, C.analyze('appeler la banque dans 2h', null, N).steps], [undefined, undefined]);
  check('« rdv : dentiste » reste un titre', C.analyze('Rdv : dentiste 14h', null, N).detail, undefined);
  // Titres trop longs écrits ailleurs (ex. par un assistant) : découpés sans perte
  const long = 'Préparer le dossier ACD109 PAC pour le comité de direction. Reprendre le cas et le budget.\n# Consignes\n- 5 pages\n' + '- ligne\n'.repeat(300);
  const L = C.sanitizeTask({ id: 'L', title: long });
  check('titre long : coupé à la 1re phrase', L.title, 'Préparer le dossier ACD109 PAC pour le comité de direction.');
  ok('titre long : rien de perdu', L.detail.startsWith('Reprendre le cas et le budget.') && L.detail.split('\n').length >= 300);
  check('titre long sans ponctuation : coupé à un espace', C.sanitizeTask({ id: 'M', title: 'mot '.repeat(80) }).title.length <= 120, true);
  // Champs écrits par Loulou : conservés à la synchro
  const lou = C.sanitizeState({ tasks: [{ id: 'x1', title: 'Dossier', detail: 'Tout le contexte', steps: ['A', { text: 'B', done: true }, '', 42], links: ['https://drive.google.com/abc', { label: 'Prof', url: 'mailto:prof@ex.fr' }, 'javascript:alert(1)', { url: 'data:text/html,x' }], person: 'Karim', waitingFor: 'la CAF', reminderFreq: 'day', reminderTime: '08:30', pinned: true }] }).tasks[0];
  check('Loulou : détail gardé', lou.detail, 'Tout le contexte');
  check('Loulou : étapes texte ou objet', lou.steps.map((x) => [x.text, x.done]), [['A', false], ['B', true]]);
  check('Loulou : liens dangereux refusés', lou.links.map((l) => l.label), ['drive.google.com', 'Prof']);
  check('Loulou : en attente écrit simplement', lou.waitingFor.who, 'la CAF');
  check('Loulou : rappel, épingle', [lou.reminderFreq, lou.reminderTime, lou.pinned], ['day', '08:30', true]);
  check('ancien fichier : aucun champ inventé', Object.keys(C.sanitizeTask({ id: 'o', title: 'Ancienne' })).filter((k) => ['detail', 'steps', 'links', 'person', 'waitingFor', 'pinned', 'reminderFreq'].includes(k)), []);
  // En attente de quelqu'un
  const w = C.analyze('En attente de Karim pour le devis, relancer jeudi', null, N);
  check('attente : qui et relance', [w.waitingFor.who, w.waitingFor.followUp], ['Karim', '2026-12-17']);
  check('attente : hors de la liste d\'actions avant la relance', [C.isActionable(w, N), C.isActionable(w, new Date(2026, 11, 17, 9))], [false, true]);
  check('attente : relance par défaut à 3 jours', C.followUpDate({ waitingFor: { who: 'X', since: '2026-12-14' } }), '2026-12-17');
  // Épinglée = passe devant
  const A = C.analyze('Réviser le partiel pour demain !!', null, N), B = C.analyze('Ranger le bureau', null, N);
  B.pinned = true;
  check('épinglée : prochaine action', C.nextAction([A, B], null, {}, N).task.id, B.id);
  check('épinglée : 1re du plan', C.dayPlan([A, B], null, N)[0].task.id, B.id);
  // Recherche plein texte
  ok('recherche : dans le détail et les étapes', C.searchText(pp).includes('zara') && C.searchText(pp).includes('diapos'));
  // Lien du rappel : la fiche voyage dans l'adresse (accents compris)
  const enc = C.encodeMission(pp), dec = C.decodeMission(enc);
  check('lien : fiche décodée', [dec.id, dec.title, dec.detail, dec.steps.length], [pp.id, 'Faire un PowerPoint', "10 slides sur Zara, l'envoyer à Mme Durand", 7]);
  ok('lien : caractères sûrs pour une adresse', /^[A-Za-z0-9_-]+$/.test(enc));
  check('lien abîmé : rien', C.decodeMission('!!!pas-une-fiche'), null);
  const trap = C.decodeMission(Buffer.from(JSON.stringify({ i: '__proto__', t: '<img src=x>', l: [['x', 'javascript:alert(1)']] })).toString('base64'));
  check('lien piégé : filtré', [trap.id, trap.links], ['lien', undefined]);
  // Rappels : titre court, fiche + lien dans la description, rappel répété sans doublon
  const evs = C.withMission([C.taskToEvent(pp, null, N)], [pp], 'https://nanouxit.github.io/free-brain/');
  ok('rappel : titre seul', evs[0].title === 'Faire un PowerPoint');
  ok('rappel : prochaine étape + détail + lien', /Prochaine étape : Relire la consigne/.test(evs[0].desc) && /Zara/.test(evs[0].desc) && /Ouvrir la fiche : https:\/\/nanouxit\.github\.io\/free-brain\/#m=/.test(evs[0].desc));
  const icsTxt = C.buildICS(evs).replace(/\r\n /g, '');
  ok('rappel : champ URL', /\r\nURL:https:\/\/nanouxit\.github\.io\/free-brain\/#m=[A-Za-z0-9_-]+\r\n/.test(icsTxt));
  pp.reminderFreq = 'day';
  const rem = C.reminderEvent(pp, N);
  check('rappel quotidien jusqu\'à l\'échéance', [rem.rrule, rem.start.getHours(), C.ymd(rem.start)], ['FREQ=DAILY;UNTIL=20261218T235959', 9, '2026-12-15']);
  ok('rappel quotidien dans le fichier', /RRULE:FREQ=DAILY;UNTIL=20261218T235959/.test(C.buildICS([rem])));
  check('règle de répétition piégée refusée', /RRULE/.test(C.buildICS([{ ...rem, rrule: 'FREQ=SECONDLY;X=1' }])), false);
  check('URL non https refusée dans le fichier', /URL:/.test(C.buildICS([{ ...evs[0], url: 'javascript:alert(1)' }])), false);
}

// 25. Mes modèles d'étapes (session 7)
{
  const N = new Date(2026, 11, 14, 21, 0);
  check('modèle : note de synthèse reconnue avant « dossier »', [C.findTemplate('Note de synthèse Jacquet pour le 18').id, C.analyze('Note de synthèse Jacquet pour le 18', null, N).steps.length], ['note-synthese', 7]);
  check('modèle : oral de groupe (diaporama + conducteur)', C.findTemplate('Oral de groupe DEUCHE vendredi').id, 'oral-groupe');
  const prof = C.sanitizeState({ profile: { templates: [
    { id: 'diaporama', name: 'Mon diapo', keywords: ['powerpoint'], steps: ['Plan', 'Slides'], min: 60 },
    { id: 'sport-x', name: 'Sport', keywords: ['seance'], steps: ['Échauffement', 'Séance'] },
    { id: 'devis', off: true },
    { id: '__proto__', name: 'x', keywords: ['a'], steps: ['b'] },
    { id: 'vide', name: 'Vide', keywords: [], steps: ['a'] },
  ] } }).profile;
  check('modèle : filtrés (piège, vide)', prof.templates.map((m) => m.id), ['diaporama', 'sport-x', 'devis']);
  check('modèle : le mien remplace celui de l\'appli', [C.missionTemplate('Faire un PowerPoint', prof), C.analyze('Faire un PowerPoint pour vendredi', prof, N).durationMin], [['Plan', 'Slides'], 60]);
  check('modèle : un modèle à moi', C.missionTemplate('séance de sport', prof), ['Échauffement', 'Séance']);
  check('modèle : masqué = plus proposé', C.findTemplate('rédiger la proposition commerciale', prof).id, 'dossier');
  check('modèle : action ponctuelle toujours sans étapes', C.missionTemplate('Envoyer le PowerPoint', prof), []);
  check('modèle : sans modèles perso, aucun champ ajouté', 'templates' in C.sanitizeState({ profile: {} }).profile, false);
}

// 26. « Développer avec Gemini » et historique (session 8)
{
  const N = new Date(2026, 11, 14, 23, 0);
  const t = C.analyze('Faire un PowerPoint pour vendredi : 10 slides sur Zara', null, N);
  const pr = C.aiDevelopPrompt(t, null, N);
  ok('IA : la consigne contient la mission et l\'interdiction d\'inventer', pr.includes('« Faire un PowerPoint »') && pr.includes('10 slides sur Zara') && /n'invente AUCUN fait/.test(pr));
  ok('IA : la consigne reprend les étapes déjà là', pr.includes('- Faire le plan (une idée par diapo)'));
  const out = { detail: '# Objectif\n- Présenter Zara\n<img src=x onerror=1>', steps: ['1. Lire la consigne', '- Faire le plan', '', 42, 'x'.repeat(300)] };
  const patch = C.applyAiDevelop(t, out);
  ok('IA : détail ajouté à la suite, marqué « à vérifier »', patch.detail.startsWith('10 slides sur Zara\n\n---\n# Objectif') && patch.detail.endsWith('(Proposé par l\'IA Gemini : à vérifier.)'));
  check('IA : étapes nettoyées et bornées', patch.steps.map((x) => x.text.length <= 120 && !/^[-\d]/.test(x.text)), [true, true, true]);
  t.steps[0].done = true;
  check('IA : étapes commencées jamais remplacées', 'steps' in C.applyAiDevelop(t, out), false);
  check('IA : réponse vide ou bizarre = rien', [C.applyAiDevelop(t, null), C.applyAiDevelop(t, { detail: 42, steps: 'x' }), C.applyAiDevelop(t, [])], [null, null, null]);
  ok('IA : sécurité, le code reste du texte (affiché échappé)', C.sanitizeTask({ id: 'a', title: 'x', detail: patch.detail }).detail.includes('<img src=x onerror=1>'));
  // Historique
  const d = (y, m, dd) => new Date(y, m, dd, 12).getTime();
  const tasks = [
    { id: 'a', title: 'Note de synthèse Zara', done: true, doneAt: d(2026, 11, 10), domainId: 'etudes', detail: 'constat analyse' },
    { id: 'b', title: 'Devis client', done: true, doneAt: d(2026, 11, 12), domainId: 'alternance' },
    { id: 'c', title: 'Dossier PAC', done: true, doneAt: d(2026, 10, 20), domainId: 'etudes' },
    { id: 'e', title: 'Pas fini', done: false },
    { id: 'f', title: 'Effacée', done: true, deleted: true, doneAt: d(2026, 11, 13) },
  ];
  const h = C.historyGroups(tasks);
  check('historique : par mois, le plus récent d\'abord', h.groups.map((g) => [g.label, g.items.map((x) => x.id)]), [['Décembre 2026', ['b', 'a']], ['Novembre 2026', ['c']]]);
  check('historique : total sans les effacées ni les en cours', h.total, 3);
  check('historique : recherche dans le détail', C.historyGroups(tasks, { q: 'analyse' }).total, 1);
  check('historique : filtre par domaine', C.historyGroups(tasks, { domainId: 'etudes' }).groups.flatMap((g) => g.items.map((x) => x.id)), ['a', 'c']);
}

// 27. Bilan de la semaine et boîte de réception (session 9)
{
  const N = new Date(2026, 11, 14, 9, 0); // lundi
  const day = (dd) => new Date(2026, 11, dd, 12).getTime();
  const tasks = [
    { id: 'f1', title: 'Dossier PAC', done: true, doneAt: day(12), domainId: 'etudes', durationMin: 120, createdAt: 1 },
    { id: 'f2', title: 'Ranger', done: true, doneAt: day(1), domainId: 'perso', createdAt: 1 },
    { id: 'r1', title: 'Rendre le rapport', due: '2026-12-11', domainId: 'etudes', durationMin: 60, createdAt: 1 },
    { id: 'r2', title: 'Appeler maman', snoozes: 3, createdAt: 1 },
    { id: 'w1', title: 'Devis', waitingFor: { who: 'Karim', since: '2026-12-10', followUp: null }, createdAt: 1 },
    { id: 'h1', title: 'Mémoire', due: '2026-12-17', durationMin: 300, createdAt: 1 },
    { id: 'h2', title: 'Diaporama', due: '2026-12-17', durationMin: 150, createdAt: 1 },
    { id: 'p1', title: 'Stage', kind: 'periode', start: '2026-12-16', due: '2026-12-18', createdAt: 1 },
  ].map((t) => C.sanitizeTask(t));
  const r = C.weekReview(tasks, null, N);
  check('bilan : fait sur 7 jours seulement', r.done.map((t) => t.id), ['f1']);
  check('bilan : a glissé (en retard, reporté 2 fois et plus)', r.slipped.map((t) => t.id).sort(), ['r1', 'r2']);
  check('bilan : en attente, relance due', [r.waiting[0].task.id, r.waiting[0].followUp, r.waiting[0].due], ['w1', '2026-12-13', true]);
  const jeu = r.days.find((d) => d.date === '2026-12-17');
  check('bilan : jour chargé repéré (7 h 30 > 6 h)', [jeu.load, jeu.heavy, jeu.periods.map((p) => p.id)], [450, true, ['p1']]);
  ok('bilan : phrase de synthèse', /1 tâche faite en 7 jours, surtout en Études · 2 choses ont glissé · jeu\. et? ?.*chargé/.test(r.summary) || /jeu\. sera chargé/.test(r.summary));
  const txt = C.reviewText(r);
  ok('bilan : texte à copier complet', txt.includes('Fait :\n- Dossier PAC') && txt.includes('Appeler maman (reportée 3 fois)') && txt.includes('Devis : Karim') && /jeu\. 17 déc\. \(chargé\) : Stage, Mémoire, Diaporama/.test(txt));
  // Boîte de réception
  const lines = C.inboxLines([
    { number: 7, title: '  Faire le diaporama pour vendredi ', body: '10 slides\r\nsur Zara' },
    { number: 8, title: 'PR', pull_request: {} },
    { number: 9, title: '   ' },
    { number: '10', title: 'mauvais numéro' },
    { number: 11, title: 'x'.repeat(500), body: 42 },
  ]);
  check('boîte : issues valides seulement', lines.map((l) => l.id), ['inbox-7', 'inbox-11']);
  check('boîte : texte nettoyé et borné', [lines[0].title, lines[0].body, lines[1].title.length, lines[1].body], ['Faire le diaporama pour vendredi', '10 slides\nsur Zara', 300, '']);
  check('boîte : réponse bizarre = rien', [C.inboxLines(null), C.inboxLines({ message: 'Bad credentials' })], [[], []]);
}

// Dates sans année déjà passées (écrit le mardi 29 décembre 2026)
{
  const n29 = new Date(2026, 11, 29, 10);
  const A = (txt) => C.analyze(txt, C.DEFAULT_PROFILE || undefined, n29);
  const mom = A('ma mère part le 26 décembre et revient le 2 janvier');
  check('période déjà commencée : le début reste dans le passé', [mom.kind, mom.start, mom.due], ['periode', '2026-12-26', '2027-01-02']);
  const vac = A('du 26 décembre au 2 janvier vacances');
  check('« du … au … » déjà commencé', [vac.start, vac.due], ['2026-12-26', '2027-01-02']);
  check('date passée de 1 jour = en retard, pas l\'an prochain', A('Réviser le partiel le 28 décembre').due, '2026-12-28');
  check('date passée de 7 jours = encore en retard', A('Rendre le rapport le 22/12').due, '2026-12-22');
  check('date passée de plus de 7 jours = l\'an prochain', A('Anniversaire de Léa le 15 décembre').due, '2027-12-15');
  check('période entièrement passée = l\'an prochain', [A('stage du 1er au 5 décembre').start, A('stage du 1er au 5 décembre').due], ['2027-12-01', '2027-12-05']);
}

console.log(fail ? `\n${fail} échec(s), ${pass} réussi(s)` : `OK : ${pass} tests réussis`);
process.exit(fail ? 1 : 0);
