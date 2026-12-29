CREATE TABLE IF NOT EXISTS dance_song_music (
  song_id TEXT PRIMARY KEY REFERENCES dance_songs(id),
  groups_json TEXT NOT NULL DEFAULT '[]'
);
