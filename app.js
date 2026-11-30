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

  let state = lsGet(KEY, null) || { version: 1, tasks: [], profile: { domains: clone(C.DEFAULT_DOMAINS) }, settingsUpdatedAt: 0 };
  if (!state || typeof state !== 'object') state = { version: 1, tasks: [], settingsUpdatedAt: 0 };
  if (!Array.isArray(state.tasks)) state.tasks = [];
  state.tasks = state.tasks.filter((t) => t && typeof t === 'object' && t.id);
  if (!state.profile || !Array.isArray(state.profile.domains)) state.profile = { domains: clone(C.DEFAULT_DOMAINS) };
  state.profile.domains.forEach((d) => { if (!Array.isArray(d.keywords)) d.keywords = []; if (typeof d.weight !== 'number') d.weight = 50; });
  let local = Object.assign({ avail: 60, energy: 'normale', sync: {}, ai: { on: false, key: '', model: '' } }, lsGet(LKEY, null) || {});
  if (!local.sync) local.sync = {};
  if (!local.ai) local.ai = { on: false, key: '', model: '' };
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
  const byId = (id) => state.tasks.find((t) => t.id === id);
  function touch(t) { t.updatedAt = Date.now(); }

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg, undo) {
    const el = $('#toast');
    el.textContent = msg;
    if (undo) {
      const b = document.createElement('button');
      b.className = 'toast-undo'; b.textContent = 'Annuler';
      b.onclick = () => { undo(); el.classList.remove('show'); };
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 6000 : 2600);
  }
  const snapshot = (t) => JSON.parse(JSON.stringify(t));

  // ---------- Rendu d'une tâche ----------
  function dueLabel(t) {
    const d = C.daysLeft(t, now());
    if (d === null) return null;
    let s;
    if (d < 0) s = `en retard (${-d} j)`;
    else if (d === 0) s = "aujourd'hui";
    else if (d === 1) s = 'demain';
    else if (d < 7) s = C.fromYmd(t.due).toLocaleDateString('fr-FR', { weekday: 'long' });
    else s = C.fromYmd(t.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    return { s: s + (t.time ? ` · ${t.time.replace(':', 'h')}` : ''), late: d < 0 };
  }
  function taskHTML(t, opts) {
    const q = C.quadrant(t, state.profile, now());
    const dom = C.getDomain(t, state.profile);
    const dl = dueLabel(t);
    const pills = [];
    if (dl) pills.push(`<span class="pill${dl.late ? ' late' : ''}">${esc(dl.s)}</span>`);
    pills.push(`<span class="pill">${esc(C.fmtDur(t.durationMin))}</span>`);
    pills.push(`<span class="pill dom" style="--dc:${esc(dom.color)}">${esc(dom.name)}</span>`);
    if (t.durationMin <= 10 && !t.done) pills.push('<span class="pill">rapide</span>');
    if (t.delegate) pills.push('<span class="pill">à déléguer</span>');
    if (t.recur) pills.push(`<span class="pill" title="Tâche récurrente">↻ ${t.recur.freq === 'day' ? 'chaque jour' : t.recur.freq === 'week' ? 'chaque semaine' : 'chaque mois'}</span>`);
    if (t.source === 'ia') pills.push('<span class="pill" title="Trié par l\'IA Gemini">✨ IA</span>');
    if (opts && opts.frog) pills.unshift('<span class="pill" title="La plus dure en premier (Eat the frog)">🐸 en premier</span>');
    return `<li class="task" data-id="${esc(t.id)}" style="--q:${C.QUADRANTS[q].color}" ${opts && opts.drag ? 'draggable="true"' : ''}>
      <button class="check ${t.done ? 'on' : ''}" data-check="${esc(t.id)}" aria-label="${t.done ? 'Rouvrir' : 'Marquer comme fait'}">${t.done ? '✓' : ''}</button>
      <div class="t-body"><div class="t-title">${esc(t.title)}</div><div class="t-meta">${pills.join('')}</div></div>
    </li>`;
  }

  // ---------- Vues ----------
  function renderNow() {
    const n = now();
    const pool = active().filter((t) => !skipped.has(t.id));
    // La prochaine action = la 1re tâche du plan du jour qui convient à ton énergie ; sinon le meilleur score.
    const planFirst = C.dayPlan(pool, state.profile, n, 6).find((r) => local.energy !== 'basse' || r.task.durationMin <= 15);
    const best = planFirst || C.nextAction(pool, state.profile, { avail: local.avail, energy: local.energy }, n);
    const card = $('#nextCard');
    if (!best) {
      const any = active().length;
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
      card.innerHTML = `<div class="eyebrow" style="color:${Q.color}">Ta prochaine action · ${esc(Q.short)}</div>
        <div class="title">${esc(t.title)}${esc(partial)}</div>
        <div class="why">${esc(C.explain(t, state.profile, n))}</div>
        <div class="actions">
          <button class="btn ok" data-done-next="${esc(t.id)}">C'est fait ✓</button>
          <button class="btn ghost" data-skip="${esc(t.id)}">Pas maintenant</button>
          <button class="btn ghost" data-edit="${esc(t.id)}">Modifier</button>
        </div>`;
    }
    $$('[data-avail]').forEach((b) => b.classList.toggle('on', +b.dataset.avail === local.avail));
    $$('[data-energy]').forEach((b) => b.classList.toggle('on', b.dataset.energy === local.energy));

    const plan = C.dayPlan(state.tasks, state.profile, n, 6);
    $('#plan').innerHTML = plan.length ? plan.map((r) => taskHTML(r.task, { frog: r.frog })).join('') : '<li class="muted">Aucune tâche importante ou urgente. Bien joué.</li>';
    $('#planToCal').hidden = !plan.length;

    const planIds = new Set(plan.map((r) => r.task.id));
    const quick = active().filter((t) => t.durationMin <= 10 && !planIds.has(t.id) && C.quadrant(t, state.profile, n) !== 4)
      .sort((a, b) => C.score(b, state.profile, n) - C.score(a, state.profile, n)).slice(0, 5);
    $('#quick').innerHTML = quick.map((t) => taskHTML(t)).join('');
    $('#quickHead').hidden = !quick.length;
  }

  function renderMatrix() {
    const n = now();
    const groups = { 1: [], 2: [], 3: [], 4: [] };
    for (const t of active()) groups[C.quadrant(t, state.profile, n)].push(t);
    $('#matrix').innerHTML = [1, 2, 3, 4].map((q) => {
      const Q = C.QUADRANTS[q];
      const list = groups[q].sort((a, b) => C.score(b, state.profile, n) - C.score(a, state.profile, n));
      return `<div class="quad" data-quad="${q}" style="--q:${Q.color}">
        <h3>${esc(Q.name)} <small>(${list.length})</small></h3>
        <div class="sub">${esc(Q.short)}</div>
        <ul class="tasks">${list.length ? list.map((t) => taskHTML(t, { drag: true })).join('') : '<li class="empty">Vide</li>'}</ul>
      </div>`;
    }).join('');
  }

  function renderList() {
    const n = now();
    const q = C.norm($('#search').value);
    const match = (t) => !q || C.norm(t.title).includes(q);
    const act = active().filter(match).sort((a, b) => C.score(b, state.profile, n) - C.score(a, state.profile, n));
    $('#allTasks').innerHTML = act.length ? act.map((t) => taskHTML(t)).join('') : '<li class="muted">Aucune tâche.</li>';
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
        <div class="w">Importance <input type="range" min="0" max="100" step="5" value="${d.weight}" data-f="weight"><b>${d.weight}</b></div>
        <textarea data-f="keywords" aria-label="Mots-clés">${esc(d.keywords.join(', '))}</textarea>
      </div>`).join('');
    $('#syncOwner').value = local.sync.owner || '';
    $('#syncRepo').value = local.sync.repo || '';
    $('#syncToken').value = local.sync.token || '';
    $('#aiOn').checked = !!local.ai.on;
    $('#aiKey').value = local.ai.key || '';
    $('#aiModel').value = local.ai.model || '';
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
      spawned = Object.assign(snapshot(t), { id: C.uid(), done: false, doneAt: null, createdAt: Date.now(), updatedAt: Date.now(), due: C.nextOccurrence(t.recur, t.due, now()), manualQuadrant: null, spawnedNext: false });
      t.spawnedNext = true;
      state.tasks.push(spawned);
    }
    save(); render();
    if (t.done) {
      const label = spawned ? `Fait ✓ · prochaine : ${C.fromYmd(spawned.due).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Fait ✓';
      toast(label, () => {
        Object.assign(t, before); touch(t);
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
    $('#eTime').value = t.time || '';
    $('#eDur').value = t.durationMin || 30;
    $('#eDomain').innerHTML = state.profile.domains.concat(C.getDomain({ domainId: 'autre' }, { domains: [] })).map((d) => `<option value="${esc(d.id)}" ${d.id === t.domainId ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const autoQ = C.quadrant({ ...t, manualQuadrant: null }, state.profile, now());
    $('#eQuad').innerHTML = `<option value="">Automatique (${esc(C.QUADRANTS[autoQ].name)})</option>` + [1, 2, 3, 4].map((q) => `<option value="${q}" ${t.manualQuadrant === q ? 'selected' : ''}>${esc(C.QUADRANTS[q].name)}</option>`).join('');
    $('#eWhy').textContent = 'Pourquoi : ' + C.explain(t, state.profile, now());
    openSheet('#editSheet');
  }
  function saveEdit() {
    const t = byId(editingId); if (!t) return;
    t.title = $('#eTitle').value.trim() || t.title;
    t.due = $('#eDue').value || null;
    t.time = $('#eTime').value || null;
    t.durationMin = Math.max(1, parseInt($('#eDur').value, 10) || 30);
    t.domainId = $('#eDomain').value;
    t.manualQuadrant = $('#eQuad').value ? +$('#eQuad').value : null;
    touch(t); save(); closeSheets(); render(); toast('Enregistré');
  }
  function deleteTask(id) {
    const t = byId(id); if (!t) return;
    const before = snapshot(t);
    t.deleted = true; t.title = ''; t.raw = ''; touch(t); // "pierre tombale" pour la synchro
    save(); closeSheets(); render();
    toast('Supprimée', () => { Object.assign(t, before); touch(t); save(); render(); });
  }

  // ---------- Feuilles ----------
  function openSheet(sel) { $(sel).hidden = false; }
  function closeSheets() { $$('.sheet-backdrop').forEach((s) => (s.hidden = true)); stopMic(); }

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
    tasks.forEach((t) => counts[C.quadrant(t, state.profile, n)]++);
    show('now');
    if (!tasks.length) { toast(dup ? `Rien de nouveau : ${dup} tâche${dup > 1 ? 's' : ''} déjà dans ta liste` : 'Rien à ajouter'); return; }
    toast(`${dup ? `${dup} doublon${dup > 1 ? 's' : ''} ignoré${dup > 1 ? 's' : ''} · ` : ''}${viaAI ? '✨ IA · ' : ''}${tasks.length} tâche${tasks.length > 1 ? 's' : ''} triée${tasks.length > 1 ? 's' : ''} · ${counts[1]} maintenant · ${counts[2]} à planifier · ${counts[3]} à expédier · ${counts[4]} plus tard`);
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
  function planToCalendar() {
    const n = now();
    const start = new Date(n); start.setSeconds(0, 0);
    start.setMinutes(Math.ceil((start.getMinutes() + 5) / 15) * 15); // prochain quart d'heure
    let tomorrow = false;
    if (start.getHours() >= 21 || start.getHours() < 7) { // trop tard : on planifie demain à 9 h
      if (start.getHours() >= 21) start.setDate(start.getDate() + 1);
      start.setHours(9, 0, 0, 0); tomorrow = true;
    }
    const plan = C.dayPlan(state.tasks, state.profile, n, 6);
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
      if (typeof r.title === 'string' && r.title.trim()) t.title = r.title.trim().slice(0, 200);
      // Dates : l'IA ne peut ajouter une date que si ton texte en contient un indice, et jamais dans le passé
      const cue = C.hasDateCue(t.raw);
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.due || '') && cue && !t.recur && r.due >= C.ymd(n) && r.due <= C.ymd(C.addDays(n, 400))) t.due = r.due;
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || '') && cue && !t.time) t.time = r.time;
      if (Number.isFinite(r.durationMin) && r.durationMin > 0) t.durationMin = Math.round(Math.min(r.durationMin, 600));
      if (ids.has(r.domainId)) t.domainId = r.domainId;
      if (Number.isFinite(r.importance)) t.impBonus = Math.round(Math.max(0, Math.min(100, r.importance)) - C.getDomain(t, state.profile).weight);
      if (r.urgent === true && !t.due) t.urgBonus = Math.max(t.urgBonus || 0, 50);
      if (typeof r.delegate === 'boolean') t.delegate = r.delegate;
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
        const merged = remote ? C.mergeStates(state, remote) : state;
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

    // Clics délégués sur les tâches
    document.addEventListener('click', (e) => {
      const chk = e.target.closest('[data-check]');
      if (chk) { e.stopPropagation(); toggleDone(chk.dataset.check); return; }
      const dn = e.target.closest('[data-done-next]');
      if (dn) { toggleDone(dn.dataset.doneNext); return; }
      const sk = e.target.closest('[data-skip]');
      if (sk) { skipped.add(sk.dataset.skip); renderNow(); return; }
      if (e.target.closest('#unskip')) { skipped.clear(); renderNow(); return; }
      const ed = e.target.closest('[data-edit]');
      if (ed) { openEdit(ed.dataset.edit); return; }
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

    $('#eSave').addEventListener('click', saveEdit);
    $('#eDelete').addEventListener('click', () => deleteTask(editingId));
    $('#eIcs').addEventListener('click', () => {
      const t = byId(editingId); if (!t) return;
      if (!t.due && !$('#eDue').value) { toast("Choisis d'abord une échéance"); return; }
      saveEdit();
      downloadICS([C.taskToEvent(t, state.profile, now())], 'rappel.ics');
    });

    $('#search').addEventListener('input', renderList);
    $('#purgeDone').addEventListener('click', () => {
      state.tasks.forEach((t) => { if (t.done && !t.deleted) { t.deleted = true; t.title = ''; t.raw = ''; touch(t); } });
      save(); renderList(); toast('Tâches faites effacées');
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
    $('#exportJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `cerveau-libre-${C.ymd(now())}.json`; a.click();
    });
    $('#importJson').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!Array.isArray(data.tasks)) throw new Error('format');
        state = C.mergeStates(state, data); save(); render(); toast('Import fusionné');
      } catch (err) { toast('Fichier invalide'); }
      e.target.value = '';
    });

    // Synchro au retour sur l'app, et recalcul de l'urgence quand la date change
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); scheduleSync(); } });
    window.addEventListener('online', () => scheduleSync());
    setInterval(() => { if (document.visibilityState === 'visible' && currentView !== 'settings') render(); }, 5 * 60000);
  }

  // ---------- Démarrage ----------
  bind();
  setupMic();
  show('now');
  if (syncReady()) syncNow(); else setDot('', 'Synchronisation désactivée');
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // Raccourci "?ajout" (ex. raccourci iOS ou épinglage) : ouvre directement la saisie
  if (/[?&]ajout\b/.test(location.search)) $('#fab').click();
})();
