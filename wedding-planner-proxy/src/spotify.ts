type SpotifyEnv = { SPOTIFY_CLIENT_ID?: string; SPOTIFY_CLIENT_SECRET?: string };
export class SpotifyLookupError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}
let token: { value: string; expires: number; clientId: string } | undefined;
const tracks = new Map<string, { expires: number; data: { title: string; artist: string; spotify: string } }>();

export async function lookupSpotifyTrack(id: string, env: SpotifyEnv, request: typeof fetch = fetch) {
  if (!/^[A-Za-z0-9]{22}$/.test(id)) throw new SpotifyLookupError("Please use a Spotify song link.", 400, "INVALID_TRACK");
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    throw new SpotifyLookupError("Spotify autofill isn't connected yet. Please enter the song title and artist manually.", 503, "SPOTIFY_NOT_CONFIGURED");
  }
  const cached = tracks.get(id);
  if (cached && cached.expires > Date.now()) return cached.data;
  const accessToken = async () => {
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
  };
  const getTrack = async () => request(`https://api.spotify.com/v1/tracks/${id}?market=US`, {
    headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(8000)
  });
  let response = await getTrack();
  if (response.status === 401) { token = undefined; response = await getTrack(); }
  if (response.status === 404) throw new SpotifyLookupError("That song wasn't found on Spotify. Check the link or enter its details manually.", 404, "TRACK_NOT_FOUND");
  if (response.status === 429) throw new SpotifyLookupError("Spotify is busy. Please try again shortly or enter the details manually.", 429, "SPOTIFY_BUSY");
  if (!response.ok) throw new SpotifyLookupError("Spotify couldn't load this song. Please enter the details manually.", 502, "SPOTIFY_UNAVAILABLE");
  const body = await response.json() as { name?: string; artists?: { name?: string }[] };
  const title = String(body.name || "").trim();
  const artist = Array.isArray(body.artists) ? body.artists.map((item) => String(item.name || "").trim()).filter(Boolean).join(", ") : "";
  if (!title || !artist) throw new SpotifyLookupError("Spotify didn't return the song details. Please enter them manually.", 502, "SPOTIFY_UNAVAILABLE");
  const data = { title, artist, spotify: `https://open.spotify.com/track/${id}` };
  if (tracks.size >= 200) tracks.delete(tracks.keys().next().value!);
  tracks.set(id, { data, expires: Date.now() + 60 * 60 * 1000 });
  return data;
}
