(() => {
  "use strict";
  document.querySelector('.section-nav')?.prepend(document.querySelector('#challenges-page-title'));
  const activities = [
    { id: 'name-game', timing: 'cocktail', title: 'Guest Connections', description: 'Pick a category and meet someone who fits. Ask their name and how they know Hope or Caleb, then tap Choose guests to add them to your list. Count people you have spoken with, rather than guesses. Tap Done to share your totals, and keep discovering connections all evening!', fields: [] },
    { id: 'introduction', timing: 'cocktail', title: 'Make an Introduction', description: 'Meet someone new, or introduce two guests who haven’t met. Share how you each know Hope or Caleb, then choose one favorite photo or short video together.', fields: [], action: 'Share content' },
    { id: 'live-music', timing: 'music', title: 'Capture the Live Music', description: 'Help us remember the musicians bringing the evening to life. Share one favorite photo or a video of up to 10 seconds of the performance.', fields: [], action: 'Share content' },
    { id: 'clothespin', timing: 'cocktail', title: 'Pass the Clothespin · All Evening', description: 'Optional photo bonus: spot someone with a growing clothespin collection? Ask for a photo and share your favorite shot here.', rules: ['Start during drinks and play all evening: secretly attach your clothespin to another person’s clothing without them noticing. If you discover a pin on yourself, try to pass it along!', 'The goal is to get rid of your pins. The person with the most at the end loses.', 'Keep it gentle, respect anyone who opts out, and attach pins only to clothing.'], fields: [], action: 'Share content' },
    { id: 'generations', timing: 'dinner', title: 'Generations Photo', description: 'Bring two or more generations together for a photo around the tables. Introduce anyone who hasn’t met, ask everyone before taking the picture, and have one person share the group’s favorite shot.', fields: [], action: 'Share content' },
    { id: 'dance', timing: 'after', title: 'Share a Dance', description: 'Invite someone to join you on the dance floor—perhaps a new friend or someone who hasn’t joined in yet. Any style and any level of experience welcome. Enjoy the dance; no photo needed!', fields: [], action: 'Mark complete' },
    { id: 'first-dance', timing: 'after', title: 'First Dance · Capture the Moment', description: 'If you’re taking pictures of Hope and Caleb’s first dance, share your single favorite photo or a ten-second video—a smile, a twirl, or a moment you’ll want to remember.', fields: [], action: 'Share content' },
    { id: 'sparkler-exit', timing: 'after', title: 'Sparkler Exit · Capture the Celebration', description: 'Help us remember Hope and Caleb’s sparkling send-off! Share your favorite photo or a short video of the sparkler exit.', fields: [], action: 'Share content' },
    { id: 'best-photobomb', timing: 'after', title: 'Best Photobomb · All-Evening Bonus', description: 'Caught a funny unexpected moment? Share your favorite photobomb from any part of the evening, or nominate one already in the challenge uploads. No need to upload the same photo twice!', fields: [], action: 'Share content' }
  ];
  const legacyKey = 'hope-caleb-challenges-v1';
  const normalizeName = value => String(value || '').trim().replace(/\s+/g, ' ');
  const identityKey = name => `${legacyKey}:${encodeURIComponent(normalizeName(name).toLocaleLowerCase())}`;
  const guest = getSavedRsvpLookupNames();
  const guestName = guest.firstName && guest.lastName ? normalizeName(guest.firstName + ' ' + guest.lastName) : '';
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
  const explicitIdentity = new URLSearchParams(window.location.search).has('firstName') || new URLSearchParams(window.location.search).has('lastName');
  state.name = guestName || (!explicitIdentity ? normalizeName(state.name) : '');
  if (!state.entries['name-game'] && typeof state.entries.pastors?.answers?.[0] === 'string') {
    const names = state.entries.pastors.answers[0].split(/[,\n]+/).map(name => name.trim()).filter(Boolean);
    state.entries['name-game'] = { lists: { pastors: names }, complete: names.length > 0 };
  }
  const status = document.querySelector('#challenge-status');
  const proposedName = state.name;
  state.name = '';
  const nameForm = document.querySelector('#challenge-name-form');
  const nameInput = nameForm.elements.firstName;
  nameForm.elements.firstName.value = guest.firstName || "";
  nameForm.elements.lastName.value = guest.lastName || "";
  nameForm.hidden = Boolean(state.name);
  const identitySection = document.querySelector('#challenge-identity');
  identitySection.hidden = Boolean(state.name);
  window.requireChallengeIdentity = () => {
    if (state.name) return true;
    identitySection.hidden = false; nameForm.hidden = false;
    identitySection.scrollIntoView({ block: 'center', behavior: 'smooth' });
    nameInput.focus({ preventScroll: true });
    return false;
  };
  if (guestName) {
    const danceLink = document.querySelector('.challenge-band a[href="dance-floor.html"]');
    const destination = danceLink ? new URL(danceLink.href) : null;
    for (const part of ['firstName', 'lastName']) {
      if (guest[part] && destination) destination.searchParams.set(part, guest[part]);
    }
    if (danceLink && destination) danceLink.href = destination.toString();
  }
  function persist(message) {
    try { localStorage.setItem(key, JSON.stringify(state)); status.textContent = message + ' Saved on this device.'; }
    catch { status.textContent = 'Browser storage is unavailable or full. Changes last only while this page stays open.'; }
    update();
  }
  function update() {
    document.querySelector('.challenge-quick-links').hidden = !state.name;
    document.querySelector('#challenge-signed-in-name').textContent = state.name;
    document.querySelector('.challenge-identity [data-clear-identity]').hidden = !state.name;
    const checkoffActivities = activities.filter(a => !['name-game', 'visit'].includes(a.id));
    document.querySelector('#progress-count').textContent = `${checkoffActivities.filter(a => state.entries[a.id]?.complete === true).length} of ${checkoffActivities.length} completed`;
    document.querySelector('#challenge-person').textContent = state.name ? `Progress for ${state.name}` : 'Save your name before completing an activity.';
    activities.forEach(a => {
      const complete = state.entries[a.id]?.complete === true;
      document.querySelector(`#${a.id}-status`).closest('.challenge-activity').classList.toggle('is-complete', complete);
      if (a.id === 'visit') {
        const entry = state.entries[a.id];
        const names = Array.isArray(entry?.guestNames) ? entry.guestNames : String(entry?.answers?.[0] || '').split(',').filter(name => name.trim());
        document.querySelector('#visit-status').textContent = `${names.length} ${names.length === 1 ? 'guest' : 'guests'}`;
        return;
      }
      if (a.id === 'name-game') {
        const lists = state.entries[a.id]?.lists || {};
        const count = Object.values(lists).reduce((sum, names) => sum + (Array.isArray(names) ? names.length : 0), 0);
        document.querySelector(`#${a.id}-status`).textContent = count ? `In progress · ${count} ${count === 1 ? 'name' : 'names'}` : 'Not started';
        return;
      }
      document.querySelector(`#${a.id}-status`).textContent = complete ? '✓ Completed' : '';
      const undo = document.querySelector(`#${a.id}-undo`);
      if (undo) undo.hidden = !complete;
    });
  }
  window.initChallengeIdentity({ form: nameForm, initialName: proposedName, onVerified: (confirmed, manual) => {
    if (manual) {
      useGuestNames(confirmed.firstName, confirmed.lastName);
      window.location.reload();
      return;
    }
    state.name = confirmed.name; key = identityKey(confirmed.name);
    identitySection.hidden = true; nameForm.hidden = true;
    update();
    window.dispatchEvent(new Event('challenge-identity-ready'));
  } });
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  activities.forEach(a => {
    const details = document.createElement('details');
    details.className = 'challenge-activity';
    // Only fixed activity copy is used in HTML; guest answers are assigned as values.
    details.innerHTML = `<summary>${a.title} <span id="${a.id}-status"></span></summary><p>${a.description}</p><form>${a.fields.map((label, i) => `<label for="${a.id}-${i}">${label}<${i || a.multiline ? 'textarea' : 'input'} id="${a.id}-${i}" name="answer${i}" maxlength="${i || a.multiline ? 600 : 100}" required ${i || a.multiline ? 'rows="3"></textarea>' : '>'}</label>`).join('')}<div class="challenge-actions"><button class="dance-button" type="submit">${a.action || 'Save & mark complete'}</button><button class="dance-text-button" type="button" id="${a.id}-undo" hidden>Undo completion</button></div></form>`;
    document.querySelector(`[data-challenge-list="${a.timing}"]`).append(details);
    if (a.rules) {
      const photoPrompt = details.querySelector('p');
      a.rules.forEach(rule => {
        const paragraph = document.createElement('p');
        paragraph.textContent = rule;
        details.insertBefore(paragraph, photoPrompt);
      });
    }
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
    if (a.id === 'visit') {
      window.initTableHopper({ form, getEntry: () => state.entries[a.id], saveEntry: entry => { state.entries[a.id] = entry; persist('Table Hopper total updated.'); } });
      return;
    }
    if (a.id === 'name-game') {
      window.initChallengeNames({ details, form, getName: () => state.name, getEntry: () => state.entries[a.id], saveEntry: (entry, message) => {
        state.entries[a.id] = entry; persist(message);
      } });
      return;
    }
    if (['introduction', 'best-photobomb', 'live-music', 'clothespin', 'generations', 'first-dance', 'sparkler-exit'].includes(a.id)) {
      window.initChallengePhotos({ details, form, challengeId: a.id, getName: () => state.name, onComplete: () => {
        state.entries[a.id] = { complete: true, answers: [] };
        persist(`${a.title} completed.`);
      } });
      details.querySelector(`#${a.id}-undo`).addEventListener('click', () => {
        state.entries[a.id] = { ...state.entries[a.id], complete: false };
        persist('Completion undone. Your shared content remains in the gallery.');
      });
      return;
    }
    fields.forEach((field, i) => {
      const value = state.entries[a.id]?.answers?.[i];
      field.value = typeof value === 'string' ? value : '';
      field.addEventListener('input', () => field.setCustomValidity(''));
    });
    let chooseNames;
    if (['hello', 'hola', 'advice'].includes(a.id)) {
      const nameField = fields[0];
      let selected = state.entries[a.id]?.guestNames || (a.id === 'hola' ? state.entries[a.id]?.names : null);
      if (!Array.isArray(selected)) selected = nameField.value.split(',').map(name => name.trim()).filter(Boolean);
      selected = selected.filter(name => typeof name === 'string' && name.trim());
      const originalLabel = nameField.parentElement;
      const group = document.createElement('div'); group.className = 'challenge-name-choice';
      const label = document.createElement('p'); label.textContent = a.fields[0];
      const display = document.createElement('p'); display.className = 'challenge-selected-names';
      chooseNames = document.createElement('button'); chooseNames.type = 'button'; chooseNames.className = 'dance-button'; chooseNames.textContent = 'Choose guests';
      chooseNames.setAttribute('aria-haspopup', 'dialog'); chooseNames.setAttribute('aria-label', `Choose guests for ${a.title}`);
      nameField.type = 'hidden'; nameField.required = false;
      function renderNames() {
        nameField.value = selected.join(', '); display.textContent = selected.length ? selected.join(', ') : 'No guests selected yet.';
      }
      renderNames();
      group.append(label, display, chooseNames, nameField); originalLabel.replaceWith(group);
      const guestPicker = window.createChallengeGuestPicker();
      chooseNames.addEventListener('click', () => guestPicker.open({
        title: a.title, getSelected: () => selected,
        onChange: names => {
          selected = names; renderNames();
          const previous = state.entries[a.id] || {};
          state.entries[a.id] = { ...previous, guestNames: selected, answers: fields.map(field => field.value.trim()), complete: ['hello', 'hola'].includes(a.id) ? selected.length > 0 : Boolean(previous.complete && selected.length), ...(a.id === 'hola' ? { names: selected } : {}) };
          persist(`${a.title}: guest list updated.`);
        }
      }));
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!state.name) { status.textContent = 'Please save your name first.'; nameInput.focus(); return; }
      const blank = fields.find(field => !field.value.trim());
      if (blank) {
        if (blank.type === 'hidden') { status.textContent = 'Choose at least one guest first.'; chooseNames.focus(); }
        else { blank.setCustomValidity('Please add a short answer.'); blank.reportValidity(); }
        return;
      }
      state.entries[a.id] = { ...state.entries[a.id], complete: true, answers: fields.map(f => f.value.trim()) };
      persist(`${a.title} completed.`);
    });
    details.querySelector(`#${a.id}-undo`)?.addEventListener('click', () => {
      state.entries[a.id] = { ...state.entries[a.id], complete: false };
      persist(`${a.title} completion undone.`);
    });
  });
  update();
})();

