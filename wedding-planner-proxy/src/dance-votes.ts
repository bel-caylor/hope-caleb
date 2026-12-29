import { lookupSpotifyTrack } from "./spotify";

type Env = { DANCE_DB?: D1Database; SPOTIFY_CLIENT_ID?: string; SPOTIFY_CLIENT_SECRET?: string; PUBLIC_RSVP_LOOKUPS?: KVNamespace };
type Input = Record<string, unknown>;
const styles = new Set(["line", "slow", "salsa", "waltz", "swing", "two-step", "bachata", "party", "other", "uncategorized"]);
export class DanceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function normalizeDanceName(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
}
export function roleForGuestType(value: string) {
  const types = value.toLowerCase().split(/[,;|]/).map((type) => type.trim().replace(/[_-]+/g, " "));
  if (types.some((type) => /^(bride|groom|couple|bride and groom)$/.test(type))) return "couple";
  if (types.some((type) => /^(parents?|bride(?:'s)? parents?|groom(?:'s)? parents?|parents? of (?:the )?(?:bride|groom))$/.test(type))) return "parents";
  if (types.some((type) => type === "wedding party")) return "wedding-party";
  return "";
}
export async function trustedGuestRole(guest: { firstName: string; lastName: string }, env: Env) {
  if (!env.PUBLIC_RSVP_LOOKUPS) return "";
  try {
    const snapshot = await env.PUBLIC_RSVP_LOOKUPS.get("lookup-index-v1", "json") as { byName?: Record<string, { members?: { firstName?: string; lastName?: string; type?: string }[] }[]> } | null;
    let found = "";
    // Match the member, never assign the role of another person in the household.
    for (const groups of Object.values(snapshot?.byName || {})) {
      for (const group of groups) {
        for (const member of group.members || []) {
          if (normalizeDanceName(member.firstName || "") !== normalizeDanceName(guest.firstName) || normalizeDanceName(member.lastName || "") !== normalizeDanceName(guest.lastName)) continue;
          const role = roleForGuestType(member.type || "");
          if (role === "couple") return role;
          if (role === "parents" || (role === "wedding-party" && !found)) found = role;
        }
      }
    }
    return found;
  } catch { return ""; }
}
function namePart(value: unknown) {
  if (typeof value !== "string") return "";
  const result = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (result.length > 100 || /[\u0000-\u001f\u007f]/.test(result)) throw new DanceError("Please use the first and last name on your invitation.");
  return result;
}
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
export async function danceGuest(input: Input, required = true) {
  const firstName = namePart(input.firstName);
  const lastName = namePart(input.lastName);
  if (!firstName || !lastName) {
    if (required) throw new DanceError("Enter your first and last name before voting.");
    return null;
  }
  const id = await digest(JSON.stringify([normalizeDanceName(firstName), normalizeDanceName(lastName)]));
  return { id, firstName, lastName };
}
function database(env: Env) {
  if (!env.DANCE_DB) throw new DanceError("Song voting is temporarily unavailable. Please try again later.", 503);
  return env.DANCE_DB;
}
export async function danceState(input: Input, env: Env) {
  const db = database(env);
  const guest = await danceGuest(input, false);
  const result = await db.prepare(`SELECT s.id, s.title, s.artist, s.spotify, s.image, s.created_at AS created,
    (SELECT COUNT(*) FROM dance_votes v WHERE v.song_id=s.id AND v.active=1) AS votes,
    EXISTS(SELECT 1 FROM dance_votes v WHERE v.song_id=s.id AND v.guest_id=? AND v.active=1) AS voted,
    (SELECT group_concat(style) FROM dance_song_styles c WHERE c.song_id=s.id) AS styles,
    (SELECT groups_json FROM dance_song_music m WHERE m.song_id=s.id) AS music_groups,
    (SELECT position FROM dance_playlist_songs p WHERE p.song_id=s.id AND p.playlist_id='5Ha9fcFDrgec9aDVFg0AVT') AS playlist_position,
    (SELECT review_note FROM dance_playlist_songs p WHERE p.song_id=s.id AND p.playlist_id='5Ha9fcFDrgec9aDVFg0AVT') AS review_note,
    COALESCE((SELECT status FROM dance_song_status t WHERE t.song_id=s.id),'requested') AS status,
    (SELECT MAX(CASE r.role WHEN 'couple' THEN 3 WHEN 'parents' THEN 2 WHEN 'wedding-party' THEN 1 ELSE 0 END)
      FROM dance_requests q JOIN dance_guest_roles r ON r.guest_id=q.guest_id WHERE q.song_id=s.id) AS priority
    FROM dance_songs s ORDER BY s.created_at, s.id LIMIT 1000`).bind(guest?.id || "").all();
  const queue = await db.prepare("SELECT song_id AS id FROM dance_queue ORDER BY position,song_id").all();
  return { ok: true, queue: queue.results.map((row) => row.id), songs: result.results.map((row) => {
    const categories = String(row.styles || "").split(",").filter(Boolean);
    return { id: row.id, title: row.title, artist: row.artist, spotify: row.spotify, image: row.image, created: row.created, votes: Number(row.votes), voted: Boolean(row.voted), categories, category: categories[0] || "uncategorized", status: row.status, priority: Number(row.priority) || 0, musicGroups: row.music_groups == null ? null : JSON.parse(String(row.music_groups)), playlistPosition: row.playlist_position == null ? null : Number(row.playlist_position), review: row.review_note || "" };
  }) };
}
export async function manageDanceQueue(input: Input, env: Env) {
  const db = database(env);
  const id = String(input.songId || "");
  const action = String(input.action || "");
  if (!/^[a-f0-9]{64}$/.test(id) || !["enqueue", "up", "down", "remove", "played"].includes(action)) throw new DanceError("Choose a song and a queue action.");
  const exists = await db.prepare("SELECT id FROM dance_songs WHERE id=?").bind(id).first();
  if (!exists) throw new DanceError("Song not found.", 404);
  if (action === "enqueue") {
    await db.batch([
      db.prepare("INSERT INTO dance_queue(song_id,position) SELECT ?,COALESCE(MAX(position),0)+1 FROM dance_queue WHERE true ON CONFLICT(song_id) DO NOTHING").bind(id),
      db.prepare("INSERT INTO dance_song_status(song_id,status) VALUES(?,'requested') ON CONFLICT(song_id) DO UPDATE SET status='requested'").bind(id)
    ]);
  } else if (action === "up" || action === "down") {
    const queue = (await db.prepare("SELECT song_id,position FROM dance_queue ORDER BY position,song_id").all()).results;
    const index = queue.findIndex((row) => row.song_id === id);
    const neighbor = queue[index + (action === "up" ? -1 : 1)];
    if (index >= 0 && neighbor) {
      await db.prepare("UPDATE dance_queue SET position=CASE WHEN song_id=? THEN ? ELSE ? END WHERE song_id IN (?,?)")
        .bind(id, neighbor.position, queue[index].position, id, neighbor.song_id).run();
    }
  } else {
    const statements = [db.prepare("DELETE FROM dance_queue WHERE song_id=?").bind(id)];
    if (action === "played") statements.push(db.prepare("INSERT INTO dance_song_status(song_id,status) VALUES(?,'played') ON CONFLICT(song_id) DO UPDATE SET status='played'").bind(id));
    await db.batch(statements);
  }
  return danceState(input, env);
}
export async function editDanceStyles(input: Input, env: Env) {
  const db = database(env);
  const id = String(input.songId || "");
  if (!/^[a-f0-9]{64}$/.test(id)) throw new DanceError("Choose a song to edit.");
  if (!Array.isArray(input.styles) || input.styles.length > styles.size || input.styles.some((style) => typeof style !== "string" || !styles.has(style) || style === "uncategorized")) {
    throw new DanceError("Choose valid dance styles, or clear all styles for Not categorized.");
  }
  if (!await db.prepare("SELECT id FROM dance_songs WHERE id=?").bind(id).first()) throw new DanceError("Song not found.", 404);
  const musicGroups = new Set(["country", "rock", "pop", "soul", "disco", "hip-hop", "latin", "jazz", "reggae", "review"]);
  if (input.musicGroups !== undefined && (!Array.isArray(input.musicGroups) || input.musicGroups.length > musicGroups.size || input.musicGroups.some(group => typeof group !== "string" || !musicGroups.has(group)))) throw new DanceError("Choose valid music groups.");
  await db.batch([
    db.prepare("DELETE FROM dance_song_styles WHERE song_id=?").bind(id),
    ...[...new Set(input.styles)].map((style) => db.prepare("INSERT INTO dance_song_styles(song_id,style) VALUES(?,?)").bind(id, style)),
    ...(Array.isArray(input.musicGroups) ? [db.prepare("INSERT INTO dance_song_music(song_id,groups_json) VALUES(?,?) ON CONFLICT(song_id) DO UPDATE SET groups_json=excluded.groups_json").bind(id, JSON.stringify([...new Set(input.musicGroups)])), db.prepare("UPDATE dance_playlist_songs SET review_note='' WHERE song_id=?").bind(id)] : [])
  ]);
  return danceState(input, env);
}
export async function danceVoterRecords(env: Env) {
  const result = await database(env).prepare(`SELECT v.song_id AS songId,g.first_name AS firstName,g.last_name AS lastName
    FROM dance_votes v JOIN dance_guests g ON g.id=v.guest_id WHERE v.active=1 ORDER BY g.last_name,g.first_name LIMIT 10000`).all();
  return result.results;
}
export async function submitDanceVote(input: Input, env: Env) {
  const db = database(env);
  const guest = (await danceGuest(input))!;
  const id = String(input.songId || "");
  if (!/^[a-f0-9]{64}$/.test(id)) throw new DanceError("Please choose a requested song.");
  if (input.active !== true && input.active !== false) throw new DanceError("Choose whether to add or remove your vote.");
  const song = await db.prepare("SELECT id FROM dance_songs WHERE id=?").bind(id).first();
  if (!song) throw new DanceError("That song is no longer available. Refresh the song list.", 404);
  const now = Date.now();
  const role = await trustedGuestRole(guest, env);
  await db.batch([
    db.prepare("INSERT INTO dance_guests(id,first_name,last_name,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(guest.id, guest.firstName, guest.lastName, now),
    db.prepare("INSERT INTO dance_guest_roles(guest_id,role) VALUES(?,?) ON CONFLICT(guest_id) DO UPDATE SET role=excluded.role").bind(guest.id, role),
    db.prepare("INSERT INTO dance_votes(guest_id,song_id,active,created_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(guest_id,song_id) DO UPDATE SET active=excluded.active,updated_at=excluded.updated_at").bind(guest.id, id, input.active ? 1 : 0, now, now)
  ]);
  return danceState(input, env);
}
export async function submitDanceRequest(input: Input, env: Env) {
  const db = database(env);
  const guest = (await danceGuest(input))!;
  const payload = input.song as Input;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new DanceError("Please choose a song.");
  const style = String(input.style || "uncategorized");
  if (!styles.has(style)) throw new DanceError("Please choose a dance style.");
  let song: { title: string; artist: string; spotify: string; image: string };
  if (payload.spotify) {
    const match = String(payload.spotify).match(/^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]{22})$/);
    if (!match) throw new DanceError("Please use a valid Spotify track link.");
    song = await lookupSpotifyTrack(match[1], env);
  } else {
    const title = typeof payload.title === "string" ? payload.title.trim().replace(/\s+/g, " ") : "";
    const artist = typeof payload.artist === "string" ? payload.artist.trim().replace(/\s+/g, " ") : "";
    if (!title || !artist || title.length > 200 || artist.length > 300) throw new DanceError("Please enter the song title and artist.");
    song = { title, artist, spotify: "", image: "" };
  }
  // Use song + artist so album reissues and manual/Spotify entries share a vote total.
  const id = await digest(JSON.stringify([normalizeDanceName(song.title), normalizeDanceName(song.artist)]));
  const existing = await db.prepare("SELECT id FROM dance_songs WHERE id=?").bind(id).first();
  const now = Date.now();
  const role = await trustedGuestRole(guest, env);
  if (!existing) {
    const counts = await db.prepare("SELECT COUNT(*) AS total, SUM(requested_by=?) AS own FROM dance_songs").bind(guest.id).first<{ total: number; own: number }>();
    if (Number(counts?.total) >= 1000 || Number(counts?.own) >= 100) throw new DanceError("The song request limit has been reached. You can still vote for existing songs.", 429);
  }
  await db.batch([
    db.prepare("INSERT INTO dance_guests(id,first_name,last_name,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(guest.id, guest.firstName, guest.lastName, now),
    db.prepare("INSERT INTO dance_guest_roles(guest_id,role) VALUES(?,?) ON CONFLICT(guest_id) DO UPDATE SET role=excluded.role").bind(guest.id, role),
    db.prepare(`INSERT INTO dance_songs(id,title,artist,spotify,image,requested_by,created_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET spotify=CASE WHEN dance_songs.spotify='' THEN excluded.spotify ELSE dance_songs.spotify END,
      image=CASE WHEN dance_songs.image='' THEN excluded.image ELSE dance_songs.image END`).bind(id, song.title, song.artist, song.spotify, song.image, guest.id, now),
    db.prepare("INSERT INTO dance_song_styles(song_id,style) SELECT ?,? WHERE ?<>'uncategorized' ON CONFLICT(song_id,style) DO NOTHING").bind(id, style, style),
    db.prepare("INSERT INTO dance_requests(guest_id,song_id) VALUES(?,?) ON CONFLICT(guest_id,song_id) DO NOTHING").bind(guest.id, id),
    db.prepare("INSERT INTO dance_votes(guest_id,song_id,active,created_at,updated_at) VALUES(?,?,1,?,?) ON CONFLICT(guest_id,song_id) DO UPDATE SET active=1,updated_at=excluded.updated_at").bind(guest.id, id, now, now)
  ]);
  return danceState(input, env);
}
