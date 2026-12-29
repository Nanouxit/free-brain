/* Cerveau Libre — client GitHub unique (synchronisation du fichier de tâches + boîte de réception).
 * Aucune interface ici : renvoie des réponses, et des messages clairs pour les erreurs. Exposé en window.GitHub. */
(function (root) {
  'use strict';
  const FILE = 'cerveau-libre.json';
  const b64encode = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64decode = (b64) => { const bin = atob(String(b64).replace(/\s/g, '')); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };
  // Validation des réglages, en direct dans le formulaire
  const RULES = {
    owner: { re: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, msg: 'Pseudo GitHub : lettres, chiffres et tirets (ex. Nanouxit)' },
    repo: { re: /^[A-Za-z0-9._-]{1,100}$/, msg: 'Nom du dépôt : lettres, chiffres, « - », « _ » ou « . » (ex. cerveau-libre-data)' },
    token: { re: /^(github_pat_[A-Za-z0-9_]{30,}|ghp_[A-Za-z0-9]{30,})$/, msg: 'Un jeton commence par « github_pat_ » : recopie-le en entier, sans espace' },
  };
  function check(field, value) {
    const v = String(value || '').trim();
    if (!v) return { ok: false, empty: true, msg: '' };
    const r = RULES[field];
    return r && !r.re.test(v) ? { ok: false, msg: r.msg } : { ok: true, msg: '' };
  }
  function explain(status) {
    if (status === 401) return 'jeton refusé (401) : recopie-le en entier';
    if (status === 403) return 'accès refusé (403) : vérifie les droits du jeton';
    if (status === 404) return 'dépôt introuvable (404) : vérifie le pseudo, le nom du dépôt et que le jeton y a accès';
    return `GitHub ${status}`;
  }
  // cfg() renvoie { owner, repo, token } au moment de l'appel (réglages modifiables à chaud)
  function client(cfg) {
    const base = () => { const c = cfg(); return `https://api.github.com/repos/${encodeURIComponent(String(c.owner).trim())}/${encodeURIComponent(String(c.repo).trim())}/`; };
    function call(path, method, body) {
      const c = cfg();
      return fetch(base() + path, {
        method: method || 'GET', cache: 'no-store',
        headers: { Authorization: `Bearer ${String(c.token).trim()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    }
    return {
      ready: () => { const c = cfg(); return !!(c.owner && c.repo && c.token); },
      contents: (method, body) => call(`contents/${FILE}`, method, body),
      api: call,
    };
  }
  root.GitHub = { client, b64encode, b64decode, check, explain, FILE };
})(window);
