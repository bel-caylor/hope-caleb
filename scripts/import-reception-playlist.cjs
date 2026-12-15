// Generate reviewable SQL only. Apply with wrangler d1 execute --file.
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const context = {};
vm.runInNewContext(fs.readFileSync('dance-playlist.js', 'utf8'), context);
const playlist = context.receptionPlaylist;
const quote = (value) => "'" + String(value).replace(/'/g, "''") + "'";
const normalize = (value) => value.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
const statements = [fs.readFileSync('wedding-planner-proxy/dance-schema.sql', 'utf8')];
const owner = 'playlist-import:' + playlist.id;
const timestamp = Date.parse(playlist.snapshotDate + 'T12:00:00Z');
statements.push(`INSERT INTO dance_guests(id,first_name,last_name,created_at) VALUES(${quote(owner)},'Reception playlist','Import',${timestamp}) ON CONFLICT(id) DO NOTHING;`);
statements.push(`INSERT INTO dance_playlists(id,name,url,snapshot_date,source_entries) VALUES(${[playlist.id, playlist.name, playlist.url, playlist.snapshotDate].map(quote).join(',')},${playlist.sourceEntries}) ON CONFLICT(id) DO UPDATE SET name=excluded.name,url=excluded.url,snapshot_date=excluded.snapshot_date,source_entries=excluded.source_entries;`);
for (const song of playlist.songs) {
  const id = crypto.createHash('sha256').update(JSON.stringify([normalize(song.title), normalize(song.artist)])).digest('hex');
  const urls = song.spotifyIds.map((id) => 'https://open.spotify.com/track/' + id);
  const match = `(id=${quote(id)} OR spotify IN (${urls.map(quote).join(',')}))`;
  const resolved = `(SELECT id FROM dance_songs WHERE ${match} ORDER BY created_at,id LIMIT 1)`;
  statements.push(`INSERT INTO dance_songs(id,title,artist,spotify,image,requested_by,created_at) SELECT ${[id,song.title,song.artist,urls[0],'',owner].map(quote).join(',')},${timestamp + song.position} WHERE NOT EXISTS(SELECT 1 FROM dance_songs WHERE ${match});`);
  for (const style of song.styles) statements.push(`INSERT INTO dance_song_styles(song_id,style) VALUES(${resolved},${quote(style)}) ON CONFLICT(song_id,style) DO NOTHING;`);
  statements.push(`INSERT INTO dance_playlist_songs(playlist_id,song_id,position,must_play,review_note) VALUES(${quote(playlist.id)},${resolved},${song.position},1,${quote(song.review)}) ON CONFLICT(playlist_id,song_id) DO UPDATE SET position=excluded.position,must_play=excluded.must_play,review_note=excluded.review_note;`);
}
const output = process.argv[2] || '.tmp-reception-import.sql';
fs.writeFileSync(output, statements.join('\n') + '\n');
console.log(`Prepared ${playlist.songs.length} unique songs from ${playlist.sourceEntries} entries: ${output}`);
