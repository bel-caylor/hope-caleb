const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('challenges.js', 'utf8');
const start = source.indexOf("  const legacyKey =");
const end = source.indexOf("  if (!state.entries['name-game']", start);
function identify(guest, saved, search = '') {
  const context = { getSavedRsvpLookupNames: () => guest, localStorage: { getItem: key => saved[key] || null }, window: { location: { search } }, URLSearchParams };
  return vm.runInNewContext(source.slice(start, end) + '\n({name: state.name, entries: state.entries})', context);
}
const legacy = 'hope-caleb-challenges-v1';
const record = JSON.stringify({ name: 'Returning Guest', entries: { dance: { complete: true } } });
assert.equal(identify({}, { [legacy]: record }).name, 'Returning Guest', 'saved challenge identity survives a missing RSVP context');
assert.equal(identify({}, {}).name, '', 'first visit requires identity');
assert.equal(identify({ firstName: 'New', lastName: 'Guest' }, { [legacy]: record }).name, 'New Guest', 'recognized identity takes precedence');
assert.equal(identify({ firstName: 'New', lastName: '' }, { [legacy]: record }, '?firstName=New').name, '', 'incomplete URL identity never borrows another guest name');
assert.equal(Object.keys(identify({ firstName: 'New', lastName: 'Guest' }, { [legacy]: record }).entries).length, 0, 'another guest does not inherit progress');
console.log('Identity checks passed: returning guests, first visits, URL precedence, incomplete links, and separate guest progress.');
