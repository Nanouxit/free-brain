/* Agenda Cerveau Libre — moteur de tri (aucune dépendance, aucun serveur).
 * Fonctionne dans le navigateur (window.Core) et dans Node (module.exports) pour les tests.
 */
(function (root) {
  'use strict';

  // ---------- Utilitaires ----------
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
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
  const DEFAULT_DOMAIN_FALLBACK = { id: 'autre', name: 'Autre', weight: 45, color: '#94a3b8', keywords: [] };

  const IMPORTANT_KW = ['important', 'crucial', 'essentiel', 'obligatoire', 'imperatif', 'indispensable', 'prioritaire', 'priorite', 'deadline', 'date limite', 'echeance', 'examen', 'partiel', 'entretien', 'amende', 'penalite', 'majoration', 'relance', 'mise en demeure', 'dernier delai', 'rendu', 'soutenance'];
  const LOW_KW = ['peut-etre', 'peut etre', 'un jour', 'idee', "si j'ai le temps", 'si jai le temps', 'eventuellement', 'pour le fun', 'a la limite', 'bof', 'quand j\'aurai le temps', 'pas presse', 'pas urgent'];
  const URGENT_KW = ['urgent', 'urgence', 'asap', 'au plus vite', 'vite', 'tout de suite', 'immediatement', 'maintenant', 'en retard', 'dernier delai', 'aujourd\'hui', 'aujourdhui', 'ce soir'];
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
      if (!m[3] && d < today) d = new Date(y + 1, +m[2] - 1, +m[1]);
      due = d;
    }
    else if ((m = t.match(/\b(1er|\d{1,2}) (janvier|janv|jan|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|sep|octobre|oct|novembre|nov|decembre|dec)\.?\b(?: (\d{4}))?/))) {
      const day = m[1] === '1er' ? 1 : +m[1];
      const mon = MONTHS[m[2]];
      let y = m[3] ? +m[3] : today.getFullYear();
      let d = new Date(y, mon - 1, day);
      if (!m[3] && d < today) d = new Date(y + 1, mon - 1, day);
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
    const re = /\b([01]?\d|2[0-3]) ?(h|:)([0-5]\d)?(?![0-9])/g;
    while ((m = re.exec(t))) {
      const before = t.slice(0, m.index);
      if (/(pendant|duree|environ|en|~|\()\s*$/.test(before)) continue;
      const h = +m[1];
      const hasMin = !!m[3];
      if (m[2] === ':' && !hasMin) continue;
      if (m[2] === ':' || TIME_PREFIX.test(before) || (hasMin && h >= 7)) {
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

  // ---------- Analyse d'une ligne -> tâche ----------
  function analyze(raw, profile, now) {
    now = now || new Date();
    const domains = (profile && profile.domains) || DEFAULT_DOMAINS;
    const t = ' ' + norm(raw) + ' ';
    const when = parseWhen(raw, now);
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

    const title = String(raw).replace(/\s*!{2,}\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const task = {
      id: uid(),
      title: title.charAt(0).toUpperCase() + title.slice(1),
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
      manualQuadrant: null,
      source: 'regles',
    };
    return task;
  }

  // ---------- Scores (recalculés à chaque affichage : l'urgence monte toute seule) ----------
  function daysLeft(task, now) {
    if (!task.due) return null;
    const ms = fromYmd(task.due) - startOfDay(now || new Date());
    return Math.round(ms / 86400000);
  }
  function urgency(task, now) {
    const d = daysLeft(task, now);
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
    return 0.55 * importance(task, profile) + 0.45 * urgency(task, now);
  }

  // Explication lisible du classement
  function explain(task, profile, now) {
    const parts = [];
    const d = daysLeft(task, now);
    if (d !== null) parts.push(d < 0 ? `en retard de ${-d} j` : d === 0 ? "échéance aujourd'hui" : d === 1 ? 'échéance demain' : `échéance dans ${d} j`);
    else parts.push('pas de date');
    if ((task.urgBonus || 0) > 0) parts.push('signalé urgent');
    const dom = getDomain(task, profile);
    parts.push(`${dom.name} (poids ${dom.weight})`);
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

  // Rendez-vous à heure fixe pas encore commencé : ce n'est pas "la prochaine chose à faire"
  function isFutureAppointment(task, now) {
    if (!task.time || !task.due) return false;
    const [h, mi] = task.time.split(':').map(Number);
    const d = fromYmd(task.due); d.setHours(h, mi, 0, 0);
    return d.getTime() > now.getTime();
  }

  // ---------- "Que faire maintenant ?" ----------
  // avail : minutes disponibles ; energy : 'basse' | 'normale' | 'haute'
  function nextAction(tasks, profile, opts, now) {
    now = now || new Date();
    const avail = (opts && opts.avail) || 60;
    const energy = (opts && opts.energy) || 'normale';
    const active = tasks.filter((x) => !x.done && !x.deleted && !isFutureAppointment(x, now));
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
      return { task: x, s, q };
    }).sort((a, b) => b.s - a.s);
    return ranked[0];
  }

  // ---------- Plan du jour (méthode Ivy Lee : 6 tâches max, la "grenouille" d'abord) ----------
  function dayPlan(tasks, profile, now, max) {
    now = now || new Date();
    max = max || 6;
    const active = tasks.filter((x) => !x.done && !x.deleted && !(x.time && x.due && x.due !== ymd(now)));
    const ranked = active
      .map((x) => ({ task: x, q: quadrant(x, profile, now), s: score(x, profile, now) }))
      .filter((r) => r.q !== 4)
      .sort((a, b) => b.s - a.s);
    // Q1 d'abord, puis 2 tâches de fond (Q2), 2 expéditions (Q3), puis le reste
    const q1 = ranked.filter((r) => r.q === 1), q2 = ranked.filter((r) => r.q === 2), q3 = ranked.filter((r) => r.q === 3);
    let plan = [...q1, ...q2.slice(0, 2), ...q3.slice(0, 2), ...q2.slice(2), ...q3.slice(2)].slice(0, max);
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
        lines.push(`DTSTART;VALUE=DATE:${icsDate(e.start)}`, `DTEND;VALUE=DATE:${icsDate(addDays(e.start, 1))}`);
      } else {
        const end = new Date(e.start.getTime() + (e.durationMin || 30) * 60000);
        lines.push(`DTSTART:${icsLocal(e.start)}`, `DTEND:${icsLocal(end)}`);
      }
      lines.push(`SUMMARY:${icsEscape(e.title)}`);
      if (e.desc) lines.push(`DESCRIPTION:${icsEscape(e.desc)}`);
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
    const desc = `Quadrant : ${QUADRANTS[q].name}\n${explain(task, profile, now)}`;
    if (task.due && task.time) {
      const [h, mi] = task.time.split(':').map(Number);
      const d = fromYmd(task.due); d.setHours(h, mi, 0, 0);
      return { uid: task.id, title: task.title, desc, start: d, durationMin: task.durationMin, allDay: false, alarms: q <= 2 ? [60, 10] : [15] };
    }
    const day = task.due ? fromYmd(task.due) : startOfDay(now || new Date());
    // journée entière : rappel la veille à 18 h (si important) et le jour même à 9 h
    const alarms = q <= 2 ? [360, -540] : [-540];
    return { uid: task.id, title: task.title, desc, start: day, allDay: true, alarms };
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
      evs.push({ uid: t.id + '-bloc-' + ymd(cur), title: (r.frog ? '🐸 ' : '') + t.title, desc: 'Bloc planifié par Agenda Cerveau Libre', start: new Date(cur), durationMin: t.durationMin, allDay: false, alarms: [0] });
      cur = new Date(cur.getTime() + (t.durationMin + breakMin) * 60000);
    }
    return evs;
  }

  // ---------- Fusion pour la synchronisation (dernier modifié gagne, tâche par tâche) ----------
  function mergeStates(a, b) {
    const map = new Map();
    for (const t of [...(a.tasks || []), ...(b.tasks || [])]) {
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
    const act = tasks.filter((t) => !t.done && !t.deleted);
    return {
      doneCount: done.length,
      doneMinutes: done.reduce((s, t) => s + (t.durationMin || 0), 0),
      byDomain: Object.values(byDomain).sort((a, b) => b.minutes - a.minutes),
      overdue: act.filter((t) => { const d = daysLeft(t, now); return d !== null && d < 0; }).length,
      importantDone: done.filter((t) => { const q = quadrant(t, profile, now); return q <= 2; }).length,
      added: tasks.filter((t) => !t.deleted && (t.createdAt || 0) >= since).length,
    };
  }

  // ---------- Briefing vocal (texte à lire à voix haute) ----------
  function briefingText(tasks, profile, now) {
    now = now || new Date();
    const h = now.getHours();
    const hello = h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
    const act = tasks.filter((t) => !t.done && !t.deleted);
    if (!act.length) return `${hello}. Ta liste est vide. Profite, ou vide ta tête si quelque chose arrive.`;
    const late = act.filter((t) => { const d = daysLeft(t, now); return d !== null && d < 0; });
    const today = act.filter((t) => t.due === ymd(now) && t.time).sort((a, b) => a.time.localeCompare(b.time));
    const plan = dayPlan(tasks, profile, now, 6);
    const parts = [`${hello}.`];
    if (late.length) parts.push(`${late.length} tâche${late.length > 1 ? 's sont' : ' est'} en retard.`);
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
    snoozeDate, suggestKeyword, weekStats, briefingText,
    norm, splitDump, parseWhen, parseDuration, detectDomain, analyze,
    urgency, importance, quadrant, score, explain, daysLeft, getDomain, fmtDur,
    nextAction, dayPlan, isFutureAppointment, URGENT_AT, parseRecurrence, nextOccurrence, hasDateCue, buildICS, taskToEvent, planToEvents, mergeStates,
    DEFAULT_DOMAINS, DEFAULT_DOMAIN_FALLBACK, QUADRANTS, ymd, fromYmd, addDays, uid,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
