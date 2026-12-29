const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const nodes = new Map();
const node = (id) => {
  if (!nodes.has(id)) nodes.set(id, { listeners: {}, innerHTML: '', textContent: '', addEventListener(type, fn) { this.listeners[type] = fn; }, prepend() {}, setAttribute() {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; this.listeners.close?.(); } });
  return nodes.get(id);
};
let selected = [{value: 'swing'}, {value: 'party'}];
let fail = false;
const calls = [];
const song = { id: 'a'.repeat(64), title: 'Test Song', artist: 'Artist', categories: ['slow'], votes: 3, status: 'requested' };
const context = { document: { querySelector: node, querySelectorAll: (selector) => selector.startsWith('#dj-music') ? [{value: 'country'}] : selector.startsWith('#dj-style-options') ? selected : [], addEventListener() {} }, sessionStorage: { getItem: () => 'session.test' }, localStorage: { getItem: () => null }, addEventListener() {}, setInterval() {}, AbortSignal, fetch: async (url, options) => { const body = JSON.parse(options.body); calls.push({url, body}); if (fail) throw Error('Save failed'); if (url.endsWith('/dance-dj-styles')) song.categories = body.styles; return Response.json({ok: true, songs: [song], queue: [], voters: [], sync: {added: 2, linked: 0, review: 2, skipped: 1}}); } };
(async () => {
  vm.runInNewContext(fs.readFileSync('dance-dj.js', 'utf8'), context);
  await new Promise(setImmediate);
  assert.match(node('#dj-requests').innerHTML, /Edit styles/);
  const open = async () => node('#dj-panel').listeners.click({target: {closest: (selector) => selector === '[data-dj-action]' ? {dataset: {songId: song.id, djAction: 'styles'}, focus() {}} : null}});
  await open();
  assert.equal(node('#dj-style-editor').open, true);
  assert.match(node('#dj-style-options').innerHTML, /value="slow" checked/);
  const beforePoll = calls.length;
  await new Promise(setImmediate);
  assert.equal(calls.length, beforePoll, 'refresh preserves the draft');
  await node('#dj-style-form').listeners.submit({preventDefault() {}});
  assert.deepEqual(calls.at(-1).body.styles, ['swing', 'party']);
  assert.deepEqual(calls.at(-1).body.musicGroups, ['country']);
  assert.equal(node('#dj-style-editor').open, false);
  await open(); fail = true;
  await node('#dj-style-form').listeners.submit({preventDefault() {}});
  assert.equal(node('#dj-style-editor').open, true);
  assert.equal(node('#dj-style-status').textContent, 'Save failed');
  assert.equal(node('#dj-style-save').disabled, false);
  node('#dj-style-cancel').listeners.click();
  assert.equal(node('#dj-style-editor').open, false);
  fail = false;
  await node('#dj-sync-playlist').listeners.click();
  assert.ok(calls.at(-1).url.endsWith('/dance-dj-sync'));
  assert.match(node('#dj-status').textContent, /2 new songs/);
  assert.equal(node('#dj-sync-playlist').disabled, false);
  for (const file of ['dance-dj.js', 'dance-dj.html', 'dance-floor.css']) {
    const built = fs.readFileSync('dist-public/' + file, 'utf8');
    if (file !== 'dance-dj.html') assert.equal(built, fs.readFileSync(file, 'utf8'));
    else assert.match(built, /id="dj-style-editor"/);
  }
  console.log('Passed DJ style editor: preselected styles, shared save, draft preservation, cancel, failed save retry, and built assets.');
})().catch((error) => {console.error(error); process.exitCode = 1;});
