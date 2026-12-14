// Tests du planificateur « Organiser ma journée » — lancer avec : node tests/planner.test.js
// Référence : dimanche 13/12/2026 à 21h ; on organise le lundi 14/12.
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'core.js'));
const P = require(path.join(__dirname, '..', 'planner.js'));
let pass = 0, fail = 0;
function check(name, got, exp) {
  if (JSON.stringify(got) === JSON.stringify(exp)) pass++;
  else { fail++; console.log(`✗ ${name} : attendu ${JSON.stringify(exp)}, obtenu ${JSON.stringify(got)}`); }
}
const ok = (name, cond) => check(name, !!cond, true);
const now = new Date(2026, 11, 13, 21, 0);
const MON = '2026-12-14';
const profile = { domains: C.DEFAULT_DOMAINS, places: [
  { id: 'maison', name: 'Maison', aliases: [], lat: 48.7148, lon: 2.2287, label: 'Palaiseau' },
  { id: 'ecole', name: 'École', aliases: [], lat: 48.7092, lon: 2.3867, label: 'Athis-Mons' },
] };
const noSchool = { domains: C.DEFAULT_DOMAINS, places: [profile.places[0]] };
const mk = (lines, prof) => lines.map((l) => C.analyze(l, prof || profile, now));
const where = (s, prof) => { const p = P.placeOf(C.analyze(s, prof || profile, now), prof || profile); return p ? (p.unknown ? '?' + p.label : p.label) : null; };
// Les étapes se suivent sans se chevaucher
function chronological(plan) {
  let t = -1;
  for (const s of plan.steps) {
    const a = s.type === 'move' ? s.dep : s.start, b = s.type === 'move' ? s.arr : s.end;
    if (s.type === 'fixed' && s.until) { t = Math.max(t, b); continue; }
    if (a < t || b < a) return false;
    t = b;
  }
  return true;
}
const BASE = ['Réviser le partiel de droit pour mardi !!', 'Envoyer le devis au client avant lundi', 'Appeler maman', 'Poster le colis', 'Faire les courses', 'Faire le ménage', 'Rédiger le mini-mémoire pour vendredi', 'Regarder la nouvelle série'];

// 1. Lieux compris dans les phrases
check('ville après « à »', where('lundi à 14h je dois aller à Paris'), 'Paris');
check('accents facultatifs', where('lundi 17h rdv à Evry'), 'Évry');
check('gare', where('train à Massy TGV à 17h50'), 'Massy TGV');
check('lieu perso', where("je finis l'école à 17h"), 'École');
check('lieu perso non renseigné = signalé', where("je finis l'école à 17h", noSchool), '?École');
check('commune à tirets écrite sans tirets', where('aller à Saint Germain en Laye'), 'Saint-Germain-en-Laye');
check('ville au milieu de la phrase', where("rdv à la CAF d'Évry"), 'Évry');
check('personne inconnue signalée', where('passer chez Karim à 18h'), '?Karim');
for (const s of ['réviser le cours de droit', 'écrire à Orange pour la box', 'envoyer le mail à Paul', 'rendez-vous chez le dentiste', 'travail sur le mémoire', 'aller chez Leclerc', 'payer le loyer']) check(`pas de faux lieu : ${s}`, where(s), null);
check('lieu saisi à la main', P.placeByName('massy', profile).label, 'Massy');
check('lieu saisi inconnu', P.placeByName('Lyon', profile).unknown, true);
check('1 270 communes chargées', P.communeCount() > 1250, true);

// 2. Nature des tâches
const nat = (s) => { const t = C.analyze(s, profile, now); return P.natureOf(t, P.placeOf(t, profile)); };
check('course = en chemin', [nat('poster le colis'), nat('acheter du pain'), nat('passer à la banque')], ['errand', 'errand', 'errand']);
check('appeler la banque ≠ course', nat('appeler la banque'), 'any');
check('ménage = maison', nat('faire le ménage'), 'home');

// 3. Plages horaires (corrige « de 9h à 17h » compris comme 17h)
const cours = C.analyze('cours de 9h à 17h lundi', profile, now);
check('plage : début et durée', [cours.time, cours.durationMin], ['09:00', 480]);
check('plage : titre propre', C.analyze('entre 10h et 11h appeler la banque', profile, now).title, 'Appeler la banque');
check('plage avec tiret', C.analyze('sport 18h-19h30', profile, now).durationMin, 90);

