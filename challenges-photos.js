/* Reuse the existing public notes/Drive service; never infer success from an opaque POST. */
window.initChallengePhotos = ({ details, form, getName, onComplete, challengeId = 'new-photo' }) => {
  const endpoint = HOME_RSVP.scriptUrl;
  let requestSequence = 0;
  const requestId = () => globalThis.crypto?.randomUUID?.() || `request-${Date.now().toString(36)}-${++requestSequence}-${Math.random().toString(36).slice(2)}`;
  const prefix = 'Wedding Challenges / New-Friend Photo / ';
  const button = form.querySelector('[type="submit"]');
  const controls = document.createElement('div');
  controls.className = 'challenge-photo-controls';
  controls.innerHTML = `<div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-start">Take a photo</button><button type="button" class="dance-text-button" id="friend-camera-retake" hidden>Retake photo</button></div>
    <div id="friend-camera" class="challenge-camera" hidden>
      <video id="friend-camera-video" autoplay muted playsinline aria-label="Live camera preview"></video>
      <div class="challenge-actions"><button type="button" class="dance-button" id="friend-camera-capture" disabled>Capture photo</button><button type="button" class="dance-text-button" id="friend-camera-flip">Switch camera</button><button type="button" class="dance-text-button" id="friend-camera-close">Close camera</button></div>
    </div>
    <p id="friend-camera-status" class="dance-fine" role="status"></p>
    <label for="friend-photo">Or choose from your phone<input id="friend-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label>
    <img id="friend-photo-preview" class="challenge-photo-preview" alt="Selected photo preview" hidden>
    <p class="dance-fine">Review your photo before sharing. Taking a photo does not upload it or save it to your phone.</p>
    <div class="challenge-name-choice"><p>Who’s in your photo?</p><p id="friend-photo-names" class="challenge-selected-names">No guests selected yet.</p><button type="button" class="dance-button" id="friend-photo-choose">Choose guests</button></div>
    <p class="dance-fine">Ask everyone pictured before sharing. Photos and names will be visible to other guests in this gallery and stored in the couple’s shared photo collection. Choose a photo up to 10 MB.</p>`;
  // Give each challenge its own accessible controls and gallery.
  controls.innerHTML = controls.innerHTML.replaceAll('friend-', `${challengeId}-friend-`);
  const findControl = selector => controls.querySelector(selector.replaceAll('friend-', `${challengeId}-friend-`));
  form.prepend(controls);
  const fileInput = controls.querySelector('[type="file"]');
  const friendButton = findControl('#friend-photo-choose');
  const friendNames = findControl('#friend-photo-names');
  let selectedFriends = [];
  const guestPicker = window.createChallengeGuestPicker();
  friendButton.setAttribute('aria-haspopup', 'dialog');
  friendButton.addEventListener('click', () => {
    stopCamera();
    return guestPicker.open({ title: 'Who’s in your photo?', getSelected: () => selectedFriends, onChange: names => {
      selectedFriends = names; friendNames.textContent = names.length ? names.join(', ') : 'No guests selected yet.';
    } });
  });
  const preview = controls.querySelector('img');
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
  }
  startCamera.addEventListener('click', openCamera);
  retake.addEventListener('click', openCamera);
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
      cameraStatus.textContent = 'Photo captured. Review it below, retake it if you like, then share when ready.';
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
  gallery.innerHTML = `<h3 id="friend-gallery-title">New friends, new memories</h3><button type="button" class="dance-text-button">Refresh photos</button><p class="dance-fine" role="status"></p><div class="challenge-photo-gallery"></div>`;
  gallery.innerHTML = gallery.innerHTML.replaceAll('friend-gallery-title', `${challengeId}-gallery-title`);
  gallery.setAttribute('aria-labelledby', `${challengeId}-gallery-title`);
  details.append(gallery);
  const galleryStatus = gallery.querySelector('[role="status"]');
  const grid = gallery.querySelector('.challenge-photo-gallery');
  const refresh = gallery.querySelector('button');
  let previewUrl;
  let busy = false;
  let loading;
  let pending;
  function readFeed() {
    return new Promise((resolve, reject) => {
      const callback = 'challengePhotos_' + requestId().replaceAll('-', '');
      const script = document.createElement('script');
      const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
      const timer = setTimeout(() => { cleanup(); reject(new Error('The photo gallery could not be reached. Please refresh photos.')); }, 25000);
      window[callback] = data => {
        cleanup();
        if (!Array.isArray(data?.notes)) reject(new Error('The photo gallery is temporarily unavailable.'));
        else resolve(data.notes);
      };
      script.onerror = () => { cleanup(); reject(new Error('The photo gallery could not be reached.')); };
      script.src = endpoint + '?feed=public&callback=' + callback + '&check=' + Date.now();
      document.head.append(script);
    });
  }
  function render(notes) {
    grid.replaceChildren();
    let count = 0;
    for (const note of notes) {
      if (!String(note.comment || '').startsWith(prefix) || !String(note.mediaType || '').startsWith('image/')) continue;
      let metadata;
      try { metadata = JSON.parse(note.comment.slice(prefix.length)); } catch { continue; }
      if ((metadata.challenge || 'new-photo') !== challengeId) continue;
      if (typeof metadata.friend !== 'string') continue;
      let url;
      try { url = new URL(note.mediaUrl); } catch { continue; }
      if ((metadata.challenge || 'new-photo') !== challengeId) continue;
      if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') continue;
      const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
      if (!id || !/^[\w-]+$/.test(id)) continue;
      const figure = document.createElement('figure');
      const link = document.createElement('a');
      link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      const image = document.createElement('img');
      image.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800';
      image.alt = 'New-friend photo with ' + metadata.friend;
      image.loading = 'lazy';
      image.addEventListener('error', () => { image.hidden = true; link.textContent = 'Open shared photo'; });
      link.append(image);
      const caption = document.createElement('figcaption');
      caption.textContent = `${note.name || 'A guest'} · with ${metadata.friend}`;
      figure.append(link, caption); grid.append(figure); count++;
    }
    galleryStatus.textContent = count ? `${count} shared ${count === 1 ? 'photo' : 'photos'}` : 'Be the first to share a photo for this challenge.';
    if (pending && notes.some(note => note.comment === pending.comment && note.mediaName === pending.fileName && note.mediaUrl && String(note.mediaType).startsWith('image/'))) {
      pending = null;
      retry.hidden = true;
      form.reset(); preview.hidden = true;
      selectedFriends = []; friendNames.textContent = 'No guests selected yet.';
      selectedPhoto = null; retake.hidden = true; cameraStatus.textContent = ''; stopCamera();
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
  refresh.addEventListener('click', loadGallery);
  details.addEventListener('toggle', () => { if (details.open) void loadGallery(); else stopCamera(); });
  fileInput.addEventListener('change', () => {
    stopCamera(); selectedPhoto = null; retake.hidden = true; preview.hidden = true;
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
    if (!selectedFriends.length) { feedback.textContent = 'Choose the guests in your photo first.'; friendButton.focus(); return; }
    const file = selectedPhoto;
    if (!file) { feedback.textContent = 'Take a photo or choose one from your phone first.'; startCamera.focus(); return; }
    if (!form.reportValidity()) return;
    stopCamera();
    busy = true; button.disabled = true; fileInput.disabled = true; friendButton.disabled = true;
    startCamera.disabled = true; retake.disabled = true;
    feedback.textContent = 'Uploading photo… Please keep this page open.';
    try {
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('This photo could not be read. Please choose it again.')); reader.readAsDataURL(file);
      });
      const token = requestId();
      const comment = prefix + JSON.stringify({ challenge: challengeId, id: token, friend: selectedFriends.join(', ') });
      const fileName = 'new-friend-' + token + '.' + ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'}[file.type]);
      const body = new FormData();
      Object.entries({ formType: 'note', name: getName(), comment, mediaName: fileName, mediaType: file.type, mediaData: encoded, submittedAt: new Date().toISOString() }).forEach(([key, value]) => body.set(key, value));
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
