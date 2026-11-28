// src/plugins/boot-chrome.js — the boot overlay's loading bar, as a plugin.
// The audit's breach: main.js monkey-patched kernel._emit to draw them from the
// composition root. Listed FIRST in the manifest, so this plugin's listeners
// predate every other plugin:loaded — the meter catches every plugin, own
// included. r115: the vertical ✓-list is a PROGRESS BAR now — width = the
// manifest fraction, the caption names the plugin that just landed.

const hasDOM = typeof document !== 'undefined';
let hideT = null, goneT = null; // plugin-scope: teardown clears what setup armed

export const bootChromePlugin = {
  id: 'boot-chrome',
  version: '1.1.0',
  setup(ctx) {
    if (!hasDOM) return; // headless boots skip the chrome entirely
    // r115 the front door from frame zero: the hud chrome (minimap included)
    // hides until a run lives — the boot/fade window paints no stray hud.
    document.body.classList.add('menu-home');
    const bootEl = document.getElementById('boot');
    const fill = document.getElementById('boot-fill');
    const status = document.getElementById('boot-status');
    const total = window.__BOOT_TOTAL ?? 0;
    let seen = 0, raf = 0, ready = false;
    const q = []; // r115: the loads land in one tick on warm cache — paint ONE plugin per frame, so the traverse is visible, the data honest
    const finish = () => {
      if (fill && total) fill.style.width = '100%';
      if (status) status.textContent = `${total || seen} / ${total || seen} — the harness is live`;
      hideT = setTimeout(() => { bootEl?.classList.add('gone'); goneT = setTimeout(() => bootEl?.remove(), 700); }, 450);
    };
    const paint = () => {
      const item = q.shift();
      if (item == null) { raf = 0; if (ready) finish(); return; }
      seen++;
      if (fill && total) fill.style.width = `${Math.min(100, Math.round((seen / total) * 100))}%`;
      if (status) status.textContent = `${seen} / ${total} — ${item.id}`;
      raf = requestAnimationFrame(paint);
    };
    ctx.on('plugin:loaded', ({ id }) => {
      q.push({ id });
      if (!raf) raf = requestAnimationFrame(paint);
    });
    ctx.on('kernel:ready', () => {
      ready = true;
      if (!raf) finish(); // nothing queued — straight to done
    });
  },
  teardown() { clearTimeout(hideT); clearTimeout(goneT); },
};
