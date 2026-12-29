const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, { value: id === '#guide-song-sort' ? 'votes' : 'all', innerHTML: '', listeners: {}, elements: { firstName: {}, lastName: {} },
    addEventListener(type, fn) { this.listeners[type] = fn; }, contains() { return false; }, add() {}, querySelectorAll() { return []; }, closest() { return null; } });
  return nodes.get(id);
}
const context = { document: { querySelector: node, addEventListener() {} }, window: { addEventListener() {} },
  location: { hash: '' }, Option: function() {}, getSavedRsvpLookupNames: () => ({}), setInterval() {}, AbortSignal,
  fetch: async () => ({ ok: true, json: async () => ({ ok: true, songs: context.receptionPlaylist.songs.map(song => ({
    id: String(song.position), title: song.title, artist: song.artist,
    categories: song.styles, votes: song.position === 62 ? 100 : song.position, voted: false
  })).concat([{id:'synced',title:'New synced song',artist:'New artist',spotify:'https://open.spotify.com/track/'+'z'.repeat(22),categories:[],musicGroups:['review'],playlistPosition:80,votes:0}]) }) }) };
(async () => {
  vm.runInNewContext(fs.readFileSync('dance-playlist.js', 'utf8'), context);
  const playlist = context.receptionPlaylist;
  for (const song of playlist.songs) {
    assert.ok(song.musicGroups.length, `${song.title} must have a music group`);
    assert.ok(song.musicGroups.every(group => playlist.musicGroups[group]));
    assert.equal(new Set(song.musicGroups).size, song.musicGroups.length);
  }
  vm.runInNewContext(fs.readFileSync('guide-dance.js', 'utf8'), context);
  node('#dance-floor').open = true;
  await node('#dance-floor').listeners.toggle();
  await new Promise(resolve => setImmediate(resolve));
  const list = node('#guide-song-list');
  const groups = node('#guide-music-groups');
  assert.match(groups.innerHTML, /All music \(77\)/);
  assert.match(list.innerHTML, /New synced song/);
  assert.match(groups.innerHTML, /Needs DJ review \(1\)/);
  assert.ok(list.innerHTML.indexOf('Neon Moon') < list.innerHTML.indexOf('Babydoll'), 'most votes is the default');
  groups.value = 'country';
  groups.listeners.change();
  assert.equal(groups.value, 'country');
  assert.match(list.innerHTML, /Neon Moon/);
  assert.ok(!list.innerHTML.includes('Mr. Brightside'));
  const countryCount = playlist.songs.filter(song => song.musicGroups.includes('country')).length;
  assert.match(groups.innerHTML, new RegExp(`Country \\(${countryCount}\\)`));
  node('#guide-song-style').value = 'slow';
  node('#guide-song-style').listeners.change();
  const combined = playlist.songs.filter(song => song.musicGroups.includes('country') && song.styles.includes('slow'));
  for (const song of combined) assert.ok(list.innerHTML.includes(`data-guide-vote="${song.position}"`));
  assert.equal((list.innerHTML.match(/<article /g) || []).length, combined.length);
  for (const group of Object.keys(playlist.musicGroups)) {
    const hasSongs = playlist.songs.some(song => song.styles.includes('slow') && song.musicGroups.includes(group));
    assert.equal(groups.innerHTML.includes(`value="${group}"`), hasSongs, 'only populated groups appear');
  }
  for (const file of ['guide-dance.js', 'dance-playlist.js', 'challenges.css']) {
    assert.equal(fs.readFileSync(file, 'utf8'), fs.readFileSync(`dist-public/${file}`, 'utf8'));
  }
  assert.match(fs.readFileSync('dist-public/wedding-guide.html', 'utf8'), /id="guide-music-groups"/);
  console.log('Passed music groups: all 76 songs categorized, counts, vote sorting, genre filtering, combined dance filters, hidden empty groups, and built assets.');
})().catch(error => { console.error(error); process.exitCode = 1; });
