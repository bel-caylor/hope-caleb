const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('src/html/js/apps-planner.html', 'utf8');
new vm.Script(source.replace(/^<script[^>]*>/, '').replace(/<\/script>\s*$/, ''));
const start = source.indexOf('    workspaceEventPageContentEl.querySelector("#workspaceEventEditForm")?.addEventListener("submit"');
const end = source.indexOf('    workspaceEventPageContentEl.querySelectorAll("[data-workspace-event-tab]")', start);
async function scenario(fail) {
  let submit, resolve, reject, calls = 0, cached = { id: 'e', notes: 'original' };
  const event = { ...cached, notes: 'first edit' };
  const drafts = new Map();
  const pending = new Set();
  const form = { isConnected: true };
  const baseline = { event: { ...cached }, signature: 'original' };
  const context = vm.createContext({
    event, workspaceEventDetailsDrafts: drafts, workspaceEventDetailsSaves: pending,
    detailsBaseline: baseline, detailsForm: form, selectedWorkspaceEventId: 'e', workspaceStatusEl: {},
    workspaceEventPageContentEl: { querySelector() { return { addEventListener(_, fn) { submit = fn; } }; } },
    saveEventDetailsDraft() { drafts.set('e', { ...event }); },
    formSignature() { return event.notes; }, updateWorkspaceSaveBar() {}, setStatus() {},
    backendRequest(_, payload) { calls++; assert.equal(payload.notes, 'first edit'); return new Promise((a,b) => { resolve=a; reject=b; }); },
    upsertCachedWorkspaceEvent(value) { cached=value; }, savePlannerSessionCache() {},
    renderWorkspaceEventPage() { throw Error('Must not replace the active form'); }
  });
  vm.runInContext(source.slice(start, end), context);
  const click = () => submit({ preventDefault() {}, currentTarget: form });
  click(); click();
  assert.equal(calls, 1, 'prevent overlapping saves');
  assert.equal(cached.notes, 'original', 'do not mark pending edits as saved');
  event.notes = 'newer edit'; drafts.set('e', { ...event });
  if (fail) reject(Error('offline')); else resolve({ id: 'e', notes: 'first edit' });
  await new Promise(setImmediate);
  assert.equal(event.notes, 'newer edit');
  assert.equal(drafts.get('e').notes, 'newer edit');
  assert.equal(pending.size, 0);
  assert.equal(baseline.signature, fail ? 'original' : 'first edit');
  assert.equal(cached.notes, fail ? 'original' : 'first edit');
}
(async () => { await scenario(false); await scenario(true); console.log('Event save regression checks passed.'); })().catch(e => { console.error(e); process.exitCode=1; });
