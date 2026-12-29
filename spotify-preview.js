(() => {
  "use strict";
  let api;
  const ready = new Promise(resolve => { globalThis.onSpotifyIframeApiReady = value => { api = value; resolve(value); }; });
  const active = new WeakMap();
  // Keep the normal player available if Spotify's controller API cannot load.
  globalThis.autoplaySpotifyPreview = (dialog, frame, trackId) => {
    active.get(dialog)?.();
    let cancelled = false;
    let controller;
    const stop = () => {
      cancelled = true;
      controller?.destroy();
      dialog.removeEventListener("close", stop);
      if (active.get(dialog) === stop) active.delete(dialog);
    };
    active.set(dialog, stop);
    dialog.addEventListener("close", stop);
    const mount = spotify => {
      if (cancelled || !dialog.open) return;
      const element = document.createElement("div");
      frame.replaceChildren(element);
      spotify.createController(element, { uri: `spotify:track:${trackId}`, width: "100%", height: 152 }, value => {
        controller = value;
        if (cancelled || !dialog.open) { controller.destroy(); return; }
        controller.addListener("ready", () => {
          if (!cancelled && dialog.open) controller.play();
        });
      });
    };
    if (api) mount(api);
    else ready.then(mount);
  };
})();
