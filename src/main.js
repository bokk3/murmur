import { Renderer } from './render.js';
import { Sim } from './sim.js';
import { PRESETS, REALMS, LIGHTS } from './presets.js';
import { buildScene } from './scene.js';
import { OrbitCamera } from './camera.js';
import { createUI } from './ui.js';
import { rand } from './math.js';
import { Music, moodCode, moodName, strudelLink } from './music.js';
import { loadSettings, adjustLight } from './settings.js';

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
const settings = loadSettings();
const wallpaper = { on: false };

const ctx = {
  sim, cam, state, settings, wallpaper,
  scene: () => scene,
  loadPreset: goTo,
  setRealm,
  poke,
  setWallpaper,
  wallpaperChanged: () => { lastInput = performance.now(); rotateAt = performance.now() + settings.wallpaper.rotate * 60e3; },
};
const ui = createUI(ctx);
const music = new Music();
const musicBtn = document.getElementById('btn-music');
const moodFor = (key) => moodCode(key, PRESETS[key].title);
function syncMusic() {
  const code = moodFor(state.preset);
  document.getElementById('strudel-link').href = strudelLink(code);
  const name = moodName(state.preset);
  document.getElementById('music-name').textContent = music.on ? '♪ ' + name : 'Soundtrack: ' + name;
  if (music.on) music.play(code);
}
music.onState = (s) => {
  musicBtn.setAttribute('aria-pressed', String(s === 'playing' || s === 'loading'));
  musicBtn.classList.toggle('loading', s === 'loading');
  if (s === 'error') toast('Could not load the music');
  syncMusic();
  syncMini();
};
const toggleMusic = () => music.toggle(moodFor(state.preset));
musicBtn.addEventListener('click', toggleMusic);
const miniMusic = document.getElementById('btn-mini-music');
miniMusic.addEventListener('pointerdown', (e) => e.stopPropagation()); // don't leave wallpaper mode
miniMusic.addEventListener('click', toggleMusic);
const syncMini = () => miniMusic.setAttribute('aria-pressed', String(music.on));
window.murmur = { ...ctx, renderer, get music() { return music; } }; // handy for poking at the simulation from the devtools console
cam.onFollowChange = () => ui.sync();
cam.onClick = (u, v) => interact(u, v);

function loadPreset(key) {
  if (!PRESETS[key]) key = 'starlings';
  const p = PRESETS[key];
  const realmChanged = !PRESETS[state.preset] || PRESETS[state.preset].realm !== p.realm || !scene;
  state.preset = key;
  lastInRealm[p.realm] = key;
  scene = buildScene(p.scene);
  renderer.setScene(scene);
  renderer.setBird(p);
  sim.load(p, scene);
  state.light = p.light;
  if (realmChanged) state.wind = { ...REALMS[p.realm].wind };
  if (scene.under) cam.reset(p.camera, 1.2, scene.waterY - 0.8);
  else cam.reset(p.camera, scene.water ? scene.waterY + 1.2 : 1.5);
  ui.sync();
  syncMusic();
  showCaption(p);
  if (location.hash !== '#' + key) history.replaceState(null, '', '#' + key);
}

// ---- switching between birds and fish
//
// Within a realm, presets swap instantly. Crossing between sky and sea
// fades through a dark veil so the change of world reads as one clean cut.

const lastInRealm = { air: 'starlings', sea: 'sardines' };
let veilBusy = false;
// slow: the long, soft crossfade used by wallpaper mode, even within a realm
function goTo(key, slow = false) {
  if (!PRESETS[key]) return;
  const cur = PRESETS[state.preset];
  if (veilBusy || (!slow && (!cur || cur.realm === PRESETS[key].realm))) return loadPreset(key);
  veilBusy = true;
  const veil = document.getElementById('veil');
  document.body.dataset.realm = PRESETS[key].realm; // the switch and accent move straight away
  veil.classList.toggle('slow', slow);
  veil.classList.add('on');
  setTimeout(() => {
    loadPreset(key);
    if (slow) { cam.orbitOn = true; ui.sync(); }
    // two frames so the new scene is drawn before the veil lifts (with a
    // timer as backup: frames don't arrive while the page is in the background)
    let lifted = false;
    const lift = () => { if (lifted) return; lifted = true; veil.classList.remove('on'); veilBusy = false; };
    requestAnimationFrame(() => requestAnimationFrame(lift));
    setTimeout(lift, 250);
  }, slow ? 1500 : 340);
}
function setRealm(r) {
  if (PRESETS[state.preset].realm !== r) goTo(lastInRealm[r]);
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
  if (performance.now() < ignoreClicksUntil) return; // that click woke us from wallpaper mode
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
  // Corvids: a click near the roost trees makes the whole roost go up.
  if (scene.roost && nearRoost(o, d) && sim.erupt()) { toast('The roost erupts!'); return; }
  // Startle the birds nearest the clicked ray, around the flock's depth.
  const f = sim.focus;
  const t = Math.max(5, (f[0] - o[0]) * d[0] + (f[1] - o[1]) * d[1] + (f[2] - o[2]) * d[2]);
  sim.scare(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t, scene.under ? 9 : 45);
  toast('Startled!');
}

