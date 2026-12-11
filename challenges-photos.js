/* Reuse the existing public notes/Drive service; never infer success from an opaque POST. */
window.initChallengePhotos = ({ details, form, getName, onComplete, challengeId = 'new-photo' }) => {
  const endpoint = HOME_RSVP.scriptUrl;
  let requestSequence = 0;
  const requestId = () => globalThis.crypto?.randomUUID?.() || `request-${Date.now().toString(36)}-${++requestSequence}-${Math.random().toString(36).slice(2)}`;
  const prefix = 'Wedding Challenges / New-Friend Photo / ';
  const ownershipKey = 'hope-caleb-photo-ownership-v1';
  let ownership = {};
  try {
    const saved = JSON.parse(localStorage.getItem(ownershipKey) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) ownership = saved;
  } catch { /* A clear message is shown before uploading if ownership cannot be saved. */ }
  const sameName = (a, b) => String(a || '').trim().toLocaleLowerCase() === String(b || '').trim().toLocaleLowerCase();
  let deletionSupported = false;
  let deletingPhoto = null;
  let votes = null;
  let voting = false;
  let lastNotes = [];
  let onlyMine = false;
  const viewer = document.createElement('dialog');
  viewer.className = 'challenge-photo-dialog';
  viewer.innerHTML = '<button type="button" class="dance-button">Close photo</button><img alt=""><p></p>';
  document.body.append(viewer);
  viewer.querySelector('button').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  function saveOwnership() { localStorage.setItem(ownershipKey, JSON.stringify(ownership)); }
  const button = form.querySelector('[type="submit"]');
  const controls = document.createElement('div');
  controls.className = 'challenge-photo-controls';
  controls.innerHTML = `<details class="photo-step" open><summary>1. Take a photo <small>Use your camera</small></summary><div class="photo-step-body"><div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-start">Take a photo</button><button type="button" class="dance-text-button" id="friend-camera-retake" hidden>Retake photo</button></div>
    <div id="friend-camera" class="challenge-camera" hidden>
      <video id="friend-camera-video" autoplay muted playsinline aria-label="Live camera preview"></video>
      <div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-capture" disabled>Capture photo</button><button type="button" class="dance-text-button" id="friend-camera-flip">Switch camera</button><button type="button" class="dance-text-button" id="friend-camera-close">Close camera</button></div>
    </div>
    <p id="friend-camera-status" class="dance-fine" role="status"></p>
    </div></details>
    <details class="photo-step"><summary>2. Upload a photo <small>Choose from your phone instead</small></summary><div class="photo-step-body"><label for="friend-photo">Choose a photo<input id="friend-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label><p class="dance-fine">Take a photo or choose one from your phone. Up to 10 MB. Nothing is shared until you tap Share photo.</p></div></details>
    <details class="photo-step"><summary>3. Tag guests <small>Who&#8217;s in your photo?</small></summary><div class="photo-step-body"><div class="challenge-name-choice"><p>Who&#8217;s in your photo?</p><p id="friend-photo-names" class="challenge-selected-names">No guests selected yet.</p><button type="button" class="dance-button" id="friend-photo-choose">Choose guests</button></div></div></details>
    <details class="photo-step"><summary>4. Add a caption <small>Optional &#183; funny is welcome</small></summary><div class="photo-step-body"><label for="friend-caption">Your caption (optional)<textarea id="friend-caption" maxlength="300" rows="2" placeholder="Give this moment a caption…"></textarea></label></div></details>
    <details class="photo-step"><summary>5. Share your photo <small>Review &amp; share</small></summary><div class="photo-step-body" data-photo-share><img id="friend-photo-preview" class="challenge-photo-preview" alt="Selected photo preview" hidden><p class="dance-fine">Review your photo before sharing. Taking a photo does not upload it or save it to your phone.</p>
    <p class="dance-fine">Ask everyone pictured before sharing. Photos and names will be visible to other guests in this gallery and stored in the couple’s shared photo collection. </p></div></details>`;
  // Give each challenge its own accessible controls and gallery.
  controls.innerHTML = controls.innerHTML.replaceAll('friend-', `${challengeId}-friend-`);
  const findControl = selector => controls.querySelector(selector.replaceAll('friend-', `${challengeId}-friend-`));
  form.prepend(controls);
  const labels = ['Add a photo', 'Tag people (optional)', 'Add a caption', 'Review & share'];
  const oldSteps = [...controls.querySelectorAll('.photo-step')];
  const steps = oldSteps.map((step, i) => {
    const panel = document.createElement('section'); panel.className = 'photo-step';
    panel.append(step.querySelector('.photo-step-body')); step.replaceWith(panel); return panel;
  });
  // Camera and library are alternative ways to complete the first step.
  steps[0].firstElementChild.append(...steps[1].firstElementChild.children);
  steps[1].remove(); steps.splice(1, 1);
  const share = controls.querySelector('[data-photo-share]');
  share.append(button.parentElement);
  const guide = document.createElement('p'); guide.className = 'photo-process dance-fine';
  guide.setAttribute('aria-live', 'polite'); controls.prepend(guide);
  const headings = steps.map((panel, i) => {
    const heading = document.createElement('h4'); heading.className = 'photo-panel-title';
    heading.textContent = labels[i]; heading.tabIndex = -1; panel.firstElementChild.prepend(heading); return heading;
  });
  let currentStep = 0;
  const paintStep = () => {
    steps.forEach((panel, i) => { panel.hidden = i !== currentStep; });
    guide.textContent = `Step ${currentStep + 1} of 4 · ${labels[currentStep]}`;
  };
  const openStep = index => {
    currentStep = index; paintStep();
    if (index !== 0) stopCamera();
    headings[index].focus();
  };
  const addNav = (index, nextLabel, nextIndex) => {
    const nav = document.createElement('div'); nav.className = 'challenge-actions photo-navigation';
    const back = document.createElement('button'); back.type = 'button'; back.className = 'dance-text-button';
    back.textContent = index === 1 ? '\u2190 Change photo' : '\u2190 Back'; back.addEventListener('click', () => openStep(index - 1));
    nav.append(back);
    if (nextLabel) {
      const next = document.createElement('button'); next.type = 'button'; next.className = 'dance-text-button photo-next-link';
      next.append(document.createTextNode(nextLabel + ' '));
      const arrow = document.createElement('span'); arrow.className = 'photo-next-arrow'; arrow.textContent = '\u2192'; arrow.setAttribute('aria-hidden', 'true'); next.append(arrow);
      next.addEventListener('click', () => {
        openStep(nextIndex);
      }); nav.append(next);
    }
    steps[index].firstElementChild.append(nav);
  };
  addNav(1, 'Next: caption', 2); addNav(2, 'Next: review', 3); addNav(3);
  paintStep();
  const captionInput = findControl('#friend-caption');
  const fileInput = controls.querySelector('[type="file"]');
  const friendButton = findControl('#friend-photo-choose');
  const friendNames = findControl('#friend-photo-names');
  let selectedFriends = [];
  const guestPicker = window.createChallengeGuestPicker();
  friendButton.setAttribute('aria-haspopup', 'dialog');
  friendButton.addEventListener('click', () => {
    stopCamera();
    return guestPicker.open({ title: "Who is in your photo?", getSelected: () => selectedFriends, onChange: names => {
      selectedFriends = names; friendNames.textContent = names.length ? names.join(', ') : 'No guests selected yet.'; updateReview();
    } });
  });
  const preview = share.querySelector('img');
  const prompts = document.createElement('div'); prompts.className = 'photo-share-prompts';
  const tagPrompt = document.createElement('button'); tagPrompt.type = 'button'; tagPrompt.className = 'dance-text-button';
  const captionPrompt = document.createElement('button'); captionPrompt.type = 'button'; captionPrompt.className = 'dance-text-button';
  prompts.append(tagPrompt, captionPrompt); preview.after(prompts);
  tagPrompt.addEventListener('click', () => { openStep(1); friendButton.focus(); });
  captionPrompt.addEventListener('click', () => { openStep(2); captionInput.focus(); });
  const updateReview = () => {
    tagPrompt.textContent = selectedFriends.length ? `Tagged: ${selectedFriends.join(', ')} · Edit` : 'Tag people in this photo (optional)';
    captionPrompt.textContent = captionInput.value.trim() ? `Caption: ${captionInput.value.trim()} · Edit` : 'Add a caption (optional)';

  };
  captionInput.addEventListener('input', updateReview);
  const camera = findControl('#friend-camera');
  const video = controls.querySelector('video');
  const startCamera = findControl('#friend-camera-start');
  const retake = findControl('#friend-camera-retake');
  const capture = findControl('#friend-camera-capture');
  const flip = findControl('#friend-camera-flip');
  const closeCamera = findControl('#friend-camera-close');
  const cameraStatus = findControl('#friend-camera-status');
  let selectedPhoto = null;
  let stream = null;
  let cameraRequest = 0;
  let facingMode = 'environment';
  function stopCamera() {
    cameraRequest++;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null;
    camera.hidden = true; capture.disabled = true; startCamera.disabled = busy;
  }
  async function openCamera() {
    if (busy) return;
    stopCamera();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraStatus.textContent = 'The in-page camera needs HTTPS (or localhost) and a supported browser. You can still choose a photo from your phone below.';
      return;
    }
    const request = ++cameraRequest;
    startCamera.disabled = true;
    cameraStatus.textContent = 'Opening camera… Allow camera access when asked.';
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (request !== cameraRequest) { opened.getTracks().forEach(track => track.stop()); return; }
      stream = opened; video.srcObject = opened; camera.hidden = false;
      await video.play();
      if (request !== cameraRequest) return;
      capture.disabled = !video.videoWidth;
      cameraStatus.textContent = 'Frame your photo, then tap Capture photo.';
    } catch (error) {
      if (request !== cameraRequest) return;
      stopCamera();
      cameraStatus.textContent = error.name === 'NotAllowedError'
        ? 'Camera access was not allowed. Enable it in your browser settings or choose a photo from your phone below.'
        : 'The camera could not open. Close other camera apps and try again, or choose a photo from your phone below.';
    }
  }
  function showPhoto(file) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    selectedPhoto = file;
    previewUrl = URL.createObjectURL(file); preview.src = previewUrl; preview.hidden = false;
    retake.hidden = false; fileInput.setCustomValidity('');
    updateReview(); openStep(1);
  }
  startCamera.addEventListener('click', openCamera);
  retake.addEventListener('click', () => { openStep(0); void openCamera(); });
  flip.addEventListener('click', () => { facingMode = facingMode === 'environment' ? 'user' : 'environment'; void openCamera(); });
  closeCamera.addEventListener('click', () => { stopCamera(); cameraStatus.textContent = ''; startCamera.focus(); });
  video.addEventListener('loadeddata', () => { if (stream && !busy) capture.disabled = !video.videoWidth; });
  capture.addEventListener('click', async () => {
    if (!stream || !video.videoWidth || busy) return;
    capture.disabled = true;
    const request = cameraRequest;
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
      if (request !== cameraRequest) return;
      if (!blob) throw new Error('Could not capture photo.');
      showPhoto(new File([blob], 'new-friend-camera.jpg', { type: 'image/jpeg' }));
      fileInput.value = ''; stopCamera();
      cameraStatus.textContent = 'Photo captured. Tag the people pictured, then review and share below.';
      friendButton.focus();
    } catch {
      cameraStatus.textContent = 'The photo could not be captured. Please try again or choose a photo from your phone.';
      capture.disabled = false;
    }
  });
  window.addEventListener('pagehide', stopCamera);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
  const feedback = document.createElement('p');
  feedback.className = 'dance-fine';
  feedback.setAttribute('role', 'status');
  form.append(feedback);
  const retry = document.createElement('button');
  retry.type = 'button'; retry.className = 'dance-text-button'; retry.hidden = true;
  retry.textContent = 'Retry upload (may create a duplicate)';
  form.append(retry);
  retry.addEventListener('click', () => { pending = null; retry.hidden = true; form.requestSubmit(); });
  const gallery = document.createElement('section');
  gallery.className = 'challenge-photo-gallery-section';
  gallery.setAttribute('aria-labelledby', 'friend-gallery-title');
  gallery.innerHTML = `<h3 id="friend-gallery-title">New friends, new memories</h3><p class="dance-fine">You can delete photos you upload from this browser. Keep this browser’s saved data to retain that option.</p><button type="button" class="dance-text-button">Refresh photos</button><p class="dance-fine" role="status"></p><div class="challenge-photo-gallery"></div>`;
  gallery.innerHTML = gallery.innerHTML.replaceAll('friend-gallery-title', `${challengeId}-gallery-title`);
  gallery.setAttribute('aria-labelledby', `${challengeId}-gallery-title`);
  details.append(gallery);
  const galleryStatus = gallery.querySelector('[role="status"]');
  const grid = gallery.querySelector('.challenge-photo-gallery');
  const refresh = gallery.querySelector('button');
  const filter = document.createElement('button');
  filter.type = 'button'; filter.className = 'dance-text-button'; filter.textContent = 'My uploads'; filter.setAttribute('aria-pressed', 'false');
  refresh.after(filter);
  const voteStatus = document.createElement('p');
  voteStatus.className = 'dance-fine'; voteStatus.setAttribute('role', 'status');
  grid.before(voteStatus);
  filter.addEventListener('click', () => { onlyMine = !onlyMine; filter.setAttribute('aria-pressed', String(onlyMine)); render(lastNotes); });
  let previewUrl;
  let busy = false;
  let loading;
  let pending;
  function readFeed(kind = 'challenge-photos', photoId = '') {
    return new Promise((resolve, reject) => {
      const callback = 'challengePhotos_' + requestId().replaceAll('-', '');
      const script = document.createElement('script');
      const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
      const timer = setTimeout(() => { cleanup(); reject(new Error('The photo gallery could not be reached. Please refresh photos.')); }, 25000);
      window[callback] = data => {
        cleanup();
        if (kind === 'challenge-photo-status') {
          if (data?.ok && data.photoId === photoId && typeof data.deleted === 'boolean') resolve(data);
          else reject(new Error('The photo deletion could not be confirmed. Refresh the gallery before trying again.'));
          return;
        }
        if (!Array.isArray(data?.notes)) reject(new Error('The photo gallery is temporarily unavailable.'));
        else { deletionSupported = data.deletionSupported === true; votes = data.votes || null; resolve(data.notes); }
      };
      script.onerror = () => { cleanup(); reject(new Error('The photo gallery could not be reached.')); };
      const url = new URL(endpoint);
      Object.entries({ feed: kind, photoId, guestName: getName(), callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
      script.src = url.href;
      document.head.append(script);
    });
  }
  function render(notes) {
    lastNotes = notes;
    window.dispatchEvent(new CustomEvent("challenge-gallery-update", { detail: { challengeId, notes, votes, getName, ownership, openMine: async () => { details.open = true; onlyMine = true; filter.setAttribute("aria-pressed", "true"); await loadGallery(); gallery.scrollIntoView({ block: "start", behavior: "smooth" }); filter.focus({ preventScroll: true }); } } }));
    voteStatus.textContent = votes ? `${Math.max(0, 3 - votes.selected.length)} of 3 votes left for this challenge. One vote per photo. Tap a voted photo’s button to undo.` : 'Voting will be available when the updated photo service is connected.';
    grid.replaceChildren();
    let count = 0;
    for (const note of notes) {
      if (!String(note.comment || '').startsWith(prefix) || !String(note.mediaType || '').startsWith('image/')) continue;
      let metadata;
      try { metadata = JSON.parse(note.comment.slice(prefix.length)); } catch { continue; }
      if ((metadata.challenge || 'new-photo') !== challengeId) continue;
      if (typeof metadata.friend !== 'string') continue;
      const mine = /^[a-f0-9]{64}$/.test(ownership[metadata.id]?.token || '') && sameName(ownership[metadata.id]?.name, getName());
      if (onlyMine && !mine) continue;
      let url;
      try { url = new URL(note.mediaUrl); } catch { continue; }
      if ((metadata.challenge || 'new-photo') !== challengeId) continue;
      if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') continue;
      const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
      if (!id || !/^[\w-]+$/.test(id)) continue;
      const figure = document.createElement('figure');
      const link = document.createElement('button');
      link.type = 'button'; link.className = 'challenge-photo-open';
      link.setAttribute('aria-label', 'View photo with ' + metadata.friend);
      link.addEventListener('click', () => {
        viewer.querySelector('img').src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1600';
        viewer.querySelector('img').alt = image.alt;
        viewer.querySelector('p').textContent = caption.textContent;
        viewer.showModal();
      });
      const image = document.createElement('img');
      image.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800';
      image.alt = 'New-friend photo with ' + metadata.friend;
      image.loading = 'lazy';
      image.addEventListener('error', () => { image.hidden = true; link.textContent = 'Open shared photo'; });
      link.append(image);
      const caption = document.createElement('figcaption');
      caption.textContent = `${note.name || 'A guest'} · with ${metadata.friend}${metadata.caption ? ' · ' + metadata.caption : ''}`;
      figure.append(link, caption); grid.append(figure); count++;
      if (votes) {
        const vote = document.createElement('button');
        const selected = votes.selected.includes(metadata.id);
        vote.type = 'button'; vote.className = 'dance-button challenge-photo-vote';
        vote.textContent = `${selected ? 'Undo vote' : 'Vote'} · ${votes.counts[metadata.id] || 0}`;
        vote.setAttribute('aria-pressed', String(selected));
        vote.setAttribute('aria-label', `${selected ? 'Undo vote for' : 'Vote for'} photo with ${metadata.friend}. ${votes.counts[metadata.id] || 0} votes`);
        vote.disabled = voting || (!selected && votes.selected.length >= 3);
        vote.addEventListener('click', () => saveVote(metadata.id)); figure.append(vote);
      }
      const owner = ownership[metadata.id];
      if (deletionSupported && /^[a-f0-9]{64}$/.test(owner?.token || '') && sameName(owner.name, getName())) {
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'dance-text-button'; remove.textContent = 'Delete photo';
        remove.setAttribute('aria-label', `Delete your photo with ${metadata.friend}`);
        remove.disabled = Boolean(deletingPhoto);
        remove.addEventListener('click', () => deletePhoto(metadata.id, remove)); figure.append(remove);
      }
    }
    galleryStatus.textContent = count ? `${count} ${onlyMine ? 'of your' : 'shared'} ${count === 1 ? 'photo' : 'photos'}` : onlyMine ? 'No uploads saved for your name in this browser yet.' : 'Be the first to share a photo for this challenge.';
    if (pending && notes.some(note => note.comment === pending.comment && note.mediaName === pending.fileName && note.mediaUrl && String(note.mediaType).startsWith('image/'))) {
      pending = null;
      retry.hidden = true;
      form.reset(); preview.hidden = true; openStep(0);
      selectedFriends = []; friendNames.textContent = 'No guests selected yet.';
      selectedPhoto = null; updateReview(); retake.hidden = true; cameraStatus.textContent = ''; stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      feedback.textContent = 'Photo saved! It’s now in the gallery below.';
      onComplete();
    }
  }
  async function loadGallery() {
    if (loading) return loading;
    refresh.disabled = true;
    galleryStatus.textContent = 'Loading photos…';
    loading = (async () => {
      try { render(await readFeed()); }
      catch (error) { galleryStatus.textContent = error.message; }
      finally { loading = null; refresh.disabled = false; }
    })();
    return loading;
  }
  async function saveVote(id) {
    if (voting || !votes) return;
    const name = getName();
    if (!name) { galleryStatus.textContent = 'Save your name above before voting.'; document.querySelector('#challenge-name-form input').focus(); return; }
    const selected = votes.selected.includes(id) ? votes.selected.filter(value => value !== id) : [...votes.selected, id];
    if (selected.length > 3) return;
    const revision = requestId();
    const previousRevision = votes.revision;
    voting = true; render(lastNotes); galleryStatus.textContent = 'Saving your vote…';
    try {
      const body = new FormData();
      Object.entries({ formType: 'challenge-photo-votes', guestName: name, photoIds: JSON.stringify(selected), revision, previousRevision }).forEach(([key, value]) => body.set(key, value));
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
      let confirmed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const notes = await readFeed(); render(notes);
        if (votes?.revision === revision) { confirmed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
      if (!confirmed) throw new Error('Your vote could not be confirmed. Refresh photos before trying again.');
      galleryStatus.textContent = 'Your votes are saved.';
    } catch (error) { galleryStatus.textContent = error.message || 'Your vote could not be confirmed. Refresh photos before trying again.'; }
    finally { voting = false; grid.querySelectorAll('.challenge-photo-vote').forEach(button => { button.disabled = button.getAttribute('aria-pressed') !== 'true' && votes.selected.length >= 3; }); }
  }
  async function deletePhoto(id, remove) {
    const owner = ownership[id];
    if (deletingPhoto || !owner || !sameName(owner.name, getName())) return;
    if (!window.confirm('Delete this shared photo? It will be removed from the gallery and moved to Drive trash. The original on your phone will stay untouched.')) return;
    deletingPhoto = id; remove.disabled = true;
    galleryStatus.textContent = 'Deleting your photo…';
    try {
      await readFeed();
      if (!deletionSupported) throw new Error('Photo deletion is not available yet. Please try again after the updated service is connected.');
      const body = new FormData();
      Object.entries({ formType: 'challenge-photo-delete', photoId: id, deleteToken: owner.token }).forEach(([key, value]) => body.set(key, value));
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
      let confirmed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        if ((await readFeed('challenge-photo-status', id)).deleted) { confirmed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (!confirmed) throw new Error('The deletion could not be confirmed. Refresh photos before trying again.');
      delete ownership[id];
      try { saveOwnership(); } catch { /* Stale ownership cannot authorize a different photo. */ }
      await loadGallery();
      galleryStatus.textContent = 'Your photo was deleted.';
    } catch (error) { galleryStatus.textContent = error.message; }
    finally { deletingPhoto = null; remove.disabled = false; grid.querySelectorAll('button').forEach(button => { button.disabled = false; }); }
  }
  refresh.addEventListener('click', loadGallery);
  void loadGallery();
  details.addEventListener('toggle', () => { if (details.open) void loadGallery(); else stopCamera(); });
  fileInput.addEventListener('change', () => {
    stopCamera(); selectedPhoto = null; updateReview(); retake.hidden = true; preview.hidden = true;
    const file = fileInput.files[0];
    fileInput.setCustomValidity('');
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size > 10 * 1024 * 1024 || !file.size) {
      fileInput.setCustomValidity('Choose a JPEG, PNG, WebP, HEIC, or HEIF photo up to 10 MB.'); fileInput.reportValidity(); return;
    }
    showPhoto(file); cameraStatus.textContent = '';
  });
  preview.addEventListener('error', () => { preview.hidden = true; feedback.textContent = 'This phone cannot preview that format. You can still share it or choose a JPEG photo.'; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    if (pending) { feedback.textContent = 'The previous upload is still unconfirmed. Refresh photos before submitting again to avoid duplicates.'; await loadGallery(); return; }
    if (!getName()) { feedback.textContent = 'Please save your name above before sharing.'; document.querySelector('#challenge-name-form input').focus(); return; }
    const file = selectedPhoto;
    if (!file) { feedback.textContent = 'Take a photo or choose one from your phone first.'; openStep(0); startCamera.focus(); return; }
    if (!form.reportValidity()) return;
    stopCamera();
    busy = true; button.disabled = true; fileInput.disabled = true; friendButton.disabled = true;
    startCamera.disabled = true; retake.disabled = true;
    feedback.textContent = 'Uploading photo… Please keep this page open.';
    try {
      await loadGallery();
      if (!deletionSupported) throw new Error('Uploads with photo deletion will be ready after the updated photo service is connected. Your selected photo is still here.');
      if (!globalThis.crypto?.getRandomValues) throw new Error('This browser cannot securely identify your photo uploads. Please use a current browser.');
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const deleteToken = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('This photo could not be read. Please choose it again.')); reader.readAsDataURL(file);
      });
      const token = requestId();
      ownership[token] = { token: deleteToken, name: getName() };
      try { saveOwnership(); }
      catch { delete ownership[token]; throw new Error('Your browser could not save photo ownership. Enable browser storage before uploading so you can delete your photo later.'); }
      const comment = prefix + JSON.stringify({ challenge: challengeId, id: token, friend: selectedFriends.join(', '), caption: captionInput.value.trim() });
      const fileName = 'new-friend-' + token + '.' + ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'}[file.type]);
      const body = new FormData();
      Object.entries({ formType: 'note', name: getName(), comment, mediaName: fileName, mediaType: file.type, mediaData: encoded, deleteToken, submittedAt: new Date().toISOString() }).forEach(([key, value]) => body.set(key, value));
      pending = { comment, fileName };
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(90000) });
      for (let attempt = 0; attempt < 4 && pending; attempt++) {
        await loadGallery();
        if (pending && attempt < 3) await new Promise(resolve => setTimeout(resolve, 2000));
      }
      if (pending) feedback.textContent = 'We haven’t confirmed this photo was saved yet. Keep your original and use Refresh photos to check before trying another upload.';
    } catch (error) { feedback.textContent = pending ? 'The upload could not be confirmed. Keep your original and refresh photos before retrying.' : error.message; }
    finally { busy = false; button.disabled = false; fileInput.disabled = false; friendButton.disabled = false; startCamera.disabled = false; retake.disabled = false; retry.hidden = !pending; }
  });
};

