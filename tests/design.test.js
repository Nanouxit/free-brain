// Tests du design system : contraste des couleurs (WCAG 2.1) en clair et en sombre, cohérence des jetons.
// Lancer avec : node tests/design.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else { fail++; console.log(`✗ ${name}${info ? ' : ' + info : ''}`); } };

// Lit les jetons d'un bloc (:root clair, puis :root[data-theme="dark"])
function tokens(block) {
  const out = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const lightBlock = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const darkStart = css.indexOf(':root[data-theme="dark"] {');
const darkBlock = css.slice(darkStart, css.indexOf('}', darkStart));
const light = tokens(lightBlock);
const dark = Object.assign({}, light, tokens(darkBlock));
// Le bloc sombre automatique (préférence système) doit être identique au bloc sombre forcé
const autoStart = css.indexOf(':root:not([data-theme="light"]) {');
const auto = tokens(css.slice(autoStart, css.indexOf('}', autoStart)));
const forced = tokens(darkBlock);
ok('sombre automatique = sombre forcé', JSON.stringify(auto) === JSON.stringify(forced), 'les deux blocs ont divergé');

const resolve = (t, v) => { let x = v; for (let i = 0; i < 5 && /^var\(--/.test(x); i++) x = t[x.match(/var\(--([a-z0-9-]+)\)/)[1]]; return x; };
const hex = (h) => { const s = h.replace('#', ''); const f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const lum = (rgb) => { const [r, g, b] = rgb.map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Paires texte / fond réellement utilisées. 4,5:1 pour du texte courant, 3:1 pour les grands textes et éléments d'interface.
const PAIRS = [
  ['texte sur fond', 'text', 'bg', 4.5], ['texte sur carte', 'text', 'surface', 4.5], ['texte sur zone grisée', 'text', 'surface-2', 4.5],
  ['texte secondaire sur fond', 'muted', 'bg', 4.5], ['texte secondaire sur carte', 'muted', 'surface', 4.5], ['texte secondaire sur pastille', 'muted', 'surface-2', 4.5],
  ['bouton principal', 'on-accent', 'accent', 4.5], ['lien / accent sur carte', 'accent', 'surface', 4.5],
  ['puce choisie', 'accent-strong', 'accent-soft', 4.5], ['échéance cette semaine', 'accent-strong', 'accent-soft', 4.5],
  ['erreur sur fond', 'danger', 'surface', 4.5], ['échéance aujourd\'hui', 'danger', 'danger-soft', 4.5],
  ['bientôt / attente', 'warning', 'warning-soft', 4.5], ['avertissement sur carte', 'warning', 'surface', 4.5],
  ['succès sur carte', 'success', 'surface', 4.5], ['période en cours', 'period', 'period-soft', 4.5],
  ['titre de quadrant « déléguer »', 'q3', 'surface', 3], ['repère de quadrant « plus tard »', 'q4', 'surface', 3],
  ['bordure des champs', 'line-strong', 'surface', 1.4],
];
for (const [theme, t] of [['clair', light], ['sombre', dark]]) {
  for (const [name, fg, bg, min] of PAIRS) {
    const r = ratio(resolve(t, `var(--${fg})`), resolve(t, `var(--${bg})`));
    ok(`${theme} · ${name} ≥ ${min}:1`, r >= min, r.toFixed(2) + ':1');
  }
}
// Texte blanc sur « en retard » (fond rouge plein) et sur le bouton « C'est fait » en clair
ok('clair · blanc sur rouge « En retard » ≥ 4,5:1', ratio('#ffffff', light.danger) >= 4.5, ratio('#ffffff', light.danger).toFixed(2));
ok('clair · blanc sur vert « C\'est fait » ≥ 4,5:1', ratio('#ffffff', light.success) >= 4.5, ratio('#ffffff', light.success).toFixed(2));
ok('sombre · texte foncé sur vert « C\'est fait » ≥ 4,5:1', ratio('#0f1014', dark.success) >= 4.5, ratio('#0f1014', dark.success).toFixed(2));
for (const [theme, tk] of [['clair', light], ['sombre', dark]]) ok(`${theme} · texte sur rouge « En retard » ≥ 4,5:1`, ratio(tk['on-danger'], tk.danger) >= 4.5, ratio(tk['on-danger'], tk.danger).toFixed(2));

// Cohérence : espacements multiples de 4 px, rayons définis une seule fois
for (const [k, v] of Object.entries(light).filter(([k]) => /^s-\d+$/.test(k))) ok(`espacement --${k} multiple de 4`, parseInt(v, 10) % 4 === 0, v);
const pxValues = [...css.matchAll(/(?:padding|margin|gap)[^:;{]*:\s*([^;]+);/g)].flatMap((m) => [...m[1].matchAll(/(\d+)px/g)].map((x) => +x[1]));
const offGrid = pxValues.filter((v) => v > 2 && v % 2 !== 0);
ok('aucun espacement impair en dur (hors 1-2 px)', offGrid.length === 0, offGrid.join(', '));
ok('une seule définition des boutons (.btn {)', (css.match(/\n\.btn \{/g) || []).length === 1);
ok('une seule définition des notifications (.toast {)', (css.match(/\n\.toast \{/g) || []).length === 1);
ok('mouvement réduit respecté', /prefers-reduced-motion: reduce/.test(css));

console.log(fail ? `\n${fail} échec(s), ${pass} réussi(s)` : `OK : ${pass} tests du design réussis`);
process.exit(fail ? 1 : 0);