// 4. Temps de trajet estimés
const paris = P.placeByName('Paris'), evry = P.placeByName('Évry'), massy = P.placeByName('Massy'), athis = P.placeByName('Athis-Mons'), tgv = P.placeByName('Massy TGV');
const tPE = P.travelMin(paris, evry, 'transports');
ok('Paris → Évry en transports : entre 55 et 85 min', tPE >= 55 && tPE <= 85);
ok('Massy → Évry : entre 40 et 70 min', P.travelMin(massy, evry, 'transports') >= 40 && P.travelMin(massy, evry, 'transports') <= 70);
check('même lieu = 0 min', P.travelMin(massy, massy, 'transports'), 0);
check('lieu inconnu = trajet non compté', P.travelMin(massy, { unknown: true, label: 'x' }, 'transports'), 0);
ok('à pied plus long qu\'en transports', P.travelMin(athis, tgv, 'pied') > P.travelMin(athis, tgv, 'transports'));
check('arrondi à 5 min', P.travelMin(athis, tgv, 'transports') % 5, 0);
ok('itinéraire iPhone', /^https:\/\/maps\.apple\.com\/\?saddr=48\.\d+,2\.\d+&daddr=48\.62.*dirflg=r$/.test(P.routeUrl(massy, evry, 'transports', true)));
ok('itinéraire Google', /travelmode=transit/.test(P.routeUrl(massy, evry, 'transports', false)));

// 5. Exemple 1 : Paris 14h, Évry 17h, Massy 19h
const day1 = mk(['lundi à 14h je dois aller à Paris', 'lundi 17h rdv à Evry', 'lundi 19h être à Massy', ...BASE]);
const ctx1 = P.dayContext(day1, profile, { now, date: MON });
check('rendez-vous dans l\'ordre', ctx1.anchors.map((a) => a.placeLabel), ['Paris', 'Évry', 'Massy']);
check('départ de la maison à 8h', [ctx1.startPlace.label, P.hm(ctx1.startMin)], ['Maison', '8h00']);
const alt1 = P.alternatives(ctx1, { seed: 1 });
const p1 = alt1.plans[0];
check('1re idée = Priorités d\'abord', p1.strat, 'priorite');
check('aucun retard', p1.conflicts.filter((c) => c.kind === 'retard').length, 0);
ok('étapes chronologiques', alt1.plans.every(chronological));
const firstMove = p1.steps.find((s) => s.type === 'move' && s.to && s.to.label === 'Paris');
ok('départ pour Paris calculé avant 14h', firstMove && firstMove.arr <= 14 * 60 - 5);
const fixedOrder = p1.steps.filter((s) => s.type === 'fixed').map((s) => s.placeLabel);
check('enchaîne Paris → Évry → Massy', fixedOrder, ['Paris', 'Évry', 'Massy']);
const back = p1.steps.map((s) => s.type).lastIndexOf('move');
check('dernier trajet : vers la maison', p1.steps[back].to.label, 'Maison');
ok('rentre à la maison après le dernier rdv', back > p1.steps.map((s) => s.type).lastIndexOf('fixed'));
ok('après le retour : seulement des tâches à la maison', p1.steps.slice(back + 1).every((s) => s.place && s.place.label === 'Maison'));
const placed1 = new Set(p1.steps.filter((s) => s.id).map((s) => s.title).concat(p1.steps.flatMap((s) => (s.transit || []).map((x) => x.title))));
ok('urgent placé : le devis', placed1.has('Envoyer le devis au client'));
ok('urgent placé : la révision', placed1.has('Réviser le partiel de droit'));
ok('la série (plus tard) n\'est pas casée en priorité', !placed1.has('Regarder la nouvelle série'));
check('rien d\'urgent oublié', P.forgotten(p1).length, 0);
const menage = p1.steps.find((s) => s.title === 'Faire le ménage');
ok('ménage fait à la maison', !menage || (menage.place && menage.place.label === 'Maison'));
ok('au moins 2 idées différentes', alt1.plans.length >= 2 && new Set(alt1.plans.map((p) => p.coarse)).size === alt1.plans.length);
check('même graine = même plan (reproductible)', P.alternatives(ctx1, { seed: 1 }).plans[0].sig, p1.sig);

// 6. « Autres idées » : propose du neuf tant que c'est possible
const seen = new Set(alt1.plans.map((p) => p.coarse));
const alt2 = P.alternatives(ctx1, { seed: 2, seen });
ok('autres idées : au moins une nouvelle', alt2.plans.some((p) => !seen.has(p.coarse)) || alt2.repeated);
ok('autres idées : toujours sans retard', alt2.plans.every((p) => !p.conflicts.some((c) => c.kind === 'retard')));

// 7. Exemple 2 : école jusqu'à 17h, train à Massy TGV à 17h50
const day2 = mk(["lundi je finis l'école à 17h", 'lundi train à Massy TGV à 17h50', ...BASE]);
const ctx2 = P.dayContext(day2, profile, { now, date: MON });
const p2 = P.alternatives(ctx2, { seed: 1 }).plans[0];
const fx = p2.steps.filter((s) => s.type === 'fixed');
check('école : présent jusqu\'à 17h', [fx[0].until, P.hm(fx[0].end)], [true, '17h00']);
const mv2 = p2.steps.find((s) => s.type === 'move');
check('départ de l\'école à 17h', [mv2.from.label, P.hm(mv2.dep)], ['École', '17h00']);
const c2 = p2.conflicts[0];
check('train : c\'est serré (marge < 10 min)', [c2 && c2.kind, c2 && c2.need], ['serre', 10]);
ok('appel passé pendant le trajet', mv2.transit.some((x) => x.title === 'Appeler maman'));
ok('rien après le départ du train', p2.steps[p2.steps.length - 1].type === 'fixed' && p2.steps[p2.steps.length - 1].leaves);
ok('ce qui ne rentre pas est signalé', P.forgotten(p2).some((x) => x.title === 'Envoyer le devis au client'));

