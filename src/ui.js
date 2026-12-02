// Control panel: birds/fish switch, presets, behaviour sliders, light and
// world settings, view toggles. Everything that differs between the two
// realms (labels, ranges, which presets and palettes show) is resolved in
// sync(), so switching is just loading a preset and calling sync().

import { PRESETS, REALMS, LIGHTS } from './presets.js';
import { LIGHT_DEFAULTS, saveSettings } from './settings.js';

const dots = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

const ICONS = {
  starlings: `<svg viewBox="0 0 48 32"><g fill="currentColor">${dots(46, (i) => {
    const a = i * 2.39996, r = Math.sqrt(i) * 2.1;
    const x = 24 + Math.cos(a) * r * 1.9, y = 16 + Math.sin(a) * r * 0.95 + Math.sin(x * 0.3) * 2;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.05 - i / 90).toFixed(2)}"/>`;
  })}</g></svg>`,
  gulls: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 15c4-5 8-5 11 0 3-5 7-5 11 0"/><path d="M27 23c2.5-3 5-3 7 0 2-3 4.5-3 7 0"/><path d="M30 9c1.8-2 3.6-2 5 0 1.4-2 3.2-2 5 0"/></svg>`,
  geese: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${[[24, 8], [19, 12], [29, 12], [14, 16], [34, 16], [9, 20], [39, 20], [4, 24]].map(([x, y]) => `<path d="M${x - 2.2} ${y + 1.2}l2.2-1.2 2.2 1.2"/>`).join('')}</svg>`,
  finches: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${[[10, 12], [17, 18], [23, 10], [28, 20], [33, 13], [39, 17], [20, 25], [36, 8]].map(([x, y]) => `<path d="M${x - 2} ${y}l2 1.4 2-1.4"/>`).join('')}</svg>`,
  // jackdaws: birds in twos, wing to wing
  jackdaws: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">${[[9, 10], [27, 7], [16, 21], [35, 18], [26, 27]].map(([x, y]) => `<path d="M${x - 3} ${y + 1.2}c1-1.5 2-1.5 3 0 1-1.5 2-1.5 3 0"/><path d="M${x + 1.5} ${y + 3.6}c1-1.5 2-1.5 3 0 1-1.5 2-1.5 3 0"/>`).join('')}</svg>`,
  // the roost: tree crowns with birds swirling above
  roost: `<svg viewBox="0 0 48 32"><path d="M2 31c1-6 4-8 7-7 1-5 6-7 9-4 2-4 8-4 10 0 3-3 8-2 9 3 3-1 6 1 7 8z" fill="currentColor" opacity=".55"/><g fill="currentColor">${dots(30, (i) => {
    const a = i * 0.55, r = 9 + (i % 5) * 2.2;
    const x = 24 + Math.cos(a) * r * 1.6, y = 11 + Math.sin(a) * r * 0.32 - (i % 3);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r=".85"/>`;
  })}</g></svg>`,
  // a dense round ball of tiny fish, each pointing round the ball
  sardines: `<svg viewBox="0 0 48 32"><g fill="currentColor">${dots(54, (i) => {
    const a = i * 2.39996, r = Math.sqrt(i) * 1.75;
    const x = 24 + Math.cos(a) * r, y = 16 + Math.sin(a) * r;
    const deg = ((a * 180) / Math.PI + 90) % 360;
    return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="1.25" ry=".5" transform="rotate(${deg.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  })}</g></svg>`,
  // a tornado: stacked rings narrowing downwards
  barracuda: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">${[[6, 17], [11, 14], [16, 11], [21, 8.5], [26, 6]].map(([y, rx]) => `<ellipse cx="24" cy="${y}" rx="${rx}" ry="2.2" stroke-dasharray="3.2 2.4"/>`).join('')}</svg>`,
  // little fish hanging above coral heads
  anthias: `<svg viewBox="0 0 48 32"><path d="M3 30c1.5-5 4.5-5 6 0 1.2-7 6-7 7.5 0 1.5-4 4.5-4 6 0 1.5-8 7-8 8.5 0 1.5-4.5 4.5-4.5 6 0 1.2-5 4-5 5 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><g fill="currentColor">${[[8, 9], [15, 14], [21, 7], [27, 12], [33, 6], [38, 13], [13, 4], [28, 3], [42, 8]].map(([x, y], i) => `<path d="M${x - 2} ${y}c1-1 2.6-1 3.4 0-.8 1-2.4 1-3.4 0z M${x + 1.4} ${y}l1.3-.9v1.8z" transform="${i % 3 === 1 ? `scale(-1 1) translate(${-2 * x} 0)` : ''}"/>`).join('')}</g></svg>`,
  // a polarised school: every fish pointing the same way
  mackerel: `<svg viewBox="0 0 48 32"><g fill="currentColor">${dots(28, (i) => {
    const row = i % 4, col = (i / 4) | 0;
    const x = 6 + col * 5.6 + row * 1.6 + Math.sin(i * 1.7), y = 7 + row * 5.5 + Math.cos(i * 2.3) * 0.8 + col * 0.25;
    return `<path d="M${(x - 2).toFixed(1)} ${y.toFixed(1)}c1.2-1.1 3-1.1 4 0-1 1.1-2.8 1.1-4 0z M${(x - 2).toFixed(1)} ${y.toFixed(1)}l-1.3-.9v1.8z"/>`;
  })}</g></svg>`,
};

const fmt = (v, step) => {
  if (step >= 1) return Math.round(v).toLocaleString();
  const d = step >= 0.1 ? 1 : 2;
  return v.toFixed(d);
};
const text = (v) => (typeof v === 'function' ? v() : v);

export function createUI(ctx) {
  const { sim, cam, state } = ctx;
  const P = () => sim.params;
  const preset = () => PRESETS[state.preset];
  const mode = () => preset().mode;
  const sea = () => preset().realm === 'sea';
  const realm = () => REALMS[preset().realm];
  const $ = (id) => document.getElementById(id);

  // ---- birds / fish switch
  const realmBtns = [...document.querySelectorAll('#realm button')];
  realmBtns.forEach((b) => b.addEventListener('click', () => ctx.setRealm(b.dataset.realm)));

  // ---- presets (all of them; sync() shows the current realm's four)
  const presetBox = $('presets');
  const presetBtns = {};
  for (const r of Object.values(REALMS)) {
    for (const key of r.order) {
      const p = PRESETS[key];
      const b = document.createElement('button');
      b.className = 'preset';
      b.innerHTML = `<span class="preset-icon">${ICONS[key]}</span><span class="preset-name">${p.label}</span><span class="preset-blurb">${p.blurb}</span>`;
      b.addEventListener('click', () => ctx.loadPreset(key));
      presetBox.appendChild(b);
      presetBtns[key] = b;
    }
  }

  // ---- sliders
  const sliders = [];
  // `sea` gives a different range underwater, where everything is smaller and slower.
  const param = (key, label, min, max, step, opts = {}) => ({
    label, min, max, step, ...opts,
    range: opts.sea ? () => (sea() ? opts.sea : [min, max]) : undefined,
    get: () => P()[key],
    set: (v) => { P()[key] = v; opts.after?.(v); },
  });
  const notGeese = () => mode() !== 'geese';
  const FLOCK = [
    { label: () => (sea() ? 'Fish' : 'Birds'), log: true, step: 1, range: () => preset().countRange,
      get: () => P().count, set: (v) => sim.setCount(v), commitOnly: () => mode() === 'geese' },
    param('speed', 'Cruise speed', 3, 30, 0.1, { unit: ' m/s', sea: [0.2, 8] }),
    param('separation', 'Separation', 0, 3, 0.05),
    param('alignment', 'Alignment', 0, 3, 0.05, { when: notGeese }),
    param('cohesion', 'Cohesion', 0, 3, 0.05, { when: notGeese }),
    param('spacing', 'Personal space', 0.5, 14, 0.1, { unit: ' m', when: notGeese, sea: [0.2, 5] }),
    param('vision', 'Vision radius', 2, 40, 0.5, { unit: ' m', when: notGeese, sea: [1, 15] }),
    param('neighbors', 'Neighbours watched', 1, 24, 1, { when: notGeese }),
    param('formation', 'V spacing', 0.6, 2.5, 0.05, { unit: '×', when: () => mode() === 'geese' }),
    { label: 'Geese per skein', min: 3, max: 40, step: 1, when: () => mode() === 'geese', commitOnly: () => true,
      get: () => P().skein, set: (v) => { P().skein = v; sim.setCount(P().count); } },
    param('soar', 'Soaring', 0, 2, 0.05, { when: () => mode() === 'gull' }),
    param('mill', 'Milling', 0, 2, 0.05, { when: () => P().mill !== undefined }),
    param('pairs', 'Pair bonds', 0, 2, 0.05, { when: () => mode() === 'corvid' }),
    param('settle', 'Settling in the roost', 0, 2, 0.05, { when: () => mode() === 'corvid' }),
    param('noise', 'Turbulence', 0, 2, 0.05),
    param('size', () => (sea() ? 'Fish size' : 'Bird size'), 0.5, 6, 0.1, { unit: '×' }),
  ];
  const WORLD = [
    { label: () => (sea() ? 'Current' : 'Wind'), min: 0, max: 12, step: 0.1, unit: ' m/s',
      range: () => (sea() ? [0, 2] : [0, 12]), get: () => state.wind.speed, set: (v) => (state.wind.speed = v) },
    { label: () => (sea() ? 'Current direction' : 'Wind direction'), min: 0, max: 360, step: 5, unit: '°',
      get: () => state.wind.dir, set: (v) => (state.wind.dir = v) },
    { label: 'Time scale', min: 0.1, max: 2.5, step: 0.05, unit: '×', get: () => state.timeScale, set: (v) => (state.timeScale = v) },
  ];

  const makeSlider = (def, parent) => {
    const wrap = document.createElement('label');
    wrap.className = 'ctl';
    wrap.innerHTML = `<span class="ctl-row"><span class="ctl-label"></span><output></output></span><input type="range">`;
    const input = wrap.querySelector('input'), out = wrap.querySelector('output'), lab = wrap.querySelector('.ctl-label');
    const range = () => (def.range ? def.range() : [def.min, def.max]);
    const toS = (v) => { const [a, b] = range(); return def.log ? (Math.log(v / a) / Math.log(b / a)) * 1000 : v; };
    const fromS = (s) => { const [a, b] = range(); return def.log ? Math.round(a * Math.pow(b / a, s / 1000)) : s; };
    const show = (v) => { out.textContent = fmt(v, def.step) + (def.unit || ''); };
    const paint = () => {
      const p = ((+input.value - +input.min) / (+input.max - +input.min)) * 100;
      input.style.setProperty('--p', `${p}%`);
    };
    input.addEventListener('input', () => {
      const v = fromS(+input.value);
      show(v); paint();
      if (!def.commitOnly?.()) def.set(v);
    });
    input.addEventListener('change', () => { if (def.commitOnly?.()) def.set(fromS(+input.value)); });
    parent.appendChild(wrap);
    sliders.push({
      sync() {
        wrap.hidden = def.when ? !def.when() : false;
        if (wrap.hidden) return;
        lab.textContent = text(def.label);
        const [a, b] = range();
        if (def.log) { input.min = 0; input.max = 1000; input.step = 1; }
        else { input.min = a; input.max = b; input.step = def.step; }
        const v = def.get();
        input.value = toS(v);
        show(v); paint();
      },
    });
  };
  FLOCK.forEach((d) => makeSlider(d, $('ctl-flock')));
  WORLD.forEach((d) => makeSlider(d, $('ctl-world')));

  // ---- lighting: the viewer's tweaks on top of the chosen palette, per realm
  const settings = ctx.settings;
  const adj = () => settings.adj[preset().realm];
  const tweak = (key, label, min, max, step, unit, opts = {}) => ({
    label, min, max, step, unit, ...opts,
    get: () => adj()[key],
    set: (v) => { adj()[key] = v; saveSettings(settings); },
  });
  const LIGHTING = [
    tweak('sun', 'Sun height', -25, 25, 1, '°'),
    tweak('dir', 'Sun direction', -180, 180, 5, '°'),
    tweak('sky', () => (sea() ? 'Light rays' : 'Clouds'), 0, 3, 0.05, '×'),
    tweak('caust', 'Caustics', 0, 3, 0.05, '×', { when: sea }),
    tweak('haze', () => (sea() ? 'Murkiness' : 'Haze'), 0.3, 2.5, 0.05, '×'),
    tweak('exposure', 'Exposure', 0.6, 1.6, 0.02, '×'),
  ];
  LIGHTING.forEach((d) => makeSlider(d, $('ctl-light')));
  $('light-reset').addEventListener('click', () => {
    Object.assign(adj(), LIGHT_DEFAULTS);
    saveSettings(settings);
    sync();
  });

  // ---- light (both realms' palettes; sync() shows the current six)
  const lightBox = $('lights');
  const lightBtns = {};
  for (const key of Object.keys(LIGHTS)) {
    const b = document.createElement('button');
    b.textContent = LIGHTS[key].label;
    b.addEventListener('click', () => { state.light = key; sync(); });
    lightBox.appendChild(b);
    lightBtns[key] = b;
  }

  // ---- toggles
  const toggles = [];
  const makeToggle = (label, key, get, set, when, parent = 'ctl-toggles') => {
    const l = document.createElement('label');
    l.className = 'tog';
    l.innerHTML = `<input type="checkbox"><span class="sw"></span><span class="tog-label"></span><kbd>${key}</kbd>`;
    const input = l.querySelector('input'), lab = l.querySelector('.tog-label');
    input.addEventListener('change', () => { set(input.checked); sync(); });
    $(parent).appendChild(l);
    toggles.push({ sync() { l.hidden = when ? !when() : false; lab.textContent = text(label); input.checked = !!get(); } });
  };
  makeToggle('Predator', 'P', () => P().predator, (v) => { P().predator = v; sim.syncHawks(); }, () => preset().allowPredator);
  makeToggle(() => (sea() ? 'Follow school' : 'Follow flock'), 'F', () => cam.follow, (v) => (cam.follow = v));
  makeToggle('Auto-orbit', 'O', () => cam.orbitOn, (v) => (cam.orbitOn = v));
  makeToggle('Reflections', 'R', () => state.reflections, (v) => (state.reflections = v), () => ctx.scene().water);
  makeToggle(() => (sea() ? 'Light rays' : 'Clouds'), 'C', () => state.clouds, (v) => (state.clouds = v));

  // ---- wallpaper
  makeToggle('Wallpaper mode', 'W', () => ctx.wallpaper.on, (v) => ctx.setWallpaper(v), null, 'ctl-wallpaper');
  const segs = [];
  const makeSeg = (id, key, options) => {
    const box = $(id), btns = [];
    for (const [v, text] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', () => { settings.wallpaper[key] = v; saveSettings(settings); ctx.wallpaperChanged(); sync(); });
      box.appendChild(b);
      btns.push([v, b]);
    }
    segs.push(() => btns.forEach(([v, b]) => b.classList.toggle('active', settings.wallpaper[key] === v)));
  };
  makeSeg('wp-idle', 'idle', [[0, 'Never'], [2, '2 min'], [3, '3 min'], [5, '5 min']]);
  makeSeg('wp-rotate', 'rotate', [[0, 'Never'], [2, '2 min'], [5, '5 min'], [10, '10 min']]);

  // ---- actions
  $('btn-pause').addEventListener('click', () => { state.paused = !state.paused; sync(); });
  $('btn-reset').addEventListener('click', () => ctx.loadPreset(state.preset));
  $('btn-poke').addEventListener('click', () => ctx.poke());

  // ---- panel visibility
  const setPanel = (open) => document.body.classList.toggle('panel-hidden', !open);
  $('btn-collapse').addEventListener('click', () => setPanel(false));
  $('btn-open').addEventListener('click', () => setPanel(true));
  if (window.matchMedia('(max-width: 720px)').matches) setPanel(false);

  function sync() {
    const r = preset().realm, R = realm();
    document.body.dataset.realm = r;
    realmBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.realm === r)));
    $('brand-tag').textContent = R.tag;
    $('h-world').textContent = r === 'sea' ? 'Water & world' : 'Sky & world';
    $('st-unit').textContent = R.noun;
    for (const k in presetBtns) {
      presetBtns[k].hidden = !R.order.includes(k);
      presetBtns[k].classList.toggle('active', k === state.preset);
    }
    for (const k in lightBtns) {
      lightBtns[k].hidden = !R.lights.includes(k);
      lightBtns[k].classList.toggle('active', k === state.light);
    }
    sliders.forEach((s) => s.sync());
    toggles.forEach((t) => t.sync());
    segs.forEach((s) => s());
    $('btn-pause').textContent = state.paused ? 'Play' : 'Pause';
    $('btn-pause').classList.toggle('on', state.paused);
    $('btn-poke').textContent = mode() === 'gull' ? 'Throw bread' : 'Startle';
  }

  const stFps = $('st-fps'), stN = $('st-n'), stMs = $('st-ms');
  return {
    sync,
    togglePanel() { setPanel(document.body.classList.contains('panel-hidden')); },
    stats(fps, n, ms) {
      stFps.textContent = Math.round(fps);
      stN.textContent = n.toLocaleString();
      stMs.textContent = ms.toFixed(1);
    },
  };
}
