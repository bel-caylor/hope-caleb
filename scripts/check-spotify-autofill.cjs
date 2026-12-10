const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transform } = require('esbuild');

(async () => {
  const compiled = await transform(fs.readFileSync('wedding-planner-proxy/src/spotify.ts', 'utf8'), { loader: 'ts', format: 'esm' });
  const { lookupSpotifyTrack } = await import(`data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`);
  const id = '4uLU6hMCjMI75M1A2tKUQC';
  const env = { SPOTIFY_CLIENT_ID: 'test-id', SPOTIFY_CLIENT_SECRET: 'test-secret' };
  await assert.rejects(lookupSpotifyTrack('bad', env), (error) => error.status === 400);
  await assert.rejects(lookupSpotifyTrack(id, {}), (error) => error.code === 'SPOTIFY_NOT_CONFIGURED');
  const calls = [];
  const request = async (url, options) => {
    calls.push(url);
    if (url.includes('/api/token')) {
      assert.equal(options.body, 'grant_type=client_credentials');
      return Response.json({ access_token: 'test-token', expires_in: 3600 });
    }
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return Response.json({ name: 'Test Song', artists: [{ name: 'First Artist' }, { name: 'Second Artist' }] });
  };
  assert.deepEqual(await lookupSpotifyTrack(id, env, request), { title: 'Test Song', artist: 'First Artist, Second Artist', spotify: `https://open.spotify.com/track/${id}` });
  await lookupSpotifyTrack(id, env, request);
  assert.equal(calls.length, 2, 'cached song avoids another token or metadata request');
  await assert.rejects(lookupSpotifyTrack('1234567890123456789012', env, async () => new Response('', { status: 429 })), (error) => error.status === 429);

  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { value: id === '#song-sort' ? 'votes' : '', listeners: {}, textContent: '', innerHTML: '', addEventListener(type, handler) { this.listeners[type] = handler; }, setAttribute() {}, removeAttribute() {}, focus() {} });
    return nodes.get(id);
  }
  const form = node('#request');
  form.elements = { title: node('#song-title'), artist: node('#song-artist'), spotify: node('#song-spotify') };
  let resolveFetch;
  let fetches = 0;
  const context = { document: { querySelector: node, querySelectorAll: () => [] }, localStorage: { getItem: () => null }, URL, AbortController, setTimeout, clearTimeout,
    fetch: () => { fetches++; return new Promise((resolve) => { resolveFetch = resolve; }); } };
  vm.runInNewContext(fs.readFileSync('dance-floor.js', 'utf8'), context);
  const input = node('#song-spotify');
  const lookup = node('#spotify-lookup');
  input.value = `https://open.spotify.com/track/${id}?si=example`;
  const first = lookup.listeners.click();
  assert.equal(lookup.disabled, true);
  resolveFetch(Response.json({ ok: true, title: 'Test Song', artist: 'Test Artist' }));
  await first;
  assert.equal(form.elements.title.value, 'Test Song');
  assert.equal(form.elements.artist.value, 'Test Artist');
  const second = lookup.listeners.click();
  form.elements.title.value = 'My own title';
  resolveFetch(Response.json({ ok: true, title: 'Other Title', artist: 'Other Artist' }));
  await second;
  assert.equal(form.elements.title.value, 'My own title', 'manual edit during lookup is preserved');
  const stale = lookup.listeners.click();
  input.value = '';
  input.listeners.input();
  resolveFetch(Response.json({ ok: true, title: 'Stale', artist: 'Stale' }));
  await stale;
  assert.equal(form.elements.artist.value, 'Other Artist', 'cleared link ignores stale lookup');
  input.value = `https://open.spotify.com/track/${id}`;
  const unavailable = lookup.listeners.click();
  resolveFetch(Response.json({ ok: false, error: "Spotify autofill isn't connected yet." }, { status: 503 }));
  await unavailable;
  assert.match(node('#spotify-status').textContent, /isn't connected/);
  assert.equal(lookup.disabled, false);
  const count = fetches;
  input.value = 'https://example.com/track/anything';
  await lookup.listeners.click();
  assert.equal(fetches, count, 'invalid links do not make requests');
  assert.equal(fs.readFileSync('dance-floor.js', 'utf8'), fs.readFileSync('dist-public/dance-floor.js', 'utf8'));
  console.log('Passed Spotify lookup: metadata, multiple artists, caching, configuration/invalid/rate-limit errors, autofill, manual edits, stale responses, and generated asset.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
