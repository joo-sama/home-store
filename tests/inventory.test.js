const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/starter-list.js');
require('../js/inventory.js');
const I = globalThis.Inventory;
const LIST = globalThis.STARTER_LIST;
const start = () => I.starterState(LIST);
const get = (s, name) => I.findByName(s.items, name);

test('supplied lists hold 9 / 42 / 66 / 37 items with no duplicates', () => {
  assert.deepEqual(Object.values(LIST).map((l) => l.length), [9, 42, 66, 37]);
  const names = Object.values(LIST).flat();
  assert.equal(new Set(names.map(I.nameKey)).size, 154);
  assert.equal(start().items.length, 154);
  for (const item of start().items) {
    assert.equal(I.findNearMatch(item.name, start().items.filter((i) => i.name !== item.name)), null, item.name);
  }
});

test('nothing is guessed for starter items', () => {
  for (const i of start().items) { assert.equal(i.status, 'unchecked'); assert.equal(i.reserve, null); }
  assert.equal(start().settings.fortnightlyAnchor, null);
});

test('spelling variations match, different items do not', () => {
  const same = [['Long red hot chilies', 'Long red hot chillies'], ['cooking yogurt', 'Cooking yoghurt'],
    ['Aluminum foil', 'Aluminium foil'], ['Ziploc bags, small', 'Small Ziploc bags'], ['Egg', 'Eggs'],
    ['tomato fresh', 'Fresh tomatoes'], ['Toothbrush', 'Toothbrushes'], ['Black eyed bean', 'Black-eyed beans']];
  for (const [a, b] of same) assert.equal(I.nameKey(a), I.nameKey(b), a);
  assert.notEqual(I.nameKey('Small nylon bags'), I.nameKey('Small dustbin bags'));
  assert.equal(I.findNearMatch('Small nylon bags', start().items), null);
  assert.equal(I.findNearMatch('Spagheti', start().items).name, 'Spaghetti');
});

test('counts add up and bad statuses count as not checked', () => {
  const items = [{ status: 'in' }, { status: 'low' }, { status: 'out' }, { status: 'constructor' }, {}];
  assert.deepEqual(I.counts(items), { total: 5, in: 1, low: 1, out: 1, unchecked: 2 });
});

test('review dates', () => {
  assert.deepEqual(I.dueDates('weekly', '2026-12-27'), { latest: '2026-12-26', next: '2027-01-02' });
  assert.deepEqual(I.dueDates('weekly', '2027-01-02'), { latest: '2027-01-02', next: '2027-01-09' });
  assert.deepEqual(I.dueDates('monthly', '2026-12-27'), { latest: '2026-12-01', next: '2027-01-01' });
  assert.equal(I.dueDates('fortnightly', '2026-12-27', null), null);
  assert.deepEqual(I.dueDates('fortnightly', '2026-12-27', '2027-01-02'), { latest: null, next: '2027-01-02' });
  assert.deepEqual(I.dueDates('fortnightly', '2027-01-20', '2027-01-02'), { latest: '2027-01-16', next: '2027-01-30' });
  const s = start();
  assert.equal(I.reviewDue(s, 'fortnightly', '2026-12-27').kind, 'unset');
  assert.equal(I.reviewDue(s, 'weekly', '2026-12-27').kind, 'upcoming');
  assert.equal(I.reviewDue(s, 'weekly', '2026-12-26').kind, 'today');
  s.reviews.push({ cycle: 'weekly', date: '2026-12-19' });
  assert.equal(I.reviewDue(s, 'weekly', '2026-12-27').kind, 'overdue');
  s.reviews.push({ cycle: 'weekly', date: '2026-12-27' });
  assert.equal(I.reviewDue(s, 'weekly', '2026-12-27').kind, 'upcoming');
});

test('merging an older tracker preserves everything', () => {
  const s = start();
  get(s, 'Rice').status = 'in'; get(s, 'Rice').reserve = '3';
  const parsed = I.parseImport(JSON.stringify({ inventory: [
    { itemName: 'milk', stockStatus: 'Running Low', reserveQuantity: 0, reviewCycle: 'Monthly', stockingPreference: 'Keep 2' },
    { itemName: 'Rice', stockStatus: 'Not checked' },
    { itemName: 'Small nylon bags', stockStatus: 'In stock', reserveQuantity: '2 packs' },
    { itemName: 'Large nylon bags', stockStatus: 'plenty' },
    { itemName: 'Vanilla ice cream', stockStatus: 'Out of stock', reviewCycle: 'PRN / On Demand' },
    { itemName: 'Ground pepper fish', reviewCycle: 'Fortnightly' },
  ] }));
  const plan = I.planImport(s, parsed);
  assert.equal(plan.matched.length, 2); assert.equal(plan.added.length, 4); assert.equal(plan.near.length, 0);
  I.mergeImport(s, parsed, plan);
  assert.equal(s.items.length, 158);
  const milk = get(s, 'Milk');
  assert.deepEqual([milk.status, milk.reserve, milk.cycle, milk.extra], ['low', 0, 'monthly', { stockingPreference: 'Keep 2' }]);
  assert.deepEqual([get(s, 'Rice').status, get(s, 'Rice').reserve], ['in', '3']);
  assert.deepEqual([get(s, 'Small nylon bags').cycle, get(s, 'Small nylon bags').reserve], [null, '2 packs']);
  const large = get(s, 'Large nylon bags');
  assert.deepEqual([large.status, large.extra], ['unchecked', { stockStatus: 'plenty' }]);
  assert.equal(get(s, 'Vanilla ice cream').cycle, 'prn');
  assert.equal(get(s, 'Ground pepper fish').status, 'unchecked');
  const c = I.counts(s.items);
  assert.equal(c.in + c.low + c.out + c.unchecked, c.total);
});

