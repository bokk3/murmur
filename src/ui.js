// Control panel: presets, behaviour sliders, sky/world settings, view toggles.

import { PRESETS, PRESET_ORDER, LIGHTS, LIGHT_ORDER } from './presets.js';

const ICONS = {
  starlings: `<svg viewBox="0 0 48 32"><g fill="currentColor">${Array.from({ length: 46 }, (_, i) => {
    const a = i * 2.39996, r = Math.sqrt(i) * 2.1;
    const x = 24 + Math.cos(a) * r * 1.9, y = 16 + Math.sin(a) * r * 0.95 + Math.sin(x * 0.3) * 2;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.05 - i / 90).toFixed(2)}"/>`;
  }).join('')}</g></svg>`,
  gulls: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 15c4-5 8-5 11 0 3-5 7-5 11 0"/><path d="M27 23c2.5-3 5-3 7 0 2-3 4.5-3 7 0"/><path d="M30 9c1.8-2 3.6-2 5 0 1.4-2 3.2-2 5 0"/></svg>`,
  geese: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${[[24, 8], [19, 12], [29, 12], [14, 16], [34, 16], [9, 20], [39, 20], [4, 24]].map(([x, y]) => `<path d="M${x - 2.2} ${y + 1.2}l2.2-1.2 2.2 1.2"/>`).join('')}</svg>`,
  finches: `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${[[10, 12], [17, 18], [23, 10], [28, 20], [33, 13], [39, 17], [20, 25], [36, 8]].map(([x, y]) => `<path d="M${x - 2} ${y}l2 1.4 2-1.4"/>`).join('')}</svg>`,
};

const fmt = (v, step) => {
  if (step >= 1) return Math.round(v).toLocaleString();
  const d = step >= 0.1 ? 1 : 2;
  return v.toFixed(d);
};

export function createUI(ctx) {
  const { sim, cam, state } = ctx;
  const P = () => sim.params;
  const preset = () => PRESETS[state.preset];
  const mode = () => preset().mode;
  const $ = (id) => document.getElementById(id);

  // ---- presets
  const presetBox = $('presets');
  const presetBtns = {};
  for (const key of PRESET_ORDER) {
    const p = PRESETS[key];
    const b = document.createElement('button');
    b.className = 'preset';
    b.innerHTML = `<span class="preset-icon">${ICONS[key]}</span><span class="preset-name">${p.label}</span><span class="preset-blurb">${p.blurb}</span>`;
    b.addEventListener('click', () => ctx.loadPreset(key));
    presetBox.appendChild(b);
    presetBtns[key] = b;
  }

  // ---- sliders
  const sliders = [];
  const param = (key, label, min, max, step, opts = {}) => ({
    label, min, max, step, ...opts,
    get: () => P()[key],
    set: (v) => { P()[key] = v; opts.after?.(v); },
  });
  const notGeese = () => mode() !== 'geese';
  const FLOCK = [
    { label: 'Birds', log: true, step: 1, range: () => preset().countRange,
      get: () => P().count, set: (v) => sim.setCount(v), commitOnly: () => mode() === 'geese' },
    param('speed', 'Cruise speed', 3, 30, 0.5, { unit: ' m/s' }),
    param('separation', 'Separation', 0, 3, 0.05),
    param('alignment', 'Alignment', 0, 3, 0.05, { when: notGeese }),
    param('cohesion', 'Cohesion', 0, 3, 0.05, { when: notGeese }),
    param('spacing', 'Personal space', 0.5, 14, 0.1, { unit: ' m', when: notGeese }),
    param('vision', 'Vision radius', 2, 40, 0.5, { unit: ' m', when: notGeese }),
    param('neighbors', 'Neighbours watched', 1, 24, 1, { when: notGeese }),
    param('formation', 'V spacing', 0.6, 2.5, 0.05, { unit: '×', when: () => mode() === 'geese' }),
    { label: 'Geese per skein', min: 3, max: 40, step: 1, when: () => mode() === 'geese', commitOnly: () => true,
      get: () => P().skein, set: (v) => { P().skein = v; sim.setCount(P().count); } },
    param('soar', 'Soaring', 0, 2, 0.05, { when: () => mode() === 'gull' }),
    param('noise', 'Turbulence', 0, 2, 0.05),
    param('size', 'Bird size', 0.5, 6, 0.1, { unit: '×' }),
  ];
  const WORLD = [
    { label: 'Wind', min: 0, max: 12, step: 0.5, unit: ' m/s', get: () => state.wind.speed, set: (v) => (state.wind.speed = v) },
    { label: 'Wind direction', min: 0, max: 360, step: 5, unit: '°', get: () => state.wind.dir, set: (v) => (state.wind.dir = v) },
    { label: 'Time scale', min: 0.1, max: 2.5, step: 0.05, unit: '×', get: () => state.timeScale, set: (v) => (state.timeScale = v) },
  ];

  const makeSlider = (def, parent) => {
    const wrap = document.createElement('label');
    wrap.className = 'ctl';
    wrap.innerHTML = `<span class="ctl-row"><span class="ctl-label">${def.label}</span><output></output></span><input type="range">`;
    const input = wrap.querySelector('input'), out = wrap.querySelector('output');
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
    const api = {
      sync() {
        wrap.hidden = def.when ? !def.when() : false;
        if (wrap.hidden) return;
        const [a, b] = range();
        if (def.log) { input.min = 0; input.max = 1000; input.step = 1; }
        else { input.min = a; input.max = b; input.step = def.step; }
        const v = def.get();
        input.value = toS(v);
        show(v); paint();
      },
    };
    sliders.push(api);
    return api;
  };
  FLOCK.forEach((d) => makeSlider(d, $('ctl-flock')));
  WORLD.forEach((d) => makeSlider(d, $('ctl-world')));

  // ---- light
  const lightBox = $('lights');
  const lightBtns = {};
  for (const key of LIGHT_ORDER) {
    const b = document.createElement('button');
    b.textContent = LIGHTS[key].label;
    b.addEventListener('click', () => { state.light = key; sync(); });
    lightBox.appendChild(b);
    lightBtns[key] = b;
  }

  // ---- toggles
  const toggles = [];
  const makeToggle = (label, key, get, set, when) => {
    const l = document.createElement('label');
    l.className = 'tog';
    l.innerHTML = `<input type="checkbox"><span class="sw"></span><span class="tog-label">${label}</span><kbd>${key}</kbd>`;
    const input = l.querySelector('input');
    input.addEventListener('change', () => { set(input.checked); sync(); });
    $('ctl-toggles').appendChild(l);
    toggles.push({ sync() { l.hidden = when ? !when() : false; input.checked = !!get(); } });
  };
  makeToggle('Predator', 'P', () => P().predator, (v) => { P().predator = v; sim.syncHawks(); }, () => preset().allowPredator);
  makeToggle('Follow flock', 'F', () => cam.follow, (v) => (cam.follow = v));
  makeToggle('Auto-orbit', 'O', () => cam.orbitOn, (v) => (cam.orbitOn = v));
  makeToggle('Reflections', 'R', () => state.reflections, (v) => (state.reflections = v), () => ctx.scene().water);
  makeToggle('Clouds', 'C', () => state.clouds, (v) => (state.clouds = v));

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
    for (const k in presetBtns) presetBtns[k].classList.toggle('active', k === state.preset);
    for (const k in lightBtns) lightBtns[k].classList.toggle('active', k === state.light);
    sliders.forEach((s) => s.sync());
    toggles.forEach((t) => t.sync());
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
