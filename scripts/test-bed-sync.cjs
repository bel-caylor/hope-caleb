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
    bedsListEl: { contains: () => false }, document: { activeElement: null, querySelector: () => null }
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
      { __rowNumber: 2, name: 'Zoe', rsvp: 'yes' },
      { __rowNumber: 3, name: 'Amy', rsvp: 'yes' },
      { __rowNumber: 4, name: 'Sam', rsvp: 'no' },
      { __rowNumber: 5, name: 'Unselected nonattendee', rsvp: 'no' }
    ],
    getGuestRowNumber: guest => guest.__rowNumber,
    getGuestDisplayName: guest => guest.name,
    getGuestRsvpLabel: guest => guest.rsvp,
    getRsvpGroup: value => value,
    escapeHtml: value => String(value)
  });
  const links = { id: 'bed1', thursdayGuests: '[2,"4","9",2]' };
  context.links = links;
  const ids = vm.runInContext('getBedLinkedGuestIds(links, "thursday")', context);
  assert.deepEqual(Array.from(ids), ['2', '4', '9']);
  context.selected = ids;
  const options = vm.runInContext('getBedGuestOptions(selected)', context);
  assert.deepEqual(Array.from(options, guest => guest.id), ['4', '9', '2', '3'], 'selected guests precede other attendees');
  const summary = vm.runInContext('renderBedGuestPicker(links, "thursday")', context);
  assert.match(summary, /Linked guests \(3\)/);
  assert.match(summary, /Sam/);
  assert.match(summary, /Zoe/);
  assert.doesNotMatch(summary, /Amy|Unselected nonattendee|checkbox|<details>/);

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
  vm.runInContext(esbuild.transformSync(fn.replace('export function', 'function'), { loader: 'ts' }).code, server);
  const result = server.saveBedAssignment({ id: 'bed1', field: 'wednesday', value: ' Alex ' });
  assert.deepEqual(writes.map(w => w.col), [4, 3]);
  assert.equal(result.Wednesday, 'Alex');
  assert.equal(result.Thursday, '=someFormula()');
  assert.equal(result.Friday, 'Taylor');
  assert.throws(() => server.saveBedAssignment({ id: 'missing', field: 'friday', value: 'X' }), /no longer exists/);
  assert.throws(() => server.saveBedAssignment({ id: 'bed1', field: 'lodging', value: 'X' }), /assignment night/);
  console.log('Bed sync regression checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
