const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('site.js', 'utf8');
const block = source.slice(source.indexOf('function getSavedRsvpLookupNames()'), source.indexOf('function clearRsvpGuestContext()'));
function resolve(search, session, local) {
 const store = value => ({ getItem: () => value });
 const ctx = { URLSearchParams, window: { location: {search}, sessionStorage: store(session), localStorage: store(local) }, normalizeNamePart: v => String(v || '').trim().toLowerCase(), saveRsvpLookupNames() {}, RSVP_LOOKUP_STORAGE_KEY: 'rsvp', TRAVEL_ACCESS_STORAGE_KEY: 'travel' };
 vm.createContext(ctx); vm.runInContext(block, ctx);
 return JSON.parse(JSON.stringify(ctx.getSavedRsvpLookupNames()));
}
const guest = JSON.stringify({ firstName: 'Saved', lastName: 'Guest' });
assert.deepEqual(resolve('?firstName=URL&lastName=Guest', guest, guest), { firstName: 'url', lastName: 'guest' });
assert.deepEqual(resolve('?firstName=URL', guest, guest), { firstName: 'url', lastName: '' });
assert.deepEqual(resolve('', guest, '{}'), { firstName: 'saved', lastName: 'guest' });
assert.deepEqual(resolve('', '{bad', guest), { firstName: 'saved', lastName: 'guest' });
for (const file of ['index.html','schedule.html','dance-floor.html','challenges.html']) assert.match(fs.readFileSync(file,'utf8'), /data-guest-name-fields/);
console.log('Shared guest identity checks passed.');