// Show one part of the evening at a time; keep links usable without JavaScript.
(() => {
  const navigation = document.querySelector('.challenge-tabs');
  if (!navigation) return;
  const tabs = [...navigation.querySelectorAll('a')];
  const panels = tabs.map(tab => document.querySelector(tab.getAttribute('href')));
  const cleanupStartsAt = Date.parse('2027-01-08T21:30:00-06:00');
  let coordinator = false;
  let identityRequest = 0;
  let checkedIdentity;
  navigation.setAttribute('role', 'tablist');
  tabs.forEach((tab, index) => {
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[index].id);
    panels[index].setAttribute('role', 'tabpanel');
    panels[index].setAttribute('aria-labelledby', tab.id);
    panels[index].tabIndex = 0;
  });
  function select(id, focus = false) {
    const index = panels.findIndex(panel => panel.id === id || panel.contains(document.getElementById(id)));
    if (index < 0 || tabs[index].hidden) return;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    window.dispatchEvent(new Event('guide-tab-change'));
    const target = document.getElementById(id);
    const group = target?.closest('.guide-activities');
    if (group) group.open = true;
    if (focus) tabs[index].focus();
  }
  window.selectChallengeTab = select;
  // Wait for sibling accordions to close before positioning the newly opened one.
  // Otherwise browser scroll anchoring can retain a position in the old content.
  document.addEventListener('toggle', event => {
    const opened = event.target;
    if (!opened.matches('details') || !opened.open ||
        !opened.closest('[role="tabpanel"]')) return;
    requestAnimationFrame(() => {
      if (!opened.open || opened.closest('[hidden]')) return;
      const summary = opened.querySelector(':scope > summary');
      if (!summary) return;
      document.body.classList.remove('challenge-header-hidden');
      const navHeight = navigation.getBoundingClientRect().height;
      const headerHeight = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue('--challenge-links-top')) || 0;
      window.scrollTo({
        top: Math.max(0, window.scrollY + summary.getBoundingClientRect().top - headerHeight - navHeight - 8),
        behavior: 'instant'
      });
    });
  }, true);
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', event => {
      event.preventDefault(); select(panels[index].id);
      history.replaceState(null, '', '#' + panels[index].id);
    });
    tab.addEventListener('keydown', event => {
      const visible = tabs.filter(item => !item.hidden);
      const position = visible.indexOf(tab);
      let next;
      if (event.key === 'ArrowRight') next = (position + 1) % visible.length;
      if (event.key === 'ArrowLeft') next = (position + visible.length - 1) % visible.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = visible.length - 1;
      if (next === undefined) return;
      event.preventDefault(); select(visible[next].getAttribute('href').slice(1), true);
    });
  });
  const fromHash = () => { let id; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; } select(id); };
  function updateAvailability() {
    const cleanupTime = Date.now() >= cleanupStartsAt;
    document.querySelector('#tab-cleanup').hidden = !cleanupTime && !coordinator;
    document.querySelector('#tab-cocktail').hidden = cleanupTime;
    const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');
    if (!selected || selected.hidden) {
      const hadFocus = selected === document.activeElement;
      select(cleanupTime ? 'cleanup' : 'cocktail', hadFocus);
      if (selected) history.replaceState(null, '', cleanupTime ? '#cleanup' : '#cocktail');
    }
    if (document.querySelector('#tab-cleanup').hidden) document.querySelector('#cleanup').hidden = true;
  }
  async function checkCoordinator() {
    const names = getSavedRsvpLookupNames();
    const identity = JSON.stringify(names);
    if (identity === checkedIdentity) return;
    checkedIdentity = identity;
    const request = ++identityRequest;
    coordinator = false;
    updateAvailability();
    if (!names.firstName || !names.lastName) return;
    try {
      const url = new URL('guest-schedule', HOME_RSVP.lookupUrl);
      url.searchParams.set('firstName', names.firstName);
      url.searchParams.set('lastName', names.lastName);
      const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
      const payload = await response.json();
      if (request !== identityRequest) return;
      coordinator = response.ok && payload.people?.length === 1 && payload.people[0].canCompleteTasks === true;
      updateAvailability();
      fromHash();
    } catch (_) { if (request === identityRequest) checkedIdentity = undefined; }
  }
  updateAvailability(); fromHash();
  checkCoordinator();
  setInterval(() => { updateAvailability(); checkCoordinator(); }, 1000);
  document.addEventListener('visibilitychange', () => { updateAvailability(); checkCoordinator(); });
  window.addEventListener('challenge-identity-ready', checkCoordinator);
  window.addEventListener('hashchange', fromHash);
  // Keep the memories row below the site's compact desktop or mobile header.
  const siteNav = document.querySelector('.section-nav');
  function offset() {
    const mobile = matchMedia('(max-width: 900px)').matches;
    const height = mobile ? 64 : siteNav?.classList.contains('section-nav--compact') ? siteNav.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--challenge-links-top', height + 'px');
  }
  if (siteNav) {
    new ResizeObserver(offset).observe(siteNav);
    new MutationObserver(offset).observe(siteNav, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('resize', offset); offset();
})();

