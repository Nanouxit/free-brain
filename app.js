/* Cerveau Libre — interface. Tout est stocké sur l'appareil (localStorage) ;
 * synchronisation optionnelle via un fichier dans TON dépôt GitHub privé. */
(function () {
  'use strict';
  const C = window.Core;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

  // ---------- Stockage ----------
  const KEY = 'cerveau-libre.v1';
  const LKEY = 'cerveau-libre.local.v1'; // réglages propres à l'appareil (jetons), jamais synchronisés
  function lsGet(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast("Impossible d'enregistrer sur cet appareil"); return false; } }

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
  const byId = (id) => state.tasks.find((t) => t.id === id);
  function touch(t) { t.updatedAt = Date.now(); }

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg, undo, label) {
    const el = $('#toast');
    el.textContent = msg;
    if (undo) {
      const b = document.createElement('button');
      b.className = 'toast-undo'; b.textContent = label || 'Annuler';
      b.onclick = () => { undo(); el.classList.remove('show'); };
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 6000 : 2600);
  }
  const snapshot = (t) => JSON.parse(JSON.stringify(t));
  // Annuler : remet la tâche exactement dans son état d'avant (y compris les champs ajoutés depuis)
  function restore(t, before) {
    Object.keys(t).forEach((k) => { if (!(k in before)) delete t[k]; });
    Object.assign(t, before);
  }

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
    renderUpcoming();
    const pool = active().filter((t) => !skipped.has(t.id));
    // La prochaine action = la 1re tâche du plan du jour qui convient à ton énergie ; sinon le meilleur score.
    const energy = energyNow();
    const planFirst = C.dayPlan(pool, state.profile, n, 6, capacityNow(n)).find((r) => (energy !== 'basse' || r.task.durationMin <= 15) && !C.isFutureAppointment(r.task, n));
    const best = planFirst || C.nextAction(pool, state.profile, { avail: local.avail, energy }, n);
    const card = $('#nextCard');
    if (!best) {
      const any = actionable().length;
      card.className = 'next-card empty';
      card.innerHTML = any
        ? `<div class="eyebrow">Rien d'autre pour l'instant</div><div class="title">Tu as tout passé.</div><div class="actions" style="justify-content:center"><button class="btn" id="unskip">Revoir les tâches passées</button></div>`
        : `<div class="eyebrow">Tête vide</div><div class="title">Rien à faire. Profite.</div><div class="why">Touche + pour vider ta tête quand quelque chose arrive.</div>`;
    } else {
      const t = best.task;
      const Q = C.QUADRANTS[best.q];
      const partial = t.durationMin > local.avail ? ` — avance dessus ${C.fmtDur(local.avail)}` : '';
      card.className = 'next-card';
      card.style.borderLeftColor = Q.color;
      card.innerHTML = `${dueChip(t, true)}<div class="eyebrow" style="color:${Q.color}">Ta prochaine action · ${esc(Q.short)}</div>
        <div class="title" data-edit="${esc(t.id)}" title="Modifier">${esc(t.title)}${esc(partial)}</div>
        <div class="why">${esc(C.explain(t, state.profile, n))}</div>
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
    $('#plan').innerHTML = plan.length ? plan.map((r) => taskHTML(r.task, { frog: r.frog })).join('') : '<li class="muted">Aucune tâche importante ou urgente. Bien joué.</li>';
    $('#planToCal').hidden = !plan.length;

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
      ${st.doneCount ? `<p class="muted small">${st.importantDone} sur ${st.doneCount} étaient importantes ou urgentes.${st.overdue >= 3 ? ' Plusieurs tâches traînent : ouvre-les et utilise « Reporter » ou supprime ce qui n\'a plus de sens.' : ''}</p>` : ''}`;
  }

  function renderList() {
    renderStats();
    const n = now();
    const q = C.norm($('#search').value);
    const match = (t) => !q || C.norm(t.title).includes(q);
    const groups = C.agendaGroups(active().filter(match), state.profile, n);
    $('#allTasks').innerHTML = groups.length
      ? groups.map((g) => `<li class="group-h g-${esc(g.key)}"><span>${esc(g.label)}</span><small>${g.items.length}</small></li>${g.items.map((t) => taskHTML(t)).join('')}`).join('')
      : `<li class="muted">${q ? 'Aucun résultat.' : 'Rien à venir. Touche + pour vider ta tête.'}</li>`;
    const done = state.tasks.filter((t) => t.done && !t.deleted && match(t)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    $('#doneCount').textContent = done.length;
    $('#doneTasks').innerHTML = done.slice(0, 100).map((t) => taskHTML(t)).join('');
  }

  function renderSettings() {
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
  function show(view) {
    currentView = view;
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $('#fab').hidden = view === 'settings';
    render();
    window.scrollTo(0, 0);
  }

  // ---------- Actions sur les tâches ----------
  function toggleDone(id) {
    const t = byId(id); if (!t) return;
    const before = snapshot(t);
    t.done = !t.done; t.doneAt = t.done ? Date.now() : null; touch(t);
    let spawned = null;
    if (t.done && t.recur && !t.spawnedNext) {
      // Tâche récurrente : la prochaine occurrence est créée automatiquement
      const stamp = Date.now();
      spawned = Object.assign(snapshot(t), { id: C.uid(), done: false, doneAt: null, createdAt: stamp, updatedAt: stamp, due: C.nextOccurrence(t.recur, t.due, now()), manualQuadrant: null, spawnedNext: false, spawnedId: null });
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
    } else toast('Enregistré');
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
    t.deleted = true; t.title = ''; t.raw = ''; touch(t); // "pierre tombale" pour la synchro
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
    $('#focusTask').textContent = t.title;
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
  function openSheet(sel) { $(sel).hidden = false; }
  function closeSheets() {
    $$('.sheet-backdrop').forEach((s) => (s.hidden = true)); stopMic();
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.sheet')) document.activeElement.blur();
  }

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
      btn.disabled = true; btn.textContent = 'Tri IA…';
      try { tasks = await aiRefine(tasks, n); viaAI = true; }
      catch (e) { toast('IA indisponible : tri par règles utilisé'); console.warn(e); }
      btn.disabled = false; btn.textContent = 'Trier pour moi';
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
  function downloadICS(events, name) {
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
  const b64encode = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64decode = (b64) => { const bin = atob(b64.replace(/\s/g, '')); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };
  const syncReady = () => local.sync.owner && local.sync.repo && local.sync.token;
  let syncTimer = null, syncing = false, syncAgain = false;

  function setDot(cls, title) { const d = $('#syncDot'); d.className = 'sync-dot ' + (cls || ''); d.title = title; }
  function scheduleSync() { if (!syncReady()) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500); }

  async function ghFetch(method, body) {
    const { owner, repo, token } = local.sync;
    const url = `https://api.github.com/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/cerveau-libre.json`;
    return fetch(url, {
      method, cache: 'no-store',
      headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  async function syncNow(manual) {
    if (!syncReady()) { if (manual) toast('Renseigne pseudo, dépôt et jeton'); return; }
    if (!navigator.onLine) { setDot('err', 'Hors ligne : synchro au retour du réseau'); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true; setDot('busy', 'Synchronisation…');
    const status = $('#syncStatus');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await ghFetch('GET');
        let remote = null, sha;
        if (res.status === 200) { const j = await res.json(); sha = j.sha; remote = JSON.parse(b64decode(j.content)); }
        else if (res.status !== 404) throw new Error(res.status === 401 ? 'jeton refusé (401)' : res.status === 403 ? 'accès refusé (403) : vérifie les droits du jeton' : `GitHub ${res.status}`);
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
    } catch (e) {
      setDot('err', 'Erreur de synchro : ' + e.message);
      if (status) { status.className = 'status err'; status.textContent = 'Erreur : ' + e.message; }
      if (manual) toast('Erreur de synchro : ' + e.message);
    } finally {
      syncing = false;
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
      openSheet('#dumpSheet'); setTimeout(() => $('#dumpText').focus(), 50); });
    $('#dumpGo').addEventListener('click', processDump);
    $('#dumpText').addEventListener('input', () => { try { localStorage.setItem(DRAFT, $('#dumpText').value); } catch (e) { /* plein */ } });
    $('#dumpText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) processDump(); });
    $$('.sheet-backdrop').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('[data-close]')) closeSheets(); }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

    $$('[data-avail]').forEach((b) => b.addEventListener('click', () => { local.avail = +b.dataset.avail; saveLocal(); renderNow(); }));
    $$('[data-energy]').forEach((b) => b.addEventListener('click', () => { local.energy = b.dataset.energy; saveLocal(); renderNow(); }));
    $('#planToCal').addEventListener('click', planToCalendar);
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
      if (ed) { openEdit(ed.dataset.edit); return; }
      const fo = e.target.closest('[data-focus]');
      if (fo) { startFocus(fo.dataset.focus); return; }
      const sn = e.target.closest('[data-snooze-next]');
      if (sn) { snoozeTask(sn.dataset.snoozeNext, 'demain'); return; }
      const sz = e.target.closest('[data-snooze]');
      if (sz && editingId) { snoozeTask(editingId, sz.dataset.snooze); return; }
      if (e.target.closest('[data-backup-now]')) { exportBackup(); return; }
      if (e.target.closest('[data-go-settings]')) { show('settings'); return; }
      if (e.target.closest('[data-go-agenda]')) { show('list'); return; }
      if (e.target.closest('[data-banner-later]')) { local.bannerSnooze = Date.now() + 3 * 86400000; saveLocal(); renderBackupBanner(); return; }
      const li = e.target.closest('.task[data-id]');
      if (li && !e.target.closest('.sheet')) openEdit(li.dataset.id);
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
        if (e.key === 'Enter') { e.preventDefault(); openEdit(li.dataset.id); }
        else if (e.key === ' ') { e.preventDefault(); toggleDone(li.dataset.id); }
      }
    });
    // Raccourcis clavier (ordinateur)
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (!$('#focus').hidden || $$('.sheet-backdrop').some((s) => !s.hidden)) return;
      const k = e.key.toLowerCase();
      if (k === 'n' || k === '+') { e.preventDefault(); $('#fab').click(); }
      else if (['1', '2', '3', '4'].includes(k)) show(['now', 'list', 'matrix', 'settings'][+k - 1]);
      else if (k === '/') { e.preventDefault(); show('list'); $('#search').focus(); }
      else if (k === 'f') { show('now'); if (currentNextId) startFocus(currentNextId); }
      else if (k === 'b') briefing();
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

    $('#eSave').addEventListener('click', saveEdit);
    $('#eDelete').addEventListener('click', () => deleteTask(editingId));
    $('#eIcs').addEventListener('click', () => {
      const t = byId(editingId); if (!t) return;
      if (!t.due && !$('#eDue').value) { toast("Choisis d'abord une échéance"); return; }
      saveEdit();
      downloadICS(C.isPeriod(t) ? C.periodToEvents(t) : [C.taskToEvent(t, state.profile, now())], 'rappel.ics');
    });

    $('#search').addEventListener('input', renderList);
    $('#purgeDone').addEventListener('click', () => {
      const done = state.tasks.filter((t) => t.done && !t.deleted);
      if (!done.length || !confirm(`Effacer définitivement ${done.length} tâche${done.length > 1 ? 's' : ''} faite${done.length > 1 ? 's' : ''} ? (le bilan de la semaine les oubliera aussi)`)) return;
      const before = done.map(snapshot);
      done.forEach((t) => { t.deleted = true; t.title = ''; t.raw = ''; touch(t); });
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
  }

  // Les périodes terminées depuis plus de 2 jours sont rangées toutes seules dans « Fait »
  function archivePeriods() {
    const n = now(); let changed = false;
    for (const t of state.tasks) {
      if (C.isPeriod(t) && !t.done && !t.deleted && t.due && C.daysLeft(t, n) < -2) { t.done = true; t.doneAt = Date.now(); touch(t); changed = true; }
    }
    if (changed) save();
  }

  // ---------- Démarrage ----------
  archivePeriods();
  bind();
  setupMic();
  show('now');
  if (local.focus) openFocus();
  if (syncReady()) syncNow(); else setDot('', 'Synchronisation désactivée');
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // Raccourci "?ajout" (ex. raccourci iOS ou épinglage) : ouvre directement la saisie
  if (/[?&]ajout\b/.test(location.search)) $('#fab').click();
})();
