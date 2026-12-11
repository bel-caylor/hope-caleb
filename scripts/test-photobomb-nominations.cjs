const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');

(async () => {
  const prefix = 'Wedding Challenges / New-Friend Photo / ';
  const comments = ['image/jpeg', 'video/mp4'].map((type, i) => ({ Comment: prefix + JSON.stringify({ id: `shared-upload-${i}`, challenge: 'new-photo' }), 'Media Type': type }));
  const nominations = [];
  const headers = ['Submitted At', 'Photo Id', 'Nominated By'];
  const context = vm.createContext({ module: { exports: {} }, exports: {}, COMMENT_SHEET: 'Comments',
    readRows: name => name === 'Comments' ? comments : nominations,
    withSpreadsheetWriteLock: fn => fn(),
    ensureSheet: () => ({ getLastColumn: () => headers.length, getRange: () => ({ getValues: () => [headers] }), appendRow: values => nominations.push(Object.fromEntries(headers.map((key, i) => [key, values[i]]))) })
  });
  const source = fs.readFileSync('src/features/challenge-photos.ts', 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInContext((await esbuild.transform(source, { loader: 'ts', format: 'cjs' })).code, context);
  const api = context.module.exports;
  for (let i = 0; i < 2; i++) api.nominateChallengePhotobomb({ photoId: `shared-upload-${i}`, guestName: 'Guest' });
  api.nominateChallengePhotobomb({ photoId: 'shared-upload-0', guestName: 'Another Guest' });
  assert.equal(nominations.length, 2, 'duplicate nominations share one gallery entry');
  assert.equal(api.getChallengePhotobombs().length, 2, 'photos and videos can both be nominated');
  assert.equal(comments.length, 2, 'original uploads stay in place');
  assert.throws(() => api.nominateChallengePhotobomb({ photoId: 'missing-upload', guestName: 'Guest' }), /no longer available/);
  comments.splice(0, 1);
  assert.deepEqual(Array.from(api.getChallengePhotobombs()), ['shared-upload-1'], 'deleted originals disappear from nominations');
  console.log('Photobomb nomination checks passed.');
})();
