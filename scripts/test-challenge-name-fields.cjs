const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
class Element {
  constructor() { this.children = []; this.events = {}; }
  append(...children) { this.children.push(...children); }
  prepend(...children) { this.children.unshift(...children); }
  setAttribute() {}
  replaceWith(element) { this.replacement = element; }
  addEventListener(event, handler) { this.events[event] = handler; }
}
const source = fs.readFileSync('challenges.js', 'utf8');
const block = source.slice(source.indexOf('    let chooseNames;'), source.indexOf("    form.addEventListener('submit', event =>", source.indexOf('    let chooseNames;')));
for (const id of ['hello', 'hola', 'advice']) {
  const first = new Element(); first.value = 'Previously Typed'; first.parentElement = new Element();
  const fields = [first]; if (id === 'advice') fields.push({ value: 'Keep my existing answer' });
  const state = { entries: { [id]: { complete: true, ...(id === 'hola' ? { names: ['Earlier Greeting'] } : {}) } } };
  let options, writes = 0;
  const context = vm.createContext({ a: { id, title: id, fields: ['Guests'] }, fields, state, form: { querySelector: () => null }, document: { createElement: () => new Element() }, window: { createChallengeGuestPicker: () => ({ open(settings) { options = settings; } }) }, persist() { writes++; } });
  vm.runInContext(block, context);
  const group = first.parentElement.replacement;
  assert.equal(first.type, 'hidden', 'typed name field is replaced with picker');
  assert.equal(first.required, false);
  group.children[2].events.click();
  assert.equal(options.getSelected()[0], id === 'hola' ? 'Earlier Greeting' : 'Previously Typed');
  options.onChange(['Guest One', 'Guest Two']);
  assert.equal(first.value, 'Guest One, Guest Two');
  assert.equal(group.children[1].textContent, 'Guest One, Guest Two');
  assert.equal(state.entries[id].guestNames.length, 2);
  if (fields.length > 1) assert.equal(state.entries[id].answers[1], 'Keep my existing answer');
  options.onChange([]);
  assert.equal(state.entries[id].complete, false, 'removing names clears completion');
  assert.equal(writes, 2);
}
console.log('Name field checks passed: shared picker, legacy names, greeting migration, multiple selections, answer preservation, and removal.');

{
  let entry = { answers: ['Earlier Guest', 'Old conversation answer'], complete: true }, options;
  const form = new Element(); form.children = ['old input', 'old submit button'];
  form.replaceChildren = function() { this.children = []; };
  const context = vm.createContext({ window: {}, document: { createElement: () => new Element() } });
  vm.runInContext(fs.readFileSync('challenge-guest-picker.js', 'utf8'), context);
  context.window.createChallengeGuestPicker = () => ({ open(settings) { options = settings; } });
  context.window.initTableHopper({ form, getEntry: () => entry, saveEntry(value) { entry = value; } });
  assert.equal(form.children.length, 2, 'Table Hopper contains only a chooser and total');
  assert.equal(form.children[0].type, 'button');
  assert.equal(form.children[1].textContent, 'Your running total: 1 guest');
  form.children[0].events.click(); options.onChange(['Guest One', 'Guest Two']);
  assert.equal(form.children[1].textContent, 'Your running total: 2 guests');
  assert.equal(entry.complete, false, 'counter does not mark the activity complete');
  options.onChange([]); assert.equal(form.children[1].textContent, 'Your running total: 0 guests');
  console.log('Table Hopper checks passed: no input or submit button, legacy selections, and running total on check/uncheck.');
}

(async () => {
  const created = []; let options, posted, completed = false;
  Element.prototype.querySelector = function(selector) { this.queries ||= {}; return this.queries[selector] ||= new Element(); };
  Element.prototype.reportValidity = () => true;
  Element.prototype.setCustomValidity = () => {};
  Element.prototype.reset = () => {};
  Element.prototype.replaceChildren = function() { this.children = []; };
  Element.prototype.remove = () => {};
  const response = { notes: [] };
  const document = { createElement() { const element = new Element(); created.push(element); return element; }, addEventListener() {},
    head: { append(script) { const callback = new URL(script.src).searchParams.get('callback'); queueMicrotask(() => context.window[callback](response)); } } };
  class PhotoURL extends URL { static createObjectURL() { return 'blob:photo'; } static revokeObjectURL() {} }
  const context = vm.createContext({ window: { addEventListener() {}, createChallengeGuestPicker: () => ({ open(settings) { options = settings; } }) }, document,
    HOME_RSVP: { scriptUrl: 'https://example.test/exec' }, URL: PhotoURL, crypto: {}, FormData, AbortSignal, setTimeout, clearTimeout,
    FileReader: class { readAsDataURL() { this.result = 'data:image/jpeg;base64,YWJj'; this.onload(); } },
    async fetch(url, settings) { posted = settings.body; response.notes = [{ comment: posted.get('comment'), name: posted.get('name'), mediaName: posted.get('mediaName'), mediaType: posted.get('mediaType'), mediaUrl: 'https://drive.google.com/file/d/example/view' }]; }
  });
  vm.runInContext(fs.readFileSync('challenges-photos.js', 'utf8'), context);
  const form = new Element();
  context.window.initChallengePhotos({ details: new Element(), form, getName: () => 'Guest', onComplete() { completed = true; } });
  const controls = created.find(element => element.className === 'challenge-photo-controls');
  controls.querySelector('[type="file"]').files = [{ type: 'image/jpeg', size: 100 }];
  controls.querySelector('[type="file"]').events.change();
  controls.querySelector('#friend-photo-choose').events.click();
  options.onChange(['Friend One', 'Friend Two']);
  assert.equal(controls.querySelector('#friend-photo-names').textContent, 'Friend One, Friend Two');
  await form.events.submit({ preventDefault() {} });
  const metadata = JSON.parse(posted.get('comment').replace('Wedding Challenges / New-Friend Photo / ', ''));
  assert.equal(metadata.friend, 'Friend One, Friend Two');
  assert(completed, 'photo completion waits for confirmed gallery entry');
  assert.equal(controls.querySelector('#friend-photo-names').textContent, 'No guests selected yet.');
  console.log('Photo guest selection checks passed: multiple names, upload metadata, confirmed save, and selection reset.');
})().catch(error => { console.error(error); process.exitCode = 1; });