// Does the ray pass over the roost copse?
function nearRoost(o, d) {
  const r = scene.roost, c = [r.x, r.top * 0.7, r.z];
  const t = Math.max(0, (c[0] - o[0]) * d[0] + (c[1] - o[1]) * d[1] + (c[2] - o[2]) * d[2]);
  return Math.hypot(o[0] + d[0] * t - c[0], o[1] + d[1] * t - c[1], o[2] + d[2] * t - c[2]) < r.r * 1.1;
}

function poke() {
  if (scene.roost && sim.erupt()) { toast('The roost erupts!'); return; }
  if (PRESETS[state.preset].mode === 'gull') {
    const t = cam.target;
    sim.addFood(t[0] + rand(-25, 25), scene.waterY, Math.max(-8, Math.min(8, rand(-6, 6))));
    toast('Bread!');
  } else {
    const f = sim.focus, k = scene.under ? 0.25 : 1;
    sim.scare(f[0] + rand(-15, 15) * k, f[1] + rand(-5, 5) * k, f[2] + rand(-15, 15) * k, 60 * k);
    toast('Startled!');
  }
}

// ---- wallpaper mode
//
// Hides the interface, shrinks the title and slowly cycles through the
// species of the current realm. The music keeps whatever state it was in;
// a tiny speaker in the corner can still turn it on or off. Starts by itself
// after a few idle minutes, or with W / the panel toggle.

let lastInput = performance.now(), rotateAt = 0, ignoreClicksUntil = 0, hintTimer = 0;
const wpHint = document.getElementById('wp-hint');

function setWallpaper(on) {
  if (wallpaper.on === on) return;
  wallpaper.on = on;
  document.body.classList.toggle('wallpaper', on);
  if (on) {
    rotateAt = performance.now() + settings.wallpaper.rotate * 60e3;
    cam.orbitOn = true;
    cam.follow = !PRESETS[state.preset].camera || PRESETS[state.preset].camera.follow;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  } else {
    lastInput = performance.now();
    wpHint.classList.remove('show');
  }
  syncMini();
  ui.sync();
}

// Any real input counts as activity; in wallpaper mode a click or key wakes
// it up, and plain mouse movement only shows how to leave.
function activity(e) {
  if (!wallpaper.on) { lastInput = performance.now(); return; }
  if (e.type === 'pointerdown' || e.type === 'keydown') {
    if (e.type === 'pointerdown') ignoreClicksUntil = performance.now() + 700;
    setWallpaper(false);
  } else if (e.type === 'pointermove') {
    wpHint.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => wpHint.classList.remove('show'), 2200);
  }
}
for (const t of ['pointermove', 'pointerdown', 'wheel']) window.addEventListener(t, activity, { passive: true });

function wallpaperTick(now) {
  const w = settings.wallpaper;
  if (!wallpaper.on) {
    if (w.idle > 0 && now - lastInput > w.idle * 60e3 && !veilBusy) setWallpaper(true);
    return;
  }
  if (w.rotate > 0 && now > rotateAt && !veilBusy) {
    rotateAt = now + w.rotate * 60e3;
    const order = REALMS[PRESETS[state.preset].realm].order;
    goTo(order[(order.indexOf(state.preset) + 1) % order.length], true);
  }
}

// ---- keyboard

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'w') { setWallpaper(!wallpaper.on); return; }
  if (wallpaper.on) {
    if (k === 'n') { toggleMusic(); return; } // music stays reachable
    activity(e);
    return;
  }
  lastInput = performance.now();
  const idx = '123456'.indexOf(k);
  const realm = PRESETS[state.preset].realm;
  if (idx >= 0 && REALMS[realm].order[idx]) return goTo(REALMS[realm].order[idx]);
  if (k === 'm') return setRealm(realm === 'air' ? 'sea' : 'air');
  switch (k) {
    case ' ': state.paused = !state.paused; e.preventDefault(); break;
    case 'h': ui.togglePanel(); break;
    case 'p': if (PRESETS[state.preset].allowPredator) { sim.params.predator = !sim.params.predator; sim.syncHawks(); } break;
    case 'f': cam.follow = !cam.follow; break;
    case 'o': cam.orbitOn = !cam.orbitOn; break;
    case 'r': state.reflections = !state.reflections; break;
    case 'c': state.clouds = !state.clouds; break;
    case 'b': poke(); break;
    case 'n': toggleMusic(); break;
    case 'l': {
      const keys = REALMS[realm].lights;
      state.light = keys[(keys.indexOf(state.light) + 1) % keys.length];
      break;
    }
    default: return;
  }
  ui.sync();
});

window.addEventListener('hashchange', () => {
  const key = location.hash.slice(1);
  if (PRESETS[key] && key !== state.preset) goTo(key);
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
    cam, light: adjustLight(LIGHTS[state.light], settings.adj[PRESETS[state.preset].realm]), time: wall,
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

setInterval(() => wallpaperTick(performance.now()), 1000); // its own clock, independent of drawing
loadPreset(location.hash.slice(1) || 'starlings');
requestAnimationFrame(frame);
