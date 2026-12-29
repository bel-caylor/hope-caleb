const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const source = fs.readFileSync('src/html/js/apps-planner.html', 'utf8');
function section(start, end) { return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))); }
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
async function main() {
  const pending = [];
  const bed = { id: 'bed1', wednesday: '', thursday: '', friday: '' };
  const context = vm.createContext({
    cachedBeds: [bed], bedSaveChains: new Map(), bedEditRevision: 0,
    bedsInlineStatusEl: {}, setStatus() {}, savePlannerSessionCache() {},
    upsertCachedBed(saved) { context.cachedBeds = [saved]; },
    backendRequest(method, payload) {
      assert.equal(method, 'saveBedAssignment');
      assert.deepEqual(Object.keys(payload).sort(), ['field', 'id', 'value']);
      const request = deferred(); pending.push({ ...request, payload }); return request.promise;
    }
  });
  vm.runInContext(section('  async function saveBedInlineAssignment', '  function getVolunteerRoles'), context);
  const input = field => ({ dataset: { bedId: 'bed1', bedField: field, bedValue: '' }, value: field === 'wednesday' ? 'Alex' : 'Sam' });
  const wed = input('wednesday'), thu = input('thursday');
  const first = context.commitBedInputValue(wed, wed.value);
  const second = context.commitBedInputValue(thu, thu.value);
  await new Promise(setImmediate);
  assert.equal(pending.length, 1, 'same bed saves must run in sequence');
  wed.value = 'Alex and Jo';
  pending[0].resolve({ ...bed, wednesday: 'Alex' });
  await first;
  await new Promise(setImmediate);
  assert.equal(pending.length, 2);
  assert.equal(wed.value, 'Alex and Jo', 'a save response must preserve newer typing');
  pending[1].resolve({ ...bed, wednesday: 'Alex', thursday: 'Sam' });
  await second;
  await new Promise(setImmediate);
  assert.equal(context.bedSaveChains.size, 0);
  assert.equal(context.cachedBeds[0].wednesday, 'Alex');
  assert.equal(context.cachedBeds[0].thursday, 'Sam');

  // A refresh begun before an edit must not reapply an old snapshot even if
  // the save completes before the refresh returns.
  const refresh = deferred();
  let applied = false;
  Object.assign(context, {
    currentView: 'planner', canUsePlanner: () => true, plannerContentEl: {},
    plannerDataReady: true, plannerLoadingMessageEl: null,
    backendRequest: () => refresh.promise,
    applyPlannerBootstrap() { applied = true; },
    bedsListEl: { contains: () => false, querySelectorAll: () => [] }, document: { activeElement: null, querySelector: () => null }
  });
  vm.runInContext(section('  function hasActiveBedEdit()', '  function renderBedsTable()'), context);
  vm.runInContext(section('  async function loadPlannerData()', '  function requirePlannerAccess()'), context);
  const loading = context.loadPlannerData();
  context.bedEditRevision += 1;
  refresh.resolve({ profile: { signedIn: true }, planner: { beds: [] } });
  await loading;
  assert.equal(applied, false, 'discard snapshots begun before the latest edit');

  // Linked guest summaries and dialog options must agree, including numeric
  // IDs and existing links whose guests no longer RSVP as attending.
  Object.assign(context, {
    cachedGuests: [
      { __rowNumber: 2, guestId: 'two', name: 'Zoe Adams', rsvp: 'yes', type: 'Family' },
      { __rowNumber: 3, guestId: 'three', name: 'Amy Young', rsvp: 'yes', type: 'Friends' },
      { __rowNumber: 4, guestId: 'four', name: 'Sam Brown', rsvp: 'no', type: 'Family' },
      { __rowNumber: 5, name: 'Unselected nonattendee', rsvp: 'no' }
    ],
    getGuestRowNumber: guest => guest.__rowNumber,
    getGuestDisplayName: guest => guest.name,
    getGuestRsvpLabel: guest => guest.rsvp,
    getGuestTypeValue: guest => guest.type || "",
    getRsvpGroup: value => value,
    escapeHtml: value => String(value)
  });
  vm.runInContext(section('  function compareGuestsByLastName(', '  function renderWorkspaceEventInvitees('), context);
  const links = { id: 'bed1', thursdayGuests: '["guest:two","guest:four","guest:nine","guest:two"]' };
  context.links = links;
  const ids = vm.runInContext('getBedLinkedGuestIds(links, "thursday")', context);
  assert.deepEqual(Array.from(ids), ['guest:two', 'guest:four', 'guest:nine']);
  context.selected = ids;
  const options = vm.runInContext('getBedGuestOptions(selected)', context);
  assert.deepEqual(Array.from(options.slice(0, 3), guest => guest.id).sort(), ['guest:four', 'guest:nine', 'guest:two'], 'selected guests precede other attendees');
  assert.deepEqual(Array.from(options.filter(guest => guest.id !== 'guest:nine'), guest => guest.id), ['guest:two', 'guest:four', 'guest:three'], 'sort by last name within each section');
  const summary = vm.runInContext('renderBedGuestPicker(links, "thursday")', context);
  assert.match(summary, /Linked guests \(3\)/);
  assert.match(summary, /Sam/);
  assert.match(summary, /Zoe/);
  assert.doesNotMatch(summary, /Amy|Unselected nonattendee|checkbox|<details>/);

  // Reordering rows must preserve identities. Old numeric links must never
  // resolve to the person who now occupies that row.
  context.cachedGuests[0].__rowNumber = 33;
  context.cachedGuests[1].__rowNumber = 2;
  const afterSort = vm.runInContext('renderBedGuestPicker(links, "thursday")', context);
  assert.match(afterSort, /Zoe/);
  assert.doesNotMatch(afterSort, /Amy/);
  context.legacyBed = { thursdayGuests: '["2"]' };
  const legacy = vm.runInContext('renderBedGuestPicker(legacyBed, "thursday")', context);
  assert.match(legacy, /Needs review/);
  assert.doesNotMatch(legacy, /Amy|Zoe/);

  // Filtering changes visibility only: checked guests outside the filter stay
  // checked and remain part of the Save payload.
  const filter = { addEventListener(type, callback) { this.change = callback; } };
  const empty = { hidden: true };
  const guestInputs = [
    { value: 'guest:two', checked: true },
    { value: 'guest:three', checked: true },
    { value: 'guest:four', checked: false }
  ];
  const labels = ['Family', 'Friends', 'Family'].map(guestType => ({ dataset: { guestType }, hidden: false }));
  const form = { addEventListener(type, callback) { this.submit = callback; } };
  const dialog = {
    setAttribute() {}, addEventListener() {}, showModal() {}, close() {},
    querySelector(selector) {
      if (selector === '[data-bed-guest-type]') return filter;
      if (selector === '[data-bed-guest-filter-empty]') return empty;
      if (selector === 'form') return form;
      return {};
    },
    querySelectorAll(selector) {
      if (selector === '[data-guest-type]') return labels;
      if (selector.includes(':checked')) return guestInputs.filter(input => input.checked);
      return [];
    }
  };
  let savedLinks;
  Object.assign(context, {
    document: { createElement: () => dialog, body: { append() {} } },
    requirePlannerAccess() {},
    backendRequest: async (method, payload) => { savedLinks = payload; return { ...links, [payload.field]: payload.value }; }
  });
  context.openBedGuestDialog(links, 'thursday', {});
  assert.ok(dialog.innerHTML.indexOf('Selected guests (3)') < dialog.innerHTML.indexOf('Other attending guests'));
  // Types are ['', 'Family', 'Friends'] because the unavailable link has no type.
  filter.change({ target: { value: '1' } });
  assert.deepEqual(labels.map(label => label.hidden), [false, true, false]);
  assert.equal(guestInputs[1].checked, true);
  filter.change({ target: { value: '' } });
  assert.ok(labels.every(label => !label.hidden));
  filter.change({ target: { value: '1' } });
  await form.submit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(savedLinks.value), ['guest:two', 'guest:three'], 'save includes checked guests hidden by the filter');

  // Updating the cache must refresh linked names even when table rendering is
  // suppressed while a dialog or cell edit holds focus.
  const linkedNames = { textContent: 'Stale name', hidden: false };
  const picker = {
    dataset: { bedGuestPicker: 'bed1', bedNight: 'thursday' },
    textContent: 'Linked guests (3)',
    closest: () => ({ querySelector: () => linkedNames })
  };
  context.bedsListEl = { querySelectorAll: () => [picker] };
  vm.runInContext(section('  function upsertCachedBed(', '  function upsertCachedTodo('), context);
  context.upsertCachedBed({ ...links, thursdayGuests: '["guest:two","guest:three"]' }, { render: false });
  assert.equal(picker.textContent, 'Linked guests (2)');
  assert.equal(linkedNames.textContent, 'Zoe Adams, Amy Young');
  assert.equal(linkedNames.hidden, false);
  context.upsertCachedBed({ ...links, thursdayGuests: '[]' }, { render: false });
  assert.equal(picker.textContent, 'Linked guests (0)');
  assert.equal(linkedNames.textContent, '');
  assert.equal(linkedNames.hidden, true);

  // Verify only the selected spreadsheet cell and timestamp are written,
  // even with reordered columns, leaving other nights/formulas untouched.
  const backend = fs.readFileSync('src/features/planner.ts', 'utf8');
  const fn = backend.slice(backend.indexOf('export function saveBedAssignment'), backend.indexOf('export function saveBed(input'));
  const writes = [];
  const rows = [['Friday', 'Id', 'UpdatedAt', 'Wednesday', 'Thursday'], ['Taylor', 'bed1', '', '', '=someFormula()']];
  const server = vm.createContext({
    requirePlannerAccess() {}, withSpreadsheetWriteLock: fn => fn(),
    ensureBedsSheet: () => ({ getDataRange: () => ({ getValues: () => rows }), getRange: (row, col) => ({ setValue(value) { writes.push({ row, col, value }); rows[row - 1][col - 1] = value; } }) }),
    SpreadsheetApp: { flush() {} }, BEDS_SHEET: 'Beds',
    readRows: () => [Object.fromEntries(rows[0].map((key, i) => [key, rows[1][i]]))], mapBedRow: row => row
  });
  vm.runInContext(esbuild.transformSync(fs.readFileSync('src/util/bed-guests.ts', 'utf8').replace('export function', 'function'), { loader: 'ts' }).code, server);
  vm.runInContext(esbuild.transformSync(fn.replace('export function', 'function'), { loader: 'ts' }).code, server);
  const result = server.saveBedAssignment({ id: 'bed1', field: 'wednesday', value: ' Alex ' });
  assert.deepEqual(writes.map(w => w.col), [4, 3]);
  assert.equal(result.Wednesday, 'Alex');
  assert.equal(result.Thursday, '=someFormula()');
  assert.equal(result.Friday, 'Taylor');
  assert.throws(() => server.saveBedAssignment({ id: 'missing', field: 'friday', value: 'X' }), /no longer exists/);
  assert.throws(() => server.saveBedAssignment({ id: 'bed1', field: 'lodging', value: 'X' }), /assignment night/);
  let guests = [{ 'Guest Id': 'two', Name: 'Zoe Adams' }, { Name: 'Amy Young' }];
  server.GUESTS_SHEET = 'Guests';
  server.readRows = name => name === 'Guests' ? guests : [Object.fromEntries(rows[0].map((key, i) => [key, rows[1][i]]))];
  rows[0].push('ThursdayGuests'); rows[1].push('[]');
  const saveLinks = value => server.saveBedAssignment({ id: 'bed1', field: 'thursdayGuests', value: JSON.stringify(value) });
  saveLinks(['guest:two', 'name:Amy Young']);
  assert.equal(rows[1][5], '["guest:two","name:Amy Young"]');
  guests.reverse();
  saveLinks(['guest:two']);
  assert.equal(rows[1][5], '["guest:two"]', 'sorting guests must not change persisted identity');
  const writeCount = writes.length;
  assert.throws(() => saveLinks(['2']), /need review/);
  assert.throws(() => saveLinks(['guest:missing']), /missing/);
  guests.push({ Name: 'Amy Young' });
  assert.throws(() => saveLinks(['name:Amy Young']), /duplicate/);
  assert.equal(writes.length, writeCount, 'invalid identities must not write any bed cells');
  console.log('Bed sync regression checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
