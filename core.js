/* Agenda Cerveau Libre — moteur de tri (aucune dépendance, aucun serveur).
 * Fonctionne dans le navigateur (window.Core) et dans Node (module.exports) pour les tests.
 */
(function (root) {
  'use strict';

  // ---------- Utilitaires ----------
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  // Date sans année déjà passée : dans les 7 derniers jours = en retard (on la garde) ; plus loin = l'an prochain
  const RECENT_PAST_DAYS = 7;
  const rollYear = (d, today) => (d < today && (today - d) / 86400000 > RECENT_PAST_DAYS ? new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()) : d);
  const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // minuscules, sans accents, apostrophes unifiées
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[’`´]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // mot-clé présent au début d'un mot ("revis" attrape "réviser", "révisions")
  // "=jeu" : mot entier uniquement (évite que "jeu" attrape "jeudi")
  function hasKw(text, kw) {
    let k = String(kw || '');
    const whole = k.startsWith('=');
    k = norm(whole ? k.slice(1) : k);
    if (!k) return false;
    return new RegExp('(^|[^a-z0-9])' + escRe(k) + (whole ? '(?![a-z0-9])' : '')).test(text);
  }
  // Ce qui précède un nombre suivi de "h" indique-t-il une HEURE (et pas une durée) ?
  const TIME_PREFIX = /(?:\ba|\bvers|\bdes|\bavant|\bapres|\bpour|\brdv|\brendez-vous|\breunion|\bdemain|\baujourd'?hui|\bce soir|\bce matin|\blundi|\bmardi|\bmercredi|\bjeudi|\bvendredi|\bsamedi|\bdimanche|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\b\d{1,2} [a-z]+\.?)\s*$/;

  // ---------- Profil par défaut (modifiable dans Réglages) ----------
  const DEFAULT_DOMAINS = [
    { id: 'etudes', name: 'Études', weight: 80, color: '#7c5cff',
      keywords: ['cnam', 'partiel', 'examen', '=exam', '=cours', '=td', 'revis', 'memoire', 'oral', 'soutenance', 'devoir', 'rendu', 'note de synthese', '=prof', 'controle', 'fiche', 'diaporama', 'expose', 'licence', 'master', 'candidature', 'monmaster'] },
    { id: 'alternance', name: 'Alternance / travail', weight: 80, color: '#0f9d8a',
      keywords: ['scoping', 'boulot', '=taf', '=travail', 'client', "appel d'offre", 'appels d', '=ao', 'dce', 'reunion', 'tuteur', 'manager', 'devis', 'proposition commerciale', 'rapport', 'prospect', 'crm', 'mail pro', 'collegue', 'boss', 'presentation client'] },
    { id: 'admin', name: 'Admin & argent', weight: 70, color: '#d97706',
      keywords: ['impot', 'caf', 'banque', 'loyer', 'facture', 'assurance', 'papier', 'mutuelle', 'secu', 'ameli', 'urssaf', 'payer', 'virement', 'contrat', 'resilier', 'remboursement', 'prefecture', 'passeport', 'carte vitale', 'abonnement', 'mise en demeure', 'litige', 'courrier', 'dossier'] },
    { id: 'sante', name: 'Santé & sport', weight: 65, color: '#e5484d',
      keywords: ['medecin', 'dentiste', 'pharmacie', 'ordonnance', 'docteur', 'kine', 'ophtalmo', 'vaccin', 'prise de sang', 'sport', 'salle de sport', 'muscu', 'courir', 'footing'] },
    { id: 'projets', name: 'Projets perso', weight: 55, color: '#3e63dd',
      keywords: ['youtube', 'video', 'montage', 'script', 'tournage', 'tourner', 'miniature', '=livre', '=livres', 'edition', 'chapitre', 'ecrire', 'publication', 'publier', '=site', 'projet'] },
    { id: 'perso', name: 'Perso & maison', weight: 50, color: '#64748b',
      keywords: ['courses', 'menage', 'lessive', 'linge', 'ranger', 'cuisine', 'maman', 'papa', 'famille', 'anniversaire', 'cadeau', 'amis', 'pote', 'appeler', 'voiture', 'reparer'] },
    { id: 'loisirs', name: 'Loisirs', weight: 20, color: '#94a3b8',
      keywords: ['=serie', '=series', 'film', '=jeu', '=jeux', 'jouer', 'netflix', 'sortie', 'soiree', 'scroll', 'regarder'] },
  ];
  // Réglage simplifié : 3 niveaux au lieu d'un curseur
  const LEVELS = [
    { key: 'essentiel', name: 'Essentiel', weight: 85 },
    { key: 'important', name: 'Important', weight: 65 },
    { key: 'secondaire', name: 'Secondaire', weight: 30 },
  ];
  function levelOf(weight) { return weight >= 80 ? LEVELS[0] : weight >= 50 ? LEVELS[1] : LEVELS[2]; }
  const DEFAULT_DOMAIN_FALLBACK = { id: 'autre', name: 'Autre', weight: 45, color: '#94a3b8', keywords: [] };

  const IMPORTANT_KW = ['important', 'crucial', 'essentiel', 'obligatoire', 'imperatif', 'indispensable', 'prioritaire', 'priorite', 'deadline', 'date limite', 'echeance', 'examen', 'partiel', 'entretien', 'amende', 'penalite', 'majoration', 'relance', 'mise en demeure', 'dernier delai', 'rendu', 'soutenance'];
  const LOW_KW = ['peut-etre', 'peut etre', 'un jour', 'idee', "si j'ai le temps", 'si jai le temps', 'eventuellement', 'pour le fun', 'a la limite', 'bof', 'quand j\'aurai le temps', 'pas presse', 'pas urgent'];
  const URGENT_KW = ['urgent', 'urgence', 'asap', 'au plus vite', 'tout de suite', 'immediatement', 'maintenant', 'en retard', 'dernier delai', 'aujourd\'hui', 'aujourdhui', 'ce soir'];
  const DELEGATE_KW = ['demander a', 'faire faire', 'deleguer', 'voir avec', 'par quelqu', 'confier', 'attendre la reponse', 'attendre reponse'];

  const QUICK_VERBS = ['demander', 'appeler', 'telephoner', 'envoyer', 'repondre', 'payer', 'valider', 'signer', 'relancer', 'imprimer', 'reserver', 'commander', 'prendre rdv', 'prendre rendez', 'confirmer', 'transferer', 'texto', 'sms', 'mail', 'acheter', 'noter', 'verifier', 'annuler'];
  const LONG_VERBS = ['reviser', 'rediger', 'ecrire', 'travailler sur', 'apprendre', 'memoire', 'monter', 'montage', 'tourner', 'tournage', 'etudier', 'preparer l\'oral', 'preparer le partiel', 'dossier', 'chapitre', 'construire', 'coder', 'developper', 'analyser', 'note de synthese', 'diaporama'];
  const MEDIUM_VERBS = ['preparer', 'organiser', 'trier', 'ranger', 'lire', 'courses', 'menage', 'faire le point', 'planifier', 'chercher', 'comparer'];

  const MONTHS = { janvier: 1, janv: 1, jan: 1, fevrier: 2, fevr: 2, fev: 2, mars: 3, mar: 3, avril: 4, avr: 4, mai: 5, juin: 6, juillet: 7, juil: 7, aout: 8, septembre: 9, sept: 9, sep: 9, octobre: 10, oct: 10, novembre: 11, nov: 11, decembre: 12, dec: 12 };
  const WEEKDAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };

  // ---------- Découpage du vidage de tête ----------
  function splitDump(text) {
    return String(text || '')
      .replace(/([.!?])\s+(?=[A-ZÀ-Ý0-9])/g, '$1\n')           // fin de phrase (dictée : dire « point »)
      .replace(/\s*,?\s+(?:puis|ensuite|et apres|et après)\s+/gi, '\n') // « …puis… », « …ensuite… »
      .split(/\n|;/)
      .map((l) => l.replace(/^\s*(?:[-*•–—]|\d+[.)]|\[ ?\])\s*/, '').replace(/[.\s]+$/, '').trim())
      .filter((l) => l.length >= 2);
  }

  // Plage horaire : « de 9h à 17h », « entre 14h et 15h30 », « 14h-16h » -> { s, e } en minutes depuis minuit
  function timeRange(t) {
    const H = '([01]?\\d|2[0-3]) ?h ?([0-5]\\d)?';
    const m = t.match(new RegExp('\\b(?:de|entre) ' + H + " ?(?:a|-|et|jusqu'a) " + H + '(?![0-9])')) || t.match(new RegExp('\\b' + H + ' ?- ?' + H + '(?![0-9])'));
    if (!m) return null;
    const s = +m[1] * 60 + (+m[2] || 0), e = +m[3] * 60 + (+m[4] || 0);
    return e > s ? { s, e } : null;
  }

  // ---------- Dates en français ----------
  // Renvoie { due: 'YYYY-MM-DD' | null, time: 'HH:MM' | null, explicit: bool }
  function parseWhen(raw, now) {
    now = now || new Date();
    const t = norm(raw);
    const today = startOfDay(now);
    let due = null;
    let m;

    const nextWeekday = (wd, forceNext) => {
      let diff = (wd - today.getDay() + 7) % 7;
      if (diff === 0) diff = forceNext ? 7 : 7; // "lundi" dit un lundi = lundi prochain
      return addDays(today, diff);
    };

    if (/\b(aujourd'?hui|ce soir|ce matin|cet apres-?midi|cet aprem|tout de suite|maintenant|immediatement|asap)\b/.test(t)) due = today;
    else if (/\bdans (\d+|une|un|deux|trois) ?(h|heures?|min|minutes?|mn)\b/.test(t)) due = today;
    else if (/\bapres[- ]demain\b/.test(t)) due = addDays(today, 2);
    else if (/\b(demain|dmain|dem1)\b/.test(t)) due = addDays(today, 1);
    else if ((m = t.match(/\bdans (\d+|un|une|deux|trois|quatre|cinq) ?(jours?|j|semaines?|mois)\b/))) {
      const words = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
      const n = words[m[1]] || parseInt(m[1], 10);
      if (m[2].startsWith('sem')) due = addDays(today, 7 * n);
      else if (m[2] === 'mois') { const d = new Date(today); d.setMonth(d.getMonth() + n); due = d; }
      else due = addDays(today, n);
    }
    else if ((m = t.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b(?! ?h)/)) &&+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) {
      let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
      let d = new Date(y, +m[2] - 1, +m[1]);
      if (!m[3]) d = rollYear(d, today);
      due = d;
    }
    else if ((m = t.match(/\b(1er|\d{1,2}) (janvier|janv|jan|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|sep|octobre|oct|novembre|nov|decembre|dec)\.?\b(?: (\d{4}))?/))) {
      const day = m[1] === '1er' ? 1 : +m[1];
      const mon = MONTHS[m[2]];
      let y = m[3] ? +m[3] : today.getFullYear();
      let d = new Date(y, mon - 1, day);
      if (!m[3]) d = rollYear(d, today);
      due = d;
    }
    else if ((m = t.match(/\b(?:le|avant le|pour le|d'ici le|jusqu'au) (1er|\d{1,2})(?=\s*(?:$|[,.;!)]|a\b|au\b|pour\b|avant\b|apres\b|matin|soir|midi|dernier|max|et\b|ou\b|de chaque|de ce mois|du mois|ce mois))/)) && (m[1] === '1er' || (+m[1] >= 1 && +m[1] <= 31))) {
      // « le 5 », « avant le 15 » : ce mois-ci, ou le mois prochain si la date est passée
      const day = m[1] === '1er' ? 1 : +m[1];
      let d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d < today || d.getDate() !== day) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
      due = d;
    }
    else if (/\bce (week[- ]?end|we)\b/.test(t)) due = today.getDay() === 6 || today.getDay() === 0 ? today : nextWeekday(6);
    else if (/\b(semaine prochaine|la semaine pro)\b/.test(t)) due = addDays(nextWeekday(1), 4); // vendredi prochain
    else if (/\b(cette semaine|fin de (la )?semaine|d'ici vendredi)\b/.test(t)) due = today.getDay() >= 5 || today.getDay() === 0 ? today : nextWeekday(5);
    else if (/\b(fin du mois|fin de mois|avant la fin du mois)\b/.test(t)) due = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    else if (/\b(mois prochain)\b/.test(t)) due = new Date(today.getFullYear(), today.getMonth() + 1, 15);
    else if ((m = t.match(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/))) due = nextWeekday(WEEKDAYS[m[1]]);

    // Heure : "à 14h", "demain 9h30", "14:30", "à midi". "réviser 2h" = une durée, pas une heure.
    let time = null;
    const tr = timeRange(t);
    if (tr) time = `${pad(Math.floor(tr.s / 60))}:${pad(tr.s % 60)}`;
    const re = /\b([01]?\d|2[0-3]) ?(h|:)([0-5]\d)?(?![0-9])/g;
    while (!time && (m = re.exec(t))) {
      const before = t.slice(0, m.index);
      if (/(pendant|duree|environ|en|~|\()\s*$/.test(before)) continue;
      const h = +m[1];
      const hasMin = !!m[3];
      if (m[2] === ':' && !hasMin) continue;
      // « 17h rdv… » : une heure ≥ 7 h sans préposition est une heure (les durées reconnues vont de 1 à 6 h)
      const after = t.slice(m.index + m[0].length);
      if (m[2] === ':' || TIME_PREFIX.test(before) || (h >= 7 && (hasMin || !/^ ?(de |d')/.test(after)))) {
        if (!hasMin && h < 7 && !/\b(a|vers|des|avant|rdv)\s*$/.test(before)) continue;
        time = `${pad(h)}:${m[3] || '00'}`;
        break;
      }
    }
    if (!time && /\ba midi\b/.test(t)) time = '12:00';
    if (time && !due) { // « à 9h » sans jour = la prochaine fois que cette heure arrive
      const [hh, mm] = time.split(':').map(Number);
      const at = new Date(today); at.setHours(hh, mm, 0, 0);
      due = at.getTime() + 5 * 60000 < now.getTime() ? addDays(today, 1) : today;
    }

    return { due: due ? ymd(due) : null, time, explicit: !!due };
  }

  // ---------- Récurrence : « tous les lundis », « chaque jour », « le 5 de chaque mois » ----------
  function parseRecurrence(raw) {
    const t = norm(raw);
    let m;
    if (/\b(tous les jours|chaque jour|quotidien(ne)?ment|tous les soirs|tous les matins|chaque soir|chaque matin)\b/.test(t)) return { freq: 'day' };
    if ((m = t.match(/\b(?:tous les|chaque) (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b/))) return { freq: 'week', wd: WEEKDAYS[m[1]] };
    if (/\b(toutes les semaines|chaque semaine|hebdo(madaire)?)\b/.test(t)) {
      const w = t.match(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/);
      return { freq: 'week', wd: w ? WEEKDAYS[w[1]] : null };
    }
    if ((m = t.match(/\ble (1er|\d{1,2}) (?:de )?(?:chaque|tous les) mois\b/))) return { freq: 'month', md: m[1] === '1er' ? 1 : +m[1] };
    if (/\b(tous les mois|chaque mois|mensuel(le)?(ment)?)\b/.test(t)) return { freq: 'month', md: null };
    return null;
  }
  // Prochaine échéance d'une tâche récurrente, strictement après "from"
  function nextOccurrence(recur, dueStr, now) {
    const base = dueStr ? fromYmd(dueStr) : startOfDay(now || new Date());
    const today = startOfDay(now || new Date());
    const ref = base > today ? base : today;
    if (recur.freq === 'day') return ymd(addDays(ref, 1));
    if (recur.freq === 'week') {
      if (recur.wd == null) return ymd(addDays(base, 7) > today ? addDays(base, 7) : addDays(today, 7));
      let diff = (recur.wd - ref.getDay() + 7) % 7; if (diff === 0) diff = 7;
      return ymd(addDays(ref, diff));
    }
    if (recur.freq === 'month') {
      const day = recur.md || base.getDate();
      let d = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
      d = new Date(d.getFullYear(), d.getMonth(), Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      return ymd(d);
    }
    return null;
  }
  // Le texte contient-il un indice de date ? (garde-fou contre les dates inventées par l'IA)
  function hasDateCue(raw) {
    const t = norm(raw);
    return /\d|\b(aujourd|ce soir|ce matin|aprem|demain|dmain|week|semaine|mois|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janv|fevr|fev|mars|avril|mai|juin|juil|aout|sept|oct|nov|dec|fin du|fin de|bientot|maintenant|tout de suite|asap|urgent|vite|ce we|noel|rentree|vacances|partiel|examen)\b/.test(t);
  }

  // ---------- Durée estimée ----------
  function parseDuration(raw) {
    const t = norm(raw);
    let m;
    const tr = timeRange(t);
    if (tr) return { min: tr.e - tr.s, explicit: true };
    const toMin = (num, unit, extra) => {
      const v = parseFloat(num.replace(',', '.'));
      return Math.round(unit.startsWith('h') ? v * 60 + (extra ? +extra : 0) : v);
    };
    if ((m = t.match(/(?:\(|~|pendant |duree |environ |\ben )\s*(\d+(?:[.,]\d+)?) ?(h|heures?|min|mn|minutes?)(\d{2})?/))) return { min: toMin(m[1], m[2], m[3]), explicit: true };
    if ((m = t.match(/\b(\d+) ?(min|mn|minutes)\b/))) return { min: toMin(m[1], m[2]), explicit: true };
    const reH = /\b([1-6](?:[.,]5)?) ?(h|heures?)(\d{2})?(?![0-9])/g;
    while ((m = reH.exec(t))) {
      const before = t.slice(0, m.index);
      if (/\bdans\s*$/.test(before)) continue;
      if (!TIME_PREFIX.test(before)) return { min: toMin(m[1], m[2], m[3]), explicit: true };
    }
    if (LONG_VERBS.some((k) => hasKw(t, k))) return { min: 90, explicit: false };
    if (QUICK_VERBS.some((k) => hasKw(t, k))) return { min: 10, explicit: false };
    if (MEDIUM_VERBS.some((k) => hasKw(t, k))) return { min: 30, explicit: false };
    return { min: 30, explicit: false };
  }

  // ---------- Domaine ----------
  function detectDomain(raw, domains) {
    const t = ' ' + norm(raw) + ' ';
    let best = null, bestHits = 0;
    for (const d of domains) {
      const hits = d.keywords.filter((k) => hasKw(t, k)).length;
      if (hits > bestHits || (hits === bestHits && hits > 0 && d.weight > best.weight)) { best = d; bestHits = hits; }
    }
    return best || DEFAULT_DOMAIN_FALLBACK;
  }

  // ---------- Intitulé propre : on retire les dates/heures/durées (déjà rangées dans la tâche) ----------
  // Évite les incohérences du type « … pour demain » affiché le lendemain.
  const MOIS = "janvier|janv|jan|f[eé]vrier|f[eé]vr|f[eé]v|mars|avril|avr|mai|juin|juillet|juil|ao[uû]t|septembre|sept|sep|octobre|oct|novembre|nov|d[eé]cembre|d[eé]c";
  const JOURS = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche';
  const PREP = "(?:(?:pour|avant|d['’]ici|jusqu['’]?(?:à|a|au)|dès|des|à partir de|a partir de|au plus tard) )?";
  const END = "(?=$|[\\s,;:.!?)\\-])";
  const START = "(^|[\\s,;:(\\-])";
  function cut(s, pattern) { return s.replace(new RegExp(START + PREP + '(?:' + pattern + ')' + END, 'gi'), '$1'); }
  function cleanTitle(raw, info) {
    let s = ' ' + String(raw || '') + ' ';
    info = info || {};
    // récurrence
    s = cut(s, `tous les jours|chaque jour|tous les (?:soirs|matins)|chaque (?:soir|matin|semaine|mois)|toutes les semaines|tous les mois|(?:tous les|chaque) (?:${JOURS})s?(?: (?:à|a|vers) \\d{1,2} ?h(?: ?\\d{2})?)?|le (?:1er|\\d{1,2}) (?:de )?(?:chaque|tous les) mois|quotidiennement`);
    // dates explicites
    s = cut(s, `(?:le )?(?:1er|\\d{1,2}) (?:${MOIS})\\.?(?: \\d{4})?|(?:le )?\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?(?! ?h)`);
    // durées
    s = s.replace(/\(\s*~?\s*\d+(?:[.,]\d+)? ?(?:h|heures?|min|mn|minutes?)(?:\d{2})?\s*\)/gi, ' ');
    s = cut(s, `(?:pendant|durée|duree|environ|~) ?\\d+(?:[.,]\\d+)? ?(?:h|heures?|min|mn|minutes?)(?:\\d{2})?`);
    if (info.durationExplicit && !info.time) s = cut(s, `\\d(?:[.,]5)? ?h(?:eures?)?(?:\\d{2})?|\\d+ ?(?:min|mn|minutes)`);
    // plages horaires (« de 9h à 17h », « entre 10h et 11h », « 14h-16h »)
    s = cut(s, `(?:de|entre) \\d{1,2} ?h(?: ?\\d{2})? ?(?:à|a|-|et|jusqu['’]?à) ?\\d{1,2} ?h(?: ?\\d{2})?|\\d{1,2} ?h(?: ?\\d{2})? ?- ?\\d{1,2} ?h(?: ?\\d{2})?`);
    // heures
    s = cut(s, `(?:à|a|vers|dès|des|avant|pour|de) ?\\d{1,2} ?h(?: ?\\d{2})?|\\d{1,2} ?h ?\\d{2}|\\d{1,2}:\\d{2}|à midi|a midi`);
    if (info.time) { const hh = +info.time.slice(0, 2); s = cut(s, `0?${hh} ?h(?: ?${info.time.slice(3)})?`); }
    // relatif et jours
    s = cut(s, `dans (?:\\d+|un|une|deux|trois|quatre|cinq) ?(?:jours?|j|semaines?|mois|h|heures?|min|minutes?)`);
    s = cut(s, `aujourd['’]?hui|ce soir|ce matin|cet? apr[eè]s[- ]?midi|cet aprem|apr[eè]s[- ]demain|demain(?: matin| soir| midi| aprem)?|dmain|dem1|ce week[- ]?end|ce we|cette semaine|(?:la )?semaine prochaine|la semaine pro|fin de (?:la )?semaine|fin du mois|fin de mois|(?:le )?mois prochain|tout de suite|au plus vite|au plus tard`);
    s = cut(s, `(?:le |ce )?(?:${JOURS})(?: prochain| matin| soir| aprem| midi)?`);
    if (info.due) s = s.replace(/(^|[\s,;:(\-])(?:(?:pour|avant|d['’]ici|jusqu['’]?au) )?le (?:1er|\d{1,2})(?=\s*(?:$|[,.;!)]))/gi, '$1');
    // marqueurs d'urgence (déjà pris en compte par la couleur)
    s = cut(s, 'urgent|urgence|asap');
    s = s.replace(/!{2,}/g, ' ');
    // nettoyage des restes
    s = s.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 4; i++) {
      s = s.replace(/(?:\s*[,;:\-–]|\s+(?:pour|avant|d['’]ici|le|la|les|du|de|des|à|a|au|aux|et|ou|en|dès|vers))+\s*$/i, '').trim();
      s = s.replace(/^(?:[,;:\-–]\s*|(?:pour|avant|le|à|a|et|,)\s+)/i, '').trim();
    }
    if (s.replace(/[^\p{L}\p{N}]/gu, '').length < 2) s = String(raw || '').replace(/!{2,}/g, '').replace(/\s+/g, ' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---------- Périodes : « du 26 décembre au 2 janvier », « part le… revient le… », « à partir du 8 » ----------
  // Normalisation qui conserve les positions (pour retirer la plage de l'intitulé)
  const normKeep = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´]/g, "'");
  const MONTHS_RE = 'janvier|janv|jan|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|sep|octobre|oct|novembre|nov|decembre|dec';
  const WD_RE = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche';
  const TOK = `(?:(?:le|ce) )?(?:\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|(?:1er|\\d{1,2})(?![/.\\-]?\\d)(?! ?h\\b)(?: (?:${MONTHS_RE})\\.?(?: \\d{4})?)?|(?:${WD_RE})(?: prochain)?|apres-demain|demain|aujourd'hui)`;
  const PERIOD_KW = /\b(part|pars|partons|partent|partira|depart|revient|reviens|revenons|reviennent|reviendra|rentre|rentres|rentrons|rentrent|retour|absent|absente|absents|absence|vacances|conges|conge|voyage|sejour|deplacement|stage|salon|seminaire|ferme|fermeture|greve|hospitalise|hospitalisee|indisponible|en visite|festival|colo|camp)\b/;
  // Une date isolée -> { date } ou { day } (jour seul, mois à déduire)
  function parseTok(tok, now) {
    const today = startOfDay(now);
    let s = tok.replace(/^(?:le|ce) /, '').trim();
    let m;
    if (s === "aujourd'hui") return { date: today };
    if (s === 'demain') return { date: addDays(today, 1) };
    if (s === 'apres-demain') return { date: addDays(today, 2) };
    if ((m = s.match(new RegExp(`^(${WD_RE})( prochain)?$`)))) {
      let diff = (WEEKDAYS[m[1]] - today.getDay() + 7) % 7; if (m[2] && diff === 0) diff = 7;
      return { date: addDays(today, diff) };
    }
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) {
      if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
      const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
      const orig = new Date(y, +m[2] - 1, +m[1]);
      const d = !m[3] && orig < today ? new Date(y + 1, +m[2] - 1, +m[1]) : orig;
      return { date: d, orig, explicitYear: !!m[3] };
    }
    if ((m = s.match(new RegExp(`^(1er|\\d{1,2})(?: (${MONTHS_RE})\\.?(?: (\\d{4}))?)?$`)))) {
      const day = m[1] === '1er' ? 1 : +m[1];
      if (day < 1 || day > 31) return null;
      if (!m[2]) return { day };
      const y = m[3] ? +m[3] : today.getFullYear();
      const orig = new Date(y, MONTHS[m[2]] - 1, day);
      const d = !m[3] && orig < today ? new Date(y + 1, MONTHS[m[2]] - 1, day) : orig;
      return { date: d, orig, explicitYear: !!m[3] };
    }
    return null;
  }
  // Deux bornes -> dates de début et de fin cohérentes
  function resolveRange(a, b, now) {
    const today = startOfDay(now);
    if (!a || !b) return null;
    let s, e;
    if (a.date && b.date) {
      s = a.date; e = b.date;
      // Période déjà commencée (« partie le 26 décembre, revient le 2 janvier » écrit le 29) : le début reste dans le passé
      if (a.orig && a.orig < s && a.orig <= e && e >= today && (e - a.orig) / 86400000 <= 366) s = a.orig;
      if (e < s && !b.explicitYear) { e = new Date(e); let guard = 0; while (e < s && guard++ < 60) e = addDays(e, 7); }
    } else if (!a.date && b.date) {
      e = b.date; s = new Date(e.getFullYear(), e.getMonth(), a.day);
      if (s > e) s = new Date(e.getFullYear(), e.getMonth() - 1, a.day);
    } else if (a.date && !b.date) {
      s = a.date; e = new Date(s.getFullYear(), s.getMonth(), b.day);
      if (e < s) e = new Date(s.getFullYear(), s.getMonth() + 1, b.day);
    } else {
      s = new Date(today.getFullYear(), today.getMonth(), a.day);
      if (s < today) s = new Date(today.getFullYear(), today.getMonth() + 1, a.day);
      e = new Date(s.getFullYear(), s.getMonth(), b.day);
      if (e < s) e = new Date(s.getFullYear(), s.getMonth() + 1, b.day);
    }
    if (!s || !e || e < s || (e - s) / 86400000 > 366) return null;
    return { start: ymd(s), end: ymd(e) };
  }
  function parseRange(raw, now) {
    now = now || new Date();
    const src = String(raw || '').normalize('NFC');
    const t = normKeep(src);
    const isPeriod = PERIOD_KW.test(t);
    let m;
    const done = (a, b, span, kind) => {
      const r = resolveRange(parseTok(a, now), parseTok(b, now), now);
      return r ? Object.assign(r, { kind: kind || (isPeriod ? 'periode' : 'fenetre'), span }) : null;
    };
    // « X part le 26 décembre et revient le 2 janvier »
    const dep = t.match(/\b(part|pars|partons|partent|partira|s'en va|decolle)\b/);
    const ret = t.match(/\b(revient|reviens|revenons|reviennent|reviendra|rentre|rentres|rentrons|rentrent|retour)\b/);
    if (dep && ret && ret.index > dep.index) {
      const a = t.slice(dep.index).match(new RegExp(`\\b(${TOK})`));
      const b = t.slice(ret.index).match(new RegExp(`\\b(${TOK})`));
      if (a && b && dep.index + a.index < ret.index) {
        const r = done(a[1], b[1], [dep.index, src.length], 'periode');
        if (r) { r.subject = src.slice(0, dep.index).trim(); r.departure = true; return r; }
      }
    }
    // « du 5 au 9 janvier », « depuis le 3 jusqu'au 10 », « à partir du 8 jusqu'au 12 »
    const pats = [
      new RegExp(`\\b(?:du|depuis le|depuis|a partir du|a partir de|a compter du) (${TOK}) (?:au|jusqu'au|jusqu'a|jusqu'a|a) (${TOK})(?![\\w])`),
      new RegExp(`\\bentre (?:le )?(${TOK}) et (?:le )?(${TOK})(?![\\w])`),
      new RegExp(`\\bde (${TOK}) a (${TOK})(?![\\w])`),
    ];
    for (let i = 0; i < pats.length; i++) {
      if ((m = t.match(pats[i]))) {
        if (i === 2 && /^\d/.test(m[1].replace(/^(le|ce) /, '')) && /^\d/.test(m[2].replace(/^(le|ce) /, '')) && !new RegExp(MONTHS_RE).test(m[0])) continue; // « de 9 à 12 » = des heures
        const r = done(m[1], m[2], [m.index, m.index + m[0].length]);
        if (r) return r;
      }
    }
    // « à partir du 8 », « dès lundi » : la tâche n'apparaît qu'à cette date
    if ((m = t.match(new RegExp(`\\b(?:a partir (?:du|de|d')|a compter (?:du|de)|des le|des) ?(${TOK})(?![\\w])`)))) {
      const tok = parseTok(m[1], now);
      if (tok && (tok.date || tok.day) && !(/^des \d/.test(m[0]) && !tok.date)) {
        let d = tok.date;
        if (!d) { d = new Date(now.getFullYear(), now.getMonth(), tok.day); if (d < startOfDay(now)) d = new Date(now.getFullYear(), now.getMonth() + 1, tok.day); }
        return { start: ymd(d), end: null, kind: 'debut', span: [m.index, m.index + m[0].length] };
      }
    }
    return null;
  }

  // ---------- Analyse d'une ligne -> tâche ----------
  function analyze(raw, profile, now) {
    now = now || new Date();
    const domains = (profile && profile.domains) || DEFAULT_DOMAINS;
    const t = ' ' + norm(raw) + ' ';
    const when = parseWhen(raw, now);
    const range = parseRange(raw, now);
    let start = null, kind = 'tache', rawForTitle = raw, periodTitle = null;
    if (range) {
      const src = String(raw).normalize('NFC');
      rawForTitle = (src.slice(0, range.span[0]) + ' ' + src.slice(range.span[1])).trim() || src;
      start = range.start;
      if (range.kind === 'debut') { if (when.due === start) { when.due = null; when.time = null; } }
      else { when.due = range.end; when.time = null; if (range.kind === 'periode') kind = 'periode'; }
      if (range.departure) {
        const subj = range.subject.replace(/[,;:]+$/, '').trim();
        periodTitle = !subj || /^(je|j'|moi)$/i.test(subj) ? 'Mon déplacement' : `${subj.charAt(0).toUpperCase() + subj.slice(1)} en déplacement`;
      }
    }
    // « Faire le diaporama pour vendredi : 10 slides sur Zara, l'envoyer à Mme X » -> titre + détail
    let detail = '';
    {
      const src = String(rawForTitle);
      const m = src.match(/^(.*?\S)\s*:\s+(.+)$/s);
      if (m && m[1].trim().split(/\s+/).length >= 2 && m[2].trim().split(/\s+/).length >= 3 && !/\d$/.test(m[1])) { rawForTitle = m[1]; detail = m[2].trim(); }
    }
    // En attente de quelqu'un / personne concernée
    let waitingFor = null, person = null;
    {
      const src = String(raw).normalize('NFC');
      const k = normKeep(src);
      const w = k.match(/\b(?:en attente d(?:e |u |')|j'attends (?:(?:la reponse|le retour|l'accord|la validation|le feu vert|un retour|le mail|l'appel) )?d(?:e |u |')|attendre (?:la reponse|le retour|l'accord|la validation|le feu vert|un retour|le mail|l'appel) d(?:e |u |'))(?:la |le |l')?/);
      if (w) {
        const after = src.slice(w.index + w[0].length);
        const who = after.split(/\s+(?:pour|sur|avant|concernant|au sujet|à propos|a propos|depuis|et|puis)\b|[,.;:!?(]/i)[0].trim().split(/\s+/).slice(0, 3).join(' ');
        if (who) waitingFor = { who: who.charAt(0).toUpperCase() + who.slice(1), since: ymd(now), followUp: null };
      }
      const VERB = /(?<=^|[\s,;('’])(?:avec|appeler|rappeler|relancer|voir|écrire à|ecrire a|envoyer à|répondre à|repondre a)\s+/giu;
      let vm;
      while (!person && (vm = VERB.exec(src))) {
        const pm = src.slice(vm.index + vm[0].length).match(/^((?:M\.|Mme|Mr|Me|Dr)\s+)?([A-ZÀ-Ý][\p{L}'-]+)/u);
        if (pm && !/^(Le|La|Les|Mon|Ma|Mes|Un|Une|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche|Demain)$/.test(pm[2])) person = ((pm[1] || '') + pm[2]).trim();
      }
      if (waitingFor && !person) person = waitingFor.who;
    }
    const dur = parseDuration(raw);
    const domain = detectDomain(raw, domains);
    const recur = parseRecurrence(raw);
    if (recur && !when.due) {
      if (recur.freq === 'day') when.due = ymd(startOfDay(now));
      else if (recur.freq === 'week' && recur.wd != null) { let diff = (recur.wd - now.getDay() + 7) % 7; when.due = ymd(addDays(startOfDay(now), diff)); }
      else if (recur.freq === 'month' && recur.md) { let d = new Date(now.getFullYear(), now.getMonth(), recur.md); if (d < startOfDay(now)) d = new Date(now.getFullYear(), now.getMonth() + 1, recur.md); when.due = ymd(d); }
    }

    let impBonus = 0;
    const reasons = [];
    if (IMPORTANT_KW.some((k) => hasKw(t, k))) { impBonus += 20; reasons.push('enjeu fort'); }
    if (/!{2,}/.test(raw)) impBonus += 15;
    if (LOW_KW.some((k) => hasKw(t, k))) { impBonus -= 35; reasons.push('optionnel'); }

    let urgBonus = 0;
    if (URGENT_KW.some((k) => hasKw(t, k))) urgBonus += 25;
    const delegate = DELEGATE_KW.some((k) => hasKw(t, k));

    let title = periodTitle || cleanTitle(rawForTitle, { due: when.due, time: when.time, durationExplicit: dur.explicit });
    if (title.length > TITLE_MAX) { const sp = splitTitle(title); title = sp.title; detail = [sp.rest, detail].filter(Boolean).join('\n'); }
    const steps = kind === 'periode' || waitingFor ? [] : missionTemplate(title + ' ' + raw, profile);
    // Une mission reconnue (diaporama, dossier, révisions…) n'est pas une tâche de 10 min : durée réaliste + petit enjeu
    if (steps.length && !dur.explicit) { dur.min = missionMinutes(title + ' ' + raw, profile) || dur.min; impBonus += 10; }
    if (waitingFor && when.due) waitingFor.followUp = when.due;
    const task = {
      id: uid(),
      title: title.slice(0, 300),
      raw: String(raw),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      done: false,
      deleted: false,
      due: when.due,
      time: when.time,
      durationMin: dur.min,
      domainId: domain.id,
      impBonus,
      urgBonus,
      delegate,
      recur,
      start,
      kind,
      manualQuadrant: null,
      source: 'regles',
    };
    if (detail) task.detail = detail.slice(0, 20000);
    if (steps.length) task.steps = makeSteps(steps);
    if (waitingFor) task.waitingFor = waitingFor;
    if (person) task.person = person.slice(0, 60);
    return task;
  }

  // ---------- Scores (recalculés à chaque affichage : l'urgence monte toute seule) ----------
  function daysLeft(task, now) {
    if (!task.due) return null;
    const ms = fromYmd(task.due) - startOfDay(now || new Date());
    return Math.round(ms / 86400000);
  }
  // Une grosse tâche doit commencer plus tôt : 1 jour d'avance par tranche de 2 h de travail
  const leadDays = (task) => Math.floor((task.durationMin || 0) / 120);
  function urgency(task, now) {
    const raw = daysLeft(task, now);
    const d = raw === null || raw < 0 || task.kind === 'periode' ? raw : Math.max(0, raw - leadDays(task));
    let u;
    if (d === null) u = 15;
    else if (d < 0) u = 100;
    else if (d === 0) u = 95;
    else if (d === 1) u = 85;
    else if (d === 2) u = 75;
    else if (d === 3) u = 68;
    else if (d <= 7) u = 50;
    else if (d <= 14) u = 30;
    else u = 15;
    return clamp(u + (task.urgBonus || 0), 0, 100);
  }
  function getDomain(task, profile) {
    const domains = (profile && profile.domains) || DEFAULT_DOMAINS;
    return domains.find((d) => d.id === task.domainId) || DEFAULT_DOMAIN_FALLBACK;
  }
  function importance(task, profile) {
    if (typeof task.impOverride === 'number') return task.impOverride;
    return clamp(getDomain(task, profile).weight + (task.impBonus || 0), 0, 100);
  }
  const URGENT_AT = 60;
  const QUADRANTS = {
    1: { key: 1, name: 'Faire maintenant', short: 'Urgent & important', color: '#e5484d' },
    2: { key: 2, name: 'Planifier', short: 'Important, pas urgent', color: '#3e63dd' },
    3: { key: 3, name: 'Expédier / déléguer', short: 'Urgent, peu important', color: '#e38a1c' },
    4: { key: 4, name: 'Plus tard / abandonner', short: 'Ni urgent ni important', color: '#8b95a5' },
  };
  function quadrant(task, profile, now) {
    if (task.manualQuadrant) return task.manualQuadrant;
    const u = urgency(task, now) >= URGENT_AT; // urgent = échéance à 3 jours ou moins (ou mot "urgent")
    const i = importance(task, profile) >= 50;
    if (task.delegate && u) return 3;
    if (u && i) return 1;
    if (i) return 2;
    if (u) return 3;
    return 4;
  }
  function score(task, profile, now) {
    now = now || new Date();
    let s = 0.55 * importance(task, profile) + 0.45 * urgency(task, now);
    // Sans date, une tâche importante risque de traîner indéfiniment : elle gagne un peu de priorité avec l'âge (max +12)
    if (!task.due && importance(task, profile) >= 50 && task.createdAt) s += Math.min(12, Math.max(0, (now.getTime() - task.createdAt) / 86400000) * 0.4);
    return s;
  }

  // Explication lisible du classement
  function explain(task, profile, now) {
    const parts = [];
    const d = daysLeft(task, now);
    if (task.start && notStarted(task, now)) parts.push(`commence ${fmtDay(task.start)}`);
    if (d !== null) parts.push(d < 0 ? `en retard de ${-d} j` : d === 0 ? "échéance aujourd'hui" : d === 1 ? 'échéance demain' : `échéance dans ${d} j`);
    else parts.push('pas de date');
    if (d !== null && d > 0 && leadDays(task) > 0) parts.push(`${leadDays(task)} j de préparation prévus`);
    if ((task.urgBonus || 0) > 0) parts.push('signalé urgent');
    const dom = getDomain(task, profile);
    parts.push(`${dom.name} · ${levelOf(dom.weight).name.toLowerCase()}`);
    if (task.impBonus > 0) parts.push('enjeu fort');
    if (task.impBonus < 0) parts.push('optionnel');
    if (task.delegate) parts.push('délégable');
    parts.push(`~${fmtDur(task.durationMin)}`);
    return parts.join(' · ');
  }
  function fmtDur(min) {
    if (!min) return '?';
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), r = min % 60;
    return r ? `${h} h ${pad(r)}` : `${h} h`;
  }

  const isPeriod = (t) => t && t.kind === 'periode';
  function notStarted(t, now) { return !!(t && t.start && fromYmd(t.start) > startOfDay(now || new Date())); }
  function periodStatus(t, now) {
    const today = startOfDay(now || new Date());
    if (t.start && fromYmd(t.start) > today) return 'avenir';
    if (t.due && fromYmd(t.due) < today) return 'fini';
    return 'encours';
  }
  // Une tâche est « à faire » si ce n'est ni une période, ni une tâche qui n'a pas encore commencé
  function isActionable(t, now) { return !t.done && !t.deleted && !isPeriod(t) && !notStarted(t, now) && !isWaiting(t, now); }
  const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  function fmtDay(s, withWeekday) {
    const d = fromYmd(s);
    return (withWeekday === false ? '' : JOURS_COURTS[d.getDay()] + ' ') + d.getDate() + (d.getDate() === 1 ? 'er' : '') + ' ' + MOIS_COURTS[d.getMonth()];
  }
  // Compte à rebours affichable : niveau (couleur) + libellé + précision
  function deadlineInfo(t, now) {
    now = now || new Date();
    if (isPeriod(t)) {
      const st = periodStatus(t, now);
      const span = t.start ? `${fmtDay(t.start)} → ${fmtDay(t.due)}` : `jusqu'au ${fmtDay(t.due)}`;
      if (st === 'encours') { const left = daysLeft(t, now); return { level: 'period-now', label: 'En cours', sub: left === 0 ? "se termine aujourd'hui" : left === 1 ? 'se termine demain' : `fin dans ${left} j`, span }; }
      if (st === 'fini') return { level: 'later', label: 'Terminé', sub: span, span };
      const n = Math.round((fromYmd(t.start) - startOfDay(now)) / 86400000);
      return { level: n <= 1 ? 'soon' : n <= 7 ? 'week' : 'later', label: n === 1 ? 'Demain' : `Dans ${n} j`, sub: span, span };
    }
    if (notStarted(t, now)) return { level: 'later', label: `Dès le ${fmtDay(t.start, false)}`, sub: t.due ? `échéance ${fmtDay(t.due)}` : '' };
    const d = daysLeft(t, now);
    if (d === null) return null;
    const when = fmtDay(t.due) + (t.time ? ` · ${t.time.replace(':', 'h')}` : '');
    if (d < 0) return { level: 'late', label: 'En retard', sub: `${-d} j · ${fmtDay(t.due)}` };
    if (d === 0) return { level: 'today', label: "Aujourd'hui", sub: t.time ? t.time.replace(':', 'h') : fmtDay(t.due) };
    if (d === 1) return { level: 'soon', label: 'Demain', sub: when };
    if (d <= 3) return { level: 'soon', label: `J-${d}`, sub: when };
    if (d <= 7) return { level: 'week', label: `J-${d}`, sub: when };
    return { level: 'later', label: `J-${d}`, sub: when };
  }
  // Date de tri d'un élément (échéance, ou début d'une période à venir)
  function sortDate(t, now) {
    if (isPeriod(t)) return periodStatus(t, now) === 'avenir' ? t.start : ymd(now);
    if (notStarted(t, now)) return t.start;
    return t.due;
  }
  // Agenda : tout ce qui est en cours, groupé par échéance
  function agendaGroups(tasks, profile, now) {
    now = now || new Date();
    const groups = [
      { key: 'retard', label: 'En retard', items: [] },
      { key: 'encours', label: 'Périodes en cours', items: [] },
      { key: 'aujourdhui', label: "Aujourd'hui", items: [] },
      { key: 'demain', label: 'Demain', items: [] },
      { key: 'semaine', label: 'Dans les 7 jours', items: [] },
      { key: 'prochaine', label: 'Dans 8 à 14 jours', items: [] },
      { key: 'plustard', label: 'Plus tard', items: [] },
      { key: 'sansdate', label: 'Sans échéance', items: [] },
    ];
    const G = Object.fromEntries(groups.map((g) => [g.key, g]));
    for (const t of tasks) {
      if (t.done || t.deleted) continue;
      if (isPeriod(t) && periodStatus(t, now) === 'fini') continue;
      if (isPeriod(t) && periodStatus(t, now) === 'encours') { G.encours.items.push(t); continue; }
      const sd = sortDate(t, now);
      if (!sd) { G.sansdate.items.push(t); continue; }
      const n = Math.round((fromYmd(sd) - startOfDay(now)) / 86400000);
      (n < 0 ? G.retard : n === 0 ? G.aujourdhui : n === 1 ? G.demain : n <= 7 ? G.semaine : n <= 14 ? G.prochaine : G.plustard).items.push(t);
    }
    for (const g of groups) {
      g.items.sort((a, b) => {
        const da = sortDate(a, now) || '9999', db = sortDate(b, now) || '9999';
        if (da !== db) return da < db ? -1 : 1;
        if ((a.time || '') !== (b.time || '')) return (a.time || '99') < (b.time || '99') ? -1 : 1;
        return score(b, profile, now) - score(a, profile, now);
      });
    }
    return groups.filter((g) => g.items.length);
  }
  // Les prochaines échéances (bandeau) : retards d'abord, puis par date
  function upcoming(tasks, now, max) {
    now = now || new Date();
    return tasks.filter((t) => !t.done && !t.deleted && (isPeriod(t) ? periodStatus(t, now) !== 'fini' : !!t.due || notStarted(t, now)))
      .sort((a, b) => (sortDate(a, now) < sortDate(b, now) ? -1 : sortDate(a, now) > sortDate(b, now) ? 1 : (a.time || '99') < (b.time || '99') ? -1 : 1))
      .slice(0, max || 8);
  }

  // Rendez-vous à heure fixe pas encore commencé : ce n'est pas "la prochaine chose à faire"
  function isFutureAppointment(task, now) {
    if (!task.time || !task.due) return false;
    const [h, mi] = task.time.split(':').map(Number);
    const d = fromYmd(task.due); d.setHours(h, mi, 0, 0);
    return d.getTime() > now.getTime();
  }

  // Énergie probable selon l'heure (modifiable) : matin = haute, journée = normale, soir/nuit = basse
  function autoEnergy(now) {
    const h = (now || new Date()).getHours();
    return h >= 7 && h < 12 ? 'haute' : h >= 12 && h < 19 ? 'normale' : 'basse';
  }

  // ---------- "Que faire maintenant ?" ----------
  // avail : minutes disponibles ; energy : 'basse' | 'normale' | 'haute'
  function nextAction(tasks, profile, opts, now) {
    now = now || new Date();
    const avail = (opts && opts.avail) || 60;
    const energy = (opts && opts.energy) || 'normale';
    const active = tasks.filter((x) => isActionable(x, now) && !isFutureAppointment(x, now));
    if (!active.length) return null;
    const ranked = active.map((x) => {
      let s = score(x, profile, now);
      const q = quadrant(x, profile, now);
      if (q === 1) s += 10;
      if (q === 3) s -= 10;
      if (q === 4) s -= 40;
      if (x.durationMin > avail) s -= 10; // on peut quand même en faire un bout
      if (energy === 'basse') s += x.durationMin <= 15 ? 15 : x.durationMin >= 60 ? -15 : 0;
      if (energy === 'haute' && q <= 2 && x.durationMin >= 60) s += 8; // manger la grenouille
      if (x.durationMin <= 2 + 3) s += 6; // règle des 2 minutes
      if (x.pinned) s += 1000; // épinglée par toi : passe devant
      return { task: x, s, q };
    }).sort((a, b) => b.s - a.s);
    return ranked[0];
  }

  // ---------- Plan du jour (méthode Ivy Lee : 6 tâches max, la "grenouille" d'abord) ----------
  function dayPlan(tasks, profile, now, max, capacityMin) {
    now = now || new Date();
    max = max || 6;
    const active = tasks.filter((x) => isActionable(x, now) && !(x.time && x.due && x.due !== ymd(now)));
    const ranked = active
      .map((x) => ({ task: x, q: quadrant(x, profile, now), s: score(x, profile, now) }))
      .filter((r) => r.q !== 4)
      .sort((a, b) => b.s - a.s);
    // Q1 d'abord, puis 2 tâches de fond (Q2), 2 expéditions (Q3), puis le reste
    const q1 = ranked.filter((r) => r.q === 1), q2 = ranked.filter((r) => r.q === 2), q3 = ranked.filter((r) => r.q === 3);
    let plan = [...q1, ...q2.slice(0, 2), ...q3.slice(0, 2), ...q2.slice(2), ...q3.slice(2)].slice(0, max);
    if (capacityMin) {
      // On ne garde que ce qui tient dans le temps restant (les rendez-vous du jour et la 1re tâche restent toujours)
      let used = 0; const fit = [];
      for (const r of plan) {
        const fixed = r.task.time && r.task.due === ymd(now);
        if (fixed || !fit.length || used + r.task.durationMin <= capacityMin) { fit.push(r); if (!fixed) used += r.task.durationMin; }
      }
      plan = fit;
    }
    // Grenouille = tâche importante la plus longue du plan -> en premier (sauf si une tâche est en retard)
    // Grenouille : la plus longue des urgentes-importantes (Q1). S'il y a des Q1 mais aucune longue,
    // on ne fait passer aucune tâche de fond devant une urgence. Sans Q1 : la plus longue des Q2.
    const hasQ1 = plan.some((r) => r.q === 1);
    const frogIdx = plan.reduce((bi, r, i) => {
      if (r.q !== (hasQ1 ? 1 : 2) || r.task.durationMin < 45) return bi;
      return bi < 0 || r.task.durationMin > plan[bi].task.durationMin ? i : bi;
    }, -1);
    const overdueFirst = plan.length && daysLeft(plan[0].task, now) !== null && daysLeft(plan[0].task, now) < 0;
    if (frogIdx > 0 && !overdueFirst) { const [f] = plan.splice(frogIdx, 1); plan.unshift(f); }
    // Une tâche épinglée devient la grenouille du jour, quoi qu'il arrive
    const pin = active.find((x) => x.pinned);
    if (pin) {
      const i = plan.findIndex((r) => r.task.id === pin.id);
      const r = i >= 0 ? plan.splice(i, 1)[0] : { task: pin, q: quadrant(pin, profile, now), s: score(pin, profile, now) };
      plan.unshift(r);
      plan = plan.slice(0, max);
      return plan.map((x, k) => ({ ...x, frog: k === 0 }));
    }
    return plan.map((r, i) => ({ ...r, frog: i === 0 && r.q <= 2 && r.task.durationMin >= 45 }));
  }

  // ---------- Export calendrier (.ics) : les rappels sonnent dans le Calendrier de l'iPhone / Outlook ----------
  function foldLine(line) {
    const enc = (x) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(x).length : Buffer.byteLength(x));
    if (enc(line) <= 75) return line;
    const out = []; let cur = '';
    for (const ch of Array.from(line)) {
      if (enc(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function icsStamp(d) { return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`; }
  function icsLocal(d) { return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; }
  function icsDate(d) { return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; }

  // events : [{ uid, title, desc, start: Date, durationMin, allDay, alarms: [minutes avant (négatif = après le début)] }]
  function buildICS(events) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda Cerveau Libre//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    const stamp = icsStamp(new Date());
    for (const e of events) {
      lines.push('BEGIN:VEVENT', `UID:${e.uid}@agenda-cerveau-libre`, `DTSTAMP:${stamp}`);
      if (e.allDay) {
        lines.push(`DTSTART;VALUE=DATE:${icsDate(e.start)}`, `DTEND;VALUE=DATE:${icsDate(addDays(e.start, e.days || 1))}`);
      } else {
        const end = new Date(e.start.getTime() + (e.durationMin || 30) * 60000);
        lines.push(`DTSTART:${icsLocal(e.start)}`, `DTEND:${icsLocal(end)}`);
      }
      lines.push(`SUMMARY:${icsEscape(e.title)}`);
      if (e.desc) lines.push(`DESCRIPTION:${icsEscape(e.desc)}`);
      if (e.url && /^https:\/\/[^\s]+$/.test(e.url)) lines.push(`URL:${e.url}`);
      if (e.rrule && /^FREQ=(DAILY|WEEKLY);(UNTIL=\d{8}T\d{6}|COUNT=\d{1,3})$/.test(e.rrule)) lines.push(`RRULE:${e.rrule}`);
      for (const a of e.alarms || []) {
        const trig = a >= 0 ? `-PT${a}M` : `PT${-a}M`;
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, `TRIGGER:${trig}`, 'END:VALARM');
      }
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  // Une tâche -> un événement avec rappels adaptés à son importance
  function taskToEvent(task, profile, now) {
    const q = quadrant(task, profile, now);
    const desc = `Pourquoi : ${QUADRANTS[q].name.toLowerCase()} · ${explain(task, profile, now)}`;
    if (task.due && task.time) {
      const [h, mi] = task.time.split(':').map(Number);
      const d = fromYmd(task.due); d.setHours(h, mi, 0, 0);
      return { uid: task.id, taskId: task.id, title: task.title, desc, start: d, durationMin: task.durationMin, allDay: false, alarms: q <= 2 ? [60, 10] : [15] };
    }
    const day = task.due ? fromYmd(task.due) : startOfDay(now || new Date());
    // journée entière : rappel la veille à 18 h (si important) et le jour même à 9 h
    const alarms = q <= 2 ? [360, -540] : [-540];
    return { uid: task.id, taskId: task.id, title: task.title, desc, start: day, allDay: true, alarms };
  }

  // Une période -> un événement sur plusieurs jours (rappel la veille à 18 h) + un rappel le dernier jour
  function periodToEvents(t) {
    const s = fromYmd(t.start || t.due), e = fromYmd(t.due);
    const days = Math.round((e - s) / 86400000) + 1;
    const evs = [{ uid: t.id, title: t.title, desc: `Du ${fmtDay(t.start || t.due)} au ${fmtDay(t.due)}`, start: s, allDay: true, days, alarms: [360] }];
    if (days > 1) evs.push({ uid: t.id + '-fin', title: (/déplacement/i.test(t.title) ? 'Retour : ' : 'Fin : ') + t.title.replace(/ en déplacement$/i, ''), desc: '', start: e, allDay: true, alarms: [-540] });
    return evs;
  }
  // Toutes les échéances à venir -> un seul fichier calendrier
  function allDeadlineEvents(tasks, profile, now) {
    now = now || new Date();
    const evs = [];
    for (const t of tasks) {
      if (t.done || t.deleted) continue;
      if (isPeriod(t)) { if (periodStatus(t, now) !== 'fini') evs.push(...periodToEvents(t)); continue; }
      if (t.due && daysLeft(t, now) >= 0) evs.push(taskToEvent(t, profile, now));
      const rem = reminderEvent(t, now);
      if (rem) evs.push(rem);
      if (notStarted(t, now)) evs.push({ uid: t.id + '-debut', taskId: t.id, title: '▶ Commencer : ' + t.title, desc: t.due ? `Échéance ${fmtDay(t.due)}` : '', start: fromYmd(t.start), allDay: true, alarms: [-540] });
    }
    return evs;
  }

  // Plan du jour -> blocs horaires consécutifs (time-blocking), rappel au début de chaque bloc
  function planToEvents(plan, startAt, breakMin, endHour) {
    breakMin = breakMin == null ? 10 : breakMin;
    let cur = new Date(startAt);
    const evs = [];
    for (const r of plan) {
      const t = r.task;
      if (endHour && (cur.getHours() >= endHour || cur.getDate() !== new Date(startAt).getDate())) break; // pas de créneau la nuit
      if (t.due && t.time && t.due === ymd(cur)) continue; // déjà à heure fixe
      evs.push({ uid: t.id + '-bloc-' + ymd(cur), taskId: t.id, title: (r.frog ? '🐸 ' : '') + t.title, desc: 'Bloc planifié par Agenda Cerveau Libre', start: new Date(cur), durationMin: t.durationMin, allDay: false, alarms: [0] });
      cur = new Date(cur.getTime() + (t.durationMin + breakMin) * 60000);
    }
    return evs;
  }

  // ---------- Fusion pour la synchronisation (dernier modifié gagne, tâche par tâche) ----------
  function mergeStates(a, b) {
    const map = new Map();
    for (const t of [...(Array.isArray(a.tasks) ? a.tasks : []), ...(Array.isArray(b.tasks) ? b.tasks : [])]) {
      if (!t || typeof t !== 'object' || typeof t.id !== 'string') continue;
      const prev = map.get(t.id);
      if (!prev || (t.updatedAt || 0) > (prev.updatedAt || 0)) map.set(t.id, t);
    }
    const sa = a.settingsUpdatedAt || 0, sb = b.settingsUpdatedAt || 0;
    const newer = sb > sa ? b : a;
    return {
      version: 1,
      tasks: [...map.values()],
      profile: newer.profile || a.profile || b.profile,
      settingsUpdatedAt: Math.max(sa, sb),
    };
  }

  // ---------- Sécurité : tout ce qui entre (stockage, import, synchro) est filtré ----------
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  // ---------- Fiche mission : titre court + détail ----------
  const TITLE_MAX = 120;
  // Un titre trop long (ou sur plusieurs lignes) devient « titre court + détail », sans rien perdre
  function splitTitle(text) {
    const src = String(text || '').replace(/\r/g, '').trim();
    const lines = src.split('\n');
    let first = (lines.shift() || '').trim().replace(/^#+\s*/, '').replace(/^[-*•]\s+/, '').replace(/\*\*/g, '');
    let rest = lines.join('\n').trim();
    if (first.length > 70) {
      const m = first.match(/^(.{15,120}?[.!?:;])(?=\s|$)/);
      let cut = m ? m[1].length : first.length > TITLE_MAX ? first.lastIndexOf(' ', TITLE_MAX) : first.length;
      if (cut < 30 && first.length > TITLE_MAX) cut = TITLE_MAX;
      rest = (first.slice(cut).trim() + (rest ? '\n' + rest : '')).trim();
      first = first.slice(0, cut).trim();
    }
    first = first.replace(/[\s:;,–-]+$/, '');
    return { title: first || 'Tâche', rest };
  }
  // Modèles d'étapes : ceux de l'appli + les tiens (Réglages > Mes modèles), les tiens passent devant.
  // Un modèle = des mots déclencheurs (sans accents) + des étapes + une durée réaliste.
  const BUILTIN_TEMPLATES = [
    { id: 'note-synthese', name: 'Note de synthèse (constat, analyse, projection)', keywords: ['note de synthese', 'notes de synthese', 'synthese d article', 'analyse d article', 'analyser l article', 'analyser un article'], min: 120, steps: ['Lire les consignes et la question posée', 'Lire l\'article et surligner les idées clés', 'Constat : ce que dit l\'article (faits, chiffres)', 'Analyse : relier aux notions du cours', 'Projection : enjeux et recommandations', 'Rédiger la page (constat, analyse, projection)', 'Relire et déposer'] },
    { id: 'oral-groupe', name: 'Oral de groupe (diaporama + conducteur)', keywords: ['oral de groupe', 'soutenance de groupe', 'presentation de groupe', 'expose de groupe', 'oral en groupe'], min: 180, steps: ['Analyser le cas ou l\'article ensemble', 'Faire le plan et répartir qui dit quoi', 'Créer le diaporama', 'Écrire le conducteur (qui parle, quand, combien de temps)', 'Répéter ensemble, chrono en main', 'Préparer les réponses aux questions probables'] },
    { id: 'diaporama', name: 'Diaporama, présentation', keywords: ['diaporama', 'diaporamas', 'powerpoint', 'power point', 'ppt', 'slide', 'slides', 'keynote', 'canva', 'presentation', 'expose', 'soutenance', 'pitch'], min: 150, steps: ['Relire la consigne : ce qui est attendu, durée, format', 'Faire le plan (une idée par diapo)', 'Rassembler le contenu : chiffres, exemples, visuels', 'Créer les diapos', 'Relire : fautes, sources, lisibilité', 'Répéter à voix haute, chrono en main', 'Envoyer ou déposer le fichier'] },
    { id: 'oral', name: 'Oral', keywords: ['oral', 'grand oral'], min: 90, steps: ['Relire la consigne et la durée', 'Faire le plan de l\'oral', 'Préparer les notes ou le conducteur', 'Répéter à voix haute, chrono en main', 'Préparer les questions probables'] },
    { id: 'dossier', name: 'Dossier, mémoire, rapport', keywords: ['memoire', 'dossier', 'rapport', 'dissertation', 'redaction', 'rediger', 'devoir maison', 'dm', 'compte rendu', 'synthese', 'fiche de lecture'], min: 180, steps: ['Relire la consigne et le barème', 'Rassembler les sources', 'Faire le plan détaillé', 'Rédiger le premier jet', 'Relire, corriger, mettre en forme', 'Vérifier les sources et la bibliographie', 'Rendre ou déposer'] },
    { id: 'revisions', name: 'Révisions, examen', keywords: ['reviser', 'revision', 'revisions', 'partiel', 'partiels', 'examen', 'exam', 'controle', 'qcm', 'ds', 'bac blanc'], min: 120, steps: ['Lister les chapitres à revoir', 'Faire ou relire les fiches', 'S\'entraîner sur des sujets ou exercices', 'Revoir les points faibles', 'Préparer le matériel et la convocation'] },
    { id: 'candidature', name: 'Candidature', keywords: ['candidature', 'candidatures', 'postuler', 'lettre de motivation', 'cv', 'monmaster', 'parcoursup'], min: 90, steps: ['Relire l\'offre ou la formation, noter les mots-clés', 'Adapter le CV', 'Écrire la lettre', 'Faire relire', 'Envoyer et noter la date de relance'] },
    { id: 'entretien', name: 'Entretien', keywords: ['entretien'], min: 60, steps: ['Relire l\'offre et l\'entreprise', 'Préparer une présentation de 2 min', 'Préparer 3 questions à poser', 'Vérifier le trajet et la tenue'] },
    { id: 'devis', name: "Devis, appel d'offres", keywords: ['devis', 'appel d\'offres', 'appel d offres', 'ao', 'proposition commerciale', 'chiffrage'], min: 90, steps: ['Relire le besoin du client', 'Chiffrer', 'Rédiger le document', 'Faire valider', 'Envoyer et prévoir la relance'] },
    { id: 'admin', name: 'Démarche administrative', keywords: ['dossier administratif', 'dossier caf', 'declaration', 'formulaire', 'demarche', 'resilier', 'resiliation', 'renouveler', 'renouvellement', 'carte vitale', 'passeport', 'carte d\'identite', 'demande d\'apl', 'demande de bourse'], min: 30, steps: ['Rassembler les papiers nécessaires', 'Remplir le formulaire ou préparer l\'appel', 'Envoyer ou déposer', 'Garder le justificatif et noter la date'] },
    { id: 'voyage', name: 'Voyage', keywords: ['voyage', 'valise', 'partir en', 'depart en', 'vacances'], min: 60, steps: ['Vérifier billets et horaires', 'Préparer papiers et chargeurs', 'Faire la valise', 'Prévenir et organiser l\'absence'] },
    { id: 'demenagement', name: 'Déménagement', keywords: ['demenagement', 'demenager'], min: 240, steps: ['Trier et donner', 'Réserver camion ou déménageurs', 'Faire les cartons', 'Changer d\'adresse (CAF, banque, impôts…)', 'État des lieux'] },
  ];
  // Une action ponctuelle (« envoyer le devis », « appeler la banque ») n'est pas une mission à découper
  const QUICK_START = /^\s*(appeler|telephoner|rappeler|envoyer|renvoyer|payer|poster|repondre|relancer|imprimer|acheter|deposer|recuperer|signer|transferer|confirmer|reserver)\b/;
  // Liste effective : tes modèles d'abord, puis ceux de l'appli (sauf ceux que tu as modifiés ou masqués)
  function templatesFor(profile) {
    const mine = (profile && Array.isArray(profile.templates)) ? profile.templates : [];
    const byId = new Map(mine.map((t) => [t.id, t]));
    const own = mine.filter((t) => !t.off && !BUILTIN_TEMPLATES.some((b) => b.id === t.id)).map((t) => ({ ...t, own: true }));
    const base = BUILTIN_TEMPLATES.filter((b) => !(byId.get(b.id) && byId.get(b.id).off)).map((b) => (byId.has(b.id) ? { ...b, ...byId.get(b.id), builtin: true, edited: true } : { ...b, builtin: true }));
    return [...own, ...base];
  }
  function findTemplate(text, profile) {
    const t = ' ' + norm(text).replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    if (QUICK_START.test(t.trim())) return null;
    return templatesFor(profile).find((m) => (m.keywords || []).some((k) => { const n = norm(k).replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim(); return n && t.includes(' ' + n + ' '); })) || null;
  }
  function missionTemplate(text, profile) { const m = findTemplate(text, profile); return m ? m.steps.slice() : []; }
  const missionMinutes = (text, profile) => { const m = findTemplate(text, profile); return m ? m.min || null : null; };
  // ---------- « Développer avec Gemini » : la consigne et la lecture prudente de la réponse ----------
  function aiDevelopPrompt(t, profile, now) {
    const dom = getDomain(t, profile);
    const tpl = findTemplate(t.title + ' ' + (t.raw || ''), profile);
    return `Tu aides une personne à préparer une mission pour qu'elle n'ait plus à y réfléchir. Nous sommes le ${ymd(now || new Date())}.
Mission : « ${t.title} »
Domaine : ${dom.name}${t.due ? `\nÉchéance : ${t.due}${t.time ? ' à ' + t.time : ''}` : ''}${t.person ? `\nPersonne concernée : ${t.person}` : ''}
Ce qu'elle a déjà écrit :
${t.detail ? t.detail.slice(0, 3000) : '(rien)'}
${t.steps && t.steps.length ? 'Étapes actuelles :\n' + t.steps.map((x) => '- ' + x.text).join('\n') : tpl ? 'Sa façon habituelle de faire ce genre de mission :\n' + tpl.steps.map((x) => '- ' + x).join('\n') : ''}

Réponds UNIQUEMENT avec ce JSON :
{"detail": "texte en français, 1200 caractères maximum, mis en forme avec des lignes « # Titre » et « - liste » : # Objectif (le résultat attendu, en une ou deux phrases), # À vérifier (les informations qui manquent pour bien faire : consignes, format, destinataire…), # Points d'attention (pièges fréquents pour ce genre de mission)",
 "steps": ["5 à 8 étapes concrètes, chacune commence par un verbe, 90 caractères maximum, dans l'ordre"]}
Règles : n'invente AUCUN fait (pas de consigne, de date, de nom, de chiffre, de lien) qui ne figure pas ci-dessus ; si une information manque, mets-la dans « À vérifier ». Reste générique et utile, sans blabla.`;
  }
  // Ce que l'IA propose ne remplace jamais ce que tu as déjà fait : détail ajouté à la suite, étapes seulement si aucune n'est cochée
  function applyAiDevelop(t, out) {
    if (!out || typeof out !== 'object') return null;
    const detailIn = typeof out.detail === 'string' ? out.detail.replace(/\r/g, '').trim().slice(0, 2000) : '';
    const stepsIn = Array.isArray(out.steps) ? out.steps.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().replace(/^[-*•\d.)\s]+/, '').slice(0, 120)).filter(Boolean).slice(0, 10) : [];
    if (!detailIn && !stepsIn.length) return null;
    const patch = {};
    if (detailIn) {
      const block = detailIn + '\n\n(Proposé par l\'IA Gemini : à vérifier.)';
      patch.detail = (t.detail ? t.detail + '\n\n---\n' + block : block).slice(0, 20000);
    }
    const started = (t.steps || []).some((x) => x.done);
    if (stepsIn.length && !started) patch.steps = makeSteps(stepsIn);
    return patch;
  }
  // ---------- Historique des missions terminées ----------
  const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function historyGroups(tasks, opts) {
    opts = opts || {};
    const q = norm(opts.q || '');
    const done = tasks.filter((t) => t.done && !t.deleted && (!opts.domainId || (t.domainId || 'autre') === opts.domainId) && (!q || searchText(t).includes(q)))
      .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    const groups = [];
    for (const t of done) {
      const d = new Date(t.doneAt || t.updatedAt || 0);
      const key = t.doneAt ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'inconnu';
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) { g = { key, label: t.doneAt ? `${MONTHS_FR[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}` : 'Date inconnue', items: [] }; groups.push(g); }
      g.items.push(t);
    }
    return { groups, total: done.length };
  }
  // Un modèle venant de l'extérieur (synchro, import) : filtré et borné
  function sanitizeTemplate(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const id = typeof m.id === 'string' && SAFE_ID.test(m.id) && !['__proto__', 'constructor', 'prototype'].includes(m.id) ? m.id : null;
    if (!id) return null;
    if (m.off === true) return { id, off: true };
    const steps = (Array.isArray(m.steps) ? m.steps : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, 30);
    const keywords = (Array.isArray(m.keywords) ? m.keywords : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 40)).slice(0, 20);
    if (!steps.length || !keywords.length) return null;
    const out = { id, name: str(m.name, 60).trim() || 'Modèle', keywords, steps };
    if (typeof m.min === 'number' && Number.isFinite(m.min)) out.min = Math.round(Math.max(5, Math.min(1440, m.min)));
    return out;
  }
  const stepId = () => 's' + Math.random().toString(36).slice(2, 8);
  const makeSteps = (list) => list.map((text) => ({ id: stepId(), text, done: false }));
  // En attente de quelqu'un : bloqué jusqu'à la date de relance (3 jours par défaut)
  function followUpDate(t) {
    const w = t.waitingFor;
    if (!w) return null;
    if (w.followUp) return w.followUp;
    const base = w.since ? fromYmd(w.since) : new Date(t.createdAt || Date.now());
    return ymd(addDays(base, 3));
  }
  function isWaiting(t, now) { const f = followUpDate(t); return !!f && f > ymd(now || new Date()); }
  // Texte cherchable d'une tâche : titre, détail, étapes, personne, lieu, liens
  function searchText(t) {
    return norm([t.title, t.detail, (t.steps || []).map((x) => x.text).join(' '), t.person, t.place, t.waitingFor && t.waitingFor.who, (t.links || []).map((l) => l.label + ' ' + l.url).join(' ')].filter(Boolean).join(' '));
  }
  const stepProgress = (t) => { const st = t.steps || []; return st.length ? { done: st.filter((x) => x.done).length, total: st.length, next: st.find((x) => !x.done) || null } : null; };
  // Fiche transportée dans le lien du rappel (partie après #, jamais envoyée sur Internet)
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(s) {
    const b = String(s).replace(/-/g, '+').replace(/_/g, '/');
    const bin = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  function encodeMission(t) {
    const d = { i: t.id, t: t.title.slice(0, 120) };
    if (t.due) d.d = t.due;
    if (t.time) d.h = t.time;
    if (t.detail) d.x = t.detail.length > 700 ? t.detail.slice(0, 700).replace(/\s+\S*$/, '') + ' […]' : t.detail;
    if (t.steps && t.steps.length) d.s = t.steps.slice(0, 15).map((x) => [x.text.slice(0, 90), x.done ? 1 : 0]);
    if (t.links && t.links.length) d.l = t.links.slice(0, 5).map((l) => [l.label.slice(0, 40), l.url.slice(0, 300)]);
    return b64urlEncode(JSON.stringify(d));
  }
  function decodeMission(s) {
    try {
      const d = JSON.parse(b64urlDecode(s));
      if (!d || typeof d !== 'object') return null;
      return sanitizeTask({
        id: typeof d.i === 'string' && SAFE_ID.test(d.i) && !['__proto__', 'constructor', 'prototype'].includes(d.i) ? d.i : 'lien', title: d.t, due: d.d, time: d.h, detail: d.x,
        steps: Array.isArray(d.s) ? d.s.map((x) => ({ text: Array.isArray(x) ? x[0] : '', done: Array.isArray(x) && x[1] === 1 })) : [],
        links: Array.isArray(d.l) ? d.l.map((x) => ({ label: Array.isArray(x) ? x[0] : '', url: Array.isArray(x) ? x[1] : '' })) : [],
      });
    } catch (e) { return null; }
  }
  // Texte du rappel dans le calendrier : court, puis le détail utile, puis le lien vers la fiche
  function missionDesc(t, url) {
    const parts = [];
    const pr = stepProgress(t);
    if (pr && pr.next) parts.push(`➡ Prochaine étape : ${pr.next.text}`);
    if (t.waitingFor && t.waitingFor.who) parts.push(`⏳ En attente de ${t.waitingFor.who}`);
    if (t.detail) parts.push(t.detail.length > 900 ? t.detail.slice(0, 900).replace(/\s+\S*$/, '') + ' […]' : t.detail);
    if (pr) parts.push('Étapes :\n' + t.steps.map((x) => (x.done ? '☑ ' : '☐ ') + x.text).join('\n'));
    if (t.links && t.links.length) parts.push('Liens :\n' + t.links.map((l) => `${l.label} : ${l.url}`).join('\n'));
    if (url) parts.push(`Ouvrir la fiche : ${url}`);
    return parts.join('\n\n');
  }
  // Ajoute la fiche (détail + lien) aux événements calendrier qui concernent une tâche
  function withMission(events, tasks, base) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return events.map((e) => {
      const t = e.taskId && byId.get(e.taskId);
      if (!t) return e;
      const url = base ? `${base}#m=${encodeMission(t)}` : null;
      const extra = missionDesc(t, url);
      const rich = t.detail || (t.steps && t.steps.length) || (t.links && t.links.length);
      return { ...e, desc: [extra, rich ? '' : e.desc].filter(Boolean).join('\n\n'), url: url || e.url };
    });
  }
  // Rappel répété (chaque jour / chaque semaine) jusqu'à l'échéance, sans dupliquer la tâche
  function reminderEvent(t, now) {
    if (!t.reminderFreq || t.reminderFreq === 'once' || t.done) return null;
    const [h, mi] = (t.reminderTime || '09:00').split(':').map(Number);
    const first = startOfDay(now || new Date());
    if (t.start && fromYmd(t.start) > first) first.setTime(fromYmd(t.start).getTime());
    first.setHours(h, mi, 0, 0);
    if ((now || new Date()) > first) first.setDate(first.getDate() + 1);
    const until = t.due ? fromYmd(t.due) : null;
    if (until && first > new Date(until.getTime() + 86399000)) return null;
    let rrule = t.reminderFreq === 'week' ? 'FREQ=WEEKLY' : 'FREQ=DAILY';
    rrule += until ? `;UNTIL=${icsDate(until)}T235959` : ';COUNT=30';
    return { uid: t.id + '-rappel', taskId: t.id, title: '🔔 ' + t.title, desc: '', start: first, durationMin: 10, allDay: false, alarms: [0], rrule };
  }
  const num = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
  const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
  const HEX = /^#[0-9a-fA-F]{6}$/;
  function sanitizeTask(t) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    const id = typeof t.id === 'string' && SAFE_ID.test(t.id) && t.id !== '__proto__' && t.id !== 'constructor' && t.id !== 'prototype' ? t.id : null;
    if (!id) return null;
    const out = Object.create(null);
    out.id = id;
    // Titre court + détail (les longs titres écrits ailleurs sont découpés, rien n'est perdu)
    let title = str(t.title, 60000);
    let detail = str(t.detail, 20000).replace(/\r/g, '');
    if (title.length > TITLE_MAX || /\n/.test(title)) {
      const sp = splitTitle(title);
      title = sp.title;
      if (sp.rest) detail = (sp.rest + (detail ? '\n\n' + detail : '')).slice(0, 20000);
    }
    out.title = title.slice(0, 300);
    out.raw = str(t.raw, 1000);
    if (detail.trim()) out.detail = detail.trim();
    if (Array.isArray(t.steps)) {
      const ids = new Set();
      const steps = t.steps.slice(0, 40).map((x) => {
        const o = typeof x === 'string' ? { text: x } : (x && typeof x === 'object' ? x : null);
        if (!o) return null;
        const text = str(o.text, 200).trim();
        if (!text) return null;
        let sid = typeof o.id === 'string' && SAFE_ID.test(o.id) && !ids.has(o.id) ? o.id : stepId();
        while (ids.has(sid)) sid = stepId();
        ids.add(sid);
        return { id: sid, text, done: o.done === true };
      }).filter(Boolean);
      if (steps.length) out.steps = steps;
    }
    if (Array.isArray(t.links)) {
      const links = t.links.slice(0, 20).map((x) => {
        const o = typeof x === 'string' ? { url: x } : (x && typeof x === 'object' ? x : null);
        if (!o) return null;
        const url = str(o.url, 2000).trim();
        if (!/^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+|tel:\+?[0-9 .()-]+)$/i.test(url)) return null;
        return { label: str(o.label, 80).trim() || url.replace(/^(https?:\/\/|mailto:|tel:)/i, '').replace(/^www\./, '').split(/[/?#]/)[0].slice(0, 60), url };
      }).filter(Boolean);
      if (links.length) out.links = links;
    }
    const person = str(t.person, 60).trim();
    if (person) out.person = person;
    const w = t.waitingFor;
    if (w && (typeof w === 'string' || typeof w === 'object') && !Array.isArray(w)) {
      const who = str(typeof w === 'string' ? w : w.who, 60).trim();
      if (who) {
        const D = /^\d{4}-\d{2}-\d{2}$/;
        out.waitingFor = { who, since: typeof w.since === 'string' && D.test(w.since) ? w.since : null, followUp: typeof w.followUp === 'string' && D.test(w.followUp) ? w.followUp : null };
      }
    }
    if (['day', 'week', 'once'].includes(t.reminderFreq)) out.reminderFreq = t.reminderFreq;
    if (typeof t.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.reminderTime)) out.reminderTime = t.reminderTime;
    if (t.pinned === true) out.pinned = true;
    out.createdAt = num(t.createdAt, 0, 9e15, 0);
    out.updatedAt = num(t.updatedAt, 0, 9e15, 0);
    out.done = t.done === true;
    out.doneAt = t.done === true ? num(t.doneAt, 0, 9e15, null) : null;
    out.deleted = t.deleted === true;
    out.due = typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : null;
    out.time = typeof t.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? t.time : null;
    out.durationMin = Math.round(num(t.durationMin, 1, 1440, 30));
    out.domainId = typeof t.domainId === 'string' && SAFE_ID.test(t.domainId) ? t.domainId : 'autre';
    out.impBonus = num(t.impBonus, -100, 100, 0);
    out.urgBonus = num(t.urgBonus, -100, 100, 0);
    if (typeof t.impOverride === 'number') out.impOverride = num(t.impOverride, 0, 100, 50);
    out.delegate = t.delegate === true;
    out.manualQuadrant = [1, 2, 3, 4].includes(t.manualQuadrant) ? t.manualQuadrant : null;
    out.source = t.source === 'ia' ? 'ia' : 'regles';
    out.snoozes = Math.round(num(t.snoozes, 0, 999, 0));
    out.spawnedNext = t.spawnedNext === true;
    out.start = typeof t.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.start) ? t.start : null;
    out.kind = t.kind === 'periode' ? 'periode' : 'tache';
    if (out.kind === 'periode' && !out.due) out.kind = 'tache';
    if (out.start && out.due && out.start > out.due) out.start = null;
    const pl = str(t.place, 80).trim();
    out.place = pl || null;
    out.spawnedId = typeof t.spawnedId === 'string' && SAFE_ID.test(t.spawnedId) ? t.spawnedId : null;
    const r = t.recur;
    if (r && typeof r === 'object') {
      if (r.freq === 'day') out.recur = { freq: 'day' };
      else if (r.freq === 'week') out.recur = { freq: 'week', wd: Number.isInteger(r.wd) && r.wd >= 0 && r.wd <= 6 ? r.wd : null };
      else if (r.freq === 'month') out.recur = { freq: 'month', md: Number.isInteger(r.md) && r.md >= 1 && r.md <= 31 ? r.md : null };
      else out.recur = null;
    } else out.recur = null;
    if (!out.title && !out.deleted) out.title = splitTitle(out.raw).title.slice(0, 300) || 'Tâche';
    return Object.assign({}, out); // objet normal, sans prototype piégé
  }
  function sanitizeDomain(d, i) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const id = typeof d.id === 'string' && SAFE_ID.test(d.id) && d.id !== 'autre' ? d.id : null;
    if (!id) return null;
    const keywords = Array.isArray(d.keywords) ? d.keywords.filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim().slice(0, 40)).slice(0, 60) : [];
    return { id, name: str(d.name, 40).trim() || `Domaine ${i + 1}`, weight: Math.round(num(typeof d.weight === 'string' ? Number(d.weight) : d.weight, 0, 100, 50)), color: typeof d.color === 'string' && HEX.test(d.color) ? d.color : '#94a3b8', keywords };
  }
  // Lieux personnels (maison, école, travail…) et réglages des trajets
  function sanitizePlace(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const id = typeof p.id === 'string' && SAFE_ID.test(p.id) && !['__proto__', 'constructor', 'prototype'].includes(p.id) ? p.id : null;
    if (!id) return null;
    const out = { id, name: str(p.name, 30).trim() || 'Lieu' };
    out.aliases = Array.isArray(p.aliases) ? p.aliases.filter((a) => typeof a === 'string' && a.trim()).map((a) => a.trim().slice(0, 30)).slice(0, 10) : [];
    if (typeof p.lat === 'number' && typeof p.lon === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) {
      out.lat = Math.round(p.lat * 1e5) / 1e5; out.lon = Math.round(p.lon * 1e5) / 1e5;
      out.label = str(p.label, 60).trim();
    }
    return out;
  }
  function sanitizePlan(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
    return {
      mode: ['transports', 'voiture', 'velo', 'pied'].includes(c.mode) ? c.mode : 'transports',
      dayStart: typeof c.dayStart === 'string' && HM.test(c.dayStart) ? c.dayStart : '08:00',
      dayEnd: typeof c.dayEnd === 'string' && HM.test(c.dayEnd) ? c.dayEnd : '21:00',
      returnHome: c.returnHome !== false,
    };
  }
  function sanitizeState(s) {
    const src = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
    const seen = new Set();
    const tasks = (Array.isArray(src.tasks) ? src.tasks : []).slice(0, 20000).map(sanitizeTask).filter((t) => t && !seen.has(t.id) && seen.add(t.id));
    let domains = src.profile && Array.isArray(src.profile.domains) ? src.profile.domains.slice(0, 30).map(sanitizeDomain).filter(Boolean) : [];
    const ids = new Set(); domains = domains.filter((d) => !ids.has(d.id) && ids.add(d.id));
    if (!domains.length) domains = JSON.parse(JSON.stringify(DEFAULT_DOMAINS));
    const pids = new Set();
    const places = src.profile && Array.isArray(src.profile.places) ? src.profile.places.slice(0, 20).map(sanitizePlace).filter((p) => p && !pids.has(p.id) && pids.add(p.id)) : [];
    const tids = new Set();
    const templates = src.profile && Array.isArray(src.profile.templates) ? src.profile.templates.slice(0, 60).map(sanitizeTemplate).filter((m) => m && !tids.has(m.id) && tids.add(m.id)) : [];
    const profile = { domains, places };
    if (templates.length) profile.templates = templates;
    const plan = sanitizePlan(src.profile && src.profile.plan);
    if (plan) profile.plan = plan;
    return { version: 1, tasks, profile, settingsUpdatedAt: num(src.settingsUpdatedAt, 0, Date.now() + 86400000, 0) };
  }

  // ---------- À trancher : les tâches qui traînent ----------
  function needsDecision(tasks, profile, now) {
    now = now || new Date();
    const out = [];
    for (const t of tasks) {
      if (t.done || t.deleted || t.recur || isPeriod(t) || notStarted(t, now)) continue;
      const d = daysLeft(t, now);
      const age = t.createdAt ? (now.getTime() - t.createdAt) / 86400000 : 0;
      const idle = t.updatedAt ? (now.getTime() - t.updatedAt) / 86400000 : 0;
      let why = null;
      if ((t.snoozes || 0) >= 3) why = `reportée ${t.snoozes} fois`;
      else if (d !== null && d <= -7) why = `en retard de ${-d} jours`;
      else if (d === null && age >= 21 && idle >= 21) why = `sans date depuis ${Math.round(age)} jours`;
      if (why) out.push({ task: t, why });
    }
    return out.sort((a, b) => score(b.task, profile, now) - score(a.task, profile, now));
  }

  // ---------- Reporter en un geste ----------
  // kind : 'demain' | 'weekend' | 'semaine' | 'sansdate' -> 'YYYY-MM-DD' ou null
  function snoozeDate(kind, now) {
    const today = startOfDay(now || new Date());
    const wd = today.getDay();
    if (kind === 'demain') return ymd(addDays(today, 1));
    if (kind === 'weekend') return ymd(addDays(today, wd === 6 ? 7 : (6 - wd + 7) % 7 || 7)); // samedi qui vient
    if (kind === 'semaine') return ymd(addDays(today, ((1 - wd + 7) % 7) || 7)); // lundi qui vient
    return null;
  }

  // ---------- Apprendre de tes corrections ----------
  // Quand tu changes le domaine d'une tâche, propose un mot de l'intitulé à ajouter aux mots-clés.
  const STOP = new Set(('le la les un une des du de d l a au aux et ou en pour par sur avec sans dans chez ce cet cette ces mon ma mes ton ta tes son sa ses notre votre leur leurs je tu il elle on nous vous ils elles me te se y ne pas plus faire fais fait aller voir avoir etre dois doit falloir faut truc chose machin '
    + 'demain aujourd hui soir matin midi semaine mois week end lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre urgent important vite '
    + 'appeler envoyer repondre payer valider signer relancer imprimer reserver commander confirmer acheter verifier preparer organiser finir terminer commencer reviser rediger ecrire lire regarder penser demander prendre mettre donner rendre').split(' '));
  function suggestKeyword(raw, domains) {
    const known = new Set();
    (domains || []).forEach((d) => (d.keywords || []).forEach((k) => known.add(norm(String(k).replace(/^=/, '')))));
    const words = String(raw || '').split(/[^A-Za-zÀ-ÿ'-]+/).map((w) => w.replace(/^[ld]'/i, '')).filter(Boolean);
    const ok = (w) => { const n = norm(w); return n.length >= 3 && !STOP.has(n) && !known.has(n) && !/^\d/.test(n); };
    // 1) un nom propre (majuscule hors début de phrase) : "Karim", "Scoping"
    const proper = words.slice(1).find((w) => /^[A-ZÀ-Ý]/.test(w) && ok(w));
    if (proper) return norm(proper);
    // 2) sinon le mot le plus long et le plus parlant
    const cands = words.filter((w) => ok(w) && norm(w).length >= 4).sort((a, b) => b.length - a.length);
    return cands.length ? norm(cands[0]) : null;
  }

  // ---------- Bilan des 7 derniers jours ----------
  function weekStats(tasks, profile, now) {
    now = now || new Date();
    const since = now.getTime() - 7 * 86400000;
    const done = tasks.filter((t) => t.done && !t.deleted && (t.doneAt || 0) >= since);
    const byDomain = {};
    for (const t of done) {
      const d = getDomain(t, profile);
      byDomain[d.id] = byDomain[d.id] || { name: d.name, color: d.color, count: 0, minutes: 0 };
      byDomain[d.id].count++; byDomain[d.id].minutes += t.durationMin || 0;
    }
    const act = tasks.filter((t) => isActionable(t, now));
    return {
      doneCount: done.length,
      doneMinutes: done.reduce((s, t) => s + (t.durationMin || 0), 0),
      byDomain: Object.values(byDomain).sort((a, b) => b.minutes - a.minutes),
      overdue: act.filter((t) => { const d = daysLeft(t, now); return d !== null && d < 0; }).length,
      importantDone: done.filter((t) => { const q = quadrant(t, profile, now); return q <= 2; }).length,
      added: tasks.filter((t) => !t.deleted && (t.createdAt || 0) >= since).length,
    };
  }

  // ---------- Bilan de la semaine : ce qui est fait, ce qui a glissé, ce qui arrive ----------
  const weekKey = (d) => { const m = startOfDay(addDays(d, -((d.getDay() + 6) % 7))); return ymd(m); }; // lundi de la semaine
  function weekReview(tasks, profile, now, capacity) {
    now = now || new Date();
    capacity = capacity || 360;
    const st = weekStats(tasks, profile, now);
    const since = now.getTime() - 7 * 86400000;
    const imp = (t) => importance(t, profile);
    const done = tasks.filter((t) => t.done && !t.deleted && (t.doneAt || 0) >= since).sort((a, b) => imp(b) - imp(a));
    const live = tasks.filter((t) => !t.done && !t.deleted && !isPeriod(t));
    // A glissé : en retard, ou reporté au moins 2 fois
    const slipped = live.filter((t) => { const d = daysLeft(t, now); return (d !== null && d < 0 && !notStarted(t, now)) || (t.snoozes || 0) >= 2; })
      .sort((a, b) => (daysLeft(a, now) ?? 99) - (daysLeft(b, now) ?? 99));
    const waiting = live.filter((t) => t.waitingFor).map((t) => ({ task: t, followUp: followUpDate(t), due: !isWaiting(t, now) }));
    // Ce qui arrive : les 7 prochains jours, avec la charge prévue
    const days = [];
    for (let i = 0; i < 7; i++) {
      const key = ymd(addDays(now, i));
      const items = live.filter((t) => t.due === key && !isWaiting(t, now));
      const load = items.reduce((s, t) => s + (t.durationMin || 30), 0);
      const periods = tasks.filter((t) => !t.deleted && isPeriod(t) && t.start && t.start <= key && t.due >= key);
      if (items.length || periods.length) days.push({ date: key, items, load, heavy: load > capacity, periods });
    }
    const top = done[0] ? done[0].title : null;
    const bits = [];
    bits.push(st.doneCount ? `${st.doneCount} tâche${st.doneCount > 1 ? 's' : ''} faite${st.doneCount > 1 ? 's' : ''} en 7 jours${st.byDomain[0] ? `, surtout en ${st.byDomain[0].name}` : ''}` : 'Aucune tâche cochée ces 7 derniers jours');
    if (slipped.length) bits.push(`${slipped.length} chose${slipped.length > 1 ? 's ont' : ' a'} glissé`);
    const heavy = days.filter((d) => d.heavy);
    if (heavy.length) bits.push(`${heavy.map((d) => fmtDay(d.date, true).split(' ')[0]).join(' et ')} ${heavy.length > 1 ? 'seront chargés' : 'sera chargé'}`);
    const dueNext = days.reduce((s, d) => s + d.items.length, 0);
    if (dueNext) bits.push(`${dueNext} échéance${dueNext > 1 ? 's' : ''} dans les 7 jours`);
    return { week: weekKey(now), stats: st, done, top, slipped, waiting, days, summary: bits.join(' · ') + '.' };
  }
  // Texte du bilan, à copier (pour un assistant, un carnet…)
  function reviewText(r) {
    const L = [`Bilan de la semaine (${fmtDay(r.week, true)})`, r.summary, ''];
    if (r.done.length) L.push('Fait :', ...r.done.slice(0, 15).map((t) => `- ${t.title}`), '');
    if (r.slipped.length) L.push('A glissé :', ...r.slipped.map((t) => `- ${t.title}${t.due ? ` (échéance ${fmtDay(t.due)})` : ''}${(t.snoozes || 0) >= 2 ? ` (reportée ${t.snoozes} fois)` : ''}`), '');
    if (r.waiting.length) L.push('En attente :', ...r.waiting.map((w) => `- ${w.task.title} : ${w.task.waitingFor.who}, relance ${fmtDay(w.followUp)}`), '');
    if (r.days.length) L.push('À venir :', ...r.days.map((d) => `- ${fmtDay(d.date, true)}${d.heavy ? ' (chargé)' : ''} : ${[...d.periods.map((p) => p.title), ...d.items.map((t) => t.title)].join(', ')}`));
    return L.join('\n').trim();
  }
  // Boîte de réception (raccourci Siri, PC…) : les issues ouvertes du dépôt de synchro deviennent des tâches
  function inboxLines(issues) {
    if (!Array.isArray(issues)) return [];
    return issues.filter((i) => i && typeof i === 'object' && !i.pull_request && Number.isInteger(i.number) && typeof i.title === 'string' && i.title.trim())
      .slice(0, 30)
      .map((i) => {
        const title = i.title.replace(/\s+/g, ' ').trim().slice(0, 300);
        const body = typeof i.body === 'string' ? i.body.replace(/\r/g, '').trim().slice(0, 4000) : '';
        return { number: i.number, id: 'inbox-' + i.number, title, body };
      });
  }

  // ---------- Briefing vocal (texte à lire à voix haute) ----------
  function briefingText(tasks, profile, now) {
    now = now || new Date();
    const h = now.getHours();
    const hello = h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
    const act = tasks.filter((t) => isActionable(t, now));
    const periods = tasks.filter((t) => !t.deleted && isPeriod(t));
    const startSoon = periods.filter((t) => t.start === ymd(now) || t.start === ymd(addDays(now, 1)));
    const endSoon = periods.filter((t) => t.due === ymd(now) || t.due === ymd(addDays(now, 1)));
    const periodLines = [
      ...startSoon.map((t) => `${t.title} commence ${t.start === ymd(now) ? "aujourd'hui" : 'demain'}.`),
      ...endSoon.map((t) => `${t.title} se termine ${t.due === ymd(now) ? "aujourd'hui" : 'demain'}.`),
    ];
    if (!act.length) return `${hello}. ${periodLines.join(' ')} Ta liste est vide. Profite, ou vide ta tête si quelque chose arrive.`.replace(/\s+/g, ' ');
    const late = act.filter((t) => { const d = daysLeft(t, now); return d !== null && d < 0; });
    const today = act.filter((t) => t.due === ymd(now) && t.time).sort((a, b) => a.time.localeCompare(b.time));
    const plan = dayPlan(tasks, profile, now, 6);
    const parts = [`${hello}.`];
    if (late.length) parts.push(`${late.length} tâche${late.length > 1 ? 's sont' : ' est'} en retard.`);
    parts.push(...periodLines);
    const soon = act.filter((t) => { const d = daysLeft(t, now); return d !== null && d >= 1 && d <= 3; });
    if (soon.length) parts.push(`Échéances proches : ${soon.slice(0, 3).map((t) => `${t.title}, ${daysLeft(t, now) === 1 ? 'demain' : 'dans ' + daysLeft(t, now) + ' jours'}`).join(' ; ')}.`);
    if (today.length) parts.push('Rendez-vous du jour : ' + today.map((t) => `${t.title} à ${t.time.replace(':00', ' heures').replace(':', ' heures ')}`).join(', puis ') + '.');
    if (plan.length) {
      parts.push(`Ta priorité : ${plan[0].task.title}.`);
      const next = plan.slice(1).filter((r) => !r.task.time).slice(0, 3);
      if (next.length) parts.push('Ensuite : ' + next.map((r) => r.task.title).join(', puis ') + '.');
      const total = plan.reduce((s, r) => s + (r.task.durationMin || 0), 0);
      const hh = Math.floor(total / 60), mm = total % 60;
      const spoken = hh ? `${hh} heure${hh > 1 ? 's' : ''}${mm ? ' ' + mm : ''}` : `${mm} minutes`;
      parts.push(`Le plan du jour représente environ ${spoken}.`);
    }
    return parts.join(' ');
  }

  const Core = {
    parseRange, isPeriod, notStarted, periodStatus, isActionable, deadlineInfo, agendaGroups, upcoming, allDeadlineEvents, periodToEvents, fmtDay, leadDays,
    snoozeDate, suggestKeyword, weekStats, briefingText, sanitizeState, sanitizeTask, sanitizePlace, sanitizePlan, splitTitle, startOfDay, weekReview, reviewText, inboxLines, weekKey, missionTemplate, aiDevelopPrompt, applyAiDevelop, historyGroups, templatesFor, findTemplate, sanitizeTemplate, BUILTIN_TEMPLATES, makeSteps, followUpDate, isWaiting, searchText, stepProgress, encodeMission, decodeMission, missionDesc, withMission, reminderEvent, TITLE_MAX, cleanTitle, autoEnergy, needsDecision, levelOf, LEVELS,
    norm, splitDump, parseWhen, timeRange, parseDuration, detectDomain, analyze,
    urgency, importance, quadrant, score, explain, daysLeft, getDomain, fmtDur,
    nextAction, dayPlan, isFutureAppointment, URGENT_AT, parseRecurrence, nextOccurrence, hasDateCue, buildICS, taskToEvent, planToEvents, mergeStates,
    DEFAULT_DOMAINS, DEFAULT_DOMAIN_FALLBACK, QUADRANTS, ymd, fromYmd, addDays, uid,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
