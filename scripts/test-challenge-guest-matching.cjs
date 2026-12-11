const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const guests = [
  { name: 'Alice Smith', firstName: 'Alice', lastName: 'Smith' },
  { name: 'Robert Smith', firstName: 'Robert', lastName: 'Smith' },
  { name: 'José García', firstName: 'José', lastName: 'García' },
  { name: 'Elizabeth Jones', firstName: 'Elizabeth', lastName: 'Jones' }
];
class Element {
  constructor() { this.children = []; this.events = {}; this.disabled = false; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute() {}
  addEventListener(name, fn) { this.events[name] = fn; }
  remove() {}
}
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  const submit = new Element(), form = new Element(); form.querySelector = () => submit;
  let names = { firstName: '', lastName: '' }, verified = [], fail = false;
  const context = { window: {}, URL, setTimeout, clearTimeout, HOME_RSVP: { scriptUrl: 'https://example.test/exec' }, readGuestNameFields: () => names,
    document: { createElement: () => new Element(), head: { append(script) {
      const callback = new URL(script.src).searchParams.get('callback');
      queueMicrotask(() => fail ? script.onerror() : context.window[callback]({ ok: true, guests }));
    } } }
  };
  vm.runInNewContext(fs.readFileSync('challenges-identity.js', 'utf8'), context);
  const match = context.window.matchChallengeGuests;
  assert.equal(match('  ALICE   Smith ', guests).exact.name, 'Alice Smith');
  for (const query of ['Ailce Smith', 'Alice Smiht', 'Alce Smith']) assert(match(query, guests).suggestions.some(g => g.name === 'Alice Smith'), query);
  assert(match('Bob Smith', guests).suggestions.some(g => g.name === 'Robert Smith'), 'same surname offers nickname candidates for explicit confirmation');
  assert(match('Jose Garcia', guests).suggestions.some(g => g.name === 'José García'));
  assert.equal(match('Zzzzz Qqqqqq', guests).suggestions.length, 0);
  assert.equal(match('A', guests).suggestions.length, 0);
  context.window.initChallengeIdentity({ form, initialName: 'Alyce Smith', onVerified: (guest, manual) => verified.push({ guest, manual }) });
  await flush();
  assert.equal(verified.length, 0, 'close matches never identify someone automatically');
  const [status, choices] = form.children;
  assert(status.textContent.includes('Is one of these you?'));
  choices.children.find(button => button.textContent.includes('Alice Smith')).events.click();
  assert.equal(verified[0].guest.name, 'Alice Smith'); assert.equal(verified[0].manual, true);
  names = { firstName: 'Unknown', lastName: 'Qqqqqq' }; form.events.input(); form.events.submit({ preventDefault() {} }); await flush();
  assert.equal(verified.length, 1); assert.equal(choices.children.length, 0); assert(status.textContent.includes('try again'));
  names = { firstName: 'alice', lastName: 'smith' }; form.events.submit({ preventDefault() {} }); await flush();
  assert.equal(verified.at(-1).guest.name, 'Alice Smith');
  const savedForm = new Element(); savedForm.querySelector = () => new Element();
  context.window.initChallengeIdentity({ form: savedForm, initialName: 'Alice Smith', onVerified: (guest, manual) => verified.push({ guest, manual }) }); await flush();
  assert.equal(verified.at(-1).manual, false, 'saved identities must pass an exact guest-list check');
  fail = true;
  const offlineForm = new Element(); offlineForm.querySelector = () => new Element();
  context.window.initChallengeIdentity({ form: offlineForm, initialName: 'Alice Smith', onVerified: () => assert.fail('offline identity accepted') }); await flush();
  assert(offlineForm.children[0].textContent.includes('could not be reached'));

  const source = fs.readFileSync('src/features/feed.ts', 'utf8');
  const functions = source.slice(source.indexOf('export function listPublicChallengeGuests()'), source.indexOf('function readPublicGuestLookupRows()'));
  const server = { module: { exports: {} }, exports: {}, readPublicGuestLookupRows: () => [
    { name: 'Alice Smith', lastName: 'Smith' }, { name: 'Robert', lastName: 'Smith' }, { name: 'José García', lastName: '' },
    { name: 'Alice Smith', lastName: 'Smith' }, { name: 'Unknown', lastName: '' }
  ], extractLastName: name => name.split(' ').length > 1 ? name.split(' ').at(-1) : '' };
  vm.runInNewContext((await esbuild.transform(functions, { loader: 'ts', format: 'cjs' })).code, server);
  const api = server.module.exports;
  assert.equal(api.listPublicChallengeGuests().length, 3, 'deduplicates names and excludes incomplete records');
  assert.equal(api.requireChallengeUploadGuest(' ALICE  SMITH ').name, 'Alice Smith');
  assert.equal(api.requireChallengeUploadGuest('Robert Smith').firstName, 'Robert');
  for (const name of ['', 'Stranger Person', 'Ailce Smith', 'Bob Smith', 'x'.repeat(201)]) assert.throws(() => api.requireChallengeUploadGuest(name));
  assert(!Object.keys(api.listPublicChallengeGuests()[0]).some(key => /email|phone|address/i.test(key)));
  console.log('Guest matching checks passed: exact and close matches, explicit confirmation, retries, offline blocking, saved identity checks, canonical names, and backend rejection of unlisted names.');
})().catch(error => { console.error(error); process.exitCode = 1; });
