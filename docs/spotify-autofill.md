# Spotify song autofill

The Dance Floor form looks up pasted `https://open.spotify.com/track/...` links through the Cloudflare Worker's `/spotify-track?id=...` endpoint. No guest sign-in is required. It uses Spotify's Client Credentials flow and the track metadata API; credentials never reach the browser. Short `spotify.link` links must first be opened and copied as full track URLs.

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
