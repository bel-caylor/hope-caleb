(() => {
  'use strict';
  const screen = document.querySelector('#screen');
  const guide = screen.firstElementChild.cloneNode(true);
  const status = document.querySelector('#status');
  const pauseButton = document.querySelector('#pause');
  let photos = [], tablePages = [], slides = [{ type: 'guide', duration: 20000 }];
  let index = 0, timer, paused = false, controlsTimer, feedUrl, sequence = 0, loading = false;
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  function rebuild() {
    const next = [];
    // Each group gets a photo and a QR slide, keeping the guide easy to find.
    const groups = Math.max(Math.ceil(photos.length / 2), tablePages.length, 1);
    for (let group = 0; group < groups; group++) {
      if (photos.length) next.push({ type: 'photo', src: photos[(group * 2) % photos.length], duration: 8000 });
      next.push({ type: 'guide', duration: 20000 });
      if (tablePages.length) next.push({ type: 'tables', page: group % tablePages.length, duration: 25000 });
      if (photos.length > 1) next.push({ type: 'photo', src: photos[(group * 2 + 1) % photos.length], duration: 8000 });
    }
    slides = next;
  }

  function render() {
    clearTimeout(timer);
    const slide = slides[index];
    let content;
    document.body.classList.toggle('is-photo', slide.type === 'photo');
    if (slide.type === 'guide') content = guide.cloneNode(true);
    if (slide.type === 'photo') {
      content = make('section', 'slide photo');
      const background = make('img', 'backdrop'); background.src = slide.src; background.alt = '';
      const image = make('img'); image.src = slide.src; image.alt = 'Hope and Caleb, memories together';
      image.onerror = () => { if (screen.contains(image)) advance(1); };
      content.append(background, image);
    }
    if (slide.type === 'tables') {
      content = make('section', 'slide tables');
      const header = make('header');
      header.append(make('h2', '', 'Find your table'), make('p', '', `Seating ${slide.page + 1} / ${tablePages.length} · Full names listed below`));
      const grid = make('div', 'table-grid');
      for (const table of tablePages[slide.page]) {
        const card = make('article', 'table-card');
        card.append(make('h3', '', table.name));
        const list = make('ul');
        table.guests.forEach(name => list.append(make('li', name.length > 24 ? 'long-name' : '', name)));
        card.append(list); grid.append(card);
      }
      content.append(header, grid);
    }
    screen.replaceChildren(content);
    document.querySelector('#caption').textContent = slide.type === 'tables' ? 'Scan the QR slide for the wedding guide' : 'Hope & Caleb · Welcome to our wedding';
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
  function advance(direction) { index = (index + direction + slides.length) % slides.length; render(); }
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
  // Split large tables too: no guest is dropped to make a page fit.
  function paginate(tables) {
    const cards = [];
    const sorted = [...tables].sort((a, b) => Number(/head/i.test(b.name)) - Number(/head/i.test(a.name)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const table of sorted) {
      let guests = [], lines = 0, parts = [];
      for (const name of table.guests) {
        const cost = Math.max(1, Math.ceil(name.length / 21));
        if (lines + cost > 10 && guests.length) { parts.push(guests); guests = []; lines = 0; }
        guests.push(name); lines += cost;
      }
      if (guests.length) parts.push(guests);
      parts.forEach((part, i) => cards.push({ name: table.name + (parts.length > 1 ? ` (${i + 1}/${parts.length})` : ''), guests: part }));
    }
    const pages = [];
    for (let i = 0; i < cards.length; i += 4) pages.push(cards.slice(i, i + 4));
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
      tablePages = paginate(data.tables);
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
    rebuild(); loadTables();
    setInterval(loadTables, 5 * 60 * 1000);
  }).catch(() => { status.textContent = 'Slideshow could not load. Reload this page to retry.'; showControls(); });
})();
