const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('challenges-photos.js', 'utf8');
const setup = source.slice(0, source.indexOf('/* Reuse'));
let saved = JSON.stringify({ earlier: { token: 'existing', name: 'Guest' } });
const context = vm.createContext({ localStorage: {
  getItem: () => saved,
  setItem: (key, value) => { saved = value; }
} });
vm.runInContext(setup, context);
const first = vm.runInContext('challengePhotoOwnership', context);
const second = vm.runInContext('challengePhotoOwnership', context);
assert.equal(first.ownership, second.ownership);
first.ownership.introduction = { token: 'first', name: 'Guest' };
first.saveOwnership();
second.ownership.generations = { token: 'second', name: 'Guest' };
second.saveOwnership();
assert.deepEqual(Object.keys(JSON.parse(saved)), ['earlier', 'introduction', 'generations']);
delete first.ownership.introduction;
first.saveOwnership();
second.ownership.sparkler = { token: 'third', name: 'Guest' };
second.saveOwnership();
assert.equal(JSON.parse(saved).introduction, undefined, 'later uploads must not restore deleted ownership');
assert.equal(JSON.parse(saved).generations.token, 'second');
assert.match(source, /const \{ ownership, saveOwnership \} = challengePhotoOwnership/);
console.log('Ownership checks passed: uploads across accordions preserve earlier records and deletions.');
