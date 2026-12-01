import { Renderer } from './render.js';
import { Sim } from './sim.js';
import { PRESETS, PRESET_ORDER, LIGHTS } from './presets.js';
import { buildScene } from './scene.js';
import { OrbitCamera } from './camera.js';
import { createUI } from './ui.js';
import { rand } from './math.js';

const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  console.error(err);
  document.getElementById('fallback').hidden = false;
  throw err;
}

const sim = new Sim();
const cam = new OrbitCamera(canvas);
const state = {
  preset: 'starlings', light: 'dusk', paused: false, timeScale: 1,
  reflections: true, clouds: true, wind: { speed: 2, dir: 40 },
};
let scene = null;

const ctx = {
  sim, cam, state,
  scene: () => scene,
  loadPreset,
  poke,
};
const ui = createUI(ctx);
window.murmur = { ...ctx, renderer }; // handy for poking at the simulation from the devtools console
cam.onFollowChange = () => ui.sync();
cam.onClick = (u, v) => interact(u, v);

function loadPreset(key) {
  if (!PRESETS[key]) key = 'starlings';
  const p = PRESETS[key];
  state.preset = key;
  scene = buildScene(p.scene);
  renderer.setScene(scene);
  renderer.setBird(p);
  sim.load(p, scene);
  state.light = p.light;
  cam.reset(p.camera, scene.water ? scene.waterY + 1.2 : 1.5);
  ui.sync();
  showCaption(p);
  if (location.hash !== '#' + key) history.replaceState(null, '', '#' + key);
}

// ---- caption & toast

let captionTimer = 0;
function showCaption(p) {
  const cap = document.getElementById('caption');
  cap.classList.remove('show');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => {
    document.getElementById('cap-latin').textContent = p.latin;
    document.getElementById('cap-title').textContent = p.title;
    document.getElementById('cap-sub').textContent = p.subtitle;
    document.getElementById('hint').textContent = p.hint;
    cap.classList.add('show');
  }, 180);
}

let toastTimer = 0;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

// ---- interaction

function interact(u, v) {
  const { o, d } = cam.ray(u, v);
  if (PRESETS[state.preset].mode === 'gull') {
    const hit = (y) => (d[1] < -1e-4 ? o.map((c, i) => c + d[i] * ((y - o[1]) / d[1])) : null);
    let p = hit(scene.waterY);
    if (p && Math.abs(p[2]) > scene.halfW) {
      p = hit(0);
      if (p && Math.abs(p[2]) > scene.halfW + 6.5) p = null;
      else if (p) p[1] = 0;
    }
    if (p) { sim.addFood(p[0], p[1], p[2]); toast('Bread!'); }
    return;
  }
  // Startle the birds nearest the clicked ray, around the flock's depth.
  const f = sim.focus;
  const t = Math.max(5, (f[0] - o[0]) * d[0] + (f[1] - o[1]) * d[1] + (f[2] - o[2]) * d[2]);
  sim.scare(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t, 45);
  toast('Startled!');
}

function poke() {
  if (PRESETS[state.preset].mode === 'gull') {
    const t = cam.target;
    sim.addFood(t[0] + rand(-25, 25), scene.waterY, Math.max(-8, Math.min(8, rand(-6, 6))));
    toast('Bread!');
  } else {
    const f = sim.focus;
    sim.scare(f[0] + rand(-15, 15), f[1] + rand(-5, 5), f[2] + rand(-15, 15), 60);
    toast('Startled!');
  }
}

// ---- keyboard

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const idx = '1234'.indexOf(k);
  if (idx >= 0) return loadPreset(PRESET_ORDER[idx]);
  switch (k) {
    case ' ': state.paused = !state.paused; e.preventDefault(); break;
    case 'h': ui.togglePanel(); break;
    case 'p': if (PRESETS[state.preset].allowPredator) { sim.params.predator = !sim.params.predator; sim.syncHawks(); } break;
    case 'f': cam.follow = !cam.follow; break;
    case 'o': cam.orbitOn = !cam.orbitOn; break;
    case 'r': state.reflections = !state.reflections; break;
    case 'c': state.clouds = !state.clouds; break;
    case 'b': poke(); break;
    case 'l': {
      const keys = Object.keys(LIGHTS);
      state.light = keys[(keys.indexOf(state.light) + 1) % keys.length];
      break;
    }
    default: return;
  }
  ui.sync();
});

window.addEventListener('hashchange', () => {
  const key = location.hash.slice(1);
  if (PRESETS[key] && key !== state.preset) loadPreset(key);
});

// ---- main loop

let last = performance.now(), wall = 0, statT = 0, frames = 0, fps = 60;
function frame(now) {
  renderer.adapt(now - last);
  const rdt = Math.min((now - last) / 1000, 0.05);
  last = now;
  wall += rdt;

  const wr = (state.wind.dir * Math.PI) / 180;
  sim.windX = Math.cos(wr) * state.wind.speed;
  sim.windZ = Math.sin(wr) * state.wind.speed;

  // One step per frame (no sub-stepping: on slow machines that would spiral).
  if (!state.paused) sim.step(Math.min(rdt * state.timeScale, 1 / 25));

  cam.update(rdt, sim.focus);
  cam.compute(renderer.resize());
  const birdCount = sim.writeInstances();
  const foodCount = sim.writeFood();
  renderer.render({
    cam, light: LIGHTS[state.light], time: wall,
    birds: sim.instances, birdCount, food: sim.foodInstances, foodCount,
    reflections: state.reflections, clouds: state.clouds,
    wind: [sim.windX, sim.windZ],
  });

  frames++;
  statT += rdt;
  if (statT > 0.5) {
    fps = frames / statT;
    frames = 0; statT = 0;
    ui.stats(fps, sim.n, sim.simMs);
  }
  requestAnimationFrame(frame);
}

loadPreset(location.hash.slice(1) || 'starlings');
requestAnimationFrame(frame);
