(() => {
  const exactKey = value => String(value || '').normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const fold = value => exactKey(value).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N} ]/gu, '');
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  window.matchChallengeGuests = (query, guests) => {
    const exact = guests.filter(guest => exactKey(guest.name) === exactKey(query));
    if (exact.length === 1) return { exact: exact[0], suggestions: [] };
    const text = fold(query).slice(0, 200), parts = text.split(' '), last = parts.at(-1);
    if (text.length < 3) return { suggestions: [] };
    const suggestions = guests.map(guest => {
      const name = fold(guest.name);
      const edits = distance(text, name);
      const surname = fold(guest.lastName);
      const sameSurname = last.length >= 3 && surname === last;
      const close = edits <= Math.max(2, Math.floor(Math.max(text.length, name.length) * .25));
      const starts = name.startsWith(text) || (parts[0].length >= 2 && fold(guest.firstName).startsWith(parts[0]) && last.length >= 2 && surname.startsWith(last));
      return { guest, score: edits, include: close || starts || sameSurname };
    }).filter(row => row.include).sort((a, b) => a.score - b.score || a.guest.name.localeCompare(b.guest.name)).slice(0, 8).map(row => row.guest);
    return { suggestions };
  };
  let requestSequence = 0;
  window.initChallengeIdentity = ({ form, initialName, onVerified }) => {
    const status = document.createElement('p'); status.className = 'dance-fine'; status.setAttribute('role', 'status');
    const choices = document.createElement('div'); choices.className = 'challenge-identity-choices';
    form.append(status, choices);
    const submit = form.querySelector('[type="submit"]');
    let loading, directory, revision = 0;
    function loadGuests() {
      if (directory) return Promise.resolve(directory);
      if (loading) return loading;
      loading = new Promise((resolve, reject) => {
        const callback = 'challengeIdentity_' + Date.now().toString(36) + '_' + ++requestSequence;
        const script = document.createElement('script');
        const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
        const timer = setTimeout(() => { cleanup(); reject(new Error('The guest list could not be reached. Please try again.')); }, 20000);
        window[callback] = data => {
          cleanup();
          if (!data?.ok || !Array.isArray(data.guests)) { reject(new Error('The guest list is temporarily unavailable. Please try again.')); return; }
          directory = data.guests.filter(guest => typeof guest.name === 'string' && typeof guest.firstName === 'string' && typeof guest.lastName === 'string'); resolve(directory);
        };
        script.onerror = () => { cleanup(); reject(new Error('The guest list could not be reached. Please try again.')); };
        const url = new URL(HOME_RSVP.scriptUrl);
        Object.entries({ feed: 'challenge-guests', callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
        script.src = url.href; document.head.append(script);
      }).finally(() => { loading = null; });
      return loading;
    }
    async function check(query, manual) {
      const current = ++revision;
      choices.replaceChildren(); submit.disabled = true; status.textContent = 'Checking the guest list…';
      try {
        const result = window.matchChallengeGuests(query, await loadGuests());
        if (current !== revision) return;
        if (result.exact) { status.textContent = `Identified as ${result.exact.name}.`; onVerified(result.exact, manual); return; }
        status.textContent = result.suggestions.length ? 'Is one of these you? Confirm your name from the guest list.' : 'We couldn’t find a close match. Check your first and last name and try again. If you’re still missing, please ask the couple for help.';
        for (const guest of result.suggestions) {
          const choice = document.createElement('button'); choice.type = 'button'; choice.className = 'dance-button'; choice.textContent = `Yes, I’m ${guest.name}`;
          choice.addEventListener('click', () => { if (current === revision) onVerified(guest, true); }); choices.append(choice);
        }
      } catch (error) { if (current === revision) status.textContent = error.message; }
      finally { if (current === revision) submit.disabled = false; }
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const names = readGuestNameFields(form);
      if (!names.firstName || !names.lastName) return;
      void check(`${names.firstName} ${names.lastName}`, true);
    });
    form.addEventListener('input', () => { revision++; choices.replaceChildren(); status.textContent = ''; submit.disabled = false; });
    if (initialName) void check(initialName, false);
  };
})();
