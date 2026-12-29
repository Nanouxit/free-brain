/* Cerveau Libre — couche de données de l'appareil : lecture/écriture sûres, index des tâches, annuler.
 * Aucune interface ici. Exposé en window.Store. */
(function (root) {
  'use strict';
  const KEY = 'cerveau-libre.v1';
  const LKEY = 'cerveau-libre.local.v1'; // réglages propres à l'appareil (jetons), jamais synchronisés
  function get(k, fallback) { try { const v = root.localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  function set(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  // Copie profonde d'une tâche, et retour exact à cette copie (y compris les champs ajoutés depuis)
  const snapshot = (t) => JSON.parse(JSON.stringify(t));
  function restore(t, before) {
    Object.keys(t).forEach((k) => { if (!(k in before)) delete t[k]; });
    Object.assign(t, before);
  }
  // Index des tâches par identifiant : reconstruit seulement quand la liste change (au lieu de parcourir à chaque appel)
  function indexer(getTasks) {
    let map = null, src = null, len = -1;
    const build = (tasks) => { map = new Map(tasks.map((t) => [t.id, t])); src = tasks; len = tasks.length; };
    return function byId(id) {
      const tasks = getTasks();
      if (src !== tasks || len !== tasks.length || !map) build(tasks);
      let t = map.get(id);
      if (!t || t.id !== id) { build(tasks); t = map.get(id); } // un identifiant a pu changer : on reconstruit
      return t;
    };
  }
  root.Store = { KEY, LKEY, get, set, snapshot, restore, indexer };
})(window);
