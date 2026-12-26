(() => {
  "use strict";
  document.querySelector('.section-nav')?.prepend(document.querySelector('#challenges-page-title'));
  const activities = [
    { id: 'new-photo', timing: 'cocktail', title: 'New Friend Photo', description: 'Ask someone you just met to take a photo or record a short video together, then share it here.', fields: [], action: 'Share content' },
    { id: 'best-photobomb', timing: 'cocktail', title: 'Best Photobomb', description: 'Spotted a great photobomb in someone’s photo or video? Choose from all challenge uploads to nominate it here, or share a new one!', fields: [], action: 'Share content' },
    { id: 'live-music', timing: 'cocktail', title: 'Capture the Live Music', description: 'Snap a photo or record a short video of the band bringing the celebration to life, then share it here.', fields: [], action: 'Share content' },
    { id: 'hola', timing: 'cocktail', title: 'Say Hello to Someone in Another Language', description: 'Say hello to someone in a language other than your native language, then share a photo or a short video together. English speakers can try Spanish, and Spanish speakers can try English!', phrase: '¡Hola! Me llamo ___. Mucho gusto.', translation: 'Hello! My name is ___. Nice to meet you.', fields: [], action: 'Share content' },
    { id: 'introduction', timing: 'cocktail', title: 'Group Photo', description: 'Introduce two guests who haven’t met yet. Share how you know each person, then share a group photo or a short video together.', fields: [], action: 'Share content' },
    { id: 'clothespin', timing: 'pins', title: 'Pass the Clothespin · Photo Challenge', description: 'Spot someone wearing lots of clothespins? Ask them for a photo, capture their collection, and share it here!', rules: ['Play all evening: secretly attach your clothespin to another person’s clothing without them noticing. If you discover a pin on yourself, try to pass it along to someone else!', 'The goal is to get rid of your pins. The person with the most at the end loses.', 'Keep it gentle, respect anyone who opts out, and attach pins only to clothing.'], fields: [], action: 'Share content' },
    { id: 'advice', timing: 'dinner', title: 'A Little Wisdom', description: 'Ask someone at your table for one piece of advice for the newlyweds.', fields: ['Who shared it?', 'Their advice'] },
    { id: 'name-game', timing: 'dinner', title: 'How Many Can You Name?', description: 'Tap Choose guests beside a category to open the guest checklist. Sort by first name or table, then check the people you discover fit that category. Tap Done to return to your list and share your totals automatically. Keep adding names throughout the evening.', fields: [] },
    { id: 'visit', timing: 'after', title: 'Table Hopper', description: 'After food service, visit different tables and join the conversation. Use an extra chair at the end if one is available. Tap Choose guests to check off the people you talked to at other tables and watch your running total grow.', fields: [] },
    { id: 'generations', timing: 'after', title: 'Photo Hunt', description: 'Gather guests from different tables or multiple generations for a photo. Ask everyone first, and keep the photo on your phone for now.', fields: [], action: 'Mark photo taken' },
    { id: 'dance', timing: 'after', title: 'Share a Dance', description: 'Invite someone to join you on the dance floor. Any style and any level of experience welcome!', fields: [], action: 'Mark complete' }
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
    window.openGuideActivities?.();
    identitySection.hidden = false; nameForm.hidden = false;
    identitySection.scrollIntoView({ block: 'center', behavior: 'smooth' });
    nameInput.focus({ preventScroll: true });
    return false;
  };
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
    if (['new-photo', 'best-photobomb', 'introduction', 'hola', 'live-music', 'clothespin'].includes(a.id)) {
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
    if (index < 0) return;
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
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', event => {
      event.preventDefault(); select(panels[index].id);
      history.replaceState(null, '', '#' + panels[index].id);
    });
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault(); select(panels[next].id, true);
    });
  });
  const fromHash = () => { let id; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; } select(id); };
  select('cocktail'); fromHash();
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
  const intro = document.querySelector('.challenge-intro');
  if (!intro) return;
  function dismissIntro() {
    if (intro.getBoundingClientRect().bottom > 0) return;
    intro.hidden = true;
    window.removeEventListener('scroll', dismissIntro);
  }
  window.addEventListener('scroll', dismissIntro, { passive: true });
})();

