const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function main() {
  const source = fs.readFileSync('src/html/js/apps-planner.html', 'utf8');
  const start = source.indexOf('  tableForm.addEventListener("submit"');
  const end = source.indexOf('  let addGuestSavePending', start);
  let submit;
  let displayedGuests = [];
  const guest = { rowNumber: 2, tableName: '16-Church', tableOrder: 3 };
  const context = vm.createContext({
    cachedTables: [{ id: 'table1', tableName: '16-Church' }],
    tableForm: {
      addEventListener(event, handler) { submit = handler; },
      querySelectorAll() { return [{ value: 'Church' }]; },
      reset() {}
    },
    FormData: class {
      entries() { return Object.entries({ id: 'table1', tableName: '16-Church Singles', count: '10' }); }
    },
    tableStatusEl: {}, requirePlannerAccess() {}, setStatus() {},
    getTableSections: () => ['Bar Side'],
    getAssignedGuestByTableName: name => guest.tableName === name ? [{ ...guest }] : [],
    upsertCachedTable(table) { context.cachedTables = [table]; context.rerenderTableData(); },
    rerenderTableData() {
      displayedGuests = guest.tableName === context.cachedTables[0].tableName ? [{ ...guest }] : [];
    },
    async backendRequest(method, payload) {
      if (method === 'saveTable') return payload;
      assert.equal(method, 'saveGuestTableAssignments');
      return payload.assignments;
    },
    updateCachedGuestTableAssignment(rowNumber, tableName, tableOrder) {
      assert.equal(rowNumber, guest.rowNumber);
      Object.assign(guest, { tableName, tableOrder });
    },
    savePlannerSessionCache() {}, setActivePlannerPanel() {}, closeTableModal() {},
    window: { setTimeout(callback) { callback(); } }
  });
  vm.runInContext(source.slice(start, end), context);
  await submit({ preventDefault() {} });
  assert.equal(displayedGuests.length, 1, 'renamed table must display its guests immediately after saving');
  assert.equal(displayedGuests[0].tableName, '16-Church Singles');
  assert.equal(displayedGuests[0].tableOrder, 3, 'renaming must preserve seat positions');
  console.log('Table rename regression passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
