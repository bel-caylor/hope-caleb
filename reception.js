(() => {
  'use strict';
  const screen = document.querySelector('#screen');
  const guide = screen.firstElementChild.cloneNode(true);
  const guideTitles = ['Find your table', 'Wedding Guide', 'Explore the Fun'];
  const status = document.querySelector('#status');
  const pauseButton = document.querySelector('#pause');
  let photos = [], tablePages = [], currentTables = [], slides = [{ type: 'guide', duration: 20000 }];
  let index = 0, timer, paused = false, controlsTimer, feedUrl, sequence = 0, loading = false;
  const transitions = [
    [{ opacity: 0 }, { opacity: 1 }],
    [{ opacity: 0, transform: 'translateX(3vw)' }, { opacity: 1, transform: 'translateX(0)' }],
    [{ opacity: 0, transform: 'translateX(-3vw)' }, { opacity: 1, transform: 'translateX(0)' }],
    [{ opacity: 0, transform: 'translateY(3vh)' }, { opacity: 1, transform: 'translateY(0)' }],
    [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'scale(1)' }],
    [{ opacity: .4, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }]
  ];
  let lastTransition = -1;
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  function tableCard(table) {
    const card = make('article', 'table-card');
    card.append(make('h3', '', table.name));
    const list = make('ul');
    table.guests.forEach(name => list.append(make('li', name.length > 24 ? 'long-name' : '', name)));
    card.append(list);
    return card;
  }

  const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  function surname(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length > 2 && /^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(parts[parts.length - 1])) parts.pop();
    return parts[parts.length - 1].replace(/,$/, '');
  }
  function compareGuests(a, b) {
    return nameOrder.compare(surname(a), surname(b)) || nameOrder.compare(a, b);
  }

  function fitGuideHeading() {
    const heading = screen.querySelector('.guide h1');
    if (!heading) return;
    // Measure the actual script font instead of estimating from characters.
    heading.style.fontSize = '100px';
    const text = document.createRange();
    text.selectNodeContents(heading);
    const width = text.getBoundingClientRect().width;
    if (!width) return;
    const size = heading.parentElement.clientWidth * .96 / width * 100;
    heading.style.fontSize = `${size}px`;
    const slide = heading.closest('.guide');
    const style = getComputedStyle(slide);
    const availableHeight = slide.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const overflow = heading.parentElement.getBoundingClientRect().height - availableHeight;
    if (overflow > 0) {
      const height = heading.getBoundingClientRect().height;
      heading.style.fontSize = `${Math.max(1, size * (height - overflow) / height)}px`;
    }
  }

  function rebuild() {
    const current = slides[index];
    const next = [];
    // Each group gets a photo and a QR slide, keeping the guide easy to find.
    const groups = Math.max(Math.ceil(photos.length / 2), tablePages.length, 1);
    for (let group = 0; group < groups; group++) {
      if (photos.length) next.push({ type: 'photo', src: photos[(group * 2) % photos.length], duration: 8000 });
      next.push({ type: 'guide', title: guideTitles[group % guideTitles.length], duration: 20000 });
      if (tablePages.length) next.push({ type: 'tables', page: group % tablePages.length, duration: 25000 });
      if (photos.length > 1) next.push({ type: 'photo', src: photos[(group * 2 + 1) % photos.length], duration: 8000 });
    }
    slides = next;
    // Keep the displayed slide and navigation in sync when seating arrives.
    const currentIndex = slides.findIndex(slide => slide.type === current.type
      && slide.src === current.src && slide.page === current.page && slide.title === current.title);
    index = currentIndex >= 0 ? currentIndex : Math.min(index, slides.length - 1);
    document.querySelector('#position').textContent = `${index + 1} / ${slides.length}`;
  }

  function render(transition = false) {
    clearTimeout(timer);
    const slide = slides[index];
    let content;
    document.body.classList.toggle('is-photo', slide.type === 'photo');
    if (slide.type === 'guide') {
      content = guide.cloneNode(true);
      content.querySelector('h1').textContent = slide.title || guideTitles[0];
    }
    if (slide.type === 'photo') {
      content = make('section', 'slide photo');
      const background = make('img', 'backdrop'); background.src = slide.src; background.alt = '';
      const image = make('img'); image.src = slide.src; image.alt = 'Hope and Caleb, memories together';
      image.onerror = () => { if (screen.contains(image)) advance(1); };
      content.append(background, image);
      const welcome = make('div', 'photo-welcome');
      welcome.append(make('p', 'photo-welcome__names', 'Hope & Caleb'), make('p', 'photo-welcome__message', 'Welcome to our wedding'));
      content.append(welcome);
    }
    if (slide.type === 'tables') {
      content = make('section', 'slide tables');
      const header = make('header');
      header.append(make('h2', '', 'Find your table'), make('p', '', `Seating ${slide.page + 1} / ${tablePages.length} · Full names listed below`));
      const grid = make('div', 'table-grid');
      const headTable = tablePages[slide.page].every(table => /^Head Table(?:\s|$)/.test(table.name));
      if (headTable) {
        content.classList.add('tables--head');
        grid.style.setProperty('--head-columns', tablePages[slide.page].length);
      }
      const flourish = make('img', 'head-flourish');
      flourish.src = 'images/ornament-floral-left.svg';
      flourish.alt = ''; flourish.setAttribute('aria-hidden', 'true');
      content.append(flourish);
      for (const table of tablePages[slide.page]) {
        grid.append(tableCard(table));
      }
      content.append(header, grid);
    }
    screen.replaceChildren(content);
    fitGuideHeading();
    if (transition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const choices = transitions.map((_, i) => i).filter(i => i !== lastTransition);
      lastTransition = choices[Math.floor(Math.random() * choices.length)];
      content.animate(transitions[lastTransition], { duration: 700, easing: 'ease-out' });
    }
    if (slide.type === 'photo' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const zoom = content.querySelector('img:not(.backdrop)').animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }],
        { duration: slide.duration, easing: 'linear', fill: 'forwards' }
      );
      if (paused) zoom.pause();
    }
    document.querySelector('#caption').textContent = slide.type === 'photo' ? '' : slide.type === 'tables' ? 'Scan the QR slide for the wedding guide' : 'Hope & Caleb · Welcome to our wedding';
    document.querySelector('#position').textContent = `${index + 1} / ${slides.length}`;
    const progress = document.querySelector('.progress');
    progress.getAnimations().forEach(animation => animation.cancel());
    if (!paused) {
      progress.animate([{ width: '0%' }, { width: '100%' }], { duration: slide.duration, fill: 'forwards' });
      timer = setTimeout(() => advance(1), slide.duration);
    }
    // Decode the upcoming photograph before it is displayed.
    const nextPhoto = slides.slice(index + 1).find(item => item.type === 'photo');
    if (nextPhoto) { const image = new Image(); image.src = nextPhoto.src; }
  }
  function advance(direction) { index = (index + direction + slides.length) % slides.length; render(true); }
  function togglePause() {
    paused = !paused;
    pauseButton.textContent = paused ? 'Play' : 'Pause';
    pauseButton.setAttribute('aria-pressed', String(paused));
    render();
  }
  function showControls() {
    document.body.classList.add('show-controls');
    clearTimeout(controlsTimer);
    controlsTimer = setTimeout(() => document.body.classList.remove('show-controls'), 4500);
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { status.textContent = 'Use your browser’s full-screen option.'; }
  }
  // Measure actual text wrapping at the TV's size before splitting a table.
  function paginate(tables) {
    const cards = [];
    const sorted = tables.map(table => ({ ...table,
      name: /\bhead\b/i.test(table.name) ? 'Head Table' : `Table ${table.name.match(/\d+/)?.[0] || ''}`.trim(),
      guests: [...table.guests].sort(compareGuests) }))
      .sort((a, b) => Number(/head/i.test(b.name)) - Number(/head/i.test(a.name)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    const probe = make('section', 'slide tables');
    probe.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;height:100dvh';
    probe.setAttribute('aria-hidden', 'true');
    const header = make('header');
    header.append(make('h2', '', 'Find your table'), make('p', '', 'Seating 1 / 1 · Full names listed below'));
    const grid = make('div', 'table-grid');
    probe.append(header, grid); document.body.append(probe);
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const rows = Math.ceil(4 / columns);
    const height = (grid.clientHeight - (rows - 1) * parseFloat(getComputedStyle(grid).rowGap)) / rows;
    function fits(table) {
      const card = tableCard(table); grid.replaceChildren(card);
      return card.getBoundingClientRect().height <= height;
    }
    for (const table of sorted) {
      if (fits(table)) { cards.push(table); continue; }
      let guests = [], parts = [];
      for (const name of table.guests) {
        if (guests.length && !fits({ name: `${table.name} (99/99)`, guests: [...guests, name] })) {
          parts.push(guests); guests = [];
        }
        guests.push(name);
      }
      if (guests.length) parts.push(guests);
      // Move names across adjacent boundaries until the columns are as even as
      // the actual wrapped text allows, preserving the surname order.
      let balanced = false;
      while (!balanced) {
        balanced = true;
        for (let i = 0; i < parts.length - 1; i++) {
          const left = parts[i], right = parts[i + 1];
          if (left.length > right.length + 1 && fits({ name: `${table.name} (99/99)`, guests: [left[left.length - 1], ...right] })) {
            right.unshift(left.pop()); balanced = false;
          } else if (right.length > left.length + 1 && fits({ name: `${table.name} (99/99)`, guests: [...left, right[0]] })) {
            left.push(right.shift()); balanced = false;
          }
        }
      }
      parts.forEach((part, i) => cards.push({ name: table.name + (parts.length > 1 ? ` (${i + 1}/${parts.length})` : ''), guests: part }));
    }
    probe.remove();
    const pages = [];
    let page = [];
    const selectedGroups = [[5, 8, 9, 10], [6, 7]].map(numbers => {
      const group = cards.filter(card => numbers.includes(Number(card.name.match(/^Table (\d+)/)?.[1])));
      return numbers.every(number => group.some(card => new RegExp(`^Table ${number}(?:\\s|$)`).test(card.name)))
        && group.length <= 4 ? group : [];
    }).filter(group => group.length);
    const placed = new Set();
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      if (placed.has(card)) continue;
      const selectedGroup = selectedGroups.find(group => group.includes(card));
      if (selectedGroup) {
        if (page.length) { pages.push(page); page = []; }
        pages.push(selectedGroup);
        selectedGroup.forEach(member => placed.add(member));
        continue;
      }
      if (/^Head Table(?:\s|$)/.test(card.name)) {
        if (page.length && !/^Head Table(?:\s|$)/.test(page[0].name)) { pages.push(page); page = []; }
        page.push(card);
        if (page.length === 4 || !/^Head Table(?:\s|$)/.test(cards[i + 1]?.name || '')) { pages.push(page); page = []; }
        continue;
      }
      page.push(card);
      if (page.length === 4) { pages.push(page); page = []; }
    }
    if (page.length) pages.push(page);
    return pages;
  }
  function loadTables() {
    if (!feedUrl || loading) return;
    loading = true;
    const button = document.querySelector('#refresh'); button.disabled = true;
    const callback = `receptionTables_${Date.now()}_${++sequence}`;
    const script = document.createElement('script');
    const cleanup = () => {
      clearTimeout(timeout); script.remove(); delete window[callback]; loading = false; button.disabled = false;
    };
    const fail = () => { cleanup(); status.textContent = tablePages.length ? 'Could not refresh. Keeping the last seating list; retrying automatically.' : 'Tables unavailable. Scan the QR code; retrying automatically.'; };
    const timeout = setTimeout(fail, 20000);
    window[callback] = data => {
      if (!data?.ok || !Array.isArray(data.tables) || !data.tables.every(table => typeof table.name === 'string' && Array.isArray(table.guests) && table.guests.every(name => typeof name === 'string'))) { fail(); return; }
      cleanup();
      currentTables = data.tables;
      tablePages = paginate(currentTables);
      status.textContent = tablePages.length ? 'Tables updated. Refreshes every 5 minutes.' : 'Table assignments have not been published yet.';
      // Apply refreshed seating at the next transition without interrupting reading.
      rebuild(); index %= slides.length;
    };
    script.onerror = fail;
    const url = new URL(feedUrl);
    Object.entries({ feed: 'challenge-names', tables: '1', callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
    script.src = url.href; document.head.append(script);
  }
  document.querySelector('#previous').onclick = () => advance(-1);
  document.querySelector('#next').onclick = () => advance(1);
  pauseButton.onclick = togglePause;
  document.querySelector('#fullscreen').onclick = fullscreen;
  document.querySelector('#refresh').onclick = loadTables;
  let resizeTimer;
  function refreshLayout() {
    fitGuideHeading();
    if (!currentTables.length) return;
    tablePages = paginate(currentTables); rebuild(); index %= slides.length; render();
  }
  document.fonts?.ready.then(refreshLayout);
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(refreshLayout, 150);
  });
  document.addEventListener('pointermove', showControls);
  document.addEventListener('pointerdown', showControls);
  document.addEventListener('keydown', event => {
    showControls();
    if (event.target.closest('button, a, input')) return;
    if (event.key === 'ArrowRight') advance(1);
    if (event.key === 'ArrowLeft') advance(-1);
    if (event.code === 'Space') { event.preventDefault(); togglePause(); }
    if (event.key.toLowerCase() === 'f') fullscreen();
  });
  let wakeLock;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch { /* Some TVs do not support wake locks. */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  keepAwake(); showControls(); render();
  fetch('reception-data.json', { cache: 'no-store' }).then(response => {
    if (!response.ok) throw new Error('Missing slideshow configuration');
    return response.json();
  }).then(data => {
    photos = data.photos; feedUrl = data.feedUrl;
    rebuild(); index = 0; render(); loadTables();
    setInterval(loadTables, 5 * 60 * 1000);
  }).catch(() => { status.textContent = 'Slideshow could not load. Reload this page to retry.'; showControls(); });
})();
