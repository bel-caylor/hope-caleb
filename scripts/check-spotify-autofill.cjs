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

  for (const file of ['dance-floor.js', 'dance-dj.js']) {
    new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
  }

  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { value: id === '#song-sort' ? 'votes' : id === '#song-list-source' ? 'all' : '', listeners: {}, textContent: '', innerHTML: '', rectBottom: id === '#up-next' ? 200 : id === '.dance-mood' ? 400 : 0, style: { setProperty() {} }, getBoundingClientRect() { return { bottom: this.rectBottom }; }, prepend(child) { this.prepended = child; }, addEventListener(type, handler) { this.listeners[type] = handler; }, setAttribute() {}, removeAttribute() {}, focus() { this.focused = true; }, querySelector(selector) { return node(id + ' ' + selector); }, replaceChildren(...children) { this.children = children; }, showModal() { this.open = true; }, close() { this.open = false; this.listeners.close?.(); } });
    return nodes.get(id);
  }
  const form = node('#request');
  form.elements = { title: node('#song-title'), artist: node('#song-artist'), spotify: node('#song-spotify') };
  node('#dance-voter-form').elements = { firstName: node('#first-name'), lastName: node('#last-name') };
  const songId = 'a'.repeat(64);
  let serverSongs = [{ ...results[0], id: songId, categories: ['salsa'], category: 'salsa', votes: 2, voted: false, priority: 2, status: 'requested' }];
  let serverQueue = [];
  let resolveFetch;
  const apiCalls = [];
  const windowEvents = {};
  const context = { getSavedRsvpLookupNames: () => ({ firstName: 'Alice', lastName: 'Example' }), readGuestNameFields: () => ({ firstName: 'Alice', lastName: 'Example' }), useGuestNames() {}, document: { addEventListener: (event, handler) => { windowEvents[event] = handler; }, querySelector: node, querySelectorAll: () => [], createElement: () => ({}) }, sessionStorage: { getItem: () => null }, localStorage: { getItem: () => 'session.test' }, URL, URLSearchParams, AbortController, AbortSignal, setTimeout, clearTimeout, setInterval: () => 0,
    location: { search: '?firstName=Alice&lastName=Example' }, addEventListener: (event, handler) => { windowEvents[event] = handler; }, requestAnimationFrame: (callback) => { setImmediate(callback); return 1; }, matchMedia: () => ({ matches: false }),
    fetch: (url, options) => {
      const route = new URL(url).pathname;
      if (route.startsWith('/dance-')) {
        const payload = JSON.parse(options.body); apiCalls.push({ route, payload });
        if (route === '/dance-vote' || route === '/dance-request') serverSongs = serverSongs.map(song => ({ ...song, voted: true, votes: 3 }));
        return Promise.resolve(Response.json({ ok: true, songs: serverSongs, queue: route === '/dance-dj-action' ? [songId] : serverQueue, voters: route.startsWith('/dance-dj-') ? [{ songId, firstName: 'Alice', lastName: 'Example' }] : undefined }));
      }
      return new Promise(resolve => { resolveFetch = resolve; });
    } };
  vm.runInNewContext(fs.readFileSync('dance-playlist.js', 'utf8'), context);
  vm.runInNewContext(fs.readFileSync('dance-floor.js', 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!node('#request-style').innerHTML.includes('value="bachata"'));
  assert.match(node('#dance-current-voter').textContent, /Voting as Alice Example/);
  assert.equal(node('#dance-mood-title').textContent, "I'm in the mood for");
  assert.equal(node('#dance-current-voter').innerHTML, 'Voting as <strong>Alice Example</strong>');
  node('#dance-name-editor').open = false;
  node('#dance-change-person').listeners.click();
  assert.equal(node('#dance-name-editor').open, true);
  node('#dance-name-cancel').listeners.click();
  assert.equal(node('#dance-name-editor').open, false);
  assert.match(node('#song-list').innerHTML, /Parents request/);
  assert.match(node('#song-list').innerHTML, /2 votes/);
  assert.ok(!node('#song-list').innerHTML.includes('Open in Spotify'));
  assert.ok(!node('#song-list').innerHTML.includes('requested'));
  const requestedPreview = { dataset: { previewSong: songId }, focus() {} };
  await node('#song-list').listeners.click({ target: { closest: (selector) => selector === '[data-preview-song]' ? requestedPreview : null } });
  assert.equal(node('#spotify-player').open, true, 'requested songs can preview before choosing a style');
  assert.equal(node('#spotify-player-frame').children[0].src, `https://open.spotify.com/embed/track/${id}`, 'preview uses the Spotify track ID rather than the request ID');
  node('#spotify-player-close').listeners.click();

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
  assert.match(fs.readFileSync('dance-floor.html', 'utf8'), /<div id="style-suggestions"/, 'Spotify suggestions are visible without expanding a dropdown');
  assert.match(node('#style-results').innerHTML, /Queued/);
  const previewTrigger = { dataset: { previewTrack: id }, focus() { this.focused = true; } };
  await node('#style-results').listeners.click({ target: { closest: (selector) => selector === '[data-preview-track]' ? previewTrigger : null } });
  assert.equal(node('#spotify-player').open, true, 'preview opens as a modal dialog');
  assert.equal(node('#spotify-player-title').textContent, 'Test Song by Test Artist');
  assert.match(node('#spotify-player-frame').children[0].src, /open.spotify.com\/embed\/track/);
  node('#spotify-player-close').listeners.click();
  assert.equal(node('#spotify-player').open, false);
  assert.equal(node('#spotify-player-frame').children.length, 0, 'closing removes playback');
  assert.equal(previewTrigger.focused, true, 'focus returns to the preview button');

  const staleStyle = (() => { node('#request-style').value = 'waltz'; return node('#request-style').listeners.change(); })();
  node('#request-style').value = 'uncategorized';
  await node('#request-style').listeners.change();
  resolveFetch(Response.json({ ok: true, tracks: picks }));
  await staleStyle;
  assert.equal(node('#style-results').innerHTML, '');
  assert.equal(node('#category-experience').hidden, true);
  assert.equal(node('#songs-title').textContent, 'All songs');
  assert.match(node('#song-list').innerHTML, /Test Song/);
  const guestHtml = fs.readFileSync('dance-floor.html', 'utf8');
  assert.ok(guestHtml.indexOf('id="song-list"') < guestHtml.indexOf('id="category-experience"'), 'requested songs stay outside the style-only section');
  assert.equal(node('#dj-connect').listeners.click, undefined, 'guest page has no DJ controls');
  serverQueue = [songId];
  await node('#dance-refresh').listeners.click();
  assert.match(node('#dance-up-next').innerHTML, /Up next/);
  assert.equal(node('.section-nav').prepended, node('#dance-page-title'));
  assert.equal(node('#dance-sticky-next').hidden, true, 'next song is not sticky while original card is visible');
  node('#up-next').rectBottom = -10;
  windowEvents.scroll();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(node('#dance-sticky-next').hidden, false, 'next song sticks once the original card has scrolled past');
  assert.equal(node('#dance-sticky-title').textContent, 'Test Song');
  assert.equal(node('#dance-sticky-mood').hidden, true, 'style bar stays hidden while original mood section is visible');
  node('.dance-mood').rectBottom = -10;
  windowEvents.scroll();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(node('#dance-sticky-mood').hidden, false, 'style bar appears after scrolling past the mood section');
  node('#sticky-request-style').value = 'salsa';
  await node('#sticky-request-style').listeners.change();
  assert.equal(node('#request-style').value, 'salsa');
  assert.equal(node('#songs-title').textContent, 'All songs · Salsa');

  const originalSongs = serverSongs;
  const receptionSong = context.receptionPlaylist.songs.find(song => song.title === 'Cupid Shuffle');
  serverSongs = [...serverSongs, { id: 'b'.repeat(64), title: receptionSong.title, artist: receptionSong.artist, spotify: `https://open.spotify.com/track/${receptionSong.spotifyIds[0]}`, categories: ['line'], votes: 0, voted: false, status: 'requested', priority: 0, created: 1 }];
  await node('#dance-refresh').listeners.click();
  node('#request-style').value = 'uncategorized';
  await node('#request-style').listeners.change();
  node('#song-list-source').value = 'playlist';
  node('#song-list-source').listeners.change();
  assert.match(node('#song-list').innerHTML, /Cupid Shuffle/);
  assert.match(node('#song-list').innerHTML, /Bride’s must-play/);
  assert.ok(!node('#song-list').innerHTML.includes('Test Song'));
  node('#song-list-source').value = 'requests';
  node('#song-list-source').listeners.change();
  assert.match(node('#song-list').innerHTML, /Test Song/);
  assert.ok(!node('#song-list').innerHTML.includes('Cupid Shuffle'));
  node('#song-list-source').value = 'all';
  serverSongs = originalSongs;
  await node('#dance-refresh').listeners.click();

  const normalFetch = context.fetch;
  let finishRefresh;
  context.fetch = () => new Promise(resolve => { finishRefresh = resolve; });
  const beforeRefresh = apiCalls.length;
  context.document.visibilityState = 'visible';
  windowEvents.visibilitychange();
  const firstRefresh = finishRefresh;
  windowEvents.online();
  assert.equal(finishRefresh, firstRefresh, 'returning online must not overlap a pending refresh');
  context.fetch = normalFetch;
  firstRefresh(Response.json({ ok: true, songs: serverSongs, queue: serverQueue }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(apiCalls.length, beforeRefresh + 1, 'a pending return refresh runs after the current request');
  context.fetch = async () => { throw new Error('Connection lost'); };
  await node('#dance-refresh').listeners.click();
  assert.match(node('#dance-sync-status').textContent, /Updates interrupted/);
  context.fetch = normalFetch;
  await node('#dance-refresh').listeners.click();
  assert.match(node('#dance-sync-status').textContent, /Live updates connected/);

  vm.runInNewContext(fs.readFileSync('dance-dj.js', 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(node('#dj-requests').innerHTML, /Alice Example/);
  assert.match(node('#dj-requests').innerHTML, /dance-dj-votes/);
  assert.ok(!node('#dj-requests').innerHTML.includes('Open in Spotify'));
  assert.ok(!node('#dj-requests').innerHTML.includes('dance-song-style'));
  const djPreview = { dataset: { djPreview: songId }, focus() {} };
  await node('#dj-panel').listeners.click({ target: { closest: (selector) => selector === '[data-dj-preview]' ? djPreview : null } });
  assert.equal(node('#spotify-player').open, true);
  assert.equal(node('#spotify-player-frame').children[0].src, `https://open.spotify.com/embed/track/${id}`);
  node('#spotify-player-close').listeners.click();
  assert.equal(node('#spotify-player-frame').children.length, 0);

  assert.equal(node('#dj-connect').hidden, true);
  assert.equal(node('#dj-summary').textContent, '1 shared song requests / 3 votes');
  await node('#dj-panel').listeners.click({ target: { closest: () => ({ dataset: { songId, djAction: 'enqueue' } }) } });
  assert.equal(apiCalls.at(-1).payload.action, 'enqueue');
  assert.match(node('#dj-queue').innerHTML, /Test Song/);
  assert.ok(!fs.readFileSync('dist-public/dance-floor.html', 'utf8').includes('id="dj-panel"'));
  assert.match(fs.readFileSync('dist-public/dance-dj.html', 'utf8'), /dance-dj\.js\?v=/);
  assert.equal(fs.readFileSync('dance-floor.js', 'utf8'), fs.readFileSync('dist-public/dance-floor.js', 'utf8'));
  console.log('Passed Spotify lookup and search: metadata, caching, validation/errors, artwork allowlist, autofill, manual edits, stale responses, request/duplicate handling, preview player, and generated asset.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
