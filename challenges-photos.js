// Share ownership across every challenge so later uploads preserve earlier deletion records.
const challengePhotoOwnership = (() => {
  const ownershipKey = 'hope-caleb-photo-ownership-v1';
  let ownership = {};
  try {
    const saved = JSON.parse(localStorage.getItem(ownershipKey) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) ownership = saved;
  } catch { /* A clear message is shown before uploading if ownership cannot be saved. */ }
  return { ownership, saveOwnership: () => localStorage.setItem(ownershipKey, JSON.stringify(ownership)) };
})();

/* Reuse the existing public notes/Drive service; never infer success from an opaque POST. */
window.initChallengePhotos = ({ details, form, getName, onComplete, challengeId = 'new-photo' }) => {
  const endpoint = HOME_RSVP.scriptUrl;
  let requestSequence = 0;
  const requestId = () => globalThis.crypto?.randomUUID?.() || `request-${Date.now().toString(36)}-${++requestSequence}-${Math.random().toString(36).slice(2)}`;
  const prefix = 'Wedding Challenges / New-Friend Photo / ';
  const { ownership, saveOwnership } = challengePhotoOwnership;
  const sameName = (a, b) => String(a || '').trim().toLocaleLowerCase() === String(b || '').trim().toLocaleLowerCase();
  let deletionSupported = false;
  let videoSupported = false;
  let deletingPhoto = null;
  let votes = null;
  let voting = false;
  let lastNotes = [];
  let onlyMine = false;
  let photobombs = [];
  let nominationsSupported = false;
  let photoTags = null;
  let viewedPhoto = null;
  let savingTags = false;
  const viewer = document.createElement('dialog');
  viewer.className = 'challenge-photo-dialog';
  viewer.innerHTML = '<button type="button" class="dance-button">Close content</button><img alt=""><p></p>';
  document.body.append(viewer);
  viewer.querySelector('button').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => viewer.querySelector('iframe')?.remove());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  const tagButton = document.createElement('button'); tagButton.type = 'button'; tagButton.className = 'dance-button'; tagButton.textContent = 'Tag people'; tagButton.hidden = true;
  const tagNames = document.createElement('p');
  const tagStatus = document.createElement('p'); tagStatus.className = 'dance-fine'; tagStatus.setAttribute('role', 'status');
  viewer.append(tagNames, tagButton, tagStatus);
  function showPhotoTags(metadata) {
    viewedPhoto = metadata;
    tagButton.hidden = !photoTags;
    tagButton.disabled = savingTags;
    tagNames.textContent = [metadata.friend, ...(photoTags?.[metadata.id] || [])].filter(Boolean).join(', ');
    tagStatus.textContent = '';
  }
  tagButton.addEventListener('click', () => {
    if (savingTags || !viewedPhoto || !requireIdentity()) return;
    const target = viewedPhoto;
    let selected = [];
    guestPicker.open({ title: 'Tag people in this content', help: 'Choose people you recognize, then tap Done to save. Existing tags stay in place.', getSelected: () => selected,
      onChange: names => { selected = names; }, onDone: async () => {
        if (!selected.length) return;
        savingTags = true; tagButton.disabled = true; tagStatus.textContent = 'Saving tags…';
        try {
          const body = new FormData();
          Object.entries({ formType: 'challenge-photo-tags', photoId: target.id, guestName: getName(), names: JSON.stringify(selected) }).forEach(([key, value]) => body.set(key, value));
          await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
          let confirmed = false;
          for (let attempt = 0; attempt < 4; attempt++) {
            render(await readFeed());
            if (selected.every(name => (photoTags?.[target.id] || []).includes(name))) { confirmed = true; break; }
            if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 1200));
          }
          if (!confirmed) throw new Error('Tags could not be confirmed. Refresh the gallery before trying again.');
          showPhotoTags(target); tagStatus.textContent = 'Tags saved for everyone to see.';
        } catch (error) { tagStatus.textContent = error.message || 'Unable to save tags. Please refresh and try again.'; }
        finally { savingTags = false; tagButton.disabled = false; }
      }
    });
  });
  const uploadDialog = document.createElement('dialog');
  uploadDialog.className = 'challenge-upload-dialog';
  uploadDialog.id = `${challengeId}-upload-dialog`;
  uploadDialog.setAttribute('aria-labelledby', `${challengeId}-upload-title`);
  const uploadHeading = document.createElement('div');
  uploadHeading.className = 'challenge-heading';
  const uploadTitle = document.createElement('h3');
  uploadTitle.id = `${challengeId}-upload-title`; uploadTitle.textContent = 'Add content';
  const closeUpload = document.createElement('button');
  closeUpload.type = 'button'; closeUpload.className = 'dance-text-button'; closeUpload.textContent = 'Close';
  uploadHeading.append(uploadTitle, closeUpload);
  const addContent = document.createElement('button');
  addContent.type = 'button'; addContent.className = 'dance-button challenge-add-content';
  addContent.textContent = 'Add a photo or video';
  addContent.setAttribute('aria-haspopup', 'dialog'); addContent.setAttribute('aria-controls', uploadDialog.id);
  const uploadActions = document.createElement('div');
  uploadActions.className = 'challenge-actions challenge-upload-actions';
  form.before(uploadActions, uploadDialog); uploadActions.append(addContent);
  uploadDialog.append(uploadHeading, form);
  addContent.addEventListener('click', () => { uploadDialog.showModal(); paintStep(); });
  closeUpload.addEventListener('click', () => uploadDialog.close());
  uploadDialog.addEventListener('close', () => { stopCamera(); videoPreview.pause(); });
  const button = form.querySelector('[type="submit"]');
  const controls = document.createElement('div');
  controls.className = 'challenge-photo-controls';
  controls.innerHTML = `<details class="photo-step" open><summary>1. Take a photo <small>Use your camera</small></summary><div class="photo-step-body"><div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-start">Take a photo</button><button type="button" class="dance-text-button" id="friend-camera-retake" hidden>Retake content</button></div>
    <div id="friend-camera" class="challenge-camera" hidden>
      <video id="friend-camera-video" autoplay muted playsinline aria-label="Live camera preview"></video>
      <div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-capture" disabled>Capture photo</button><button type="button" class="dance-text-button" id="friend-camera-flip">Switch camera</button><button type="button" class="dance-text-button" id="friend-camera-close">Close camera</button></div>
    </div>
    <p id="friend-camera-status" class="dance-fine" role="status"></p>
    </div></details>
    <details class="photo-step"><summary>2. Upload a photo <small>Choose from your phone instead</small></summary><div class="photo-step-body"><label for="friend-photo">Choose a photo<input id="friend-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label><p class="dance-fine">Take a photo or choose one from your phone. Up to 10 MB. Nothing is shared until you tap Share content.</p></div></details>
    <details class="photo-step"><summary>3. Tag guests <small>Who&#8217;s in your content?</small></summary><div class="photo-step-body"><div class="challenge-name-choice"><p>Who&#8217;s in your content?</p><p id="friend-photo-names" class="challenge-selected-names">No guests selected yet.</p><button type="button" class="dance-button" id="friend-photo-choose">Choose guests</button></div></div></details>
    <details class="photo-step"><summary>4. Add a caption <small>Optional &#183; funny is welcome</small></summary><div class="photo-step-body"><label for="friend-caption">Your caption (optional)<textarea id="friend-caption" maxlength="300" rows="2" placeholder="Give this moment a caption…"></textarea></label></div></details>
    <details class="photo-step"><summary>5. Share your photo <small>Review &amp; share</small></summary><div class="photo-step-body" data-photo-share><img id="friend-photo-preview" class="challenge-photo-preview" alt="Selected photo preview" hidden><p class="dance-fine">Review your photo or video before sharing. Capturing content does not upload it or save it to your phone.</p>
    <p class="dance-fine">Ask everyone pictured or recorded before sharing. Photos, videos, and names will be visible to other guests in this gallery and stored in the couple’s shared content collection. </p></div></details>`;
  // Give each challenge its own accessible controls and gallery.
  controls.innerHTML = controls.innerHTML.replaceAll('friend-', `${challengeId}-friend-`);
  const findControl = selector => controls.querySelector(selector.replaceAll('friend-', `${challengeId}-friend-`));
  form.prepend(controls);
  const labels = ['Add content', 'Tag people (optional)', 'Add a caption', 'Review & share'];
  const identityGate = document.createElement('div'); identityGate.className = 'photo-step-body';
  const identityMessage = document.createElement('p'); identityMessage.textContent = 'Identify yourself before taking a photo, recording a video, or sharing content.';
  const identify = document.createElement('button'); identify.type = 'button'; identify.className = 'dance-button'; identify.textContent = 'Save your name to continue';
  identify.addEventListener('click', () => window.requireChallengeIdentity?.());
  identityGate.append(identityMessage, identify); controls.append(identityGate);
  const hasIdentity = () => Boolean(String(getName() || '').trim());
  const requireIdentity = () => hasIdentity() || (window.requireChallengeIdentity?.(), false);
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
    const identified = hasIdentity();
    identityGate.hidden = identified;
    button.hidden = !identified;
    steps.forEach((panel, i) => { panel.hidden = !identified || i !== currentStep; });
    guide.textContent = identified ? `Step ${currentStep + 1} of 4 · ${labels[currentStep]}` : 'Step 0 · Identify yourself';
  };
  const openStep = index => {
    videoPreview.pause();
    currentStep = index; paintStep();
    if (index !== 0) stopCamera();
    headings[index].focus();
  };
  const addNav = (index, nextLabel, nextIndex) => {
    const nav = document.createElement('div'); nav.className = 'challenge-actions photo-navigation';
    const back = document.createElement('button'); back.type = 'button'; back.className = 'dance-text-button';
    back.textContent = index === 1 ? '\u2190 Change content' : '\u2190 Back'; back.addEventListener('click', () => openStep(index - 1));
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
    return guestPicker.open({ title: "Who is in your content?", getSelected: () => selectedFriends, onChange: names => {
      selectedFriends = names; friendNames.textContent = names.length ? names.join(', ') : 'No guests selected yet.';
    } });
  });
  const preview = share.querySelector('img');
  const videoPreview = document.createElement('video');
  videoPreview.className = 'challenge-photo-preview'; videoPreview.controls = true; videoPreview.playsInline = true; videoPreview.hidden = true;
  preview.after(videoPreview);
  button.textContent = 'Share content';
  const camera = findControl('#friend-camera');
  const video = controls.querySelector('video');
  const startCamera = findControl('#friend-camera-start');
  const retake = findControl('#friend-camera-retake');
  const capture = findControl('#friend-camera-capture');
  const flip = findControl('#friend-camera-flip');
  const closeCamera = findControl('#friend-camera-close');
  const cameraStatus = findControl('#friend-camera-status');
  const cameraDialog = document.createElement('dialog');
  cameraDialog.className = 'challenge-capture-dialog';
  cameraDialog.setAttribute('aria-label', 'Take a photo');
  const cameraTitle = document.createElement('h3'); cameraTitle.textContent = 'Take a photo';
  cameraDialog.append(cameraTitle, camera, cameraStatus); document.body.append(cameraDialog);
  startCamera.setAttribute('aria-haspopup', 'dialog');
  cameraDialog.addEventListener('cancel', event => { event.preventDefault(); stopCamera(); });
  cameraDialog.addEventListener('click', event => { if (event.target === cameraDialog) stopCamera(); });
  let selectedPhoto = null;
  const backup = document.createElement('div');
  backup.className = 'photo-step-body'; backup.hidden = true;
  const saveToPhone = document.createElement('button');
  saveToPhone.type = 'button'; saveToPhone.className = 'dance-button'; saveToPhone.textContent = 'Save to phone';
  const saveCopy = document.createElement('a');
  saveCopy.className = 'dance-text-button'; saveCopy.textContent = 'Download a copy instead';
  const backupHelp = document.createElement('p'); backupHelp.className = 'dance-fine';
  backupHelp.textContent = 'Tap Save to phone, then choose Save Image or Save Video if offered. Otherwise, download a copy to Files or Downloads. Unsaved captures are lost if you reload or close this page.';
  const backupStatus = document.createElement('p'); backupStatus.className = 'dance-fine'; backupStatus.setAttribute('role', 'status');
  backup.append(saveToPhone, saveCopy, backupHelp, backupStatus); controls.prepend(backup);
  saveToPhone.addEventListener('click', async () => {
    if (!selectedPhoto || saveToPhone.disabled) return;
    const file = selectedPhoto;
    saveToPhone.disabled = true; backupStatus.textContent = '';
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        backupStatus.textContent = 'Check Photos or your chosen destination for your copy.';
      } else {
        saveCopy.click();
        backupStatus.textContent = 'Download requested. Check Files or Downloads for your copy.';
      }
    } catch (error) {
      backupStatus.textContent = error.name === 'AbortError'
        ? 'Save canceled. Your content is still here; you can try again.'
        : 'Could not open the save menu. Use Download a copy instead.';
    } finally { saveToPhone.disabled = false; }
  });
  let stream = null;
  let cameraRequest = 0;
  let facingMode = 'environment';
  function stopCamera() {
    clipRecorder?.cancel();
    cameraRequest++;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null;
    if (cameraDialog.open) cameraDialog.close();
    camera.hidden = true; capture.disabled = true; startCamera.disabled = busy;
  }
  async function openCamera() {
    if (busy || !requireIdentity()) return;
    stopCamera();
    camera.hidden = false; cameraDialog.showModal();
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
      camera.hidden = false; cameraDialog.showModal();
      cameraStatus.textContent = error.name === 'NotAllowedError'
        ? 'Camera access was not allowed. Enable it in your browser settings or choose a photo from your phone below.'
        : 'The camera could not open. Close other camera apps and try again, or choose a photo from your phone below.';
    }
  }
  function showPhoto(file) {
    videoPreview.pause(); videoPreview.removeAttribute('src'); videoPreview.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    selectedPhoto = file;
    previewUrl = URL.createObjectURL(file);
    saveCopy.href = previewUrl; saveCopy.download = file.name;
    backupStatus.textContent = '';
    backup.hidden = false;
    const isVideo = file.type.startsWith('video/');
    preview.hidden = isVideo; videoPreview.hidden = !isVideo;
    if (isVideo) videoPreview.src = previewUrl; else preview.src = previewUrl;
    retake.hidden = false; fileInput.setCustomValidity('');
    openStep(1);
  }
  let clipRecorder = null;
  clipRecorder = createChallengeClipRecorder(steps[0].firstElementChild, {
    beforeOpen: stopCamera,
    isBusy: () => busy || !requireIdentity(),
    onReady(file) { fileInput.value = ''; showPhoto(file); cameraStatus.textContent = 'Video recorded. Preview it before sharing.'; }
  });
  startCamera.addEventListener('click', openCamera);
  retake.addEventListener('click', () => { openStep(0); videoPreview.pause(); if (!selectedPhoto?.type.startsWith('video/')) void openCamera(); });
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
  gallery.innerHTML = `<p class="dance-fine" role="status"></p><div class="challenge-photo-gallery"></div>`;
  gallery.id = `${challengeId}-gallery-title`;
  gallery.setAttribute('aria-label', 'Shared photos and videos');
  details.append(gallery);
  const galleryStatus = gallery.querySelector('[role="status"]');
  const grid = gallery.querySelector('.challenge-photo-gallery');
  grid.id = `${challengeId}-gallery`;
  grid.tabIndex = 0; grid.setAttribute('role', 'region');
  grid.setAttribute('aria-label', 'Shared photos and videos. Use left and right arrows to browse.');
  const browse = document.createElement('div'); browse.className = 'challenge-gallery-navigation'; browse.hidden = true;
  const previous = document.createElement('button'); const next = document.createElement('button');
  const position = document.createElement('span'); position.className = 'dance-fine';
  for (const control of [previous, next]) { control.type = 'button'; control.className = 'dance-text-button'; control.setAttribute('aria-controls', grid.id); }
  previous.textContent = '← Previous'; next.textContent = 'Next →';
  browse.append(previous, position, next); grid.before(browse);
  const updateBrowse = () => {
    const cards = [...grid.children]; browse.hidden = cards.length < 2;
    const index = cards.length ? cards.reduce((best, card, i) => Math.abs(card.offsetLeft - grid.scrollLeft) < Math.abs(cards[best].offsetLeft - grid.scrollLeft) ? i : best, 0) : 0;
    position.textContent = cards.length ? `${index + 1} of ${cards.length} · Swipe to browse` : '';
    previous.disabled = grid.scrollLeft <= 1; next.disabled = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 1;
  };
  const moveGallery = direction => grid.scrollBy({ left: direction * ((grid.firstElementChild?.getBoundingClientRect().width || grid.clientWidth) + 16), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  previous.addEventListener('click', () => moveGallery(-1)); next.addEventListener('click', () => moveGallery(1));
  grid.addEventListener('scroll', updateBrowse, { passive: true });
  window.addEventListener('resize', updateBrowse);
  grid.addEventListener('keydown', event => { if (event.target === grid && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); moveGallery(event.key === 'ArrowLeft' ? -1 : 1); } });
  const voteStatus = document.createElement('p');
  voteStatus.className = 'dance-fine'; voteStatus.setAttribute('role', 'status');
  grid.after(voteStatus);
  let previewUrl;
  let busy = false;
  let loading;
  let pending;
  function readFeed(kind = 'challenge-photos', photoId = '') {
    return new Promise((resolve, reject) => {
      const callback = 'challengePhotos_' + requestId().replaceAll('-', '');
      const script = document.createElement('script');
      const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
      const timer = setTimeout(() => { cleanup(); reject(new Error('The content gallery could not be reached. Please refresh photos.')); }, 25000);
      window[callback] = data => {
        cleanup();
        if (kind === 'challenge-photo-status') {
          if (data?.ok && data.photoId === photoId && typeof data.deleted === 'boolean') resolve(data);
          else reject(new Error('The photo deletion could not be confirmed. Refresh the gallery before trying again.'));
          return;
        }
        if (!Array.isArray(data?.notes)) reject(new Error('The content gallery is temporarily unavailable.'));
        else { photoTags = data.photoTags || null; deletionSupported = data.deletionSupported === true; videoSupported = data.videoSupported === true; nominationsSupported = Array.isArray(data.photobombs); photobombs = data.photobombs || []; votes = data.votes || null; resolve(data.notes); }
      };
      script.onerror = () => { cleanup(); reject(new Error('The content gallery could not be reached.')); };
      const url = new URL(endpoint);
      Object.entries({ feed: kind, photoId, guestName: getName(), callback, check: Date.now() }).forEach(([key, value]) => url.searchParams.set(key, value));
      script.src = url.href;
      document.head.append(script);
    });
  }
  function render(notes) {
    lastNotes = notes;
    window.dispatchEvent(new CustomEvent("challenge-gallery-update", { detail: { challengeId, notes, votes, voting, saveVote, getName, ownership, deletionSupported, deletePhoto, openContent: id => grid.querySelector(`[data-upload-id="${id}"]`)?.click(), openMine: async () => { window.selectChallengeTab?.(details.closest('section[id]')?.id || 'cocktail'); details.closest(".guide-activities")?.setAttribute("open", ""); details.open = true; onlyMine = true; await loadGallery(); gallery.scrollIntoView({ block: "start", behavior: "smooth" }); grid.focus({ preventScroll: true }); } } }));
    voteStatus.textContent = votes ? `${Math.max(0, 3 - votes.selected.length)} of 3 votes left for this challenge. One vote per entry. Tap a voted entry’s button to undo.` : 'Voting will be available when the updated content service is connected.';
    const scrollPosition = grid.scrollLeft;
    const focusedVote = grid.contains(document.activeElement) ? document.activeElement?.dataset.photoId : null;
    grid.replaceChildren();
    let count = 0;
    for (const note of notes) {
      if (!String(note.comment || '').startsWith(prefix) || !/^(image|video)\//.test(String(note.mediaType || ''))) continue;
      let metadata;
      try { metadata = JSON.parse(note.comment.slice(prefix.length)); } catch { continue; }
      if ((metadata.challenge || 'new-photo') !== challengeId && !(challengeId === 'best-photobomb' && photobombs.includes(metadata.id))) continue;
      if (typeof metadata.friend !== 'string') continue;
      const mine = /^[a-f0-9]{64}$/.test(ownership[metadata.id]?.token || '') && sameName(ownership[metadata.id]?.name, getName());
      if (onlyMine && !mine) continue;
      let url;
      try { url = new URL(note.mediaUrl); } catch { continue; }
      if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') continue;
      const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
      if (!id || !/^[\w-]+$/.test(id)) continue;
      const figure = document.createElement('figure');
      const isVideo = String(note.mediaType).startsWith('video/');
      const link = document.createElement('button');
      link.type = 'button'; link.className = 'challenge-photo-open'; link.setAttribute('data-upload-id', metadata.id);
      link.setAttribute('aria-label', 'View photo with ' + metadata.friend);
      link.addEventListener('click', () => {
        showPhotoTags(metadata);
        if (isVideo) {
          const frame = document.createElement('iframe');
          frame.src = 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview?autoplay=1';
          frame.title = 'Shared video'; frame.allow = 'autoplay; fullscreen'; frame.allowFullscreen = true;
          viewer.querySelector('iframe')?.remove(); viewer.querySelector('img').hidden = true;
          viewer.querySelector('button').after(frame);
          viewer.querySelector('p').textContent = caption.textContent; viewer.showModal(); return;
        }
        viewer.querySelector('iframe')?.remove(); viewer.querySelector('img').hidden = false;
        viewer.querySelector('img').src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1600';
        viewer.querySelector('img').alt = image.alt;
        viewer.querySelector('p').textContent = caption.textContent;
        viewer.showModal();
      });
      const image = document.createElement('img');
      image.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800';
      image.alt = 'New-friend photo with ' + metadata.friend;
      image.loading = 'lazy';
      image.addEventListener('error', () => { image.hidden = true; link.textContent = isVideo ? '▶ Play shared video' : 'Open shared photo'; });
      link.append(image);
      if (isVideo) {
        link.setAttribute('aria-label', 'Play video with ' + metadata.friend);
        const play = document.createElement('span'); play.className = 'challenge-video-play'; play.textContent = '▶ Play video'; link.append(play);
      }
      const caption = document.createElement('figcaption');
      const people = [metadata.friend.trim(), ...(photoTags?.[metadata.id] || [])].filter(Boolean).join(', ');
      const credit = people ? `${note.name || 'A guest'} · with ${people}` : `Taken by ${note.name || 'A guest'}`;
      caption.textContent = `${credit}${metadata.caption ? ' · ' + metadata.caption : ''}`;
      figure.append(link, caption); grid.append(figure); count++;
      const actions = document.createElement('div'); actions.className = 'challenge-photo-card-actions';
      figure.append(actions);
      if (votes) {
        const vote = document.createElement('button');
        const selected = votes.selected.includes(metadata.id);
        vote.dataset.photoId = metadata.id;
        vote.type = 'button'; vote.className = 'dance-button challenge-photo-vote';
        vote.textContent = `${selected ? 'Undo vote' : 'Vote'} · ${votes.counts[metadata.id] || 0}`;
        vote.setAttribute('aria-pressed', String(selected));
        vote.setAttribute('aria-label', `${selected ? 'Undo vote for' : 'Vote for'} content with ${metadata.friend}. ${votes.counts[metadata.id] || 0} votes`);
        vote.disabled = voting || (!selected && votes.selected.length >= 3);
        vote.addEventListener('click', () => saveVote(metadata.id)); actions.append(vote);
      }
      const owner = ownership[metadata.id];
      if (deletionSupported && /^[a-f0-9]{64}$/.test(owner?.token || '') && sameName(owner.name, getName())) {
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'dance-text-button challenge-photo-delete'; remove.innerHTML = '<span aria-hidden="true">🗑</span> Delete';
        remove.setAttribute('aria-label', `Delete your content with ${metadata.friend}`);
        remove.disabled = Boolean(deletingPhoto);
        remove.addEventListener('click', () => deletePhoto(metadata.id, remove)); actions.append(remove);
      }
    }
    grid.scrollLeft = scrollPosition;
    if (focusedVote) [...grid.querySelectorAll('[data-photo-id]')].find(control => control.dataset.photoId === focusedVote)?.focus({ preventScroll: true });
    updateBrowse();
    galleryStatus.textContent = count ? `${count} ${onlyMine ? 'of your' : 'shared'} ${count === 1 ? 'item' : 'items'}` : onlyMine ? 'No uploads saved for your name in this browser yet.' : 'Be the first to share a photo or video for this challenge.';
    if (pending && notes.some(note => note.comment === pending.comment && note.mediaName === pending.fileName && note.mediaUrl && /^(image|video)\//.test(String(note.mediaType)))) {
      pending = null;
      retry.hidden = true;
      form.reset(); preview.hidden = true; videoPreview.pause(); videoPreview.removeAttribute('src'); videoPreview.hidden = true; openStep(0);
      selectedFriends = []; friendNames.textContent = 'No guests selected yet.';
      selectedPhoto = null; backup.hidden = true; saveCopy.removeAttribute('href'); retake.hidden = true; cameraStatus.textContent = ''; stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      feedback.textContent = 'Content saved! It’s now in the gallery below.';
      uploadDialog.close();
      galleryStatus.textContent = 'Content saved! It’s now in the gallery.';
      onComplete();
    }
  }
  async function loadGallery() {
    if (loading) return loading;
    gallery.setAttribute('aria-busy', 'true');
    galleryStatus.textContent = 'Loading content…';
    loading = (async () => {
      try { render(await readFeed()); }
      catch (error) { galleryStatus.textContent = error.message; }
      finally { loading = null; gallery.removeAttribute('aria-busy'); }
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
      if (!confirmed) throw new Error('Your vote could not be confirmed. Use the refresh icon at the top before trying again.');
      galleryStatus.textContent = 'Your votes are saved.';
    } catch (error) { galleryStatus.textContent = error.message || 'Your vote could not be confirmed. Use the refresh icon at the top before trying again.'; }
    finally {
      voting = false;
      const message = galleryStatus.textContent;
      render(lastNotes);
      galleryStatus.textContent = message;
    }
    return galleryStatus.textContent;
  }
  async function deletePhoto(id, remove) {
    const owner = ownership[id];
    if (deletingPhoto || !owner || !sameName(owner.name, getName())) return;
    if (!window.confirm('Delete this shared content? It will be removed from the gallery and moved to Drive trash. The original on your phone will stay untouched.')) return;
    deletingPhoto = id; remove.disabled = true;
    galleryStatus.textContent = 'Deleting your content…';
    try {
      await readFeed();
      if (!deletionSupported) throw new Error('Content deletion is not available yet. Please try again after the updated service is connected.');
      const body = new FormData();
      Object.entries({ formType: 'challenge-photo-delete', photoId: id, deleteToken: owner.token }).forEach(([key, value]) => body.set(key, value));
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
      let confirmed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        if ((await readFeed('challenge-photo-status', id)).deleted) { confirmed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (!confirmed) throw new Error('The deletion could not be confirmed. Use the refresh icon at the top before trying again.');
      delete ownership[id];
      try { saveOwnership(); } catch { /* Stale ownership cannot authorize a different photo. */ }
      await loadGallery();
      galleryStatus.textContent = 'Your content was deleted.';
    } catch (error) { galleryStatus.textContent = error.message; return error.message; }
    finally { deletingPhoto = null; remove.disabled = false; grid.querySelectorAll('button').forEach(button => { button.disabled = false; }); }
  }
  window.addEventListener('challenge-refresh-galleries', event => { onlyMine = false; event.detail.tasks.push(loadGallery()); });
  if (challengeId === 'best-photobomb') {
    const choose = document.createElement('button');
    choose.type = 'button'; choose.className = 'dance-button'; choose.textContent = 'Choose an uploaded photo or video';
    addContent.before(choose);
    const picker = document.createElement('dialog'); picker.className = 'challenge-upload-dialog';
    picker.setAttribute('aria-labelledby', 'photobomb-picker-title');
    picker.innerHTML = '<div class="challenge-heading"><h3 id="photobomb-picker-title">Choose a photobomb</h3><button type="button" class="dance-text-button">Close</button></div><p>Browse all challenge uploads, preview a photo or video, then nominate your favorite photobomb. Swipe to see more.</p><p role="status"></p><div class="challenge-photo-gallery" tabindex="0" aria-label="All challenge photos and videos"></div>';
    document.body.append(picker);
    picker.querySelector('button').addEventListener('click', () => picker.close());
    choose.setAttribute('aria-haspopup', 'dialog');
    const message = picker.querySelector('[role="status"]');
    const choices = picker.querySelector('.challenge-photo-gallery');
    let nominating = false;
    choose.addEventListener('click', async () => {
      if (!requireIdentity()) return;
      picker.showModal(); choices.replaceChildren(); message.textContent = 'Loading all uploads…';
      try {
        const notes = await readFeed(); render(notes);
        if (!nominationsSupported) { message.textContent = 'Choosing existing uploads will be ready when the updated content service is connected.'; return; }
        const seen = new Set();
        for (const note of notes) {
          if (!String(note.comment || '').startsWith(prefix) || !/^(image|video)\//.test(String(note.mediaType || ''))) continue;
          let meta, url;
          try { meta = JSON.parse(note.comment.slice(prefix.length)); url = new URL(note.mediaUrl); } catch { continue; }
          const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
          if (!meta.id || seen.has(meta.id) || !id || !/^[\w-]+$/.test(id) || url.protocol !== 'https:' || url.hostname !== 'drive.google.com') continue;
          seen.add(meta.id);
          const figure = document.createElement('figure');
          const image = document.createElement('img'); image.loading = 'lazy'; image.alt = 'Upload by ' + (note.name || 'a guest');
          image.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800';
          const caption = document.createElement('figcaption'); caption.textContent = `${note.name || 'A guest'}${meta.caption ? ' · ' + meta.caption : ''}`;
          const previewButton = document.createElement('button'); previewButton.type = 'button'; previewButton.className = 'dance-text-button';
          const isVideo = String(note.mediaType).startsWith('video/'); previewButton.textContent = isVideo ? '▶ Preview video' : 'Preview photo';
          previewButton.addEventListener('click', () => {
            showPhotoTags(meta);
            viewer.querySelector('iframe')?.remove(); viewer.querySelector('img').hidden = isVideo;
            if (isVideo) {
              const frame = document.createElement('iframe'); frame.src = 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview'; frame.title = 'Shared video'; frame.allowFullscreen = true; viewer.querySelector('button').after(frame);
            } else { viewer.querySelector('img').src = image.src.replace('w800', 'w1600'); viewer.querySelector('img').alt = image.alt; }
            viewer.querySelector('p').textContent = caption.textContent; viewer.showModal();
          });
          const nominate = document.createElement('button'); nominate.type = 'button'; nominate.className = 'dance-button';
          const already = photobombs.includes(meta.id) || meta.challenge === challengeId;
          nominate.textContent = already ? 'Already in Best Photobomb' : 'Nominate for Best Photobomb'; nominate.disabled = already;
          nominate.addEventListener('click', async () => {
            if (nominating || !requireIdentity()) return;
            nominating = true; nominate.disabled = true; message.textContent = 'Saving nomination…';
            try {
              const body = new FormData();
              Object.entries({ formType: 'challenge-photobomb', guestName: getName(), photoId: meta.id }).forEach(([key, value]) => body.set(key, value));
              await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(60000) });
              let confirmed = false;
              for (let attempt = 0; attempt < 4; attempt++) {
                render(await readFeed());
                if (photobombs.includes(meta.id)) { confirmed = true; break; }
                if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 1200));
              }
              if (!confirmed) throw new Error('Your nomination could not be confirmed. Close and reopen this picker to check before trying again.');
              nominate.textContent = 'Already in Best Photobomb'; onComplete(); message.textContent = 'Nominated! This upload is now also in Best Photobomb.';
            } catch (error) { message.textContent = error.message; nominate.disabled = false; }
            finally { nominating = false; }
          });
          figure.append(image, caption, previewButton, nominate); choices.append(figure);
        }
        message.textContent = seen.size ? `${seen.size} photos and videos to browse.` : 'No challenge uploads yet. Check back after guests share photos or videos.';
      } catch (error) { message.textContent = error.message; }
    });
  }
  void loadGallery();
  details.addEventListener('toggle', event => { if (event.target !== details) return; if (details.open) { void loadGallery(); updateBrowse(); } else { onlyMine = false; stopCamera(); } });
  window.addEventListener('challenge-identity-ready', async () => {
    paintStep();
    if (loading) await loading;
    void loadGallery();
  });
  fileInput.addEventListener('change', () => {
    if (!requireIdentity()) { fileInput.value = ''; return; }
    stopCamera(); selectedPhoto = null; backup.hidden = true; saveCopy.removeAttribute('href'); retake.hidden = true; preview.hidden = true; videoPreview.pause(); videoPreview.hidden = true;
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
    if (pending) { feedback.textContent = 'The previous upload is still unconfirmed. Use the refresh icon at the top before submitting again to avoid duplicates.'; await loadGallery(); return; }
    if (!requireIdentity()) { feedback.textContent = 'Please save your name before sharing.'; return; }
    const file = selectedPhoto;
    if (!file) { feedback.textContent = 'Take a photo, record a video, or choose a photo first.'; openStep(0); startCamera.focus(); return; }
    if (file.size > (file.type.startsWith('video/') ? 15 : 10) * 1024 * 1024) { feedback.textContent = 'This content is too large. Please capture it again.'; return; }
    if (!form.reportValidity()) return;
    stopCamera();
    busy = true; button.disabled = true; fileInput.disabled = true; friendButton.disabled = true;
    startCamera.disabled = true; retake.disabled = true;
    feedback.textContent = 'Uploading content… Please keep this page open.';
    try {
      await loadGallery();
      if (file.type.startsWith('video/') && !videoSupported) throw new Error('Video sharing will be ready after the updated content service is connected. Your recorded clip is still here.');
      if (!deletionSupported) throw new Error('Uploads with content deletion will be ready after the updated content service is connected. Your selected content is still here.');
      if (!globalThis.crypto?.getRandomValues) throw new Error('This browser cannot securely identify your uploads. Please use a current browser.');
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const deleteToken = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('This content could not be read. Please capture it again.')); reader.readAsDataURL(file);
      });
      const token = requestId();
      ownership[token] = { token: deleteToken, name: getName() };
      try { saveOwnership(); }
      catch { delete ownership[token]; throw new Error('Your browser could not save content ownership. Enable browser storage before uploading so you can delete your content later.'); }
      const comment = prefix + JSON.stringify({ challenge: challengeId, id: token, friend: selectedFriends.join(', '), caption: captionInput.value.trim() });
      const fileName = 'new-friend-' + token + '.' + ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif','video/mp4':'mp4','video/webm':'webm'}[file.type]);
      const body = new FormData();
      Object.entries({ formType: 'note', name: getName(), comment, mediaName: fileName, mediaType: file.type, mediaData: encoded, deleteToken, submittedAt: new Date().toISOString() }).forEach(([key, value]) => body.set(key, value));
      pending = { comment, fileName };
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body, signal: AbortSignal.timeout(90000) });
      for (let attempt = 0; attempt < 4 && pending; attempt++) {
        await loadGallery();
        if (pending && attempt < 3) await new Promise(resolve => setTimeout(resolve, 2000));
      }
      if (pending) feedback.textContent = 'We haven’t confirmed this content was saved yet. Save a copy to your device above, keep this page open, and use the refresh icon at the top to check before trying another upload.';
    } catch (error) { feedback.textContent = pending ? 'The upload could not be confirmed. Save a copy to your device above and use the refresh icon at the top before retrying. Keep this page open.' : error.message; }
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
  const favoritesDialog = document.createElement('dialog');
  favoritesDialog.id = 'guest-favorites-dialog';
  favoritesDialog.className = 'challenge-upload-dialog memory-favorites-dialog';
  favoritesDialog.setAttribute('aria-labelledby', 'guest-favorites-title');
  favoritesDialog.innerHTML = '<div class="challenge-heading"><h3 id="guest-favorites-title">Gallery</h3><button type="button" class="dance-text-button">Close</button></div><label for="memory-sort">Browse by</label> <select id="memory-sort"><option value="favorites">Favorites</option><option value="challenge">Challenge</option></select><p class="dance-fine">Newest uploads first in each group. Tap a photo or video to open it.</p><p class="dance-fine" data-gallery-vote-status role="status"></p><div data-favorites-content></div>';
  document.body.append(favoritesDialog);
  const favoritesSort = favoritesDialog.querySelector('select');
  const favoritesContent = favoritesDialog.querySelector('[data-favorites-content]');
  favoritesDialog.querySelector('button').addEventListener('click', () => favoritesDialog.close());
  favoritesDialog.addEventListener('click', event => { if (event.target === favoritesDialog) favoritesDialog.close(); });
  favorites.querySelector('[aria-controls="guest-favorites-dialog"]').addEventListener('click', () => { paint(); favoritesDialog.showModal(); });
  favoritesSort.addEventListener('change', paint);
  const challengeLabels = { introduction: 'Make an introduction', hola: 'Language greeting', 'new-photo': 'New friends', 'best-photobomb': 'Best photobomb', 'live-music': 'Live music', clothespin: 'Pass the clothespin', generations: 'Generations photo', 'first-dance': 'First dance', 'sparkler-exit': 'Sparkler exit' };
  const uploadsDialog = document.createElement('dialog');
  uploadsDialog.className = 'challenge-upload-dialog memory-uploads-dialog';
  uploadsDialog.setAttribute('aria-labelledby', 'my-uploads-title');
  uploadsDialog.innerHTML = '<div class="challenge-heading"><h3 id="my-uploads-title">My photos &amp; videos</h3><button type="button" class="dance-text-button">Close</button></div><p class="dance-fine" data-upload-status role="status"></p><div class="photo-navigation"><button type="button" class="dance-text-button" data-upload-prev aria-label="Previous upload">← Previous</button><button type="button" class="dance-text-button" data-upload-next aria-label="Next upload">Next →</button></div><div class="memory-uploads-slider" tabindex="0" role="region" aria-label="Your uploads. Swipe or use the arrow keys to browse."></div>';
  document.body.append(uploadsDialog);
  const uploadsSlider = uploadsDialog.querySelector('.memory-uploads-slider');
  const uploadsStatus = uploadsDialog.querySelector('[data-upload-status]');
  const previous = uploadsDialog.querySelector('[data-upload-prev]');
  const next = uploadsDialog.querySelector('[data-upload-next]');
  uploadsDialog.querySelector('.challenge-heading button').addEventListener('click', () => uploadsDialog.close());
  uploadsDialog.addEventListener('click', event => { if (event.target === uploadsDialog) uploadsDialog.close(); });
  uploadsDialog.addEventListener('close', () => {
    active = '';
    document.querySelector('[data-memory-panel="uploads"]').setAttribute('aria-expanded', 'false');
  });
  function browseUploads(direction) { uploadsSlider.scrollBy({left: direction * uploadsSlider.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); }
  previous.addEventListener('click', () => browseUploads(-1));
  next.addEventListener('click', () => browseUploads(1));
  uploadsSlider.addEventListener('keydown', event => {
    if (event.target !== uploadsSlider || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); browseUploads(event.key === 'ArrowLeft' ? -1 : 1);
  });
  function updateUploadNavigation() {
    previous.disabled = uploadsSlider.scrollLeft <= 2;
    next.disabled = uploadsSlider.scrollLeft + uploadsSlider.clientWidth >= uploadsSlider.scrollWidth - 2;
  }
  uploadsSlider.addEventListener('scroll', updateUploadNavigation);
  window.addEventListener('resize', updateUploadNavigation);
  function paintUploads(all) {
    const position = uploadsSlider.scrollLeft;
    const mine = all.filter(e => /^[a-f0-9]{64}$/.test(e.feed.ownership[e.meta.id]?.token || '') && String(e.feed.ownership[e.meta.id]?.name).trim().toLocaleLowerCase() === String(e.feed.getName()).trim().toLocaleLowerCase());
    uploadsSlider.replaceChildren();
    uploadsStatus.textContent = mine.length ? `${mine.length} ${mine.length === 1 ? 'upload' : 'uploads'} · Swipe or use Previous and Next. Tap content to open it.` : 'No uploads found for your name in this browser. Use the browser you uploaded from.';
    const labels = { introduction: 'Make an introduction', hola: 'Language greeting', 'new-photo': 'New friends', 'best-photobomb': 'Best photobomb', 'live-music': 'Live music', clothespin: 'Pass the clothespin', generations: 'Generations photo', 'first-dance': 'First dance', 'sparkler-exit': 'Sparkler exit' };
    for (const entry of mine) {
      const card = document.createElement('figure');
      const open = document.createElement('button'); open.type = 'button'; open.className = 'challenge-photo-open';
      const challenge = labels[entry.meta.challenge || 'new-photo'] || entry.meta.challenge;
      open.setAttribute('aria-label', `Open your ${entry.note.mediaType.startsWith('video/') ? 'video' : 'photo'} for ${challenge}`);
      const image = document.createElement('img'); image.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(entry.id)}&sz=w800`; image.alt = entry.meta.caption || challenge; image.loading = 'lazy';
      open.append(image);
      const play = document.createElement('span'); play.className = 'challenge-video-play'; play.textContent = entry.note.mediaType.startsWith('video/') ? '▶ Play video' : 'Open photo';
      open.append(play);
      image.addEventListener('error', () => { image.hidden = true; });
      open.addEventListener('click', () => entry.feed.openContent(entry.meta.id));
      const caption = document.createElement('figcaption'); caption.textContent = challenge;
      const count = document.createElement('p'); const total = Number(entry.feed.votes?.counts?.[entry.meta.id]) || 0;
      count.textContent = entry.feed.votes ? `${total} ${total === 1 ? 'vote' : 'votes'}` : 'Votes unavailable';
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'dance-text-button challenge-photo-delete'; remove.innerHTML = '<span aria-hidden="true">🗑</span> Delete'; remove.disabled = !entry.feed.deletionSupported;
      remove.setAttribute('aria-label', `Delete your upload for ${challenge}`);
      remove.addEventListener('click', async () => {
        uploadsStatus.textContent = 'Confirm deletion to remove this upload.';
        const message = await entry.feed.deletePhoto(entry.meta.id, remove);
        uploadsStatus.textContent = message || (entry.feed.ownership[entry.meta.id] ? 'Upload kept.' : 'Your content was deleted.');
      });
      const actions = document.createElement('div'); actions.className = 'challenge-photo-card-actions';
      actions.append(count, remove);
      card.append(open, caption, actions); uploadsSlider.append(card);
    }
    uploadsSlider.scrollLeft = position;
    requestAnimationFrame(updateUploadNavigation);
  }
  function entries() {
    const result = new Map();
    for (const feed of feeds.values()) for (const [order, note] of feed.notes.entries()) {
      const prefix = 'Wedding Challenges / New-Friend Photo / ';
      if (!String(note.comment || '').startsWith(prefix)) continue;
      try {
        const meta = JSON.parse(note.comment.slice(prefix.length));
        if (!meta.id || !/^(image|video)\//.test(note.mediaType || '')) continue;
        if ((meta.challenge || 'new-photo') !== feed.challengeId) continue;
        const url = new URL(note.mediaUrl);
        const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
        if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com' || !/^[\w-]+$/.test(id || '')) continue;
        result.set(meta.id, { note, meta, id, feed, order });
      } catch { /* Ignore malformed entries. */ }
    }
    return [...result.values()].sort((a, b) => a.order - b.order);
  }
  function paint() {
    const all = entries();
    panel.hidden = !active || active === 'uploads';
    panel.replaceChildren();
    if (active === 'uploads') paintUploads(all);
    if (active && active !== 'uploads') {
      const title = document.createElement('h3');
      title.textContent = 'Upload leaderboard';
      panel.append(title);
      const status = document.createElement('p'); status.className = 'dance-fine';
      status.textContent = !feeds.size ? 'Open a photo challenge below to load shared content.' : 'One shared photo or video = one upload. Counts reflect the galleries loaded on this page.';
      panel.append(status);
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
    const focusedHeart = favoritesContent.contains(document.activeElement) ? document.activeElement.dataset.voteId : null;
    favoritesContent.replaceChildren();
    const groups = new Map();
    for (const entry of all) {
      const count = Number(entry.feed.votes?.counts?.[entry.meta.id]) || 0;
      if (favoritesSort.value === 'favorites' && !count) continue;
      const group = favoritesSort.value === 'favorites' ? 'Guest favorites' : challengeLabels[entry.meta.challenge || 'new-photo'] || entry.meta.challenge;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({...entry, count});
    }
    if (!groups.size) {
      const status = document.createElement('p'); status.setAttribute('role', 'status');
      status.textContent = favoritesSort.value === 'favorites' ? 'No favorites yet. Vote for photos and videos in the challenge galleries.' : 'No shared photos or videos yet.';
      favoritesContent.append(status);
    }
    for (const [label, items] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
      const heading = document.createElement('h4'); heading.textContent = label;
      const grid = document.createElement('div'); grid.className = 'memory-favorites-grid';
      for (const entry of items) {
        const card = document.createElement('button'); card.type = 'button'; card.className = 'dance-text-button';
        const image = document.createElement('img'); image.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(entry.id)}&sz=w800`; image.alt = entry.meta.caption || `Shared moment from ${entry.note.name || 'a guest'}`; image.loading = 'lazy';
        const caption = document.createElement('span'); caption.textContent = `${entry.note.name || 'A guest'} · ${entry.count} ${entry.count === 1 ? 'vote' : 'votes'}${entry.note.mediaType.startsWith('video/') ? ' · Play video' : ' · Open photo'}`;
        card.append(image);
        card.addEventListener('click', () => entry.feed.openContent(entry.meta.id));
        const tile = document.createElement('div'); tile.className = 'memory-gallery-tile';
        const media = document.createElement('div'); media.className = 'memory-gallery-media';
        media.append(card);
        const heart = document.createElement('button'); heart.type = 'button'; heart.className = 'memory-gallery-heart';
        heart.dataset.voteId = entry.meta.id;
        const selected = entry.feed.votes?.selected.includes(entry.meta.id) || false;
        heart.textContent = selected ? '♥' : '♡';
        heart.setAttribute('aria-pressed', String(selected));
        heart.setAttribute('aria-label', `${selected ? 'Undo your vote for' : 'Vote for'} this upload by ${entry.note.name || 'a guest'}`);
        heart.disabled = !entry.feed.votes || entry.feed.voting || (!selected && entry.feed.votes.selected.length >= 3);
        heart.addEventListener('click', async () => {
          const status = favoritesDialog.querySelector('[data-gallery-vote-status]');
          status.textContent = 'Saving your vote…';
          const message = await entry.feed.saveVote(entry.meta.id);
          status.textContent = message || 'Vote unchanged.';
        });
        media.append(heart); tile.append(media, caption); grid.append(tile);
      }
      favoritesContent.append(heading, grid);
    }
    if (focusedHeart) [...favoritesContent.querySelectorAll('[data-vote-id]')].find(button => button.dataset.voteId === focusedHeart)?.focus({ preventScroll: true });
  }
  const refreshAll = document.querySelector('#challenge-refresh-content');
  refreshAll.addEventListener('click', async () => {
    refreshAll.disabled = true; refreshAll.setAttribute('aria-busy', 'true');
    try {
      const tasks = [];
      window.dispatchEvent(new CustomEvent('challenge-refresh-galleries', { detail: { tasks } }));
      await Promise.all(tasks);
    }
    finally { refreshAll.disabled = false; refreshAll.removeAttribute('aria-busy'); }
  });
  window.addEventListener('challenge-gallery-update', event => { feeds.set(event.detail.challengeId, event.detail); paint(); });
  window.addEventListener('challenge-identity-ready', () => { if (uploadsDialog.open) uploadsDialog.close(); });
  document.querySelectorAll('[data-memory-panel]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.memoryPanel === 'uploads' && window.requireChallengeIdentity && !window.requireChallengeIdentity()) return;
    if (button.dataset.memoryPanel === 'uploads') {
      active = 'uploads';
      document.querySelectorAll('[data-memory-panel]').forEach(b => b.setAttribute('aria-expanded', String(b === button)));
      paint(); uploadsDialog.showModal(); updateUploadNavigation(); return;
    }
    active = active === button.dataset.memoryPanel ? '' : button.dataset.memoryPanel;
    document.querySelectorAll('[data-memory-panel]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.memoryPanel === active)));
    paint(); if (active) panel.focus({preventScroll:true});
  }));
})();
