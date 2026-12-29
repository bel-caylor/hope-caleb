import { getDancePicks, lookupSpotifyTrack, searchSpotifyTracks, SpotifyLookupError } from "./spotify";
import { DANCE_PICKS, PLAYLIST_PICKS } from "./dance-picks";
import { syncReceptionPlaylist } from "./dance-sync";
import { connectDanceSpotify, completeDanceSpotify } from "./dance-spotify-auth";
import { danceState, submitDanceRequest, submitDanceVote, manageDanceQueue, editDanceStyles, danceVoterRecords, DanceError } from "./dance-votes";

type SessionRecord = { email: string; sub: string; expires: number };

type Env = {
  DANCE_DB?: D1Database;
  DANCE_DJ_EMAILS?: string;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_REFRESH_TOKEN?: string;
  APPS_SCRIPT_BASE?: string;
  PUBLIC_RSVP_LOOKUP_SYNC_TOKEN?: string;
  AMAZON_REGISTRY_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  PLANNER_ORIGIN?: string;
  PLANNER_ORIGINS?: string;
  SESSION_SIGNING_SECRET?: string;
  PLANNER_SESSIONS: KVNamespace;
  PUBLIC_RSVP_LOOKUPS: KVNamespace;
};

const DEFAULT_APPS_SCRIPT_BASE = "";
const DEFAULT_AMAZON_REGISTRY_URL = "";
const LOCAL_DEVELOPMENT_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];
const SESSION_COOKIE = "hope_caleb_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const RSVP_LOOKUP_CACHE_TTL_SECONDS = 30;
const RSVP_LOOKUP_SNAPSHOT_REFRESH_KEY = "lookup-index-refresh-v1";
const RSVP_LOOKUP_SNAPSHOT_REFRESH_SECONDS = 60;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = getAllowedOrigin(origin, env);
    if (!allowedOrigin) return jsonResponse({ ok: false, error: "This planner endpoint is not available from this site." }, defaultOrigin(env), 403);
    if (request.method === "OPTIONS") return new Response("", { headers: cors(allowedOrigin) });
    if (request.method === "POST" && ["/dance-state", "/dance-request", "/dance-vote", "/dance-dj-state", "/dance-dj-action", "/dance-dj-styles", "/dance-dj-sync", "/dance-dj-spotify-connect", "/dance-dj-spotify-complete"].includes(url.pathname)) {
      try {
        if (Number(request.headers.get("Content-Length") || 0) > 12000) return jsonResponse({ ok: false, error: "Request too large." }, allowedOrigin, 413);
        const raw = await request.text();
        if (raw.length > 12000) return jsonResponse({ ok: false, error: "Request too large." }, allowedOrigin, 413);
        let input: Record<string, unknown>;
        try { input = JSON.parse(raw); } catch { throw new DanceError("Please try again with a valid request."); }
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new DanceError("Invalid song request.");
        const isDj = url.pathname.startsWith("/dance-dj-");
        let djEmail = "";
        if (isDj) {
          const token = String(input.authToken || "");
          if (!token) throw new DanceError("Sign into the dashboard with an approved DJ account first.", 403);
          const sessionId = getSessionToken(token);
          const identity = sessionId ? await getSession(env, sessionId) : await verifyGoogleToken(token, env);
          const allowed = String(env.DANCE_DJ_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
          if (!identity || !allowed.includes(identity.email.toLowerCase())) throw new DanceError("Sign into the dashboard with an approved DJ account to manage upcoming songs.", 403);
          djEmail = identity.email.toLowerCase();
        }
        if (url.pathname === "/dance-dj-spotify-complete") await completeDanceSpotify(env,djEmail,input);
        const connection = url.pathname === "/dance-dj-spotify-connect" ? await connectDanceSpotify(env,djEmail) : undefined;
        const sync = url.pathname === "/dance-dj-sync" ? await syncReceptionPlaylist({...env,SPOTIFY_REFRESH_TOKEN:await env.PLANNER_SESSIONS.get("dance-spotify-refresh") || env.SPOTIFY_REFRESH_TOKEN}) : undefined;
        const payload = sync ? { ...await danceState(input, env), sync } : url.pathname === "/dance-dj-spotify-complete" || connection ? { ...await danceState(input,env), connection } : url.pathname === "/dance-state" || url.pathname === "/dance-dj-state" ? await danceState(input, env) : url.pathname === "/dance-request" ? await submitDanceRequest(input, env) : url.pathname === "/dance-dj-action" ? await manageDanceQueue(input, env) : url.pathname === "/dance-dj-styles" ? await editDanceStyles(input, env) : await submitDanceVote(input, env);
        const response = jsonResponse(isDj ? { ...payload, voters: await danceVoterRecords(env) } : payload, allowedOrigin);
        response.headers.set("Cache-Control", "no-store");
        return response;
      } catch (error) {
        return jsonResponse({ ok: false, code: error instanceof SpotifyLookupError ? error.code : undefined, error: error instanceof DanceError || error instanceof SpotifyLookupError ? error.message : "Unable to save or load song votes. Please try again." }, allowedOrigin, error instanceof DanceError || error instanceof SpotifyLookupError ? error.status : 502);
      }
    }
    if (request.method === "POST" && ["/rsvp-submit", "/schedule-task"].includes(url.pathname)) {
      return proxyPublicRsvpSubmission(request, env, allowedOrigin, ctx);
    }
    if (request.method === "GET") {
      if (url.pathname === "/spotify-dance-picks") {
        const style = url.searchParams.get("style") || "";
        if (!Object.hasOwn(DANCE_PICKS, style)) return jsonResponse({ ok: false, error: "Choose a dance style to see song picks." }, allowedOrigin, 400);
        try {
          const cacheKey = `spotify-dance-picks:v2:${style}`;
          const cached = await env.PUBLIC_RSVP_LOOKUPS.get(cacheKey, "json");
          if (cached) return jsonResponse({ ok: true, tracks: cached, playlist: PLAYLIST_PICKS[style]?.url || "" }, allowedOrigin);
          const tracks = await getDancePicks(style, env);
          if (tracks.length === 10) ctx.waitUntil(env.PUBLIC_RSVP_LOOKUPS.put(cacheKey, JSON.stringify(tracks), { expirationTtl: 86400 }));
          return jsonResponse({ ok: true, tracks, playlist: PLAYLIST_PICKS[style]?.url || "" }, allowedOrigin);
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof SpotifyLookupError ? error.message : "Song picks are temporarily unavailable. Search for your own song below." }, allowedOrigin, error instanceof SpotifyLookupError ? error.status : 502);
        }
      }
      if (url.pathname === "/spotify-search") {
        try {
          return jsonResponse({ ok: true, tracks: await searchSpotifyTracks(url.searchParams.get("q") || "", env) }, allowedOrigin);
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof SpotifyLookupError ? error.message : "Spotify search is temporarily unavailable. Please use manual entry below." }, allowedOrigin, error instanceof SpotifyLookupError ? error.status : 502);
        }
      }
      if (url.pathname === "/spotify-track") {
        try {
          return jsonResponse({ ok: true, ...await lookupSpotifyTrack(url.searchParams.get("id") || "", env) }, allowedOrigin);
        } catch (error) {
          return jsonResponse({ ok: false, code: error instanceof SpotifyLookupError ? error.code : "SPOTIFY_UNAVAILABLE", error: error instanceof SpotifyLookupError ? error.message : "Spotify lookup is temporarily unavailable. Please enter the song details manually." }, allowedOrigin, error instanceof SpotifyLookupError ? error.status : 502);
        }
      }
      if (url.pathname === "/guest-schedule") return proxyGuestSchedule(url, env, allowedOrigin);
      if (url.pathname === "/rsvp-lookup") {
        return proxyPublicRsvpLookup(url, env, allowedOrigin, ctx);
      }
      if (url.pathname === "/session/validate") {
        const validated = await validateSessionAssertion(String(url.searchParams.get("token") || ""), env);
        return validated
          ? jsonResponse({ ok: true, email: validated.email, sub: validated.sub, expires: validated.expires, sessionId: validated.sessionId }, allowedOrigin)
          : jsonResponse({ ok: false }, allowedOrigin, 401);
      }
      if (url.pathname === "/amazon-registry") return proxyAmazonRegistry(env, allowedOrigin);
      return jsonResponse({ ok: true, service: "wedding-planner-proxy" }, allowedOrigin);
    }
    const appsScriptBase = normalizeAppsScriptBase(env.APPS_SCRIPT_BASE || DEFAULT_APPS_SCRIPT_BASE);
    if (!appsScriptBase) return jsonResponse({ ok: false, error: "APPS_SCRIPT_BASE is not configured in the worker." }, allowedOrigin, 500);
    let body: { method?: string; payload?: unknown; authToken?: string };
    try { body = JSON.parse(await request.text()); } catch { return jsonResponse({ ok: false, error: "Invalid JSON payload." }, allowedOrigin, 400); }

    // The browser always sends its chosen credential (or the session token we
    // returned) in the request body. Do not fall back to the HttpOnly cookie:
    // it cannot be cleared by the dashboard and would otherwise keep a shared
    // tablet logged in as the previous Google account after it signs out.
    let sessionId = getSessionToken(String(body.authToken || ""));
    let session = sessionId ? await getSession(env, sessionId) : null;
    let setCookie = "";
    if (!session) {
      const identity = await verifyGoogleToken(String(body.authToken || ""), env);
      if (!identity) return jsonResponse({ ok: false, error: "Please sign in with Google first." }, allowedOrigin, 401);
      sessionId = crypto.randomUUID();
      session = { ...identity, expires: Date.now() + SESSION_TTL_SECONDS * 1000 };
      await env.PLANNER_SESSIONS.put(`session:${sessionId}`, JSON.stringify(session), { expirationTtl: SESSION_TTL_SECONDS });
      setCookie = `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
    }
    body.authToken = await createSessionAssertion(sessionId!, session, env);
    const serialized = JSON.stringify(body);
    // Apps Script answers its /exec POST with a redirect to a short-lived
    // script.googleusercontent.com URL. Follow it ourselves: the Worker
    // runtime can otherwise surface Google's redirect target as a 404 even
    // though a direct browser/API call succeeds.
    const initialUpstream = await fetch(`${appsScriptBase}/exec`, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: serialized,
      redirect: "manual"
    });
    const redirectLocation = initialUpstream.headers.get("Location");
    const upstream = initialUpstream.status >= 300 && initialUpstream.status < 400 && redirectLocation
      ? await fetch(new URL(redirectLocation, appsScriptBase).toString(), { method: "GET" })
      : initialUpstream;
    const text = await upstream.text();
    const contentType = upstream.headers.get("Content-Type") || "application/json";
    if (!upstream.ok) return jsonResponse({ ok: false, error: `Apps Script upstream returned ${upstream.status}.`, upstreamStatus: upstream.status, upstreamSnippet: text.slice(0, 200) }, allowedOrigin, upstream.status);
    if (!contentType.toLowerCase().includes("json")) return jsonResponse({ ok: false, error: "Apps Script upstream did not return JSON.", upstreamSnippet: text.slice(0, 200) }, allowedOrigin, 502);
    const responsePayload = newSessionCookiePayload(text, sessionId!, Boolean(setCookie));
    return new Response(responsePayload, { status: upstream.status, headers: { ...cors(allowedOrigin), "Content-Type": contentType, ...(setCookie ? { "Set-Cookie": setCookie } : {}) } });
  },
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(refreshPublicRsvpLookupSnapshot(env));
  }
};

/** Bypass the RSVP snapshot so calendar edits appear on refresh. */
async function proxyGuestSchedule(url: URL, env: Env, origin: string) {
  const firstName = String(url.searchParams.get("firstName") || "").trim();
  const lastName = String(url.searchParams.get("lastName") || "").trim();
  if (!firstName || !lastName || firstName.length > 100 || lastName.length > 100) {
    return jsonResponse({ ok: false, error: "Enter your first and last name." }, origin, 400);
  }
  const base = normalizeAppsScriptBase(env.APPS_SCRIPT_BASE || DEFAULT_APPS_SCRIPT_BASE);
  if (!base) return jsonResponse({ ok: false, error: "The schedule service is not configured." }, origin, 503);
  try {
    const upstream = new URL(`${base}/exec`);
    upstream.searchParams.set("lookup", "schedule");
    const photoId = url.searchParams.get("photoId");
    if (photoId) upstream.searchParams.set("photoId", photoId);
    upstream.searchParams.set("firstName", firstName);
    upstream.searchParams.set("lastName", lastName);
    const result = await fetch(upstream.toString(), { headers: { Accept: "application/json" } });
    if (!result.ok) throw new Error("Schedule unavailable");
    const payload = await result.json() as { people?: unknown; ok?: boolean; dataUrl?: unknown };
    if (payload.ok === false || (photoId ? typeof payload.dataUrl !== "string" : !Array.isArray(payload.people))) throw new Error("Invalid schedule response");
    const response = jsonResponse(payload, origin);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (_) {
    return jsonResponse({ ok: false, error: "Your schedule could not be loaded. Please try again." }, origin, 502);
  }
}

async function getSession(env: Env, id: string): Promise<SessionRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const session = await env.PLANNER_SESSIONS.get(`session:${id}`, "json") as SessionRecord | null;
  return session && session.email && session.sub && Number(session.expires || 0) > Date.now() ? session : null;
}

/**
 * Serves the public invitation lookup without making a guest's browser load
 * Apps Script directly. Some tablets and privacy filters block that cross-site
 * script request even when the RSVP endpoint itself is healthy.
 */
async function proxyPublicRsvpLookup(requestUrl: URL, env: Env, origin: string, ctx: ExecutionContext) {
  const firstName = String(requestUrl.searchParams.get("firstName") || "").trim();
  const lastName = String(requestUrl.searchParams.get("lastName") || "").trim();
  if (!firstName || !lastName) return jsonResponse({ ok: false, error: "Enter both a first name and a last name." }, origin, 400);

  try {
    const snapshot = await env.PUBLIC_RSVP_LOOKUPS.get("lookup-index-v1", "json") as PublicRsvpLookupSnapshot | null;
    if (snapshot?.byName && snapshot?.byLastName) {
      const matches = findSnapshotMatches(snapshot, firstName, lastName);
      if (matches.length) {
        // Refresh names from the sheet in the background so additions and
        // edits are reflected without requiring a Worker deployment.
        ctx.waitUntil(refreshPublicRsvpLookupSnapshotIfDue(env));
        const response = jsonResponse({ matches }, origin);
        response.headers.set("X-RSVP-Lookup-Cache", "KV");
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
    }
  } catch (_) {
    // Keep the existing Apps Script lookup as a fallback if KV is unavailable.
  }
  // A cold index still returns a correct result; seed KV in the background for
  // subsequent lookups, including lookups for different guests.
  ctx.waitUntil(refreshPublicRsvpLookupSnapshotIfDue(env));

  // The browser adds a per-request nonce to avoid its own HTTP cache. Build a
  // separate edge key from normalized names so repeat lookups can be served
  // from Cloudflare without putting names in the cache URL.
  const normalizedName = `${normalizeLookupName(firstName)}|${normalizeLookupName(lastName)}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizedName));
  const cacheKey = new URL(`/__rsvp-lookup-cache/${toHex(new Uint8Array(digest))}`, requestUrl.origin);
  const edgeCache = caches.default;
  const cached = await edgeCache.match(new Request(cacheKey.toString()));
  if (cached) {
    const response = jsonResponse(await cached.json(), origin);
    response.headers.set("X-RSVP-Lookup-Cache", "HIT");
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const appsScriptBase = normalizeAppsScriptBase(env.APPS_SCRIPT_BASE || DEFAULT_APPS_SCRIPT_BASE);
  if (!appsScriptBase) return jsonResponse({ ok: false, error: "The RSVP service is not configured." }, origin, 500);

  const upstreamUrl = new URL(`${appsScriptBase}/exec`);
  upstreamUrl.searchParams.set("lookup", "rsvp");
  upstreamUrl.searchParams.set("firstName", firstName);
  upstreamUrl.searchParams.set("lastName", lastName);

  try {
    const upstream = await fetch(upstreamUrl.toString(), { headers: { "Accept": "application/json" } });
    const text = await upstream.text();
    if (!upstream.ok) return jsonResponse({ ok: false, error: `The RSVP service returned ${upstream.status}.` }, origin, 502);
    const payload = JSON.parse(text);
    const cacheable = new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${RSVP_LOOKUP_CACHE_TTL_SECONDS}` }
    });
    await edgeCache.put(new Request(cacheKey.toString()), cacheable);
    const response = jsonResponse(payload, origin);
    response.headers.set("X-RSVP-Lookup-Cache", "MISS");
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (_) {
    return jsonResponse({ ok: false, error: "The RSVP service could not be reached." }, origin, 502);
  }
}

function normalizeLookupName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9'-]+/g, " ").trim().replace(/\s+/g, " ");
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type PublicRsvpLookupSnapshot = {
  byName: Record<string, unknown[]>;
  byLastName: Record<string, unknown[]>;
};

function findSnapshotMatches(snapshot: PublicRsvpLookupSnapshot, firstName: string, lastName: string) {
  const normalizedFirst = normalizeLookupName(firstName);
  const normalizedLast = normalizeLookupName(lastName);
  return snapshot.byName[`${normalizedFirst}|${normalizedLast}`]
    || snapshot.byLastName[normalizedLast]
    || [];
}

async function refreshPublicRsvpLookupSnapshot(env: Env) {
  const appsScriptBase = normalizeAppsScriptBase(env.APPS_SCRIPT_BASE || DEFAULT_APPS_SCRIPT_BASE);
  const token = String(env.PUBLIC_RSVP_LOOKUP_SYNC_TOKEN || "").trim();
  if (!appsScriptBase || !token) return;

  const url = new URL(`${appsScriptBase}/exec`);
  url.searchParams.set("lookup", "rsvp-index");
  url.searchParams.set("token", token);
  const response = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error(`RSVP lookup index refresh returned ${response.status}.`);
  const payload = await response.json() as PublicRsvpLookupSnapshot & { ok?: boolean };
  if (!payload?.ok || !payload.byName || !payload.byLastName) {
    throw new Error("Apps Script returned an invalid RSVP lookup index.");
  }
  await env.PUBLIC_RSVP_LOOKUPS.put("lookup-index-v1", JSON.stringify(payload), { expirationTtl: 86400 });
}

async function refreshPublicRsvpLookupSnapshotIfDue(env: Env) {
  try {
    const existing = await env.PUBLIC_RSVP_LOOKUPS.get(RSVP_LOOKUP_SNAPSHOT_REFRESH_KEY);
    if (existing) return;
    await env.PUBLIC_RSVP_LOOKUPS.put(RSVP_LOOKUP_SNAPSHOT_REFRESH_KEY, "1", {
      expirationTtl: RSVP_LOOKUP_SNAPSHOT_REFRESH_SECONDS
    });
  } catch (_) {
    // Refreshing is best effort; lookups can continue from the last snapshot.
  }
  await refreshPublicRsvpLookupSnapshot(env);
}

/**
 * Submits a public RSVP through the Worker so the browser can receive the
 * Apps Script validation result. Direct browser posts use no-cors and cannot
 * distinguish an accepted RSVP from a rejected one.
 */
async function proxyPublicRsvpSubmission(request: Request, env: Env, origin: string, ctx: ExecutionContext) {
  const appsScriptBase = normalizeAppsScriptBase(env.APPS_SCRIPT_BASE || DEFAULT_APPS_SCRIPT_BASE);
  if (!appsScriptBase) return jsonResponse({ ok: false, error: "The RSVP service is not configured." }, origin, 500);

  let payload: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid RSVP payload.");
    payload = parsed as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid RSVP payload.";
    return jsonResponse({ ok: false, error: message }, origin, 400);
  }

  const scheduleTask = new URL(request.url).pathname === "/schedule-task";
  if (String(payload.formType || "").trim().toLowerCase() !== (scheduleTask ? "schedule-task" : "group-rsvp")) {
    return jsonResponse({ ok: false, error: "Invalid RSVP submission." }, origin, 400);
  }
  if (!scheduleTask && !String(payload.group || "").trim()) {
    return jsonResponse({ ok: false, error: "Missing group name." }, origin, 400);
  }

  const form = new URLSearchParams();
  Object.entries(payload).forEach(([key, value]) => form.set(key, String(value ?? "")));

  try {
    const initialUpstream = await fetch(`${appsScriptBase}/exec`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: form.toString(),
      redirect: "manual"
    });
    const redirectLocation = initialUpstream.headers.get("Location");
    const upstream = initialUpstream.status >= 300 && initialUpstream.status < 400 && redirectLocation
      ? await fetch(new URL(redirectLocation, appsScriptBase).toString(), { method: "GET" })
      : initialUpstream;
    const text = await upstream.text();
    if (!upstream.ok) return jsonResponse({ ok: false, error: `The RSVP service returned ${upstream.status}.` }, origin, 502);

    let responsePayload: unknown;
    try {
      responsePayload = JSON.parse(text);
    } catch (_) {
      return jsonResponse({ ok: false, error: "The RSVP service returned an unreadable response." }, origin, 502);
    }
    if (!scheduleTask && (responsePayload as { ok?: boolean } | null)?.ok) {
      ctx.waitUntil(refreshPublicRsvpLookupSnapshotIfDue(env));
    }
    return jsonResponse(responsePayload, origin);
  } catch (_) {
    return jsonResponse({ ok: false, error: "The RSVP service could not be reached." }, origin, 502);
  }
}

async function verifyGoogleToken(token: string, env: Env): Promise<Omit<SessionRecord, "expires"> | null> {
  const clientId = String(env.GOOGLE_CLIENT_ID || "").trim();
  if (!token || !clientId) return null;
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
  if (!response.ok) return null;
  const data = await response.json() as { aud?: string; email?: string; email_verified?: boolean | string; sub?: string };
  const email = String(data.email || "").trim().toLowerCase();
  const sub = String(data.sub || "").trim();
  const verified = data.email_verified === true || String(data.email_verified || "").toLowerCase() === "true";
  return String(data.aud || "") === clientId && verified && email && sub ? { email, sub } : null;
}

async function createSessionAssertion(id: string, session: SessionRecord, env: Env) {
  const secret = String(env.SESSION_SIGNING_SECRET || "").trim();
  if (!secret) throw new Error("SESSION_SIGNING_SECRET is not configured in the worker.");
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ sid: id, email: session.email, sub: session.sub, exp: session.expires })));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = base64UrlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
  return `hcs1.${payload}.${signature}`;
}

async function validateSessionAssertion(token: string, env: Env): Promise<(SessionRecord & { sessionId: string }) | null> {
  const [version, payload, signature] = String(token || "").split(".");
  const secret = String(env.SESSION_SIGNING_SECRET || "").trim();
  if (version !== "hcs1" || !payload || !signature || !secret) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = base64UrlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
  if (!safeEqual(expected, signature)) return null;
  try {
    const claim = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as { sid?: string; email?: string; sub?: string; exp?: number };
    const sessionId = String(claim.sid || "");
    const stored = await getSession(env, sessionId);
    if (!stored || stored.email !== String(claim.email || "").toLowerCase() || stored.sub !== String(claim.sub || "") || stored.expires !== Number(claim.exp || 0)) return null;
    return { ...stored, sessionId };
  } catch { return null; }
}

function base64UrlEncode(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, ""); }
function base64UrlDecode(value: string) { const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4); return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0)); }
function safeEqual(left: string, right: string) { if (left.length !== right.length) return false; let difference = 0; for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index); return difference === 0; }
function getCookie(cookies: string, name: string) { const pair = cookies.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`)); return pair ? decodeURIComponent(pair.slice(name.length + 1)) : ""; }
function getSessionToken(value: string) { const match = String(value || "").match(/^session\.([0-9a-f-]{36})$/i); return match ? match[1] : ""; }
function newSessionCookiePayload(body: string, sessionId: string, created: boolean) { if (!created) return body; try { return JSON.stringify({ ...JSON.parse(body), sessionToken: `session.${sessionId}` }); } catch { return body; } }
function normalizeAppsScriptBase(value: string) { return String(value || "").trim().replace(/\/exec\/?$/i, "").replace(/\/+$/, ""); }
function configuredOrigins(env: Env) {
  return [env.PLANNER_ORIGIN, env.PLANNER_ORIGINS, "https://hope-caleb.site", ...LOCAL_DEVELOPMENT_ORIGINS]
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}
function defaultOrigin(env: Env) { return configuredOrigins(env)[0] || "https://hope-caleb.site"; }
function getAllowedOrigin(requestOrigin: string, env: Env) {
  const origins = configuredOrigins(env);
  return requestOrigin ? (origins.includes(requestOrigin) ? requestOrigin : "") : defaultOrigin(env);
}
function cors(origin: string) { return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Access-Control-Allow-Credentials": "true", "Vary": "Origin" }; }
function jsonResponse(payload: unknown, origin: string, status = 200) { return new Response(JSON.stringify(payload), { status, headers: { ...cors(origin), "Content-Type": "application/json" } }); }

async function proxyAmazonRegistry(env: Env, origin: string) {
  const registryUrl = normalizeAbsoluteUrl(env.AMAZON_REGISTRY_URL || DEFAULT_AMAZON_REGISTRY_URL);
  if (!registryUrl) return jsonResponse({ ok: false, error: "AMAZON_REGISTRY_URL is not configured in the worker." }, origin, 500);
  const upstream = await fetch(registryUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; HopeCalebWeddingSite/1.0)", "Accept-Language": "en-US,en;q=0.9" } });
  const html = await upstream.text();
  if (!upstream.ok) return jsonResponse({ ok: false, error: `Amazon registry upstream returned ${upstream.status}.`, upstreamStatus: upstream.status, upstreamSnippet: html.slice(0, 200) }, origin, upstream.status);
  const rewrittenHtml = html.replace(/<base\b[^>]*>/gi, "").replace(/(<head[^>]*>)/i, `$1<base href="${registryUrl.endsWith("/") ? registryUrl : `${registryUrl}/`}">`).replace(/Content-Security-Policy/gi, "X-Original-Content-Security-Policy").replace(/X-Frame-Options/gi, "X-Original-X-Frame-Options");
  return new Response(rewrittenHtml, { status: 200, headers: { ...cors(origin), "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}

function normalizeAbsoluteUrl(value: string) { try { return new URL(String(value || "").trim()).toString(); } catch { return ""; } }
