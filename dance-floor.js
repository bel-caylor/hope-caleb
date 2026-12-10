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
  const styles = { uncategorized: "Not categorized", line: "Line Dance", slow: "Slow Dance", salsa: "Salsa", waltz: "Waltz", swing: "Swing", "two-step": "Two-step", bachata: "Bachata", party: "Party Favorites", other: "Other" };
  const categoryOf = (value) => Object.hasOwn(styles, value) ? value : "uncategorized";
  const songStyles = (song) => [...new Set((Array.isArray(song.categories) ? song.categories : [song.category]).map(categoryOf))].filter((style) => style !== "uncategorized");
  const categoryOptions = (selected) => Object.entries(styles).map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`).join("");
  const categoryFilter = document.querySelector("#song-category-filter");
  const requestStyle = document.querySelector("#request-style");
  categoryFilter.innerHTML = '<option value="all">All dance styles</option>' + categoryOptions("");
  requestStyle.innerHTML = categoryOptions("uncategorized");
  let state = { dances: [], songs: [] };
  let storageAvailable = true;
  const status = document.querySelector("#dance-status");
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const normalize = (value) => value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const artwork = (value) => /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(value || "") ? value : "";
  function spotifyTrack(value) {
    if (!value) return "";
    try {
      const url = new URL(value);
      const match = url.pathname.match(/^\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})\/?$/);
      return url.protocol === "https:" && url.hostname === "open.spotify.com" && match ? `https://open.spotify.com/track/${match[1]}` : "";
    } catch { return ""; }
  }
  const requestForm = document.querySelector("#request");
  const spotifyInput = document.querySelector("#song-spotify");
  const lookupButton = document.querySelector("#spotify-lookup");
  const lookupStatus = document.querySelector("#spotify-status");
  let lookupTimer;
  let lookupController;
  let lookupRevision = 0;
  let lastAutofill = { title: "", artist: "" };
  let lookupArtwork = { spotify: "", image: "" };
  function cancelLookup() {
    clearTimeout(lookupTimer);
    lookupController?.abort();
    lookupRevision += 1;
    lookupButton.disabled = false;
    lookupButton.textContent = "Look up song";
    requestForm.removeAttribute("aria-busy");
  }
  async function lookupSong() {
    cancelLookup();
    const spotify = spotifyTrack(spotifyInput.value.trim());
    if (!spotify) {
      lookupStatus.textContent = "Please paste a full Spotify song link (open.spotify.com/track/…).";
      return;
    }
    const revision = lookupRevision;
    const fields = requestForm.elements;
    const original = { title: fields.title.value, artist: fields.artist.value };
    const controller = new AbortController();
    lookupController = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    lookupButton.disabled = true;
    lookupButton.textContent = "Looking up…";
    requestForm.setAttribute("aria-busy", "true");
    lookupStatus.textContent = "Getting the song title and artist from Spotify…";
    try {
      const response = await fetch(`https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/spotify-track?id=${spotify.split("/").pop()}`, { signal: controller.signal });
      const body = await response.json();
      if (revision !== lookupRevision) return;
      if (!response.ok || !body.ok) throw new Error(body.error || "Spotify couldn't load the song. Please enter the details manually.");
      if (typeof body.title !== "string" || !body.title.trim() || typeof body.artist !== "string" || !body.artist.trim()) throw new Error("Spotify didn't return the song details. Please enter them manually.");
      lookupArtwork = { spotify, image: artwork(body.image) };
      let filled = 0;
      for (const key of ["title", "artist"]) {
        // Don't replace existing manual details, including edits made during lookup.
        if (fields[key].value === original[key] && (!original[key].trim() || original[key] === lastAutofill[key])) {
          fields[key].value = body[key].slice(0, 100);
          lastAutofill[key] = fields[key].value;
          filled += 1;
        }
      }
      lookupStatus.textContent = filled ? "Song details filled in. Check them before adding your request." : `Spotify found ${body.title} by ${body.artist}. Your entered details were kept.`;
    } catch (error) {
      if (revision !== lookupRevision) return;
      lookupStatus.textContent = error.name === "AbortError" ? "Spotify took too long to respond. Try again or enter the details manually." : error.message || "Spotify lookup is unavailable. Please enter the details manually.";
    } finally {
      clearTimeout(timeout);
      if (revision === lookupRevision) {
        lookupButton.disabled = false;
        lookupButton.textContent = "Look up song";
        requestForm.removeAttribute("aria-busy");
      }
    }
  }
  spotifyInput.addEventListener("input", () => {
    cancelLookup();
    lookupStatus.textContent = "";
    if (spotifyTrack(spotifyInput.value.trim())) lookupTimer = setTimeout(lookupSong, 400);
  });
  lookupButton.addEventListener("click", lookupSong);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (saved && Array.isArray(saved.dances) && Array.isArray(saved.songs)) {
      state.dances = saved.dances.filter((id) => dances.some((dance) => dance.id === id));
      state.songs = saved.songs.filter((song) => typeof song.id === "string" && typeof song.title === "string" && typeof song.artist === "string")
        .slice(0, 100).map((song) => ({ id: song.id, title: song.title.slice(0, 100), artist: song.artist.slice(0, 100), spotify: spotifyTrack(song.spotify), image: artwork(song.image), category: categoryOf(song.category), categories: songStyles(song), voted: Boolean(song.voted), status: statuses.includes(song.status) ? song.status : "requested", created: Number(song.created) || 0 }));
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
  function findRequestedSong(song) {
    return state.songs.find((item) => (song.spotify && item.spotify === song.spotify) || (normalize(item.title) === normalize(song.title) && normalize(item.artist) === normalize(song.artist)));
  }
  function addSongRequest(song) {
    const existing = findRequestedSong(song);
    if (existing) {
      existing.voted = true;
      if (!existing.spotify) existing.spotify = song.spotify;
      if (!existing.image) existing.image = artwork(song.image);
      if (categoryOf(existing.category) === "uncategorized") existing.category = categoryOf(requestStyle.value);
      existing.categories = [...new Set([...songStyles(existing), categoryOf(requestStyle.value)])].filter((style) => style !== "uncategorized");
      save("That song is already requested. Your vote is included once.");
    } else {
      if (state.songs.length >= 100) { announce("This preview has reached its 100-song limit."); return false; }
      state.songs.push({ id: crypto.randomUUID(), title: song.title, artist: song.artist, spotify: song.spotify, image: artwork(song.image), category: categoryOf(requestStyle.value), categories: requestStyle.value === "uncategorized" ? [] : [categoryOf(requestStyle.value)], voted: true, status: "requested", created: Date.now() });
      save("Your request is saved in this browser's preview.");
    }
    return true;
  }
  const searchForm = document.querySelector("#spotify-search-form");
  const searchInput = document.querySelector("#spotify-search");
  const searchStatus = document.querySelector("#spotify-search-status");
  const resultsList = document.querySelector("#spotify-results");
  const searchButton = searchForm.querySelector("button");
  let searchResults = [];
  let searchController;
  let searchRevision = 0;
  const styleResultsList = document.querySelector("#style-results");
  const styleStatus = document.querySelector("#style-picks-status");
  const styleRetry = document.querySelector("#style-picks-retry");
  const stylePlaylistLink = document.querySelector("#style-playlist-link");
  let styleResults = [];
  let styleController;
  let styleRevision = 0;
  const styleClientCache = new Map();
  function songCards(songs) {
    return songs.map((song) => {
      const existing = findRequestedSong(song);
      const style = categoryOf(requestStyle.value);
      const inStyle = existing && (style === "uncategorized" || songStyles(existing).includes(style));
      const voted = inStyle && existing.voted;
      const action = voted ? "✓ Queued · voted" : inStyle ? "Vote for this song" : style === "uncategorized" ? "Request this song" : `Add to ${styles[style]}`;
      return `<article class="spotify-result">${song.image ? `<img src="${escape(song.image)}" alt="Album artwork for ${escape(song.title)}" loading="lazy" width="56" height="56">` : '<span class="spotify-art-placeholder" aria-hidden="true">♪</span>'}<div><h4>${escape(song.title)}</h4><p>${escape(song.artist)}</p><a href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a><div class="spotify-result-actions"><button type="button" class="spotify-request" data-request-track="${song.id}" ${voted ? "disabled" : ""} aria-label="${escape(action)}: ${escape(song.title)} by ${escape(song.artist)}">${escape(action)}</button><button type="button" data-preview-track="${song.id}" aria-label="Preview ${escape(song.title)} by ${escape(song.artist)}">Preview</button></div></div></article>`;
    }).join("");
  }
  function renderSearchResults() {
    resultsList.innerHTML = songCards(searchResults);
    styleResultsList.innerHTML = songCards(styleResults);
  }
  function cleanTracks(tracks, limit) {
    return tracks.filter((song) => song && /^[A-Za-z0-9]{22}$/.test(song.id) && typeof song.title === "string" && typeof song.artist === "string")
      .slice(0, limit).map((song) => ({ id: song.id, title: song.title, artist: song.artist, spotify: `https://open.spotify.com/track/${song.id}`, image: artwork(song.image) }));
  }
  async function loadStylePicks() {
    styleController?.abort();
    const revision = ++styleRevision;
    const style = categoryOf(requestStyle.value);
    styleRetry.hidden = true;
    stylePlaylistLink.hidden = true;
    styleResultsList.removeAttribute("aria-busy");
    styleResults = [];
    closePlayer();
    categoryFilter.value = style === "uncategorized" ? "all" : style;
    render();
    if (style === "uncategorized") {
      document.querySelector("#style-picks-title").textContent = "Choose a dance style for ten song picks";
      styleStatus.textContent = "Choose a style above, or search for your own song below.";
      return;
    }
    document.querySelector("#style-picks-title").textContent = `Ten picks for ${styles[style]}`;
    if (styleClientCache.has(style)) {
      const cached = styleClientCache.get(style);
      styleResults = cached.tracks;
      showSourcePlaylist(cached.playlist);
      renderSearchResults();
      styleStatus.textContent = `${styleResults.length} curated picks. Add one to this style's queue, or vote for a queued song.`;
      return;
    }
    const controller = new AbortController();
    styleController = controller;
    const timeout = setTimeout(() => controller.abort(), 60000);
    styleResultsList.setAttribute("aria-busy", "true");
    styleStatus.textContent = `Finding ten ${styles[style]} picks on Spotify…`;
    try {
      const response = await fetch(`https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/spotify-dance-picks?style=${encodeURIComponent(style)}`, { signal: controller.signal });
      const body = await response.json();
      if (revision !== styleRevision) return;
      if (!response.ok || !body.ok || !Array.isArray(body.tracks)) throw new Error(body.error || "Song picks are unavailable. Search for your own song below.");
      styleResults = cleanTracks(body.tracks, 10);
      showSourcePlaylist(body.playlist);
      if (styleResults.length === 10) styleClientCache.set(style, { tracks: styleResults, playlist: body.playlist });
      renderSearchResults();
      styleStatus.textContent = `${styleResults.length} curated picks available. ${styleResults.length < 10 ? "Some picks couldn't be found on Spotify. " : ""}Add one to this style's queue, or vote for a queued song.`;
      styleRetry.hidden = styleResults.length === 10;
    } catch (error) {
      if (revision !== styleRevision) return;
      styleStatus.textContent = error.name === "AbortError" ? "Song picks took too long. Try again or search for your own song below." : error.message;
      styleRetry.hidden = false;
    } finally {
      clearTimeout(timeout);
      if (revision === styleRevision) styleResultsList.removeAttribute("aria-busy");
    }
  }
  requestStyle.addEventListener("change", loadStylePicks);
  styleRetry.addEventListener("click", loadStylePicks);
  function showSourcePlaylist(url) {
    const valid = /^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]{22}$/.test(url || "");
    stylePlaylistLink.hidden = !valid;
    if (valid) stylePlaylistLink.href = url;
  }
  function closePlayer() {
    document.querySelector("#spotify-player-frame").replaceChildren();
    document.querySelector("#spotify-player").hidden = true;
  }
  function cancelSearch() {
    searchController?.abort();
    searchRevision += 1;
    searchButton.disabled = false;
    searchButton.textContent = "Search Spotify";
    searchForm.removeAttribute("aria-busy");
  }
  searchInput.addEventListener("input", () => {
    cancelSearch();
    searchResults = [];
    renderSearchResults();
    closePlayer();
    searchStatus.textContent = "Enter a song title or artist, then search Spotify.";
  });
  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    cancelSearch();
    const query = searchInput.value.trim();
    if (query.length < 2 || query.length > 100) { searchStatus.textContent = "Enter between 2 and 100 characters to search."; return; }
    const revision = searchRevision;
    const controller = new AbortController();
    searchController = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    searchResults = [];
    renderSearchResults();
    closePlayer();
    searchForm.setAttribute("aria-busy", "true");
    searchButton.disabled = true;
    searchButton.textContent = "Searching…";
    searchStatus.textContent = "Searching Spotify…";
    try {
      const response = await fetch(`https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/spotify-search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
      const body = await response.json();
      if (revision !== searchRevision) return;
      if (!response.ok || !body.ok) throw new Error(body.error || "Spotify search is unavailable. Try manual entry below.");
      if (!Array.isArray(body.tracks)) throw new Error("Spotify returned incomplete results. Please try again.");
      searchResults = body.tracks.filter((song) => song && /^[A-Za-z0-9]{22}$/.test(song.id) && typeof song.title === "string" && typeof song.artist === "string")
        .slice(0, 8).map((song) => ({ id: song.id, title: song.title, artist: song.artist, spotify: `https://open.spotify.com/track/${song.id}`, image: /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(song.image || "") ? song.image : "" }));
      renderSearchResults();
      searchStatus.textContent = searchResults.length ? `${searchResults.length} results from Spotify. Choose a song to request or preview.` : "No songs found. Try another title or artist, or use manual entry below.";
    } catch (error) {
      if (revision !== searchRevision) return;
      searchStatus.textContent = error.name === "AbortError" ? "Search took too long. Try again or use manual entry below." : error.message || "Spotify search is unavailable. Try manual entry below.";
    } finally {
      clearTimeout(timeout);
      if (revision === searchRevision) {
        searchButton.disabled = false;
        searchButton.textContent = "Search Spotify";
        searchForm.removeAttribute("aria-busy");
      }
    }
  });
  function chooseResult(event) {
    const requestButton = event.target.closest("[data-request-track]");
    const previewButton = event.target.closest("[data-preview-track]");
    const id = requestButton?.dataset.requestTrack || previewButton?.dataset.previewTrack;
    const song = [...styleResults, ...searchResults].find((item) => item.id === id);
    if (!song) return;
    if (requestButton) {
      if (addSongRequest(song)) {
        const confirmation = `${song.title} is queued${requestStyle.value !== "uncategorized" ? ` for ${styles[categoryOf(requestStyle.value)]}` : ""}. Your vote is included once in this browser.`;
        searchStatus.textContent = confirmation;
        styleStatus.textContent = confirmation;
        restoreFocus("data-preview-track", song.id);
      } else searchStatus.textContent = "This preview has reached its 100-song limit.";
    } else {
      const iframe = document.createElement("iframe");
      iframe.src = `https://open.spotify.com/embed/track/${song.id}`;
      iframe.title = `Spotify player: ${song.title} by ${song.artist}`;
      iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      document.querySelector("#spotify-player-frame").replaceChildren(iframe);
      document.querySelector("#spotify-player").hidden = false;
      searchStatus.textContent = `Player opened for ${song.title}. Playback availability depends on Spotify and your browser.`;
    }
  }
  resultsList.addEventListener("click", chooseResult);
  styleResultsList.addEventListener("click", chooseResult);
  document.querySelector("#spotify-player-close").addEventListener("click", () => { closePlayer(); searchInput.focus(); });
  function sortedSongs() {
    return [...state.songs].sort(document.querySelector("#song-sort").value === "recent"
      ? (a, b) => b.created - a.created
      : (a, b) => Number(b.voted) - Number(a.voted) || a.created - b.created);
  }
  function songInfo(song) {
    return `${song.image ? `<a class="dance-song-art" href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escape(song.title)} in Spotify"><img src="${escape(song.image)}" alt="Album artwork for ${escape(song.title)}" width="48" height="48" loading="lazy"></a>` : '<span class="dance-song-art dance-song-art--empty" aria-hidden="true">♪</span>'}<div class="dance-song-info"><h4>${escape(song.title)}</h4><p>${escape(song.artist)} · ${escape(song.status)}</p>${songStyles(song).length > 1 ? `<p class="dance-fine">Queued for ${songStyles(song).map((style) => styles[style]).join(", ")}</p>` : ""}${song.spotify ? `<a href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a>` : ""}<label class="dance-song-style"><span class="dance-sr-only">Dance style for ${escape(song.title)}</span><select data-song-category="${escape(song.id)}">${categoryOptions(categoryOf(song.category))}</select></label></div>`;
  }
  function render() {
    document.querySelector("#dance-options").innerHTML = dances.map((dance, index) => {
      const selected = state.dances.includes(dance.id);
      return `<button type="button" class="dance-card" data-dance="${dance.id}" aria-pressed="${selected}"><span class="dance-number">${String(index + 1).padStart(2, "0")} / ${index < 4 ? "LINE DANCE" : "PARTNER DANCE"}</span><strong>${dance.name}</strong><small>${dance.note}</small><span class="dance-vote">${selected ? "✓ I'm in · 1 local vote" : "+ I'd join this dance"}</span></button>`;
    }).join("");
    const songs = sortedSongs();
    const visibleSongs = songs.filter((song) => !categoryFilter.value || categoryFilter.value === "all" || (categoryFilter.value === "uncategorized" ? !songStyles(song).length : songStyles(song).includes(categoryFilter.value)));
    document.querySelector("#song-list").innerHTML = visibleSongs.length ? visibleSongs.map((song) => `<article class="dance-song">${songInfo(song)}<button type="button" class="dance-song-vote" data-vote="${escape(song.id)}" aria-label="${song.voted ? "Remove vote for" : "Vote for"} ${escape(song.title)}" aria-pressed="${song.voted}">${song.voted ? "✓ 1 vote" : "+ Vote"}</button></article>`).join("") : songs.length ? '<div class="dance-empty">No requests in this dance style yet. Choose another style or request a song.</div>' : '<div class="dance-empty"><strong>Your soundtrack starts here.</strong><br>Add a song you would love to dance to.</div>';
    document.querySelector("#dj-summary").textContent = `Local preview: ${state.dances.length} dance preferences · ${state.songs.length} song requests · ${state.songs.filter((song) => song.voted).length} song votes`;
    document.querySelector("#dj-requests").innerHTML = songs.map((song) => `<div class="dance-song">${songInfo(song)}<label>Status for ${escape(song.title)}<select data-song-status="${escape(song.id)}">${statuses.map((value) => `<option value="${value}" ${song.status === value ? "selected" : ""}>${value}</option>`).join("")}</select></label></div>`).join("");
    renderSearchResults();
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
    if (!addSongRequest({ title, artist, spotify, image: lookupArtwork.spotify === spotify ? lookupArtwork.image : "" })) return;
    form.reset();
    cancelLookup();
    lastAutofill = { title: "", artist: "" };
    lookupArtwork = { spotify: "", image: "" };
    lookupStatus.textContent = "";
  });
  document.querySelector("#song-sort").addEventListener("change", render);
  categoryFilter.addEventListener("change", render);
  function changeSongCategory(event) {
    const id = event.target.dataset.songCategory;
    if (!id) return;
    const song = state.songs.find((item) => item.id === id);
    if (!song) return;
    const previousCategory = song.category;
    song.category = categoryOf(event.target.value);
    song.categories = [...new Set([...songStyles(song).filter((style) => style !== previousCategory), song.category])].filter((style) => style !== "uncategorized");
    save(`Dance style updated to ${styles[song.category]} in this browser.`);
    restoreFocus("data-song-category", id);
  }
  document.querySelector("#song-list").addEventListener("change", changeSongCategory);
  document.querySelector("#dj-requests").addEventListener("change", changeSongCategory);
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
    const rows = [["Song", "Artist", "Dance style", "Local votes", "Status", "Spotify"], ...sortedSongs().map((song) => [song.title, song.artist, songStyles(song).map((style) => styles[style]).join("; ") || styles.uncategorized, Number(song.voted), song.status, song.spotify])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "hope-caleb-dance-preview.csv"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  render();
  // Upgrade older saved requests with artwork, without requiring another request.
  const missingArtwork = state.songs.filter((song) => song.spotify && !song.image);
  async function fillSavedArtwork() {
    while (missingArtwork.length) {
      const song = missingArtwork.shift();
      try {
        const response = await fetch(`https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/spotify-track?id=${song.spotify.split("/").pop()}`, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) continue;
        const body = await response.json();
        if (body.ok && artwork(body.image)) {
          song.image = artwork(body.image);
          try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { storageAvailable = false; }
          render();
        }
      } catch { /* Requests remain usable if artwork is unavailable. */ }
    }
  }
  if (missingArtwork.length) { fillSavedArtwork(); fillSavedArtwork(); }
  if (!storageAvailable) announce("Preview ready.");
})();
