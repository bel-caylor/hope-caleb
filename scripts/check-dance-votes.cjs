const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { build } = require('esbuild');

// Run the actual server SQL against SQLite, with D1's prepared-statement API.
const bridge = `import json,sqlite3,sys
data=json.loads(sys.stdin.read())
db=sqlite3.connect(sys.argv[1]); db.row_factory=sqlite3.Row
db.execute('PRAGMA foreign_keys=ON')
out=[]
with db:
 for stmt in data:
  cur=db.execute(stmt['sql'],stmt.get('params',[]))
  out.append([dict(row) for row in cur.fetchall()])
print(json.dumps(out))`;
(async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dance-votes-'));
  const dbPath = path.join(folder, 'test.sqlite');
  function execute(statements) {
    const result = spawnSync('python', ['-c', bridge, dbPath], { input: JSON.stringify(statements), encoding: 'utf8' });
    if (result.status !== 0) throw Error(result.stderr);
    return JSON.parse(result.stdout);
  }
  const schema = fs.readFileSync('wedding-planner-proxy/dance-schema.sql', 'utf8').split(';').filter((sql) => sql.trim());
  execute(schema.map((sql) => ({ sql })));
  const db = { prepare(sql) { return { sql, params: [], bind(...params) { this.params = params; return this; },
    async first() { return execute([this])[0][0] || null; }, async all() { return { results: execute([this])[0] }; }, async run() { execute([this]); return { success: true }; } }; },
    async batch(statements) { return execute(statements); } };
  const compiled = await build({ entryPoints: ['wedding-planner-proxy/src/dance-votes.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { submitDanceRequest, submitDanceVote, danceState, danceGuest, trustedGuestRole, roleForGuestType, manageDanceQueue, editDanceStyles } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
  const members = [{ firstName: 'Parent', lastName: 'Example', type: 'Family, Parents' }, { firstName: 'Ordinary', lastName: 'Example', type: 'Guest' }, { firstName: 'Party', lastName: 'Example', type: 'Wedding Party' }, { firstName: 'Bride', lastName: 'Example', type: 'Bride' }];
  const env = { DANCE_DB: db, PUBLIC_RSVP_LOOKUPS: { get: async () => ({ byName: { household: [{ members }] } }) } };
  const alice = { firstName: 'Alice', lastName: 'Example' };
  const parent = { firstName: 'Parent', lastName: 'Example' };
  const song = { title: 'Test Dance Song', artist: 'Test Artist' };
  assert.equal((await danceGuest(alice)).id, (await danceGuest({ firstName: '  ALICE  ', lastName: 'example' })).id);
  await assert.rejects(danceGuest({ firstName: 'Alice' }), /first and last/);
  assert.equal(roleForGuestType('Parents'), 'parents');
  assert.equal(roleForGuestType('Groom'), 'couple');
  assert.equal(roleForGuestType('Wedding Party'), 'wedding-party');
  assert.equal(await trustedGuestRole({ firstName: 'Ordinary', lastName: 'Example' }, env), '', 'household roles are not inherited');
  let result = await submitDanceRequest({ ...alice, song, style: 'salsa', role: 'couple' }, env);
  const id = result.songs[0].id;
  assert.equal(result.songs[0].votes, 1);
  assert.equal(result.songs[0].priority, 0, 'caller cannot self-assign a highlight');
  await Promise.all(Array.from({ length: 12 }, () => submitDanceVote({ firstName: ' ALICE ', lastName: 'EXAMPLE', songId: id, active: true }, env)));
  result = await danceState(alice, env);
  assert.equal(result.songs[0].votes, 1, 'repeat/concurrent same-name votes count once');
  assert.equal(result.songs[0].voted, true, 'same identity sees vote from another browser');
  await submitDanceVote({ ...alice, songId: id, active: false }, env);
  result = await submitDanceVote({ ...alice, songId: id, active: true }, env);
  assert.equal(result.songs[0].votes, 1, 'withdraw/revote never accumulates votes');
  result = await submitDanceRequest({ ...parent, song, style: 'waltz' }, env);
  assert.equal(result.songs.length, 1);
  assert.equal(result.songs[0].votes, 2);
  assert.equal(result.songs[0].priority, 2);
  assert.deepEqual(new Set(result.songs[0].categories), new Set(['salsa', 'waltz']));
  result = await submitDanceRequest({ firstName: 'Party', lastName: 'Example', song: { title: 'Party Song', artist: 'Artist' } }, env);
  assert.equal(result.songs.find((song) => song.title === 'Party Song').priority, 1);
  result = await submitDanceRequest({ firstName: 'Bride', lastName: 'Example', song, style: 'slow' }, env);
  assert.equal(result.songs.find((song) => song.id === id).priority, 3);
  const partyId = result.songs.find((song) => song.title === 'Party Song').id;
  await manageDanceQueue({ songId: id, action: 'enqueue' }, env);
  result = await manageDanceQueue({ songId: partyId, action: 'enqueue' }, env);
  assert.deepEqual(result.queue, [id, partyId]);
  result = await manageDanceQueue({ songId: partyId, action: 'up' }, env);
  assert.deepEqual(result.queue, [partyId, id]);
  result = await manageDanceQueue({ songId: partyId, action: 'down' }, env);
  assert.deepEqual(result.queue, [id, partyId]);
  result = await manageDanceQueue({ songId: id, action: 'played' }, env);
  assert.deepEqual(result.queue, [partyId]);
  assert.equal(result.songs.find((song) => song.id === id).status, 'played');
  assert.equal(result.songs.find((song) => song.id === id).votes, 3);
  const beforeEdit = await danceState({}, env);
  result = await editDanceStyles({ songId: id, styles: ['swing', 'party', 'swing'] }, env);
  assert.deepEqual(new Set(result.songs.find((song) => song.id === id).categories), new Set(['swing', 'party']));
  assert.deepEqual(result.queue, beforeEdit.queue);
  assert.equal(result.songs.find((song) => song.id === id).votes, 3);
  assert.equal(result.songs.find((song) => song.id === id).status, 'played');
  await assert.rejects(editDanceStyles({ songId: id, styles: ['invalid'] }, env), /valid dance styles/);
  await assert.rejects(editDanceStyles({ songId: id, styles: 'swing' }, env), /valid dance styles/);
  await assert.rejects(editDanceStyles({ songId: 'f'.repeat(64), styles: [] }, env), /not found/);
  result = await editDanceStyles({ songId: id, styles: [] }, env);
  assert.deepEqual(result.songs.find((song) => song.id === id).categories, []);
  const publicState = await danceState({}, env);
  assert.ok(!JSON.stringify(publicState).includes('firstName'));
  assert.ok(!JSON.stringify(publicState).includes('guest_id'));
  assert.ok(publicState.songs.every((song) => !song.voted));
  const privateVotes = execute([{ sql: 'SELECT first_name,last_name FROM dance_votes JOIN dance_guests ON dance_guests.id=dance_votes.guest_id' }])[0];
  assert.ok(privateVotes.some((row) => row.first_name === 'Parent'));
  await assert.rejects(submitDanceVote({ ...alice, songId: 'f'.repeat(64), active: true }, env), /no longer available/);
  const workerBuild = await build({ entryPoints: ['wedding-planner-proxy/src/index.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(workerBuild.outputFiles[0].text).toString('base64')}`);
  const authEnv = { ...env, DANCE_DJ_EMAILS: 'approved@example.com', PLANNER_SESSIONS: { get: async () => ({ email: 'approved@example.com', sub: 'test', expires: Date.now() + 60000 }) } };
  const apiRequest = (route, body) => new Request('https://test.example' + route, { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let response = await worker.fetch(apiRequest('/dance-dj-state', {}), authEnv, {});
  assert.equal(response.status, 403);
  response = await worker.fetch(apiRequest('/dance-dj-state', { authToken: 'session.12345678-1234-1234-1234-123456789012' }), authEnv, {});
  assert.equal(response.status, 200);
  assert.ok((await response.json()).voters.length > 0);
  response = await worker.fetch(apiRequest('/dance-dj-state', { authToken: 'session.12345678-1234-1234-1234-123456789012' }), { ...authEnv, DANCE_DJ_EMAILS: 'different@example.com' }, {});
  assert.equal(response.status, 403);
  response = await worker.fetch(apiRequest('/dance-state', {}), authEnv, {});
  assert.equal((await response.json()).voters, undefined);
  response = await worker.fetch(apiRequest('/dance-dj-styles', { songId: id, styles: ['slow'] }), authEnv, {});
  assert.equal(response.status, 403);
  response = await worker.fetch(apiRequest('/dance-dj-styles', { authToken: 'session.12345678-1234-1234-1234-123456789012', songId: id, styles: ['slow'] }), { ...authEnv, DANCE_DJ_EMAILS: 'different@example.com' }, {});
  assert.equal(response.status, 403);
  response = await worker.fetch(apiRequest('/dance-dj-styles', { authToken: 'session.12345678-1234-1234-1234-123456789012', songId: id, styles: ['slow'] }), authEnv, {});
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).songs.find((song) => song.id === id).categories, ['slow']);
  for (const route of ['/dance-dj-sync', '/dance-dj-spotify-connect', '/dance-dj-spotify-complete']) {
    response = await worker.fetch(apiRequest(route, {}), authEnv, {});
    assert.equal(response.status, 403, `${route} requires DJ access`);
  }
  fs.rmSync(folder, { recursive: true });
  console.log('Passed SQLite/server checks: named duplicate votes, private voter records, trusted role highlights, multi-style requests, DJ queue ordering, played status, and authorized-only DJ/voter access.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
