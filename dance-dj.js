(() => {
  "use strict";
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const styles = { uncategorized: "Not categorized", line: "Line Dance", slow: "Slow Dance", salsa: "Salsa", waltz: "Waltz", swing: "Swing", "two-step": "Two-step", bachata: "Bachata", party: "Party Favorites", other: "Other" };
  const categoryOf = (value) => Object.hasOwn(styles, value) ? value : "uncategorized";
  const songStyles = (song) => [...new Set((Array.isArray(song.categories) ? song.categories : [song.category]).map(categoryOf))].filter((style) => style !== "uncategorized");
  function songInfo(song) {
    return `${song.image ? `<a class="dance-song-art" href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escape(song.title)} in Spotify"><img src="${escape(song.image)}" alt="Album artwork for ${escape(song.title)}" width="48" height="48" loading="lazy"></a>` : '<span class="dance-song-art dance-song-art--empty" aria-hidden="true">â™ª</span>'}<div class="dance-song-info">${priorityBadge(song)}<h4>${escape(song.title)}</h4><p>${escape(song.artist)} Â· ${escape(song.status)}</p>${songStyles(song).length > 1 ? `<p class="dance-fine">Queued for ${songStyles(song).map((style) => styles[style]).join(", ")}</p>` : ""}${song.spotify ? `<a href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer">Open in Spotify â†—</a>` : ""}<p class="dance-song-style">${songStyles(song).map((style) => styles[style]).join(" Â· ") || "Not categorized"}</p></div>`;
  }
  function priorityBadge(song) {
    const label = { 3: "Couple request", 2: "Parents request", 1: "Wedding party request" }[song.priority];
    return label ? `<span class="dance-priority">${label}</span>` : "";
  }
  let state = { songs: [], queue: [], voters: [] };
  let enabled = false;
  let busy = false;
  let revision = 0;
  const status = document.querySelector("#dj-status");
  document.querySelector(".section-nav")?.prepend(document.querySelector("#dance-page-title"));
  function sortedSongs() {
    return [...state.songs].sort((a, b) => b.priority - a.priority || b.votes - a.votes || a.created - b.created);
  }
  function token() { try { return localStorage.getItem("hope-caleb-dashboard-session-token") || ""; } catch { return ""; } }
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
    return `<article class="dance-song dance-dj-song${song.priority ? " dance-song--priority" : ""}">${songInfo(song)}<span class="dance-dj-votes">${song.votes || 0} ${(song.votes || 0) === 1 ? "vote" : "votes"}</span><div class="dance-dj-actions">${actions}</div><details class="dance-dj-voters"><summary>Who voted (${voters.length})</summary><ul>${voters.map((vote) => `<li>${escape(vote.firstName)} ${escape(vote.lastName)}</li>`).join("")}</ul></details></article>`;
  }
  function render() {
    document.querySelector("#dj-sign-in").hidden = enabled;
    document.querySelector("#dj-connect").hidden = enabled;
    document.querySelector("#dj-connect").disabled = busy;
    document.querySelector("#dj-refresh").disabled = busy;
    document.querySelector("#export-requests").hidden = !enabled;
    document.querySelector("#dj-summary").textContent = enabled ? `${state.songs.length} shared song requests · ${state.songs.reduce((n, song) => n + song.votes, 0)} votes` : "";
    const queue = state.queue.map((id) => state.songs.find((song) => song.id === id)).filter(Boolean);
    document.querySelector("#dj-queue").innerHTML = enabled ? `<h3>Upcoming order</h3>${queue.map((song, index) => row(song, index, true)).join("") || "<p>Add a request below to set the next song.</p>"}` : "";
    document.querySelector("#dj-requests").innerHTML = enabled ? `<h3>Song requests</h3>${sortedSongs().map((song, index) => row(song, index, false)).join("") || "<p>No song requests yet.</p>"}` : "";
  }
  function clearAccess() {
    enabled = false;
    state = { songs: [], queue: [], voters: [] };
  }
  async function load(quiet = false) {
    if (busy) return;
    const current = ++revision;
    if (!quiet) status.textContent = "Checking DJ access…";
    busy = true; render();
    try {
      const body = await api("/dance-dj-state");
      if (current !== revision) return;
      state = { songs: body.songs, queue: body.queue || [], voters: body.voters || [] };
      enabled = true;
      if (!quiet) status.textContent = "DJ controls ready. Choose and order the upcoming songs below.";
    } catch (error) {
      if (current !== revision) return;
      if (error.status === 403) clearAccess();
      if (!quiet || error.status === 403) status.textContent = error.message;
    } finally { busy = false; render(); }
  }
  document.querySelector("#dj-connect").addEventListener("click", () => load());
  document.querySelector("#dj-refresh").addEventListener("click", () => load());
  document.querySelector("#dj-panel").addEventListener("click", async (event) => {
    const action = event.target.closest("[data-dj-action]");
    if (!action || busy || !enabled) return;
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
      status.textContent = "Dashboard sign-in changed. Enable DJ controls again to continue.";
    }
  });
  render();
  if (token()) load();
  setInterval(() => { if (enabled && document.visibilityState !== "hidden") load(true); }, 15000);
  document.querySelector("#export-requests").addEventListener("click", () => {
    const cell = (value) => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Song", "Artist", "Dance style", "Votes", "Status", "Spotify"], ...sortedSongs().map((song) => [song.title, song.artist, songStyles(song).map((style) => styles[style]).join("; ") || styles.uncategorized, song.votes || 0, song.status, song.spotify])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "hope-caleb-dance-requests.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

})();
