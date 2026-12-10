(() => {
  "use strict";
  const storageKey = "hopeCalebDancePreviewV1";
  const dances = [
    { id: "cupid", name: "Cupid Shuffle", note: "Find your feet. Follow along." },
    { id: "cha-cha", name: "Cha Cha Slide", note: "A little slide, a lot of fun." },
    { id: "wobble", name: "Wobble", note: "Bring your whole table." },
    { id: "electric", name: "Electric Slide", note: "An old favorite for everyone." },
    { id: "waltz", name: "Waltz", note: "Take a turn with a partner." },
    { id: "salsa", name: "Salsa", note: "A little rhythm, a little adventure." }
  ];
  const statuses = ["requested", "up next", "played", "passed"];
  let state = { dances: [], songs: [] };
  let storageAvailable = true;
  const status = document.querySelector("#dance-status");
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const normalize = (value) => value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  function spotifyTrack(value) {
    if (!value) return "";
    try {
      const url = new URL(value);
      const match = url.pathname.match(/^\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})\/?$/);
      return url.protocol === "https:" && url.hostname === "open.spotify.com" && match ? `https://open.spotify.com/track/${match[1]}` : "";
    } catch { return ""; }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (saved && Array.isArray(saved.dances) && Array.isArray(saved.songs)) {
      state.dances = saved.dances.filter((id) => dances.some((dance) => dance.id === id));
      state.songs = saved.songs.filter((song) => typeof song.id === "string" && typeof song.title === "string" && typeof song.artist === "string")
        .slice(0, 100).map((song) => ({ id: song.id, title: song.title.slice(0, 100), artist: song.artist.slice(0, 100), spotify: spotifyTrack(song.spotify), voted: Boolean(song.voted), status: statuses.includes(song.status) ? song.status : "requested", created: Number(song.created) || 0 }));
    }
  } catch { storageAvailable = false; }
  function announce(message) {
    status.textContent = message + (!storageAvailable ? " Browser storage is unavailable; changes last only until you leave this page." : "");
  }
  function save(message) {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { storageAvailable = false; }
    render();
    announce(message);
  }
  function sortedSongs() {
    return [...state.songs].sort(document.querySelector("#song-sort").value === "recent"
      ? (a, b) => b.created - a.created
      : (a, b) => Number(b.voted) - Number(a.voted) || a.created - b.created);
  }
  function songInfo(song) {
    return `<div class="dance-song-info"><h4>${escape(song.title)}</h4><p>${escape(song.artist)} · ${escape(song.status)}</p>${song.spotify ? `<a href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a>` : ""}</div>`;
  }
  function render() {
    document.querySelector("#dance-options").innerHTML = dances.map((dance, index) => {
      const selected = state.dances.includes(dance.id);
      return `<button type="button" class="dance-card" data-dance="${dance.id}" aria-pressed="${selected}"><span class="dance-number">${String(index + 1).padStart(2, "0")} / ${index < 4 ? "LINE DANCE" : "PARTNER DANCE"}</span><strong>${dance.name}</strong><small>${dance.note}</small><span class="dance-vote">${selected ? "✓ I'm in · 1 local vote" : "+ I'd join this dance"}</span></button>`;
    }).join("");
    const songs = sortedSongs();
    document.querySelector("#song-list").innerHTML = songs.length ? songs.map((song) => `<article class="dance-song">${songInfo(song)}<button type="button" class="dance-song-vote" data-vote="${escape(song.id)}" aria-label="${song.voted ? "Remove vote for" : "Vote for"} ${escape(song.title)}" aria-pressed="${song.voted}">${song.voted ? "✓ 1 vote" : "+ Vote"}</button></article>`).join("") : '<div class="dance-empty"><strong>Your soundtrack starts here.</strong><br>Add a song you would love to dance to.</div>';
    document.querySelector("#dj-summary").textContent = `Local preview: ${state.dances.length} dance preferences · ${state.songs.length} song requests · ${state.songs.filter((song) => song.voted).length} song votes`;
    document.querySelector("#dj-requests").innerHTML = songs.map((song) => `<div class="dance-song">${songInfo(song)}<label>Status for ${escape(song.title)}<select data-song-status="${escape(song.id)}">${statuses.map((value) => `<option value="${value}" ${song.status === value ? "selected" : ""}>${value}</option>`).join("")}</select></label></div>`).join("");
  }
  function restoreFocus(attribute, id) {
    const button = [...document.querySelectorAll(`[${attribute}]`)].find((item) => item.getAttribute(attribute) === id);
    button?.focus({ preventScroll: true });
  }
  document.querySelector("#dance-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-dance]");
    if (!button) return;
    const id = button.dataset.dance;
    state.dances = state.dances.includes(id) ? state.dances.filter((value) => value !== id) : [...state.dances, id];
    save("Dance preference updated in this preview.");
    restoreFocus("data-dance", id);
  });
  document.querySelector("#song-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-vote]");
    if (!button) return;
    const song = state.songs.find((item) => item.id === button.dataset.vote);
    if (!song) return;
    song.voted = !song.voted;
    save("Song vote updated in this preview.");
    restoreFocus("data-vote", song.id);
  });
  document.querySelector("#request").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = form.elements.title.value.trim();
    const artist = form.elements.artist.value.trim();
    const rawSpotify = form.elements.spotify.value.trim();
    const spotify = spotifyTrack(rawSpotify);
    if (!title || !artist) { announce("Please enter both the song title and artist."); return; }
    if (rawSpotify && !spotify) { announce("Please use a Spotify song link, such as https://open.spotify.com/track/ followed by the track ID."); form.elements.spotify.focus(); return; }
    const existing = state.songs.find((song) => (normalize(song.title) === normalize(title) && normalize(song.artist) === normalize(artist)) || (spotify && song.spotify === spotify));
    if (existing) {
      existing.voted = true;
      if (!existing.spotify) existing.spotify = spotify;
      save("That song is already requested. Your vote is included once.");
    } else {
      if (state.songs.length >= 100) { announce("This preview has reached its 100-song limit."); return; }
      state.songs.push({ id: crypto.randomUUID(), title, artist, spotify, voted: true, status: "requested", created: Date.now() });
      save("Your request is saved in this browser's preview.");
    }
    form.reset();
  });
  document.querySelector("#song-sort").addEventListener("change", render);
  document.querySelector("#dj-toggle").addEventListener("click", (event) => {
    const panel = document.querySelector("#dj-panel");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) panel.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  });
  document.querySelector("#dj-requests").addEventListener("change", (event) => {
    const id = event.target.dataset.songStatus;
    const song = state.songs.find((item) => item.id === id);
    if (!song || !statuses.includes(event.target.value)) return;
    song.status = event.target.value;
    save("Request status updated in this preview.");
    restoreFocus("data-song-status", id);
  });
  document.querySelector("#export-requests").addEventListener("click", () => {
    const cell = (value) => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Song", "Artist", "Local votes", "Status", "Spotify"], ...sortedSongs().map((song) => [song.title, song.artist, Number(song.voted), song.status, song.spotify])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "hope-caleb-dance-preview.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  render();
  if (!storageAvailable) announce("Preview ready.");
})();
