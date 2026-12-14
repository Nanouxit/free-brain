/* Cerveau Libre — planificateur logique de la journée (aucune dépendance, aucun serveur).
 * Il enchaîne rendez-vous fixes, trajets et tâches : quoi faire, où, dans quel ordre, et quand partir.
 * Les temps de trajet sont des ESTIMATIONS hors ligne (distance à vol d'oiseau + vitesse moyenne réaliste),
 * jamais des horaires en temps réel : l'app propose un lien « Itinéraire » pour vérifier.
 * Fonctionne dans le navigateur (window.Planner) et dans Node (module.exports) pour les tests.
 */
(function (root) {
  'use strict';
  const C = root.Core || (typeof require !== 'undefined' ? require('./core.js') : null);
  const RAW = root.PLACES_IDF || (typeof require !== 'undefined' ? require('./places-data.js') : '');

  const pad = (n) => String(n).padStart(2, '0');
  const hm = (min) => { const m = Math.round(min); return `${Math.floor(m / 60) % 24}h${pad(((m % 60) + 60) % 60)}`; };
  const round5 = (m) => Math.ceil(m / 5) * 5;
  // Texte comparable : minuscules, sans accents, tirets et apostrophes -> espaces, saint -> st
  const nk = (s) => C.norm(s).replace(/[-'’_/]/g, ' ').replace(/\bsainte\b/g, 'ste').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  // ---------- Lieux ----------
  const COMMUNES = new Map(); // clé normalisée -> { label, lat, lon }
  let MAXW = 1;
  for (const row of String(RAW).split(';')) {
    const [label, lat, lon] = row.split(',');
    if (!label || !lat) continue;
    const key = nk(label.replace(/ \(\d\d\)$/, ''));
    if (!COMMUNES.has(key)) COMMUNES.set(key, { key: 'c:' + key, label, lat: +lat, lon: +lon, kind: 'commune' });
    MAXW = Math.max(MAXW, key.split(' ').length);
  }
  // Gares et aéroports (coordonnées vérifiées sur la base des gares SNCF/RATP)
  const HUBS = [
    ['Massy TGV', 48.7258, 2.2613, ['massy tgv', 'gare de massy tgv', 'gare tgv de massy']],
    ['Massy-Palaiseau (gare)', 48.7264, 2.2575, ['massy palaiseau', 'gare de massy palaiseau', 'gare de massy']],
    ['Gare de Lyon', 48.8449, 2.3735, ['gare de lyon']],
    ['Gare Montparnasse', 48.8412, 2.3205, ['montparnasse']],
    ['Gare du Nord', 48.8802, 2.3552, ['gare du nord']],
    ["Gare de l'Est", 48.8767, 2.3584, ['gare de l est']],
    ['Gare Saint-Lazare', 48.8762, 2.3253, ['st lazare']],
    ["Gare d'Austerlitz", 48.8423, 2.3649, ['austerlitz']],
    ['Gare de Bercy', 48.8392, 2.3828, ['gare de bercy', 'paris bercy']],
    ['Châtelet–Les Halles', 48.8623, 2.3467, ['chatelet', 'les halles']],
    ['La Défense', 48.8915, 2.2425, ['la defense']],
    ['Marne-la-Vallée–Chessy', 48.8699, 2.7827, ['marne la vallee', 'chessy', 'disneyland', 'disney']],
    ['Aéroport Charles-de-Gaulle', 49.0042, 2.5711, ['roissy', 'cdg', 'charles de gaulle']],
    ["Aéroport d'Orly", 48.7262, 2.3652, ['aeroport d orly', 'aeroport orly', 'orly aeroport', 'aeroport de orly']],
    ['Gare de Juvisy', 48.6892, 2.3827, ['gare de juvisy']],
    ["Gare d'Évry-Courcouronnes", 48.6255, 2.4286, ['gare d evry', 'gare de evry']],
    ['Versailles-Chantiers', 48.7958, 2.1359, ['versailles chantiers']],
  ].map(([label, lat, lon, aliases]) => ({ key: 'g:' + nk(label), label, lat, lon, kind: 'gare', aliases: aliases.map(nk) }));

  // Lieux personnels : 3 emplacements proposés, à compléter dans Réglages
  const PLACE_SLOTS = [
    { id: 'maison', name: 'Maison', aliases: ['maison', 'chez moi', 'domicile', 'appart', 'appartement'] },
    { id: 'ecole', name: 'École', aliases: ['école', 'cnam', 'fac', 'université', 'campus', 'lycée', 'iut'] },
    { id: 'travail', name: 'Travail', aliases: ['travail', 'boulot', 'taf', 'bureau', 'entreprise', 'alternance'] },
  ];
  function personalPlaces(profile) {
    const mine = (profile && Array.isArray(profile.places)) ? profile.places : [];
    const out = [];
    for (const slot of PLACE_SLOTS) {
      const p = mine.find((x) => x.id === slot.id);
      const words = [...slot.aliases, ...((p && p.aliases) || [])];
      out.push({ ...slot, ...(p || {}), words, aliases: [...new Set(words.map(nk).filter(Boolean))] });
    }
    for (const p of mine) if (!PLACE_SLOTS.some((s) => s.id === p.id)) { const words = [p.name, ...(p.aliases || [])]; out.push({ ...p, words, aliases: [...new Set(words.map(nk).filter(Boolean))] }); }
    return out.map((p) => ({ ...p, key: 'p:' + p.id, kind: 'perso', label: p.name, known: typeof p.lat === 'number' && typeof p.lon === 'number' }));
  }

  // Mots qui précèdent un lieu (« à Massy », « au cnam », « chez moi », « gare de… », « finis l'école »)
  const PREPS = ['a', 'au', 'aux', 'en', 'vers', 'sur', 'depuis', 'de', 'du', 'des', 'd', 'chez', 'direction', 'jusqu a', 'jusqu au', 'gare de', 'gare d',
    'finis', 'fini', 'finit', 'termine', 'sors de', 'sortie de', 'sortir de', 'quitte', 'quitter', 'rentrer', 'rentre', 'retour', 'retourner'];
  const ARTICLES = ['la', 'le', 'l', 'les'];
  // Communes dont le nom est aussi un mot courant : seulement après « à », « vers », « gare de »…
  const RISKY = new Set(['vert', 'saints', 'ury', 'mours', 'gas', 'le pin', 'bray', 'ver', 'boissy', 'mareil', 'nanteau', 'moret', 'ecuelles', 'chelles', 'fontaine', 'chamigny', 'herme', 'bois', 'longues', 'saints']);
  const STRONG = new Set(['a', 'au', 'vers', 'direction', 'gare de', 'gare d', 'jusqu a', 'chez']);
  const MOVE_RE = /\b(aller|vais|va|passer|passe|rejoindre|rejoins|rdv|rendez vous|retrouver|retrouve|etre a|etre au|etre chez|me rendre|se rendre|direction|train|tgv|bus|rer|deplacement|visite|reunion|cours|stage|entretien)\b/;

  function findPlaceIn(text, profile) {
    const t = ' ' + nk(text) + ' ';
    const words = t.trim().split(' ');
    // 1. Lieux personnels (avec une préposition, sauf « chez moi »)
    for (const p of personalPlaces(profile)) {
      for (const a of p.aliases) {
        if (!a) continue;
        const found = a.startsWith('chez ') ? t.includes(' ' + a + ' ')
          : new RegExp(' (?:' + PREPS.join('|') + ')(?: (?:' + ARTICLES.join('|') + '))? ' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ').test(t);
        if (found) return p.known ? { key: p.key, label: p.label, lat: p.lat, lon: p.lon, kind: 'perso', slot: p.id } : { label: p.label, unknown: true, slot: p.id, kind: 'perso' };
      }
    }
    // 2. Gares / aéroports (noms assez distinctifs pour être trouvés partout)
    for (const h of HUBS) for (const a of h.aliases) if (t.includes(' ' + a + ' ')) return h;
    // 3. Communes : après une préposition, le nom le plus long possible
    for (let i = 0; i < words.length; i++) {
      for (const len of [2, 1]) {
        const prep = words.slice(i, i + len).join(' ');
        if (!PREPS.includes(prep)) continue;
        let j = i + len;
        if (ARTICLES.includes(words[j]) && !COMMUNES.has(words.slice(j, j + 2).join(' '))) j++;
        for (let n = Math.min(MAXW, words.length - j); n >= 1; n--) {
          let cand = words.slice(j, j + n).join(' ');
          if (cand === 'paris' || /^paris \d/.test(cand)) cand = 'paris';
          const c = COMMUNES.get(cand);
          if (!c) continue;
          if ((RISKY.has(cand) || cand.length < 4) && !STRONG.has(prep)) continue;
          return c;
        }
      }
    }
    // 4. Déplacement vers un lieu inconnu (« chez Karim », « à Lyon ») : on le signale sans l'inventer
    if (MOVE_RE.test(t)) {
      const m = String(text).match(/\b(?:chez|à|au|a)\s+((?:[A-ZÀ-Ý][\p{L}'’-]+)(?:\s+[A-ZÀ-Ý][\p{L}'’-]+)?)/u);
      if (m && !/^(Paris)$/.test(m[1]) && !has(nk(m[1]), ERRAND) && !STORES.includes(nk(m[1]))) return { label: m[1], unknown: true, kind: 'inconnu' };
    }
    return null;
  }
  // Lieu saisi à la main (champ « Lieu » d'une tâche, ville d'un lieu personnel)
  function placeByName(name, profile) {
    const k = nk(name);
    if (!k) return null;
    for (const p of personalPlaces(profile)) if (nk(p.name) === k || p.aliases.includes(k)) return p.known ? { key: p.key, label: p.label, lat: p.lat, lon: p.lon, kind: 'perso', slot: p.id } : { label: p.label, unknown: true, slot: p.id, kind: 'perso' };
    for (const h of HUBS) if (nk(h.label) === k || h.aliases.includes(k)) return h;
    const c = COMMUNES.get(k.replace(/^paris \d.*$/, 'paris'));
    if (c) return c;
    const pref = [...COMMUNES.keys()].filter((x) => x.startsWith(k));
    if (pref.length === 1) return COMMUNES.get(pref[0]);
    return { label: String(name).trim().slice(0, 60), unknown: true, kind: 'inconnu' };
  }
  function communeByName(name) {
    const k = nk(name).replace(/ \d\d$/, '');
    if (COMMUNES.has(k)) return COMMUNES.get(k);
    const h = HUBS.find((x) => nk(x.label) === k || x.aliases.includes(k));
    if (h) return h;
    const pref = [...COMMUNES.keys()].filter((x) => x.startsWith(k));
    return pref.length === 1 ? COMMUNES.get(pref[0]) : null;
  }
  const placeNames = () => [...HUBS.map((h) => h.label), ...[...COMMUNES.values()].map((c) => c.label)];
  function placeOf(task, profile) {
    if (task.place) return placeByName(task.place, profile);
    return findPlaceIn(task.raw || task.title, profile);
  }

  // ---------- Temps de trajet estimés ----------
  function distKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  const MODES = {
    transports: { name: 'Transports', ico: '🚆', dir: 'r', gmode: 'transit' },
    voiture: { name: 'Voiture', ico: '🚗', dir: 'd', gmode: 'driving' },
    velo: { name: 'Vélo', ico: '🚲', dir: 'w', gmode: 'bicycling' },
    pied: { name: 'À pied', ico: '🚶', dir: 'w', gmode: 'walking' },
  };
  // Calé sur des trajets réels d'Île-de-France (ex. Massy → Évry ≈ 50-60 min en transports, Massy → Paris centre ≈ 45-55 min).
  // Volontairement un peu pessimiste : mieux vaut 5 min d'avance que 5 min de retard.
  function travelMin(a, b, mode) {
    if (!a || !b || a.unknown || b.unknown || a.lat == null || b.lat == null) return 0;
    if (a.key && a.key === b.key) return 0;
    const d = distKm(a, b);
    if (d < 0.3) return 0;
    const walk = (d * 1.25 / 4.8) * 60;
    let m;
    if (mode === 'pied') m = walk;
    else if (mode === 'velo') m = 3 + (d * 1.25 / 15) * 60;
    else if (mode === 'voiture') m = 6 + (Math.min(d, 5) * 1.3 / 20 + Math.max(d - 5, 0) * 1.25 / 50) * 60;
    else m = d <= 1.2 ? walk : Math.min(walk, 10 + (Math.min(d, 5) * 1.35 / 18 + Math.max(d - 5, 0) * 1.3 / 45) * 60);
    return Math.max(5, round5(m));
  }
  function routeUrl(a, b, mode, ios) {
    const M = MODES[mode] || MODES.transports;
    const ll = (p) => `${p.lat},${p.lon}`;
    if (!b || b.lat == null) return null;
    if (ios) return `https://maps.apple.com/?${a && a.lat != null ? 'saddr=' + ll(a) + '&' : ''}daddr=${ll(b)}&dirflg=${M.dir}`;
    return `https://www.google.com/maps/dir/?api=1${a && a.lat != null ? '&origin=' + ll(a) : ''}&destination=${ll(b)}&travelmode=${M.gmode}`;
  }

  // ---------- Nature d'une tâche ----------
  const has = (t, list) => list.some((k) => new RegExp('(^| )' + k + '( |$)').test(t));
  const ERRAND = ['poste', 'la poste', 'colis', 'point relais', 'relais colis', 'pharmacie', 'boulangerie', 'supermarche', 'courses', 'carrefour', 'leclerc', 'lidl', 'auchan', 'monoprix', 'franprix', 'intermarche', 'distributeur', 'retirer de l argent', 'retirer des sous', 'retirer du liquide', 'pressing', 'tabac', 'timbres?', 'photomaton', 'faire le plein', 'essence', 'cordonnier', 'opticien', 'deposer', 'recuperer', 'poster', 'banque', 'acheter', 'pain', 'baguette', 'cles', 'double des cles'];
  const NOT_ERRAND = ['appeler', 'telephoner', 'rappeler', 'mail', 'email', 'envoyer', 'ecrire', 'en ligne', 'sur internet', 'billet', 'billets', 'site', 'commander'];
  const STORES = ['leclerc', 'carrefour', 'lidl', 'auchan', 'monoprix', 'franprix', 'intermarche', 'action', 'ikea', 'decathlon', 'fnac', 'darty', 'leroy merlin', 'castorama', 'picard', 'aldi', 'casino', 'super u', 'primark', 'zara', 'h m', 'sephora', 'boulanger'];
  const HOME = ['menage', 'lessive', 'linge', 'vaisselle', 'cuisiner', 'repas', 'aspirateur', 'repassage', 'poubelles?', 'arroser', 'bricoler', 'ranger ma chambre', 'ranger l appart', 'ranger la maison', 'faire mon lit', 'changer les draps', 'meal prep'];
  const TRANSIT = ['payer', 'virement', 'appeler', 'telephoner', 'rappeler', 'repondre', 'envoyer', 'mail', 'mails', 'sms', 'texto', 'message', 'whatsapp', 'relire', 'lire', 'reviser', 'apprendre', 'ecouter', 'noter', 'reserver', 'prendre rdv', 'prendre rendez vous', 'confirmer', 'relancer', 'commander', 'verifier', 'planifier', 'fiche', 'fiches'];
  const DESK = ['rediger', 'ecrire', 'coder', 'developper', 'montage', 'monter', 'diaporama', 'memoire', 'dossier', 'devis', 'imprimer', 'scanner', 'tableau', 'excel', 'note de synthese'];
  const TRAIN = ['train', 'tgv', 'ter', 'ouigo', 'intercites', 'eurostar', 'flixbus', 'blablabus', 'covoiturage'];
  const PLANE = ['avion', 'vol', 'aeroport'];
  const UNTIL = /\b(finis|fini|finit|termine|termines|sors|sortie|fin|quitte)\b/;
  function natureOf(task, place) {
    const t = nk(task.raw || task.title);
    if (place && !place.unknown && place.kind !== 'commune-vague') return 'place';
    if (has(t, ERRAND) && !has(t, NOT_ERRAND)) return 'errand';
    if (has(t, HOME)) return 'home';
    return 'any';
  }
  const isTransitable = (task) => has(nk(task.raw || task.title), TRANSIT) && !has(nk(task.raw || task.title), DESK);
  const isDesk = (task) => has(nk(task.raw || task.title), DESK);

  // ---------- Hasard reproductible (pour « Mélanger ») ----------
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- Préparation de la journée ----------
  const toMin = (time) => { const [h, m] = String(time).split(':').map(Number); return h * 60 + (m || 0); };
  function dayContext(tasks, profile, opts) {
    opts = opts || {};
    const now = opts.now || new Date();
    const date = opts.date || C.ymd(now);
    const isToday = date === C.ymd(now);
    const cfg = Object.assign({ mode: 'transports', dayStart: '08:00', dayEnd: '21:00', returnHome: true }, (profile && profile.plan) || {}, opts.cfg || {});
    const mode = MODES[cfg.mode] ? cfg.mode : 'transports';
    const dayStart = toMin(cfg.dayStart), dayEnd = Math.max(toMin(cfg.dayEnd), dayStart + 60);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    let startMin = opts.startTime ? toMin(opts.startTime) : isToday ? Math.max(dayStart, round5(nowMin + 5)) : dayStart;
    const ref = isToday ? now : new Date(C.fromYmd(date).getTime() + 12 * 3600000);
    const mine = personalPlaces(profile);
    const home = mine.find((p) => p.id === 'maison' && p.known) || null;
    const unknown = new Map();
    const noteUnknown = (pl, task) => { if (pl && pl.unknown) { const k = pl.slot ? 'slot:' + pl.slot : 'x:' + nk(pl.label); if (!unknown.has(k)) unknown.set(k, { label: pl.label, slot: pl.slot || null, tasks: [] }); unknown.get(k).tasks.push(task.title); } };

    // Rendez-vous fixes du jour
    const anchors = [];
    for (const t of tasks) {
      if (t.done || t.deleted || C.isPeriod(t) || t.due !== date || !t.time) continue;
      const pl = placeOf(t, profile);
      noteUnknown(pl, t);
      const n = nk(t.raw || t.title);
      const start = toMin(t.time);
      const isTrain = has(n, TRAIN) || (pl && pl.kind === 'gare' && /massy tgv|gare de lyon|montparnasse|gare du nord|gare de l est|austerlitz|bercy|chessy/.test(nk(pl.label)) && !/\b(rdv|reunion|retrouver)\b/.test(n));
      const isPlane = has(n, PLANE) || (pl && /aeroport/.test(nk(pl.label || '')));
      const until = UNTIL.test(n) && !C.timeRange(n);
      anchors.push({
        task: t, id: t.id, title: t.title, place: pl && !pl.unknown ? pl : null, placeLabel: pl ? pl.label : null,
        start: until ? Math.min(startMin, start) : start, end: until ? start : start + (isTrain || isPlane ? 0 : (t.durationMin || 30)),
        until, leaves: isTrain || isPlane, margin: isPlane ? 60 : isTrain ? 10 : 5,
      });
    }
    anchors.sort((a, b) => a.start - b.start || a.end - b.end);

    // Tâches à caser
    const anchorIds = new Set(anchors.map((a) => a.id));
    const pool = [];
    for (const t of tasks) {
      if (anchorIds.has(t.id) || t.done || t.deleted || C.isPeriod(t)) continue;
      if (t.start && t.start > date) continue;
      if (t.time && t.due && t.due !== date) continue; // rendez-vous d'un autre jour
      const q = C.quadrant(t, profile, ref);
      const d = t.due ? Math.round((C.fromYmd(t.due) - C.fromYmd(date)) / 86400000) : null;
      const pl = placeOf(t, profile);
      const nature = natureOf(t, pl);
      if (nature === 'place') noteUnknown(null, t); else noteUnknown(pl, t);
      if (q === 4 && !(nature === 'errand' || (t.durationMin || 30) <= 15)) continue; // le « plus tard » ne se case que s'il est rapide ou sur le chemin
      let prio = C.score(t, profile, ref) + ({ 1: 22, 2: 6, 3: 0, 4: -30 }[q]);
      if (d !== null && d < 0) prio += 15; else if (d === 0) prio += 12; else if (d === 1) prio += 6;
      pool.push({ task: t, id: t.id, title: t.title, q, d, prio, dur: Math.max(5, t.durationMin || 30), place: nature === 'place' ? pl : null, nature,
        transit: isTransitable(t) && nature !== 'place', desk: isDesk(t), chunkable: (t.durationMin || 30) >= 90 && nature !== 'errand' });
    }
    pool.sort((a, b) => b.prio - a.prio);
    pool.splice(40);

    // Point de départ
    let startPlace = null;
    if (opts.from && opts.from.lat != null) startPlace = { key: 'pos', label: opts.from.label || 'Ma position', lat: opts.from.lat, lon: opts.from.lon, kind: 'pos' };
    else if (opts.fromId) { const p = mine.find((x) => x.id === opts.fromId && x.known); if (p) startPlace = { key: p.key, label: p.label, lat: p.lat, lon: p.lon, kind: 'perso' }; }
    if (!startPlace && !opts.fromId && home) startPlace = { key: home.key, label: home.label, lat: home.lat, lon: home.lon, kind: 'perso' };
    if (!startPlace && anchors.length && anchors[0].place) startPlace = anchors[0].place;
    const homePlace = home ? { key: home.key, label: home.label, lat: home.lat, lon: home.lon, kind: 'perso' } : null;
    // Passé l'heure de fin, on prolonge jusqu'au dernier rendez-vous
    const lastEnd = anchors.reduce((m, a) => Math.max(m, a.end), 0);
    const endMin = Math.max(dayEnd, lastEnd + (cfg.returnHome && homePlace ? 30 : 0));
    if (startMin >= endMin) startMin = endMin;
    return { date, isToday, now, mode, cfg, startMin, endMin, startPlace, home: homePlace, returnHome: !!cfg.returnHome && !!homePlace, anchors, pool, unknown: [...unknown.values()], profile };
  }

  // ---------- Une façon d'organiser la journée ----------
  const STRATS = {
    priorite: { name: 'Priorités d’abord', desc: 'Le plus important en premier, quitte à bouger un peu plus.', travel: 0.4, min: 4 },
    trajets: { name: 'Moins de trajets', desc: 'Tout ce qui peut se faire sur place ou en chemin, le moins d’allers-retours possible.', travel: 2.2, min: 4 },
    max: { name: 'Un maximum de choses', desc: 'Les petites tâches s’enchaînent pour en boucler le plus possible.', travel: 0.5, min: -40 },
    zen: { name: 'Journée tranquille', desc: 'L’essentiel seulement, avec des pauses et de la marge.', travel: 1, min: 25 },
  };
  function buildPlan(ctx, strat, seed, noise) {
    const S = STRATS[strat];
    const R = rng(seed);
    const mode = ctx.mode;
    const left = new Map(ctx.pool.map((c) => [c.id, c.dur]));
    const steps = [];
    let t = ctx.startMin, cur = ctx.startPlace, travelTotal = 0, work = 0, utility = 0;
    const conflicts = [];
    let stopped = false;
    const freeTotal = Math.max(1, ctx.endMin - ctx.startMin - ctx.anchors.reduce((s, a) => s + (a.end - a.start), 0));
    const zenBudget = strat === 'zen' ? freeTotal * 0.55 : Infinity;

    function placement(c, from, at, deadline, target) {
      let p = from, extra = 0, len = c.dur;
      if (c.nature === 'place') p = c.place;
      else if (c.nature === 'home') { if (ctx.home) p = ctx.home; }
      else if (c.nature === 'errand') { extra = 5; len = Math.max(10, c.dur); }
      const tin = travelMin(from, p, mode);
      const start = at + tin;
      const avail = deadline - start - extra - (target ? travelMin(p, target, mode) : 0);
      const rem = left.get(c.id);
      if (rem <= 0) return null;
      if (rem <= avail) return { p, tin, start, len: rem + extra, work: rem, chunk: rem < c.dur };
      if (c.chunkable && avail >= 45) { const w = Math.min(120, Math.floor(avail / 15) * 15, rem); return { p, tin, start, len: w, work: w, chunk: true }; }
      return null;
    }
    function value(c, o) {
      const share = o.chunk ? 0.25 + 0.75 * (o.work / c.dur) : 1;
      let v = c.prio * share;
      if (strat === 'max') v = c.prio * 0.35 * share + 900 / (o.len + 15);
      v -= S.travel * o.tin;
      if (strat === 'trajets' && o.tin === 0) v += 12;
      if (c.nature === 'errand' && o.tin === 0) v += 6; // en passant
      if (c.desk && o.p && o.p.kind !== 'perso' && o.p.kind !== 'pos') v *= 0.55; // mieux avec son ordi, chez soi / à l'école
      if (c.transit && c.dur <= 30 && mode === 'transports' && ctx.anchors.some((a) => a.place)) v *= 0.6; // petit appel / message : on le garde pour les trajets
      if (noise) v *= 1 + (R() - 0.5) * noise;
      return v;
    }
    function fill(deadline, target) {
      for (let guard = 0; guard < 60; guard++) {
        let best = null;
        for (const c of ctx.pool) {
          if (work >= zenBudget) break;
          if (strat === 'zen' && c.q > 2) continue;
          const o = placement(c, cur, t, deadline, target);
          if (!o) continue;
          const v = value(c, o);
          if (v < S.min && !(c.nature === 'errand' && o.tin === 0 && strat !== 'zen')) continue;
          if (!best || v > best.v) best = { c, o, v };
        }
        if (!best) return;
        const { c, o } = best;
        if (o.tin > 0) { steps.push({ type: 'move', from: cur, to: o.p, dep: t, arr: t + o.tin, min: o.tin, transit: [] }); travelTotal += o.tin; }
        const rem = left.get(c.id) - o.work;
        left.set(c.id, rem);
        steps.push({ type: c.nature === 'errand' ? 'errand' : 'task', id: c.id, title: c.title, start: o.start, end: o.start + o.len, place: o.p, work: o.work, chunk: o.chunk, rest: rem, why: reason(c, o, cur) });
        work += o.work; utility += c.prio * (o.chunk ? 0.25 + 0.75 * (o.work / c.dur) : 1);
        t = o.start + o.len; cur = o.p || cur;
        if (strat === 'zen' || o.work >= 90) { // pause, sans jamais mettre en retard pour la suite
          const latest = deadline - (target ? travelMin(cur, target, mode) : 0);
          t = Math.max(t, Math.min(t + (strat === 'zen' ? 15 : 10), latest));
        }
      }
    }
    function reason(c, o, from) {
      const bits = [];
      if (c.d !== null && c.d < 0) bits.push('en retard');
      else if (c.d === 0) bits.push("échéance aujourd'hui");
      else if (c.d === 1) bits.push('échéance demain');
      else if (c.q === 1) bits.push('urgent et important');
      if (c.nature === 'errand') bits.push(`en passant${o.p && o.p.label ? ', près de ' + o.p.label : ''}`);
      else if (c.nature === 'home') bits.push('à la maison');
      else if (c.nature === 'place' && o.tin === 0 && from) bits.push('sur place');
      if (o.chunk) bits.push(`avance ${C.fmtDur(o.work)}${left.get(c.id) > 0 ? `, il restera ${C.fmtDur(left.get(c.id))}` : ''}`);
      if (c.q === 4) bits.push('rapide, tant que tu y es');
      return bits.join(' · ');
    }
    function goTo(a) {
      const tt = a.place ? travelMin(cur, a.place, mode) : 0;
      const latest = a.start - a.margin - tt; // dernier moment pour partir
      if (latest > t + 9) steps.push({ type: 'free', start: t, end: latest });
      const dep = Math.max(t, latest);
      if (tt > 0) { steps.push({ type: 'move', from: cur, to: a.place, dep, arr: dep + tt, min: tt, transit: [], forAnchor: a.id }); travelTotal += tt; }
      const arr = dep + tt;
      if (arr > a.start - a.margin) {
        const late = arr - a.start;
        conflicts.push({ id: a.id, title: a.title, kind: late > 0 ? 'retard' : 'serre', late: Math.max(0, late), margin: a.start - arr, from: cur ? cur.label : null, to: a.placeLabel, travel: tt, need: a.margin });
      }
      steps.push({ type: 'fixed', id: a.id, title: a.title, start: a.start, end: a.end, place: a.place, placeLabel: a.placeLabel, until: a.until, leaves: a.leaves, arr: tt > 0 ? arr : null });
      t = Math.max(arr, a.end); if (a.place) cur = a.place;
    }

    for (let k = 0; k <= ctx.anchors.length; k++) {
      const a = ctx.anchors[k];
      if (a && ctx.isToday && a.end <= ctx.startMin && !a.until) { if (!cur && a.place) cur = a.place; continue; } // déjà passé
      if (a && a.until && a.end < t) { if (!cur && a.place) cur = a.place; continue; }
      if (stopped) { if (a) steps.push({ type: 'fixed', id: a.id, title: a.title, start: a.start, end: a.end, place: a.place, placeLabel: a.placeLabel, after: true }); continue; }
      if (a && a.until && a.start <= t) { // « je finis l'école à 17h » : tu es déjà sur place jusqu'à cette heure
        steps.push({ type: 'fixed', id: a.id, title: a.title, start: Math.min(t, a.end), end: a.end, place: a.place, placeLabel: a.placeLabel, until: true });
        if (a.place) cur = a.place;
        t = Math.max(t, a.end);
        continue;
      }
      if (a) {
        const tgt = a.place;
        fill(a.start - a.margin, tgt);
        goTo(a);
        if (a.leaves) stopped = true;
      } else {
        const tgt = ctx.returnHome ? ctx.home : null;
        fill(ctx.endMin, tgt);
        if (tgt && cur && cur.key !== tgt.key) { const tt = travelMin(cur, tgt, mode); if (tt > 0) { steps.push({ type: 'move', from: cur, to: tgt, dep: t, arr: t + tt, min: tt, transit: [], home: true }); travelTotal += tt; t += tt; cur = tgt; } }
      }
    }

    // Pendant les trajets (transports) : appels, messages, relectures
    if (mode === 'transports') {
      for (const s of steps) {
        if (s.type !== 'move' || s.min < 20) continue;
        let room = s.min - 5;
        // d'abord les petites tâches entières (appels, messages), ensuite on avance les grosses
        const order = ctx.pool.filter((c) => c.transit).sort((a, b) => (left.get(a.id) <= Math.min(room, 45) ? 0 : 1) - (left.get(b.id) <= Math.min(room, 45) ? 0 : 1) || b.prio - a.prio);
        for (const c of order) {
          if (room < 10 || !c.transit) continue;
          const rem = left.get(c.id);
          if (rem <= 0) continue;
          const w = rem <= room && rem <= 45 ? rem : c.chunkable && room >= 20 ? Math.min(room, rem, 45) : 0;
          if (!w) continue;
          s.transit.push({ id: c.id, title: c.title, work: w, chunk: w < rem });
          left.set(c.id, rem - w); room -= w; work += w; utility += c.prio * (w < c.dur ? 0.2 + 0.6 * (w / c.dur) : 0.95);
        }
      }
    }

    const skipped = ctx.pool.filter((c) => left.get(c.id) === c.dur).map((c) => ({ id: c.id, title: c.title, q: c.q, d: c.d, prio: c.prio }));
    const lateSum = conflicts.reduce((s, c) => s + c.late, 0);
    const lastT = steps.reduce((m, s) => Math.max(m, s.end || s.arr || 0), 0);
    const tasksDone = new Set([...steps.filter((s) => s.id && (s.type === 'task' || s.type === 'errand')).map((s) => s.id), ...steps.flatMap((s) => (s.transit || []).map((x) => x.id))]);
    const objective = utility - 0.6 * travelTotal - 40 * lateSum
      + (strat === 'trajets' ? -1.6 * travelTotal : 0) + (strat === 'max' ? 18 * tasksDone.size : 0)
      + (strat === 'zen' ? -0.15 * work + 0.1 * Math.max(0, ctx.endMin - lastT) : 0);
    // Même « idée » de journée = mêmes tâches dans les mêmes créneaux, quel que soit l'ordre interne
    let seg = 0; const parts = [];
    for (const s of steps) {
      if (s.type === 'fixed') seg++;
      else if (s.type === 'task' || s.type === 'errand') parts.push(seg + ':' + s.id + (s.chunk ? '~' : ''));
      for (const x of s.transit || []) parts.push('t' + seg + ':' + x.id);
    }
    const coarse = parts.sort().join('|');
    const sig = steps.map((s) => (s.id ? s.id + ':' + (s.work || '') : s.type)).join('|') + '#' + steps.flatMap((s) => (s.transit || []).map((x) => x.id)).join(',');
    return { strat, name: S.name, desc: S.desc, steps, conflicts, skipped, travelMin: travelTotal, workMin: work, count: tasksDone.size, end: lastT, objective, sig, coarse };
  }

  // ---------- Plusieurs alternatives (bouton « Autres idées ») ----------
  function alternatives(ctx, opts) {
    opts = opts || {};
    const seed = opts.seed || 1;
    const seen = opts.seen || new Set(); // idées déjà montrées (pour que « Autres idées » propose du neuf)
    const tries = opts.tries || 10;
    const all = [];
    for (const strat of Object.keys(STRATS)) {
      for (let i = 0; i < tries; i++) all.push(buildPlan(ctx, strat, seed * 97 + i * 7919 + strat.length * 31, seed === 1 && i === 0 ? 0 : 0.7));
    }
    // Pour chaque stratégie, la meilleure idée pas encore vue ; « Priorités d'abord » toujours en premier
    const used = new Set();
    const picks = [];
    const byStrat = (st) => all.filter((p) => p.strat === st).sort((a, b) => b.objective - a.objective);
    for (const st of Object.keys(STRATS)) {
      const list = byStrat(st);
      const p = list.find((r) => !used.has(r.coarse) && !seen.has(r.coarse)) || (st === 'priorite' ? list.find((r) => !used.has(r.coarse)) : null);
      if (p) { picks.push(p); used.add(p.coarse); }
    }
    // S'il manque des idées neuves, on complète avec n'importe quelle combinaison différente encore valable
    if (picks.length < (opts.max || 3)) {
      const extra = all.filter((p) => !used.has(p.coarse) && !seen.has(p.coarse) && !p.conflicts.some((c) => c.kind === 'retard'))
        .sort((a, b) => b.objective - a.objective);
      for (const p of extra) { if (picks.length >= (opts.max || 3)) break; if (!used.has(p.coarse)) { picks.push({ ...p, name: 'Autre combinaison', desc: 'Les mêmes impératifs, dans un autre ordre.' }); used.add(p.coarse); } }
    }
    const out = picks.slice(0, opts.max || 3);
    const fresh = out.filter((p) => !seen.has(p.coarse)).length;
    return { plans: out, repeated: seen.size > 0 && fresh === 0, distinct: out.length };
  }

  // Résumé lisible d'une alternative
  function summary(plan) {
    const bits = [`${plan.count} tâche${plan.count > 1 ? 's' : ''}`];
    if (plan.travelMin) bits.push(`${C.fmtDur(plan.travelMin)} de trajet`);
    if (plan.end) bits.push(`fin ${hm(plan.end)}`);
    return bits.join(' · ');
  }
  // Ce qui reste important et n'a pas trouvé de place (pour ne rien oublier)
  function forgotten(plan) { return plan.skipped.filter((s) => s.q === 1 || (s.d !== null && s.d <= 1)); }

  // Plan adopté -> événements calendrier (départs avec rappel, créneaux de travail)
  function planToEvents(plan, date, mode) {
    const base = C.fromYmd(date);
    const at = (min) => new Date(base.getTime() + min * 60000);
    const evs = [];
    for (const s of plan.steps) {
      if (s.type === 'move') {
        const extra = (s.transit || []).length ? '\nPendant le trajet : ' + s.transit.map((x) => x.title).join(', ') : '';
        evs.push({ uid: `dep-${date}-${s.dep}-${(s.to && s.to.key) || 'x'}`, title: `${(MODES[mode] || MODES.transports).ico} Partir → ${s.to ? s.to.label : ''}`, desc: `Trajet estimé ≈ ${C.fmtDur(s.min)}, arrivée vers ${hm(s.arr)}${extra}`, start: at(s.dep), durationMin: s.min, allDay: false, alarms: [10, 0] });
      } else if (s.type === 'task' || s.type === 'errand') {
        evs.push({ uid: `bloc-${s.id}-${date}-${s.start}`, taskId: s.id, title: (s.type === 'errand' ? '🛍 ' : '') + s.title + (s.chunk ? ` (${C.fmtDur(s.work)})` : ''), desc: s.why || 'Planifié par Cerveau Libre', start: at(s.start), durationMin: Math.max(5, s.end - s.start), allDay: false, alarms: [0] });
      }
    }
    return evs;
  }

  const Planner = { nk, findPlaceIn, placeByName, communeByName, placeNames, placeOf, personalPlaces, PLACE_SLOTS, HUBS, travelMin, distKm, routeUrl, MODES, STRATS,
    natureOf, dayContext, buildPlan, alternatives, summary, forgotten, planToEvents, hm, communeCount: () => COMMUNES.size };
  if (typeof module !== 'undefined' && module.exports) module.exports = Planner;
  else root.Planner = Planner;
})(typeof window !== 'undefined' ? window : globalThis);
