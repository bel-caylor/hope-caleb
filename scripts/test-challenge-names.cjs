const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');

async function main() {
  const rows = [];
  // Reordered sheet columns ensure writes use header names, not fixed offsets.
  const headers = ['Revision', 'Guest Name', 'Lists', 'Guest Key', 'Updated At'];
  const saveCells = cells => Object.fromEntries(headers.map((header, i) => [header, header === 'Guest Name' ? cells[i].replace(/^'/, '') : cells[i]]));
  const sheet = {
    getLastColumn: () => headers.length,
    getRange(row) {
      return { getValues: () => [headers], setValues(values) { rows[row - 2] = saveCells(values[0]); } };
    },
    appendRow(cells) { rows.push(saveCells(cells)); }
  };
  const source = fs.readFileSync('src/features/challenge-names.ts', 'utf8').replace(/^import .*;\r?\n/gm, '');
  const code = await esbuild.transform(source, { loader: 'ts', format: 'cjs', target: 'es2020' });
  const context = vm.createContext({ exports: {}, module: { exports: {} }, ensureSheet: () => sheet, readRows: () => rows, withSpreadsheetWriteLock: fn => fn(), listPublicChallengeTables: () => [{ name: 'Table 1', guests: ['Hope Caylor'] }] });
  vm.runInContext(code.code, context);
  const api = context.module.exports;
  const lists = api.validateNameLists({ pastors: ['  Alice Smith ', 'alice smith', 'Bob Jones'], cuba: ['Alice Smith'] });
  assert.equal(lists.pastors.length, 2);
  assert.equal(lists.cuba.length, 1, 'a person may count in multiple categories');
  assert.throws(() => api.validateNameLists({ engineers: ['bad\nname'] }));
  assert.throws(() => api.validateNameLists({ engineers: Array(151).fill('A') }));
  function save(guestName, lists, revision = 'revision-00001') { return api.saveChallengeNames({ guestName, lists: JSON.stringify(lists), revision }); }
  save('Guest One', { pastors: ['Alice', 'Bob'], cuba: ['Alice'] });
  save('Guest Two', { engineers: ['Engineer A', 'Engineer B', 'Engineer C'] });
  let state = api.getChallengeNamesState('Guest One');
  assert.equal(state.leader.total, 3); assert.equal(state.leader.names.length, 2, 'ties are shown');
  assert.equal(state.categories.pastors.total, 2); assert.equal(state.own.lists.pastors.length, 2);
  assert.equal(state.tables, undefined, 'seating is loaded only when requested');
  assert.equal(state.own.revision, 'revision-00001');
  save(' guest one ', { pastors: ['Alice'] }, 'revision-00002');
  assert.equal(rows.length, 2, 'editing updates the same guest instead of inflating totals');
  state = api.getChallengeNamesState('GUEST ONE', true);
  assert.equal(state.own.lists.pastors.length, 1); assert.equal(state.own.revision, 'revision-00002');
  assert.equal(state.leader.names[0], 'Guest Two'); assert.equal(state.tables.length, 1);
  assert.equal(api.getChallengeNamesState('Other Guest').own, null, 'other guests do not receive someone else’s answers');
  assert.equal(state.leader.lists, undefined, 'leaderboard exposes totals and names, not answer lists');
  assert.throws(() => save('', {})); assert.throws(() => api.saveChallengeNames({ guestName: 'Guest', lists: '{}', revision: 'bad' }));

  const feed = fs.readFileSync('src/features/feed.ts', 'utf8');
  const start = feed.indexOf('export function listPublicChallengeTables()');
  const end = feed.indexOf('/** Full guest rows', start);
  const directoryCode = await esbuild.transform(feed.slice(start, end), { loader: 'ts', format: 'cjs' });
  const directory = vm.createContext({ exports: {}, module: { exports: {} }, TABLES_SHEET: 'Tables', readRows: () => [{ 'Table Name': 'Table 2' }, { 'Table Name': 'Table 1' }], readPlannerGuestRows: () => [
    { name: 'Guest A', 'Table Number': 'Table 1', rsvp: 'Yes', phone: 'PRIVATE', type: 'PRIVATE' },
    { name: 'Declined', 'Table Number': 'Table 1', rsvp: 'No' },
    { name: 'Unassigned', 'Table Number': '', rsvp: 'Yes' }
  ] });
  vm.runInContext(directoryCode.code, directory);
  const tables = JSON.parse(JSON.stringify(directory.module.exports.listPublicChallengeTables()));
  assert.deepEqual(tables, [{ name: 'Table 1', guests: ['Guest A'] }, { name: 'Table 2', guests: [] }]);
  console.log('Challenge totals, duplicate handling, ties, guest updates, validation, and name-only seating directory checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
