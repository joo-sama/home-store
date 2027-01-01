// Inventory rules with no page code: names, counts, review dates, import/export.
(function (root) {
  'use strict';

  const STATUSES = { in: 'In stock', low: 'Running low', out: 'Out of stock', unchecked: 'Not checked' };
  const CYCLES = { weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly', prn: 'On demand (PRN)' };
  // In the order they appear in the list. Food first.
  const CATEGORIES = {
    produce: 'Fruit and vegetables', protein: 'Meat and fish', frozen: 'Frozen food',
    staples: 'Rice, pasta and staples', breakfast: 'Breakfast', dairy: 'Milk, eggs and cheese', drinks: 'Tea, coffee and juice',
    spices: 'Spices and seasoning', sauces: 'Oils and sauces', baking: 'Baking',
    household: 'Cleaning and kitchen supplies', toiletries: 'Toiletries', other: 'Other',
  };
  const FOOD = ['produce', 'protein', 'frozen', 'staples', 'breakfast', 'dairy', 'drinks', 'spices', 'sauces', 'baking'];
  const PLACES = { shika: 'Shika', samaru: 'Samaru', both: 'Shika or Samaru' };
  const SCHEDULED = ['weekly', 'fortnightly', 'monthly'];
  // Old spelling kept on purpose: it identifies existing backups.
  const APP_ID = 'melgoma-home-store-stocktake';

  let idCount = 0;
  const newId = () =>
    'i' + Date.now().toString(36) + (idCount++).toString(36) + Math.random().toString(36).slice(2, 8);

  // ---------- Names ----------

  const SPELLINGS = {
    chili: 'chilli', chile: 'chilli', chilly: 'chilli', chily: 'chilli', yogurt: 'yoghurt', aluminum: 'aluminium',
    microfiber: 'microfibre', color: 'colour', colored: 'coloured', flavor: 'flavour',
    barbeque: 'barbecue', bbq: 'barbecue',
  };

  function singular(word) {
    if (word.length > 4 && word.endsWith('ies')) {
      const stem = word.slice(0, -3);
      return stem.endsWith('ill') ? stem + 'i' : stem + 'y'; // chillies -> chilli
    }
    if (word.length > 4 && /(oes|shes|ches|xes|sses)$/.test(word)) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
    return word;
  }

  // Two names with the same key are the same item: case, punctuation, plurals,
  // word order and common spelling differences are ignored.
  function nameKey(name) {
    return String(name == null ? '' : name)
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '')
      .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
      .map((w) => SPELLINGS[w] || w).map(singular).map((w) => SPELLINGS[w] || w)
      .sort().join(' ');
  }

  function distance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = row;
    }
    return prev[b.length];
  }

  // A probable typo of an existing name. Never merged without the owner seeing it.
  function findNearMatch(name, items) {
    const squash = (n) => nameKey(n).replace(/ /g, '');
    const a = squash(name);
    let best = null;
    for (const item of items) {
      const b = squash(item.name);
      const shortest = Math.min(a.length, b.length);
      if (shortest < 6 || Math.abs(a.length - b.length) > 2) continue;
      const d = distance(a, b);
      if (d <= (shortest >= 10 ? 2 : 1) && (!best || d < best.d)) best = { item, d };
    }
    return best && best.item;
  }

  const findByName = (items, name, exceptId) => {
    const key = nameKey(name);
    return items.find((i) => i.id !== exceptId && nameKey(i.name) === key) || null;
  };

  // ---------- Values ----------

  const letters = (v) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, '');

  // Returns undefined when the value isn't a status we recognise.
  function readStatus(value) {
    return {
      in: 'in', instock: 'in',
      low: 'low', runninglow: 'low', lowstock: 'low', lowinstock: 'low',
      out: 'out', outofstock: 'out', outstock: 'out',
      unchecked: 'unchecked', notchecked: 'unchecked', notyetchecked: 'unchecked',
    }[letters(value)];
  }

  function readCycle(value) {
    return {
      weekly: 'weekly', everyweek: 'weekly',
      fortnightly: 'fortnightly', everyfortnight: 'fortnightly', every2weeks: 'fortnightly', everytwoweeks: 'fortnightly',
      monthly: 'monthly', everymonth: 'monthly',
      prn: 'prn', ondemand: 'prn', prnondemand: 'prn', ondemandprn: 'prn', asneeded: 'prn',
    }[letters(value)];
  }

  function readCategory(value) {
    const v = letters(value);
    return Object.keys(CATEGORIES).find((k) => k === v || letters(CATEGORIES[k]) === v);
  }

  function readPlace(value) {
    const v = letters(value);
    return Object.keys(PLACES).find((k) => k === v || letters(PLACES[k]) === v);
  }

  let categoryByName = null;
  function defaultCategory(name) {
    if (!categoryByName) {
      categoryByName = new Map();
      for (const [category, names] of Object.entries(root.STARTER_CATEGORIES)) {
        for (const n of names) categoryByName.set(nameKey(n), category);
      }
    }
    return categoryByName.get(nameKey(name)) || 'other';
  }

  // Items sold in both places belong under either one.
  const soldIn = (item, place) => item.place === place || item.place === 'both';

  const isBlank = (v) => v == null || String(v).trim() === '';
  const statusOf = (item) => (Object.hasOwn(STATUSES, item.status) ? item.status : 'unchecked');

  function counts(items) {
    const result = { total: items.length, in: 0, low: 0, out: 0, unchecked: 0 };
    for (const item of items) result[statusOf(item)]++;
    return result;
  }

  // ---------- State ----------

  function emptyState() {
    return { app: APP_ID, version: 1, items: [], deleted: [], reviews: [], settings: { fortnightlyAnchor: null, lastBackup: null, added: [] } };
  }

  function starterState(list) {
    const state = emptyState();
    for (const cycle of Object.keys(CYCLES)) {
      for (const name of list[cycle] || []) {
        if (findByName(state.items, name)) continue;
        state.items.push({ id: newId(), name, status: 'unchecked', reserve: null, cycle, category: defaultCategory(name), place: null });
      }
    }
    return state;
  }

  // Adds each later item once. An item already here, or deleted by the owner, is left alone.
  function addLaterItems(state, later) {
    let changed = false;
    for (const { key, name, cycle } of later) {
      if (state.settings.added.includes(key)) continue;
      state.settings.added.push(key);
      changed = true;
      if (findByName(state.items, name) || findByName(state.deleted, name)) continue;
      state.items.push({ id: newId(), name, status: 'unchecked', reserve: null, cycle, category: defaultCategory(name), place: null });
    }
    return changed;
  }

  const readAdded = (v) => (Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []);

  // ---------- Dates: always 'YYYY-MM-DD' in the owner's local calendar ----------

  const pad = (n) => String(n).padStart(2, '0');
  const toIso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const fromIso = (iso) => new Date(iso + 'T00:00:00Z');
  const localToday = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (iso, n) => { const d = fromIso(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d); };
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(fromIso(v)) && toIso(fromIso(v)) === v;
  const isSaturday = (v) => isDate(v) && fromIso(v).getUTCDay() === 6;
  const saturdayOnOrAfter = (iso) => addDays(iso, (6 - fromIso(iso).getUTCDay() + 7) % 7);

  // Latest due date up to today (or null), and the first one after today.
  function dueDates(cycle, today, anchor) {
    if (cycle === 'weekly') {
      const sat = saturdayOnOrAfter(today);
      return sat === today ? { latest: today, next: addDays(today, 7) } : { latest: addDays(sat, -7), next: sat };
    }
    if (cycle === 'monthly') {
      const d = fromIso(today);
      return {
        latest: today.slice(0, 8) + '01',
        next: toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))),
      };
    }
    if (cycle === 'fortnightly' && isSaturday(anchor)) {
      if (anchor > today) return { latest: null, next: anchor };
      const days = Math.round((fromIso(today) - fromIso(anchor)) / 86400000);
      const latest = addDays(anchor, Math.floor(days / 14) * 14);
      return { latest, next: addDays(latest, 14) };
    }
    return null;
  }

  function lastReview(state, cycle) {
    return state.reviews.filter((r) => r.cycle === cycle).map((r) => r.date).sort().pop() || null;
  }

  // kind: 'unset' (no fortnightly start), 'today', 'overdue' or 'upcoming'.
  // A cycle that has never been reviewed is not called overdue.
  function reviewDue(state, cycle, today) {
    const due = dueDates(cycle, today, state.settings.fortnightlyAnchor);
    if (!due) return { kind: 'unset' };
    const last = lastReview(state, cycle);
    if (due.latest === today && (!last || last < today)) return { kind: 'today', date: today };
    if (due.latest && last && last < due.latest) return { kind: 'overdue', date: due.latest };
    return { kind: 'upcoming', date: due.next };
  }

  // ---------- Import ----------

  const FIELD = {
    name: 'name', item: 'name', itemname: 'name', title: 'name', product: 'name',
    status: 'status', stockstatus: 'status', currentstatus: 'status', stock: 'status',
    reserve: 'reserve', reservequantity: 'reserve', reserveqty: 'reserve', reservestock: 'reserve',
    cycle: 'cycle', reviewcycle: 'cycle', reviewfrequency: 'cycle', frequency: 'cycle',
    category: 'category', place: 'place', location: 'place', wheretobuy: 'place',
  };

  // Anything we don't have a field for is kept in `extra`, so nothing is lost.
  // `known` records which fields the file really supplied.
  function readRecord(raw) {
    if (typeof raw === 'string') raw = { name: raw };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const item = { id: newId(), name: '', status: 'unchecked', reserve: null, cycle: null, category: null, place: null };
    const extra = {};
    const known = {};
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'id') continue;
      if (key === 'extra' && value && typeof value === 'object' && !Array.isArray(value)) { Object.assign(extra, value); continue; }
      if (key === 'deletedAt') { item.deletedAt = String(value); continue; }
      const field = Object.hasOwn(FIELD, letters(key)) ? FIELD[letters(key)] : null;
      if (!field || known[field]) { if (!isBlank(value)) extra[key] = value; continue; }
      if (isBlank(value)) continue;
      if (field === 'name') { item.name = String(value).trim(); known.name = true; }
      else if (field === 'reserve') {
        if (typeof value === 'object') extra[key] = value;
        else { item.reserve = typeof value === 'string' ? value.trim() : value; known.reserve = true; }
      } else {
        const parsed = { status: readStatus, cycle: readCycle, category: readCategory, place: readPlace }[field](value);
        if (parsed) { item[field] = parsed; known[field] = true; }
        else extra[key] = value;
      }
    }
    if (!nameKey(item.name)) return null;
    if (!item.category) item.category = defaultCategory(item.name);
    if (Object.keys(extra).length) item.extra = extra;
    return { item, known };
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const filled = rows.filter((r) => r.some((c) => c.trim()));
    const head = (filled.shift() || []).map((h) => h.trim());
    if (!head.some((h) => FIELD[letters(h)] === 'name')) return [];
    return filled.map((r) => Object.fromEntries(head.map((h, i) => [h || `column${i + 1}`, r[i] || ''])));
  }

  // The longest list of named records anywhere in the file.
  function findRecords(data) {
    let best = [];
    (function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 6) return;
      if (Array.isArray(node)) {
        const usable = node.filter((n) => n && typeof n === 'object' && readRecord(n));
        if (usable.length > best.length) best = node;
        else if (!best.length && depth === 0 && node.every((n) => typeof n === 'string')) best = node;
      }
      for (const child of Object.values(node)) walk(child, depth + 1);
    })(data, 0);
    return best;
  }

  // Reads a backup, or a JSON/CSV list from another tracker.
  function parseImport(text) {
    text = String(text).replace(/^\uFEFF/, '');
    let data = null;
    let raw;
    try { data = JSON.parse(text); } catch (e) { /* not JSON: try CSV */ }
    const isBackup = !!data && data.app === APP_ID && Array.isArray(data.items);
    if (isBackup) raw = data.items;
    else if (data && typeof data === 'object') raw = findRecords(data);
    else if (data === null) raw = parseCsv(text);
    else raw = [];

    const result = { isBackup, records: [], deleted: [], reviews: [], anchor: null, lastBackup: null, added: [], repeated: [], skipped: 0 };
    for (const entry of raw) {
      const rec = readRecord(entry);
      if (!rec) { result.skipped++; continue; }
      const same = result.records.find((r) => nameKey(r.item.name) === nameKey(rec.item.name));
      if (!same) { result.records.push(rec); continue; }
      result.repeated.push(rec.item.name);
      // Keep the first entry and only fill in what it was missing.
      for (const f of ['status', 'reserve', 'cycle', 'category', 'place']) {
        if (rec.known[f] && !same.known[f]) { same.item[f] = rec.item[f]; same.known[f] = true; }
      }
      if (rec.item.extra) same.item.extra = { ...rec.item.extra, ...same.item.extra };
    }
    const settings = (data && !Array.isArray(data) && data.settings) || {};
    const anchor = settings.fortnightlyAnchor || (data && data.fortnightlyAnchor);
    if (isSaturday(anchor)) result.anchor = anchor;
    result.added = readAdded(settings.added);
    if (isDate(settings.lastBackup)) result.lastBackup = settings.lastBackup;
    if (data && Array.isArray(data.reviews)) {
      result.reviews = data.reviews.filter((r) => r && SCHEDULED.includes(r.cycle) && isDate(r.date))
        .map((r) => ({ cycle: r.cycle, date: r.date }));
    }
    if (isBackup && Array.isArray(data.deleted)) {
      result.deleted = data.deleted.map(readRecord).filter(Boolean).map((r) => r.item);
    }
    return result;
  }

  // What a merge would do, so the owner can see it first.
  function planImport(state, parsed) {
    const plan = { matched: [], added: [], near: [] };
    const everything = state.items.concat(state.deleted);
    for (const rec of parsed.records) {
      const match = findByName(state.items, rec.item.name) || findByName(state.deleted, rec.item.name);
      if (match) { plan.matched.push({ rec, match }); continue; }
      const near = findNearMatch(rec.item.name, everything);
      if (near) plan.near.push({ rec, match: near, same: true });
      else plan.added.push(rec);
    }
    return plan;
  }

  // Merge: file values win, but blanks and "Not checked" never wipe out what is here,
  // and items missing from the file stay as they are.
  function mergeImport(state, parsed, plan) {
    const update = ({ rec, match }) => {
      const at = state.deleted.findIndex((d) => d.id === match.id);
      let target = state.items.find((i) => i.id === match.id);
      if (at >= 0) {
        target = state.deleted.splice(at, 1)[0];
        delete target.deletedAt;
        state.items.push(target);
      }
      if (rec.known.status && rec.item.status !== 'unchecked') target.status = rec.item.status;
      if (rec.known.reserve) target.reserve = rec.item.reserve;
      for (const f of ['cycle', 'category', 'place']) if (rec.known[f]) target[f] = rec.item[f];
      if (rec.item.extra) target.extra = { ...target.extra, ...rec.item.extra };
    };
    plan.matched.forEach(update);
    plan.near.filter((n) => n.same).forEach(update);
    plan.near.filter((n) => !n.same).map((n) => n.rec).concat(plan.added).forEach((rec) => state.items.push(rec.item));
    for (const d of parsed.deleted) {
      if (!findByName(state.items, d.name) && !findByName(state.deleted, d.name)) state.deleted.push(d);
    }
    for (const r of parsed.reviews) {
      if (!state.reviews.some((x) => x.cycle === r.cycle && x.date === r.date)) state.reviews.push(r);
    }
    if (!state.settings.fortnightlyAnchor) state.settings.fortnightlyAnchor = parsed.anchor;
    return state;
  }

  function stateFromImport(parsed) {
    const state = emptyState();
    state.items = parsed.records.map((r) => r.item);
    state.deleted = parsed.deleted;
    state.reviews = parsed.reviews;
    state.settings.fortnightlyAnchor = parsed.anchor;
    state.settings.lastBackup = parsed.lastBackup;
    state.settings.added = parsed.added;
    return state;
  }

  // Tidies saved data on load without dropping records. Bad statuses become
  // "Not checked"; the original value is kept in `extra`.
  function loadState(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.items)) throw new Error('Saved data is not an inventory');
    const seen = new Set();
    const tidy = (raw) => {
      const rec = readRecord(raw);
      if (!rec) return null;
      if (typeof raw.id === 'string' && raw.id && !seen.has(raw.id)) rec.item.id = raw.id;
      seen.add(rec.item.id);
      return rec.item;
    };
    const state = emptyState();
    state.items = data.items.map(tidy).filter(Boolean);
    state.deleted = (Array.isArray(data.deleted) ? data.deleted : []).map(tidy).filter(Boolean);
    state.reviews = (Array.isArray(data.reviews) ? data.reviews : []).filter((r) => r && SCHEDULED.includes(r.cycle) && isDate(r.date));
    const s = data.settings || {};
    state.settings.fortnightlyAnchor = isSaturday(s.fortnightlyAnchor) ? s.fortnightlyAnchor : null;
    state.settings.added = readAdded(s.added);
    state.settings.lastBackup = isDate(s.lastBackup) ? s.lastBackup : null;
    return state;
  }

  root.Inventory = {
    STATUSES, CYCLES, CATEGORIES, FOOD, PLACES, SCHEDULED, defaultCategory, soldIn, newId, nameKey, findByName, findNearMatch, statusOf, counts, isBlank,
    starterState, addLaterItems, loadState, localToday, addDays, fromIso, isSaturday, saturdayOnOrAfter, dueDates,
    lastReview, reviewDue, parseImport, planImport, mergeImport, stateFromImport,
  };
})(globalThis);