test('backup round-trips, including deleted items, reviews and extras', () => {
  const s = start();
  Object.assign(get(s, 'Milk'), { status: 'out', reserve: '1', extra: { stockingPreference: 'x' } });
  s.deleted.push({ ...s.items.pop(), deletedAt: '2026-12-27' });
  s.reviews.push({ cycle: 'weekly', date: '2026-12-26' });
  s.settings.fortnightlyAnchor = '2027-01-02';
  const back = I.stateFromImport(I.parseImport(JSON.stringify(s)));
  const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' ? undefined : v)));
  assert.deepEqual(strip(back), strip(s));
  assert.deepEqual(I.loadState(JSON.stringify(s)), s);
});

test('CSV import, repeated names and unusable files', () => {
  const p = I.parseImport('Item name,Stock status,Reserve\r\n"Beans, green",Low,2\r\nBean green,Out,\r\n');
  assert.equal(p.records.length, 1);
  assert.equal(p.records[0].item.status, 'low');
  assert.deepEqual(p.repeated, ['Bean green']);
  for (const bad of ['', 'hello', '42', '{}', '[]', 'null']) assert.equal(I.parseImport(bad).records.length, 0);
});

test('every supplied and older item has exactly one category', () => {
  const placed = Object.values(globalThis.STARTER_CATEGORIES).flat();
  assert.equal(new Set(placed.map(I.nameKey)).size, placed.length);
  assert.equal(placed.length, 159);
  for (const i of start().items) assert.notEqual(i.category, 'other', i.name);
  for (const c of Object.keys(globalThis.STARTER_CATEGORIES)) assert.ok(I.CATEGORIES[c]);
});

test('lists saved before categories existed gain them and keep everything else', () => {
  const old = { items: [
    { id: 'a', name: 'Bread', status: 'low', reserve: '1', cycle: 'monthly' },
    { id: 'b', name: 'Birthday candles', status: 'in', reserve: null, cycle: null },
    { id: 'c', name: 'Yam', status: 'out', reserve: null, cycle: 'prn', category: 'produce', place: 'samaru' },
  ] };
  assert.deepEqual(I.loadState(JSON.stringify(old)).items, [
    { ...old.items[0], category: 'breakfast', place: null },
    { ...old.items[1], category: 'other', place: null },
    old.items[2],
  ]);
});

test('places are never guessed, and "both" counts for either', () => {
  for (const i of start().items) assert.equal(i.place, null);
  assert.ok(I.soldIn({ place: 'both' }, 'shika') && I.soldIn({ place: 'both' }, 'samaru'));
  assert.ok(!I.soldIn({ place: 'samaru' }, 'shika') && !I.soldIn({ place: null }, 'shika'));
  const rec = I.parseImport('[{"name":"Rice","location":"Top shelf"},{"name":"Yam","location":"SAMARU"}]').records;
  assert.deepEqual([rec[0].item.place, rec[0].item.extra, rec[1].item.place], [null, { location: 'Top shelf' }, 'samaru']);
});

test('later items are added once, and never come back after deletion', () => {
  const later = globalThis.LATER_ITEMS;
  const s = I.loadState(JSON.stringify({ items: [{ id: 'a', name: 'Milk', status: 'low', reserve: '1', cycle: 'weekly' }] }));
  const milk = JSON.stringify(s.items[0]);
  assert.equal(I.addLaterItems(s, later), true);
  assert.equal(JSON.stringify(s.items[0]), milk);
  const added = get(s, 'Activated charcoal');
  assert.deepEqual([added.status, added.reserve, added.cycle, added.category], ['unchecked', null, null, 'toiletries']);
  s.items.pop();
  const again = I.loadState(JSON.stringify(s));
  assert.equal(I.addLaterItems(again, later), false);
  assert.equal(again.items.length, 1);
  const own = I.loadState(JSON.stringify({ items: [{ name: 'activated charcoal', status: 'in' }] }));
  I.addLaterItems(own, later);
  assert.deepEqual([own.items.length, own.items[0].status], [1, 'in']);
});
