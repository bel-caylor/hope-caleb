# Dance Floor and Spotify

## Bride's reception must-plays

`dance-playlist.js` is the saved December 15, 2026 snapshot of “Wedding - Reception Must Plays” (Spotify playlist `5Ha9fcFDrgec9aDVFg0AVT`). Its 79 entries represent 76 unique title/artist pairs. Alternate Spotify recordings are retained as aliases. Guest voting defaults to this list, with separate additional-request and all-song views. Playlist order is available as a sort option. Must-play badges are independent of votes and the DJ queue.

Durable membership lives in D1 `dance_playlists` and `dance_playlist_songs`; song metadata, additive dance styles, votes and the DJ queue use their existing tables. The static snapshot supplies membership labels to the browser without changing the existing Worker endpoints. Keep the snapshot and database in sync by regenerating and applying the import whenever the snapshot changes. This is a reviewed snapshot, not automatic Spotify synchronization. No tempo or meter values have been measured or inferred as verified facts. Dance styles are suggested uses; uncertain recordings have DJ review notes. Merengue remains under Party Favorites/Other because there is no Merengue selector.

Run `node scripts/import-reception-playlist.cjs` from the repository root to generate `.tmp-reception-import.sql`. Review it, then apply from `wedding-planner-proxy` using `npx wrangler d1 execute hope-caleb-dance --remote --file ../.tmp-reception-import.sql`. This data import creates missing songs and playlist membership without creating votes, changing existing identities, or resetting played/queue state. It may be rerun safely. It does not remove songs or styles on later imports; review removals separately. The import owner is a clearly labeled synthetic playlist record, not a guest impersonation. No Apps Script or Worker deployment is needed for this data/static-site update.

Run `node scripts/check-reception-playlist.cjs` for import preservation/idempotency checks, alongside the existing dance voting and Spotify browser-flow checks.

The guest page starts with a dance style, shows shared requests to vote on, then Spotify suggestions, then custom search and manual/link entry at the bottom. Bachata is intentionally omitted from the style selector. Spotify suggestions have cover art, request and preview controls. Playback uses Spotify's player and does not control the DJ's music software.

## Shared named voting

The Worker stores guests, songs, styles, requests, votes and upcoming order in Cloudflare D1 (`DANCE_DB`, database `hope-caleb-dance`). `dance-schema.sql` initializes the tables idempotently. No Apps Script deployment is needed for these endpoints.

- `POST /dance-state`: public song totals, current name's vote flags and upcoming order.
- `POST /dance-request`: adds the song to a style and records the requester's vote.
- `POST /dance-vote`: explicitly adds or withdraws a vote.
- `POST /dance-dj-state`: approved Google session required; includes private voter names.
- `POST /dance-dj-action`: approved Google session required; enqueue, move earlier/later, remove, or mark played.

First/last names come from URL parameters or the page's name form. NFKC normalization, case, repeated spaces and apostrophe variants are normalized to one identity. A database primary key on `(guest_id, song_id)` guarantees at most one active vote per name per song across tabs, devices and styles. Withdraw/revote updates the same record. Old local preview votes are not silently assigned to a guest. Polling refreshes totals and upcoming order every 15 seconds.

This is name-based deduplication, not verified authentication: guests could use another person's name or a different spelling, and two guests with exactly the same name would share an identity. Individual invitation tokens would be needed for stronger identity protection.

## Request highlights

The server matches the exact guest member in the existing private RSVP snapshot. It uses organizer-controlled Type values: Bride/Groom/Couple, Parents, Wedding Party. Household members do not inherit another member's role. A role provided in a URL or payload is ignored. Highlight badges use the highest role among the people who requested a song; a regular vote alone does not create a priority request. Public responses contain badges, never voter names.

## DJ queue

`DANCE_DJ_EMAILS` is the comma-separated allowlist. Currently only `belinda.caylor@gmail.com` is approved, as requested. Sign into `dashboard.html` on the same origin, return to Dance Floor, open DJ view, and select Enable DJ controls. The existing dashboard session is validated on every protected request. DJ controls display private voter names and manage upcoming order without changing vote totals or playing audio. Public guests see the ordered upcoming list. Sign-out in another dashboard tab clears the private DJ view.

## Spotify setup and suggestions

The Worker uses Spotify Client Credentials, keeping `SPOTIFY_CLIENT_SECRET` in Cloudflare Secrets and `SPOTIFY_CLIENT_ID` in Wrangler configuration. Guests do not sign into Spotify.

- `/spotify-search?q=...` returns up to eight results; queries are cached for five minutes per Worker instance.
- `/spotify-track?id=...` resolves pasted full track links and caches track metadata for an hour. Short spotify.link URLs must first be expanded to full track URLs.
- `/spotify-dance-picks?style=...` returns ten curated suggestions. Complete lists are cached in Worker KV for 24 hours.

Waltz and Swing use snapshots of the first ten exact track IDs in the user-supplied playlists, with source links. They do not automatically sync later playlist edits. Other styles use editable starter title/artist pairs in `src/dance-picks.ts`. Increment the endpoint's cache version when changing lists. These are curated picks, not Spotify chart rankings.

## Validation

Run `node scripts/check-dance-votes.cjs` for actual SQLite/server tests and `node scripts/check-spotify-autofill.cjs` for Spotify and browser-flow checks. `scripts/check-live-dance-votes.ps1` performs a production smoke test with synthetic records and scoped cleanup in its finally block. Build the public site with `npm run build:public`; Worker-only changes deploy from `wedding-planner-proxy` using `npm run deploy`.
