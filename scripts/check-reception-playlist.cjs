const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const context = {};
vm.runInNewContext(fs.readFileSync('dance-playlist.js', 'utf8'), context);
const playlist = context.receptionPlaylist;
assert.equal(playlist.sourceEntries, 79);
assert.equal(playlist.songs.length, 76);
const styles = new Set(['line', 'slow', 'salsa', 'waltz', 'swing', 'two-step', 'party', 'other']);
for (const song of playlist.songs) {
  assert.ok(song.styles.length && song.styles.every(style => styles.has(style)));
  for (const id of song.spotifyIds) {
    assert.match(id, /^[A-Za-z0-9]{22}$/);
    assert.equal(playlist.match({ spotify: `https://open.spotify.com/track/${id}` }), song);
  }
}
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'reception-import-'));
try {
  const sql = path.join(folder, 'import.sql');
  const generated = spawnSync(process.execPath, ['scripts/import-reception-playlist.cjs', sql], { encoding: 'utf8' });
  assert.equal(generated.status, 0, generated.stderr);
  const test = `import sqlite3,sys
from pathlib import Path
db=sqlite3.connect(':memory:'); db.execute('PRAGMA foreign_keys=ON')
db.executescript(Path('wedding-planner-proxy/dance-schema.sql').read_text())
db.executescript("INSERT INTO dance_guests VALUES('test','Existing','Guest',1); INSERT INTO dance_songs VALUES('existing','Cupid Shuffle','Cupid','https://open.spotify.com/track/07Tx168RSsUS1HqkDIOZbH','','test',1); INSERT INTO dance_votes VALUES('test','existing',1,1,1); INSERT INTO dance_queue VALUES('existing',1); INSERT INTO dance_song_status VALUES('existing','played');")
sql=Path(sys.argv[1]).read_text(encoding='utf-8')
db.executescript(sql); db.executescript(sql)
assert db.execute('SELECT count(*) FROM dance_songs').fetchone()[0]==76
assert db.execute('SELECT count(*) FROM dance_playlist_songs').fetchone()[0]==76
assert db.execute('SELECT count(*) FROM dance_votes').fetchone()[0]==1
assert db.execute('SELECT song_id FROM dance_queue').fetchone()[0]=='existing'
assert db.execute('SELECT status FROM dance_song_status').fetchone()[0]=='played'
assert db.execute("SELECT count(*) FROM dance_song_styles WHERE song_id='existing' AND style='line'").fetchone()[0]==1
assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
`;
  const result = spawnSync('python', ['-c', test, sql], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  console.log('Passed reception import: 76 songs, alternate recording matches, valid categories, repeatable import, preserved votes, queue and played status.');
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
