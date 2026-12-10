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
  const categories = ['pastors', 'cuba', 'iowa', 'high-school', 'utsa', 'engineers'];
  const response = { ok: true, leader: { total: 0, names: [] }, categories: Object.fromEntries(categories.map(id => [id, { total: 0, names: [] }])), tables: [
    { name: 'Table 1', guests: ['Alice Adams', 'María Perez'] }, { name: 'Table 2', guests: ['Bob Brown'] }
  ] };
  const document = {
    body: new Element('body'),
    createElement(tag) { const element = new Element(tag); created.push(element); return element; },
    querySelector() { return new Element(); },
    head: { append(script) { const callback = new URL(script.src).searchParams.get('callback'); queueMicrotask(() => context.window[callback](response)); } }
  };
  const context = vm.createContext({ window: {}, document, URL, crypto: require('node:crypto').webcrypto, HOME_RSVP: { scriptUrl: 'https://example.test/exec' }, setTimeout, clearTimeout, setInterval() {} });
  vm.runInContext(fs.readFileSync('challenges-names.js', 'utf8'), context);
  const form = new Element('form');
  context.window.initChallengeNames({ details: new Element('details'), form, getName: () => 'Guest', getEntry: () => entry, saveEntry(value) { entry = value; } });
  const pickers = created.filter(element => element.tag === 'button' && element.textContent === 'Choose guests');
  const inputs = created.filter(element => element.tag === 'textarea');
  const dialog = created.find(element => element.tag === 'dialog');
  const tableList = dialog.querySelector('.challenge-seating-tables');
  const checkboxFor = name => descendants(tableList).find(element => element.className === 'challenge-guest-choice' && element.children[1].textContent === name)?.children[0];
  const click = index => pickers[index].events.click();
  await click(0);
  assert(dialog.open);
  const alice = checkboxFor('Alice Adams'); alice.checked = true; alice.events.change();
  assert.equal(inputs[0].value, 'Alice Adams'); assert.equal(entry.lists.pastors.length, 1);
  dialog.querySelector('input').value = 'Bo'; dialog.querySelector('input').events.input();
  assert(checkboxFor('Bob Brown')); assert(!checkboxFor('Alice Adams'));
  dialog.querySelector('select').value = 'Table 1'; dialog.querySelector('select').events.change();
  assert(!checkboxFor('Bob Brown')); assert.equal(entry.lists.pastors.length, 1, 'filters retain selections');
  dialog.close(); await click(0);
  assert.equal(checkboxFor('Alice Adams').checked, true, 'reopening restores checkmarks');
  dialog.close(); await click(1);
  assert.equal(checkboxFor('Alice Adams').checked, false, 'category selections are independent');
  const cubaAlice = checkboxFor('Alice Adams'); cubaAlice.checked = true; cubaAlice.events.change();
  assert.equal(entry.lists.pastors.length, 1); assert.equal(entry.lists.cuba.length, 1);
  const remove = dialog.querySelector('.challenge-picker-selected').children.find(element => element.tag === 'button');
  remove.events.click();
  assert.equal(entry.lists.cuba.length, 0); assert.equal(entry.lists.pastors.length, 1);
  assert.equal(checkboxFor('Alice Adams').checked, false);
  assert(inputs.every(input => input.readOnly), 'list boxes use selected guest records');
  console.log('Guest picker checks passed: name search, table filtering, retained selections, category independence, and removal.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
