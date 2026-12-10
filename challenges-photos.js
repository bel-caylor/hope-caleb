/* Reuse the existing public notes/Drive service; never infer success from an opaque POST. */
window.initChallengePhotos = ({ details, form, getName, onComplete }) => {
  const endpoint = HOME_RSVP.scriptUrl;
  const prefix = 'Wedding Challenges / New-Friend Photo / ';
  const button = form.querySelector('[type="submit"]');
  const controls = document.createElement('div');
  controls.className = 'challenge-photo-controls';
  controls.innerHTML = `<label for="friend-photo">Choose or take a photo<input id="friend-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" required></label>
    <img id="friend-photo-preview" class="challenge-photo-preview" alt="Selected photo preview" hidden>
    <label for="friend-photo-name">Your new friend’s first name<input id="friend-photo-name" maxlength="100" required autocomplete="off"></label>
    <p class="dance-fine">Ask everyone pictured before sharing. Photos and names will be visible to other guests in this gallery and stored in the couple’s shared photo collection. Choose a photo up to 10 MB.</p>`;
  form.prepend(controls);
  const fileInput = controls.querySelector('[type="file"]');
  const friendInput = controls.querySelector('[type="text"], #friend-photo-name');
  const preview = controls.querySelector('img');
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
      const callback = 'challengePhotos_' + crypto.randomUUID().replaceAll('-', '');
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
      if (typeof metadata.friend !== 'string') continue;
      let url;
      try { url = new URL(note.mediaUrl); } catch { continue; }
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
    galleryStatus.textContent = count ? `${count} shared ${count === 1 ? 'photo' : 'photos'}` : 'Be the first to share a new-friend photo.';
    if (pending && notes.some(note => note.comment === pending.comment && note.mediaName === pending.fileName && note.mediaUrl && String(note.mediaType).startsWith('image/'))) {
      pending = null;
      retry.hidden = true;
      form.reset(); preview.hidden = true;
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
  details.addEventListener('toggle', () => { if (details.open) void loadGallery(); });
  fileInput.addEventListener('change', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    preview.hidden = true;
    const file = fileInput.files[0];
    fileInput.setCustomValidity('');
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size > 10 * 1024 * 1024 || !file.size) {
      fileInput.setCustomValidity('Choose a JPEG, PNG, WebP, HEIC, or HEIF photo up to 10 MB.'); fileInput.reportValidity(); return;
    }
    previewUrl = URL.createObjectURL(file); preview.src = previewUrl; preview.hidden = false;
  });
  preview.addEventListener('error', () => { preview.hidden = true; feedback.textContent = 'This phone cannot preview that format. You can still share it or choose a JPEG photo.'; });
  friendInput.addEventListener('input', () => friendInput.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    if (pending) { feedback.textContent = 'The previous upload is still unconfirmed. Refresh photos before submitting again to avoid duplicates.'; await loadGallery(); return; }
    if (!getName()) { feedback.textContent = 'Please save your name above before sharing.'; document.querySelector('#challenge-name').focus(); return; }
    if (!friendInput.value.trim()) { friendInput.setCustomValidity('Please enter your new friend’s first name.'); friendInput.reportValidity(); return; }
    const file = fileInput.files[0];
    if (!file || !form.reportValidity()) return;
    busy = true; button.disabled = true; fileInput.disabled = true; friendInput.disabled = true;
    feedback.textContent = 'Uploading photo… Please keep this page open.';
    try {
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('This photo could not be read. Please choose it again.')); reader.readAsDataURL(file);
      });
      const token = crypto.randomUUID();
      const comment = prefix + JSON.stringify({ id: token, friend: friendInput.value.trim() });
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
    finally { busy = false; button.disabled = false; fileInput.disabled = false; friendInput.disabled = false; retry.hidden = !pending; }
  });
};
