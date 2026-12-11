/* Record locally; only the explicit Share content action uploads the clip. */
window.createChallengeClipRecorder = (container, { beforeOpen, isBusy, onReady }) => {
  const area = document.createElement('div');
  area.className = 'challenge-video-recorder';
  area.innerHTML = '<button type="button" class="dance-button">Record a video</button><p class="dance-fine">Up to 10 seconds with sound. Nothing is uploaded until you tap Share content.</p><div hidden><video autoplay muted playsinline aria-label="Live video preview"></video><div class="challenge-actions"><button type="button" class="dance-button">Start recording</button><button type="button" class="dance-text-button">Cancel video</button></div></div><p class="dance-fine" role="status"></p>';
  container.querySelector('.challenge-actions').after(area);
  const [open, record, close] = area.querySelectorAll('button');
  const panel = area.querySelector('div');
  const video = area.querySelector('video');
  const status = area.querySelector('[role="status"]');
  const dialog = document.createElement('dialog');
  dialog.className = 'challenge-capture-dialog'; dialog.setAttribute('aria-label', 'Record a video');
  const title = document.createElement('h3'); title.textContent = 'Record a video';
  const dismiss = document.createElement('button');
  dismiss.type = 'button'; dismiss.className = 'dance-text-button'; dismiss.textContent = 'Close';
  dialog.append(title, dismiss, panel, status); document.body.append(dialog);
  open.setAttribute('aria-haspopup', 'dialog');
  dismiss.addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) cancel(); });
  let stream, recorder, timer, ticker, generation = 0;
  const limit = 15 * 1024 * 1024;
  function release(closeDialog = true) {
    if (closeDialog && dialog.open) dialog.close();
    clearTimeout(timer); clearInterval(ticker);
    stream?.getTracks().forEach(track => track.stop()); stream = null;
    video.srcObject = null; panel.hidden = true; open.disabled = false; record.disabled = false;
    record.textContent = 'Start recording';
  }
  function cancel() {
    generation++;
    if (recorder?.state === 'recording') recorder.stop();
    recorder = null; release(); status.textContent = '';
  }
  open.addEventListener('click', async () => {
    if (isBusy()) return;
    beforeOpen();
    dialog.showModal();
    const current = ++generation;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status.textContent = 'Video recording is unavailable in this browser. Try Safari or Chrome over HTTPS, or take a photo instead.'; return;
    }
    open.disabled = true;
    status.textContent = 'Allow camera and microphone access to record a short video.';
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } } });
      if (current !== generation) { opened.getTracks().forEach(track => track.stop()); return; }
      stream = opened; video.srcObject = opened; panel.hidden = false; await video.play();
      if (current !== generation) return;
      status.textContent = 'Ready. Tap Start recording. Recording stops after 10 seconds.';
    } catch {
      if (current !== generation) return;
      release(false); status.textContent = 'Could not open the camera and microphone. Check browser permissions, or take a photo instead.';
    }
  });
  record.addEventListener('click', () => {
    if (isBusy()) return;
    if (recorder?.state === 'recording') { recorder.stop(); record.disabled = true; return; }
    if (!stream) return;
    const current = generation;
    const chunks = []; let size = 0, tooLarge = false, failed = false;
    const mimeType = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { cancel(); dialog.showModal(); status.textContent = 'This browser cannot record a supported video format. Please take a photo instead.'; return; }
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8000000, audioBitsPerSecond: 128000 });
      const active = recorder;
      active.ondataavailable = event => {
        if (!event.data.size) return;
        size += event.data.size;
        if (size > limit) { tooLarge = true; if (active.state === 'recording') active.stop(); }
        else chunks.push(event.data);
      };
      active.onerror = () => { failed = true; cancel(); dialog.showModal(); status.textContent = 'Recording failed. Please try again.'; };
      active.onstop = () => {
        if (current !== generation) return;
        release(); recorder = null;
        if (failed || tooLarge || !size) { dialog.showModal(); status.textContent = tooLarge ? 'That recording exceeded 15 MB. Please try a shorter clip.' : 'No video was captured. Please try again.'; return; }
        const type = active.mimeType.split(';')[0];
        const file = new File(chunks, 'wedding-clip.' + (type === 'video/mp4' ? 'mp4' : 'webm'), { type });
        status.textContent = 'Video ready. You can play it before sharing.'; onReady(file);
      };
      active.start(250);
      const started = performance.now();
      record.textContent = 'Stop recording'; status.textContent = 'Recording · 10 seconds left';
      ticker = setInterval(() => { status.textContent = `Recording · ${Math.max(0, Math.ceil(10 - (performance.now() - started) / 1000))} seconds left`; }, 250);
      timer = setTimeout(() => { if (active.state === 'recording') { record.disabled = true; active.stop(); } }, 10000);
    } catch { cancel(); dialog.showModal(); status.textContent = 'Recording could not start. Please try again or take a photo.'; }
  });
  close.addEventListener('click', cancel);
  return { cancel };
};
