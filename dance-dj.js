(() => {
  "use strict";
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  function trackId(song) {
    const match = /^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]{22})\/?$/.exec(song.spotify || "");
    return match ? match[1] : "";
  }
  function songInfo(song) {
    const image = song.image || playlistEntry(song)?.image || "";
    return `${image ? `<span class="dance-song-art"><img src="${escape(image)}" alt="Album artwork for ${escape(song.title)}" width="56" height="56" loading="lazy"></span>` : '<span class="dance-song-art dance-song-art--empty" aria-hidden="true">&#9834;</span>'}<div class="dance-song-info">${priorityBadge(song)}<h4>${escape(song.title)}</h4><p>${escape(song.artist)} / ${escape(song.status)}</p><p>${escape((song.categories || []).map((style) => styles[style] || style).join(" / ") || "Not categorized")}</p>${playlistEntry(song)?.review ? `<p class="dance-fine">DJ review: ${escape(playlistEntry(song).review)}</p>` : ""}${trackId(song) ? `<button type="button" class="dance-preview-button" data-dj-preview="${escape(song.id)}" aria-label="Preview ${escape(song.title)}">Preview</button>` : ""}</div>`;
  }
  const playlistEntry = (song) => globalThis.receptionPlaylist?.match(song);
  function priorityBadge(song) {
    if (playlistEntry(song)) return '<span class="dance-priority">Bride’s must-play</span>';
    const label = { 3: "Couple request", 2: "Parents request", 1: "Wedding party request" }[song.priority];
    return label ? `<span class="dance-priority">${label}</span>` : "";
  }
  const player = document.querySelector("#spotify-player");
  let previewTrigger = null;
  document.querySelector("#spotify-player-close").addEventListener("click", () => player.close());
  player.addEventListener("close", () => {
    document.querySelector("#spotify-player-frame").replaceChildren();
    previewTrigger?.focus({ preventScroll: true });
    previewTrigger = null;
  });
  let state = { songs: [], queue: [], voters: [] };
  let enabled = false;
  let busy = false;
  let revision = 0;
  const styles = { line: "Line Dance", slow: "Slow Dance", salsa: "Salsa", waltz: "Waltz", swing: "Swing", "two-step": "Two-step", bachata: "Bachata", party: "Party Favorites", other: "Other" };
  const editor = document.querySelector("#dj-style-editor");
  let editingSong = null;
  let styleTrigger = null;
  document.querySelector("#dj-style-cancel").addEventListener("click", () => editor.close());
  editor.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
  editor.addEventListener("close", () => { editingSong = null; styleTrigger?.focus({ preventScroll: true }); styleTrigger = null; });
  document.querySelector("#dj-style-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !enabled || !editingSong) return;
    const songId = editingSong.id;
    const selected = [...document.querySelectorAll('#dj-style-options input:checked')].map((input) => input.value);
    const current = ++revision;
    busy = true;
    document.querySelector("#dj-style-save").disabled = true;
    document.querySelector("#dj-style-cancel").disabled = true;
    document.querySelector("#dj-style-status").textContent = "Saving styles…";
    try {
      const body = await api("/dance-dj-styles", { songId, styles: selected });
      if (current !== revision) return;
      state = { songs: body.songs, queue: body.queue || [], voters: body.voters || [] };
      status.textContent = "Dance styles saved for everyone.";
      editor.close();
    } catch (error) {
      if (current !== revision) return;
      document.querySelector("#dj-style-status").textContent = error.message;
      if (error.status === 403) { clearAccess(); status.textContent = error.message; }
    } finally {
      busy = false;
      document.querySelector("#dj-style-save").disabled = false;
      document.querySelector("#dj-style-cancel").disabled = false;
      render();
    }
  });
  const syncStatus = document.querySelector("#dj-sync-status");
  const status = document.querySelector("#dj-status");
  document.querySelector(".section-nav")?.prepend(document.querySelector("#dance-page-title"));
  function sortedSongs() {
    return [...state.songs].sort((a, b) => Number(Boolean(playlistEntry(b))) - Number(Boolean(playlistEntry(a))) || b.priority - a.priority || b.votes - a.votes || a.created - b.created);
  }
  // DJ sign-in stays separate from planner credentials and permissions.
  let djCredential = "";
  function token() { try { return djCredential || sessionStorage.getItem("hope-caleb-dj-credential") || localStorage.getItem("hope-caleb-dashboard-session-token") || ""; } catch { return djCredential; } }
  globalThis.initializeDjSignIn = () => {
    const clientId = document.querySelector('meta[name="google-client-id"]')?.content;
    if (!clientId || clientId.startsWith("<?")) {
      status.textContent = "DJ sign-in is not configured. Please contact the couple.";
      return;
    }
    google.accounts.id.initialize({
      client_id: clientId,
      auto_select: false,
      callback: async (response) => {
        if (!response.credential) return;
        ++revision;
        clearAccess();
        djCredential = response.credential;
        try { sessionStorage.setItem("hope-caleb-dj-credential", djCredential); } catch {}
        await load();
      }
    });
    google.accounts.id.renderButton(document.querySelector("#dj-google-sign-in"), { theme: "outline", size: "large" });
  };
  async function api(path, data = {}) {
    const response = await fetch("https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev" + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, authToken: token() }), signal: AbortSignal.timeout(25000)
    });
    const body = await response.json();
    if (!response.ok || !body.ok || !Array.isArray(body.songs)) {
      const error = new Error(body.error || "Unable to load or save DJ requests. Please try again.");
      error.status = response.status;
      throw error;
    }
    return body;
  }
  function button(song, action, label, disabled = false) {
    return `<button type="button" data-dj-action="${action}" data-song-id="${escape(song.id)}" ${busy || disabled ? "disabled" : ""}>${label}</button>`;
  }
  function row(song, index, queued) {
    const voters = state.voters.filter((vote) => vote.songId === song.id);
    const actions = queued
      ? button(song, "up", "Earlier", index === 0) + button(song, "down", "Later", index === state.queue.length - 1) + button(song, "played", "Mark played") + button(song, "remove", "Remove from queue")
      : button(song, "enqueue", state.queue.includes(song.id) ? "Already queued" : "Add to upcoming", state.queue.includes(song.id));
    return `<article class="dance-song dance-dj-song${song.priority ? " dance-song--priority" : ""}">${songInfo(song)}<span class="dance-dj-votes">${song.votes || 0} ${(song.votes || 0) === 1 ? "vote" : "votes"}</span><div class="dance-dj-actions">${actions}${button(song, "styles", "Edit styles")}</div><details class="dance-dj-voters"><summary>Who voted (${voters.length})</summary><ul>${voters.map((vote) => `<li>${escape(vote.firstName)} ${escape(vote.lastName)}</li>`).join("")}</ul></details></article>`;
  }
  function render() {
    document.querySelector("#dj-sign-in").hidden = enabled;
    document.querySelector("#dj-connect").hidden = enabled;
    document.querySelector("#dj-connect").disabled = busy;
    document.querySelector("#dj-refresh").disabled = busy;
    document.querySelector("#export-requests").hidden = !enabled;
    document.querySelector("#dj-summary").textContent = enabled ? `${state.songs.length} shared song requests / ${state.songs.reduce((n, song) => n + song.votes, 0)} votes` : "";
    const queue = state.queue.map((id) => state.songs.find((song) => song.id === id)).filter(Boolean);
    document.querySelector("#dj-queue").innerHTML = enabled ? `<h3>Upcoming order</h3>${queue.map((song, index) => row(song, index, true)).join("") || "<p>Add a request below to set the next song.</p>"}` : "";
    document.querySelector("#dj-requests").innerHTML = enabled ? `<h3>Song requests</h3>${sortedSongs().map((song, index) => row(song, index, false)).join("") || "<p>No song requests yet.</p>"}` : "";
  }
  function clearAccess() {
    if (editingSong) editor.close();
    enabled = false;
    state = { songs: [], queue: [], voters: [] };
  }
  async function load(quiet = false) {
    if (busy || editingSong) return;
    const current = ++revision;
    if (!quiet) status.textContent = "Checking DJ access…";
    busy = true; render();
    try {
      const body = await api("/dance-dj-state");
      if (current !== revision) return;
      syncStatus.textContent = "Live updates connected. Checks every 15 seconds.";
      state = { songs: body.songs, queue: body.queue || [], voters: body.voters || [] };
      enabled = true;
      if (!quiet) status.textContent = "DJ controls ready. Choose and order the upcoming songs below.";
    } catch (error) {
      if (current !== revision) return;
      syncStatus.textContent = error.status === 403 ? "Live updates paused. Enable DJ controls to reconnect." : "Updates interrupted. Showing the last loaded songs; retrying automatically.";
      if (error.status === 403) clearAccess();
      if (!quiet || error.status === 403) status.textContent = error.status === 403 ? "Sign in here with an approved DJ Google account. If you just signed in, ask the couple to confirm DJ access for that email." : error.message;
    } finally { busy = false; render(); }
  }
  document.querySelector("#dj-connect").addEventListener("click", () => load());
  document.querySelector("#dj-refresh").addEventListener("click", () => load());
  document.querySelector("#dj-panel").addEventListener("click", async (event) => {
    const preview = event.target.closest("[data-dj-preview]");
    if (preview?.dataset.djPreview) {
      const song = state.songs.find((item) => item.id === preview.dataset.djPreview);
      if (song && trackId(song)) {
        const iframe = document.createElement("iframe");
        iframe.src = `https://open.spotify.com/embed/track/${trackId(song)}`;
        iframe.title = `Spotify player: ${song.title} by ${song.artist}`;
        iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
        document.querySelector("#spotify-player-frame").replaceChildren(iframe);
        document.querySelector("#spotify-player-title").textContent = `${song.title} by ${song.artist}`;
        previewTrigger = preview;
        player.showModal();
        globalThis.autoplaySpotifyPreview?.(player, document.querySelector("#spotify-player-frame"), trackId(song));
      }
      return;
    }
    const action = event.target.closest("[data-dj-action]");
    if (!action || busy || !enabled) return;
    if (action.dataset.djAction === "styles") {
      editingSong = state.songs.find((song) => song.id === action.dataset.songId);
      if (!editingSong) return;
      styleTrigger = action;
      document.querySelector("#dj-style-title").textContent = `Dance styles: ${editingSong.title}`;
      document.querySelector("#dj-style-options").innerHTML = Object.entries(styles).map(([value, label]) => `<label><input type="checkbox" value="${value}" ${(editingSong.categories || []).includes(value) ? "checked" : ""}> ${label}</label>`).join("");
      document.querySelector("#dj-style-status").textContent = "";
      editor.showModal();
      return;
    }
    const current = ++revision;
    busy = true; render(); status.textContent = "Saving upcoming order…";
    try {
      const body = await api("/dance-dj-action", { songId: action.dataset.songId, action: action.dataset.djAction });
      if (current !== revision) return;
      state = { songs: body.songs, queue: body.queue || [], voters: body.voters || [] };
      status.textContent = "Upcoming songs updated for everyone.";
    } catch (error) {
      if (current !== revision) return;
      if (error.status === 403) clearAccess();
      status.textContent = error.message;
    } finally { busy = false; render(); }
  });
  globalThis.addEventListener("storage", (event) => {
    if (event.key === "hope-caleb-dashboard-session-token") {
      ++revision; clearAccess(); render();
      status.textContent = "Sign-in changed. Enable DJ controls again to continue.";
    }
  });
  render();
  if (token()) load();
  document.addEventListener("visibilitychange", () => {
    if (enabled && document.visibilityState === "visible") load(true);
  });
  globalThis.addEventListener("online", () => { if (enabled) load(true); });
  setInterval(() => { if (enabled && document.visibilityState !== "hidden") load(true); }, 15000);
  document.querySelector("#export-requests").addEventListener("click", () => {
    const cell = (value) => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Song", "Artist", "Dance style", "Votes", "Status", "Spotify", "Must play", "DJ review"], ...sortedSongs().map((song) => [song.title, song.artist, (song.categories || []).join("; ") || "Not categorized", song.votes || 0, song.status, song.spotify, playlistEntry(song) ? "Yes" : "", playlistEntry(song)?.review || ""])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "hope-caleb-dance-requests.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

})();
