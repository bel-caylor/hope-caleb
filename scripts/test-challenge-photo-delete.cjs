const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const esbuild = require('esbuild');

(async () => {
  const owners = [], comments = [], trashed = [];
  const votes = [], voteHeaders = ['Guest Key', 'Photo Ids', 'Revision'];
  const voteSheet = {
    getLastColumn: () => voteHeaders.length,
    appendRow(values) { votes.push(Object.fromEntries(voteHeaders.map((key, i) => [key, key === 'Guest Key' ? values[i].replace(/^'/, '') : values[i]]))); },
    getRange(row) { return { getValues: () => [voteHeaders], setValues([values]) { votes[row - 2] = Object.fromEntries(voteHeaders.map((key, i) => [key, key === 'Guest Key' ? values[i].replace(/^'/, '') : values[i]])); } }; }
  };
  const headers = ['Deleted At', 'Drive File Id', 'Photo Id', 'Delete Token Hash'];
  const sheet = {
    getLastColumn: () => headers.length,
    appendRow(values) { owners.push(Object.fromEntries(headers.map((key, i) => [key, values[i]]))); },
    getRange(row, column) { return { getValues: () => [headers], setValue(value) { owners[row - 2][headers[column - 1]] = value; } }; }
  };
  const context = vm.createContext({ module: { exports: {} }, exports: {}, COMMENT_SHEET: 'Comments',
    readRows: name => name === 'Comments' ? comments : name === 'Challenge Photo Votes' ? votes : owners,
    ensureSheet: name => name === 'Challenge Photo Votes' ? voteSheet : sheet,
    getSheetByName: () => ({ deleteRow(row) { comments.splice(row - 2, 1); } }),
    withSpreadsheetWriteLock: fn => fn(),
    DriveApp: { getFileById(id) { return { setTrashed(value) { assert(value); trashed.push(id); } }; } },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest(algorithm, value) { return [...crypto.createHash(algorithm).update(value).digest()]; } }
  });
  const source = fs.readFileSync('src/features/challenge-photos.ts', 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInContext((await esbuild.transform(source, { loader: 'ts', format: 'cjs' })).code, context);
  const api = context.module.exports;
  const videoComment = 'Wedding Challenges / New-Friend Photo / ' + JSON.stringify({ id: 'video-example-12345', friend: 'Friend' });
  const videoData = { comment: videoComment, mediaType: 'video/mp4', deleteToken: 'c'.repeat(64), mediaData: 'AAAA' };
  const videoOwner = api.prepareChallengePhotoOwner(videoData);
  api.recordChallengePhotoOwner(videoOwner, 'https://drive.google.com/file/d/video-file/view');
  comments.push({ Comment: videoComment, 'Media Type': 'video/mp4' });
  api.saveChallengePhotoVotes({ guestName: 'Video Guest', photoIds: JSON.stringify(['video-example-12345']), revision: 'video-vote-12345' });
  assert.equal(api.getChallengePhotoVotes('Video Guest').selected[0], 'video-example-12345');
  assert.throws(() => api.prepareChallengePhotoOwner({ ...videoData, mediaType: 'video/avi' }), /supported/);
  assert.throws(() => api.prepareChallengePhotoOwner({ ...videoData, mediaData: 'A'.repeat(4 * Math.ceil(15 * 1024 * 1024 / 3) + 4) }), /size limit/);
  assert.throws(() => api.prepareChallengePhotoOwner({ ...videoData, mediaData: 'not base64!' }), /valid content/);
  assert.equal(api.deleteChallengePhoto({ photoId: 'video-example-12345', deleteToken: 'c'.repeat(64) }).deleted, true);
  assert.deepEqual(trashed.splice(0), ['video-file']); owners.length = 0;
  const id = 'photo-example-12345', token = 'a'.repeat(64);
  const comment = 'Wedding Challenges / New-Friend Photo / ' + JSON.stringify({ id, friend: 'Friend' });
  assert.equal(api.prepareChallengePhotoOwner({ comment }), null, 'legacy uploads have no deletion credential');
  assert.throws(() => api.prepareChallengePhotoOwner({ comment, mediaType: 'image/jpeg', deleteToken: 'weak' }));
  const owner = api.prepareChallengePhotoOwner({ comment, mediaType: 'image/jpeg', deleteToken: token });
  assert.notEqual(owner.hash, token, 'only a hash is retained by the server');
  api.recordChallengePhotoOwner(owner, 'https://drive.google.com/file/d/example-file/view');
  comments.push({ Comment: comment, 'Media Type': 'image/jpeg' }, { Comment: 'Unrelated note' });
  const vote = { guestName: ' Guest Name ', photoIds: JSON.stringify([id]), revision: 'vote-revision-12345' };
  api.saveChallengePhotoVotes(vote);
  assert.equal(api.getChallengePhotoVotes('guest name').selected.length, 1);
  assert.equal(api.getChallengePhotoVotes('Other Guest').counts[id], 1);
  assert.equal(api.getChallengePhotoVotes('Other Guest').selected.length, 0);
  assert.throws(() => api.saveChallengePhotoVotes(vote), /changed/, 'stale tab cannot overwrite votes');
  assert.throws(() => api.saveChallengePhotoVotes({ ...vote, photoIds: JSON.stringify([id, id]) }), /different/);
  assert.throws(() => api.saveChallengePhotoVotes({ ...vote, photoIds: JSON.stringify(['photo-one-123', 'photo-two-123', 'photo-three-123', 'photo-four-123']) }), /three/);
  assert.throws(() => api.saveChallengePhotoVotes({ ...vote, photoIds: JSON.stringify(['missing-photo-123']) }), /available/);
  api.saveChallengePhotoVotes({ ...vote, previousRevision: vote.revision, revision: 'vote-revision-undo', photoIds: '[]' });
  assert.equal(api.getChallengePhotoVotes('guest name').counts[id], undefined, 'undo removes tally');
  api.saveChallengePhotoVotes({ ...vote, previousRevision: 'vote-revision-undo' });
  assert.throws(() => api.deleteChallengePhoto({ photoId: id, deleteToken: 'b'.repeat(64) }));
  assert.throws(() => api.deleteChallengePhoto({ photoId: 'legacy-photo-id', deleteToken: token }));
  assert.equal(trashed.length, 0, 'unauthorized requests never touch Drive');
  assert.equal(comments.length, 2);
  assert.equal(api.challengePhotoDeletionStatus(id).deleted, false);
  const result = api.deleteChallengePhoto({ photoId: id, deleteToken: token });
  assert.equal(result.deleted, true);
  assert.deepEqual(trashed, ['example-file']);
  assert.equal(comments.length, 1); assert.equal(comments[0].Comment, 'Unrelated note');
  assert.equal(api.challengePhotoDeletionStatus(id).deleted, true);
  assert.equal(api.getChallengePhotoVotes('guest name').selected.length, 0, 'deleted photos release votes');
  assert.equal(api.challengePhotoDeletionStatus(id).hash, undefined, 'public status does not reveal the ownership credential');
  api.deleteChallengePhoto({ photoId: id, deleteToken: token });
  assert.equal(trashed.length, 1, 'retrying a confirmed deletion is idempotent');
  assert.throws(() => api.prepareChallengePhotoOwner({ comment, mediaType: 'image/jpeg', deleteToken: token }));
  console.log('Photo deletion checks passed: ownership, invalid/missing keys, hashed credentials, Drive trash, unrelated records, public status, and retries.');
})().catch(error => { console.error(error); process.exitCode = 1; });