// Dismiss the introduction for this page load once it is entirely above the viewport.
(() => {
  const intro = document.querySelector('.guide-welcome, .challenge-intro');
  if (!intro) return;
  function dismissIntro() {
    if (intro.getBoundingClientRect().bottom > 0) return;
    intro.hidden = true;
    window.removeEventListener('scroll', dismissIntro);
  }
  window.addEventListener('scroll', dismissIntro, { passive: true });
})();

// On phones, hide both header rows on downward scroll and restore them on upward scroll.
(() => {
  const mobile = matchMedia('(max-width: 900px)');
  const body = document.body;
  const nav = document.querySelector('.section-nav');
  const memories = document.querySelector('.challenge-quick-links');
  let anchor = Math.max(0, window.scrollY);
  let previousY = anchor;
  function reveal() {
    body.classList.remove('challenge-header-hidden');
  }
  function scroll() {
    const y = Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    const movingUp = y < previousY;
    previousY = y;
    if (movingUp || !mobile.matches || y < 80 || nav?.classList.contains('is-menu-open') ||
        nav?.querySelector(':focus-visible') || memories?.querySelector(':focus-visible')) {
      reveal(); anchor = y; return;
    }
    const delta = y - anchor;
    if (Math.abs(delta) < 10) return;
    body.classList.toggle('challenge-header-hidden', delta > 0);
    anchor = y;
  }
  window.addEventListener('scroll', scroll, { passive: true });
  mobile.addEventListener('change', () => { reveal(); anchor = Math.max(0, window.scrollY); });
  nav?.addEventListener('focusin', reveal);
  memories?.addEventListener('focusin', reveal);
  if (nav) new MutationObserver(() => { if (nav.classList.contains('is-menu-open')) reveal(); }).observe(nav, { attributes: true, attributeFilter: ['class'] });
})();
