const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element() {
  return { open: false, append() {}, setAttribute() {}, showModal() { this.open = true; }, close() { this.open = false; }, hidden: false, disabled: false, textContent: '', handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; }, after() {}, async play() {} };
}
async function scenario({ mime = 'video/mp4', oversized = false, cancel = false, latePermission = false } = {}) {
  const buttons = [element(), element(), element()], panel = element(), video = element(), status = element();
  const dialog = element();
  const area = { querySelectorAll: () => buttons, querySelector: selector => selector === 'div' ? panel : selector === 'video' ? video : status };
  let stopCount = 0, delivered, active, permission, captureOptions, timeout;
  const stream = { getTracks: () => [{ stop() { stopCount++; } }] };
  class Recorder {
    static isTypeSupported(type) { return type === mime; }
    constructor(value, options) { assert.equal(value, stream); captureOptions = options; this.mimeType = options.mimeType; active = this; }
    start() { this.state = 'recording'; }
    stop() {
      if (this.state !== 'recording') return;
      this.state = 'inactive';
      this.ondataavailable({ data: { size: oversized ? 16 * 1024 * 1024 : 5000 } }); this.onstop();
    }
  }
  const context = { window: { isSecureContext: true, MediaRecorder: Recorder }, MediaRecorder: Recorder,
    navigator: { mediaDevices: { getUserMedia: async options => { assert.equal(options.audio, true); assert.equal(options.video.frameRate.max, 30); if (latePermission) return new Promise(resolve => { permission = resolve; }); return stream; } } },
    document: { body: { append() {} }, createElement: tag => tag === 'div' ? area : tag === 'dialog' ? dialog : element() }, performance: { now: () => 0 },
    setTimeout(fn, milliseconds) { assert.equal(milliseconds, 10000); timeout = fn; return 1; }, clearTimeout() {}, setInterval() { return 2; }, clearInterval() {},
    File: class { constructor(chunks, name, options) { this.type = options.type; this.name = name; this.size = chunks.reduce((sum, chunk) => sum + chunk.size, 0); } }
  };
  vm.runInNewContext(fs.readFileSync('challenges-video.js', 'utf8'), context);
  const api = context.window.createChallengeClipRecorder({ querySelector: () => element() }, { beforeOpen() {}, isBusy: () => false, onReady: file => { delivered = file; } });
  const opening = buttons[0].handlers.click();
  if (latePermission) { api.cancel(); permission(stream); await opening; assert.equal(stopCount, 1); assert.equal(delivered, undefined); return; }
  await opening; assert.equal(panel.hidden, false); assert.equal(dialog.open, true);
  buttons[1].handlers.click(); assert.equal(active.state, 'recording'); assert.equal(captureOptions.videoBitsPerSecond, 8000000);
  if (cancel) dialog.handlers.cancel({ preventDefault() {} }); else timeout();
  assert.equal(dialog.open, oversized);
  assert.equal(stopCount, 1); assert.equal(panel.hidden, true);
  if (cancel || oversized) assert.equal(delivered, undefined);
  else { assert.equal(delivered.type, mime); assert.equal(delivered.size, 5000); }
}
(async () => {
  await scenario(); await scenario({ mime: 'video/webm' });
  await scenario({ oversized: true }); await scenario({ cancel: true }); await scenario({ latePermission: true });
  console.log('Video checks passed: MP4/WebM, 10-second stop, bitrate, size cap, cancellation, and late camera permissions.');
})().catch(error => { console.error(error); process.exitCode = 1; });
