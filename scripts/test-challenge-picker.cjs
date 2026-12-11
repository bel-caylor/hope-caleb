const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag = '') { this.tag = tag; this.children = []; this.events = {}; this.queries = {}; this.value = ''; this.style = {}; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute() {}
  addEventListener(event, handler) { this.events[event] = handler; }
  querySelector(selector) { return this.queries[selector] ||= new Element(selector); }
  focus() {}
  remove() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.events.close?.(); }
  set innerHTML(value) {
    this.html = value;
    if (this.className === 'challenge-actions') this.children = [new Element('button'), new Element('button')];
  }
}
const descendants = element => element.children.flatMap(child => typeof child === 'object' ? [child, ...descendants(child)] : []);

async function main() {
  const created = [];
  let entry;
  const categories = ['utsa', 'caleb-cousins', 'engineers', 'cuba', 'iowa', 'high-school', 'teachers', 'pastors'];
  const response = { ok: true, leader: { total: 0, names: [] }, categories: Object.fromEntries(categories.map(id => [id, { total: 0, names: [] }])), tables: [
    { name: 'Table 1', guests: ['Alice Adams', 'María Perez'] }, { name: 'Table 2', guests: ['Bob Brown'] }
  ] };
  delete response.categories['caleb-cousins'];
  delete response.categories.teachers;
  const document = {
    body: new Element('body'),
    documentElement: new Element('html'),
    createElement(tag) { const element = new Element(tag); created.push(element); return element; },
    querySelector() { return new Element(); },
    head: { append(script) { const callback = new URL(script.src).searchParams.get('callback'); queueMicrotask(() => context.window[callback](response)); } }
  };
  // Phone LAN previews may not expose crypto.randomUUID. Exercise the fallback.
  let restoredScroll;
  document.body.style.cssText = '';
  document.documentElement.style.cssText = '';
  let uploads = 0;
  const context = vm.createContext({ window: { scrollY: 650, scrollTo(x, y) { restoredScroll = y; } }, document, URL, crypto: {}, FormData, AbortSignal,
    async fetch(url, options) {
      uploads++;
      const lists = JSON.parse(options.body.get('lists'));
      response.own = { lists, revision: options.body.get('revision') };
      Object.keys(response.categories).forEach(id => { response.categories[id] = { total: lists[id].length, names: lists[id].length ? ['Guest'] : [] }; });
      response.leader = { total: Object.values(lists).reduce((n, names) => n + names.length, 0), names: ['Guest'] };
      return {};
    }, HOME_RSVP: { scriptUrl: 'https://example.test/exec' }, setTimeout, clearTimeout, setInterval() {} });
  vm.runInContext(fs.readFileSync('challenge-guest-picker.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('challenges-names.js', 'utf8'), context);
  const form = new Element('form');
  context.window.initChallengeNames({ details: new Element('details'), form, getName: () => 'Guest', getEntry: () => entry, saveEntry(value) { entry = value; } });
  const pickers = created.filter(element => element.tag === 'button' && element.textContent === 'Choose guests');
  const displays = created.filter(element => element.className === 'challenge-selected-names');
  const dialog = created.find(element => element.tag === 'dialog');
  const tableList = dialog.querySelector('.challenge-guest-list');
  const displayedNames = () => descendants(tableList).filter(element => element.className === 'challenge-guest-name').map(element => element.textContent);
  const checkboxFor = name => descendants(tableList).find(element => element.className === 'challenge-guest-choice' && element.children[1].textContent === name)?.children[0];
  const click = index => pickers[index].events.click();
  await click(7);
  assert(dialog.open);
  assert.equal(document.body.style.position, 'fixed', 'background page is locked while dialog is open');
  assert.equal(document.body.style.top, '-650px');
  assert.equal(dialog.querySelector('.challenge-dialog-body').scrollTop, 0);
  assert.equal(dialog.querySelector('select').value, 'table', 'table is the default');
  assert.deepEqual(displayedNames(), ['Alice Adams', 'María Perez', 'Bob Brown']);
  const groups = descendants(tableList).filter(element => element.tag === 'details');
  assert.equal(groups.length, 2, 'one accordion per table');
  assert(groups.every(group => !group.open), 'tables start collapsed');
  dialog.querySelector('select').value = 'name'; dialog.querySelector('select').events.change();
  assert.deepEqual(displayedNames(), ['Alice Adams', 'Bob Brown', 'María Perez'], 'first-name sort uses one list');
  assert.equal(descendants(tableList).filter(element => element.tag === 'details').length, 0);
  const alice = checkboxFor('Alice Adams'); alice.checked = true; alice.events.change();
  assert.equal(displays[7].textContent, 'Alice Adams'); assert.equal(entry.lists.pastors.length, 1);
  const pastorCard = created.filter(element => element.className === 'challenge-name-category')[7];
  assert.equal(pastorCard.children.at(-1).textContent, 'Largest list: 1 — You (not shared yet)', 'local count appears immediately, without claiming it is shared');
  const bob = checkboxFor('Bob Brown'); bob.checked = true; bob.events.change();
  assert.equal(displays[7].textContent, 'Alice Adams, Bob Brown', 'selected names are comma-separated text');
  bob.checked = false; bob.events.change();
  dialog.querySelector('select').value = 'table'; dialog.querySelector('select').events.change();
  assert.deepEqual(displayedNames(), ['Alice Adams', 'María Perez', 'Bob Brown'], 'table sort keeps the complete list');
  assert.equal(checkboxFor('Alice Adams').checked, true, 'sorting retains selections');
  assert.equal(entry.lists.pastors.length, 1);
  dialog.close();
  assert.equal(restoredScroll, 650, 'closing restores the original page scroll position');
  assert.equal(document.body.style.cssText, '');
  await click(7);
  assert.equal(checkboxFor('Alice Adams').checked, true, 'reopening restores checkmarks');
  dialog.close(); await click(3);
  assert.equal(checkboxFor('Alice Adams').checked, false, 'category selections are independent');
  const cubaAlice = checkboxFor('Alice Adams'); cubaAlice.checked = true; cubaAlice.events.change();
  assert.equal(entry.lists.pastors.length, 1); assert.equal(entry.lists.cuba.length, 1);
  cubaAlice.checked = false; cubaAlice.events.change();
  assert.equal(entry.lists.cuba.length, 0); assert.equal(entry.lists.pastors.length, 1);
  assert.equal(checkboxFor('Alice Adams').checked, false);
  assert.equal(displays[3].textContent, 'No guests selected yet.');
  assert(!created.some(element => element.tag === 'textarea'), 'selected names are not input boxes');
  await dialog.querySelector('button').events.click();
  assert.equal(uploads, 1, 'Done automatically shares changed lists');
  assert.equal(pastorCard.children.at(-1).textContent, 'Largest list: 1 — Guest', 'confirmation replaces the pending label');
  console.log('Guest picker checks passed: first-name/table sorting, complete guest list, retained selections, category independence, unchecking, and missing-randomUUID compatibility.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
