CREATE TABLE IF NOT EXISTS dance_guests (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dance_songs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  spotify TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  requested_by TEXT NOT NULL REFERENCES dance_guests(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dance_song_styles (
  song_id TEXT NOT NULL REFERENCES dance_songs(id),
  style TEXT NOT NULL,
  PRIMARY KEY (song_id, style)
);
CREATE TABLE IF NOT EXISTS dance_votes (
  guest_id TEXT NOT NULL REFERENCES dance_guests(id),
  song_id TEXT NOT NULL REFERENCES dance_songs(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guest_id, song_id)
);
CREATE INDEX IF NOT EXISTS dance_votes_song ON dance_votes(song_id, active);
CREATE INDEX IF NOT EXISTS dance_styles_style ON dance_song_styles(style, song_id);
CREATE TABLE IF NOT EXISTS dance_guest_roles (
  guest_id TEXT PRIMARY KEY REFERENCES dance_guests(id),
  role TEXT NOT NULL CHECK (role IN ('', 'couple', 'parents', 'wedding-party'))
);
CREATE TABLE IF NOT EXISTS dance_requests (
  guest_id TEXT NOT NULL REFERENCES dance_guests(id),
  song_id TEXT NOT NULL REFERENCES dance_songs(id),
  PRIMARY KEY (guest_id, song_id)
);
CREATE TABLE IF NOT EXISTS dance_queue (
  song_id TEXT PRIMARY KEY REFERENCES dance_songs(id),
  position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dance_song_status (
  song_id TEXT PRIMARY KEY REFERENCES dance_songs(id),
  status TEXT NOT NULL CHECK (status IN ('requested', 'played'))
);
CREATE TABLE IF NOT EXISTS dance_playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  snapshot_date TEXT NOT NULL,
  source_entries INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dance_playlist_songs (
  playlist_id TEXT NOT NULL REFERENCES dance_playlists(id),
  song_id TEXT NOT NULL REFERENCES dance_songs(id),
  position INTEGER NOT NULL,
  must_play INTEGER NOT NULL DEFAULT 1 CHECK (must_play IN (0, 1)),
  review_note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (playlist_id, song_id)
);
CREATE TABLE IF NOT EXISTS dance_song_music (
  song_id TEXT PRIMARY KEY REFERENCES dance_songs(id),
  groups_json TEXT NOT NULL DEFAULT '[]'
);
