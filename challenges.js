(() => {
  "use strict";
  document.querySelector('.section-nav')?.prepend(document.querySelector('#challenges-page-title'));
  const activities = [
    { id: 'hello', timing: 'cocktail', title: 'Meet & Mingle', description: 'Say hello to someone you haven’t met, especially someone from the other family.', fields: ['Their first name'] },
    { id: 'introduction', timing: 'cocktail', title: 'Make an Introduction', description: 'Introduce two guests who haven’t met yet. Share how you know each person to get the conversation started.', fields: [], action: 'Made an introduction' },
    { id: 'hola', timing: 'cocktail', title: 'Say Hola', description: 'Greet or chat with someone in a language that isn’t your native language. Then ask them to add their name to your list below. English speakers can try Spanish, and Spanish speakers can try English!', phrase: '¡Hola! Me llamo ___. Mucho gusto.', translation: 'Hello! My name is ___. Nice to meet you.', fields: ['Ask the person you greeted to add their name'], action: 'Add to my list' },
    { id: 'new-photo', timing: 'cocktail', title: 'A New-Friend Photo', description: 'Ask someone you just met to take a photo together, then share it here.', fields: [], action: 'Share photo' },
    { id: 'advice', timing: 'dinner', title: 'A Little Wisdom', description: 'Ask someone at your table for one piece of advice for the newlyweds.', fields: ['Who shared it?', 'Their advice'] },
    { id: 'name-game', timing: 'dinner', title: 'How Many Can You Name?', description: 'Tap Choose guests beside a category to open the guest checklist. Sort by first name or table, then check the people you discover fit that category. Tap Done to return and see their names in your list. Keep adding names throughout the evening, and tap Save my lists to update your shared totals.', fields: [] },
    { id: 'visit', timing: 'after', title: 'Table Hopper', description: 'After food service, visit a different table. Use an extra chair at the end if one is available, and join the conversation.', fields: ['Someone you met', 'Something you talked about'] },
    { id: 'generations', timing: 'after', title: 'Photo Hunt', description: 'Gather guests from different tables or multiple generations for a photo. Ask everyone first, and keep the photo on your phone for now.', fields: [], action: 'Mark photo taken' },
    { id: 'dance', timing: 'after', title: 'Share a Dance', description: 'Invite someone to join you on the dance floor. Any style and any level of experience welcome!', fields: [], action: 'Mark complete' }
  ];
  const legacyKey = 'hope-caleb-challenges-v1';
  const normalizeName = value => String(value || '').trim().replace(/\s+/g, ' ');
  const identityKey = name => `${legacyKey}:${encodeURIComponent(normalizeName(name).toLocaleLowerCase())}`;
  const params = new URLSearchParams(window.location.search);
  const hasUrlName = params.has('firstName') || params.has('lastName');
  // Use the site's existing guest context (URL first, then its saved RSVP name).
  const guest = hasUrlName
    ? { firstName: params.get('firstName'), lastName: params.get('lastName') }
    : getSavedRsvpLookupNames();
  const guestName = normalizeName([guest.firstName, guest.lastName].filter(Boolean).join(' '));
  let key = guestName ? identityKey(guestName) : legacyKey;
  let state = { name: '', entries: {} };
  try {
    let saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved && guestName) {
      const legacy = JSON.parse(localStorage.getItem(legacyKey) || 'null');
      if (normalizeName(legacy?.name).toLocaleLowerCase() === guestName.toLocaleLowerCase()) saved = legacy;
    }
    if (saved && typeof saved.name === 'string' && saved.entries && typeof saved.entries === 'object' && !Array.isArray(saved.entries)) state = saved;
  } catch { /* The page still works when storage is unavailable. */ }
  if (guestName) state.name = guestName;
  if (!state.entries['name-game'] && typeof state.entries.pastors?.answers?.[0] === 'string') {
    const names = state.entries.pastors.answers[0].split(/[,\n]+/).map(name => name.trim()).filter(Boolean);
    state.entries['name-game'] = { lists: { pastors: names }, complete: names.length > 0 };
  }
  const status = document.querySelector('#challenge-status');
  const nameInput = document.querySelector('#challenge-name');
  const nameForm = document.querySelector('#challenge-name-form');
  nameInput.value = state.name;
  nameForm.hidden = Boolean(state.name);
  if (guestName) {
    const danceLink = document.querySelector('.challenge-band a[href="dance-floor.html"]');
    const destination = new URL(danceLink.href);
    for (const part of ['firstName', 'lastName']) {
      if (guest[part]) destination.searchParams.set(part, guest[part]);
    }
    danceLink.href = destination.toString();
  }
  function persist(message) {
    try { localStorage.setItem(key, JSON.stringify(state)); status.textContent = message + ' Saved on this device.'; }
    catch { status.textContent = 'Browser storage is unavailable or full. Changes last only while this page stays open.'; }
    update();
  }
  function update() {
    const checkoffActivities = activities.filter(a => a.id !== 'name-game');
    document.querySelector('#progress-count').textContent = `${checkoffActivities.filter(a => state.entries[a.id]?.complete === true).length} of ${checkoffActivities.length} completed`;
    document.querySelector('#challenge-person').textContent = state.name ? `Progress for ${state.name}` : 'Save your name before completing an activity.';
    activities.forEach(a => {
      if (a.id === 'name-game') {
        const lists = state.entries[a.id]?.lists || {};
        const count = Object.values(lists).reduce((sum, names) => sum + (Array.isArray(names) ? names.length : 0), 0);
        document.querySelector(`#${a.id}-status`).textContent = count ? `In progress · ${count} ${count === 1 ? 'name' : 'names'}` : 'Not started';
        return;
      }
      const complete = state.entries[a.id]?.complete === true;
      document.querySelector(`#${a.id}-status`).textContent = complete ? '✓ Completed' : 'To try';
      const undo = document.querySelector(`#${a.id}-undo`);
      if (undo) undo.hidden = !complete;
    });
  }
  nameForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!nameInput.value.trim()) { nameInput.setCustomValidity('Please enter your name.'); nameInput.reportValidity(); return; }
    state.name = normalizeName(nameInput.value);
    key = identityKey(state.name);
    nameForm.hidden = true;
    persist('Name updated.');
  });
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  activities.forEach(a => {
    const details = document.createElement('details');
    details.className = 'challenge-activity';
    // Only fixed activity copy is used in HTML; guest answers are assigned as values.
    details.innerHTML = `<summary>${a.title} <span id="${a.id}-status"></span></summary><p>${a.description}</p><form>${a.fields.map((label, i) => `<label for="${a.id}-${i}">${label}<${i || a.multiline ? 'textarea' : 'input'} id="${a.id}-${i}" name="answer${i}" maxlength="${i || a.multiline ? 600 : 100}" required ${i || a.multiline ? 'rows="3"></textarea>' : '>'}</label>`).join('')}<div class="challenge-actions"><button class="dance-button" type="submit">${a.action || 'Save & mark complete'}</button><button class="dance-text-button" type="button" id="${a.id}-undo" hidden>Undo completion</button></div></form>`;
    document.querySelector(`[data-challenge-list="${a.timing}"]`).append(details);
    if (a.phrase) {
      const phrase = document.createElement('p');
      const spanish = document.createElement('strong');
      spanish.lang = 'es';
      spanish.textContent = a.phrase;
      const translation = document.createElement('span');
      translation.textContent = a.translation;
      phrase.append(spanish, document.createElement('br'), translation);
      details.insertBefore(phrase, details.querySelector('form'));
    }
    const form = details.querySelector('form');
    const fields = [...form.querySelectorAll('input, textarea')];
    if (a.id === 'name-game') {
      window.initChallengeNames({ details, form, getName: () => state.name, getEntry: () => state.entries[a.id], saveEntry: (entry, message) => {
        state.entries[a.id] = entry; persist(message);
      } });
      return;
    }
    let renderGreetings = () => {};
    if (a.id === 'hola') {
      const heading = document.createElement('h3');
      heading.textContent = 'People I greeted in another language';
      const list = document.createElement('ul');
      list.setAttribute('aria-label', 'People you greeted');
      const empty = document.createElement('p');
      empty.className = 'dance-fine';
      empty.textContent = 'Your list will grow as you meet people. Names are saved on this device.';
      details.append(heading, empty, list);
      renderGreetings = () => {
        const names = Array.isArray(state.entries.hola?.names) ? state.entries.hola.names.filter(name => typeof name === 'string' && name.trim()) : [];
        list.replaceChildren();
        empty.hidden = names.length > 0;
        names.forEach((name, index) => {
          const item = document.createElement('li');
          const label = document.createElement('span');
          label.textContent = name;
          const remove = document.createElement('button');
          remove.type = 'button'; remove.className = 'dance-text-button';
          remove.textContent = 'Remove';
          remove.setAttribute('aria-label', `Remove ${name} from your greeting list`);
          remove.style.marginLeft = '16px';
          remove.addEventListener('click', () => {
            const remaining = names.filter((_, i) => i !== index);
            state.entries.hola = { complete: remaining.length > 0, answers: [], names: remaining };
            renderGreetings(); persist('Name removed from your greeting list.');
          });
          item.append(label, remove); list.append(item);
        });
      };
      renderGreetings();
    }
    if (a.id === 'new-photo') {
      window.initChallengePhotos({ details, form, getName: () => state.name, onComplete: () => {
        state.entries[a.id] = { complete: true, answers: [] };
        persist('New-Friend Photo completed.');
      } });
      details.querySelector(`#${a.id}-undo`).addEventListener('click', () => {
        state.entries[a.id] = { ...state.entries[a.id], complete: false };
        persist('Completion undone. Your shared photos remain in the gallery.');
      });
      return;
    }
    fields.forEach((field, i) => {
      const value = state.entries[a.id]?.answers?.[i];
      field.value = typeof value === 'string' ? value : '';
      field.addEventListener('input', () => field.setCustomValidity(''));
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!state.name) { status.textContent = 'Please save your name first.'; nameInput.focus(); return; }
      const blank = fields.find(field => !field.value.trim());
      if (blank) { blank.setCustomValidity('Please add a short answer.'); blank.reportValidity(); return; }
      if (a.id === 'hola') {
        const names = Array.isArray(state.entries.hola?.names) ? state.entries.hola.names.filter(name => typeof name === 'string' && name.trim()) : [];
        state.entries.hola = { complete: true, answers: [], names: [...names, fields[0].value.trim()] };
        fields[0].value = '';
        renderGreetings(); persist('Name added to your greeting list.');
        fields[0].focus();
        return;
      }
      state.entries[a.id] = { complete: true, answers: fields.map(f => f.value.trim()) };
      persist(`${a.title} completed.`);
    });
    details.querySelector(`#${a.id}-undo`).addEventListener('click', () => {
      state.entries[a.id] = { ...state.entries[a.id], complete: false };
      persist(`${a.title} marked as still to try.`);
    });
  });
  update();
})();
