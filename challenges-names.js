window.initChallengeNames = ({ details, form, getName, getEntry, saveEntry }) => {
  const categories = [
    ['utsa', 'UTSA graduates'], ['caleb-cousins', 'Caleb’s first cousins'],
    ['engineers', 'Engineers'],
    ['cuba', 'People born in Cuba'], ['iowa', 'People born in Iowa'],
    ['high-school', 'People who went to the same high school as Hope'],
    ['teachers', 'School teachers'], ['pastors', 'Ordained pastors']
  ];
  const endpoint = HOME_RSVP.scriptUrl;
  // These identify requests, not credentials. randomUUID is absent on some phone previews.
  let requestSequence = 0;
  const requestId = () => globalThis.crypto?.randomUUID?.() || `request-${Date.now().toString(36)}-${++requestSequence}-${Math.random().toString(36).slice(2)}`;
  const normalize = name => name.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  function namesFrom(text) {
    const names = new Map();
    text.split(/[,\n]+/).forEach(value => { const name = value.trim().replace(/\s+/g, ' '); if (name && !names.has(normalize(name))) names.set(normalize(name), name); });
    return [...names.values()];
  }
  form.replaceChildren();
  const toolbar = document.createElement('div');
  toolbar.className = 'challenge-actions';
  toolbar.innerHTML = '<button type="button" class="dance-button">Who’s at each table?</button><button type="button" class="dance-text-button">Refresh leaders</button>';
  form.append(toolbar);
  const leaders = document.createElement('p');
  leaders.className = 'challenge-name-leaders'; leaders.setAttribute('role', 'status');
  leaders.textContent = 'Loading the largest number listed…'; form.append(leaders);
  const selections = new Map(), displays = new Map(), counts = new Map(), categoryLeaders = new Map(), pickers = new Map();
  categories.forEach(([id, title]) => {
    const section = document.createElement('div'); section.className = 'challenge-name-category';
    const label = document.createElement('h4'); label.textContent = title;
    const display = document.createElement('p'); display.className = 'challenge-selected-names';
    selections.set(id, Array.isArray(getEntry()?.lists?.[id]) ? namesFrom(getEntry().lists[id].join('\n')) : []);
    const count = document.createElement('p'); count.className = 'dance-fine';
    const lead = document.createElement('p'); lead.className = 'dance-fine';
    count.id = 'name-count-' + id;
    displays.set(id, display); counts.set(id, count); categoryLeaders.set(id, lead);
    const picker = document.createElement('button'); picker.type = 'button'; picker.className = 'dance-button'; picker.textContent = 'Choose guests';
    picker.setAttribute('aria-label', `Choose guests: ${title}`); picker.setAttribute('aria-haspopup', 'dialog');
    pickers.set(id, picker);
    section.append(label, display, picker, count, lead); form.append(section);
  });
  const totals = document.createElement('p'); totals.className = 'challenge-name-total'; form.append(totals);
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'dance-button'; save.textContent = 'Save my lists'; form.append(save);
  const status = document.createElement('p'); status.className = 'dance-fine'; status.setAttribute('role', 'status'); form.append(status);
  const note = document.createElement('p'); note.className = 'dance-fine';
  form.append(note);
  // Guest names identify progress, as elsewhere on the wedding site; they are not authentication.
  note.textContent = 'Each name counts once within a category. Someone can count in more than one category. Totals count guesses; answers are not checked. Your name and totals are shared with other guests. Guest names identify lists and are not a secure sign-in.';
  let dirty = false, busy = false, shared, loading;
  function currentLists() { return Object.fromEntries([...selections].map(([id, names]) => [id, [...names]])); }
  function largestLabel(leader, ownCount) {
    if (!leader) return ownCount ? `${ownCount} on this device · shared total unavailable` : 'Checking shared totals…';
    if (ownCount > leader.total) return `${ownCount} — You (not shared yet)`;
    return leader.total ? `${leader.total} — ${leader.names.join(', ')}` : '0 names';
  }
  function update() {
    const lists = currentLists(); let total = 0;
    categories.forEach(([id]) => {
      total += lists[id].length;
      displays.get(id).textContent = lists[id].length ? lists[id].join(', ') : 'No guests selected yet.';
      counts.get(id).textContent = `${lists[id].length} ${lists[id].length === 1 ? 'name' : 'names'} listed`;
      categoryLeaders.get(id).textContent = 'Largest list: ' + largestLabel(shared?.categories[id], lists[id].length);
    });
    totals.textContent = `Your running total: ${total} names across all ${categories.length} lists`;
    const global = document.querySelector('#challenge-naming-total');
    global.textContent = `How Many Can You Name? Your total: ${total} · Largest total: ${Math.max(total, shared?.leader.total || 0)}${total > (shared?.leader.total || 0) ? ' (your list, not shared yet)' : ''}`;
    leaders.textContent = 'Largest combined total: ' + largestLabel(shared?.leader, total);
    return { lists, total };
  }
  function saveDraft() {
    dirty = true;
    const { lists, total } = update();
    saveEntry({ lists, complete: total > 0 }, 'Name lists saved on this device.');
    status.textContent = 'Names saved on this device. Tap Done to share your totals.';
  }
  function feed(withTables = false) {
    return new Promise((resolve, reject) => {
      const callback = 'challengeNames_' + requestId().replaceAll('-', '');
      const script = document.createElement('script');
      const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
      const timer = setTimeout(() => { cleanup(); reject(new Error('Shared totals and seating are not available yet. Your lists are still saved on this device.')); }, 20000);
      window[callback] = data => { cleanup(); data?.ok && data.leader && data.categories ? resolve(data) : reject(new Error(data?.error || 'Shared totals and seating will be available after the challenge backend is deployed.')); };
      script.onerror = () => { cleanup(); reject(new Error('Could not reach the shared challenge lists. Please try again.')); };
      const url = new URL(endpoint);
      Object.entries({ feed: 'challenge-names', guestName: getName(), tables: withTables ? '1' : '0', callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
      script.src = url.href; document.head.append(script);
    });
  }
  function showShared(data) {
    shared = data;
    update();
  }
  async function refresh() {
    if (loading) return loading;
    loading = (async () => {
      try {
        const data = await feed(); showShared(data);
        if (!dirty && !getEntry()?.lists && data.own?.lists) {
          selections.forEach((_, id) => { selections.set(id, namesFrom((data.own.lists[id] || []).join('\n'))); });
          const { lists, total } = update(); saveEntry({ lists, complete: total > 0 }, 'Your shared name lists were loaded.');
        }
      } catch (error) { leaders.textContent = error.message; }
      finally { loading = null; }
    })();
    return loading;
  }
  toolbar.children[1].addEventListener('click', refresh);
  details.addEventListener('toggle', () => { if (details.open) void refresh(); });
  setInterval(() => { if (!document.hidden && !busy) void refresh(); }, 30000);
  async function shareLists(event) {
    event.preventDefault(); if (busy) return;
    if (!getName()) { status.textContent = 'Please save your guest name above first.'; document.querySelector('#challenge-name').focus(); return; }
    const { lists, total } = update();
    if (Object.values(lists).some(names => names.length > 150 || names.some(name => name.length > 120))) { status.textContent = 'Please keep each category to 150 names and each name to 120 characters.'; return; }
    if (JSON.stringify(lists).length > 45000) { status.textContent = 'Your lists are too large to share. Please shorten them before saving.'; return; }
    saveEntry({ lists, complete: total > 0 }, 'Name lists saved on this device.');
    busy = true; save.disabled = true;
    pickers.forEach(picker => picker.disabled = true);
    status.textContent = 'Sharing your totals…';
    try {
      // Confirm service availability before attempting a write to an older deployment.
      const available = await feed();
      if (categories.some(([id]) => lists[id].length && !available.categories[id])) throw new Error('Your lists are saved on this device. Sharing the new categories will be available after the updated backend is deployed.');
      const revision = requestId(); const body = new FormData();
      Object.entries({ formType: 'challenge-names', guestName: getName(), lists: JSON.stringify(lists), revision }).forEach(([key, value]) => body.set(key, value));
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
      let confirmed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const data = await feed(); showShared(data);
        if (data.own?.revision === revision) { confirmed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (!confirmed) throw new Error('Your shared totals could not be confirmed. Your lists remain saved here; try Save my lists again.');
      dirty = false; update(); status.textContent = 'Lists saved and shared totals updated. Keep adding names throughout the evening!';
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; save.disabled = false; pickers.forEach(picker => picker.disabled = false); }
  }
  form.addEventListener('submit', shareLists);
  const guestPicker = window.createChallengeGuestPicker();
  toolbar.children[0].addEventListener('click', () => guestPicker.open({ title: 'Who’s at each table?', help: 'Sort guests by first name or table.' }));
  pickers.forEach((picker, id) => picker.addEventListener('click', () => {
    if (busy) return;
    return guestPicker.open({
      title: categories.find(([category]) => category === id)[1],
      help: 'Check the guests who fit, then tap Done.',
      getSelected: () => selections.get(id),
      onChange: names => { selections.set(id, names); saveDraft(); },
      onDone: async () => { if (dirty) await shareLists({ preventDefault() {} }); }
    });
  }));
  update();
  void refresh();
};
