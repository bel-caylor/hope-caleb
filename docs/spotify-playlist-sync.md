# Reception playlist sync

Approved DJs use **Sync Spotify playlist** at https://hope-caleb.site/dance-dj.html.
This reads metadata only from the configured reception playlist; it never modifies Spotify.

New songs appear in the Wedding Guide without rebuilding the static playlist snapshot.
The import preserves votes, queue positions, played status, and existing category edits.
It adds songs; it does not remove website songs when they disappear from Spotify.
Unavailable tracks, episodes and local files are skipped. Repeating a partial or completed sync is safe.

Known recordings use the saved catalog's categories. New recordings from known artists get tentative music groups; dance styles require DJ review. Unrecognized artists appear under Needs DJ review. Use Edit styles to set both music groups and dance styles.

If Spotify requires user authorization, a **Connect Spotify for playlist access** button appears after the failed sync. Before connecting, the Spotify app administrator must register this exact redirect URI in the Spotify Developer Dashboard:

`https://hope-caleb.site/dance-dj.html`

The Spotify account must be permitted to use the app and read the playlist. The connection requests only playlist read scopes. Google DJ sign-in is still required independently. The server stores the refresh token in PLANNER_SESSIONS KV; it is never returned to the browser. A SPOTIFY_REFRESH_TOKEN Worker secret is also supported as a fallback. Spotify client ID and secret use the existing Worker configuration.

Apply `wedding-planner-proxy/dance-sync-schema.sql` to D1 before deploying the updated Worker. No Apps Script changes are needed.
