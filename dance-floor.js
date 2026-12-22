(() => {
  "use strict";
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const styles = { uncategorized: "Not categorized", line: "Line Dance", slow: "Slow Dance", salsa: "Salsa", waltz: "Waltz", swing: "Swing", "two-step": "Two-step", bachata: "Bachata", party: "Party Favorites", other: "Other" };
  const categoryOf = (value) => Object.hasOwn(styles, value) ? value : "uncategorized";
  const songStyles = (song) => [...new Set((Array.isArray(song.categories) ? song.categories : [song.category]).map(categoryOf))].filter((style) => style !== "uncategorized");
  const categoryOptions = (selected) => Object.entries(styles).filter(([value]) => value !== "bachata").map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`).join("");
  const categoryFilter = document.querySelector("#song-category-filter");
  const requestStyle = document.querySelector("#request-style");
  categoryFilter.innerHTML = '<option value="all">All dance styles</option>' + categoryOptions("");
  requestStyle.innerHTML = '<option value="uncategorized">Choose a dance style…</option>' + categoryOptions("").replace('<option value="uncategorized" >Not categorized</option>', "");
  const stickyStyle = document.querySelector("#sticky-request-style");
  stickyStyle.innerHTML = requestStyle.innerHTML;
  let state = { songs: [], queue: [] };
  const apiBase = "https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev";
  let voteBusy = false;
  let identityRevision = 0;
  let refreshRevision = 0;
  let refreshBusy = false;
  let refreshPending = false;
  const syncStatus = document.querySelector("#dance-sync-status");
  let voter = getSavedRsvpLookupNames();
  const voterForm = document.querySelector("#dance-voter-form");
  const nameEditor = document.querySelector("#dance-name-editor");
  const pageTitle = document.querySelector("#dance-page-title");
  const pageNav = document.querySelector(".section-nav");
  pageNav?.prepend(pageTitle);
  let stickyNextSong = null;
  let stickyFrame = 0;
  function syncStickyNext() {
    const card = document.querySelector("#up-next");
    const sticky = document.querySelector("#dance-sticky-next");
    const mobile = globalThis.matchMedia?.("(max-width: 900px)").matches;
    const navBottom = pageNav?.getBoundingClientRect().bottom || 0;
    const identityBar = document.querySelector(".dance-guest-identity");
    const headerTop = mobile ? 64 : Math.max(0, navBottom);
    identityBar.style.setProperty("--dance-identity-top", `${headerTop}px`);
    const top = headerTop + (identityBar.hidden ? 0 : identityBar.getBoundingClientRect().height);
    sticky.style.setProperty("--dance-sticky-top", `${top}px`);
    sticky.hidden = !stickyNextSong || card.getBoundingClientRect().bottom > top;
    const mood = document.querySelector(".dance-mood");
    const stickyMood = document.querySelector("#dance-sticky-mood");
    const moodTop = top + (sticky.hidden ? 0 : sticky.getBoundingClientRect().height || 0);
    stickyMood.style.setProperty("--dance-mood-top", `${moodTop}px`);
    stickyMood.hidden = mood.getBoundingClientRect().bottom > moodTop;
    stickyStyle.value = requestStyle.value;

  }
  function scheduleStickyNext() {
    if (stickyFrame) return;
    stickyFrame = requestAnimationFrame(() => { stickyFrame = 0; syncStickyNext(); });
  }
  globalThis.addEventListener?.("scroll", scheduleStickyNext, { passive: true });
  globalThis.addEventListener?.("resize", scheduleStickyNext);
  const changePersonButton = document.querySelector("#dance-change-person");
  function displayName(name) {
    const value = name.trim();
    return value === value.toLocaleLowerCase() || value === value.toLocaleUpperCase()
      ? value.toLocaleLowerCase().replace(/(^|[\s'’-])\p{L}/gu, (letter) => letter.toLocaleUpperCase()) : value;
  }
  function editName(open) {
    if (open && !nameEditor.open) nameEditor.showModal();
    if (!open && nameEditor.open) nameEditor.close();
    changePersonButton.setAttribute("aria-expanded", String(open));
    if (open) voterForm.elements.firstName.focus();
  }
  function showVoter() {
    const known = voter.firstName && voter.lastName;
    document.querySelector("#dance-mood-title").textContent = "I'm in the mood for";
    document.querySelector("#dance-current-voter").textContent = known ? `Voting as ${displayName(voter.firstName)} ${displayName(voter.lastName)}` : "Choose a name before voting.";
    if (known) {
      document.querySelector("#dance-current-voter").innerHTML = `Voting as <strong>${escape(displayName(voter.firstName))} ${escape(displayName(voter.lastName))}</strong>`;
    }
    document.querySelector(".dance-guest-identity").hidden = !known;
    document.querySelector("#dance-signed-in-name").textContent = known ? `${displayName(voter.firstName)} ${displayName(voter.lastName)}` : "";
    document.querySelector(".dance-voter-bar").hidden = Boolean(known);
    scheduleStickyNext();
    changePersonButton.textContent = known ? "Change person" : "Enter your name";
    voterForm.elements.firstName.value = voter.firstName;
    voterForm.elements.lastName.value = voter.lastName;
  }
  showVoter();
  changePersonButton.addEventListener("click", () => editName(true));
  document.querySelector("#dance-name-cancel").addEventListener("click", () => editName(false));
  nameEditor.addEventListener("close", () => changePersonButton.setAttribute("aria-expanded", "false"));
  async function danceApi(path, data, identity = voter) {
    const response = await fetch(apiBase + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, firstName: identity.firstName, lastName: identity.lastName }), signal: AbortSignal.timeout(25000)
    });
    const body = await response.json();
    if (!response.ok || !body.ok || !Array.isArray(body.songs)) {
      const error = new Error(body.error || "Unable to save or load song votes. Please try again.");
      error.status = response.status;
      throw error;
    }
    return body;
  }
  function applySongs(body) {
    state.songs = body.songs;
    state.queue = Array.isArray(body.queue) ? body.queue : [];
    render();
  }
  async function refreshSongs(quiet = false) {
    if (voteBusy) return;
    if (refreshBusy) { refreshPending = true; return; }
    refreshBusy = true;
    const revision = ++refreshRevision;
    const identity = identityRevision;
    try {
      const body = await danceApi("/dance-state", {});
      if (revision !== refreshRevision || identity !== identityRevision || voteBusy) return;
      syncStatus.textContent = "Live updates connected. Checks every 15 seconds.";
      if (JSON.stringify([state.songs, state.queue]) !== JSON.stringify([body.songs, body.queue || []])) applySongs(body);
      if (!quiet) announce("Song votes are up to date.");
    } catch (error) {
      if (revision === refreshRevision && identity === identityRevision) {
        syncStatus.textContent = "Updates interrupted. Showing the last loaded songs; retrying automatically.";
        if (!quiet) announce(error.message);
      }
    } finally {
      refreshBusy = false;
      if (refreshPending) { refreshPending = false; refreshSongs(true); }
    }
  }
  async function mutateSong(path, payload) {
    if (voteBusy) return false;
    if (!voter.firstName || !voter.lastName) {
      editName(true);
      announce("Enter your first and last name before requesting or voting.");
      return false;
    }
    const identity = identityRevision;
    const who = { ...voter };
    ++refreshRevision;
    voteBusy = true;
    render();
    announce("Saving your vote…");
    try {
      const body = await danceApi(path, payload, who);
      if (identity !== identityRevision) return false;
      applySongs(body);
      announce(payload.active === false ? "Your vote was removed." : "Your vote is saved. Your name counts once for this song.");
      return true;
    } catch (error) {
      if (identity === identityRevision) announce(error.message || "Your vote wasn't saved. Please try again.");
      return false;
    } finally {
      voteBusy = false;
      render();
      if (identity !== identityRevision) refreshSongs();
    }
  }
  voterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    voter = readGuestNameFields(voterForm);
    if (!voter.firstName || !voter.lastName) return;
    identityRevision += 1;
    state.songs = [];
    useGuestNames(voter.firstName, voter.lastName);
    editName(false);
    showVoter();
    render();
    refreshSongs();
  });
  document.querySelector("#dance-refresh").addEventListener("click", () => refreshSongs());
  const status = document.querySelector("#dance-status");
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
  function announce(message) { status.textContent = message; }
  function findRequestedSong(song) {
    return state.songs.find((item) => (song.spotify && item.spotify === song.spotify) || (normalize(item.title) === normalize(song.title) && normalize(item.artist) === normalize(song.artist)));
  }
  async function addSongRequest(song) {
    return mutateSong("/dance-request", { song, style: categoryOf(requestStyle.value) });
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
      return `<article class="spotify-result">${song.image ? `<img src="${escape(song.image)}" alt="Album artwork for ${escape(song.title)}" loading="lazy" width="56" height="56">` : '<span class="spotify-art-placeholder" aria-hidden="true">♪</span>'}<div><h4>${escape(song.title)}</h4><p>${escape(song.artist)}</p><a href="${escape(song.spotify)}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a><div class="spotify-result-actions"><button type="button" class="spotify-request" data-request-track="${song.id}" ${voted || voteBusy ? "disabled" : ""} aria-label="${escape(action)}: ${escape(song.title)} by ${escape(song.artist)}">${escape(action)}</button><button type="button" data-preview-track="${song.id}" aria-label="Preview ${escape(song.title)} by ${escape(song.artist)}">Preview</button></div></div></article>`;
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
    document.querySelector("#category-experience").hidden = style === "uncategorized";
    document.querySelector("#songs-title").textContent = style === "uncategorized" ? "All song requests" : `${styles[style]} requests`;
    document.querySelector("#own-song-description").textContent = `Search for your own ${styles[style]} song to add to this category.`;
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
  stickyStyle.addEventListener("change", () => {
    requestStyle.value = stickyStyle.value;
    loadStylePicks();
  });
  if (typeof ResizeObserver !== "undefined") {
    const stickySizeObserver = new ResizeObserver(scheduleStickyNext);
    stickySizeObserver.observe(document.querySelector("#dance-sticky-next"));
    if (pageNav) stickySizeObserver.observe(pageNav);
  }
  styleRetry.addEventListener("click", loadStylePicks);
  function showSourcePlaylist(url) {
    const valid = /^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]{22}$/.test(url || "");
    stylePlaylistLink.hidden = !valid;
    if (valid) stylePlaylistLink.href = url;
  }
  const playerDialog = document.querySelector("#spotify-player");
  let previewTrigger = null;
  function closePlayer() {
    if (playerDialog.open) playerDialog.close();
    document.querySelector("#spotify-player-frame").replaceChildren();
  }
  playerDialog.addEventListener("close", () => {
    document.querySelector("#spotify-player-frame").replaceChildren();
    previewTrigger?.focus({ preventScroll: true });
    previewTrigger = null;
  });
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
  function openSongPreview(song, trigger) {
    const track = spotifyTrack(song.spotify);
    if (!track) return;
      const iframe = document.createElement("iframe");
      iframe.src = `https://open.spotify.com/embed/track/${track.split("/").pop()}`;
      iframe.title = `Spotify player: ${song.title} by ${song.artist}`;
      iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      document.querySelector("#spotify-player-frame").replaceChildren(iframe);
      previewTrigger = trigger;
      document.querySelector("#spotify-player-title").textContent = `${song.title} by ${song.artist}`;
      playerDialog.showModal();
      document.querySelector("#spotify-player-close").focus({ preventScroll: true });
      if (trigger) styleStatus.textContent = `Player opened for ${song.title}. Press play in the Spotify player to listen.`;
      searchStatus.textContent = `Player opened for ${song.title}. Playback availability depends on Spotify and your browser.`;
  }
  async function chooseResult(event) {
    const requestButton = event.target.closest("[data-request-track]");
    const previewButton = event.target.closest("[data-preview-track]");
    const id = requestButton?.dataset.requestTrack || previewButton?.dataset.previewTrack;
    const song = [...styleResults, ...searchResults].find((item) => item.id === id);
    if (!song) return;
    if (requestButton) {
      if (await addSongRequest(song)) {
        const confirmation = `${song.title} is queued${requestStyle.value !== "uncategorized" ? ` for ${styles[categoryOf(requestStyle.value)]}` : ""}. Your name has one vote for this song.`;
        searchStatus.textContent = confirmation;
        styleStatus.textContent = confirmation;
        restoreFocus("data-preview-track", song.id);
      } else searchStatus.textContent = "Your request wasn't saved. Check the message above, then try again.";
    } else {
      openSongPreview(song, previewButton);
    }
  }
  resultsList.addEventListener("click", chooseResult);
  styleResultsList.addEventListener("click", chooseResult);
  document.querySelector("#spotify-player-close").addEventListener("click", closePlayer);
  const playlist = globalThis.receptionPlaylist;
  const playlistEntry = (song) => playlist?.match(song);
  const sourceFilter = document.querySelector("#song-list-source");
  sourceFilter.addEventListener("change", render);
  function sortedSongs() {
    const order = (song) => playlistEntry(song)?.position ?? Number.MAX_SAFE_INTEGER;
    const sort = document.querySelector("#song-sort").value;
    return [...state.songs].sort(sort === "recent" ? (a, b) => b.created - a.created
      : sort === "playlist" ? (a, b) => order(a) - order(b) || a.created - b.created
      : (a, b) => (b.votes || 0) - (a.votes || 0) || order(a) - order(b) || a.created - b.created);
  }
  function songInfo(song) {
    const image = song.image || playlistEntry(song)?.image || "";
    const track = spotifyTrack(song.spotify);
    return `${image ? `<span class="dance-song-art"><img src="${escape(image)}" alt="Album artwork for ${escape(song.title)}" width="48" height="48" loading="lazy"></span>` : '<span class="dance-song-art dance-song-art--empty" aria-hidden="true">&#9834;</span>'}<div class="dance-song-info">${priorityBadge(song)}<h4>${escape(song.title)}</h4><p class="dance-song-style">${songStyles(song).map((style) => styles[style]).join(" / ") || "Not categorized"}</p>${track ? `<button type="button" class="dance-preview-button" data-preview-song="${escape(song.id)}" aria-label="Preview ${escape(song.title)}">Preview</button>` : ""}</div>`;
  }
  function priorityBadge(song) {
    if (playlistEntry(song)) return '<span class="dance-priority">Bride’s must-play</span>';
    const label = { 3: "Couple request", 2: "Parents request", 1: "Wedding party request" }[song.priority];
    return label ? `<span class="dance-priority">${label}</span>` : "";
  }
  function render() {
    const source = sourceFilter.value;
    const songs = sortedSongs().filter((song) => source === "all" || (source === "playlist" ? Boolean(playlistEntry(song)) : !playlistEntry(song)));
    const selectedStyle = categoryFilter.value;
    const title = source === "playlist" ? "Wedding - Reception Must Plays" : source === "requests" ? "Additional guest requests" : "All songs";
    document.querySelector("#songs-title").textContent = title + (selectedStyle && selectedStyle !== "all" && styles[selectedStyle] ? ` · ${styles[selectedStyle]}` : "");
    const visibleSongs = songs.filter((song) => !categoryFilter.value || categoryFilter.value === "all" || (categoryFilter.value === "uncategorized" ? !songStyles(song).length : songStyles(song).includes(categoryFilter.value)));
    document.querySelector("#song-list").innerHTML = visibleSongs.length ? visibleSongs.map((song) => `<article class="dance-song dance-song--request${song.priority ? " dance-song--priority" : ""}">${songInfo(song)}<button type="button" class="dance-song-vote" data-vote="${escape(song.id)}" aria-label="${song.voted ? "Remove vote for" : "Vote for"} ${escape(song.title)}" aria-pressed="${song.voted}" ${voteBusy ? "disabled" : ""}>${song.voted ? "✓ " : "+ "}${song.votes || 0} ${(song.votes || 0) === 1 ? "vote" : "votes"}</button></article>`).join("") : songs.length ? '<div class="dance-empty">No requests in this dance style yet. Choose another style or request a song.</div>' : '<div class="dance-empty">No songs in this list yet. Choose another list above or request a song under a dance style.</div>';
    const queueSongs = state.queue.map((id) => state.songs.find((song) => song.id === id)).filter(Boolean);
    stickyNextSong = queueSongs[0] || null;
    document.querySelector("#dance-sticky-title").textContent = stickyNextSong?.title || "";
    document.querySelector("#dance-sticky-artist").textContent = stickyNextSong?.artist || "";
    document.querySelector("#dance-up-next").innerHTML = queueSongs.length ? `<ol>${queueSongs.map((song, index) => `<li><strong>${index === 0 ? "Up next: " : ""}${escape(song.title)}</strong><span>${escape(song.artist)} · ${songStyles(song).map((style) => styles[style]).join(" / ") || "Open dancing"}</span></li>`).join("")}</ol>` : "<p>The DJ is planning the next songs. Check back soon.</p>";
    syncStickyNext();
    renderSearchResults();
  }
  function restoreFocus(attribute, id) {
    const button = [...document.querySelectorAll(`[${attribute}]`)].find((item) => item.getAttribute(attribute) === id);
    button?.focus({ preventScroll: true });
  }
  document.querySelector("#song-list").addEventListener("click", async (event) => {
    const preview = event.target.closest("[data-preview-song]");
    if (preview?.dataset.previewSong) {
      const song = state.songs.find((item) => item.id === preview.dataset.previewSong);
      if (song) openSongPreview(song, preview);
      return;
    }
    const button = event.target.closest("[data-vote]");
    if (!button) return;
    const song = state.songs.find((item) => item.id === button.dataset.vote);
    if (!song) return;
    await mutateSong("/dance-vote", { songId: song.id, active: !song.voted });
    restoreFocus("data-vote", song.id);
  });
  document.querySelector("#request").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = form.elements.title.value.trim();
    const artist = form.elements.artist.value.trim();
    const rawSpotify = form.elements.spotify.value.trim();
    const spotify = spotifyTrack(rawSpotify);
    if (!title || !artist) { announce("Please enter both the song title and artist."); return; }
    if (rawSpotify && !spotify) { announce("Please use a Spotify song link, such as https://open.spotify.com/track/ followed by the track ID."); form.elements.spotify.focus(); return; }
    if (!await addSongRequest({ title, artist, spotify, image: lookupArtwork.spotify === spotify ? lookupArtwork.image : "" })) return;
    form.reset();
    cancelLookup();
    lastAutofill = { title: "", artist: "" };
    lookupArtwork = { spotify: "", image: "" };
    lookupStatus.textContent = "";
  });
  document.querySelector("#song-sort").addEventListener("change", render);
  categoryFilter.addEventListener("change", render);
  render();
  refreshSongs();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshSongs(true);
  });
  globalThis.addEventListener("online", () => refreshSongs(true));
  setInterval(() => { if (document.visibilityState !== "hidden" && !voteBusy) refreshSongs(true); }, 15000);
})();
