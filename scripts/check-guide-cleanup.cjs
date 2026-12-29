const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('challenges.js', 'utf8').split('// Show one part of the evening')[1].split('// Dismiss the introduction')[0];
async function guide({ now, coordinator = false, names = {}, hash = '' }) {
  const elements = {};
  const make = id => elements[id] = {
    id, hidden: id.includes('cleanup'), attrs: {}, handlers: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    getAttribute(key) { return this.attrs[key]; },
    addEventListener(key, fn) { this.handlers[key] = fn; },
    contains() { return false; }, closest() { return null; }, focus() { document.activeElement = this; }
  };
  const ids = ['cocktail', 'dinner', 'after-dinner', 'cleanup'];
  const tabs = ids.map(id => { make(id); const tab = make('tab-' + id); tab.attrs.href = '#' + id; return tab; });
  const timers = [];
  const document = {
    querySelector(selector) { return selector === '.challenge-tabs' ? { querySelectorAll: () => tabs, setAttribute() {} } : elements[selector.slice(1)] || null; },
    getElementById: id => elements[id], addEventListener() {},
    documentElement: { style: { setProperty() {} } }
  };
  const clock = { parse: Date.parse, now: () => now };
  const window = { dispatchEvent() {}, addEventListener() {} };
  vm.runInNewContext(source.slice(source.indexOf('(() =>')), {
    document, window, Date: clock, Event: class {}, URL,
    location: { hash }, history: { replaceState() {} },
    getSavedRsvpLookupNames: () => names, HOME_RSVP: { lookupUrl: 'https://example.com/' },
    fetch: async () => ({ ok: true, json: async () => ({ people: [{ canCompleteTasks: coordinator }] }) }),
    setInterval: fn => timers.push(fn), matchMedia: () => ({ matches: false })
  });
  await new Promise(resolve => setImmediate(resolve));
  return { elements, tabs, select: window.selectChallengeTab, tick(time) { now = time; timers.forEach(fn => fn()); } };
}
(async () => {
  const boundary = Date.parse('2027-01-08T21:30:00-06:00');
  const guest = await guide({ now: boundary - 1, hash: '#cleanup' });
  assert.equal(guest.elements['tab-cleanup'].hidden, true);
  guest.select('cleanup');
  assert.equal(guest.elements.cleanup.hidden, true);
  guest.elements['tab-after-dinner'].handlers.keydown({ key: 'End', preventDefault() {} });
  assert.equal(guest.elements['tab-after-dinner'].attrs['aria-selected'], 'true');
  guest.select('cocktail');
  guest.tick(boundary);
  assert.equal(guest.elements['tab-cocktail'].hidden, true);
  assert.equal(guest.elements.cocktail.hidden, true);
  assert.equal(guest.elements['tab-cleanup'].hidden, false);
  assert.equal(guest.elements.cleanup.hidden, false);
  guest.select('cocktail');
  assert.equal(guest.elements.cocktail.hidden, true);
  const preview = await guide({ now: boundary - 86400000, coordinator: true, names: { firstName: 'Jane', lastName: 'Doe' }, hash: '#cleanup' });
  assert.equal(preview.elements['tab-cleanup'].hidden, false);
  assert.equal(preview.elements.cleanup.hidden, false);
  assert.equal(preview.elements['tab-cocktail'].hidden, false);
  const regular = await guide({ now: boundary - 1, names: { firstName: 'John', lastName: 'Doe' } });
  assert.equal(regular.elements['tab-cleanup'].hidden, true);
  const late = await guide({ now: boundary + 1 });
  assert.equal(late.elements.cleanup.hidden, false);
  console.log('PASS: coordinator preview, hidden deep links, keyboard navigation, exact Central-time switch, and late arrivals');
})();
