const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { build } = require('esbuild');

(async () => {
  const compiled = await build({ entryPoints: ['wedding-planner-proxy/src/spotify.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { lookupSpotifyTrack, searchSpotifyTracks, getDancePicks } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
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
  assert.deepEqual(await lookupSpotifyTrack(id, env, request), { title: 'Test Song', artist: 'First Artist, Second Artist', spotify: `https://open.spotify.com/track/${id}`, image: '' });
  await lookupSpotifyTrack(id, env, request);
  assert.equal(calls.length, 2, 'cached song avoids another token or metadata request');
  await assert.rejects(lookupSpotifyTrack('1234567890123456789012', env, async () => new Response('', { status: 429 })), (error) => error.status === 429);
  await assert.rejects(searchSpotifyTracks('x', env), (error) => error.status === 400);
  await assert.rejects(searchSpotifyTracks('dance', {}), (error) => error.code === 'SPOTIFY_NOT_CONFIGURED');
  let searchCalls = 0;
  const results = await searchSpotifyTracks('Test Song', env, async (url) => {
    searchCalls++;
    assert.equal(new URL(url).searchParams.get('q'), 'Test Song');
    return Response.json({ tracks: { items: [{ id, name: 'Test Song', artists: [{ name: 'Test Artist' }], album: { images: [{ url: 'https://evil.example/art' }, { url: 'https://i.scdn.co/image/abc123' }] } }] } });
  });
  assert.equal(results[0].image, 'https://i.scdn.co/image/abc123');
  assert.equal(results[0].artist, 'Test Artist');
  await searchSpotifyTracks('test song', env, async () => { throw Error('Should use cache'); });
  assert.equal(searchCalls, 1);
  assert.deepEqual(await searchSpotifyTracks('no results', env, async () => Response.json({ tracks: { items: [] } })), []);
  await assert.rejects(getDancePicks('__proto__', env), (error) => error.status === 400);
  let picksCalls = 0;
  const picks = await getDancePicks('line', env, async (url) => {
    picksCalls++;
    assert.match(new URL(url).searchParams.get('q'), /^track:.+ artist:/);
    return Response.json({ tracks: { items: [{ id: String(picksCalls).padStart(22, '0'), name: `Pick ${picksCalls}`, artists: [{ name: 'Artist' }] }] } });
  });
  assert.equal(picks.length, 10);
  await getDancePicks('line', env, async () => { throw Error('Expected cached style picks'); });
  assert.equal(picksCalls, 10);

  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { value: id === '#song-sort' ? 'votes' : '', listeners: {}, textContent: '', innerHTML: '', addEventListener(type, handler) { this.listeners[type] = handler; }, setAttribute() {}, removeAttribute() {}, focus() {}, querySelector(selector) { return node(id + ' ' + selector); }, replaceChildren(...children) { this.children = children; } });
    return nodes.get(id);
  }
  const form = node('#request');
  form.elements = { title: node('#song-title'), artist: node('#song-artist'), spotify: node('#song-spotify') };
  node('#dance-voter-form').elements = { firstName: node('#first-name'), lastName: node('#last-name') };
  const songId = 'a'.repeat(64);
  let serverSongs = [{ ...results[0], id: songId, categories: ['salsa'], category: 'salsa', votes: 2, voted: false, priority: 2, status: 'requested' }];
  let resolveFetch;
  const apiCalls = [];
  const context = { document: { querySelector: node, querySelectorAll: () => [], createElement: () => ({}) }, localStorage: { getItem: () => 'session.test' }, URL, URLSearchParams, AbortController, AbortSignal, setTimeout, clearTimeout, setInterval: () => 0,
    location: { search: '?firstName=Alice&lastName=Example' },
    fetch: (url, options) => {
      const route = new URL(url).pathname;
      if (route.startsWith('/dance-')) {
        const payload = JSON.parse(options.body); apiCalls.push({ route, payload });
        if (route === '/dance-vote' || route === '/dance-request') serverSongs = serverSongs.map(song => ({ ...song, voted: true, votes: 3 }));
        return Promise.resolve(Response.json({ ok: true, songs: serverSongs, queue: route === '/dance-dj-action' ? [songId] : [], voters: route.startsWith('/dance-dj-') ? [{ songId, firstName: 'Alice', lastName: 'Example' }] : undefined }));
      }
      return new Promise(resolve => { resolveFetch = resolve; });
    } };
  vm.runInNewContext(fs.readFileSync('dance-floor.js', 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!node('#request-style').innerHTML.includes('value="bachata"'));
  assert.match(node('#dance-current-voter').textContent, /Voting as Alice Example/);
  assert.equal(node('#dance-mood-title').textContent, 'Alice, what are you in the mood for?');
  node('#dance-name-editor').hidden = true;
  node('#dance-change-person').listeners.click();
  assert.equal(node('#dance-name-editor').hidden, false);
  node('#dance-change-person').listeners.click();
  assert.equal(node('#dance-name-editor').hidden, true);
  assert.match(node('#song-list').innerHTML, /Parents request/);
  assert.match(node('#song-list').innerHTML, /2 votes/);
  await node('#song-list').listeners.click({ target: { closest: () => ({ dataset: { vote: songId } }) } });
  assert.equal(apiCalls.at(-1).payload.firstName, 'Alice');
  assert.equal(apiCalls.at(-1).payload.lastName, 'Example');
  assert.equal(apiCalls.at(-1).payload.active, true);
  assert.match(node('#song-list').innerHTML, /3 votes/);
  const input = node('#song-spotify');
  input.value = `https://open.spotify.com/track/${id}`;
  const looking = node('#spotify-lookup').listeners.click();
  resolveFetch(Response.json({ ok: true, title: 'Test Song', artist: 'Test Artist' }));
  await looking;
  assert.equal(form.elements.title.value, 'Test Song');
  assert.equal(form.elements.artist.value, 'Test Artist');
  node('#request-style').value = 'salsa';
  const loadingStyle = node('#request-style').listeners.change();
  resolveFetch(Response.json({ ok: true, tracks: [results[0], ...picks.slice(0, 9)] }));
  await loadingStyle;
  assert.equal(node('#category-experience').hidden, false);
  assert.equal(node('#style-suggestions').open, false, 'existing requests appear before collapsed Spotify picks');
  assert.match(node('#style-results').innerHTML, /Queued/);
  const staleStyle = (() => { node('#request-style').value = 'waltz'; return node('#request-style').listeners.change(); })();
  node('#request-style').value = 'uncategorized';
  await node('#request-style').listeners.change();
  resolveFetch(Response.json({ ok: true, tracks: picks }));
  await staleStyle;
  assert.equal(node('#style-results').innerHTML, '');
  assert.equal(node('#category-experience').hidden, true);
  await node('#dj-connect').listeners.click();
  assert.match(node('#dj-requests').innerHTML, /Alice Example/);
  await node('#dj-panel').listeners.click({ target: { closest: () => ({ dataset: { songId, djAction: 'enqueue' } }) } });
  assert.equal(apiCalls.at(-1).payload.action, 'enqueue');
  assert.match(node('#dance-up-next').innerHTML, /Up next/);
  assert.equal(fs.readFileSync('dance-floor.js', 'utf8'), fs.readFileSync('dist-public/dance-floor.js', 'utf8'));
  console.log('Passed Spotify lookup and search: metadata, caching, validation/errors, artwork allowlist, autofill, manual edits, stale responses, request/duplicate handling, preview player, and generated asset.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
