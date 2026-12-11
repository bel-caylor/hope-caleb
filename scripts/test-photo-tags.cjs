const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
(async () => {
  const comments = [{ Comment: 'Wedding Challenges / New-Friend Photo / ' + JSON.stringify({ id: 'shared-photo-123' }), 'Media Type': 'image/jpeg' }];
  const rows = [], headers = ['Guest Names', 'Photo Id'];
  const context = vm.createContext({ module: { exports: {} }, exports: {}, COMMENT_SHEET: 'Comments',
    listPublicChallengeTables: () => [{ guests: ['Hope Smith', 'Caleb Jones'] }],
    readRows: name => name === 'Comments' ? comments : rows,
    withSpreadsheetWriteLock: fn => fn(),
    ensureSheet: () => ({ getLastColumn: () => headers.length,
      getRange: (row) => ({ getValues: () => [headers], setValues: values => { rows[row - 2] = Object.fromEntries(headers.map((key, i) => [key, values[0][i]])); } }),
      appendRow: values => rows.push(Object.fromEntries(headers.map((key, i) => [key, values[i]]))) })
  });
  const source = fs.readFileSync('src/features/challenge-photos.ts', 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInContext((await esbuild.transform(source, { loader: 'ts', format: 'cjs' })).code, context);
  const api = context.module.exports;
  const add = names => api.addChallengePhotoTags({ photoId: 'shared-photo-123', names: JSON.stringify(names) });
  add(['hope smith']); add(['Caleb Jones']); add(['Hope Smith']);
  assert.deepEqual(Array.from(api.getChallengePhotoTags()['shared-photo-123']), ['Hope Smith', 'Caleb Jones']);
  assert.equal(rows.length, 1, 'additions merge without duplicate rows or lost tags');
  assert.throws(() => add(['Unknown Person']), /guest list/);
  assert.throws(() => add([123]), /guest list/);
  comments.length = 0;
  assert.equal(Object.keys(api.getChallengePhotoTags()).length, 0);
  assert.throws(() => add(['Hope Smith']), /no longer available/);
  console.log('Photo tag checks passed.');
})();
