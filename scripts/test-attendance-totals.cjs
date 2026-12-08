const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('src/html/js/apps-planner.html', 'utf8');
const names = ['getAttendanceTotals', 'getRsvpPlusOneNames', 'getRsvpEditMembers', 'findGuestColumn', 'getGuestDisplayName', 'getGuestRsvpLabel', 'isSeatingPlusOne', 'getRsvpGroup'];
const context = vm.createContext({});
for (const name of names) {
  const start = source.indexOf(`  function ${name}(`);
  const end = source.indexOf('\n  }', start) + 4;
  assert.ok(start >= 0 && end > start, name);
  vm.runInContext(source.slice(start, end), context);
}
const guest = (name, rsvp = 'Yes', key = '') => ({ name, RSVP: rsvp, 'Seating Plus One Key': key });
const rsvp = { group: 'Family', attending: 'attending', plusOneCount: '1', plusOneName: 'Alex Smith', childrenCount: '1', childrenNote: 'Sam Smith' };
const count = (rows, responses = [rsvp]) => JSON.parse(JSON.stringify(context.getAttendanceTotals(rows, responses)));
const expected = { guests: 1, plusOnes: 1, children: 1, total: 3 };
assert.deepEqual(count([guest('Host')]), expected, 'unseated extras count once');
assert.deepEqual(count([guest('Host'), guest(' Alex  Smith '), guest('Sam Smith')]), expected, 'manual guest rows do not duplicate extras');
assert.deepEqual(count([guest('Host'), guest('Renamed partner', 'Yes', '["Family",0]'), guest('Child', 'Yes', '["Family","child",0]')]), expected, 'seating keys match both kinds of extra');
assert.deepEqual(count([guest('Host'), guest('Alex Smith', 'Not attending'), guest('Sam Smith', 'not-attending')]), { guests: 1, plusOnes: 0, children: 0, total: 1 }, 'declined extras are excluded');
assert.equal(count([guest('Host')], [{ ...rsvp, attending: 'not-attending' }]).total, 1, 'declined submissions cannot add stale extras');
assert.equal(count([], [{ ...rsvp, groupMembers: 'Host:attending|Other:not-attending' }]).total, 2, 'mixed responses retain attending extras');
assert.equal(context.getRsvpGroup('not-attending'), 'no');
console.log('Attendance totals regression checks passed.');
