(() => {

  const list = document.querySelector('[data-seating-tables]');

  const status = document.querySelector('[data-seating-status]');

  const refresh = document.querySelector('[data-seating-refresh]');

  if (!list || !status || !refresh) return;
  const personal = document.querySelector('[data-seating-personal]');
  const nameForm = document.querySelector('#seating-name-form');
  if (nameForm) {
    const identity = getSavedRsvpLookupNames();
    nameForm.hidden = Boolean(identity.firstName && identity.lastName);
    nameForm.elements.firstName.value = identity.firstName || '';
    nameForm.elements.lastName.value = identity.lastName || '';
    window.initChallengeIdentity({ form: nameForm, initialName: '', onVerified: guest => {
      useGuestNames(guest.firstName, guest.lastName);
      history.replaceState(null, '', location.pathname + location.search + '#dinner-seating');
      window.location.reload();
    } });
    if (location.hash === '#dinner-seating') document.querySelector('#dinner-seating').open = true;
  }

  let currentTables = [];
  const normalize = name => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  function highlightGuest() {
    const identity = getSavedRsvpLookupNames();
    const fullName = identity.firstName && identity.lastName ? normalize(identity.firstName + ' ' + identity.lastName) : '';
    const matches = fullName ? currentTables.filter(table => table.guests.some(name => normalize(name) === fullName)) : [];
    list.querySelectorAll('.seating-table').forEach((card, i) => {
      const mine = matches.length === 1 && currentTables[i] === matches[0];
      card.classList.toggle('seating-table--yours', mine);
      card.querySelectorAll('li').forEach((guest, j) => {
        const you = !!fullName && normalize(currentTables[i].guests[j]) === fullName;
        guest.classList.toggle('seating-guest--you', you);
        guest.textContent = displayName(currentTables[i].guests[j]) + (you ? ' (you)' : '');
      });
    });
    if (personal) personal.textContent = matches.length === 1 ? 'Your table: ' + tableLabel(matches[0].name) : !fullName ? 'Find your name in the tables below. If you’ve saved your guest identity, your table will appear here automatically.' : matches.length > 1 ? 'Your name appears more than once. Please check with the couple to confirm your table.' : 'Your table assignment is not available yet. Browse the tables below or check back soon.';
  }

  const isHead = name => /\bhead\b/i.test(name);

  const number = name => Number(name.match(/\d+/)?.[0] ?? Infinity);

  const tableLabel = name => isHead(name) ? 'Head Table' : Number.isFinite(number(name)) ? `Table ${number(name)}` : name;

  const compare = (a, b) => Number(isHead(b.name)) - Number(isHead(a.name)) || number(a.name) - number(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

  function displayName(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length < 2) return parts[0] || '';
    const last = parts.pop();
    return `${parts.join(' ')} ${Array.from(last)[0]}.`;
  }
  let sequence = 0;

  function loadTables() {

    return new Promise((resolve, reject) => {

      const callback = `seating_${Date.now().toString(36)}_${++sequence}`;

      const script = document.createElement('script');

      const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };

      const fail = () => { cleanup(); reject(new Error('Table assignments could not be loaded. Please tap Refresh tables to try again.')); };

      const timer = setTimeout(fail, 20000);

      window[callback] = data => {

        cleanup();

        if (data?.ok && Array.isArray(data.tables) && data.tables.every(table => typeof table.name === 'string' && Array.isArray(table.guests) && table.guests.every(name => typeof name === 'string'))) resolve(data.tables);

        else reject(new Error('Table assignments are temporarily unavailable. Please try again.'));

      };

      script.onerror = fail;

      const url = new URL(HOME_RSVP.scriptUrl);

      Object.entries({ feed: 'challenge-names', tables: '1', callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));

      script.src = url.href;

      document.head.append(script);

    });

  }

  async function load() {

    refresh.disabled = true;

    list.setAttribute('aria-busy', 'true');

    status.textContent = 'Loading table assignments…';

    try {

      const tables = (await loadTables()).sort(compare);

      const cards = tables.map(table => {

        const card = document.createElement('article');

        card.className = 'seating-table' + (isHead(table.name) ? ' seating-table--head' : '');

        const heading = document.createElement('h3'); heading.textContent = tableLabel(table.name); card.append(heading);

        if (table.guests.length) {

          const guests = document.createElement('ul');

          table.guests.forEach(name => { const guest = document.createElement('li'); guest.textContent = displayName(name); guests.append(guest); });

          card.append(guests);

        } else {

          const empty = document.createElement('p'); empty.textContent = 'Guest assignments coming soon.'; card.append(empty);

        }

        return card;

      });

      currentTables = tables;
      list.replaceChildren(...cards);
      highlightGuest();

      status.textContent = tables.length ? 'Head table first, followed by tables in number order.' : 'Table assignments have not been published yet. Please check back soon.';

    } catch (error) { status.textContent = error.message; }

    finally { refresh.disabled = false; list.setAttribute('aria-busy', 'false'); }

  }

  refresh.addEventListener('click', load);
  window.addEventListener('challenge-identity-ready', highlightGuest);
  window.addEventListener('storage', highlightGuest);

  load();

})();
