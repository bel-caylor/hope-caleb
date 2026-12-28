(() => {
  let sequence = 0;
  window.createChallengeGuestPicker = () => {
    const id = 'guest-picker-' + ++sequence;
    const normalize = name => name.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
    const isHead = name => /\bhead\b/i.test(name);
    const tableNumber = name => Number(name.match(/\d+/)?.[0] ?? Infinity);
    const formatTableLabel = name => isHead(name) ? 'Head Table' : Number.isFinite(tableNumber(name)) ? `Table ${tableNumber(name)}` : name;
    const compareTables = (a, b) => Number(isHead(b)) - Number(isHead(a)) || tableNumber(a) - tableNumber(b) || a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    const dialog = document.createElement('dialog'); dialog.className = 'challenge-seating-dialog';
    dialog.setAttribute('aria-labelledby', id);
    dialog.innerHTML = `<div class="challenge-heading"><h2 id="${id}">Choose guests</h2><button type="button" class="dance-text-button">Done</button></div><div class="challenge-dialog-body"><p class="dance-fine challenge-picker-help"></p><label class="challenge-picker-sort" for="${id}-sort">Sort guests by<select id="${id}-sort"><option value="name">First name</option><option value="table">Table</option></select></label><p class="dance-fine" role="status"></p><p class="challenge-picker-selected" aria-live="polite"></p><ul class="challenge-guest-list"></ul></div>`;
    document.body.append(dialog);
    const status = dialog.querySelector('[role="status"]'), list = dialog.querySelector('.challenge-guest-list');
    const sort = dialog.querySelector('select'), selectedCount = dialog.querySelector('.challenge-picker-selected');
    sort.value = 'table';
    let options, tables = [], request = 0, lock;
    function unlock() {
      if (!lock) return;
      const saved = lock; lock = null;
      document.body.style.cssText = saved.body;
      document.documentElement.style.cssText = saved.root;
      const behavior = document.documentElement.style.scrollBehavior;
      document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, saved.y);
      document.documentElement.style.scrollBehavior = behavior;
    }
    function countSelected() { selectedCount.textContent = options.onChange ? `${options.getSelected().length} selected` : ''; }
    function render() {
      list.replaceChildren(); countSelected();
      const rows = [...new Map(tables.flatMap(table => table.guests.map(name => ({ name, table: table.name }))).map(guest => [normalize(guest.name), guest])).values()];
      for (const name of options.getSelected()) {
        if (!rows.some(guest => normalize(guest.name) === normalize(name))) rows.push({ name, table: 'Previously saved' });
      }
      const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      rows.sort((a, b) => sort.value === 'table' ? compareTables(a.table, b.table) || byName(a, b) : byName(a, b));
      const selected = new Set(options.getSelected().map(normalize));
      const groups = new Map();
      if (sort.value === 'table') {
        for (const { table } of rows) {
          if (groups.has(table)) continue;
          const item = document.createElement('li'); item.className = 'challenge-table-group';
          const accordion = document.createElement('details');
          const summary = document.createElement('summary'); summary.textContent = formatTableLabel(table) || 'No table assigned';
          const guests = document.createElement('ul'); guests.className = 'challenge-table-guests';
          accordion.append(summary, guests); item.append(accordion); list.append(item);
          groups.set(table, guests);
        }
      }
      rows.forEach(({ name, table }) => {
        const item = document.createElement('li');
        const label = document.createElement(options.onChange ? 'label' : 'div'); label.className = 'challenge-guest-choice';
        if (options.onChange) {
          const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(normalize(name));
          checkbox.addEventListener('change', () => {
            const names = options.getSelected().filter(value => normalize(value) !== normalize(name));
            if (checkbox.checked) names.push(name);
            options.onChange(names); countSelected();
          });
          label.append(checkbox);
        }
        const text = document.createElement('span'); text.className = 'challenge-guest-name'; text.textContent = name;
        const tableLabel = document.createElement('small'); tableLabel.textContent = formatTableLabel(table);
        label.append(text); if (sort.value !== 'table') label.append(tableLabel);
        item.append(label); (groups.get(table) || list).append(item);
      });
      status.textContent = rows.length ? `${rows.length} guests` : 'Seating assignments have not been published yet.';
    }
    function loadTables() {
      return new Promise((resolve, reject) => {
        const callback = `guestPicker_${Date.now().toString(36)}_${++sequence}`;
        const script = document.createElement('script');
        const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
        const timer = setTimeout(() => { cleanup(); reject(new Error('The guest list could not be reached. Please try again.')); }, 20000);
        window[callback] = data => {
          cleanup();
          if (data?.ok && Array.isArray(data.tables)) resolve(data.tables);
          else reject(new Error('The guest list is temporarily unavailable. Please try again.'));
        };
        script.onerror = () => { cleanup(); reject(new Error('The guest list could not be reached.')); };
        const url = new URL(HOME_RSVP.scriptUrl);
        Object.entries({ feed: 'challenge-names', tables: '1', callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
        script.src = url.href; document.head.append(script);
      });
    }
    sort.addEventListener('change', render);
    dialog.addEventListener('close', () => { request++; unlock(); });
    dialog.querySelector('button').addEventListener('click', async () => {
      const onDone = options.onDone; dialog.close(); if (onDone) await onDone();
    });
    return {
      async open(settings) {
        if (dialog.open) return;
        options = { getSelected: () => [], ...settings };
        dialog.querySelector('h2').textContent = options.title || 'Choose guests';
        dialog.querySelector('.challenge-picker-help').textContent = options.help || 'Open a table, check the guests, then tap Done.';
        lock = { y: window.scrollY || 0, body: document.body.style.cssText, root: document.documentElement.style.cssText };
        document.documentElement.style.overflow = 'hidden';
        Object.assign(document.body.style, { position: 'fixed', top: `-${lock.y}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
        try { dialog.showModal(); } catch (error) { unlock(); throw error; }
        dialog.querySelector('.challenge-dialog-body').scrollTop = 0;
        render(); status.textContent = 'Loading guests…';
        const current = ++request;
        try { const loaded = await loadTables(); if (current !== request) return; tables = loaded; render(); }
        catch (error) { if (current === request) status.textContent = error.message; }
      }
    };
  };
})();

window.initTableHopper = ({ form, getEntry, saveEntry }) => {
  const saved = getEntry();
  const legacy = typeof saved?.answers?.[0] === 'string' ? saved.answers[0].split(',') : [];
  let names = [...new Set((Array.isArray(saved?.guestNames) ? saved.guestNames : legacy).filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()))];
  form.replaceChildren();
  const choose = document.createElement('button'); choose.type = 'button'; choose.className = 'dance-button'; choose.textContent = 'Choose guests';
  choose.setAttribute('aria-haspopup', 'dialog');
  const total = document.createElement('p'); total.className = 'challenge-name-total'; total.setAttribute('aria-live', 'polite');
  function render() { total.textContent = `Your running total: ${names.length} ${names.length === 1 ? 'guest' : 'guests'}`; }
  form.append(choose, total); render();
  const picker = window.createChallengeGuestPicker();
  choose.addEventListener('click', () => picker.open({
    title: 'Guests you talked to at other tables', getSelected: () => names,
    onChange: selected => {
      names = selected; render();
      saveEntry({ guestNames: names, answers: [names.join(', ')], complete: false });
    }
  }));
};
