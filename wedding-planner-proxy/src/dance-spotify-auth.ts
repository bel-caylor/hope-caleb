import { SpotifyLookupError } from "./spotify";
type Env = { SPOTIFY_CLIENT_ID?: string; SPOTIFY_CLIENT_SECRET?: string; PLANNER_SESSIONS: KVNamespace };
export const SPOTIFY_REDIRECT = "https://hope-caleb.site/dance-dj.html";
export async function connectDanceSpotify(env: Env, email: string) {
  if (!env.SPOTIFY_CLIENT_ID) throw new SpotifyLookupError("Spotify isn't configured.",503,"SPOTIFY_NOT_CONFIGURED");
  const state = crypto.randomUUID();
  await env.PLANNER_SESSIONS.put(`spotify-connect:${state}`,JSON.stringify({email}),{expirationTtl:600});
  const params = new URLSearchParams({client_id:env.SPOTIFY_CLIENT_ID,response_type:"code",redirect_uri:SPOTIFY_REDIRECT,state,scope:"playlist-read-private playlist-read-collaborative"});
  return `https://accounts.spotify.com/authorize?${params}`;
}
export async function completeDanceSpotify(env: Env, email: string, input: Record<string, unknown>, request: typeof fetch = fetch) {
  if (typeof input.state !== "string" || !/^[a-f0-9-]{36}$/.test(input.state) || typeof input.code !== "string" || input.code.length > 2000) throw new SpotifyLookupError("Spotify connection is invalid. Connect again.",400,"INVALID_SPOTIFY_CONNECTION");
  const key = `spotify-connect:${input.state}`;
  const pending = await env.PLANNER_SESSIONS.get(key,"json") as {email:string}|null;
  if (!pending || pending.email !== email) throw new SpotifyLookupError("Spotify connection expired or belongs to another DJ. Connect again.",400,"INVALID_SPOTIFY_CONNECTION");
  await env.PLANNER_SESSIONS.delete(key);
  const response = await request("https://accounts.spotify.com/api/token",{method:"POST",headers:{Authorization:`Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code:input.code,redirect_uri:SPOTIFY_REDIRECT}),signal:AbortSignal.timeout(8000)});
  const body = await response.json() as {refresh_token?:string};
  if (!response.ok || !body.refresh_token) throw new SpotifyLookupError("Spotify couldn't connect. Confirm the app allows this Spotify account and the DJ page redirect URL.",503,"SPOTIFY_ACCESS_REQUIRED");
  await env.PLANNER_SESSIONS.put("dance-spotify-refresh",body.refresh_token);
}