// Keep the overview in sync with confirmed gallery responses.
(() => {
  const feeds = new Map();
  let active = '';
  const panel = document.querySelector('#memory-panel');
  const favorites = document.querySelector('#memory-favorites');
  if (!panel || !favorites) return;
  function entries() {
    const result = new Map();
    for (const feed of feeds.values()) for (const note of feed.notes) {
      const prefix = 'Wedding Challenges / New-Friend Photo / ';
      if (!String(note.comment || '').startsWith(prefix)) continue;
      try {
        const meta = JSON.parse(note.comment.slice(prefix.length));
        if (!meta.id || !/^(image|video)\//.test(note.mediaType || '')) continue;
        const url = new URL(note.mediaUrl);
        const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
        if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com' || !/^[\w-]+$/.test(id || '')) continue;
        result.set(meta.id, { note, meta, id, feed });
      } catch { /* Ignore malformed entries. */ }
    }
    return [...result.values()];
  }
  function paint() {
    const all = entries();
    panel.hidden = !active;
    panel.replaceChildren();
    if (active) {
      const title = document.createElement('h3');
      title.textContent = active === 'uploads' ? 'My photos & videos' : 'Upload leaderboard';
      panel.append(title);
      const status = document.createElement('p'); status.className = 'dance-fine';
      status.textContent = !feeds.size ? 'Open a photo challenge below to load shared content.' : active === 'uploads' ? 'Choose a gallery to review your uploads and delete any you no longer want. Use the browser you uploaded from.' : 'One shared photo or video = one upload. Counts reflect the galleries loaded on this page.';
      panel.append(status);
      if (active === 'uploads') {
        for (const feed of feeds.values()) {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'dance-text-button';
          const labels = { introduction: 'Introduction / Group', hola: 'Language greeting', 'new-photo': 'New friends' };
          const count = all.filter(e => (e.meta.challenge || 'new-photo') === feed.challengeId && /^[a-f0-9]{64}$/.test(feed.ownership[e.meta.id]?.token || '') && String(feed.ownership[e.meta.id]?.name).trim().toLowerCase() === String(feed.getName()).trim().toLowerCase()).length;
          button.textContent = `${labels[feed.challengeId] || feed.challengeId} (${count})`;
          button.addEventListener('click', feed.openMine); panel.append(button);
        }
      } else {
        const counts = new Map();
        for (const {note} of all) {
          const name = String(note.name || 'A guest').trim(); const key = name.toLocaleLowerCase();
          const row = counts.get(key) || {name, count: 0}; row.count++; counts.set(key, row);
        }
        const list = document.createElement('ol');
        for (const row of [...counts.values()].sort((a,b) => b.count-a.count || a.name.localeCompare(b.name))) {
          const item = document.createElement('li'); item.textContent = `${row.name} · ${row.count} ${row.count === 1 ? 'upload' : 'uploads'}`; list.append(item);
        }
        panel.append(list);
        if (!all.length && feeds.size) status.textContent = 'No uploads yet. Share a moment to get things started!';
      }
    }
    const ranked = all.map(e => ({...e, count: Number(e.feed.votes?.counts?.[e.meta.id]) || 0})).filter(e => e.count > 0).sort((a,b) => b.count-a.count).slice(0, 8);
    favorites.hidden = !ranked.length;
    const slider = favorites.querySelector('.memory-slider'); slider.replaceChildren();
    for (const entry of ranked) {
      const card = document.createElement('a'); card.href = `#${entry.meta.challenge || 'new-photo'}-gallery-title`;
      const image = document.createElement('img'); image.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(entry.id)}&sz=w800`; image.alt = entry.meta.caption || `Shared moment from ${entry.note.name || 'a guest'}`; image.loading = 'lazy';
      const caption = document.createElement('span'); caption.textContent = `${entry.note.name || 'A guest'} · ${entry.count} ${entry.count === 1 ? 'vote' : 'votes'}${entry.note.mediaType.startsWith('video/') ? ' · Video' : ''}`;
      card.append(image, caption);
      card.addEventListener('click', event => { event.preventDefault(); const heading = document.getElementById(`${entry.meta.challenge || 'new-photo'}-gallery-title`); if (heading) { heading.closest('details').open = true; heading.scrollIntoView({block:'start', behavior:'smooth'}); } });
      slider.append(card);
    }
  }
  window.addEventListener('challenge-gallery-update', event => { feeds.set(event.detail.challengeId, event.detail); paint(); });
  document.querySelectorAll('[data-memory-panel]').forEach(button => button.addEventListener('click', () => {
    active = active === button.dataset.memoryPanel ? '' : button.dataset.memoryPanel;
    document.querySelectorAll('[data-memory-panel]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.memoryPanel === active)));
    paint(); if (active) panel.focus({preventScroll:true});
  }));
})();