// 8. Impossible à temps : alerte de retard chiffrée
const day3 = mk(['lundi rdv à Paris de 14h à 15h', 'lundi 15h10 réunion à Evry']);
const p3 = P.alternatives(P.dayContext(day3, profile, { now, date: MON }), {}).plans[0];
const late = p3.conflicts.find((c) => c.kind === 'retard');
ok('retard détecté', late && late.late >= 40);
check('retard : trajet nommé', late && [late.from, late.to], ['Paris', 'Évry']);

// 9. Grosse tâche découpée pour tenir dans un créneau
const day4 = mk(['lundi rdv à Massy à 10h', 'lundi rdv à Massy à 12h30', 'Rédiger le mémoire (5h) pour mercredi']);
const p4 = P.buildPlan(P.dayContext(day4, profile, { now, date: MON }), 'priorite', 1, 0);
const chunks = p4.steps.filter((s) => s.title === 'Rédiger le mémoire');
ok('mémoire découpé en morceaux', chunks.length >= 2 && chunks.every((s) => s.work <= 120));
ok('morceau sur place entre deux rdv à Massy', chunks.some((s) => s.start >= 10 * 60 + 30 && s.end <= 12 * 60 + 25));

// 10. Sans aucun lieu renseigné : ça marche quand même, sans trajet
const bare = { domains: C.DEFAULT_DOMAINS };
const p5 = P.alternatives(P.dayContext(mk(['lundi 14h rdv dentiste', ...BASE], bare), bare, { now, date: MON }), {}).plans[0];
check('sans lieux : aucun trajet', p5.travelMin, 0);
ok('sans lieux : tâches casées', p5.count >= 4 && chronological(p5));

// 11. Aujourd'hui : on part de maintenant, les rdv passés sont ignorés
const tNow = new Date(2026, 11, 14, 15, 2);
const today = [C.analyze('rdv à Paris à 9h', profile, new Date(2026, 11, 14, 7)), C.analyze('rdv à Massy à 18h', profile, new Date(2026, 11, 14, 7))];
const ctx6 = P.dayContext(today, profile, { now: tNow, date: MON });
check('aujourd\'hui : départ au prochain créneau de 5 min', P.hm(ctx6.startMin), '15h10');
check('rdv passé ignoré', P.buildPlan(ctx6, 'priorite', 1, 0).steps.filter((s) => s.type === 'fixed').map((s) => s.placeLabel), ['Massy']);

// 12. Calendrier : rappels de départ
const evs = P.planToEvents(p1, MON, 'transports');
const dep = evs.find((e) => /Partir → Paris/.test(e.title));
ok('départ dans le calendrier', dep && dep.alarms.join() === '10,0' && dep.start.getHours() * 60 + dep.start.getMinutes() === firstMove.dep);
ok('fichier calendrier valide', /BEGIN:VCALENDAR[\s\S]*Partir/.test(C.buildICS(evs)));

// 13. Sécurité : lieux et réglages filtrés
const dirty = C.sanitizeState({ tasks: [{ id: 'a', title: 'x', place: '<img src=x>'.repeat(30) }], profile: { domains: [], places: [
  { id: '__proto__', name: 'x', lat: 1, lon: 1 }, { id: 'ok', name: 'Salle', lat: '48', lon: 2, aliases: ['a'.repeat(99), 3, null] }, { id: 'geo', name: 'G', lat: 999, lon: 2 },
], plan: { mode: 'fusée', dayStart: '25:99', dayEnd: '20:00', returnHome: 'non' } } });
check('lieu de tâche tronqué', dirty.tasks[0].place.length, 80);
check('identifiant piégé rejeté', dirty.profile.places.map((p) => p.id), ['ok', 'geo']);
check('coordonnées invalides ignorées', [dirty.profile.places[0].lat, dirty.profile.places[1].lat], [undefined, undefined]);
check('alias nettoyés', dirty.profile.places[0].aliases.map((a) => a.length), [30]);
check('réglages ramenés à des valeurs sûres', dirty.profile.plan, { mode: 'transports', dayStart: '08:00', dayEnd: '20:00', returnHome: true });

// 14. En voiture : autres temps, toujours cohérent
const pCar = P.alternatives(P.dayContext(day1, profile, { now, date: MON, cfg: { mode: 'voiture' } }), {}).plans[0];
ok('voiture : plan chronologique sans retard', chronological(pCar) && !pCar.conflicts.some((c) => c.kind === 'retard'));

console.log(fail ? `\n${fail} échec(s), ${pass} réussi(s)` : `OK : ${pass} tests du planificateur réussis`);
process.exit(fail ? 1 : 0);