// Keep progress and activity tabs within reach when the guest scrolls back up.
(() => {
  const toolbar = document.querySelector('.challenge-scroll-nav');
  const memories = document.querySelector('.challenge-quick-links');
  if (!toolbar) return;
  const measure = () => document.documentElement.style.setProperty(
    '--challenge-quick-links-height', '0px'
  );
  if (memories) new ResizeObserver(measure).observe(memories);
  measure();
  let previousY = Math.max(0, window.scrollY);
  let pending = false;
  window.addEventListener('scroll', () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const y = Math.max(0, window.scrollY);
      const delta = y - previousY;
      previousY = y;
      // The mobile header controller owns all three rows together.
      if (matchMedia('(max-width: 900px)').matches) return;
      // offsetTop is independent of the toolbar's hiding transform.
      const top = parseFloat(getComputedStyle(toolbar).top) || 0;
      const stuck = toolbar.offsetTop - y <= top + 1;
      if (delta < 0 || !stuck || y === 0) toolbar.classList.remove('is-scroll-hidden');
      else if (delta > 0 && !toolbar.querySelector(':focus-visible')) toolbar.classList.add('is-scroll-hidden');
    });
  }, { passive: true });
  toolbar.addEventListener('focusin', () => toolbar.classList.remove('is-scroll-hidden'));
})();

// On phones, hide both header rows on downward scroll and restore them on upward scroll.
(() => {
  const mobile = matchMedia('(max-width: 900px)');
  const body = document.body;
  const nav = document.querySelector('.section-nav');
  const memories = document.querySelector('.challenge-quick-links');
  const toolbar = document.querySelector('.challenge-scroll-nav');
  let anchor = Math.max(0, window.scrollY);
  let previousY = anchor;
  function reveal() {
    body.classList.remove('challenge-header-hidden');
    if (mobile.matches) toolbar?.classList.remove('is-scroll-hidden');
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
    // Leave the progress and tabs visible in their original place until sticky.
    const top = toolbar ? parseFloat(getComputedStyle(toolbar).top) || 0 : 0;
    const stuck = toolbar && toolbar.offsetTop - y <= top + 1;
    toolbar?.classList.toggle('is-scroll-hidden', delta > 0 && !!stuck);
    anchor = y;
  }
  window.addEventListener('scroll', scroll, { passive: true });
  mobile.addEventListener('change', () => { reveal(); anchor = Math.max(0, window.scrollY); });
  nav?.addEventListener('focusin', reveal);
  memories?.addEventListener('focusin', reveal);
  if (nav) new MutationObserver(() => { if (nav.classList.contains('is-menu-open')) reveal(); }).observe(nav, { attributes: true, attributeFilter: ['class'] });
})();

// Share one set of participation controls between the evening's activity groups.
(() => {
  const tools = document.querySelector('#guide-activity-tools');
  if (!tools) return;
  const groups = [...document.querySelectorAll('.guide-activities')];
  function attach(group) {
    group.querySelector('[data-activity-tools-slot]').append(tools);
    tools.hidden = false;
  }
  groups.forEach(group => group.addEventListener('toggle', () => {
    if (group.open) attach(group);
  }));
  window.addEventListener('guide-tab-change', () => {
    const group = groups.find(item => item.open && !item.closest('[role="tabpanel"]').hidden);
    if (group) attach(group);
  });
  window.openGuideActivities = () => {
    const group = groups.find(item => !item.closest('[role="tabpanel"]').hidden);
    if (group) { group.open = true; attach(group); }
  };
})();
