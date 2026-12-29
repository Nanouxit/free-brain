/* Cerveau Libre — boîte à outils de l'interface (aucune logique métier ici).
 * Sélecteurs, échappement HTML, notifications, fenêtres (focus, défilement), mise en forme du détail,
 * squelettes de chargement, petites animations. Exposé en window.UI. */
(function (root) {
  'use strict';
  const doc = root.document;
  const $ = (s, r) => (r || doc).querySelector(s);
  const $$ = (s, r) => Array.from((r || doc).querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reducedMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function debounce(fn, ms) { let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); }; }

  // ---------- Notifications (toast) : succès / erreur / info, avec action facultative ----------
  const ERR = /^(erreur|impossible|test impossible|lien non valide|ville inconnue|position indisponible|ce lien de fiche)|refus|échou|n'a pas répondu|manque|injoignable/i;
  const OK = /^(✓|synchronisé|enregistré|rangé|bilan copié|modèle enregistré|adresse copiée|journée organisée|ça marche|mission développée|détail enregistré|nouvelles idées|épinglée|reprise|relancé|position enregistrée|📥)/i;
  let toastTimer;
  function toast(msg, action, label, kind) {
    const el = $('#toast');
    if (!el) return;
    const k = kind || (ERR.test(msg) ? 'err' : OK.test(msg) ? 'ok' : 'info');
    el.className = 'toast t-' + k;
    el.textContent = '';
    const ico = doc.createElement('span');
    ico.className = 'toast-ico'; ico.setAttribute('aria-hidden', 'true');
    ico.textContent = k === 'err' ? '!' : k === 'ok' ? '✓' : 'i';
    const txt = doc.createElement('span');
    txt.className = 'toast-msg'; txt.textContent = msg;
    el.append(ico, txt);
    if (action) {
      const b = doc.createElement('button');
      b.className = 'toast-undo'; b.type = 'button'; b.textContent = label || 'Annuler';
      b.onclick = () => { action(); el.classList.remove('show'); };
      el.appendChild(b);
    }
    // relance l'animation d'entrée
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2800);
  }

  // ---------- Fenêtres (feuilles) : focus piégé, retour du focus, page figée derrière ----------
  let opener = null;
  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function openSheet(sel) {
    const bd = $(sel);
    if (!bd) return;
    if (!$$('.sheet-backdrop').some((s) => !s.hidden)) opener = doc.activeElement;
    bd.hidden = false;
    doc.documentElement.classList.add('sheet-open');
    const sheet = $('.sheet', bd);
    if (sheet) {
      sheet.setAttribute('tabindex', '-1');
      // le focus va sur la fenêtre (pas sur un champ : pas de clavier qui surgit sur mobile)
      if (!sheet.contains(doc.activeElement)) sheet.focus({ preventScroll: true });
    }
  }
  function closeSheets() {
    const open = $$('.sheet-backdrop').filter((s) => !s.hidden);
    open.forEach((s) => { s.hidden = true; });
    doc.documentElement.classList.remove('sheet-open');
    if (doc.activeElement && doc.activeElement.closest && doc.activeElement.closest('.sheet')) doc.activeElement.blur();
    if (open.length && opener && opener.isConnected && typeof opener.focus === 'function' && !opener.closest('.sheet')) {
      try { opener.focus({ preventScroll: true }); } catch (e) { /* rien */ }
    }
    opener = null;
  }
  // Tab reste dans la fenêtre ouverte
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const bd = $$('.sheet-backdrop').find((s) => !s.hidden);
    if (!bd) return;
    const items = $$(FOCUSABLE, bd).filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (doc.activeElement === first || !bd.contains(doc.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // ---------- Mise en forme légère et sûre du détail ----------
  // # titres, - listes, 1. listes, - [ ] cases, **gras**, `code`, liens https:// et [nom](https://…), ---
  function md(text) {
    const inline = (raw) => esc(raw)
      .replace(/\[([^\]\n]{1,80})\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (m0, l, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${l}</a>`)
      .replace(/(^|[\s(])((?:https?:\/\/)[^\s<]+[^\s<.,;:!?)'])/g, (m0, pre, u) => `${pre}<a href="${u}" target="_blank" rel="noopener noreferrer">${u.length > 48 ? u.slice(0, 45) + '…' : u}</a>`)
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>');
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    const open = (tag) => { if (list !== tag) { close(); out.push(`<${tag}>`); list = tag; } };
    for (const line of String(text).split('\n')) {
      const l = line.replace(/\s+$/, '');
      let m;
      if (!l.trim()) { close(); continue; }
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { close(); out.push('<hr>'); continue; }
      if ((m = l.match(/^\s*#{1,6}\s+(.*)$/))) { close(); out.push(`<h4>${inline(m[1])}</h4>`); continue; }
      if ((m = l.match(/^\s*[-*•]\s+\[([ xX])\]\s+(.*)$/))) { open('ul'); out.push(`<li class="todo">${m[1] === ' ' ? '☐' : '☑'} ${inline(m[2])}</li>`); continue; }
      if ((m = l.match(/^\s*[-*•]\s+(.*)$/))) { open('ul'); out.push(`<li>${inline(m[1])}</li>`); continue; }
      if ((m = l.match(/^\s*\d{1,3}[.)]\s+(.*)$/))) { open('ol'); out.push(`<li>${inline(m[1])}</li>`); continue; }
      close(); out.push(`<p>${inline(l)}</p>`);
    }
    close();
    return out.join('');
  }
  function linkIcon(u) {
    if (/^mailto:/i.test(u)) return '✉️';
    if (/^tel:/i.test(u)) return '📞';
    if (/docs\.google|drive\.google|onedrive|sharepoint|dropbox|icloud\.com/i.test(u)) return '📁';
    if (/youtube|youtu\.be/i.test(u)) return '▶️';
    if (/moodle|cnam|univ|ecole|ent\.|lecnam/i.test(u)) return '🎓';
    return '🔗';
  }

  // ---------- Squelettes de chargement ----------
  function skeleton(kind, n) {
    const k = n || 3;
    if (kind === 'lines') return `<div class="sk-lines" aria-hidden="true">${Array.from({ length: k }, (_, i) => `<span class="sk sk-line" style="width:${[92, 78, 85, 64, 88][i % 5]}%"></span>`).join('')}</div>`;
    return `<ul class="sk-cards" aria-hidden="true">${Array.from({ length: k }, () => '<li class="sk-card"><span class="sk sk-dot"></span><span class="sk-col"><span class="sk sk-line" style="width:70%"></span><span class="sk sk-line sm" style="width:40%"></span></span><span class="sk sk-chip"></span></li>').join('')}</ul>`;
  }

  // ---------- Petites animations ----------
  function pop(el) {
    if (!el || reducedMotion()) return;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  function haptic() { try { if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(8); } catch (e) { /* facultatif */ } }

  // ---------- Thème : auto (système), clair, sombre ----------
  function applyTheme(mode) {
    const html = doc.documentElement;
    if (mode === 'light' || mode === 'dark') html.setAttribute('data-theme', mode); else html.removeAttribute('data-theme');
    const dark = mode === 'dark' || (mode !== 'light' && root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches);
    $$('meta[name="theme-color"]').forEach((m) => { m.setAttribute('content', dark ? '#0f1014' : '#f7f7f5'); m.removeAttribute('media'); });
  }

  root.UI = { $, $$, esc, debounce, toast, openSheet, closeSheets, md, linkIcon, skeleton, pop, haptic, applyTheme, reducedMotion };
})(window);
