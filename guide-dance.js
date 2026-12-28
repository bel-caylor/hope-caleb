(() => {
  "use strict";
  const accordion = document.querySelector("#dance-floor");
  const list = document.querySelector("#guide-song-list");
  const status = document.querySelector("#guide-dance-status");
  const form = document.querySelector("#guide-dance-name");
  const signInDialog = document.querySelector("#guide-dance-sign-in-dialog");
  const signInButton = document.querySelector("#guide-dance-sign-in");
  const search = document.querySelector("#guide-song-search");
  const style = document.querySelector("#guide-song-style");
  const sort = document.querySelector("#guide-song-sort");
  const playlist = globalThis.receptionPlaylist;
  const labels = { line: "Line Dance", slow: "Slow Dance", salsa: "Salsa", waltz: "Waltz", swing: "Swing", "two-step": "Two-step", bachata: "Bachata", party: "Party Favorites", other: "Other" };
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const normalize = value => String(value).normalize("NFKC").toLocaleLowerCase().trim();
  let songs = [], loaded = false, busy = false, revision = 0;
  let identity = getSavedRsvpLookupNames();
  let pendingSong = null;
  for (const [value, label] of Object.entries(labels)) style.add(new Option(label, value));
  function syncIdentity() {
    const next = getSavedRsvpLookupNames();
    if (JSON.stringify(next) !== JSON.stringify(identity)) {
      identity = next;
      revision++;
      loaded = false;
      songs = [];
    }
    if (!form.contains(document.activeElement)) {
      for (const key of ["firstName", "lastName"]) form.elements[key].value = identity[key] || "";
    }
    document.querySelector("#guide-dance-voter").textContent = identity.firstName && identity.lastName
      ? `Voting as ${identity.firstName} ${identity.lastName}.` : "";
    signInButton.textContent = identity.firstName && identity.lastName ? "Change voting name" : "Sign in to vote";
  }
  function openSignIn() {
    syncIdentity();
    if (!signInDialog.open) signInDialog.showModal();
    form.elements.firstName.focus();
  }
  signInButton.addEventListener("click", openSignIn);
  document.querySelector("#guide-dance-sign-in-close").addEventListener("click", () => signInDialog.close());
  signInDialog.addEventListener("close", () => { pendingSong = null; });
  function render() {
    const query = normalize(search.value);
    const visible = songs.filter(song => (!query || normalize(`${song.title} ${song.artist}`).includes(query)) && (style.value === "all" || song.styles.includes(style.value)));
    visible.sort(sort.value === "votes" ? (a, b) => b.votes - a.votes || a.position - b.position : sort.value === "title" ? (a, b) => a.title.localeCompare(b.title) : (a, b) => a.position - b.position);
    document.querySelector("#guide-song-count").textContent = loaded ? `${visible.length} of ${songs.length} songs` : "";
    list.innerHTML = visible.map(song => `<article class="dance-song"><div class="dance-song-info"><h4>${escape(song.title)}</h4><p>${escape(song.artist)}</p><p>${escape(song.styles.map(value => labels[value]).filter(Boolean).join(" / "))}</p><a href="https://open.spotify.com/track/${escape(song.spotifyIds[0])}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a></div><button type="button" class="dance-song-vote" data-guide-vote="${escape(song.id)}" aria-label="${song.voted ? "Remove vote for" : "Vote for"} ${escape(song.title)} by ${escape(song.artist)}" aria-pressed="${Boolean(song.voted)}" ${busy ? "disabled" : ""}>${song.voted ? "✓" : "+"} ${song.votes} ${song.votes === 1 ? "vote" : "votes"}</button></article>`).join("") || (loaded ? '<p>No songs match. Try another title, artist, or dance style.</p>' : "");
  }
  function apply(body) {
    // Keep only saved bride-playlist entries, using the server song IDs for votes.
    songs = body.songs.flatMap(song => {
      const entry = playlist.match(song);
      return entry ? [{ ...entry, id: song.id, votes: Number(song.votes) || 0, voted: Boolean(song.voted), styles: entry.styles || [] }] : [];
    });
    loaded = true;
  }
  async function api(path, payload, who) {
    const response = await fetch("https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev" + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, ...who }), signal: AbortSignal.timeout(25000)
    });
    const body = await response.json();
    if (!response.ok || !body.ok || !Array.isArray(body.songs)) throw new Error(body.error || "Unable to load or save votes. Please try again.");
    return body;
  }
  async function update(songId) {
    if (busy) return;
    syncIdentity();
    if (songId && (!identity.firstName || !identity.lastName)) {
      pendingSong = songId;
      status.textContent = "Sign in to save your vote.";
      openSignIn();
      return;
    }
    const song = songs.find(item => item.id === songId);
    if (songId && !song) { status.textContent = "Refresh the list before voting again."; return; }
    const currentRevision = revision;
    busy = true;
    render();
    status.textContent = song ? "Saving your vote…" : "Loading song votes…";
    try {
      const body = await api(song ? "/dance-vote" : "/dance-state", song ? { songId, active: !song.voted } : {}, { ...identity });
      syncIdentity();
      if (currentRevision !== revision) return;
      apply(body);
      status.textContent = song ? (song.voted ? "Your vote was removed." : "Your vote is saved.") : "Votes are up to date.";
    } catch (error) {
      status.textContent = error.message + " Use Refresh votes to try again.";
    } finally {
      busy = false;
      render();
      if (songId) [...list.querySelectorAll("[data-guide-vote]")].find(button => button.dataset.guideVote === songId)?.focus({ preventScroll: true });
      if (currentRevision !== revision && accordion.open) update();
    }
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const name = readGuestNameFields(form);
    if (!name.firstName || !name.lastName) return;
    const requestedSong = pendingSong;
    pendingSong = null;
    signInDialog.close();
    useGuestNames(name.firstName, name.lastName);
    syncIdentity();
    await update();
    if (requestedSong && loaded) {
      const id = requestedSong;
      // A vote initiated before entering a name should never remove an existing vote.
      if (songs.some(song => song.id === id && !song.voted)) await update(id);
    }
  });
  list.addEventListener("click", event => {
    const button = event.target.closest("[data-guide-vote]");
    if (button) update(button.dataset.guideVote);
  });
  search.addEventListener("input", render);
  style.addEventListener("change", render);
  sort.addEventListener("change", render);
  document.querySelector("#guide-dance-refresh").addEventListener("click", () => update());
  accordion.addEventListener("toggle", () => { if (accordion.open) update(); });
  setInterval(() => { if (accordion.open && !document.hidden && !accordion.closest('[hidden]')) update(); }, 15000);
  window.addEventListener("online", () => { if (accordion.open) update(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && accordion.open) update(); });
  function openFromHash() {
    if (location.hash === "#dance-floor") {
      globalThis.selectChallengeTab?.("dance-floor");
      accordion.open = true;
    }
  }
  syncIdentity();
  openFromHash();
  window.addEventListener("hashchange", openFromHash);
})();
