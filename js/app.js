(function () {
  'use strict';

  const I = globalThis.Inventory;
  // Old spelling kept on purpose: changing it would lose saved lists.
  const STORE = 'melgoma-stocktake-v1';
  const $ = (id) => document.getElementById(id);
  const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  const plural = (n, one = 'item', many = one + 's') => `${n} ${n === 1 ? one : many}`;

  // Builds an element. Text is always set as text, never as HTML.
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...children.flat().filter((c) => c != null && c !== false));
    return el;
  }

  function jar(status) {
    const parts = {
      in: '<rect x="5" y="9.500" width="12" height="13" rx="2" fill="currentColor"/>',
      low: '<rect x="5" y="18" width="12" height="4.500" rx="1.500" fill="currentColor"/>',
      out: '',
      unchecked: '<path d="M8.700 13.200a2.400 2.400 0 1 1 3.400 2.200c-.8.4-1.100.8-1.100 1.500" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/><circle cx="11" cy="20" r="1.100" fill="currentColor"/>',
    };
    const box = document.createElement('template');
    box.innerHTML = `<svg class="jar" viewBox="0 0 22 26" aria-hidden="true"><rect x="5" y="1" width="12" height="3.500" rx="1.200" fill="currentColor"/><rect x="2.500" y="7" width="17" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="1.700"${status === 'unchecked' ? ' stroke-dasharray="3 2.200"' : ''}/>${parts[status]}</svg>`;
    return box.content.firstChild;
  }

  function formatDate(iso, today) {
    const sameYear = iso.slice(0, 4) === today.slice(0, 4);
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric',
    }).format(I.fromIso(iso));
  }

  // ---------- Saving ----------

  let state;
  let canSave = true;

  function showProblem(text) { $('problem').textContent = text; $('problem').hidden = !text; }

  function save() {
    if (!canSave) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
      showProblem('');
    } catch (e) {
      showProblem('Your last change could not be saved in this browser. Download a backup from Settings so you don’t lose it.');
    }
  }

  function load() {
    let text = null;
    try { text = localStorage.getItem(STORE); }
    catch (e) {
      canSave = false;
      state = I.starterState(globalThis.STARTER_LIST);
      showProblem('This browser is blocking saved data, so changes will be lost when you close the page.');
      return;
    }
    if (text === null) {
      state = I.starterState(globalThis.STARTER_LIST);
      save();
      return;
    }
    try { state = I.loadState(text); }
    catch (e) {
      // Never overwrite data we couldn't read.
      canSave = false;
      state = I.starterState(globalThis.STARTER_LIST);
      showProblem('Your saved list could not be read. It has been left untouched, and changes made now won’t be saved. Import a backup and choose “Replace my list” to start saving again.');
    }
  }

  let undoText = null;
  let toastTimer;
  function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; undoText = null; }
  function toast(message, snapshot) {
    hideToast();
    undoText = snapshot || null;
    $('toast-text').textContent = message;
    $('toast-undo').hidden = !snapshot;
    $('toast').hidden = false;
    toastTimer = setTimeout(hideToast, 10000);
  }

  // Every change goes through here: apply, save, redraw, offer Undo.
  function commit(change, message) {
    const before = JSON.stringify(state);
    change();
    save();
    hideToast();
    render();
    if (message) toast(message, before);
  }

  // ---------- Filters ----------

  // One choice per group; groups combine. The address hash holds them so a refresh keeps them.
  const NO_FILTER = { status: '', cycle: '', category: '', place: '' };
  const filter = { ...NO_FILTER };
  let lowFirst = new Set(); // Low/out items when the review was opened, so rows don't jump while updating.
  const reviewing = () => I.SCHEDULED.includes(filter.cycle);
  const filtering = () => Object.values(filter).some(Boolean);

  const TESTS = {
    status: (i, v) => I.statusOf(i) === v || (v === 'lowout' && ['low', 'out'].includes(I.statusOf(i))),
    cycle: (i, v) => (i.cycle || 'none') === v,
    category: (i, v) => i.category === v || (v === 'food' && I.FOOD.includes(i.category)),
    place: (i, v) => I.soldIn(i, v),
  };
  const LABELS = {
    status: { in: 'In stock', low: 'Running low', out: 'Out of stock', lowout: 'Low or out', unchecked: 'Not checked' },
    cycle: { ...I.CYCLES, none: 'No cycle' },
    category: { food: 'All food', ...I.CATEGORIES },
    place: { shika: 'Shika', samaru: 'Samaru' },
  };
  const GROUPS = { status: 'Stock', cycle: 'Review', place: 'Where to buy', category: 'Category' };

  // Items passing every filter, except the named group when counting its options.
  const passing = (except) => state.items.filter((i) =>
    Object.keys(filter).every((g) => g === except || !filter[g] || TESTS[g](i, filter[g])));

  function startReviewOrder() {
    lowFirst = new Set(state.items.filter((i) => TESTS.status(i, 'lowout')).map((i) => i.id));
  }

  const LINKS = { // Addresses used before filters were combined.
    'running-low': 'status=low', 'out-of-stock': 'status=out', 'in-stock': 'status=in', 'not-checked': 'status=unchecked',
    weekly: 'cycle=weekly', fortnightly: 'cycle=fortnightly', monthly: 'cycle=monthly', 'on-demand': 'cycle=prn', 'no-cycle': 'cycle=none',
  };

  function readFilters() {
    const hash = location.hash.slice(1);
    const params = new URLSearchParams(Object.hasOwn(LINKS, hash) ? LINKS[hash] : hash);
    for (const g of Object.keys(filter)) {
      const v = params.get(g);
      filter[g] = v && Object.hasOwn(LABELS[g], v) ? v : '';
    }
    startReviewOrder();
  }

  function setFilters(changes) {
    const cycle = filter.cycle;
    Object.assign(filter, changes);
    if (filter.cycle !== cycle) startReviewOrder();
    const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
    history.replaceState(null, '', location.pathname + location.search + (params ? '#' + params : ''));
    render();
  }

  function clearAll() { $('search').value = ''; setFilters(NO_FILTER); }

  // ---------- Drawing ----------

  function render() {
    const focusKey = document.activeElement && document.activeElement.dataset.key;
    const today = I.localToday();
    renderHeader(today);
    renderFilters(today);
    renderList(today);
    $('open-deleted').textContent = `View deleted items (${state.deleted.length})`;
    if (focusKey) {
      const el = document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
      if (el) el.focus({ preventScroll: true });
    }
  }

  function dueText(cycle, today) {
    const due = I.reviewDue(state, cycle, today);
    if (due.kind === 'unset') return { text: 'No date set' };
    if (due.kind === 'today') return { text: 'Due today', now: true };
    if (due.kind === 'overdue') return { text: 'Overdue', now: true };
    return { text: `Due ${formatDate(due.date, today)}` };
  }

  function renderHeader(today) {
    $('total').textContent = plural(state.items.length);
    const due = reviewing() ? [] : I.SCHEDULED.filter((c) => dueText(c, today).now);
    $('due').hidden = !due.length;
    $('due').replaceChildren(...due.map((c) => h('button', {
      type: 'button', class: 'due', 'data-key': 'due-' + c, onclick: () => { clearAll(); setFilters({ cycle: c }); },
    }, h('span', {}, `${I.CYCLES[c]} review ${dueText(c, today).text.toLowerCase()}`), h('strong', {}, 'Start'))));
  }

  function renderFilters(today) {
    const none = state.items.some((i) => !i.cycle);
    $('filter-groups').replaceChildren(...Object.entries(GROUPS).map(([g, title]) => {
      const pool = passing(g);
      const values = Object.keys(LABELS[g]).filter((v) => v !== 'none' || none || filter.cycle === 'none');
      return h('fieldset', { class: 'group-' + g }, h('legend', {}, title), h('div', { class: 'chips' }, values.map((v) => {
        const due = g === 'cycle' && I.SCHEDULED.includes(v) && dueText(v, today);
        return h('button', {
          type: 'button', class: 'chip', 'data-key': `chip-${g}-${v}`, 'aria-pressed': String(filter[g] === v),
          onclick: () => setFilters({ [g]: filter[g] === v ? '' : v }),
        }, LABELS[g][v], ' ', h('small', {}, String(pool.filter((i) => TESTS[g](i, v)).length)),
        due && h('small', { class: 'when' + (due.now ? ' now' : '') }, due.text));
      })));
    }));
    $('clear-filter').hidden = !filtering();
    const on = Object.keys(GROUPS).filter((g) => filter[g]);
    $('open-filter').classList.toggle('on', on.length > 0);
    $('active').hidden = !on.length;
    $('active').replaceChildren(...on.map((g) => h('button', {
      type: 'button', class: 'chip', 'aria-label': `Remove filter: ${LABELS[g][filter[g]]}`, onclick: () => { setFilters({ [g]: '' }); $('open-filter').focus({ preventScroll: true }); },
    }, LABELS[g][filter[g]], h('span', { 'aria-hidden': 'true' }, '×'))));
  }

  function renderList(today) {
    const pool = passing().sort(byName);
    const query = $('search').value.trim();
    const key = I.nameKey(query);
    const plain = query.toLowerCase();
    const shown = query ? pool.filter((i) => i.name.toLowerCase().includes(plain) || (key && I.nameKey(i.name).includes(key))) : pool;

    let note = query || filtering() ? plural(shown.length) : '';
    if (reviewing()) {
      const last = I.lastReview(state, filter.cycle);
      const due = dueText(filter.cycle, today).text;
      note += `, ${due[0].toLowerCase()}${due.slice(1)}`;
      if (last) note += `, last finished ${formatDate(last, today)}`;
    }
    $('list-note').textContent = note;
    $('apply-filter').textContent = `Show ${plural(shown.length)}`;

    $('review-bar').hidden = !reviewing();
    $('set-anchor').hidden = filter.cycle !== 'fortnightly' || !!state.settings.fortnightlyAnchor;

    const list = (items) => h('ul', { class: 'items', role: 'list' }, items.map(row));
    const byCategory = (items) => Object.keys(I.CATEGORIES).flatMap((c) => {
      const group = items.filter((i) => i.category === c);
      return group.length ? [h('h3', { class: 'group' }, I.CATEGORIES[c]), list(group)] : [];
    });
    const out = [];
    if (!shown.length) {
      const noPlace = filter.place && !state.items.some((i) => I.soldIn(i, filter.place));
      out.push(h('div', { class: 'empty' }, h('p', {}, !state.items.length ? 'Your inventory is empty. Use “Add” to start your list.'
        : noPlace ? `No items are set to ${I.PLACES[filter.place]} yet. To add one, open an item and choose “Where to buy”.`
          : 'No items match.'),
      state.items.length > 0 && h('button', { type: 'button', class: 'btn', id: 'show-all', onclick: clearAll }, 'Show all items')));
    } else if (reviewing()) {
      const first = shown.filter((i) => lowFirst.has(i.id));
      if (first.length) out.push(h('h3', { class: 'group' }, 'Running low and out of stock'), list(first));
      out.push(...byCategory(shown.filter((i) => !lowFirst.has(i.id))));
    } else out.push(...byCategory(shown));
    $('list').replaceChildren(...out);
  }

  function row(item) {
    const status = I.statusOf(item);
    const quick = reviewing() && h('div', { class: 'quick', role: 'group', 'aria-label': `Status of ${item.name}` },
      ['in', 'low', 'out'].map((s) => h('button', {
        type: 'button', class: 'is-' + s, 'aria-pressed': String(status === s), 'data-key': `quick-${s}-${item.id}`,
        onclick: () => commit(() => { find(item.id).status = s; }),
      }, I.STATUSES[s])));
    const li = h('li', {},
      h('button', { type: 'button', class: 'swipe-delete', onclick: () => remove(item.id), 'aria-label': `Delete ${item.name}` }, 'Delete'),
      h('div', { class: 'item' + (quick ? ' reviewing' : '') },
        h('button', { type: 'button', class: 'name', 'data-key': 'name-' + item.id, 'aria-label': `Edit ${item.name}`, onclick: () => openItem(item.id) }, item.name),
        h('div', { class: 'facts' },
          quick ? status === 'unchecked' && h('span', { class: 'fact-cycle' }, I.STATUSES.unchecked)
            : item.cycle && h('span', { class: 'fact-cycle' }, I.CYCLES[item.cycle]),
          item.place && h('span', { class: 'fact-place' }, I.PLACES[item.place]),
          !I.isBlank(item.reserve) && h('span', { class: 'fact-reserve' }, `Reserve: ${item.reserve}`)),
        !quick && h('div', { class: 'status is-' + status }, status !== 'unchecked' && jar(status), I.STATUSES[status]),
        quick,
        h('div', { class: 'desk' },
          h('button', { type: 'button', class: 'btn quiet remove', 'aria-label': `Delete ${item.name}`, onclick: () => remove(item.id) }, 'Delete'))));
    addSwipe(li);
    return li;
  }

  // ---------- Swipe to reveal Delete (touch only) ----------

  const OPEN = -96;
  let openRow = null;
  function setSwipe(li, open) {
    li.lastChild.style.transform = open ? `translateX(${OPEN}px)` : '';
    li.classList.toggle('swiped', open);
    if (open) { if (openRow && openRow !== li) setSwipe(openRow, false); openRow = li; }
    else if (openRow === li) openRow = null;
  }

  function addSwipe(li) {
    const face = li.lastChild;
    let start = null, dx = 0, swiping = false, ignoreClick = false;
    face.addEventListener('pointerdown', (e) => {
      ignoreClick = false;
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      start = { x: e.clientX, y: e.clientY, from: openRow === li ? OPEN : 0 };
      swiping = false;
    });
    face.addEventListener('pointermove', (e) => {
      if (!start) return;
      const mx = e.clientX - start.x, my = e.clientY - start.y;
      if (!swiping) {
        if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(my)) return;
        swiping = true;
        face.setPointerCapture(e.pointerId);
        face.classList.add('dragging');
        li.classList.add('swiped');
      }
      dx = Math.max(OPEN, Math.min(0, start.from + mx));
      face.style.transform = `translateX(${dx}px)`;
    });
    const end = (e) => {
      if (start && swiping) {
        ignoreClick = true;
        face.classList.remove('dragging');
        setSwipe(li, e.type === 'pointerup' ? dx < OPEN / 2 : start.from === OPEN);
      }
      start = null; swiping = false;
    };
    face.addEventListener('pointerup', end);
    face.addEventListener('pointercancel', end);
    face.addEventListener('click', (e) => {
      if (!ignoreClick && openRow !== li) return;
      if (!ignoreClick) setSwipe(li, false); // tapping an open row closes it
      ignoreClick = false;
      e.stopPropagation(); e.preventDefault();
    }, true);
  }

  // ---------- Items ----------

  const find = (id) => state.items.find((i) => i.id === id);
  let editing = null;

  function openItem(id) {
    editing = id ? find(id) : null;
    const item = editing || { name: '', status: 'unchecked', reserve: null, cycle: I.CYCLES[filter.cycle] ? filter.cycle : null,
      category: I.CATEGORIES[filter.category] ? filter.category : 'other', place: filter.place || null };
    $('item-title').textContent = editing ? 'Edit item' : 'Add item';
    $('f-name').value = item.name;
    $('f-name').removeAttribute('aria-invalid');
    $('f-name-error').textContent = '';
    $('f-status').replaceChildren(...Object.entries(I.STATUSES).map(([value, label]) => {
      const input = h('input', { type: 'radio', name: 'status', value });
      input.checked = I.statusOf(item) === value;
      return h('label', { class: 'is-' + value }, input, jar(value), label);
    }));
    $('f-cycle').replaceChildren(
      ...(item.cycle ? [] : [h('option', { value: '' }, editing ? 'No review cycle' : 'Choose a cycle')]),
      ...Object.entries(I.CYCLES).map(([value, label]) => h('option', { value }, label)));
    $('f-cycle').value = item.cycle || '';
    $('f-category').replaceChildren(...Object.entries(I.CATEGORIES).map(([value, label]) => h('option', { value }, label)));
    $('f-category').value = item.category;
    $('f-place').replaceChildren(h('option', { value: '' }, 'Not set'), ...Object.entries(I.PLACES).map(([value, label]) => h('option', { value }, value === 'both' ? 'Either one' : label)));
    $('f-place').value = item.place || '';
    $('f-reserve').value = I.isBlank(item.reserve) ? '' : item.reserve;
    const extra = Object.entries(item.extra || {}).filter(([, v]) => typeof v !== 'object');
    $('f-extra').hidden = !extra.length;
    $('f-extra').replaceChildren(...extra.map(([k, v]) => {
      const label = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
      return h('div', {}, h('dt', {}, label[0].toUpperCase() + label.slice(1)), h('dd', {}, String(v)));
    }));
    $('f-delete').hidden = !editing;
    $('item-dialog').showModal();
    if (editing) $('f-status').querySelector(':checked').focus();
    else $('f-name').focus();
  }

  $('item-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('f-name').value.trim();
    const clash = I.findByName(state.items, name, editing && editing.id);
    const error = !I.nameKey(name) ? 'Enter an item name.' : clash ? `“${clash.name}” is already in your list.` : '';
    // An imported pair of similar names must not block other edits to either one.
    if (error && !(editing && name === editing.name)) {
      $('f-name-error').textContent = error;
      $('f-name').setAttribute('aria-invalid', 'true');
      $('f-name').focus();
      return;
    }
    const reserve = $('f-reserve').value.trim();
    const values = {
      name, status: $('f-status').querySelector(':checked').value, cycle: $('f-cycle').value || null,
      category: $('f-category').value, place: $('f-place').value || null,
      reserve: editing && String(editing.reserve) === reserve ? editing.reserve : reserve || null,
    };
    const id = editing && editing.id;
    $('item-dialog').close();
    if (id) {
      const item = find(id);
      if (!item) return;
      if (Object.keys(values).every((k) => (item[k] ?? null) === values[k])) return;
      commit(() => Object.assign(item, values), `${name} saved.`);
    } else commit(() => state.items.push({ id: I.newId(), ...values }), `${name} added.`);
  });

  function remove(id) {
    const item = find(id);
    if (!item) return;
    commit(() => {
      state.items = state.items.filter((i) => i.id !== id);
      state.deleted.unshift({ ...item, deletedAt: I.localToday() });
    }, `${item.name} deleted.`);
  }
  $('f-delete').addEventListener('click', () => { $('item-dialog').close(); remove(editing.id); });

  // ---------- Deleted items ----------

  function renderDeleted() {
    $('deleted-error').textContent = '';
    $('deleted-list').replaceChildren(state.deleted.length
      ? h('ul', { class: 'deleted', role: 'list' }, state.deleted.map((d) => h('li', {},
        h('strong', {}, d.name),
        h('button', { type: 'button', class: 'btn', 'aria-label': `Restore ${d.name}`, onclick: () => restore(d) }, 'Restore'),
        h('button', { type: 'button', class: 'btn quiet', 'aria-label': `Delete ${d.name} permanently`, onclick: () => confirmForever(d) }, 'Delete permanently'))))
      : h('p', { class: 'hint' }, 'Nothing here. Items you delete can be restored from this page.'));
  }

  function restore(d) {
    const clash = I.findByName(state.items, d.name);
    if (clash) { $('deleted-error').textContent = `“${clash.name}” is already in your list, so this copy can’t be restored.`; return; }
    commit(() => {
      state.deleted = state.deleted.filter((x) => x.id !== d.id);
      const { deletedAt, ...item } = d;
      state.items.push(item);
    });
    renderDeleted();
    $('deleted-dialog').querySelector('button').focus();
  }

  let doomed = null;
  function confirmForever(d) {
    doomed = d.id;
    $('confirm-title').textContent = `Permanently delete ${d.name}?`;
    $('confirm-dialog').showModal();
  }
  $('confirm-yes').addEventListener('click', () => {
    $('confirm-dialog').close();
    commit(() => { state.deleted = state.deleted.filter((x) => x.id !== doomed); });
    renderDeleted();
  });
  $('open-deleted').addEventListener('click', () => { $('settings-dialog').close(); renderDeleted(); $('deleted-dialog').showModal(); });

  // ---------- Reviews ----------

  $('finish-review').addEventListener('click', () => {
    const cycle = filter.cycle;
    const date = I.localToday();
    commit(() => {
      if (!state.reviews.some((r) => r.cycle === cycle && r.date === date)) state.reviews.push({ cycle, date });
    }, `${I.CYCLES[cycle]} review finished.`);
    const [message, snapshot] = [$('toast-text').textContent, undoText];
    clearAll();
    toast(message, snapshot);
    window.scrollTo(0, 0);
  });

  // ---------- Settings, backup and import ----------

  function openSettings() {
    const today = I.localToday();
    const anchor = state.settings.fortnightlyAnchor;
    const first = I.saturdayOnOrAfter(today);
    const second = I.addDays(first, 7);
    // Any start date falls on one of the next two Saturdays' fortnights.
    let current = null;
    if (anchor) {
      const due = I.dueDates('fortnightly', today, anchor);
      current = due.latest === today ? today : due.next;
    }
    $('anchor-legend').textContent = anchor ? 'Your next fortnightly review is on:' : 'Which Saturday should fortnightly reviews start on?';
    const options = current && ![first, second].includes(current) ? [first, second, current] : [first, second];
    $('anchor-choices').replaceChildren(...options.map((date) => {
      const input = h('input', { type: 'radio', name: 'anchor', value: date, onchange: () => commit(() => { state.settings.fortnightlyAnchor = date; }) });
      input.checked = date === current;
      return h('label', {}, input, formatDate(date, today));
    }));
    const last = state.settings.lastBackup;
    $('last-backup').textContent = last ? `Last backup downloaded: ${formatDate(last, today)}.` : 'You haven’t downloaded a backup yet.';
    $('import-error').textContent = '';
    if (!$('settings-dialog').open) $('settings-dialog').showModal();
  }
  $('open-settings').addEventListener('click', openSettings);

  $('export').addEventListener('click', () => {
    const today = I.localToday();
    commit(() => { state.settings.lastBackup = today; });
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: `milgoma-stocktake-${today}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    openSettings();
  });

  let pending = null;
  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async () => {
    const file = $('import-file').files[0];
    $('import-file').value = '';
    if (!file) return;
    let parsed = null;
    try { parsed = I.parseImport(await file.text()); } catch (e) { /* reported below */ }
    if (!parsed || !parsed.records.length) {
      $('import-error').textContent = 'No items were found in that file. Choose a backup from this site, or a JSON or CSV list with a name for each item.';
      return;
    }
    $('import-error').textContent = '';
    const plan = I.planImport(state, parsed);
    pending = { parsed, plan };
    const { matched, added, near } = plan;
    $('import-body').replaceChildren(...[
      h('p', {}, `${file.name} has ${plural(parsed.records.length)}.`),
      h('div', {}, h('p', {}, h('strong', {}, 'Add to my list')), h('ul', {},
        h('li', {}, `${plural(matched.length)} already in your list will be updated from the file.`),
        h('li', {}, `${plural(added.length, 'new item')} will be added.`),
        h('li', {}, 'Everything else stays as it is. Blank or “Not checked” entries in the file won’t overwrite what you have.'))),
      h('p', {}, h('strong', {}, 'Replace my list'), ` removes your current ${plural(state.items.length)} and uses only the file. Choose this to restore a backup exactly.`),
      parsed.repeated.length && h('p', {}, `Repeated in the file, so combined with the first entry: ${parsed.repeated.join(', ')}.`),
      parsed.skipped && h('p', {}, `${plural(parsed.skipped, 'entry', 'entries')} without a name will be skipped.`),
      ...near.map((n) => {
        const select = h('select', { onchange: (e) => { n.same = e.target.value === 'same'; } },
          h('option', { value: 'same' }, `Same item as ${n.match.name}`),
          h('option', { value: 'new' }, 'A different item'));
        return h('label', { class: 'near' }, h('span', {}, `“${n.rec.item.name}” in the file looks like “${n.match.name}”. If you add to your list, treat it as:`), select);
      }),
    ].filter(Boolean));
    $('settings-dialog').close();
    $('import-dialog').showModal();
  });
  $('import-merge').addEventListener('click', () => {
    $('import-dialog').close();
    commit(() => I.mergeImport(state, pending.parsed, pending.plan), 'Import finished.');
  });
  $('import-replace').addEventListener('click', () => {
    $('import-dialog').close();
    canSave = true;
    commit(() => { state = I.stateFromImport(pending.parsed); }, 'Your list was replaced.');
  });

  // ---------- Page events ----------

  $('add-item').addEventListener('click', () => openItem(null));
  $('set-anchor').addEventListener('click', openSettings);
  $('open-filter').addEventListener('click', () => $('filter-dialog').showModal());
  $('filter-dialog').addEventListener('click', (e) => { if (e.target === $('filter-dialog')) $('filter-dialog').close(); });
  $('filter-dialog').addEventListener('close', () => window.scrollTo(0, 0));
  $('clear-filter').addEventListener('click', () => { setFilters(NO_FILTER); $('apply-filter').focus(); });
  $('search').addEventListener('input', () => renderList(I.localToday()));
  $('toast-undo').addEventListener('click', () => {
    if (!undoText) return;
    state = JSON.parse(undoText);
    save();
    hideToast();
    render();
  });
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  window.addEventListener('hashchange', () => { readFilters(); render(); });
  // Keep two open tabs in step.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE || e.newValue === null) return;
    try { state = I.loadState(e.newValue); } catch (err) { return; }
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    hideToast();
    render();
  });
  // Refresh due dates when the page is reopened on another day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  load();
  if (I.addLaterItems(state, globalThis.LATER_ITEMS)) save();
  readFilters();
  render();
})();
