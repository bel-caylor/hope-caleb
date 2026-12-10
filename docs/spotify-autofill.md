# Spotify song autofill

The Dance Floor song picker searches Spotify through the Cloudflare Worker's `/spotify-search?q=...` endpoint. Results include album art, title, artist, Request and Preview controls. Preview loads Spotify's embedded track player only when selected; actual playback depends on Spotify and the browser. Requests and votes still use browser-local storage, not a shared DJ queue. Selecting an existing request counts the browser's vote once. Album art is saved with requests; older Spotify requests fetch their artwork when the page opens.

The fallback form looks up pasted `https://open.spotify.com/track/...` links through `/spotify-track?id=...`. No guest sign-in is required. Both endpoints use Spotify's Client Credentials flow; credentials never reach the browser. Short `spotify.link` links must first be opened and copied as full track URLs. Search returns up to eight results and caches each query for five minutes per Worker instance.

## One-time account setup

1. Sign into https://developer.spotify.com/dashboard with a Premium account and create an app using the Web API. The account holder must review and accept Spotify's developer terms.
2. Add the app credentials privately to the existing Cloudflare Worker as secrets named `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. Use the Cloudflare dashboard's Worker settings, or run these commands from `wedding-planner-proxy` and paste each value at its prompt:

   ```powershell
   npx wrangler secret put SPOTIFY_CLIENT_ID
   npx wrangler secret put SPOTIFY_CLIENT_SECRET
   ```

3. Deploy the Worker from `wedding-planner-proxy` with `npm run deploy`. This lookup does not use Apps Script and does not require an Apps Script deployment or URL change.
4. Paste a full track link into the Dance Floor request form. Confirm both fields fill in; also test an invalid link and manual song entry.

Without credentials the endpoint returns `SPOTIFY_NOT_CONFIGURED` and the form explains that manual entry is still available. Both autofilled fields stay editable. In-flight lookups cannot replace a new link's result or manual edits. Repeated metadata lookups are cached for an hour in each Worker instance; access tokens are reused until shortly before expiration. Spotify API access remains subject to the app's current account eligibility and access tier.

## Dance styles

Guests can select Line Dance, Slow Dance, Salsa, Waltz, Swing, Two-step, Bachata, Party Favorites or Other when requesting a song. Existing requests default to Not categorized. The list can be filtered by style, categories can be corrected on each saved request, and CSV exports include the style. Categories are guest-selected rather than inferred from Spotify.
