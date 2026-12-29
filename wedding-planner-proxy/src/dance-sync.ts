import { accessToken, SpotifyLookupError } from "./spotify";
import catalog from "./dance-catalog.json";

export const RECEPTION_PLAYLIST = "5Ha9fcFDrgec9aDVFg0AVT";
type Env = { DANCE_DB?: D1Database; SPOTIFY_CLIENT_ID?: string; SPOTIFY_CLIENT_SECRET?: string; SPOTIFY_REFRESH_TOKEN?: string };
const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
export function classifySong(track: { id: string; title: string; artist: string }) {
  const exact = catalog.find(song => song.ids.includes(track.id) || (normalize(song.title) === normalize(track.title) && normalize(song.artist) === normalize(track.artist)));
  if (exact) return { styles: exact.styles, groups: exact.groups, review: "" };
  const artist = normalize(track.artist.split(",")[0]);
  const related = catalog.filter(song => normalize(song.artist.split(",")[0]) === artist);
  // Suggest the artist's common music groups; never infer a partner dance from artist alone.
  const groups = related.length ? [...new Set(related.flatMap(song => song.groups))].filter(group => related.filter(song => song.groups.includes(group)).length >= related.length / 2) : [];
  return { styles: [] as string[], groups: groups.length ? groups : ["review"], review: groups.length ? "Music group suggested from artist. DJ: confirm music group and assign dance styles." : "DJ: choose a music group and dance styles." };
}
export async function syncReceptionPlaylist(env: Env, request: typeof fetch = fetch) {
  const db = env.DANCE_DB;
  if (!db) throw new SpotifyLookupError("Song storage is unavailable.", 503, "DANCE_DB_UNAVAILABLE");
  let bearer: string;
  if (env.SPOTIFY_REFRESH_TOKEN) {
    const response = await request("https://accounts.spotify.com/api/token", { method: "POST", headers: { Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: env.SPOTIFY_REFRESH_TOKEN }), signal: AbortSignal.timeout(8000) });
    const body = await response.json() as { access_token?: string };
    if (!response.ok || !body.access_token) throw new SpotifyLookupError("Spotify playlist access expired. Reconnect the playlist owner's Spotify account.", 503, "SPOTIFY_ACCESS_REQUIRED");
    bearer = body.access_token;
  } else {
    if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) throw new SpotifyLookupError("Spotify is not connected for playlist syncing.", 503, "SPOTIFY_NOT_CONFIGURED");
    bearer = await accessToken(env, request);
  }
  async function get(path: string) {
    const response = await request(`https://api.spotify.com/v1/playlists/${RECEPTION_PLAYLIST}${path}`, { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(8000) });
    if ([401,403,404].includes(response.status)) throw new SpotifyLookupError("Spotify could not read the reception playlist. The site may need the playlist owner's Spotify authorization before syncing.", 503, "SPOTIFY_ACCESS_REQUIRED");
    if (response.status === 429) throw new SpotifyLookupError("Spotify is busy. Wait a moment, then sync again.", 429, "SPOTIFY_BUSY");
    if (!response.ok) throw new SpotifyLookupError("Spotify couldn't finish reading the playlist. Please try again.", 502, "SPOTIFY_UNAVAILABLE");
    return await response.json() as any;
  }
  const before = await get("?fields=name,snapshot_id");
  const tracks: { id: string; title: string; artist: string; image: string; position: number }[] = [];
  let skipped = 0, total = 0;
  for (let offset = 0; ; offset += 50) {
    const page = await get(`/items?limit=50&offset=${offset}&market=US`);
    if (!Array.isArray(page.items) || !Number.isInteger(page.total) || page.total < 0 || page.total > 500) throw new SpotifyLookupError("Playlist sync supports up to 500 entries and needs a complete Spotify response.", 502, "INCOMPLETE_PLAYLIST");
    total = page.total;
    for (const [index, entry] of page.items.entries()) {
      const track = entry?.item || entry?.track;
      if (!track || entry.is_local || track.is_local || track.type !== "track" || !/^[A-Za-z0-9]{22}$/.test(track.id || "") || !track.name || !Array.isArray(track.artists)) { skipped++; continue; }
      const artist = track.artists.map((artist: any) => String(artist.name || "")).filter(Boolean).join(", ");
      if (!artist) { skipped++; continue; }
      tracks.push({ id: track.id, title: String(track.name).slice(0,500), artist: artist.slice(0,500), image: track.album?.images?.find((image: any) => /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(image.url || ""))?.url || "", position: offset + index + 1 });
    }
    if (offset + page.items.length >= total) break;
    if (page.items.length !== 50) throw new SpotifyLookupError("Spotify returned an incomplete playlist. Please retry.", 502, "INCOMPLETE_PLAYLIST");
  }
  const after = await get("?fields=snapshot_id");
  if (!before.snapshot_id || before.snapshot_id !== after.snapshot_id) throw new SpotifyLookupError("The playlist changed during sync. Please try again.", 409, "PLAYLIST_CHANGED");
  const owner = `playlist-import:${RECEPTION_PLAYLIST}`;
  const now = Date.now();
  await db.batch([
    db.prepare("INSERT INTO dance_guests(id,first_name,last_name,created_at) VALUES(?,'Reception playlist','Import',?) ON CONFLICT(id) DO NOTHING").bind(owner, now),
    db.prepare("INSERT INTO dance_playlists(id,name,url,snapshot_date,source_entries) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,snapshot_date=excluded.snapshot_date,source_entries=excluded.source_entries").bind(RECEPTION_PLAYLIST, String(before.name || "Wedding - Reception Must Plays"), `https://open.spotify.com/playlist/${RECEPTION_PLAYLIST}`, new Date(now).toISOString().slice(0,10), total)
  ]);
  let added = 0, linked = 0, review = 0;
  const savedSongs = (await db.prepare("SELECT id,spotify,created_at FROM dance_songs ORDER BY created_at,id").all<{id:string;spotify:string}>()).results;
  const memberships = (await db.prepare("SELECT song_id,position FROM dance_playlist_songs WHERE playlist_id=?").bind(RECEPTION_PLAYLIST).all<{song_id:string;position:number}>()).results;
  const seen = new Set<string>();
  for (const track of tracks) {
    const spotify = `https://open.spotify.com/track/${track.id}`;
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([normalize(track.title), normalize(track.artist)])));
    const id = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2,"0")).join("");
    const aliases = catalog.find(song => song.ids.includes(track.id))?.ids.map(id => `https://open.spotify.com/track/${id}`) || [spotify];
    const existing = savedSongs.find(song => aliases.includes(song.spotify) || song.id === id);
    const songId = existing?.id || id;
    if (seen.has(songId)) continue;
    seen.add(songId);
    const membership = memberships.find(row => row.song_id === songId);
    const classification = classifySong(track);
    const statements: D1PreparedStatement[] = [];
    if (!existing) {
      statements.push(db.prepare("INSERT INTO dance_songs(id,title,artist,spotify,image,requested_by,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id, track.title, track.artist, spotify, track.image, owner, now + track.position));
      for (const style of classification.styles) statements.push(db.prepare("INSERT INTO dance_song_styles(song_id,style) VALUES(?,?) ON CONFLICT DO NOTHING").bind(songId,style));
      added++;
    }
    // An existing membership's review and music groups are never overwritten by later syncs.
    if (!membership) {
      if (existing) linked++;
      if (classification.review) review++;
      statements.push(db.prepare("INSERT INTO dance_song_music(song_id,groups_json) VALUES(?,?) ON CONFLICT DO NOTHING").bind(songId, JSON.stringify(classification.groups)));
    }
    if (!membership || membership.position !== track.position) statements.push(db.prepare("INSERT INTO dance_playlist_songs(playlist_id,song_id,position,must_play,review_note) VALUES(?,?,?,1,?) ON CONFLICT(playlist_id,song_id) DO UPDATE SET position=excluded.position").bind(RECEPTION_PLAYLIST, songId, track.position, classification.review));
    if (statements.length) await db.batch(statements);
    if (!existing) savedSongs.push({id,spotify});
  }
  return { added, linked, review, skipped, total: seen.size, syncedAt: new Date(now).toISOString() };
}
