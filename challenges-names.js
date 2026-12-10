window.initChallengeNames = ({ details, form, getName, getEntry, saveEntry }) => {
  const categories = [
    ['pastors', 'Ordained pastors'], ['cuba', 'People born in Cuba'], ['iowa', 'People born in Iowa'],
    ['high-school', 'People who went to the same high school as Hope'], ['utsa', 'UTSA graduates'], ['engineers', 'Engineers']
  ];
  const endpoint = HOME_RSVP.scriptUrl;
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
  const inputs = new Map(), counts = new Map(), categoryLeaders = new Map(), pickers = new Map();
  categories.forEach(([id, title]) => {
    const section = document.createElement('div'); section.className = 'challenge-name-category';
    const label = document.createElement('label'); label.htmlFor = 'name-list-' + id; label.textContent = title;
    const input = document.createElement('textarea'); input.id = label.htmlFor; input.rows = 3; input.maxLength = 18000;
    input.readOnly = true;
    input.placeholder = 'Choose guests to add their names here';
    input.value = Array.isArray(getEntry()?.lists?.[id]) ? getEntry().lists[id].join('\n') : '';
    const count = document.createElement('p'); count.className = 'dance-fine';
    const lead = document.createElement('p'); lead.className = 'dance-fine';
    input.setAttribute('aria-describedby', 'name-count-' + id); count.id = 'name-count-' + id;
    inputs.set(id, input); counts.set(id, count); categoryLeaders.set(id, lead);
    const picker = document.createElement('button'); picker.type = 'button'; picker.className = 'dance-button'; picker.textContent = 'Choose guests';
    picker.setAttribute('aria-label', `Choose guests: ${title}`); picker.setAttribute('aria-haspopup', 'dialog');
    pickers.set(id, picker);
    section.append(label, input, picker, count, lead); form.append(section);
  });
  const totals = document.createElement('p'); totals.className = 'challenge-name-total'; form.append(totals);
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'dance-button'; save.textContent = 'Save my lists'; form.append(save);
  const status = document.createElement('p'); status.className = 'dance-fine'; status.setAttribute('role', 'status'); form.append(status);
  const note = document.createElement('p'); note.className = 'dance-fine';
  form.append(note);
  // Guest names identify progress, as elsewhere on the wedding site; they are not authentication.
  note.textContent = 'Each name counts once within a category. Someone can count in more than one category. Totals count guesses; answers are not checked. Your name and totals are shared with other guests. Guest names identify lists and are not a secure sign-in.';
  let dirty = false, busy = false, shared, loading;
  function currentLists() { return Object.fromEntries([...inputs].map(([id, input]) => [id, namesFrom(input.value)])); }
  function update() {
    const lists = currentLists(); let total = 0;
    categories.forEach(([id]) => { total += lists[id].length; counts.get(id).textContent = `${lists[id].length} ${lists[id].length === 1 ? 'name' : 'names'} listed`; });
    totals.textContent = `Your running total: ${total} names across all six lists`;
    const global = document.querySelector('#challenge-naming-total');
    global.textContent = `How Many Can You Name? Your total: ${total}${shared ? ` · Largest total: ${shared.leader.total}` : ''}`;
    return { lists, total };
  }
  function saveDraft() {
    dirty = true;
    const { lists, total } = update();
    saveEntry({ lists, complete: total > 0 }, 'Name lists saved on this device. Tap Save my lists to share your totals.');
    status.textContent = 'Changes saved on this device; shared totals have not been updated yet.';
  }
  function feed(withTables = false) {
    return new Promise((resolve, reject) => {
      const callback = 'challengeNames_' + crypto.randomUUID().replaceAll('-', '');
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
    const label = leader => leader.total ? `${leader.total} — ${leader.names.join(', ')}` : 'No shared guesses yet';
    leaders.textContent = 'Largest combined total: ' + label(data.leader);
    categories.forEach(([id]) => { categoryLeaders.get(id).textContent = 'Largest list: ' + label(data.categories[id]); });
    update();
  }
  async function refresh() {
    if (loading) return loading;
    loading = (async () => {
      try {
        const data = await feed(); showShared(data);
        if (!dirty && !getEntry()?.lists && data.own?.lists) {
          inputs.forEach((input, id) => { input.value = (data.own.lists[id] || []).join('\n'); });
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
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (busy) return;
    if (!getName()) { status.textContent = 'Please save your guest name above first.'; document.querySelector('#challenge-name').focus(); return; }
    const { lists, total } = update();
    if (Object.values(lists).some(names => names.length > 150 || names.some(name => name.length > 120))) { status.textContent = 'Please keep each category to 150 names and each name to 120 characters.'; return; }
    if (JSON.stringify(lists).length > 45000) { status.textContent = 'Your lists are too large to share. Please shorten them before saving.'; return; }
    saveEntry({ lists, complete: total > 0 }, 'Name lists saved on this device.');
    busy = true; save.disabled = true; inputs.forEach(input => input.disabled = true);
    pickers.forEach(picker => picker.disabled = true);
    status.textContent = 'Sharing your totals…';
    try {
      // Confirm service availability before attempting a write to an older deployment.
      await feed();
      const revision = crypto.randomUUID(); const body = new FormData();
      Object.entries({ formType: 'challenge-names', guestName: getName(), lists: JSON.stringify(lists), revision }).forEach(([key, value]) => body.set(key, value));
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
      let confirmed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const data = await feed(); showShared(data);
        if (data.own?.revision === revision) { confirmed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (!confirmed) throw new Error('Your shared totals could not be confirmed. Your lists remain saved here; try Save my lists again.');
      dirty = false; status.textContent = 'Lists saved and shared totals updated. Keep adding names throughout the evening!';
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; save.disabled = false; inputs.forEach(input => input.disabled = false); pickers.forEach(picker => picker.disabled = false); }
  });
  const dialog = document.createElement('dialog'); dialog.className = 'challenge-seating-dialog';
  dialog.setAttribute('aria-labelledby', 'challenge-seating-title');
  dialog.innerHTML = '<div class="challenge-heading"><h2 id="challenge-seating-title">Who’s at each table?</h2><button type="button" class="dance-text-button">Done</button></div><p class="dance-fine" id="challenge-picker-help"></p><div class="challenge-picker-filters"><label for="challenge-seating-search">Search by first name<input id="challenge-seating-search" type="search" autocomplete="off" placeholder="First name"></label><label for="challenge-seating-table">Filter by table<select id="challenge-seating-table"><option value="">All tables</option></select></label></div><p class="dance-fine" role="status"></p><div class="challenge-picker-selected"></div><div class="challenge-seating-tables"></div>';
  document.body.append(dialog);
  const search = dialog.querySelector('input'), tableStatus = dialog.querySelector('[role="status"]'), tableList = dialog.querySelector('.challenge-seating-tables');
  const tableFilter = dialog.querySelector('select');
  const selectedList = dialog.querySelector('.challenge-picker-selected');
  const pickerHelp = dialog.querySelector('#challenge-picker-help');
  let tables = [], activeCategory = null, seatingLoaded = false, dialogRequest = 0;
  function changeSelection(name, checked) {
    if (!activeCategory || busy) return;
    const input = inputs.get(activeCategory);
    const names = namesFrom(input.value).filter(value => normalize(value) !== normalize(name));
    if (checked) names.push(name);
    input.value = names.join('\n'); saveDraft(); renderSelected();
  }
  function renderSelected() {
    selectedList.replaceChildren();
    if (!activeCategory) return;
    const names = namesFrom(inputs.get(activeCategory).value);
    const heading = document.createElement('p'); heading.textContent = `${names.length} selected for this category`; selectedList.append(heading);
    names.forEach(name => {
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'challenge-selected-name';
      remove.textContent = name + ' ×'; remove.setAttribute('aria-label', `Remove ${name} from this category`);
      remove.addEventListener('click', () => { changeSelection(name, false); renderTables(); }); selectedList.append(remove);
    });
  }
  function renderTables() {
    tableList.replaceChildren(); const query = normalize(search.value);
    const visible = tables.filter(table => !tableFilter.value || table.name === tableFilter.value).map(table => ({ ...table, guests: table.guests.filter(name => normalize(name).startsWith(query)) })).filter(table => !query || table.guests.length);
    const selected = new Set(activeCategory ? namesFrom(inputs.get(activeCategory).value).map(normalize) : []);
    visible.forEach(table => {
      const section = document.createElement('section'); const heading = document.createElement('h3'); heading.textContent = table.name;
      const list = document.createElement('ul');
      table.guests.forEach(name => {
        const item = document.createElement('li');
        if (activeCategory) {
          const label = document.createElement('label'); label.className = 'challenge-guest-choice';
          const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(normalize(name));
          checkbox.addEventListener('change', () => changeSelection(name, checkbox.checked));
          const text = document.createElement('span'); text.textContent = name;
          label.append(checkbox, text); item.append(label);
        } else item.textContent = name;
        list.append(item);
      });
      if (!table.guests.length) { const item = document.createElement('li'); item.textContent = 'No guests assigned yet.'; list.append(item); }
      section.append(heading, list); tableList.append(section);
    });
    tableStatus.textContent = visible.length ? `${visible.length} ${visible.length === 1 ? 'table' : 'tables'}` : query || tableFilter.value ? 'No matching guests at the selected tables.' : 'Seating assignments have not been published yet.';
  }
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { dialogRequest++; });
  search.addEventListener('input', renderTables);
  tableFilter.addEventListener('change', renderTables);
  async function openPicker(category = null) {
    if (busy) return;
    activeCategory = category;
    dialog.querySelector('h2').textContent = category ? categories.find(([id]) => id === category)[1] : 'Who’s at each table?';
    pickerHelp.textContent = category ? 'Check each person you discover fits this category. Names appear in your list immediately. Uncheck a name to remove it, then tap Done. Use Save my lists to share your totals.' : 'Find guests by first name or by the table assigned in the guest list. Open Choose guests in a category to add people to that list.';
    search.value = ''; tableFilter.value = ''; renderSelected(); tableList.replaceChildren();
    dialog.showModal(); search.focus();
    if (seatingLoaded) renderTables();
    tableStatus.textContent = 'Loading seating…';
    const request = ++dialogRequest;
    try {
      const data = await feed(true);
      if (request !== dialogRequest) return;
      tables = Array.isArray(data.tables) ? data.tables : []; seatingLoaded = true;
      tableFilter.replaceChildren();
      const all = document.createElement('option'); all.value = ''; all.textContent = 'All tables'; tableFilter.append(all);
      tables.forEach(table => { const option = document.createElement('option'); option.value = table.name; option.textContent = table.name; tableFilter.append(option); });
      renderTables();
    } catch (error) { if (request === dialogRequest) tableStatus.textContent = error.message; }
  }
  toolbar.children[0].addEventListener('click', () => openPicker());
  pickers.forEach((picker, id) => picker.addEventListener('click', () => openPicker(id)));
  update();
  void refresh();
};
