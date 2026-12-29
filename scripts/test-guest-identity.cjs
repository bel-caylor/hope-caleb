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
for (const file of ['index.html','schedule.html','partials/section-nav.html','wedding-guide.html']) assert.match(fs.readFileSync(file,'utf8'), /data-guest-name-fields/);
console.log('Shared guest identity checks passed.');

{
  const local = new Map([
    ['rsvp', guest], ['travel', guest],
    ['hope-caleb-challenges-v1', JSON.stringify({ name: 'Saved Guest', entries: { dance: { complete: true } } })],
    ['hope-caleb-challenges-v1:saved%20guest', 'guest progress'],
    ['hope-caleb-photo-ownership-v1', 'upload credentials']
  ]);
  const session = new Map([['rsvp', guest]]);
  const store = map => ({ getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) });
  const label = {}, button = { addEventListener(event, handler) { this[event] = handler; } };
  let reloads = 0;
  const location = new URL('https://hope-caleb.site/wedding-guide.html?firstName=URL&lastName=Guest#cocktail');
  location.reload = () => reloads++;
  const ctx = {
    URL, URLSearchParams, RSVP_LOOKUP_STORAGE_KEY: 'rsvp', TRAVEL_ACCESS_STORAGE_KEY: 'travel', travelAccessGranted: true,
    window: { location, sessionStorage: store(session), localStorage: store(local), history: { replaceState(a, b, url) { location.href = url.toString(); } } },
    document: { querySelector: () => null, querySelectorAll: selector => selector === '[data-menu-identity]' ? [label] : selector === '[data-clear-identity]' ? [button] : [] },
    normalizeNamePart: value => String(value || '').trim().toLowerCase(), saveRsvpLookupNames() {}
  };
  vm.createContext(ctx);
  vm.runInContext(block + source.slice(source.indexOf('function clearRsvpGuestContext()'), source.indexOf('function preserveRsvpLookupInMenuLinks()')) + source.slice(source.indexOf('function clearTravelAccess()'), source.indexOf('function revealTravelNavIfAllowed')) + source.slice(source.indexOf('function menuGuestIdentity()'), source.indexOf('function syncMobileMenuToggleVisibility()')), ctx);
  ctx.renderMenuGuestIdentity();
  assert.equal(label.textContent, 'Signed in as Url Guest'); assert.equal(button.hidden, false);
  button.click();
  assert.equal(reloads, 1); assert.equal(location.search, ''); assert.equal(location.hash, '#cocktail');
  assert.equal(session.has('rsvp'), false); assert.equal(local.has('rsvp'), false); assert.equal(local.has('travel'), false);
  assert.equal(JSON.parse(local.get('hope-caleb-challenges-v1')).name, '');
  assert.equal(JSON.parse(local.get('hope-caleb-challenges-v1')).entries.dance.complete, true);
  assert.equal(local.get('hope-caleb-challenges-v1:saved%20guest'), 'guest progress');
  assert.equal(local.get('hope-caleb-photo-ownership-v1'), 'upload credentials');
  assert.equal(label.textContent, 'No person selected'); assert.equal(button.hidden, true);
  session.set('rsvp', guest); ctx.renderMenuGuestIdentity();
  assert.equal(label.textContent, 'Signed in as Saved Guest', 'preserves display-name capitalization from storage');
  console.log('Menu identity checks passed: URL precedence, displayed guest, clearing all fallback identities, reload, and retained uploads/progress.');
}
const pages = ['index', 'story', 'schedule', 'seating', 'travel', 'wedding-guide', 'dance-dj'];
for (const page of pages) {
  const html = fs.readFileSync(`dist-public/${page}.html`, 'utf8');
  assert.match(html, /data-menu-identity/);
  assert.match(html, /data-change-identity/);
  const identity = html.match(/<div class="section-nav__identity"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(identity);
  assert.doesNotMatch(identity, /data-clear-identity/);
  assert.equal((identity.match(/<button\b/g) || []).length, 1);
  assert.match(html, /id="menu-identity-dialog"/);
}
for (const file of ['challenges.css', 'dance-floor.css']) {
  assert.doesNotMatch(fs.readFileSync(`dist-public/${file}`, 'utf8'), /\.section-nav__identity\s*\{[^}]*display:\s*none/);
}
console.log('Built navigation checks passed on all seven menu pages; guide and dance menus keep guest controls visible.');

{
  const ctx = vm.createContext({});
  vm.runInContext(source.slice(source.indexOf('function formatMenuGuestName('), source.indexOf('function renderMenuGuestIdentity()')), ctx);
  assert.equal(ctx.formatMenuGuestName('kathy masterson'), 'Kathy Masterson');
  assert.equal(ctx.formatMenuGuestName("ANNE-MARIE O’NEILL"), "Anne-Marie O’Neill");
  assert.equal(ctx.formatMenuGuestName('Jo McDonald'), 'Jo McDonald');
}
