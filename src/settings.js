// Viewer settings that survive a reload: lighting tweaks per realm and the
// wallpaper preferences. Kept in localStorage, which can be unavailable
// (private windows, blocked storage), so every access is guarded and the
// defaults always work.

const KEY = 'murmur.settings.v1';

export const LIGHT_DEFAULTS = { sun: 0, dir: 0, haze: 1, sky: 1, caust: 1, exposure: 1 };
const DEFAULTS = {
  adj: { air: { ...LIGHT_DEFAULTS }, sea: { ...LIGHT_DEFAULTS } },
  wallpaper: { idle: 3, rotate: 5 }, // minutes; 0 = off
};

export function loadSettings() {
  const s = structuredClone(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) {
      for (const r of ['air', 'sea']) Object.assign(s.adj[r], saved.adj?.[r]);
      Object.assign(s.wallpaper, saved.wallpaper);
    }
  } catch { /* storage unavailable: defaults */ }
  return s;
}

let timer = 0;
export function saveSettings(s) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ adj: s.adj, wallpaper: s.wallpaper })); } catch { /* ignore */ }
  }, 300);
}

// The palette with the viewer's tweaks applied.
export function adjustLight(L, a) {
  const rad = Math.PI / 180;
  return {
    ...L,
    el: Math.min(1.5, Math.max(-0.04, L.el + a.sun * rad)),
    az: L.az + a.dir * rad,
    fog: L.fog * a.haze,
    cloud: Math.min(0.95, (L.cloud || 0) * a.sky),
    rays: (L.rays || 0) * a.sky,
    caust: (L.caust || 0) * a.caust,
    exposure: a.exposure,
  };
}
