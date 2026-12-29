import { DANCE_PICKS, PLAYLIST_PICKS } from "./dance-picks";
type SpotifyEnv = { SPOTIFY_CLIENT_ID?: string; SPOTIFY_CLIENT_SECRET?: string };
export class SpotifyLookupError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}
let token: { value: string; expires: number; clientId: string } | undefined;
const tracks = new Map<string, { expires: number; data: { title: string; artist: string; spotify: string; image: string } }>();
type SearchTrack = { id: string; title: string; artist: string; spotify: string; image: string };
const searches = new Map<string, { expires: number; data: SearchTrack[] }>();
const styleCache = new Map<string, { expires: number; tracks: SearchTrack[] }>();

export async function getDancePicks(style: string, env: SpotifyEnv, request: typeof fetch = fetch) {
  if (!Object.hasOwn(DANCE_PICKS, style)) throw new SpotifyLookupError("Choose a dance style to see song picks.", 400, "INVALID_STYLE");
  const cached = styleCache.get(style);
  if (cached && cached.expires > Date.now()) return cached.tracks;
  // Resolve exact title/artist pairs; never treat a broad genre search as a dance recommendation.
  const result: (SearchTrack | undefined)[] = new Array(10);
  let next = 0;
  async function resolvePicks() {
    while (next < DANCE_PICKS[style].length) {
      const index = next++;
      const id = PLAYLIST_PICKS[style]?.ids[index];
      if (id) {
        const track = await lookupSpotifyTrack(id, env, request);
        result[index] = { id, ...track };
        continue;
      }
      const [title, artist] = DANCE_PICKS[style][index];
      const query = `track:${title} artist:${artist}`.slice(0, 100);
      const matches = await searchSpotifyTracks(query, env, request);
      result[index] = matches[0];
    }
  }
  await Promise.all([resolvePicks(), resolvePicks()]);
  const seen = new Set<string>();
  const picks = result.filter((song): song is SearchTrack => Boolean(song && !seen.has(song.id) && seen.add(song.id)));
  if (picks.length === 10) styleCache.set(style, { tracks: picks, expires: Date.now() + 24 * 60 * 60 * 1000 });
  return picks;
}

export async function searchSpotifyTracks(query: string, env: SpotifyEnv, request: typeof fetch = fetch) {
  const term = query.trim().replace(/\s+/g, " ");
  if (term.length < 2 || term.length > 100) throw new SpotifyLookupError("Enter between 2 and 100 characters to search Spotify.", 400, "INVALID_SEARCH");
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) throw new SpotifyLookupError("Spotify search isn't connected yet. Please use manual entry below.", 503, "SPOTIFY_NOT_CONFIGURED");
  const key = term.toLowerCase();
  const cached = searches.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const params = new URLSearchParams({ q: term, type: "track", market: "US", limit: "8" });
  const getResults = async () => request(`https://api.spotify.com/v1/search?${params}`, {
    headers: { Authorization: `Bearer ${await accessToken(env, request)}` }, signal: AbortSignal.timeout(8000)
  });
  let response = await getResults();
  if (response.status === 401) { token = undefined; response = await getResults(); }
  if (response.status === 429) throw new SpotifyLookupError("Spotify is busy. Please wait a moment before searching again.", 429, "SPOTIFY_BUSY");
  if (!response.ok) throw new SpotifyLookupError("Spotify search is unavailable. Try again or use manual entry below.", 502, "SPOTIFY_UNAVAILABLE");
  const body = await response.json() as { tracks?: { items?: { id?: string; name?: string; artists?: { name?: string }[]; album?: { images?: { url?: string }[] } }[] } };
  if (!Array.isArray(body.tracks?.items)) throw new SpotifyLookupError("Spotify returned incomplete search results. Please try again.", 502, "SPOTIFY_UNAVAILABLE");
  const data = body.tracks.items.filter((item) => item && /^[A-Za-z0-9]{22}$/.test(item.id || "") && item.name && Array.isArray(item.artists))
    .map((item) => ({ id: item.id!, title: item.name!, artist: item.artists!.map((artist) => artist.name).filter(Boolean).join(", "), spotify: `https://open.spotify.com/track/${item.id}`, image: item.album?.images?.find((image) => /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(image.url || ""))?.url || "" }))
    .filter((item) => item.artist).slice(0, 8);
  if (searches.size >= 100) searches.delete(searches.keys().next().value!);
  searches.set(key, { data, expires: Date.now() + 5 * 60 * 1000 });
  return data;
}

export async function lookupSpotifyTrack(id: string, env: SpotifyEnv, request: typeof fetch = fetch) {
  if (!/^[A-Za-z0-9]{22}$/.test(id)) throw new SpotifyLookupError("Please use a Spotify song link.", 400, "INVALID_TRACK");
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    throw new SpotifyLookupError("Spotify autofill isn't connected yet. Please enter the song title and artist manually.", 503, "SPOTIFY_NOT_CONFIGURED");
  }
  const cached = tracks.get(id);
  if (cached && cached.expires > Date.now()) return cached.data;

  const getTrack = async () => request(`https://api.spotify.com/v1/tracks/${id}?market=US`, {
    headers: { Authorization: `Bearer ${await accessToken(env, request)}` }, signal: AbortSignal.timeout(8000)
  });
  let response = await getTrack();
  if (response.status === 401) { token = undefined; response = await getTrack(); }
  if (response.status === 404) throw new SpotifyLookupError("That song wasn't found on Spotify. Check the link or enter its details manually.", 404, "TRACK_NOT_FOUND");
  if (response.status === 429) throw new SpotifyLookupError("Spotify is busy. Please try again shortly or enter the details manually.", 429, "SPOTIFY_BUSY");
  if (!response.ok) throw new SpotifyLookupError("Spotify couldn't load this song. Please enter the details manually.", 502, "SPOTIFY_UNAVAILABLE");
  const body = await response.json() as { name?: string; artists?: { name?: string }[]; album?: { images?: { url?: string }[] } };
  const title = String(body.name || "").trim();
  const artist = Array.isArray(body.artists) ? body.artists.map((item) => String(item.name || "").trim()).filter(Boolean).join(", ") : "";
  if (!title || !artist) throw new SpotifyLookupError("Spotify didn't return the song details. Please enter them manually.", 502, "SPOTIFY_UNAVAILABLE");
  const image = body.album?.images?.find((image) => /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(image.url || ""))?.url || "";
  const data = { title, artist, spotify: `https://open.spotify.com/track/${id}`, image };
  if (tracks.size >= 200) tracks.delete(tracks.keys().next().value!);
  tracks.set(id, { data, expires: Date.now() + 60 * 60 * 1000 });
  return data;
}

export async function accessToken(env: SpotifyEnv, request: typeof fetch) {
    if (token && token.clientId === env.SPOTIFY_CLIENT_ID && token.expires > Date.now()) return token.value;
    const response = await request("https://accounts.spotify.com/api/token", {
      method: "POST", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials"
    });
    if (!response.ok) throw new SpotifyLookupError("Spotify couldn't connect. Please enter the song details manually.", 502, "SPOTIFY_AUTH_FAILED");
    const body = await response.json() as { access_token?: string; expires_in?: number };
    if (!body.access_token || !Number.isFinite(body.expires_in)) throw new SpotifyLookupError("Spotify returned an incomplete response. Please try again.", 502, "SPOTIFY_UNAVAILABLE");
    token = { value: body.access_token, clientId: env.SPOTIFY_CLIENT_ID!, expires: Date.now() + Math.max(0, Number(body.expires_in) - 60) * 1000 };
    return token.value;
  }
