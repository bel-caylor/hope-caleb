const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('challenges-photos.js', 'utf8');
const start = source.indexOf('  let selectedPhoto = null;');
const block = source.slice(start, source.indexOf('  let stream = null;', start));

async function scenario(navigator, expected, type = 'image/jpeg') {
  let downloads = 0;
  const elements = [];
  const context = vm.createContext({ navigator, controls: { prepend() {} }, document: {
    createElement() {
      const element = { append() {}, setAttribute() {}, addEventListener(event, handler) { this.handler = handler; }, click() { downloads++; } };
      elements.push(element); return element;
    }
  } });
  vm.runInContext(block, context);
  const file = { name: 'capture', type };
  context.file = file;
  vm.runInContext('selectedPhoto = file', context);
  await elements[1].handler();
  assert.equal(elements[1].disabled, false);
  assert.match(elements[4].textContent, expected);
  assert.equal(vm.runInContext('selectedPhoto', context), file, 'saving must retain the upload draft');
  return downloads;
}

(async () => {
  for (const type of ['image/jpeg', 'video/mp4', 'video/webm']) {
    let shared;
    assert.equal(await scenario({ canShare: data => data.files[0].type === type, share: async data => { shared = data; } }, /Check Photos/, type), 0);
    assert.equal(shared.files[0].type, type);
  }
  assert.equal(await scenario({}, /Download requested/), 1);
  assert.equal(await scenario({ canShare: () => false, share() { throw Error('must not share'); } }, /Download requested/), 1);
  assert.equal(await scenario({ canShare: () => true, share: async () => { throw { name: 'AbortError' }; } }, /Save canceled/), 0);
  assert.equal(await scenario({ canShare: () => true, share: async () => { throw Error('denied'); } }, /Download a copy/), 0);
  console.log('Save-to-phone checks passed: photo/video sharing, download fallback, cancellation, errors, and draft retention.');
})().catch(error => { console.error(error); process.exitCode = 1; });
