const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
(async () => {
  const context = { document: { createElement: () => ({}) } };
  vm.runInNewContext(fs.readFileSync('spotify-preview.js', 'utf8'), context);
  const dialog = new EventTarget(); dialog.open = true;
  const frame = { replaceChildren() {} };
  const controllers = [];
  const api = { createController(element, options, callback) {
    const controller = { plays: 0, destroyed: 0, listeners: {},
      addListener(name, handler) { this.listeners[name] = handler; },
      play() { this.plays++; }, destroy() { this.destroyed++; } };
    controllers.push(controller); callback(controller);
    assert.equal(options.uri, 'spotify:track:track-id');
  } };
  context.autoplaySpotifyPreview(dialog, frame, 'track-id');
  dialog.open = false; dialog.dispatchEvent(new Event('close'));
  context.onSpotifyIframeApiReady(api);
  await Promise.resolve();
  assert.equal(controllers.length, 0, 'closing during API loading cancels playback');
  dialog.open = true;
  context.autoplaySpotifyPreview(dialog, frame, 'track-id');
  controllers[0].listeners.ready();
  assert.equal(controllers[0].plays, 1);
  context.autoplaySpotifyPreview(dialog, frame, 'track-id');
  assert.equal(controllers[0].destroyed, 1, 'switching previews destroys the old player');
  dialog.open = false; dialog.dispatchEvent(new Event('close'));
  controllers[1].listeners.ready();
  assert.equal(controllers[1].plays, 0, 'late ready event cannot start a closed preview');
  assert.equal(controllers[1].destroyed, 1);
  assert.equal(fs.readFileSync('spotify-preview.js', 'utf8'), fs.readFileSync('dist-public/spotify-preview.js', 'utf8'));
  console.log('Passed Spotify preview: play on ready, close cleanup, switching, cancellation, and built asset.');
})().catch(error => { console.error(error); process.exitCode = 1; });
