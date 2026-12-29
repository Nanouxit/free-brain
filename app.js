/* Cerveau Libre — interface. Tout est stocké sur l'appareil (localStorage) ;
 * synchronisation optionnelle via un fichier dans TON dépôt GitHub privé. */
(function () {
  'use strict';
  // Modules : Core (moteur), Planner (journée), UI (interface), Store (données de l'appareil), GitHub (synchro)
  const C = window.Core;
  const P = window.Planner;
  const { $, $$, esc } = window.UI;
  const UI = window.UI;

  const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

  // ---------- Stockage (Store) ----------
  const { KEY, LKEY } = window.Store;
  const lsGet = window.Store.get;
  function lsSet(k, v) { const ok = window.Store.set(k, v); if (!ok) toast("Impossible d'enregistrer sur cet appareil : espace plein ?"); return ok; }

  // Tout ce qui est relu est filtré (données abîmées ou piégées) : l'app démarre toujours
  let state = C.sanitizeState(lsGet(KEY, null));
  let local = Object.assign({ avail: 60, energy: 'normale', sync: {}, ai: { on: false, key: '', model: '' } }, lsGet(LKEY, null) || {});
  if (!local.sync || typeof local.sync !== 'object') local.sync = {};
  ['owner', 'repo', 'token'].forEach((k) => { if (typeof local.sync[k] !== 'string') delete local.sync[k]; });
  if (![15, 30, 60, 120].includes(local.avail)) local.avail = 60;
  if (!local.energyAuto) { local.energy = 'auto'; local.energyAuto = true; } // une fois : passage en énergie automatique
  if (!['auto', 'basse', 'normale', 'haute'].includes(local.energy)) local.energy = 'auto';
  const energyNow = () => (local.energy === 'auto' ? C.autoEnergy(new Date()) : local.energy);
  function applyTextSize() {
    document.documentElement.classList.remove('text-grand', 'text-tresgrand');
    if (local.textSize === 'grand' || local.textSize === 'tresgrand') document.documentElement.classList.add('text-' + local.textSize);
  }
  applyTextSize();
  UI.applyTheme(local.theme);
  // Temps raisonnable restant aujourd'hui (jusqu'à 22 h, 75 % du temps pour pauses et imprévus, 6 h maximum)
  function capacityNow(n) {
    const start = new Date(n); if (start.getHours() < 8) start.setHours(8, 0, 0, 0);
    const end = new Date(n); end.setHours(22, 0, 0, 0);
    return Math.min(360, Math.max(45, Math.round(Math.max(0, (end - start) / 60000) * 0.75))); // 6 h max : au-delà, ce n'est plus tenable
  }
  if (!local.ai) local.ai = { on: false, key: '', model: '' };
  if (!local.firstUse) { local.firstUse = Date.now(); try { localStorage.setItem(LKEY, JSON.stringify(local)); } catch (e) { /* rien */ } }
  // Demande au navigateur de ne jamais effacer les données de l'app (Chrome/Edge ; iPhone : app sur l'écran d'accueil)
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* facultatif */ }
  const skipped = new Set(); // "pas maintenant" (durée de la session)

  function save(opts) {
    lsSet(KEY, state);
    if (!opts || !opts.noSync) scheduleSync();
  }
  function saveLocal() { lsSet(LKEY, local); }
  const now = () => new Date();
  const active = () => state.tasks.filter((t) => !t.deleted && !t.done);
  const actionable = () => state.tasks.filter((t) => C.isActionable(t, new Date()));
  const byId = window.Store.indexer(() => state.tasks); // index : plus de parcours de la liste à chaque appel
  function touch(t) { t.updatedAt = Date.now(); }

  // ---------- Notifications et annuler ----------
  const toast = UI.toast;
  const { snapshot, restore } = window.Store;

  // ---------- Rendu d'une tâche ----------
  function dueChip(t, big) {
    if (t.done) return '';
    const di = C.deadlineInfo(t, now());
    if (!di) return '';
    const sub = C.isPeriod(t) && di.level !== 'period-now' ? '' : di.sub; // période : les dates sont déjà dans la carte
    return `<div class="due-chip lvl-${esc(di.level)}${big ? ' big' : ''}" title="${esc(di.span || di.sub || '')}"><b>${esc(di.label)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  }
  function taskHTML(t, opts) {
    const n = now();
    const dom = C.getDomain(t, state.profile);
    const pills = [];
    if (C.isPeriod(t)) {
      return `<li class="task period" data-id="${esc(t.id)}" tabindex="0">
        <span class="period-ico" aria-hidden="true">📅</span>
        <div class="t-body"><div class="t-title">${esc(t.title)}</div><div class="t-meta"><span class="pill">${esc(t.start ? C.fmtDay(t.start) + ' → ' + C.fmtDay(t.due) : 'jusqu\'au ' + C.fmtDay(t.due))}</span><span class="pill">période</span></div></div>
        ${dueChip(t)}
      </li>`;
    }
    const q = C.quadrant(t, state.profile, n);
    if (C.notStarted(t, n) && t.due) pills.push(`<span class="pill">échéance ${esc(C.fmtDay(t.due))}</span>`);
    pills.push(`<span class="pill">${esc(C.fmtDur(t.durationMin))}</span>`);
    pills.push(`<span class="pill dom" style="--dc:${esc(dom.color)}">${esc(dom.name)}</span>`);
    const pl = P.placeOf(t, state.profile);
    if (pl) pills.push(`<span class="pill place${pl.unknown ? ' unknown' : ''}" title="${pl.unknown ? 'Lieu inconnu : trajet non compté' : 'Lieu'}">📍 ${esc(pl.label)}</span>`);
    const pr = C.stepProgress(t);
    if (t.pinned) pills.unshift('<span class="pill pin" title="Épinglée : passe devant">📌 épinglée</span>');
    if (t.waitingFor) pills.unshift(`<span class="pill wait" title="En attente de quelqu'un">⏳ ${C.isWaiting(t, n) ? esc(t.waitingFor.who) : 'relancer ' + esc(t.waitingFor.who)}</span>`);
    if (pr) pills.push(`<span class="pill steps" title="Étapes faites">☑ ${pr.done}/${pr.total}</span>`);
    if (t.detail || (t.links && t.links.length)) pills.push('<span class="pill" title="Fiche détaillée">📝 fiche</span>');
    if (t.delegate) pills.push('<span class="pill">à déléguer</span>');
    if (t.recur) pills.push(`<span class="pill" title="Tâche récurrente">↻ ${t.recur.freq === 'day' ? 'chaque jour' : t.recur.freq === 'week' ? 'chaque semaine' : 'chaque mois'}</span>`);
    if (t.source === 'ia') pills.push('<span class="pill" title="Trié par l\'IA Gemini">✨ IA</span>');
    if (opts && opts.frog) pills.unshift('<span class="pill" title="La plus dure en premier (Eat the frog)">🐸 en premier</span>');
    return `<li class="task" data-id="${esc(t.id)}" tabindex="0" style="--q:${C.QUADRANTS[q].color}" ${opts && opts.drag ? 'draggable="true"' : ''}>
      <button class="check ${t.done ? 'on' : ''}" data-check="${esc(t.id)}" aria-label="${t.done ? 'Rouvrir' : 'Marquer comme fait'}">${t.done ? '✓' : ''}</button>
      <div class="t-body"><div class="t-title">${esc(t.title)}</div><div class="t-meta">${pills.join('')}</div></div>
      ${dueChip(t)}
    </li>`;
  }

  // ---------- Vues ----------
  let currentNextId = null;
  function renderNow() {
    const n = now();
    currentNextId = null;
    renderBackupBanner();
    renderReviewBanner(n);
    renderUpcoming();
    const pool = active().filter((t) => !skipped.has(t.id));
    // La prochaine action = la 1re tâche du plan du jour qui convient à ton énergie ; sinon le meilleur score.
    const energy = energyNow();
    const planFirst = C.dayPlan(pool, state.profile, n, 6, capacityNow(n)).find((r) => (energy !== 'basse' || r.task.durationMin <= 15) && !C.isFutureAppointment(r.task, n));
    const fromRoute = routeNext(n, pool);
    const best = fromRoute || planFirst || C.nextAction(pool, state.profile, { avail: local.avail, energy }, n);
    const card = $('#nextCard');
    if (!best) {
      const any = actionable().length;
      card.className = 'next-card empty';
      card.style.removeProperty('--q');
      card.innerHTML = any
        ? `<div class="empty-state"><div class="es-ico" aria-hidden="true">🙌</div><div class="eyebrow">Rien d'autre pour l'instant</div><div class="title">Tu as tout passé.</div><div class="row"><button class="btn" id="unskip">Revoir les tâches passées</button></div></div>`
        : `<div class="empty-state"><div class="es-ico" aria-hidden="true">🌤️</div><div class="eyebrow">Tête vide</div><div class="title">Rien à faire. Profite.</div><p class="es-text">Quand quelque chose te passe par la tête, dépose-le ici : l'appli le trie, le date et te dit quand t'en occuper.</p><div class="row"><button class="btn primary lg" data-open-dump>＋ Vider ma tête</button></div></div>`;
    } else {
      const t = best.task;
      const Q = C.QUADRANTS[best.q];
      const partial = t.durationMin > local.avail ? ` — avance dessus ${C.fmtDur(local.avail)}` : '';
      card.className = 'next-card';
      card.style.setProperty('--q', Q.color);
      card.innerHTML = `${dueChip(t, true)}<div class="eyebrow">Ta prochaine action · ${esc(Q.short)}</div>
        <div class="title" data-edit="${esc(t.id)}" title="Ouvrir la fiche">${esc(t.title)}${esc(partial)}</div>
        ${(() => { const pr = C.stepProgress(t); return pr && pr.next ? `<div class="next-step"><span>➡ <b>Étape ${pr.done + 1}/${pr.total} :</b> ${esc(pr.next.text)}</span><button class="btn ghost" data-step-next="${esc(t.id)}" title="Cocher cette étape">✓ Étape faite</button></div>` : ''; })()}
        ${t.waitingFor && !C.isWaiting(t, n) ? `<div class="next-step"><span>⏳ <b>Relance ${esc(t.waitingFor.who)}</b> : pas de nouvelles depuis le ${esc(C.fmtDay(t.waitingFor.since || C.ymd(new Date(t.createdAt || Date.now())), false))}</span></div>` : ''}
        <div class="why">${best.routeWhy ? `<b>${esc(best.routeWhy)}</b> · ` : ''}${esc(C.explain(t, state.profile, n))}</div>
        <div class="actions grid-actions">
          <button class="btn primary" data-focus="${esc(t.id)}" title="Raccourci : F">▶ Focus</button>
          <button class="btn ok" data-done-next="${esc(t.id)}">C'est fait ✓</button>
          <button class="btn ghost" data-skip="${esc(t.id)}">Pas maintenant</button>
          <button class="btn ghost" data-snooze-next="${esc(t.id)}">Demain →</button>
        </div>`;
      currentNextId = t.id;
    }
    $$('[data-avail]').forEach((b) => b.classList.toggle('on', +b.dataset.avail === local.avail));
    $$('[data-energy]').forEach((b) => {
      b.classList.toggle('on', b.dataset.energy === local.energy);
      if (b.dataset.energy === 'auto') b.textContent = local.energy === 'auto' ? `Auto · ${energy}` : 'Auto';
    });

    renderTriage();
    // Le soir (21 h – 6 h), on montre directement le plan de demain, sans limite de temps
    const lateMode = n.getHours() >= 21 || n.getHours() < 6;
    const cap = lateMode ? null : capacityNow(n);
    $('#planTitle').textContent = lateMode ? 'Plan de demain' : 'Plan du jour';
    const plan = C.dayPlan(state.tasks, state.profile, n, 6, cap);
    const full = C.dayPlan(state.tasks, state.profile, n, 6);
    const total = plan.reduce((s, r) => s + (r.task.durationMin || 0), 0);
    const later = full.length - plan.length;
    $('#planInfo').textContent = plan.length
      ? `≈ ${C.fmtDur(total)}${lateMode ? ' · il est tard, repose-toi' : later > 0 ? ` · journée pleine, ${later} tâche${later > 1 ? 's' : ''} pour demain` : ' · tient dans ta journée'} · la plus dure d'abord`
      : '6 tâches max · la plus dure d\'abord';
    const hasRoute = renderRoute(n);
    $('#plan').hidden = hasRoute;
    $('#plan').innerHTML = plan.length ? plan.map((r) => taskHTML(r.task, { frog: r.frog })).join('') : emptyHTML('✨', 'Plan libre', state.tasks.some((t) => !t.done && !t.deleted) ? 'Rien d\'urgent ni d\'important aujourd\'hui. Bien joué.' : 'Ton plan du jour se remplira tout seul dès que tu auras déposé quelques tâches.');
    $('#planToCal').hidden = !plan.length || hasRoute;

    const planIds = new Set(plan.map((r) => r.task.id));
    const quick = actionable().filter((t) => t.durationMin <= 10 && !planIds.has(t.id) && C.quadrant(t, state.profile, n) !== 4)
      .sort((a, b) => C.score(b, state.profile, n) - C.score(a, state.profile, n)).slice(0, 5);
    $('#quick').innerHTML = quick.map((t) => taskHTML(t)).join('');
    $('#quickHead').hidden = !quick.length;
  }

  function renderUpcoming() {
    const n = now();
    const list = C.upcoming(state.tasks, n, 8);
    const el = $('#upcoming');
    $('#upcomingHead').hidden = !list.length;
    el.innerHTML = list.map((t) => {
      const di = C.deadlineInfo(t, n) || { level: 'later', label: '', sub: '' };
      return `<button class="up-item lvl-${esc(di.level)}" data-edit="${esc(t.id)}">
        <b class="up-when">${esc(di.label)}</b>
        <span class="up-title">${C.isPeriod(t) ? '📅 ' : ''}${esc(t.title)}</span>
        <span class="up-sub">${esc(C.isPeriod(t) ? di.span : di.sub)}</span>
      </button>`;
    }).join('');
  }

  function renderMatrix() {
    const n = now();
    const groups = { 1: [], 2: [], 3: [], 4: [] };
    for (const t of actionable()) groups[C.quadrant(t, state.profile, n)].push(t);
    $('#matrix').innerHTML = [1, 2, 3, 4].map((q) => {
      const Q = C.QUADRANTS[q];
      const list = groups[q].sort((a, b) => C.score(b, state.profile, n) - C.score(a, state.profile, n));
      return `<div class="quad" data-quad="${q}" style="--q:${Q.color}">
        <h3>${esc(Q.name)} <small>(${list.length})</small></h3>
        <div class="sub">${esc(Q.short)}</div>
        ${q === 4 && list.length > 2
          ? `<details><summary class="muted">Voir les ${list.length} tâches</summary><ul class="tasks">${list.map((t) => taskHTML(t, { drag: true })).join('')}</ul></details>`
          : `<ul class="tasks">${list.length ? list.map((t) => taskHTML(t, { drag: true })).join('') : '<li class="empty">Vide</li>'}</ul>`}
      </div>`;
    }).join('');
  }

  function renderStats() {
    const st = C.weekStats(state.tasks, state.profile, now());
    const max = Math.max(1, ...st.byDomain.map((d) => d.minutes));
    $('#weekStats').innerHTML = `<h2>Tes 7 derniers jours</h2>
      <div class="kpis">
        <div class="kpi"><b>${st.doneCount}</b><span>tâches faites</span></div>
        <div class="kpi"><b>${esc(C.fmtDur(st.doneMinutes) === '?' ? '0' : C.fmtDur(st.doneMinutes))}</b><span>de travail estimé</span></div>
        <div class="kpi"><b>${st.overdue}</b><span>en retard</span></div>
      </div>
      ${st.byDomain.length ? st.byDomain.map((d) => `<div class="bar"><span class="lbl">${esc(d.name)} · ${d.count}</span><span class="track"><span class="fill" style="width:${Math.round((d.minutes / max) * 100)}%;background:${esc(d.color)}"></span></span></div>`).join('') : '<p class="muted">Coche tes premières tâches : ton bilan apparaîtra ici.</p>'}
      <div class="row tight"><button class="btn ghost" data-open-review>🗓 Bilan complet de la semaine</button></div>
      ${st.doneCount ? `<p class="muted small">${st.importantDone} sur ${st.doneCount} étaient importantes ou urgentes.${st.overdue >= 3 ? ' Plusieurs tâches traînent : ouvre-les et utilise « Reporter » ou supprime ce qui n\'a plus de sens.' : ''}</p>` : ''}`;
  }

  function renderList() {
    renderStats();
    const n = now();
    const q = C.norm($('#search').value);
    const match = (t) => !q || C.searchText(t).includes(q);
    const month = local.agendaMode === 'month';
    $$('[data-amode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.amode === (month ? 'month' : 'list'))));
    $('#monthCal').hidden = !month; $('#allTasks').hidden = month;
    if (month) renderMonth(active().filter(match), n);
    const groups = C.agendaGroups(active().filter(match), state.profile, n);
    $('#allTasks').innerHTML = groups.length
      ? groups.map((g) => `<li class="group-h g-${esc(g.key)}"><span>${esc(g.label)}</span><small>${g.items.length}</small></li>${g.items.map((t) => taskHTML(t)).join('')}`).join('')
      : q ? emptyHTML('🔎', `Aucun résultat pour « ${$('#search').value.trim()} »`, 'La recherche porte sur les titres, les détails, les étapes et les personnes.', '<button class="btn sm" data-clear-search>Effacer la recherche</button>')
        : emptyHTML('🗓️', 'Rien à venir', 'Tes échéances apparaîtront ici, rangées par date.', '<button class="btn primary sm" data-open-dump>＋ Vider ma tête</button>');
    const done = state.tasks.filter((t) => t.done && !t.deleted && match(t)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    $('#doneCount').textContent = done.length;
    $('#doneTasks').innerHTML = done.slice(0, 100).map((t) => taskHTML(t)).join('');
  }

  // ---------- Calendrier du mois (Agenda › Mois) ----------
  const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  let calMonth = null, calDay = null; // premier jour du mois affiché ; jour choisi (AAAA-MM-JJ)
  const dayLabel = (s) => { const d = C.fromYmd(s); return `${JOURS_LONGS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS_LONGS[d.getMonth()]}`; };
  // Range les tâches par jour : échéance pour une tâche, chaque jour couvert pour une période
  function tasksByDay(list, from, to) {
    const tasks = new Map(), periods = new Map();
    const push = (m, k, t) => { if (!m.has(k)) m.set(k, []); m.get(k).push(t); };
    for (const t of list) {
      if (!t.due) continue;
      if (C.isPeriod(t)) {
        let d = C.fromYmd(t.start || t.due); const end = C.fromYmd(t.due);
        if (d < from) d = new Date(from);
        for (let i = 0; d <= end && d <= to && i < 400; i++, d = C.addDays(d, 1)) push(periods, C.ymd(d), t);
      } else { const d = C.fromYmd(t.due); if (d >= from && d <= to) push(tasks, t.due, t); }
    }
    for (const arr of tasks.values()) arr.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    return { tasks, periods };
  }
  function renderMonth(list, n) {
    const today = C.ymd(n);
    if (!calMonth) calMonth = new Date(n.getFullYear(), n.getMonth(), 1);
    if (!calDay) calDay = today;
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
    const gridStart = C.addDays(first, -((first.getDay() + 6) % 7));
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + last.getDate()) / 7);
    const gridEnd = C.addDays(gridStart, weeks * 7 - 1);
    const { tasks, periods } = tasksByDay(list, gridStart, gridEnd);
    let cells = '';
    for (let i = 0; i < weeks * 7; i++) {
      const d = C.addDays(gridStart, i), k = C.ymd(d);
      const ts = tasks.get(k) || [], ps = periods.get(k) || [];
      const late = k < today && ts.length;
      const cls = ['cal-d', d.getMonth() !== m && 'out', k === today && 'today', k === calDay && 'sel', ps.length && 'per', late && 'late',
        ps.length && !(periods.get(C.ymd(C.addDays(d, -1))) || []).some((p) => ps.includes(p)) && 'per-start',
        ps.length && !(periods.get(C.ymd(C.addDays(d, 1))) || []).some((p) => ps.includes(p)) && 'per-end'].filter(Boolean).join(' ');
      const aria = `${dayLabel(k)}${ts.length ? `, ${ts.length} tâche${ts.length > 1 ? 's' : ''}` : ''}${ps.length ? `, ${ps.length} période${ps.length > 1 ? 's' : ''}` : ''}`;
      const dots = ts.slice(0, 3).map((t) => `<i style="--q:${C.QUADRANTS[C.quadrant(t, state.profile, n)].color}"></i>`).join('') + (ts.length > 3 ? `<em>+${ts.length - 3}</em>` : '');
      const titles = ts.slice(0, 2).map((t) => `<span class="cal-t" style="--q:${C.QUADRANTS[C.quadrant(t, state.profile, n)].color}">${t.time ? esc(t.time.replace(':', 'h')) + ' ' : ''}${esc(t.title)}</span>`).join('') + (ts.length > 2 ? `<span class="cal-more">+${ts.length - 2}</span>` : '');
      cells += `<button class="${cls}" data-cal-day="${k}" aria-label="${esc(aria)}" aria-pressed="${k === calDay}"><span class="cal-n">${d.getDate()}</span><span class="cal-dots" aria-hidden="true">${dots}</span><span class="cal-ts" aria-hidden="true">${titles}</span></button>`;
    }
    const isThisMonth = y === n.getFullYear() && m === n.getMonth();
    // Panneau du jour choisi
    const selTasks = (calDay >= C.ymd(gridStart) && calDay <= C.ymd(gridEnd)) ? (tasks.get(calDay) || []) : tasksByDay(list, C.fromYmd(calDay), C.fromYmd(calDay)).tasks.get(calDay) || [];
    const selPeriods = tasksByDay(list, C.fromYmd(calDay), C.fromYmd(calDay)).periods.get(calDay) || [];
    const perHTML = selPeriods.map((t) => `<button class="cal-per" data-open-task="${esc(t.id)}">📅 ${esc(t.title)} <small>${esc(t.start ? `${C.fmtDay(t.start)} → ${C.fmtDay(t.due)}` : `jusqu'au ${C.fmtDay(t.due)}`)}</small></button>`).join('');
    $('#monthCal').innerHTML = `
      <div class="cal-head">
        <button class="icon-btn" data-cal="prev" aria-label="Mois précédent">‹</button>
        <h2 aria-live="polite">${MOIS_LONGS[m]} ${y}</h2>
        <button class="icon-btn" data-cal="next" aria-label="Mois suivant">›</button>
        ${isThisMonth ? '' : '<button class="btn ghost sm" data-cal="today">Aujourd\'hui</button>'}
      </div>
      <div class="cal-grid" role="group" aria-label="Jours de ${MOIS_LONGS[m]} ${y}">
        ${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((j) => `<span class="cal-wd" aria-hidden="true">${j}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-day" id="calDay">
        <div class="row between"><h3>${esc(dayLabel(calDay))}${calDay === today ? ' <span class="tag">aujourd\'hui</span>' : ''}</h3>
          <button class="btn sm" data-add-day="${calDay}">＋ Ajouter ce jour-là</button></div>
        ${perHTML ? `<div class="cal-pers">${perHTML}</div>` : ''}
        ${selTasks.length ? `<ul class="tasks">${selTasks.map((t) => taskHTML(t)).join('')}</ul>`
          : `<p class="muted small">${selPeriods.length ? 'Aucune tâche ce jour-là.' : 'Rien de prévu ce jour-là.'}</p>`}
      </div>`;
  }
  function calGo(kind) {
    const n = now();
    if (kind === 'today') { calMonth = new Date(n.getFullYear(), n.getMonth(), 1); calDay = C.ymd(n); }
    else {
      calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + (kind === 'next' ? 1 : -1), 1);
      const isThis = calMonth.getFullYear() === n.getFullYear() && calMonth.getMonth() === n.getMonth();
      calDay = isThis ? C.ymd(n) : C.ymd(calMonth);
    }
    renderList();
  }
  // « Ajouter ce jour-là » : ouvre la saisie avec la date déjà écrite, le curseur avant
  function addOnDay(k) {
    const d = C.fromYmd(k);
    const phrase = ` le ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS_LONGS[d.getMonth()]}${d.getFullYear() !== now().getFullYear() ? ' ' + d.getFullYear() : ''}`;
    $('#fab').click();
    const ta = $('#dumpText');
    const before = ta.value.replace(/\s+$/, '');
    const pos = before ? before.length + 1 : 0;
    ta.value = (before ? before + '\n' : '') + phrase;
    setTimeout(() => { ta.focus(); ta.setSelectionRange(pos, pos); }, 60);
    updateDumpCount();
  }

  // ---------- Réglages en rubriques ----------
  const SETTINGS_SECS = [
    { id: 'priorites', ico: '🎯', name: 'Priorités' },
    { id: 'modeles', ico: '🧩', name: "Modèles d'étapes" },
    { id: 'lieux', ico: '📍', name: 'Lieux et trajets' },
    { id: 'synchro', ico: '🔄', name: 'Synchro et Siri' },
    { id: 'ia', ico: '✨', name: 'Tri par IA' },
    { id: 'apparence', ico: '🎨', name: 'Apparence' },
    { id: 'sauvegarde', ico: '💾', name: 'Sauvegarde' },
  ];
  let setSec = null; // rubrique ouverte (null = sommaire sur téléphone)
  const wideScreen = () => window.matchMedia('(min-width: 900px)').matches;
  function secStatus(id) {
    const p = state.profile;
    if (id === 'priorites') { const ess = p.domains.filter((d) => C.levelOf(d.weight).key === 'essentiel').length; return [`${p.domains.length} domaines · ${ess} essentiel${ess > 1 ? 's' : ''}`]; }
    if (id === 'modeles') { const mine = (p.templates || []).filter((m) => !m.off && !C.BUILTIN_TEMPLATES.some((b) => b.id === m.id)).length; return [mine ? `${mine} modèle${mine > 1 ? 's' : ''} à toi` : "Modèles de l'appli"]; }
    if (id === 'lieux') { const home = (p.places || []).find((x) => x.id === 'maison' && x.label); const n = (p.places || []).filter((x) => x.label).length; return home ? [`Maison : ${home.label}${n > 1 ? ` · ${n} lieux` : ''}`] : ['À renseigner pour organiser tes trajets', 'warn']; }
    if (id === 'synchro') return syncReady() ? [`Active · ${local.sync.owner}/${local.sync.repo}`, 'ok'] : ['Désactivée : tâches sur cet appareil seulement', 'warn'];
    if (id === 'ia') return (local.ai && local.ai.on && local.ai.key) ? ['Activée (Gemini)', 'ok'] : ['Désactivée · tri par règles'];
    if (id === 'apparence') return [`Thème ${{ auto: 'auto', light: 'clair', dark: 'sombre' }[local.theme || 'auto']} · texte ${{ normal: 'normal', grand: 'grand', tresgrand: 'très grand' }[local.textSize || 'normal']}`];
    if (id === 'sauvegarde') { if (!local.lastBackup) return syncReady() ? ['Synchro active · export manuel possible'] : ['Jamais faite', 'warn']; const d = Math.floor((Date.now() - local.lastBackup) / 86400000); return [d < 1 ? "Dernière aujourd'hui" : `Dernière il y a ${d} j`, d > 14 && !syncReady() ? 'warn' : '']; }
    return [''];
  }
  function renderSetNav() {
    const cur = setSec || (wideScreen() ? 'priorites' : null);
    $('#setNav').innerHTML = `<h2 class="set-nav-h">Réglages</h2>` + SETTINGS_SECS.map((x) => {
      const [txt, kind] = secStatus(x.id);
      return `<button class="set-item" data-sec-open="${x.id}"${cur === x.id ? ' aria-current="true"' : ''}><span class="set-ico" aria-hidden="true">${x.ico}</span><span class="set-txt"><b>${esc(x.name)}</b><small class="${kind ? 's-' + kind : ''}">${esc(txt)}</small></span><span class="set-chev" aria-hidden="true">›</span></button>`;
    }).join('');
    applySetSec();
  }
  function applySetSec() {
    const wide = wideScreen();
    const cur = setSec || (wide ? 'priorites' : null);
    $$('.set-card').forEach((c) => { c.hidden = c.dataset.sec !== cur; });
    $('#setNav').hidden = !wide && !!cur;
    $('#setBack').hidden = wide || !cur;
    $('#view-settings').classList.toggle('sec-open', !!cur);
    $$('[data-sec-open]').forEach((b) => { if (b.dataset.secOpen === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }
  function openSec(id) {
    setSec = id || null;
    renderSetNav();
    if (!wideScreen()) window.scrollTo(0, 0);
    const target = setSec ? $(`.set-card[data-sec="${setSec}"] h2`) : $(`[data-sec-open]`);
    if (target && !wideScreen()) { target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
  }

  function renderSettings() {
    renderSetNav();
    $('#domains').innerHTML = state.profile.domains.map((d, i) => `
      <div class="dom-row" data-i="${i}">
        <div class="top">
          <input type="color" value="${esc(d.color)}" data-f="color" aria-label="Couleur">
          <input type="text" value="${esc(d.name)}" data-f="name" aria-label="Nom du domaine">
          <button class="icon-btn" data-del-dom="${i}" aria-label="Supprimer le domaine">✕</button>
        </div>
        <div class="levels" role="group" aria-label="Niveau de priorité">
          ${C.LEVELS.map((L) => `<button class="chip ${C.levelOf(d.weight).key === L.key ? 'on' : ''}" data-level="${L.weight}">${L.name}</button>`).join('')}
        </div>
        <details class="fine">
          <summary>Mots-clés (${d.keywords.length}) et réglage fin</summary>
          <div class="w">Importance précise <input type="range" min="0" max="100" step="5" value="${d.weight}" data-f="weight"><b>${d.weight}</b></div>
          <textarea data-f="keywords" aria-label="Mots-clés">${esc(d.keywords.join(', '))}</textarea>
          <p class="muted small">Sans accents ni majuscules, séparés par des virgules ; <code>=mot</code> pour un mot entier.</p>
        </details>
      </div>`).join('');
    $$('[data-size]').forEach((b) => b.classList.toggle('on', b.dataset.size === (local.textSize || 'normal')));
    $$('[data-theme-set]').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === (local.theme || 'auto')));
    validateFields();
    renderPlaces();
    renderTemplates();
    renderInboxStatus();
    $('#syncOwner').value = local.sync.owner || '';
    $('#syncRepo').value = local.sync.repo || '';
    $('#syncToken').value = local.sync.token || '';
    $('#aiOn').checked = !!local.ai.on;
    $('#aiKey').value = local.ai.key || '';
    $('#aiModel').value = local.ai.model || '';
  }

  function renderTriage() {
    const list = C.needsDecision(state.tasks, state.profile, now()).slice(0, 3);
    const el = $('#triage');
    el.hidden = !list.length;
    if (!list.length) return;
    el.innerHTML = `<h2>À trancher <small>ces tâches traînent : une décision, et c'est réglé</small></h2>` + list.map(({ task: t, why }) => `
      <div class="triage-item">
        <div><div class="t-title">${esc(t.title)}</div><div class="muted small">${esc(why)}</div></div>
        <div class="row tight">
          <button class="btn" data-tri="demain" data-id="${esc(t.id)}">Demain</button>
          <button class="btn ghost" data-tri="plustard" data-id="${esc(t.id)}" title="Sans date, rangée dans « Plus tard »">Plus tard</button>
          <button class="btn ghost danger" data-tri="abandon" data-id="${esc(t.id)}">Abandonner</button>
        </div>
      </div>`).join('');
  }
  function triage(id, kind) {
    const t = byId(id); if (!t) return;
    if (kind === 'abandon') { deleteTask(id); return; }
    const before = snapshot(t);
    if (kind === 'demain') { t.due = C.snoozeDate('demain', now()); t.time = null; }
    else { t.due = null; t.time = null; t.manualQuadrant = 4; }
    t.snoozes = 0; touch(t); save(); render();
    toast(kind === 'demain' ? 'Prévue demain' : 'Rangée dans « Plus tard »', () => { restore(t, before); touch(t); save(); render(); });
  }

  function renderBackupBanner() {
    const el = $('#backupBanner');
    const last = local.lastBackup || local.firstUse || Date.now();
    const need = !syncReady() && active().length >= 5 && Date.now() - last > 7 * 86400000 && !(local.bannerSnooze > Date.now());
    el.hidden = !need;
    if (need) el.innerHTML = `<b>Tes tâches ne sont que sur cet appareil.</b> Un téléphone perdu = tout perdu. Fais une sauvegarde (10 s) ou active la synchro iPhone ⇄ PC.
      <div class="row"><button class="btn" data-backup-now>Sauvegarder</button><button class="btn ghost" data-go-settings>Activer la synchro</button><button class="btn ghost" data-banner-later>Plus tard</button></div>`;
  }

  let currentView = 'now';
  function render() {
    if (currentView === 'now') renderNow();
    else if (currentView === 'matrix') renderMatrix();
    else if (currentView === 'list') renderList();
    else if (currentView === 'settings') renderSettings();
  }
  function show(view, sec) {
    if (view === 'settings') setSec = sec || null;
    currentView = view;
    $$('.tab').forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $('#fab').hidden = view === 'settings';
    render();
    window.scrollTo(0, 0);
  }

  // Validation en direct des réglages (sans bloquer : on guide)
  function validateFields() {
    const G = window.GitHub;
    const rules = { syncOwner: (v) => G.check('owner', v), syncRepo: (v) => G.check('repo', v), syncToken: (v) => G.check('token', v),
      aiKey: (v) => (!v.trim() ? { ok: false, empty: true, msg: '' } : /^AIza[0-9A-Za-z_-]{30,}$/.test(v.trim()) ? { ok: true, msg: '' } : { ok: false, msg: 'Une clé Gemini commence par « AIza » : recopie-la en entier' }) };
    Object.keys(rules).forEach((id) => {
      const inp = $('#' + id), msg = $('#' + id + 'Msg');
      if (!inp || !msg) return;
      // espaces collés par erreur ; dans un nom de dépôt, GitHub les remplace par des tirets : on fait pareil
      if (/\s/.test(inp.value)) inp.value = id === 'syncRepo' ? inp.value.trim().replace(/\s+/g, '-') : inp.value.replace(/\s+/g, '');
      const r = rules[id](inp.value);
      inp.setAttribute('aria-invalid', String(!r.ok && !r.empty));
      msg.textContent = r.empty ? '' : r.ok ? '✓' : r.msg;
      msg.className = 'field-msg ' + (r.empty ? '' : r.ok ? 'ok' : 'err');
    });
  }
  function updateDumpCount() {
    const el = $('#dumpCount'); if (!el) return;
    const lines = C.splitDump($('#dumpText').value);
    if (!lines.length) { el.textContent = ''; $('#dumpGo').disabled = false; return; }
    const n = now();
    const a = lines.slice(0, 60).map((l) => C.analyze(l, state.profile, n));
    const dated = a.filter((t) => t.due).length, periods = a.filter((t) => C.isPeriod(t)).length, details = a.filter((t) => t.detail).length;
    const bits = [`<b>${lines.length} tâche${lines.length > 1 ? 's' : ''}</b> détectée${lines.length > 1 ? 's' : ''}`];
    if (dated) bits.push(`${dated} avec une date`);
    if (periods) bits.push(`${periods} période${periods > 1 ? 's' : ''}`);
    if (details) bits.push(`${details} avec détail`);
    el.innerHTML = bits.join(' · ');
  }
  // État vide engageant (icône, titre, explication, action)
  function emptyHTML(ico, title, text, action) {
    return `<li class="empty-state"><div class="es-ico" aria-hidden="true">${ico}</div><div class="es-title">${esc(title)}</div><p class="es-text">${esc(text)}</p>${action ? `<div class="row">${action}</div>` : ''}</li>`;
  }

  // ---------- Actions sur les tâches ----------
  function toggleDone(id) {
    const t = byId(id); if (!t) return;
    if (!t.done) UI.haptic();
    const before = snapshot(t);
    t.done = !t.done; t.doneAt = t.done ? Date.now() : null; touch(t);
    let spawned = null;
    if (t.done && t.recur && !t.spawnedNext) {
      // Tâche récurrente : la prochaine occurrence est créée automatiquement
      const stamp = Date.now();
      spawned = Object.assign(snapshot(t), { steps: t.steps ? t.steps.map((x) => ({ ...x, done: false })) : undefined, pinned: undefined, id: C.uid(), done: false, doneAt: null, createdAt: stamp, updatedAt: stamp, due: C.nextOccurrence(t.recur, t.due, now()), manualQuadrant: null, spawnedNext: false, spawnedId: null });
      t.spawnedNext = true; t.spawnedId = spawned.id;
      state.tasks.push(spawned);
    } else if (!t.done && t.spawnedId) {
      // Récurrente rouverte : on retire l'occurrence suivante si elle n'a pas été touchée
      const nx = byId(t.spawnedId);
      if (nx && !nx.done && !nx.deleted && nx.updatedAt === nx.createdAt) { nx.deleted = true; nx.title = ''; touch(nx); }
      t.spawnedNext = false; t.spawnedId = null;
    }
    save(); render();
    if (t.done) {
      const label = spawned ? `Fait ✓ · prochaine : ${C.fromYmd(spawned.due).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Fait ✓';
      toast(label, () => {
        restore(t, before); touch(t);
        if (spawned) { spawned.deleted = true; spawned.title = ''; touch(spawned); }
        save(); render();
      });
    }
  }

  let editingId = null;
  function openEdit(id) {
    const t = byId(id); if (!t) return;
    editingId = id;
    $('#eTitle').value = t.title;
    $('#eDue').value = t.due || '';
    $('#eStart').value = t.start || '';
    $('#eKind').value = C.isPeriod(t) ? 'periode' : 'tache';
    $('#editSheet').classList.toggle('is-period', C.isPeriod(t));
    $('#eTime').value = t.time || '';
    $('#eDur').value = t.durationMin || 30;
    $('#eDomain').innerHTML = state.profile.domains.concat(C.getDomain({ domainId: 'autre' }, { domains: [] })).map((d) => `<option value="${esc(d.id)}" ${d.id === t.domainId ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const autoQ = C.quadrant({ ...t, manualQuadrant: null }, state.profile, now());
    $('#eQuad').innerHTML = `<option value="">Automatique (${esc(C.QUADRANTS[autoQ].name)})</option>` + [1, 2, 3, 4].map((q) => `<option value="${q}" ${t.manualQuadrant === q ? 'selected' : ''}>${esc(C.QUADRANTS[q].name)}</option>`).join('');
    $('#eRecur').value = t.recur ? t.recur.freq : '';
    fillPlaceList();
    const auto = t.place ? null : P.findPlaceIn(t.raw || t.title, state.profile);
    $('#ePlace').value = t.place || '';
    $('#ePlace').placeholder = auto ? `auto : ${auto.label}` : 'ex. Massy, Maison, Gare de Lyon';
    $('#eWhy').textContent = 'Pourquoi : ' + C.explain(t, state.profile, now());
    openSheet('#editSheet');
  }
  function saveEdit() {
    const t = byId(editingId); if (!t) return;
    t.title = $('#eTitle').value.trim() || t.title;
    const kind = $('#eKind').value === 'periode' ? 'periode' : 'tache';
    const st = $('#eStart').value || null, du = $('#eDue').value || null;
    if (kind === 'periode' && !du) { toast('Indique la date de fin de la période'); return; }
    if (st && du && st > du) { toast('Le début doit être avant l\'échéance'); return; }
    t.kind = kind; t.start = st;
    t.due = du;
    t.time = $('#eTime').value || null;
    t.durationMin = Math.max(1, parseInt($('#eDur').value, 10) || 30);
    const oldDomain = t.domainId;
    t.domainId = $('#eDomain').value;
    t.manualQuadrant = $('#eQuad').value ? +$('#eQuad').value : null;
    const plv = $('#ePlace').value.trim().slice(0, 80);
    t.place = plv || null;
    const plUnknown = plv && P.placeByName(plv, state.profile).unknown;
    const rf = $('#eRecur').value;
    if (!rf) t.recur = null;
    else if (!t.recur || t.recur.freq !== rf) {
      const base = t.due ? C.fromYmd(t.due) : now();
      t.recur = rf === 'week' ? { freq: 'week', wd: base.getDay() } : rf === 'month' ? { freq: 'month', md: base.getDate() } : { freq: 'day' };
      if (!t.due) t.due = C.ymd(now());
    }
    touch(t); save(); closeSheets(); render();
    // L'app apprend de tes corrections : propose d'ajouter un mot-clé au domaine choisi
    const dom = state.profile.domains.find((d) => d.id === t.domainId);
    const word = dom && oldDomain !== t.domainId ? C.suggestKeyword(t.raw || t.title, state.profile.domains) : null;
    if (word) {
      toast(`Enregistré. Ranger « ${word} » dans ${dom.name} à l'avenir ?`, () => {
        dom.keywords.push(word); state.settingsUpdatedAt = Date.now(); save();
        toast(`Appris : « ${word} » → ${dom.name}`);
      }, 'Apprendre');
    } else toast(plUnknown ? `Enregistré. Lieu « ${plv} » inconnu : le trajet ne sera pas compté (choisis une ville de la liste)` : 'Enregistré');
  }
  function snoozeTask(id, kind) {
    const t = byId(id); if (!t) return;
    const before = snapshot(t);
    t.due = C.snoozeDate(kind, now()); t.time = null;
    t.snoozes = (t.snoozes || 0) + 1;
    if (t.manualQuadrant === 1) t.manualQuadrant = null;
    touch(t); save(); closeSheets(); render();
    const lbl = { demain: 'à demain', weekend: 'au week-end', semaine: 'à lundi prochain', sansdate: 'sans date' }[kind];
    toast(`Reportée ${lbl}`, () => { restore(t, before); touch(t); save(); render(); });
  }
  function deleteTask(id) {
    const t = byId(id); if (!t) return;
    const before = snapshot(t);
    t.deleted = true; t.title = ''; t.raw = ''; ['detail', 'steps', 'links', 'person', 'waitingFor', 'place', 'pinned'].forEach((k) => delete t[k]); touch(t); // "pierre tombale" pour la synchro
    save(); closeSheets(); render();
    toast('Supprimée', () => { restore(t, before); touch(t); save(); render(); });
  }

  // ---------- Mode Focus (minuteur) ----------
  let focusTick = null;
  function focusLeft() {
    const f = local.focus; if (!f) return 0;
    return f.pausedLeft != null ? f.pausedLeft : Math.max(0, Math.round((f.endAt - Date.now()) / 1000));
  }
  function startFocus(id, minutes) {
    const t = byId(id); if (!t) return;
    const m = minutes || Math.min(25, Math.max(15, t.durationMin || 25));
    local.focus = { taskId: id, endAt: Date.now() + m * 60000, pausedLeft: null, len: m };
    saveLocal();
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* facultatif */ }
    openFocus();
  }
  function openFocus() {
    const f = local.focus; const t = f && byId(f.taskId);
    if (!t) { local.focus = null; saveLocal(); return; }
    const fpr = C.stepProgress(t);
    $('#focusTask').textContent = t.title + (fpr && fpr.next ? ` — étape ${fpr.done + 1}/${fpr.total} : ${fpr.next.text}` : '');
    $('#focus').hidden = false;
    $$('[data-flen]').forEach((b) => b.classList.toggle('on', +b.dataset.flen === f.len));
    clearInterval(focusTick); focusTick = setInterval(updateFocus, 1000); updateFocus();
  }
  function updateFocus() {
    const f = local.focus; if (!f) return;
    const left = focusLeft();
    const txt = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    $('#focusTime').textContent = txt;
    $('#focusTime').classList.toggle('paused', f.pausedLeft != null);
    $('#focusPause').textContent = f.pausedLeft != null ? 'Reprendre' : 'Pause';
    document.title = `${txt} · Focus`;
    if (left <= 0 && f.pausedLeft == null) focusEnd();
  }
  function closeFocus() {
    clearInterval(focusTick); focusTick = null;
    local.focus = null; saveLocal();
    $('#focus').hidden = true; document.title = 'Cerveau Libre';
  }
  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = new AC();
      [0, 0.35, 0.7].forEach((t0) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t0);
        g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + 0.3);
        o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + 0.32);
      });
    } catch (e) { /* son indisponible */ }
  }
  function focusEnd() {
    const t = local.focus && byId(local.focus.taskId);
    clearInterval(focusTick); focusTick = null;
    local.focus.pausedLeft = 0; saveLocal();
    $('#focusTime').textContent = 'Terminé';
    beep();
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* rien */ }
    try {
      if (window.Notification && Notification.permission === 'granted' && navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then((r) => r.showNotification('Focus terminé', { body: t ? t.title : '', icon: 'icons/icon-192.png' })).catch(() => {});
      }
    } catch (e) { /* rien */ }
    document.title = '✓ Focus terminé';
  }

  // ---------- Briefing vocal ----------
  function briefing() {
    const synth = window.speechSynthesis;
    const text = C.briefingText(state.tasks, state.profile, now());
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { toast(text); return; }
    if (synth.speaking) { synth.cancel(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.rate = 1.02;
    const v = synth.getVoices().find((x) => /^fr(-|_)FR/i.test(x.lang)) || synth.getVoices().find((x) => /^fr/i.test(x.lang));
    if (v) u.voice = v;
    synth.speak(u);
  }

  // ---------- Feuilles ----------
  const openSheet = UI.openSheet;
  function closeSheets() { stopMic(); UI.closeSheets(); }

  // ---------- Vider sa tête ----------
  const DRAFT = 'cerveau-libre.brouillon';
  let dumping = false;
  async function processDump() {
    if (dumping) return;
    dumping = true;
    try { await processDumpInner(); } finally { dumping = false; }
  }
  async function processDumpInner() {
    const text = $('#dumpText').value;
    const lines = C.splitDump(text);
    if (!lines.length) { toast('Écris au moins une chose à faire'); return; }
    const n = now();
    let tasks = lines.map((l) => C.analyze(l, state.profile, n));
    let viaAI = false;
    const btn = $('#dumpGo');
    if (local.ai.on && local.ai.key) {
      btn.disabled = true; btn.classList.add('is-busy'); btn.textContent = 'Tri IA…';
      const busy = $('#dumpBusy'); busy.hidden = false; busy.innerHTML = UI.skeleton('cards', Math.min(4, lines.length));
      try { tasks = await aiRefine(tasks, n); viaAI = true; }
      catch (e) { toast('IA indisponible : tri par règles utilisé'); console.warn(e); }
      btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = 'Trier pour moi';
      busy.hidden = true; busy.innerHTML = '';
    }
    // Doublons : une tâche identique déjà en cours n'est pas recréée (on garde la date la plus proche)
    const existing = new Map(active().map((t) => [C.norm(t.title), t]));
    let dup = 0;
    tasks = tasks.filter((t) => {
      const ex = existing.get(C.norm(t.title)) || existing.get(C.norm(t.raw));
      if (!ex) { existing.set(C.norm(t.title), t); return true; }
      dup++;
      if (t.due && (!ex.due || t.due < ex.due)) { ex.due = t.due; ex.time = t.time || ex.time; touch(ex); }
      return false;
    });
    state.tasks.push(...tasks);
    save();
    $('#dumpText').value = '';
    updateDumpCount();
    try { localStorage.removeItem(DRAFT); } catch (e) { /* rien */ }
    closeSheets();
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const nPeriods = tasks.filter((t) => C.isPeriod(t)).length;
    tasks.filter((t) => !C.isPeriod(t)).forEach((t) => counts[C.quadrant(t, state.profile, n)]++);
    show('now');
    if (!tasks.length) { toast(dup ? `Rien de nouveau : ${dup} tâche${dup > 1 ? 's' : ''} déjà dans ta liste` : 'Rien à ajouter'); return; }
    toast(`${dup ? `${dup} doublon${dup > 1 ? 's' : ''} ignoré${dup > 1 ? 's' : ''} · ` : ''}${viaAI ? '✨ IA · ' : ''}${tasks.length - nPeriods} tâche${tasks.length - nPeriods > 1 ? 's' : ''} triée${tasks.length - nPeriods > 1 ? 's' : ''} · ${counts[1]} maintenant · ${counts[2]} à planifier · ${counts[3]} à expédier · ${counts[4]} plus tard${nPeriods ? ` · ${nPeriods} période${nPeriods > 1 ? 's' : ''} dans l'agenda` : ''}`);
  }

  // Dictée (Chrome/Edge sur Windows ; sur iPhone le micro du clavier fait le même travail)
  let rec = null;
  function setupMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
    if (!SR || isIOS) return;
    $('#micBtn').hidden = false;
    $('#micHint').hidden = true;
    $('#micBtn').addEventListener('click', () => {
      if (rec) { stopMic(); return; }
      rec = new SR(); rec.lang = 'fr-FR'; rec.continuous = true; rec.interimResults = false;
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) {
          const ta = $('#dumpText');
          ta.value = (ta.value ? ta.value.replace(/\s*$/, '\n') : '') + e.results[i][0].transcript.trim();
        }
      };
      rec.onend = () => { rec = null; $('#micBtn').textContent = '🎤 Dicter'; };
      rec.onerror = () => toast('Micro indisponible');
      rec.start(); $('#micBtn').textContent = '⏹ Stop';
    });
  }
  function stopMic() { if (rec) { try { rec.stop(); } catch (e) { /* déjà arrêté */ } rec = null; } }

  // ---------- Calendrier (.ics) : rappels natifs iPhone / Outlook / Google ----------
  const linkBase = () => (location.protocol === 'https:' || location.hostname === 'localhost' ? location.origin + location.pathname.replace(/index\.html$/, '') : null);
  function downloadICS(events, name) {
    events = C.withMission(events, state.tasks, linkBase());
    const blob = new Blob([C.buildICS(events)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function allToCalendar() {
    const evs = C.allDeadlineEvents(state.tasks, state.profile, now());
    if (!evs.length) { toast('Aucune échéance à venir'); return; }
    downloadICS(evs, 'mes-echeances.ics');
    toast(`${evs.length} rappel${evs.length > 1 ? 's' : ''} prêt${evs.length > 1 ? 's' : ''} : ouvre le fichier et ajoute-les à ton calendrier`);
  }
  function planToCalendar() {
    const n = now();
    const start = new Date(n); start.setSeconds(0, 0);
    start.setMinutes(Math.ceil((start.getMinutes() + 5) / 15) * 15); // prochain quart d'heure
    let tomorrow = false;
    if (start.getHours() >= 21 || start.getHours() < 7) { // trop tard : on planifie demain à 9 h
      if (start.getHours() >= 21) start.setDate(start.getDate() + 1);
      start.setHours(9, 0, 0, 0); tomorrow = true;
    }
    const plan = C.dayPlan(state.tasks, state.profile, n, 6, tomorrow ? null : capacityNow(n));
    const evs = C.planToEvents(plan, start, 10, 23);
    if (!evs.length) { toast('Rien à planifier'); return; }
    downloadICS(evs, 'plan-du-jour.ics');
    toast((tomorrow ? 'Plan calé demain dès 9 h. ' : '') + "Ouvre le fichier et ajoute-le : chaque créneau sonnera à l'heure");
  }

  // ---------- IA optionnelle (Gemini, offre gratuite) ----------
  async function callGemini(prompt) {
    const model = (local.ai.model || 'gemini-flash-latest').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 20000); // pas plus de 20 s d'attente
    const res = await fetch(url, {
      signal: ctrl ? ctrl.signal : undefined,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': local.ai.key.trim() },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Gemini ${res.status} : ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    return JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim());
  }
  async function aiRefine(tasks, n) {
    const doms = state.profile.domains.map((d) => `- ${d.id} : ${d.name} (importance ${d.weight}/100) — mots-clés : ${d.keywords.map((k) => k.replace(/^=/, '')).join(', ')}`).join('\n');
    const prompt = `Tu es un assistant de priorisation (matrice d'Eisenhower). Nous sommes le ${n.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${C.ymd(n)}).
Domaines de vie de l'utilisateur, avec leur importance :
${doms}
- autre : Autre (importance 45)

Pour chaque élément ci-dessous, renvoie un tableau JSON d'objets :
{"i": index, "title": intitulé court et actionnable (commence par un verbe), "due": "YYYY-MM-DD" ou null, "time": "HH:MM" ou null, "durationMin": estimation réaliste en minutes, "domainId": un des identifiants ci-dessus, "importance": 0-100 selon l'enjeu réel pour la personne, "urgent": true UNIQUEMENT si le texte dit explicitement que c'est urgent ou en retard (urgent, vite, asap, en retard, relance…), sinon false, "delegate": true si quelqu'un d'autre peut le faire}.
N'invente pas de date si aucune n'est indiquée ou impliquée. Si un mot-clé d'un domaine (prénom, client, cours…) apparaît, utilise ce domaine. Réponds UNIQUEMENT avec le JSON.

Éléments :
${tasks.map((t, i) => `${i}. ${t.raw}`).join('\n')}`;
    const out = await callGemini(prompt);
    if (!Array.isArray(out)) throw new Error('Réponse IA invalide');
    const ids = new Set(state.profile.domains.map((d) => d.id).concat('autre'));
    for (const r of out) {
      const t = tasks[r.i]; if (!t) continue;
      if (typeof r.title === 'string' && r.title.trim() && !C.isPeriod(t)) t.title = r.title.trim().slice(0, 200);
      // Dates : l'IA ne peut ajouter une date que si ton texte en contient un indice, et jamais dans le passé
      const cue = C.hasDateCue(t.raw) && !t.start && !C.isPeriod(t);
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.due || '') && cue && !t.recur && r.due >= C.ymd(n) && r.due <= C.ymd(C.addDays(n, 400))) t.due = r.due;
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || '') && cue && !t.time) t.time = r.time;
      if (Number.isFinite(r.durationMin) && r.durationMin > 0) t.durationMin = Math.round(Math.min(r.durationMin, 600));
      if (ids.has(r.domainId)) t.domainId = r.domainId;
      if (Number.isFinite(r.importance)) t.impBonus = Math.round(Math.max(0, Math.min(100, r.importance)) - C.getDomain(t, state.profile).weight);
      if (r.urgent === true && !t.due) t.urgBonus = Math.max(t.urgBonus || 0, 50);
      if (typeof r.delegate === 'boolean') t.delegate = r.delegate;
      t.title = C.cleanTitle(t.title, { due: t.due, time: t.time, durationExplicit: true }).slice(0, 300);
      if (r.urgent !== true && t.urgBonus > 25) t.urgBonus = 25;
      t.source = 'ia';
    }
    return tasks;
  }

  // ---------- Synchronisation GitHub (optionnelle) ----------
  const { b64encode, b64decode } = window.GitHub;
  const gh = window.GitHub.client(() => local.sync); // un seul client pour la synchro et la boîte de réception
  const syncReady = () => gh.ready();
  let syncTimer = null, syncing = false, syncAgain = false;

  function setDot(cls, title) { const d = $('#syncDot'); d.className = 'sync-dot ' + (cls || ''); d.title = title; }
  function scheduleSync() { if (!syncReady()) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500); }

  const ghFetch = (method, body) => gh.contents(method, body);
  async function syncNow(manual) {
    if (!syncReady()) { if (manual) toast('Renseigne pseudo, dépôt et jeton'); return; }
    if (!navigator.onLine) { setDot('err', 'Hors ligne : synchro au retour du réseau'); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true; setDot('busy', 'Synchronisation…');
    const status = $('#syncStatus');
    const sbtn = $('#syncNow'); if (sbtn) sbtn.classList.add('is-busy');
    if (status && manual) { status.className = 'status'; status.textContent = 'Synchronisation…'; }
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await ghFetch('GET');
        let remote = null, sha;
        if (res.status === 200) { const j = await res.json(); sha = j.sha; remote = JSON.parse(b64decode(j.content)); }
        else if (res.status !== 404) throw new Error(window.GitHub.explain(res.status));
        const merged = remote ? C.sanitizeState(C.mergeStates(state, C.sanitizeState(remote))) : state;
        // purge des pierres tombales de plus de 60 jours
        const limit = Date.now() - 60 * 86400000;
        merged.tasks = merged.tasks.filter((t) => !(t.deleted && (t.updatedAt || 0) < limit));
        const changedRemote = !remote || JSON.stringify(remote) !== JSON.stringify(merged);
        state = merged; save({ noSync: true });
        if (!changedRemote) break;
        const put = await ghFetch('PUT', { message: 'Cerveau Libre : synchro', content: b64encode(JSON.stringify(merged)), ...(sha ? { sha } : {}) });
        if (put.status === 409 || put.status === 422) continue; // modifié entre-temps : on refusionne
        if (!put.ok) throw new Error(`écriture refusée (${put.status})`);
        break;
      }
      local.lastBackup = Date.now(); saveLocal();
      setDot('ok', 'Synchronisé ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      if (status) { status.className = 'status ok'; status.textContent = 'Synchronisé à ' + new Date().toLocaleTimeString('fr-FR'); }
      if (manual) toast('Synchronisé');
      render();
      pullInbox().catch(() => {});
    } catch (e) {
      setDot('err', 'Erreur de synchro : ' + e.message);
      if (status) { status.className = 'status err'; status.textContent = 'Erreur : ' + e.message; }
      if (manual) toast('Erreur de synchro : ' + e.message);
    } finally {
      syncing = false;
      if (sbtn) sbtn.classList.remove('is-busy');
      if (syncAgain) { syncAgain = false; scheduleSync(); }
    }
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `cerveau-libre-${C.ymd(now())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    local.lastBackup = Date.now(); saveLocal(); renderBackupBanner();
    toast('Sauvegarde téléchargée : garde-la dans iCloud Drive ou OneDrive');
  }

  // ---------- Événements ----------
  function bind() {
    $$('.tab').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
    $('#fab').addEventListener('click', () => {
      try { const d = localStorage.getItem(DRAFT); if (d && !$('#dumpText').value) $('#dumpText').value = d; } catch (e) { /* rien */ }
      openSheet('#dumpSheet'); updateDumpCount(); setTimeout(() => $('#dumpText').focus(), 50); });
    $('#dumpGo').addEventListener('click', processDump);
    window.matchMedia('(min-width: 900px)').addEventListener('change', () => { if (currentView === 'settings') applySetSec(); });
    $('#dumpText').addEventListener('input', () => { try { localStorage.setItem(DRAFT, $('#dumpText').value); } catch (e) { /* plein */ } });
    $('#dumpText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) processDump(); });
    $$('.sheet-backdrop').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('[data-close]')) closeSheets(); }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

    $$('[data-avail]').forEach((b) => b.addEventListener('click', () => { local.avail = +b.dataset.avail; saveLocal(); renderNow(); }));
    $$('[data-energy]').forEach((b) => b.addEventListener('click', () => { local.energy = b.dataset.energy; saveLocal(); renderNow(); }));
    $('#planToCal').addEventListener('click', planToCalendar);
    bindPlanner();
    bindMission();
    bindTemplates();
    bindHist();
    bindReview();
    bindInbox();
    $('#allToCal').addEventListener('click', allToCalendar);

    // Clics délégués sur les tâches
    document.addEventListener('click', (e) => {
      const chk = e.target.closest('[data-check]');
      if (chk) { e.stopPropagation(); toggleDone(chk.dataset.check); return; }
      const dn = e.target.closest('[data-done-next]');
      if (dn) { toggleDone(dn.dataset.doneNext); return; }
      const sk = e.target.closest('[data-skip]');
      if (sk) {
        const t = byId(sk.dataset.skip);
        if (t && !skipped.has(t.id)) { t.snoozes = (t.snoozes || 0) + 1; touch(t); save(); }
        skipped.add(sk.dataset.skip); renderNow(); return;
      }
      const tri = e.target.closest('[data-tri]');
      if (tri) { triage(tri.dataset.id, tri.dataset.tri); return; }
      if (e.target.closest('#unskip')) { skipped.clear(); renderNow(); return; }
      const ed = e.target.closest('[data-edit]');
      if (ed) { openMission(ed.dataset.edit); return; }
      const sn1 = e.target.closest('[data-step-next]');
      if (sn1) { const t = byId(sn1.dataset.stepNext); const pr = t && C.stepProgress(t); if (pr && pr.next) toggleStep(t.id, pr.next.id); return; }
      const fo = e.target.closest('[data-focus]');
      if (fo) { startFocus(fo.dataset.focus); return; }
      const sn = e.target.closest('[data-snooze-next]');
      if (sn) { snoozeTask(sn.dataset.snoozeNext, 'demain'); return; }
      const sz = e.target.closest('[data-snooze]');
      if (sz && editingId) { snoozeTask(editingId, sz.dataset.snooze); return; }
      if (e.target.closest('[data-backup-now]')) { exportBackup(); return; }
      if (e.target.closest('[data-go-settings]')) { show('settings', 'synchro'); return; }
      const so = e.target.closest('[data-sec-open]'); if (so) { openSec(so.dataset.secOpen); return; }
      if (e.target.closest('#setBack')) { openSec(null); return; }
      const am = e.target.closest('[data-amode]'); if (am) { local.agendaMode = am.dataset.amode; saveLocal(); renderList(); return; }
      const cg = e.target.closest('[data-cal]'); if (cg) { calGo(cg.dataset.cal); return; }
      const cd = e.target.closest('[data-cal-day]'); if (cd) { calDay = cd.dataset.calDay; renderList(); const p = $('#calDay'); if (p && !wideScreen()) p.scrollIntoView({ behavior: UI.reducedMotion() ? 'auto' : 'smooth', block: 'nearest' }); return; }
      const ad = e.target.closest('[data-add-day]'); if (ad) { addOnDay(ad.dataset.addDay); return; }
      const ot = e.target.closest('[data-open-task]'); if (ot) { openMission(ot.dataset.openTask); return; }

      if (e.target.closest('[data-go-agenda]')) { show('list'); return; }
      if (e.target.closest('[data-open-dump]')) { $('#fab').click(); return; }
      if (e.target.closest('[data-clear-search]')) { $('#search').value = ''; renderList(); $('#search').focus(); return; }
      if (e.target.closest('[data-banner-later]')) { local.bannerSnooze = Date.now() + 3 * 86400000; saveLocal(); renderBackupBanner(); return; }
      const li = e.target.closest('.task[data-id]');
      if (li && !e.target.closest('.sheet')) openMission(li.dataset.id);
    });

    // Glisser-déposer dans la matrice (ordinateur)
    document.addEventListener('dragstart', (e) => { const li = e.target.closest && e.target.closest('.task[data-id]'); if (li) e.dataTransfer.setData('text/plain', li.dataset.id); });
    document.addEventListener('dragover', (e) => { const q = e.target.closest && e.target.closest('.quad'); if (q) { e.preventDefault(); q.classList.add('drag-over'); } });
    document.addEventListener('dragleave', (e) => { const q = e.target.closest && e.target.closest('.quad'); if (q) q.classList.remove('drag-over'); });
    document.addEventListener('drop', (e) => {
      const q = e.target.closest && e.target.closest('.quad'); if (!q) return;
      e.preventDefault();
      const t = byId(e.dataTransfer.getData('text/plain')); if (!t) return;
      t.manualQuadrant = +q.dataset.quad; touch(t); save(); renderMatrix();
      toast('Déplacée dans « ' + C.QUADRANTS[t.manualQuadrant].name + ' »');
    });

    // Tâches au clavier : Entrée ouvre la tâche, Espace la coche
    document.addEventListener('keydown', (e) => {
      const li = e.target.closest && e.target.closest('.task[data-id]');
      if (li && e.target === li) {
        if (e.key === 'Enter') { e.preventDefault(); openMission(li.dataset.id); }
        else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); openEdit(li.dataset.id); }
        else if (e.key === ' ') { e.preventDefault(); toggleDone(li.dataset.id); }
      }
    });
    // Raccourcis clavier (ordinateur)
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (!$('#missionSheet').hidden && missionId && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); const id = missionId; closeSheets(); openEdit(id); return; }
      if (!$('#focus').hidden || $$('.sheet-backdrop').some((s) => !s.hidden)) return;
      const k = e.key.toLowerCase();
      if (k === 'n' || k === '+') { e.preventDefault(); $('#fab').click(); }
      else if (['1', '2', '3', '4'].includes(k)) show(['now', 'list', 'matrix', 'settings'][+k - 1]);
      else if (k === '/') { e.preventDefault(); show('list'); $('#search').focus(); }
      else if (k === 'f') { show('now'); if (currentNextId) startFocus(currentNextId); }
      else if (k === 'b') briefing();
      else if (k === 'o') { e.preventDefault(); openPlanner(); }
    });

    // Mode Focus
    $('#focusPause').addEventListener('click', () => {
      const f = local.focus; if (!f) return;
      if (f.pausedLeft != null) { if (f.pausedLeft <= 0) return; f.endAt = Date.now() + f.pausedLeft * 1000; f.pausedLeft = null; focusTick = focusTick || setInterval(updateFocus, 1000); }
      else f.pausedLeft = focusLeft();
      saveLocal(); updateFocus();
    });
    $('#focusPlus').addEventListener('click', () => {
      const f = local.focus; if (!f) return;
      if (f.pausedLeft != null) f.pausedLeft += 300; else f.endAt = Math.max(f.endAt, Date.now()) + 300000;
      if (!focusTick) { f.endAt = Date.now() + f.pausedLeft * 1000; f.pausedLeft = null; focusTick = setInterval(updateFocus, 1000); }
      saveLocal(); updateFocus();
    });
    $$('[data-flen]').forEach((b) => b.addEventListener('click', () => { if (local.focus) startFocus(local.focus.taskId, +b.dataset.flen); }));
    $('#focusDone').addEventListener('click', () => { const id = local.focus && local.focus.taskId; closeFocus(); if (id) { const t = byId(id); if (t && !t.done) toggleDone(id); } });
    $('#focusStop').addEventListener('click', closeFocus);
    $('#briefBtn').addEventListener('click', briefing);
    $$('[data-size]').forEach((b) => b.addEventListener('click', () => { local.textSize = b.dataset.size; saveLocal(); applyTextSize(); renderSettings(); }));
    $$('[data-theme-set]').forEach((b) => b.addEventListener('click', () => { local.theme = b.dataset.themeSet; saveLocal(); UI.applyTheme(local.theme); renderSettings(); }));
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => UI.applyTheme(local.theme));
    // Validation en direct : pseudo, dépôt, jeton, clé Gemini (espaces retirés, message clair, champ signalé)
    ['syncOwner', 'syncRepo', 'syncToken', 'aiKey'].forEach((id) => $('#' + id).addEventListener('input', validateFields));
    // Saisie : on montre en direct ce que l'appli a compris
    $('#dumpText').addEventListener('input', UI.debounce(updateDumpCount, 150));

    $('#eSave').addEventListener('click', saveEdit);
    $('#eDelete').addEventListener('click', () => deleteTask(editingId));
    $('#eIcs').addEventListener('click', () => {
      const t = byId(editingId); if (!t) return;
      if (!t.due && !$('#eDue').value) { toast("Choisis d'abord une échéance"); return; }
      saveEdit();
      downloadICS(C.isPeriod(t) ? C.periodToEvents(t) : [C.taskToEvent(t, state.profile, now())], 'rappel.ics');
    });

    $('#search').addEventListener('input', UI.debounce(renderList, 120));
    $('#purgeDone').addEventListener('click', () => {
      const done = state.tasks.filter((t) => t.done && !t.deleted);
      if (!done.length || !confirm(`Effacer définitivement ${done.length} tâche${done.length > 1 ? 's' : ''} faite${done.length > 1 ? 's' : ''} ? (le bilan de la semaine les oubliera aussi)`)) return;
      const before = done.map(snapshot);
      done.forEach((t) => { t.deleted = true; t.title = ''; t.raw = ''; ['detail', 'steps', 'links', 'person', 'waitingFor', 'place'].forEach((k) => delete t[k]); touch(t); });
      save(); renderList();
      toast('Tâches faites effacées', () => { before.forEach((b) => { const t = byId(b.id); if (t) { restore(t, b); touch(t); } }); save(); renderList(); });
    });

    // Réglages : domaines
    $('#domains').addEventListener('input', (e) => {
      const row = e.target.closest('.dom-row'); if (!row) return;
      const d = state.profile.domains[+row.dataset.i]; const f = e.target.dataset.f;
      if (f === 'weight') { d.weight = +e.target.value; e.target.nextElementSibling.textContent = d.weight; }
      else if (f === 'keywords') d.keywords = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
      else if (f) d[f] = e.target.value;
      state.settingsUpdatedAt = Date.now(); save();
    });
    $('#domains').addEventListener('click', (e) => {
      const lv = e.target.closest('[data-level]');
      if (lv) {
        const d = state.profile.domains[+lv.closest('.dom-row').dataset.i];
        d.weight = +lv.dataset.level; state.settingsUpdatedAt = Date.now(); save(); renderSettings();
        return;
      }
      const del = e.target.closest('[data-del-dom]'); if (!del) return;
      const d = state.profile.domains[+del.dataset.delDom];
      if (!confirm(`Supprimer le domaine « ${d.name} » ? Ses tâches passeront dans « Autre ».`)) return;
      state.profile.domains.splice(+del.dataset.delDom, 1);
      state.settingsUpdatedAt = Date.now(); save(); renderSettings();
    });
    $('#addDomain').addEventListener('click', () => {
      state.profile.domains.push({ id: 'd' + C.uid(), name: 'Nouveau domaine', weight: 50, color: '#22a6b3', keywords: [] });
      state.settingsUpdatedAt = Date.now(); save(); renderSettings();
    });
    $('#resetDomains').addEventListener('click', () => {
      if (!confirm('Remettre les domaines par défaut ?')) return;
      state.profile.domains = clone(C.DEFAULT_DOMAINS); state.settingsUpdatedAt = Date.now(); save(); renderSettings();
    });

    // Réglages : synchro
    ['syncOwner', 'syncRepo', 'syncToken'].forEach((id) => $('#' + id).addEventListener('change', () => {
      local.sync = { owner: $('#syncOwner').value.trim(), repo: $('#syncRepo').value.trim(), token: $('#syncToken').value.trim() }; saveLocal();
    }));
    $('#syncNow').addEventListener('click', () => {
      local.sync = { owner: $('#syncOwner').value.trim(), repo: $('#syncRepo').value.trim(), token: $('#syncToken').value.trim() }; saveLocal();
      syncNow(true);
    });
    $('#syncOff').addEventListener('click', () => { local.sync = {}; saveLocal(); renderSettings(); setDot('', 'Synchronisation désactivée'); $('#syncStatus').textContent = 'Désactivée (tes données restent sur cet appareil).'; });

    // Réglages : IA
    const saveAi = () => { local.ai = { on: $('#aiOn').checked, key: $('#aiKey').value.trim(), model: $('#aiModel').value.trim() }; saveLocal(); };
    ['aiOn', 'aiKey', 'aiModel'].forEach((id) => $('#' + id).addEventListener('change', saveAi));
    $('#aiTest').addEventListener('click', async () => {
      saveAi(); const st = $('#aiStatus');
      if (!local.ai.key) { st.className = 'status err'; st.textContent = 'Colle d\'abord ta clé.'; return; }
      st.className = 'status'; st.textContent = 'Test…';
      try { const r = await callGemini('Réponds avec le JSON {"ok": true}'); st.className = 'status ok'; st.textContent = r && r.ok ? 'La clé fonctionne ✓' : 'Réponse reçue, la clé fonctionne.'; }
      catch (e) { st.className = 'status err'; st.textContent = 'Échec : ' + e.message + ' — vérifie la clé et le nom exact du modèle dans Google AI Studio.'; }
    });

    // Sauvegarde
    $('#exportJson').addEventListener('click', exportBackup);
    $('#importJson').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        if (f.size > 20 * 1024 * 1024) throw new Error('trop gros');
        const data = JSON.parse(await f.text());
        if (!data || !Array.isArray(data.tasks)) throw new Error('format');
        const clean = C.sanitizeState(data);
        const ignored = data.tasks.length - clean.tasks.length;
        state = C.sanitizeState(C.mergeStates(state, clean)); save(); render();
        toast(`Import fusionné : ${clean.tasks.length} tâche${clean.tasks.length > 1 ? 's' : ''}` + (ignored > 0 ? ` (${ignored} entrée${ignored > 1 ? 's' : ''} illisible${ignored > 1 ? 's' : ''} ignorée${ignored > 1 ? 's' : ''})` : ''));
      } catch (err) { toast('Fichier invalide'); }
      e.target.value = '';
    });

    // Synchro au retour sur l'app, et recalcul de l'urgence quand la date change
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); scheduleSync(); } });
    window.addEventListener('online', () => scheduleSync());
    setInterval(() => { if (document.visibilityState === 'visible' && currentView !== 'settings') render(); }, 5 * 60000);
    setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(); }, 10 * 60000); // relève la boîte de réception (Siri)
  }

  // Les périodes terminées depuis plus de 2 jours sont rangées toutes seules dans « Fait »
  function archivePeriods() {
    const n = now(); let changed = false;
    for (const t of state.tasks) {
      if (C.isPeriod(t) && !t.done && !t.deleted && t.due && C.daysLeft(t, n) < -2) { t.done = true; t.doneAt = Date.now(); touch(t); changed = true; }
    }
    if (changed) save();
  }

  // ---------- Organiser ma journée (planificateur logique : ordre, lieux, trajets, départs) ----------
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const pl = { date: null, fromId: 'auto', pos: null, start: '', seed: 1, seen: new Set(), plans: [], idx: 0, ctx: null };
  const minNow = (n) => n.getHours() * 60 + n.getMinutes();
  const planCfg = () => Object.assign({ mode: 'transports', dayStart: '08:00', dayEnd: '21:00', returnHome: true }, state.profile.plan || {});
  function setPlanCfg(patch) { state.profile.plan = C.sanitizePlan(Object.assign(planCfg(), patch)); state.settingsUpdatedAt = Date.now(); save(); }
  let placeListFilled = false;
  function fillPlaceList() {
    if (placeListFilled) return;
    const mine = P.personalPlaces(state.profile).map((p) => p.name);
    $('#placeList').innerHTML = [...mine, ...P.placeNames()].map((x) => `<option value="${esc(x)}">`).join('');
    placeListFilled = true;
  }

  function openPlanner(date) {
    const n = now();
    const endToday = C.fromYmd(C.ymd(n)); const [eh, em] = planCfg().dayEnd.split(':').map(Number); endToday.setHours(eh, em - 30);
    pl.date = date || (n >= endToday ? C.ymd(C.addDays(n, 1)) : C.ymd(n));
    pl.start = ''; pl.seed = 1; pl.seen = new Set(); pl.idx = 0;
    openSheet('#planSheet');
    renderPlanner();
  }
  function plContext() {
    return P.dayContext(state.tasks, state.profile, { now: now(), date: pl.date, fromId: pl.fromId === 'auto' || pl.fromId === 'pos' ? null : pl.fromId, from: pl.fromId === 'pos' ? pl.pos : null, startTime: pl.start || null });
  }
  function renderPlanner(keepPlans) {
    const n = now();
    // Jours : aujourd'hui (si la journée n'est pas finie) + 6 jours, avec le nombre de rendez-vous
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = C.addDays(n, i), key = C.ymd(d);
      const nb = state.tasks.filter((t) => !t.done && !t.deleted && !C.isPeriod(t) && t.due === key && t.time).length;
      days.push(`<button class="chip ${key === pl.date ? 'on' : ''}" data-plday="${key}">${i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : esc(C.fmtDay(key, true))}${nb ? ` <small>${nb} rdv</small>` : ''}</button>`);
    }
    $('#plDays').innerHTML = days.join('');
    const ctx = plContext();
    pl.ctx = ctx;
    // Départ
    const mine = P.personalPlaces(state.profile).filter((p) => p.known);
    const autoLabel = ctx.home && pl.fromId === 'auto' ? `Auto (${ctx.home.label})` : ctx.anchors.length && ctx.anchors[0].place ? `Auto (${ctx.anchors[0].place.label})` : 'Auto';
    $('#plFrom').innerHTML = `<option value="auto">${esc(pl.fromId === 'auto' ? (ctx.startPlace ? `Auto · ${ctx.startPlace.label}` : 'Auto') : autoLabel)}</option>` +
      mine.map((p) => `<option value="${esc(p.id)}" ${pl.fromId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') +
      `<option value="pos" ${pl.fromId === 'pos' ? 'selected' : ''}>📍 Ma position actuelle</option>`;
    $('#plStart').value = `${String(Math.floor(ctx.startMin / 60)).padStart(2, '0')}:${String(ctx.startMin % 60).padStart(2, '0')}`;
    $$('[data-plmode]').forEach((b) => b.classList.toggle('on', b.dataset.plmode === ctx.mode));

    if (!keepPlans) {
      const res = P.alternatives(ctx, { seed: pl.seed, seen: pl.seen });
      pl.plans = res.plans; pl.idx = 0; pl.repeated = res.repeated;
    }
    const alerts = [];
    for (const u of ctx.unknown) {
      alerts.push(u.slot
        ? `<div class="pl-alert info">📍 Où se trouve ton lieu « ${esc(u.label)} » ? Sans lui, les trajets vers « ${esc(u.tasks[0])} » ne sont pas comptés. <button class="btn ghost" data-go-places>Renseigner</button></div>`
        : `<div class="pl-alert info">📍 Je ne situe pas « ${esc(u.label)} » (${esc(u.tasks[0])}) : trajet non compté. Indique une ville dans la tâche.</div>`);
    }
    if (!ctx.startPlace && (ctx.anchors.some((a) => a.place) || ctx.pool.some((c) => c.place))) alerts.push(`<div class="pl-alert info">🏠 Indique où tu habites pour calculer le premier trajet de la journée. <button class="btn ghost" data-go-places>Mes lieux</button></div>`);
    const plan = pl.plans[pl.idx];
    if (plan) {
      for (const c of plan.conflicts) {
        alerts.push(c.kind === 'retard'
          ? `<div class="pl-alert bad">⛔ <b>${esc(c.title)}</b> : il te manque ≈ ${c.late} min pour arriver à l'heure${c.from && c.to ? ` (${esc(c.from)} → ${esc(c.to)}, ≈ ${C.fmtDur(c.travel)})` : ''}. Décale un rendez-vous, préviens que tu seras en retard, ou choisis un moyen plus rapide.</div>`
          : `<div class="pl-alert warn">⚠️ <b>${esc(c.title)}</b> : c'est serré, ${c.margin > 0 ? `${c.margin} min d'avance seulement` : 'aucune marge'} (${c.need} min conseillées). Vérifie l'itinéraire exact.</div>`);
      }
    }
    $('#plAlerts').innerHTML = alerts.join('');
    if (!plan || (!ctx.anchors.length && !ctx.pool.length)) {
      $('#plTabs').innerHTML = ''; $('#plDesc').textContent = '';
      $('#plTimeline').innerHTML = '<li class="muted">Rien à organiser ce jour-là. Ajoute tes rendez-vous (« rdv à Massy lundi 14h ») et tes tâches avec le bouton +.</li>';
      $('#plLeft').innerHTML = ''; $('#plAdopt').disabled = true; $('#plShuffle').disabled = true;
      return;
    }
    $('#plAdopt').disabled = false; $('#plShuffle').disabled = false;
    $('#plTabs').innerHTML = pl.plans.map((p, i) => `<button class="pl-tab ${i === pl.idx ? 'on' : ''}" role="tab" aria-selected="${i === pl.idx}" data-pltab="${i}"><b>${esc(p.name)}</b><span>${esc(P.summary(p))}</span></button>`).join('');
    $('#plDesc').textContent = plan.desc + (pl.plans.length < 3 ? ' Tes rendez-vous laissent peu de choix : voici les vraies alternatives.' : '');
    $('#plTimeline').innerHTML = timelineHTML(plan.steps, ctx.mode, false, n);
    const forgot = P.forgotten(plan);
    const otherLeft = plan.skipped.filter((x) => !forgot.includes(x)).length;
    $('#plLeft').innerHTML = forgot.length
      ? `<div class="pl-alert warn">🧠 <b>Ne rentre pas dans cette journée :</b> ${forgot.slice(0, 4).map((x) => esc(x.title) + (x.d !== null && x.d <= 1 ? ` <small>(${x.d < 0 ? 'en retard' : x.d === 0 ? "aujourd'hui" : 'demain'})</small>` : '')).join(', ')}. Elle${forgot.length > 1 ? 's restent' : ' reste'} en tête de ta liste : rien n'est perdu.</div>`
      : `<p class="muted small">✓ Rien d'urgent n'est laissé de côté.${otherLeft ? ` ${otherLeft} tâche${otherLeft > 1 ? 's' : ''} moins pressée${otherLeft > 1 ? 's' : ''} attend${otherLeft > 1 ? 'ent' : ''} un autre jour.` : ''}</p>`;
  }
  function placeTxt(p) { return p && p.label ? ' · ' + esc(p.label) : ''; }
  function timelineHTML(steps, mode, live, n) {
    const M = P.MODES[mode] || P.MODES.transports;
    const cur = minNow(n);
    return steps.map((s) => {
      const past = live && (s.end || s.arr || 0) < cur;
      const nowCls = live && !past && (s.start || s.dep) <= cur ? ' now' : '';
      const base = `class="tl tl-${s.type}${past ? ' past' : ''}${nowCls}"`;
      if (s.type === 'move') {
        const url = P.routeUrl(s.from, s.to, mode, isIOS);
        const tr = (s.transit || []).filter((x) => byId(x.id));
        return `<li ${base}><span class="tl-time">${P.hm(s.dep)}</span><div class="tl-body"><div>${M.ico} <b>Partir${s.home ? ' : retour' : ''} → ${esc(s.to ? s.to.label : '')}</b> <span class="muted">≈ ${esc(C.fmtDur(s.min))}, arrivée ${P.hm(s.arr)}</span>${url ? ` <a class="tl-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Itinéraire ↗</a>` : ''}</div>${tr.length ? `<div class="tl-transit">Pendant le trajet : ${tr.map((x) => `${live ? `<button class="mini-check ${byId(x.id).done ? 'on' : ''}" data-check="${esc(x.id)}" aria-label="Fait">${byId(x.id).done ? '✓' : ''}</button>` : ''}${esc(byId(x.id).title)}${x.chunk ? ` <small>(${esc(C.fmtDur(x.work))})</small>` : ''}`).join(' · ')}</div>` : ''}</div></li>`;
      }
      if (s.type === 'free') return `<li ${base}><span class="tl-time">${P.hm(s.start)}</span><div class="tl-body muted">☕ Temps libre · ${esc(C.fmtDur(s.end - s.start))}</div></li>`;
      const t = byId(s.id);
      if (!t) return '';
      if (s.type === 'fixed') {
        const label = s.until ? `jusqu'à ${P.hm(s.end)}` : s.leaves ? 'départ' : `${P.hm(s.start)} – ${P.hm(s.end)}`;
        return `<li ${base}><span class="tl-time">${s.until ? '' : P.hm(s.start)}</span><div class="tl-body"><div>📌 <b${live ? ` data-edit="${esc(t.id)}"` : ''}>${esc(t.title)}</b> <span class="tag">${esc(label)}</span>${s.placeLabel ? `<span class="muted"> · ${esc(s.placeLabel)}</span>` : ''}</div>${s.after ? '<div class="muted small">après ton départ : non planifié</div>' : ''}</div></li>`;
      }
      const ico = s.type === 'errand' ? '🛍' : '•';
      return `<li ${base}><span class="tl-time">${P.hm(s.start)}</span><div class="tl-body"><div>${live ? `<button class="mini-check ${t.done ? 'on' : ''}" data-check="${esc(t.id)}" aria-label="${t.done ? 'Rouvrir' : 'Fait'}">${t.done ? '✓' : ''}</button>` : `<span class="tl-ico">${ico}</span>`} <span class="${t.done ? 'striked' : ''}"${live ? ` data-edit="${esc(t.id)}"` : ''}>${esc(t.title)}</span> <span class="muted">${esc(s.chunk ? 'avance ' + C.fmtDur(s.work) : C.fmtDur(s.end - s.start))}${placeTxt(s.place)}</span></div>${s.why ? `<div class="muted small">${esc(s.why)}</div>` : ''}</div></li>`;
    }).join('');
  }
  // Le plan adopté est gardé sur l'appareil (avec les lieux utiles à l'itinéraire)
  const slimPlace = (p) => (p ? { key: p.key || null, label: p.label || '', lat: p.lat, lon: p.lon } : null);
  function adoptPlan() {
    const plan = pl.plans[pl.idx]; if (!plan) return;
    local.route = { date: pl.date, mode: pl.ctx.mode, name: plan.name, at: Date.now(), steps: plan.steps.map((s) => ({ ...s, from: slimPlace(s.from), to: slimPlace(s.to), place: slimPlace(s.place), transit: (s.transit || []).map((x) => ({ id: x.id, title: x.title, work: x.work, chunk: x.chunk })) })) };
    saveLocal(); closeSheets(); show('now');
    setTimeout(() => { const el = $('#routeCard'); if (el && !el.hidden) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    const deps = plan.steps.filter((s) => s.type === 'move').length;
    toast(deps ? `Journée organisée. Ajouter les ${deps} rappels de départ à ton calendrier ?` : 'Journée organisée.', deps ? routeToCalendar : null, '📅 Ajouter');
  }
  function routeToCalendar() {
    const r = local.route; if (!r) return;
    const evs = P.planToEvents({ steps: r.steps.filter((s) => s.type !== 'task' && s.type !== 'errand' || byId(s.id)) }, r.date, r.mode);
    if (!evs.length) { toast('Rien à ajouter'); return; }
    downloadICS(evs, `journee-${r.date}.ics`);
    toast('Ouvre le fichier : chaque départ sonnera 10 min avant et à l\'heure');
  }
  function currentRoute(n) {
    const r = local.route;
    if (!r || !Array.isArray(r.steps)) return null;
    const today = C.ymd(n), tomorrow = C.ymd(C.addDays(n, 1));
    if (r.date < today) { local.route = null; saveLocal(); return null; }
    return r.date === today || r.date === tomorrow ? r : null;
  }
  function renderRoute(n) {
    const r = currentRoute(n);
    const el = $('#routeCard');
    if (!r) { el.hidden = true; el.innerHTML = ''; return false; }
    const isToday = r.date === C.ymd(n);
    const cur = minNow(n);
    const next = isToday ? r.steps.find((s) => s.type === 'move' && s.dep >= cur - 5) : null;
    let banner = '';
    if (next && next.dep - cur <= 90) {
      const left = next.dep - cur;
      banner = `<div class="route-go ${left <= 15 ? 'hot' : ''}">${(P.MODES[r.mode] || P.MODES.transports).ico} <b>Pars à ${P.hm(next.dep)}</b> → ${esc(next.to ? next.to.label : '')} <span>${left > 0 ? `dans ${C.fmtDur(left)}` : 'maintenant'} · ≈ ${C.fmtDur(next.min)} de trajet</span></div>`;
    }
    const doneN = r.steps.filter((s) => (s.type === 'task' || s.type === 'errand') && byId(s.id) && byId(s.id).done).length;
    const allN = r.steps.filter((s) => (s.type === 'task' || s.type === 'errand') && byId(s.id)).length;
    el.hidden = false;
    el.innerHTML = `<div class="route-head"><div><div class="eyebrow">${isToday ? 'Ta journée organisée' : 'Ta journée de demain'} · ${esc(r.name || '')}</div>${allN ? `<div class="muted small">${doneN}/${allN} fait${doneN > 1 ? 's' : ''}</div>` : ''}</div>
      <div class="row tight"><button class="btn ghost" data-route-redo title="Recalculer à partir de maintenant">↻ Réorganiser</button><button class="btn ghost" data-route-cal>📅 Rappels</button><button class="icon-btn" data-route-clear aria-label="Retirer ce plan">✕</button></div></div>
      ${banner}<ol class="timeline">${timelineHTML(r.steps, r.mode, isToday, n)}</ol>`;
    return true;
  }
  // « Ta prochaine action » suit la journée organisée
  function routeNext(n, pool) {
    const r = currentRoute(n);
    if (!r || r.date !== C.ymd(n)) return null;
    const cur = minNow(n);
    const ids = new Set(pool.map((t) => t.id));
    const s = r.steps.find((x) => (x.type === 'task' || x.type === 'errand') && x.end > cur && ids.has(x.id));
    if (!s) return null;
    const t = byId(s.id);
    return { task: t, q: C.quadrant(t, state.profile, n), routeWhy: s.start > cur ? `prévu à ${P.hm(s.start)}` : 'au programme maintenant' };
  }

  // Réglages : mes lieux
  function renderPlaces() {
    fillPlaceList();
    const mine = state.profile.places || [];
    const rows = P.personalPlaces(state.profile).map((p) => {
      const own = mine.find((x) => x.id === p.id);
      const slot = P.PLACE_SLOTS.some((x) => x.id === p.id);
      return `<div class="place-row" data-pid="${esc(p.id)}">
        <div class="top">
          ${slot ? `<b class="place-name">${esc(p.name)}</b>` : `<input type="text" value="${esc(p.name)}" data-pf="name" maxlength="30" aria-label="Nom du lieu">`}
          <input type="text" list="placeList" value="${esc(own && own.label ? own.label : '')}" data-pf="city" placeholder="Ville (ex. Massy)" autocomplete="off" aria-label="Ville de ${esc(p.name)}">
          <button class="btn ghost" data-here="${esc(p.id)}" title="Utiliser ma position actuelle">📍 Ici</button>
          ${own && own.lat != null ? `<button class="icon-btn" data-del-place="${esc(p.id)}" aria-label="Effacer ce lieu">✕</button>` : ''}
        </div>
        <div class="muted small">${p.known ? `✓ ${esc(own.label || 'position enregistrée')}` : 'non renseigné'} · reconnu quand tu écris : ${esc(p.words.slice(0, 5).join(', '))}</div>
        ${slot ? '' : `<input type="text" value="${esc((own && own.aliases || []).join(', '))}" data-pf="aliases" placeholder="Autres mots pour ce lieu (ex. salle, basic fit)" maxlength="200">`}
      </div>`;
    });
    $('#places').innerHTML = rows.join('');
    const c = planCfg();
    $$('[data-pmode]').forEach((b) => b.classList.toggle('on', b.dataset.pmode === c.mode));
    $('#dayStart').value = c.dayStart; $('#dayEnd').value = c.dayEnd; $('#returnHome').checked = c.returnHome;
  }
  function upsertPlace(id, patch) {
    const list = Array.isArray(state.profile.places) ? state.profile.places : (state.profile.places = []);
    let p = list.find((x) => x.id === id);
    const slot = P.PLACE_SLOTS.find((x) => x.id === id);
    if (!p) { p = { id, name: slot ? slot.name : 'Lieu', aliases: [] }; list.push(p); }
    Object.assign(p, patch);
    const clean = C.sanitizePlace(p);
    list.splice(list.indexOf(p), 1, clean);
    state.settingsUpdatedAt = Date.now(); save();
  }
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) { reject(new Error('indispo')); return; }
      navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }), reject, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
    });
  }
  function bindPlanner() {
    $('#organize').addEventListener('click', () => openPlanner());
    $('#plDays').addEventListener('click', (e) => { const b = e.target.closest('[data-plday]'); if (!b) return; pl.date = b.dataset.plday; pl.start = ''; pl.seed = 1; pl.seen = new Set(); renderPlanner(); });
    $('#plTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-pltab]'); if (!b) return; pl.idx = +b.dataset.pltab; renderPlanner(true); });
    $('#plShuffle').addEventListener('click', () => {
      pl.plans.forEach((p) => pl.seen.add(p.coarse));
      pl.seed += 1;
      renderPlanner();
      if (pl.repeated) toast("Pas d'autre façon vraiment différente : tes contraintes laissent peu de choix");
      else toast('Nouvelles idées');
    });
    $('#plAdopt').addEventListener('click', adoptPlan);
    $('#plStart').addEventListener('change', () => { pl.start = $('#plStart').value || ''; pl.seen = new Set(); renderPlanner(); });
    $('#plFrom').addEventListener('change', async () => {
      const v = $('#plFrom').value;
      if (v === 'pos') {
        try { const p = await getPosition(); pl.pos = { ...p, label: 'Ma position' }; pl.fromId = 'pos'; }
        catch (err) { toast('Position indisponible (autorise la localisation pour cette app)'); pl.fromId = 'auto'; }
      } else pl.fromId = v;
      pl.seen = new Set(); renderPlanner();
    });
    $$('[data-plmode]').forEach((b) => b.addEventListener('click', () => { setPlanCfg({ mode: b.dataset.plmode }); pl.seen = new Set(); renderPlanner(); }));
    // Réglages
    $$('[data-pmode]').forEach((b) => b.addEventListener('click', () => { setPlanCfg({ mode: b.dataset.pmode }); renderPlaces(); }));
    $('#dayStart').addEventListener('change', () => { if ($('#dayStart').value) setPlanCfg({ dayStart: $('#dayStart').value }); });
    $('#dayEnd').addEventListener('change', () => { if ($('#dayEnd').value) setPlanCfg({ dayEnd: $('#dayEnd').value }); });
    $('#returnHome').addEventListener('change', () => setPlanCfg({ returnHome: $('#returnHome').checked }));
    $('#places').addEventListener('change', (e) => {
      const row = e.target.closest('[data-pid]'); if (!row) return;
      const id = row.dataset.pid, f = e.target.dataset.pf;
      if (f === 'city') {
        const v = e.target.value.trim();
        if (!v) return;
        const c = P.communeByName(v);
        if (!c) { toast('Ville inconnue (Île-de-France). Choisis-la dans la liste, ou utilise 📍 Ici'); return; }
        upsertPlace(id, { lat: c.lat, lon: c.lon, label: c.label }); toast(`Enregistré : ${c.label}`);
      } else if (f === 'name') upsertPlace(id, { name: e.target.value.trim() || 'Lieu' });
      else if (f === 'aliases') upsertPlace(id, { aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) });
      placeListFilled = false; renderPlaces();
    });
    $('#places').addEventListener('click', async (e) => {
      const h = e.target.closest('[data-here]');
      if (h) {
        try { const p = await getPosition(); upsertPlace(h.dataset.here, { lat: p.lat, lon: p.lon, label: 'Position enregistrée' }); toast('Position enregistrée'); renderPlaces(); }
        catch (err) { toast('Position indisponible (autorise la localisation pour cette app)'); }
        return;
      }
      const d = e.target.closest('[data-del-place]');
      if (d) {
        const list = state.profile.places || [];
        const i = list.findIndex((x) => x.id === d.dataset.delPlace);
        if (i >= 0) { const [old] = list.splice(i, 1); state.settingsUpdatedAt = Date.now(); save(); placeListFilled = false; renderPlaces(); toast('Lieu effacé', () => { list.push(old); state.settingsUpdatedAt = Date.now(); save(); renderPlaces(); }); }
      }
    });
    $('#addPlace').addEventListener('click', () => {
      const id = 'lieu-' + C.uid().slice(-6);
      (state.profile.places = state.profile.places || []).push({ id, name: 'Nouveau lieu', aliases: [] });
      state.settingsUpdatedAt = Date.now(); save(); renderPlaces();
      const inp = $(`[data-pid="${id}"] [data-pf="name"]`); if (inp) { inp.focus(); inp.select(); }
    });
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-go-places]')) { closeSheets(); show('settings', 'lieux'); return; }
      if (e.target.closest('[data-route-redo]')) { openPlanner(local.route && local.route.date); return; }
      if (e.target.closest('[data-route-cal]')) { routeToCalendar(); return; }
      if (e.target.closest('[data-route-clear]')) { const old = local.route; local.route = null; saveLocal(); renderNow(); toast('Plan retiré', () => { local.route = old; saveLocal(); renderNow(); }); }
    });
  }

  // ---------- Fiche mission : le détail derrière le titre court ----------
  let missionId = null, missionStatic = null, editingDetail = false, missionFrom = null, aiBusy = false;
  const aiReady = () => !!(local.ai && local.ai.on && local.ai.key);
  const { md, linkIcon } = UI; // mise en forme sûre du détail (ui.js)
  function openMission(id, from) {
    const t = byId(id); if (!t || t.deleted) return;
    missionId = id; missionStatic = null; editingDetail = false; missionFrom = from || null;
    closeSheets(); openSheet('#missionSheet'); renderMission();
    $('#missionSheet .sheet').scrollTop = 0;
  }
  function openMissionStatic(t) {
    missionId = null; missionStatic = t; editingDetail = false;
    closeSheets(); openSheet('#missionSheet'); renderMission();
  }
  function renderMission() {
    const live = missionId ? byId(missionId) : null;
    const t = live || missionStatic;
    if (!t) { closeSheets(); return; }
    const n = now();
    const ro = !live;
    const pr = C.stepProgress(t);
    const parts = [];
    $('#mEyebrow').innerHTML = `Fiche mission ${t.due ? dueChip(t) : ''}`;
    parts.push(`<h2 class="m-title" id="mTitle">${esc(t.title)}</h2>`);
    if (ro) parts.push('<div class="m-note">📎 Fiche ouverte depuis un rappel. Pour cocher les étapes, ouvre Cerveau Libre depuis ton écran d\'accueil : la fiche à jour y est.</div>');
    else {
      const meta = [];
      const dom = C.getDomain(t, state.profile);
      meta.push(`<span class="pill dom" style="--dc:${esc(dom.color)}">${esc(dom.name)}</span>`);
      if (t.time) meta.push(`<span class="pill">🕑 ${esc(t.time.replace(':', 'h'))}</span>`);
      meta.push(`<span class="pill">${esc(C.fmtDur(t.durationMin))}</span>`);
      const pl = P.placeOf(t, state.profile);
      if (pl) meta.push(`<span class="pill">📍 ${esc(pl.label)}</span>`);
      if (t.person) meta.push(`<span class="pill">👤 ${esc(t.person)}</span>`);
      parts.push(`<div class="m-meta">${meta.join('')}</div>`);
      if (!C.isPeriod(t) && !t.done) parts.push(`<div class="m-why">${esc(C.QUADRANTS[C.quadrant(t, state.profile, n)].name)} · ${esc(C.explain(t, state.profile, n))}</div>`);
      if (t.pinned) parts.push('<div class="m-banner pin">📌 Épinglée : elle passe devant tout le reste jusqu\'à ce qu\'elle soit faite.</div>');
      if (t.waitingFor) {
        const f = C.followUpDate(t);
        const waiting = C.isWaiting(t, n);
        parts.push(`<div class="m-banner wait">⏳ En attente de <b>${esc(t.waitingFor.who)}</b>${t.waitingFor.since ? ` depuis le ${esc(C.fmtDay(t.waitingFor.since))}` : ''}. ${waiting ? `Relance prévue le ${esc(C.fmtDay(f))} : d'ici là, elle sort de ta liste d'actions.` : '<b>C\'est le moment de relancer.</b>'}
          <div class="row tight"><button class="btn ghost" data-m="wait-done">C'est reçu, je reprends</button><button class="btn ghost" data-m="wait-relance">J'ai relancé (+3 j)</button></div></div>`);
      }
    }
    // Étapes
    if (pr || !ro) {
      const tplN = !pr && !ro ? C.missionTemplate(t.title + ' ' + (t.raw || ''), state.profile).length : 0;
      parts.push(`<section class="m-sec"><h3>Étapes ${pr ? `<span class="muted">${pr.done}/${pr.total}</span>` : ''}</h3>
        ${pr ? `<div class="m-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done}"><i style="width:${Math.round(pr.done / pr.total * 100)}%"></i></div>` : ''}
        ${pr ? `<ul class="m-steps">${t.steps.map((x) => `<li class="${x.done ? 'done' : ''}${pr.next && pr.next.id === x.id ? ' next' : ''}">${ro ? `<span class="m-box">${x.done ? '☑' : '☐'}</span>` : `<button class="m-box" data-step="${esc(x.id)}" aria-label="${x.done ? 'Décocher' : 'Cocher'} : ${esc(x.text)}">${x.done ? '✓' : ''}</button>`}<span class="m-step-t">${esc(x.text)}</span>${ro ? '' : `<button class="icon-btn small" data-step-del="${esc(x.id)}" aria-label="Retirer cette étape">✕</button>`}</li>`).join('')}</ul>` : ''}
        ${ro ? '' : `<div class="m-add"><input id="mStepNew" maxlength="200" placeholder="+ Ajouter une étape (Entrée)" aria-label="Nouvelle étape">${tplN ? `<button class="btn ghost" data-m="suggest">✨ Proposer ${tplN} étapes</button>` : ''}${pr && pr.total >= 2 ? '<button class="btn ghost" data-m="save-tpl" title="Réutiliser ces étapes pour les prochaines missions du même genre">💾 En faire un modèle</button>' : ''}</div>`}
      </section>`);
    }
    // Détail
    if (t.detail || !ro) {
      const long = t.detail && t.detail.split('\n').length > 22;
      parts.push(`<section class="m-sec"><h3>Détail ${ro ? '' : `<span class="row tight">${aiReady() && !t.done ? `<button class="btn ghost small" data-m="ai-develop" ${aiBusy ? 'disabled' : ''} title="Gemini rédige l'objectif, ce qu'il faut vérifier et les étapes">${aiBusy ? '✨ Gemini réfléchit…' : '✨ Développer'}</button>` : ''}<button class="btn ghost small" data-m="detail-edit">${editingDetail ? 'Fermer' : t.detail ? '✏️ Modifier' : '✏️ Écrire'}</button></span>`}</h3>
        ${aiBusy ? UI.skeleton('lines', 5) : ''}${editingDetail ? `<textarea id="mDetail" rows="10" maxlength="20000" placeholder="Contexte, consignes, ce qui est attendu, qui contacter… (# titre, - liste, **gras**, liens)">${esc(t.detail || '')}</textarea><div class="row tight"><button class="btn primary" data-m="detail-save">Enregistrer</button></div>`
          : t.detail ? `<div class="m-detail md${long ? ' clamp' : ''}">${md(t.detail)}</div>${long ? '<button class="btn ghost small" data-m="unclamp">Voir tout</button>' : ''}` : '<p class="muted small">Rien pour l\'instant. Le titre reste court ; tout le reste vit ici.</p>'}
      </section>`);
    }
    // Liens
    if ((t.links && t.links.length) || !ro) {
      parts.push(`<section class="m-sec"><h3>Liens et fichiers</h3>
        ${t.links && t.links.length ? `<ul class="m-links">${t.links.map((l, i) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${linkIcon(l.url)} ${esc(l.label)}</a>${ro ? '' : `<button class="icon-btn small" data-link-del="${i}" aria-label="Retirer ce lien">✕</button>`}</li>`).join('')}</ul>` : ''}
        ${ro ? '' : '<div class="m-add"><input id="mLinkUrl" type="url" inputmode="url" maxlength="2000" placeholder="Coller un lien (Drive, mail, site de l\'école…)" aria-label="Adresse du lien"><input id="mLinkLabel" maxlength="80" placeholder="Nom (facultatif)" aria-label="Nom du lien"><button class="btn ghost" data-m="link-add">Ajouter</button></div>'}
      </section>`);
    }
    if (!ro) {
      const f = t.reminderFreq || 'once';
      parts.push(`<section class="m-sec"><h3>Me le rappeler</h3>
        <div class="row tight" role="group" aria-label="Fréquence du rappel">
          ${[['once', 'Une fois'], ['day', 'Chaque jour'], ['week', 'Chaque semaine']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-freq="${k}">${l}</button>`).join('')}
          ${f !== 'once' ? `<label class="inline small">à <input type="time" id="mRemTime" value="${esc(t.reminderTime || '09:00')}"></label>` : ''}
        </div>
        <p class="muted small">${f === 'once' ? 'Un rappel le jour de l\'échéance.' : `Un rappel court ${f === 'day' ? 'chaque jour' : 'chaque semaine'}${t.due ? ` jusqu'au ${esc(C.fmtDay(t.due))}` : ' (30 fois)'}, avec la prochaine étape et un lien vers cette fiche.`}</p>
        <button class="btn" data-m="ics">📅 Mettre les rappels dans mon calendrier</button>
      </section>`);
      parts.push(`<div class="m-actions">
        ${t.done ? `<button class="btn" data-m="reopen">Rouvrir</button>` : `<button class="btn primary" data-m="focus">▶ Focus</button><button class="btn ok" data-m="done">C'est fait ✓</button>`}
        <button class="btn ghost" data-m="pin">${t.pinned ? 'Désépingler' : '📌 Épingler'}</button>
        ${t.waitingFor ? '' : '<button class="btn ghost" data-m="wait">⏳ J\'attends quelqu\'un</button>'}
        <button class="btn ghost" data-m="edit">✏️ Date, durée, domaine…</button>
        ${missionFrom === 'hist' ? '<button class="btn ghost" data-m="back-hist">← Historique</button>' : ''}
      </div>`);
    } else if (t.links && t.links.length === 0 && !t.detail && !pr) parts.push('<p class="muted">Pas d\'autre détail pour cette mission.</p>');
    $('#mBody').innerHTML = parts.join('');
  }
  function mTask() { return missionId ? byId(missionId) : null; }
  function mSave(t) { touch(t); save(); renderMission(); render(); }
  function toggleStep(id, sid) {
    const t = byId(id); if (!t || !t.steps) return;
    const st = t.steps.find((x) => x.id === sid); if (!st) return;
    st.done = !st.done; touch(t); save();
    if (missionId === id) renderMission();
    render();
    const pr = C.stepProgress(t);
    if (st.done && pr.done === pr.total && !t.done) toast('Toutes les étapes sont faites. Mission terminée ?', () => toggleDone(id), "C'est fait ✓");
    else if (st.done && pr.next) toast(`✓ Étape faite. Suivante : ${pr.next.text}`);
  }
  function addStep() {
    const t = mTask(); const inp = $('#mStepNew'); if (!t || !inp) return;
    const v = inp.value.trim(); if (!v) return;
    t.steps = (t.steps || []).concat(C.makeSteps([v.slice(0, 200)])).slice(0, 40);
    mSave(t);
    const again = $('#mStepNew'); if (again) again.focus();
  }
  function bindMission() {
    $('#mBody').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target.id === 'mStepNew') { e.preventDefault(); addStep(); }
      if (e.target.id === 'mLinkUrl' || e.target.id === 'mLinkLabel') { e.preventDefault(); $('[data-m="link-add"]').click(); }
    });
    $('#mBody').addEventListener('change', (e) => {
      if (e.target.id === 'mRemTime') { const t = mTask(); if (t && e.target.value) { t.reminderTime = e.target.value; mSave(t); } }
    });
    $('#mBody').addEventListener('click', (e) => {
      const t = mTask();
      const st = e.target.closest('[data-step]');
      if (st && t) { toggleStep(t.id, st.dataset.step); return; }
      const sd = e.target.closest('[data-step-del]');
      if (sd && t) { const before = snapshot(t); t.steps = t.steps.filter((x) => x.id !== sd.dataset.stepDel); if (!t.steps.length) delete t.steps; mSave(t); toast('Étape retirée', () => { restore(t, before); mSave(t); }); return; }
      const ld = e.target.closest('[data-link-del]');
      if (ld && t) { const before = snapshot(t); t.links.splice(+ld.dataset.linkDel, 1); if (!t.links.length) delete t.links; mSave(t); toast('Lien retiré', () => { restore(t, before); mSave(t); }); return; }
      const fq = e.target.closest('[data-freq]');
      if (fq && t) { if (fq.dataset.freq === 'once') delete t.reminderFreq; else t.reminderFreq = fq.dataset.freq; mSave(t); return; }
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const act = b.dataset.m;
      if (act === 'unclamp') { const d = $('#mBody .m-detail'); if (d) d.classList.remove('clamp'); b.remove(); return; }
      if (!t) return;
      if (act === 'suggest') { t.steps = C.makeSteps(C.missionTemplate(t.title + ' ' + (t.raw || ''), state.profile)); mSave(t); toast('Étapes proposées : retire ou ajoute ce que tu veux'); }
      else if (act === 'save-tpl') { saveAsTemplate(t); }
      else if (act === 'ai-develop') { aiDevelop(t); }
      else if (act === 'back-hist') { openHist(); }
      else if (act === 'detail-edit') { editingDetail = !editingDetail; renderMission(); if (editingDetail) $('#mDetail').focus(); }
      else if (act === 'detail-save') { const v = $('#mDetail').value.replace(/\r/g, '').trim().slice(0, 20000); if (v) t.detail = v; else delete t.detail; editingDetail = false; mSave(t); toast('Détail enregistré'); }
      else if (act === 'link-add') {
        const clean = C.sanitizeTask({ id: 'x', title: 'x', links: [{ url: $('#mLinkUrl').value.trim(), label: $('#mLinkLabel').value.trim() }] });
        if (!clean.links) { toast('Lien non valide : il doit commencer par https://, mailto: ou tel:'); return; }
        t.links = (t.links || []).concat(clean.links).slice(0, 20); mSave(t);
      }
      else if (act === 'ics') {
        if (!t.due && (t.reminderFreq || 'once') === 'once') { toast("Choisis d'abord une échéance (✏️ Date…), ou un rappel chaque jour"); return; }
        const evs = [];
        if (C.isPeriod(t)) evs.push(...C.periodToEvents(t));
        else if (t.due) evs.push(C.taskToEvent(t, state.profile, now()));
        const rem = C.reminderEvent(t, now()); if (rem) evs.push(rem);
        downloadICS(evs, 'rappel.ics');
        toast('Ouvre le fichier : chaque rappel contient la fiche et un lien pour y revenir');
      }
      else if (act === 'focus') { closeSheets(); startFocus(t.id); }
      else if (act === 'done' || act === 'reopen') { closeSheets(); toggleDone(t.id); }
      else if (act === 'pin') {
        const was = t.pinned;
        state.tasks.forEach((x) => { if (x.pinned && x.id !== t.id) { delete x.pinned; touch(x); } }); // une seule épinglée à la fois
        if (was) delete t.pinned; else t.pinned = true;
        mSave(t); toast(was ? 'Désépinglée' : 'Épinglée : elle devient ta prochaine action');
      }
      else if (act === 'wait') {
        const who = (prompt('En attente de qui ? (ex. Karim, la CAF, le prof)') || '').trim().slice(0, 60);
        if (!who) return;
        t.waitingFor = { who, since: C.ymd(now()), followUp: C.ymd(C.addDays(now(), 3)) };
        mSave(t); toast(`En attente de ${who} : elle revient dans ta liste le ${C.fmtDay(t.waitingFor.followUp)} pour relancer`);
      }
      else if (act === 'wait-done') { delete t.waitingFor; mSave(t); toast('Reprise : elle revient dans ta liste'); }
      else if (act === 'wait-relance') { t.waitingFor = { ...t.waitingFor, since: C.ymd(now()), followUp: C.ymd(C.addDays(now(), 3)) }; mSave(t); toast(`Relancé. Prochaine relance le ${C.fmtDay(t.waitingFor.followUp)}`); }
      else if (act === 'edit') { closeSheets(); openEdit(t.id); }
    });
    window.addEventListener('hashchange', openFromLink);
  }
  // Lien d'un rappel : #m=<fiche>. Si la tâche est sur cet appareil, on ouvre la fiche vivante ; sinon la copie du lien.
  function openFromLink() {
    const m = location.hash.match(/^#m=([A-Za-z0-9_-]{4,12000})$/);
    if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* rien */ }
    const d = C.decodeMission(m[1]);
    if (!d) { toast('Ce lien de fiche est abîmé'); return; }
    const live = byId(d.id);
    if (live && !live.deleted) openMission(live.id); else openMissionStatic(d);
  }

  // ---------- Mes modèles d'étapes ----------
  let openTpl = null;
  const tplWords = (txt) => txt.split(',').map((x) => x.trim()).filter(Boolean);
  function renderTemplates() {
    const list = C.templatesFor(state.profile);
    const hidden = (state.profile.templates || []).filter((m) => m.off).map((m) => C.BUILTIN_TEMPLATES.find((b) => b.id === m.id)).filter(Boolean);
    $('#templates').innerHTML = list.map((m) => `<details class="tpl-row" data-tid="${esc(m.id)}" ${openTpl === m.id ? 'open' : ''}>
        <summary><b>${esc(m.name)}</b> <span class="muted small">${m.steps.length} étapes${m.own ? ' · à toi' : m.edited ? ' · modifié' : ''}</span></summary>
        <label>Nom <input data-tf="name" maxlength="60" value="${esc(m.name)}"></label>
        <label>Mots déclencheurs <small>(séparés par des virgules)</small> <input data-tf="keywords" maxlength="600" value="${esc(m.keywords.join(', '))}"></label>
        <label>Étapes <small>(une par ligne)</small> <textarea data-tf="steps" rows="${Math.min(10, m.steps.length + 1)}">${esc(m.steps.join('\n'))}</textarea></label>
        <label class="inline small">Durée habituelle <input data-tf="min" type="number" min="5" max="1440" step="5" value="${m.min || ''}"> min</label>
        <div class="row tight">
          <button class="btn primary" data-tpl-save>Enregistrer</button>
          ${m.own ? '<button class="btn ghost" data-tpl-del>Supprimer</button>' : `${m.edited ? '<button class="btn ghost" data-tpl-reset>Rétablir l\'original</button>' : ''}<button class="btn ghost" data-tpl-hide>Ne plus proposer</button>`}
        </div>
      </details>`).join('') + (hidden.length ? `<p class="muted small">Masqués : ${hidden.map((b) => `<button class="btn ghost small" data-tpl-show="${esc(b.id)}">${esc(b.name)} ↺</button>`).join(' ')}</p>` : '');
  }
  function putTemplate(m) {
    const clean = C.sanitizeTemplate(m);
    if (!clean) return false;
    const list = state.profile.templates = (state.profile.templates || []).filter((x) => x.id !== clean.id);
    list.unshift(clean);
    state.settingsUpdatedAt = Date.now(); save();
    return true;
  }
  function dropTemplate(id) {
    state.profile.templates = (state.profile.templates || []).filter((x) => x.id !== id);
    if (!state.profile.templates.length) delete state.profile.templates;
    state.settingsUpdatedAt = Date.now(); save();
  }
  function saveAsTemplate(t) {
    const guess = C.findTemplate(t.title + ' ' + (t.raw || ''), state.profile);
    const words = prompt('Ce modèle sera proposé quand une tâche contient… (mots séparés par des virgules)', guess ? guess.keywords.slice(0, 4).join(', ') : C.norm(t.title).split(' ').filter((w) => w.length > 3).slice(0, 2).join(' '));
    if (words === null) return;
    const kw = tplWords(words);
    if (!kw.length) { toast('Indique au moins un mot déclencheur'); return; }
    const id = guess && !guess.own ? guess.id : 'mod-' + C.uid().slice(-6);
    const ok = putTemplate({ id, name: guess ? guess.name : t.title.slice(0, 60), keywords: kw, steps: t.steps.map((x) => x.text), min: t.durationMin });
    toast(ok ? `Modèle enregistré : les prochaines missions avec « ${kw[0]} » auront ces ${t.steps.length} étapes` : 'Modèle non valide');
  }
  function bindTemplates() {
    $('#templates').addEventListener('toggle', (e) => { const d = e.target.closest && e.target.closest('[data-tid]'); if (d && d.open) openTpl = d.dataset.tid; }, true);
    $('#templates').addEventListener('click', (e) => {
      const row = e.target.closest('[data-tid]');
      const show1 = e.target.closest('[data-tpl-show]');
      if (show1) { dropTemplate(show1.dataset.tplShow); renderTemplates(); toast('Modèle réaffiché'); return; }
      if (!row) return;
      const id = row.dataset.tid;
      const f = (k) => row.querySelector(`[data-tf="${k}"]`).value;
      if (e.target.closest('[data-tpl-save]')) {
        const ok = putTemplate({ id, name: f('name'), keywords: tplWords(f('keywords')), steps: f('steps').split('\n'), min: f('min') ? +f('min') : undefined });
        openTpl = id; renderTemplates(); toast(ok ? 'Modèle enregistré' : 'Il faut au moins un mot déclencheur et une étape');
      } else if (e.target.closest('[data-tpl-del]')) {
        const before = (state.profile.templates || []).find((x) => x.id === id);
        dropTemplate(id); renderTemplates(); toast('Modèle supprimé', () => { putTemplate(before); renderTemplates(); });
      } else if (e.target.closest('[data-tpl-reset]')) { dropTemplate(id); openTpl = id; renderTemplates(); toast("Modèle d'origine rétabli"); }
      else if (e.target.closest('[data-tpl-hide]')) {
        state.profile.templates = (state.profile.templates || []).filter((x) => x.id !== id).concat([{ id, off: true }]);
        state.settingsUpdatedAt = Date.now(); save(); renderTemplates(); toast('Ce modèle ne sera plus proposé', () => { dropTemplate(id); renderTemplates(); });
      }
    });
    $('#addTpl').addEventListener('click', () => {
      const id = 'mod-' + C.uid().slice(-6);
      putTemplate({ id, name: 'Nouveau modèle', keywords: ['mot declencheur'], steps: ['Première étape', 'Deuxième étape'] });
      openTpl = id; renderTemplates();
      const inp = $(`[data-tid="${id}"] [data-tf="name"]`); if (inp) { inp.focus(); inp.select(); }
    });
  }

  // « ✨ Développer avec Gemini » : rédige objectif, points à vérifier et étapes, sans rien inventer
  async function aiDevelop(t) {
    if (aiBusy) return;
    const work = (t.domainId || '') === 'alternance';
    if (!local.aiDevelopOk || work) {
      const msg = work
        ? "Mission « Alternance » : le titre et le détail vont partir chez Google (Gemini, offre gratuite, qui peut servir à améliorer leurs modèles). N'envoie rien de confidentiel : noms de clients, prix, appels d'offres. Continuer ?"
        : "Le titre et le détail de cette mission vont être envoyés à Google (Gemini, offre gratuite, qui peut servir à améliorer leurs modèles). À éviter pour tout ce qui est confidentiel. Continuer ?";
      if (!confirm(msg)) return;
      if (!work) { local.aiDevelopOk = true; saveLocal(); }
    }
    aiBusy = true; if (missionId === t.id) renderMission();
    try {
      const out = await callGemini(C.aiDevelopPrompt(t, state.profile, now()));
      const patch = C.applyAiDevelop(t, out);
      if (!patch) throw new Error('réponse vide');
      const before = snapshot(t);
      Object.assign(t, patch); touch(t); save(); render();
      toast(patch.steps ? 'Mission développée : relis et ajuste' : 'Détail ajouté (tes étapes déjà commencées sont gardées)', () => { restore(t, before); touch(t); save(); render(); if (missionId === t.id) renderMission(); });
    } catch (err) {
      toast(`Gemini n'a pas répondu (${String(err.message || err).slice(0, 60)}). Rien n'a changé.`);
    } finally {
      aiBusy = false; if (missionId === t.id) renderMission();
    }
  }

  // ---------- Historique des missions terminées ----------
  let histDom = '';
  function openHist() { closeSheets(); openSheet('#histSheet'); renderHist(); }
  function renderHist() {
    const n = now();
    const all = state.tasks.filter((t) => t.done && !t.deleted);
    const monthStart = new Date(n.getFullYear(), n.getMonth(), 1).getTime();
    const weekStart = C.startOfDay(C.addDays(n, -((n.getDay() + 6) % 7))).getTime();
    $('#hStats').textContent = all.length
      ? `${all.length} mission${all.length > 1 ? 's' : ''} terminée${all.length > 1 ? 's' : ''} · ${all.filter((t) => (t.doneAt || 0) >= monthStart).length} ce mois-ci · ${all.filter((t) => (t.doneAt || 0) >= weekStart).length} cette semaine`
      : 'Rien de terminé pour l\'instant.';
    const used = new Set(all.map((t) => t.domainId || 'autre'));
    const doms = state.profile.domains.filter((d) => used.has(d.id));
    $('#hDoms').innerHTML = doms.length > 1 ? [`<button class="chip ${histDom ? '' : 'on'}" data-hdom="">Tout</button>`, ...doms.map((d) => `<button class="chip ${histDom === d.id ? 'on' : ''}" data-hdom="${esc(d.id)}">${esc(d.name)}</button>`)].join('') : '';
    const { groups } = C.historyGroups(state.tasks, { q: $('#hSearch').value, domainId: histDom });
    $('#hList').innerHTML = groups.length ? groups.map((g) => `<h3 class="h-month">${esc(g.label)} <small>${g.items.length}</small></h3><ul class="h-items">${g.items.map((t) => {
      const pr = C.stepProgress(t); const dom = C.getDomain(t, state.profile);
      const when = t.doneAt ? C.fmtDay(C.ymd(new Date(t.doneAt)), true) : '';
      return `<li><button class="h-item" data-hist="${esc(t.id)}"><span class="h-t">${esc(t.title)}</span><span class="muted small">${esc(when)} · <span class="pill dom" style="--dc:${esc(dom.color)}">${esc(dom.name)}</span>${pr ? ` · ☑ ${pr.done}/${pr.total}` : ''}${t.detail || (t.links && t.links.length) ? ' · 📝' : ''}</span></button></li>`;
    }).join('')}</ul>`).join('') : `<p class="muted">${$('#hSearch').value || histDom ? 'Aucun résultat.' : ''}</p>`;
  }
  function bindHist() {
    $('#openHist').addEventListener('click', openHist);
    $('#hSearch').addEventListener('input', renderHist);
    $('#hDoms').addEventListener('click', (e) => { const b = e.target.closest('[data-hdom]'); if (!b) return; histDom = b.dataset.hdom; renderHist(); });
    $('#hList').addEventListener('click', (e) => { const b = e.target.closest('[data-hist]'); if (b) openMission(b.dataset.hist, 'hist'); });
  }

  // ---------- Bilan de la semaine ----------
  const reviewKey = (n) => C.ymd(n.getDay() === 1 ? C.addDays(n, -1) : n);
  function renderReviewBanner(n) {
    const el = $('#reviewBanner');
    const when = (n.getDay() === 0 && n.getHours() >= 17) || n.getDay() === 1;
    const r = when && local.reviewSeen !== reviewKey(n) ? C.weekReview(state.tasks, state.profile, n) : null;
    if (!r || (!r.done.length && !r.slipped.length && !r.days.length)) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<span>🗓 <b>Ton bilan de la semaine est prêt</b> <small>2 min</small></span><span class="row tight"><button class="btn primary small" data-open-review>Voir</button><button class="icon-btn small" data-review-skip aria-label="Plus tard">✕</button></span>`;
  }
  let lastReview = null;
  function openReview() {
    const n = now();
    local.reviewSeen = reviewKey(n); saveLocal();
    closeSheets(); openSheet('#reviewSheet'); renderReview();
  }
  function renderReview() {
    const n = now();
    const r = lastReview = C.weekReview(state.tasks, state.profile, n);
    const st = r.stats;
    const max = Math.max(1, ...st.byDomain.map((d) => d.minutes));
    const parts = [`<p class="rv-summary">${esc(r.summary)}</p>`];
    parts.push(`<section class="m-sec"><h3>✅ Fait <span class="muted">${st.doneCount} · ${esc(st.doneMinutes ? C.fmtDur(st.doneMinutes) : '0')}</span></h3>
      ${st.byDomain.map((d) => `<div class="bar"><span class="lbl">${esc(d.name)} · ${d.count}</span><span class="track"><span class="fill" style="width:${Math.round((d.minutes / max) * 100)}%;background:${esc(d.color)}"></span></span></div>`).join('')}
      ${r.done.length ? `<ul class="rv-list">${r.done.slice(0, 6).map((t) => `<li>✓ ${esc(t.title)}</li>`).join('')}${r.done.length > 6 ? `<li class="muted">… et ${r.done.length - 6} autre${r.done.length - 6 > 1 ? 's' : ''}</li>` : ''}</ul>` : '<p class="muted small">Rien de coché cette semaine : ce n\'est pas grave, on repart de là où tu es.</p>'}
    </section>`);
    if (r.slipped.length) parts.push(`<section class="m-sec"><h3>⚠️ A glissé <span class="muted">${r.slipped.length}</span></h3>
      <p class="muted small">Pour chacune, décide en un geste : la caser, ou la lâcher.</p>
      <ul class="rv-slip">${r.slipped.map((t) => `<li><div><b data-edit="${esc(t.id)}">${esc(t.title)}</b><span class="muted small">${t.due && C.daysLeft(t, n) < 0 ? ` · échéance dépassée (${esc(C.fmtDay(t.due))})` : ''}${(t.snoozes || 0) >= 2 ? ` · reportée ${t.snoozes} fois` : ''}</span></div>
        <div class="row tight"><button class="btn ghost small" data-rv="demain" data-id="${esc(t.id)}">Demain</button><button class="btn ghost small" data-rv="semaine" data-id="${esc(t.id)}">Lundi pro</button><button class="btn ghost small danger" data-rv="lacher" data-id="${esc(t.id)}">Lâcher</button></div></li>`).join('')}</ul>
    </section>`);
    if (r.waiting.length) parts.push(`<section class="m-sec"><h3>⏳ En attente <span class="muted">${r.waiting.length}</span></h3><ul class="rv-list">${r.waiting.map((w) => `<li><span data-edit="${esc(w.task.id)}">${esc(w.task.title)}</span> <span class="muted small">· ${esc(w.task.waitingFor.who)} · ${w.due ? '<b>à relancer maintenant</b>' : `relance ${esc(C.fmtDay(w.followUp))}`}</span></li>`).join('')}</ul></section>`);
    parts.push(`<section class="m-sec"><h3>📅 Les 7 prochains jours</h3>${r.days.length ? `<ul class="rv-days">${r.days.map((d) => `<li class="${d.heavy ? 'heavy' : ''}"><b>${esc(C.fmtDay(d.date, true))}</b>${d.heavy ? ` <span class="tag">chargé · ${esc(C.fmtDur(d.load))}</span>` : ''}<div class="muted small">${[...d.periods.map((p) => '📅 ' + esc(p.title)), ...d.items.map((t) => `<span data-edit="${esc(t.id)}">${esc(t.title)}</span>`)].join(' · ')}</div></li>`).join('')}</ul>${r.days.some((d) => d.heavy) ? '<p class="muted small">Un jour chargé ? Avance une tâche aujourd\'hui ou demain, ou utilise « Organiser ma journée » la veille.</p>' : ''}` : '<p class="muted small">Aucune échéance dans les 7 jours.</p>'}</section>`);
    $('#rvBody').innerHTML = parts.join('');
  }
  function bindReview() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-review]')) { openReview(); return; }
      if (e.target.closest('[data-review-skip]')) { local.reviewSeen = reviewKey(now()); saveLocal(); renderNow(); toast('Bilan rangé : il reste dans Agenda › Tes 7 derniers jours'); }
    });
    $('#rvBody').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rv]');
      if (b) {
        const id = b.dataset.id, act = b.dataset.rv;
        if (act === 'lacher') deleteTask(id); else snoozeTask(id, act === 'demain' ? 'demain' : 'semaine');
        openSheet('#reviewSheet'); renderReview();
        return;
      }
      const ed = e.target.closest('[data-edit]');
      if (ed) openMission(ed.dataset.edit);
    });
    $('#rvCopy').addEventListener('click', async () => {
      const txt = C.reviewText(lastReview || C.weekReview(state.tasks, state.profile, now()));
      try { await navigator.clipboard.writeText(txt); toast('Bilan copié : colle-le où tu veux'); }
      catch (err) { prompt('Copie le bilan :', txt); }
    });
    $('#rvPlan').addEventListener('click', () => openPlanner(C.ymd(C.addDays(now(), 1))));
  }

  // ---------- Boîte de réception : raccourci Siri, partage, autre appareil ----------
  const ghApi = gh.api;
  let inboxBusy = false;
  async function pullInbox(manual) {
    if (!syncReady() || inboxBusy || !navigator.onLine) return 0;
    inboxBusy = true;
    try {
      const res = await ghApi('issues?state=open&per_page=30&sort=created&direction=asc');
      if (res.status === 401 || res.status === 403 || res.status === 404) { local.inboxState = 'droits'; saveLocal(); renderInboxStatus(); return 0; }
      if (!res.ok) throw new Error('GitHub ' + res.status);
      const lines = C.inboxLines(await res.json());
      local.inboxState = 'ok';
      const seen = new Set(local.inboxSeen || []);
      const n = now();
      const added = [];
      for (const l of lines) {
        if (!seen.has(l.number) && !byId(l.id)) {
          const t = C.analyze(l.title, state.profile, n);
          t.id = l.id; // même identifiant sur tous les appareils : jamais de doublon
          if (l.body) t.detail = (t.detail ? t.detail + '\n\n' : '') + l.body;
          state.tasks.push(t); added.push(t);
        }
        seen.add(l.number);
      }
      local.inboxSeen = [...seen].slice(-300); saveLocal();
      if (added.length) { save(); render(); toast(`📥 ${added.length} ajout${added.length > 1 ? 's' : ''} rangé${added.length > 1 ? 's' : ''} depuis Siri : ${added.map((t) => t.title).slice(0, 2).join(', ')}${added.length > 2 ? '…' : ''}`); }
      // On ferme les issues traitées (si ça échoue, l'identifiant évite tout doublon)
      for (const l of lines) await ghApi(`issues/${l.number}`, 'PATCH', { state: 'closed', state_reason: 'completed' }).catch(() => {});
      renderInboxStatus();
      return added.length;
    } catch (e) {
      local.inboxState = 'erreur'; renderInboxStatus();
      if (manual) toast('Boîte de réception : ' + e.message);
      return 0;
    } finally { inboxBusy = false; }
  }
  function renderInboxStatus() {
    const el = $('#inboxStatus'); if (!el) return;
    const { owner, repo } = local.sync;
    $('#inboxUrl').textContent = `https://api.github.com/repos/${(owner || 'TON-PSEUDO').trim()}/${(repo || 'TON-DEPOT').trim()}/issues`;
    if (!syncReady()) { el.className = 'status'; el.textContent = 'Active d\'abord la synchronisation ci-dessus.'; return; }
    el.className = 'status ' + (local.inboxState === 'ok' ? 'ok' : local.inboxState ? 'err' : '');
    el.textContent = local.inboxState === 'ok' ? 'Boîte de réception active ✓' : local.inboxState === 'droits' ? 'Ton jeton n\'a pas encore le droit « Issues : Read and write » (étape 1 du guide).' : local.inboxState === 'erreur' ? 'Boîte de réception injoignable pour l\'instant.' : 'Pas encore vérifiée : touche « Tester ».';
  }
  function bindInbox() {
    $('#copyInboxUrl').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#inboxUrl').textContent); toast('Adresse copiée'); } catch (e) { prompt('Copie l\'adresse :', $('#inboxUrl').textContent); } });
    $('#inboxTest').addEventListener('click', async () => {
      if (!syncReady()) { toast('Active d\'abord la synchronisation'); return; }
      try {
        const res = await ghApi('issues', 'POST', { title: 'Tester la boîte de réception Cerveau Libre', body: 'Ajout de test : tu peux cocher ou supprimer cette tâche.' });
        if (res.status === 401 || res.status === 403 || res.status === 404) { local.inboxState = 'droits'; saveLocal(); renderInboxStatus(); toast('Il manque le droit « Issues » au jeton (étape 1)'); return; }
        if (!res.ok) throw new Error('GitHub ' + res.status);
        const nb = await pullInbox(true);
        toast(nb ? 'Ça marche ✓ : la tâche de test vient d\'arriver' : 'Envoyé ; elle arrivera à la prochaine synchro');
      } catch (e) { toast('Test impossible : ' + e.message); }
    });
    ['syncOwner', 'syncRepo'].forEach((id) => $('#' + id).addEventListener('input', () => setTimeout(renderInboxStatus, 0)));
    renderInboxStatus();
  }
  function openFromQuery() {
    const q = new URLSearchParams(location.search);
    if (![...q.keys()].some((k) => ['ajout', 'titre', 'texte', 'lien'].includes(k))) return;
    const parts = ['ajout', 'titre', 'texte', 'lien'].map((k) => (q.get(k) || '').trim()).filter(Boolean);
    const uniq = parts.filter((p, i) => parts.indexOf(p) === i).join(' ').slice(0, 2000);
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* rien */ }
    $('#fab').click();
    if (uniq) { const ta = $('#dumpText'); ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + '\n' : '') + uniq; ta.focus(); }
  }

  // ---------- Démarrage ----------
  archivePeriods();
  bind();
  setupMic();
  show('now');
  if (local.focus) openFocus();
  if (syncReady()) syncNow(); else setDot('', 'Synchronisation désactivée');
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (w) => { if (!w) return; $('#updateBar').hidden = false; $('#updateGo').onclick = () => { w.postMessage('activer'); }; };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
    }).catch(() => {});
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading && !$('#updateBar').hidden) { reloading = true; location.reload(); } });
  }
  // « ?ajout » (raccourci, épinglage) et partage vers l'appli (PC, Android) : ouvre la saisie, déjà remplie
  openFromQuery();
  openFromLink();
})();
