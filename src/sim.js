// Flocking simulation.
//
// All per-bird state lives in flat typed arrays (structure of arrays) so the
// hot loops stay allocation-free. Neighbour search uses a spatial hash that is
// rebuilt every step with a counting sort; birds are then processed in sorted
// order so their neighbours sit close together in memory.
//
// Modes:
//   boids – classic separation / alignment / cohesion with topological
//           neighbours (the k nearest, like real starlings), field of view,
//           alarm waves that ripple away from a predator.
//   gull  – loose flock that soars in thermals, lands on the water, floats,
//           takes off again and goes for bread.
//   geese – skeins in V formation: every goose holds a slot behind and to the
//           side of the bird ahead, matches its wingbeat, and the lead rotates.

import { clamp, rand, TAU } from './math.js';

export const MAX_BIRDS = 16384;
const HASH_BITS = 15;
const TABLE = 1 << HASH_BITS;
const MASK = TABLE - 1;
const MAX_K = 32;
const MAX_CAND = 72; // cap on candidates examined per bird (keeps dense clumps cheap)
export const INSTANCE_FLOATS = 12;
export const MAX_FOOD_PIECES = 256;

// 27 neighbour cell offsets, own cell first so the candidate cap never starves it.
const OFFS = new Int32Array(81);
{
  let o = 3;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    if (dx || dy || dz) { OFFS[o++] = dx; OFFS[o++] = dy; OFFS[o++] = dz; }
  }
}

const hash = (x, y, z) =>
  (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & MASK;

// Bird states (gulls only; everyone else is always FLYING).
const FLYING = 0, LANDING = 1, SITTING = 2;

export class Sim {
  constructor() {
    const M = MAX_BIRDS;
    const f = () => new Float32Array(M);
    this.px = f(); this.py = f(); this.pz = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.ax = f(); this.ay = f(); this.az = f();
    this.bank = f(); this.phase = f(); this.amp = f(); this.fold = f();
    this.scale = f(); this.tint = f();
    this.alarm = f(); this.ex = f(); this.ey = f(); this.ez = f();
    this.wx = f(); this.wy = f(); this.wz = f();
    this.timer = f(); this.sated = f();
    this.tx = f(); this.ty = f(); this.tz = f();
    this.flap = new Uint8Array(M);
    this.state = new Uint8Array(M);
    this.chase = new Uint8Array(M);
    this.orbitId = new Uint8Array(M);
    this.pred = new Int32Array(M);
    this.side = f();
    this.group = new Int32Array(M);

    // Spatial hash + sorted copies.
    this.sorted = new Int32Array(M);
    this.cellOf = new Int32Array(M);
    this.cellStart = new Int32Array(TABLE + 1);
    this.cellFill = new Int32Array(TABLE);
    this.sx = f(); this.sy = f(); this.sz = f();
    this.svx = f(); this.svy = f(); this.svz = f();
    this.sal = f(); this.sex = f(); this.sey = f(); this.sez = f();
    this.sst = new Uint8Array(M);
    this.nnI = new Int32Array(MAX_K);
    this.nnD = new Float32Array(MAX_K);

    this.instances = new Float32Array((M + 8) * INSTANCE_FLOATS);
    this.foodInstances = new Float32Array(MAX_FOOD_PIECES * 12);

    this.n = 0;
    this.time = 0;
    this.tick = 0;
    this.hawks = [];
    this.food = [];
    this.skeins = [];
    this.orbits = [];
    this.focus = [0, 50, 0];
    this.windX = 0; this.windZ = 0;
    this.simMs = 0;
  }

  // ---------------------------------------------------------------- setup

  load(preset, scene) {
    this.preset = preset;
    this.scene = scene;
    this.params = { ...preset.params };
    this.regionBase = preset.region.c.slice();
    this.regionC = preset.region.c.slice();
    this.n = 0;
    this.food = [];
    this.hawks = [];
    this.skeins = [];
    this.heading = Math.random() * TAU;
    if (preset.mode === 'gull') this.makeOrbits();
    this.setCount(this.params.count);
    this.syncHawks();
    this.computeFocus();
  }

  setCount(n) {
    n = clamp(Math.round(n), 1, MAX_BIRDS);
    this.params.count = n;
    if (this.preset.mode === 'geese') {
      this.n = n;
      for (let i = 0; i < n; i++) this.spawn(i, -1);
      this.buildSkeins();
      return;
    }
    const old = this.n;
    for (let i = old; i < n; i++) {
      let near = -1;
      if (old > 0) {
        near = (Math.random() * old) | 0;
        if (this.state[near] !== FLYING) near = -1;
      }
      this.spawn(i, near);
    }
    this.n = n;
  }

  spawn(i, near) {
    const S = this.preset, P = this.params, c = this.regionC, r = S.region.r;
    let x, y, z, vx, vy, vz;
    if (near >= 0) {
      x = this.px[near] + rand(-3, 3); y = this.py[near] + rand(-2, 2); z = this.pz[near] + rand(-3, 3);
      vx = this.vx[near]; vy = this.vy[near]; vz = this.vz[near];
    } else {
      let u, v, w;
      do { u = rand(-1, 1); v = rand(-1, 1); w = rand(-1, 1); } while (u * u + v * v + w * w > 1);
      const k = S.mode === 'boids' ? 0.35 : 0.9;
      x = c[0] + u * r[0] * k; y = c[1] + v * r[1] * k; z = c[2] + w * r[2] * k;
      const h = this.heading + rand(-0.5, 0.5), sp = P.speed * rand(0.9, 1.1);
      vx = Math.cos(h) * sp; vy = 0; vz = Math.sin(h) * sp;
    }
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.ax[i] = this.ay[i] = this.az[i] = 0;
    this.scale[i] = rand(0.88, 1.12);
    this.tint[i] = Math.random();
    this.phase[i] = Math.random() * TAU;
    this.amp[i] = S.flapAmp * 0.5;
    this.fold[i] = 0;
    this.flap[i] = Math.random() < 0.5 ? 1 : 0;
    this.timer[i] = rand(0, 1);
    this.state[i] = FLYING;
    this.chase[i] = 0;
    this.alarm[i] = 0;
    this.bank[i] = 0;
    this.sated[i] = 0;
    this.pred[i] = -1;
    const a = rand(0, TAU), b = rand(-0.4, 0.4);
    this.wx[i] = Math.cos(a) * Math.cos(b); this.wy[i] = Math.sin(b); this.wz[i] = Math.sin(a) * Math.cos(b);
    if (S.mode === 'gull') {
      this.orbitId[i] = (Math.random() * this.orbits.length) | 0;
      if (near < 0 && Math.random() < 0.3) {
        const hw = this.scene.halfW;
        this.sitAt(i, rand(-160, 160), rand(-hw + 5, hw - 5));
      }
    }
  }

  sitAt(i, x, z) {
    this.px[i] = x; this.py[i] = this.scene.waterY; this.pz[i] = z;
    const h = rand(0, TAU);
    this.vx[i] = Math.cos(h) * 0.3; this.vy[i] = 0; this.vz[i] = Math.sin(h) * 0.3;
    this.state[i] = SITTING;
    this.timer[i] = rand(8, 40);
    this.bank[i] = 0;
  }

  makeOrbits() {
    this.orbits = [];
    for (let k = 0; k < 5; k++) {
      this.orbits.push({
        bx: rand(-170, 170), x: 0, y: rand(16, 34), z: rand(-5, 5),
        r: rand(14, 30), dir: Math.random() < 0.5 ? -1 : 1, ph: rand(0, TAU),
      });
    }
  }

  // ---- geese skeins

  buildSkeins() {
    const S = this.preset, P = this.params, n = this.n;
    this.skeins = [];
    let i = 0;
    while (i < n) {
      let m = Math.max(3, Math.round(P.skein * rand(0.75, 1.25)));
      if (n - i - m < 3) m = n - i;
      m = Math.min(m, n - i);
      const members = [];
      for (let k = 0; k < m; k++) members.push(i + k);
      i += m;
      const g = this.skeins.length;
      const sk = { members, left: [], right: [], leader: members[0], wp: null, rot: rand(18, 40) };
      const lean = rand(0.3, 0.7); // uneven arms make the J-shapes you often see
      for (let k = 1; k < m; k++) (Math.random() < lean ? sk.left : sk.right).push(members[k]);
      this.skeins.push(sk);
      this.assignChains(sk, g);

      const ang = rand(0, TAU), rad = g === 0 ? 0 : rand(160, 520);
      const lx = Math.cos(ang) * rad, lz = Math.sin(ang) * rad, ly = rand(80, 115);
      const h = rand(0, TAU), fx = Math.cos(h), fz = Math.sin(h), rx = -fz, rz = fx;
      sk.wp = this.randomWaypoint(lx, lz);
      const span = S.look.span * P.size, back = span * P.formation * 0.95, lat = span * P.formation * 0.85;
      const place = (id, k, side) => {
        this.px[id] = lx - fx * back * k + side * rx * lat * k;
        this.py[id] = ly + rand(-0.3, 0.3);
        this.pz[id] = lz - fz * back * k + side * rz * lat * k;
        this.vx[id] = fx * P.speed; this.vy[id] = 0; this.vz[id] = fz * P.speed;
      };
      place(sk.leader, 0, 0);
      sk.left.forEach((id, k) => place(id, k + 1, -1));
      sk.right.forEach((id, k) => place(id, k + 1, 1));
    }
  }

  assignChains(sk, g) {
    this.pred[sk.leader] = -1; this.side[sk.leader] = 0; this.group[sk.leader] = g;
    let prev = sk.leader;
    for (const id of sk.left) { this.pred[id] = prev; this.side[id] = -1; this.group[id] = g; prev = id; }
    prev = sk.leader;
    for (const id of sk.right) { this.pred[id] = prev; this.side[id] = 1; this.group[id] = g; prev = id; }
  }

  rotateLeader(sk, g) {
    const longer = sk.left.length >= sk.right.length ? sk.left : sk.right;
    if (!longer.length) return;
    const old = sk.leader;
    sk.leader = longer.shift();
    const shorter = sk.left.length <= sk.right.length ? sk.left : sk.right;
    shorter.push(old); // the tired leader drifts back to the end of the shorter arm
    this.assignChains(sk, g);
  }

  randomWaypoint(x, z) {
    const a = rand(0, TAU), d = rand(450, 900);
    let wx = x + Math.cos(a) * d, wz = z + Math.sin(a) * d;
    const L = Math.hypot(wx, wz);
    if (L > 1300) { wx *= 1300 / L; wz *= 1300 / L; }
    return [wx, rand(75, 130), wz];
  }

  // ---- predator

  syncHawks() {
    const want = this.preset.allowPredator && this.params.predator ? 1 : 0;
    while (this.hawks.length < want) this.hawks.push(this.newHawk());
    this.hawks.length = want;
  }

  newHawk() {
    const c = this.focus, r = this.preset.region.r;
    return {
      x: c[0] + r[0], y: c[1] + 30, z: c[2], vx: 0, vy: 0, vz: -this.params.speed,
      mode: 0, timer: rand(4, 7), target: -1, bank: 0, phase: 0, amp: 0.2, fold: 0, a: rand(0, TAU),
    };
  }

  // ---- interaction

  scare(x, y, z, R = 40) {
    for (let i = 0; i < this.n; i++) {
      const dx = this.px[i] - x, dy = this.py[i] - y, dz = this.pz[i] - z;
      const d = Math.hypot(dx, dy, dz);
      if (d < R && d > 1e-3) {
        const s = 1 - d / R;
        if (s > this.alarm[i]) {
          this.alarm[i] = Math.min(1, s * 1.3);
          this.ex[i] = dx / d; this.ey[i] = dy / d + 0.2; this.ez[i] = dz / d;
        }
      }
    }
  }

  addFood(x, y, z) {
    if (this.food.length >= 12) this.food.shift();
    const pieces = [];
    for (let k = 0; k < 7; k++) pieces.push([rand(-1.3, 1.3), rand(-1.3, 1.3), rand(0, TAU)]);
    this.food.push({ x, y, z, n: 7, age: 0, pieces, floating: y <= this.scene.waterY + 0.05 });
  }

  nearestFood(x, z, maxD) {
    let best = null, bd = maxD * maxD;
    for (const f of this.food) {
      if (f.n <= 0) continue;
      const d = (f.x - x) ** 2 + (f.z - z) ** 2;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  // ---------------------------------------------------------------- step

  step(dt) {
    if (dt <= 0 || this.n === 0) return;
    const t0 = performance.now();
    this.time += dt;
    const S = this.preset;
    if (S.drift) {
      const b = this.regionBase, d = S.drift, t = this.time;
      this.regionC[0] = b[0] + d[0] * Math.sin(t * 0.045);
      this.regionC[1] = b[1] + d[1] * Math.sin(t * 0.07 + 2);
      this.regionC[2] = b[2] + d[2] * Math.sin(t * 0.033 + 1);
    }
    for (const o of this.orbits) o.x = o.bx + 35 * Math.sin(this.time * 0.03 + o.ph);
    if (S.mode === 'geese') {
      for (let g = 0; g < this.skeins.length; g++) {
        const sk = this.skeins[g];
        sk.rot -= dt;
        if (sk.rot <= 0) { sk.rot = rand(20, 45); this.rotateLeader(sk, g); }
      }
    }
    this.updateHawks(dt);
    this.updateFood(dt);
    this.buildGrid();
    this.forces(dt);
    this.integrate(dt);
    this.computeFocus();
    this.simMs = this.simMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  buildGrid() {
    // Cells of half the vision radius: the 27-cell neighbourhood then covers
    // at least R/2 in every direction, which is plenty for topological
    // neighbours, and scans ~8x fewer candidates than full-R cells.
    const P = this.params;
    const cell = this.preset.mode === 'boids' ? Math.max(P.vision * 0.5, P.spacing, 1) : Math.max(P.vision, P.spacing, 1);
    const N = this.n, inv = 1 / cell;
    const cs = this.cellStart, fill = this.cellFill, cellOf = this.cellOf;
    const px = this.px, py = this.py, pz = this.pz;
    cs.fill(0);
    for (let i = 0; i < N; i++) {
      const h = hash(Math.floor(px[i] * inv), Math.floor(py[i] * inv), Math.floor(pz[i] * inv));
      cellOf[i] = h;
      cs[h + 1]++;
    }
    for (let h = 0; h < TABLE; h++) cs[h + 1] += cs[h];
    fill.set(cs.subarray(0, TABLE));
    const { sorted, sx, sy, sz, svx, svy, svz, sal, sex, sey, sez, sst } = this;
    const { vx, vy, vz, alarm, ex, ey, ez, state } = this;
    for (let i = 0; i < N; i++) {
      const k = fill[cellOf[i]]++;
      sorted[k] = i;
      sx[k] = px[i]; sy[k] = py[i]; sz[k] = pz[i];
      svx[k] = vx[i]; svy[k] = vy[i]; svz[k] = vz[i];
      sal[k] = alarm[i]; sex[k] = ex[i]; sey[k] = ey[i]; sez[k] = ez[i];
      sst[k] = state[i];
    }
    this.gridInv = inv;
  }

  forces(dt) {
    const S = this.preset, P = this.params, N = this.n, mode = S.mode, sc = this.scene;
    const isGeese = mode === 'geese', isGull = mode === 'gull';
    const R = Math.max(P.vision, 1), R2 = R * R, inv = this.gridInv;
    const sepD = isGeese ? S.look.span * P.size * 0.8 : P.spacing, sep2 = sepD * sepD;
    const K = isGeese ? 0 : clamp(P.neighbors | 0, 1, MAX_K);
    const wS = P.separation * 30, wA = P.alignment * 1.6, wC = P.cohesion * 0.9, wN = P.noise * 6;
    const fov = S.fovCos;
    const decay = Math.exp(-dt * 1.4);
    const cs = this.cellStart, sorted = this.sorted, nnI = this.nnI, nnD = this.nnD;
    const { sx, sy, sz, svx, svy, svz, sal, sex, sey, sez, sst } = this;
    const { ax: AX, ay: AY, az: AZ, alarm, ex, ey, ez, wx, wy, wz, state } = this;
    const C = this.regionC, Rr = S.region.r;
    const hawks = this.hawks, fearR = S.fearR, fear2 = fearR * fearR;
    const bounding = S.flapStyle === 'bounding';
    const wander = Math.min(1, dt * 1.5);

    // Big flocks recompute social forces for a rotating subset of birds each
    // step and reuse last step's steering for the rest. Birds react a frame
    // or two later, which you cannot see, and it halves or thirds the cost.
    const stride = N > 6000 ? 3 : N > 1500 ? 2 : 1;
    const phase = this.tick++ % stride;

    for (let k = 0; k < N; k++) {
      const i = sorted[k];
      if (sst[k] === SITTING) continue;
      if (stride > 1 && i % stride !== phase) continue;
      const x = sx[k], y = sy[k], z = sz[k];
      const vxi = svx[k], vyi = svy[k], vzi = svz[k];
      const sp = Math.sqrt(vxi * vxi + vyi * vyi + vzi * vzi) || 1e-6;
      const fx = vxi / sp, fy = vyi / sp, fz = vzi / sp;
      const cx = Math.floor(x * inv), cy = Math.floor(y * inv), cz = Math.floor(z * inv);

      let sepX = 0, sepY = 0, sepZ = 0, nc = 0, cand = 0;
      let maxAl = 0, eX = 0, eY = 0, eZ = 0;

      // Own cell first, then the other 26 starting from a rotating offset so
      // the candidate cap never favours one side of the bird.
      const rot = (k % 26) * 3;
      scan:
      for (let c = 0; c < 27; c++) {
        const o = c === 0 ? 0 : 3 + ((rot + (c - 1) * 3) % 78);
        {
          {
            const h = hash(cx + OFFS[o], cy + OFFS[o + 1], cz + OFFS[o + 2]);
            const end = cs[h + 1];
            for (let m = cs[h]; m < end; m++) {
              if (m === k) continue;
              if (++cand > MAX_CAND) break scan;
              const ddx = sx[m] - x, ddy = sy[m] - y, ddz = sz[m] - z;
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              if (d2 >= R2 || d2 < 1e-8) continue;
              if (d2 < sep2) {
                const d = Math.sqrt(d2);
                const w = (1 - d / sepD) / d;
                sepX -= ddx * w; sepY -= ddy * w; sepZ -= ddz * w;
              }
              if (sst[m] === SITTING) continue;
              if (ddx * fx + ddy * fy + ddz * fz < fov * Math.sqrt(d2)) continue; // blind spot behind
              if (sal[m] > maxAl) { maxAl = sal[m]; eX = sex[m]; eY = sey[m]; eZ = sez[m]; }
              if (K > 0) {
                if (nc < K) {
                  let q = nc++;
                  while (q > 0 && nnD[q - 1] > d2) { nnD[q] = nnD[q - 1]; nnI[q] = nnI[q - 1]; q--; }
                  nnD[q] = d2; nnI[q] = m;
                } else if (d2 < nnD[K - 1]) {
                  let q = K - 1;
                  while (q > 0 && nnD[q - 1] > d2) { nnD[q] = nnD[q - 1]; nnI[q] = nnI[q - 1]; q--; }
                  nnD[q] = d2; nnI[q] = m;
                }
              }
            }
          }
        }
      }

      let ax = sepX * wS, ay = sepY * wS, az = sepZ * wS;

      // Alignment + cohesion over the k nearest visible neighbours.
      if (nc > 0 && !isGeese) {
        let avx = 0, avy = 0, avz = 0, mx = 0, my = 0, mz = 0;
        for (let q = 0; q < nc; q++) {
          const m = nnI[q];
          avx += svx[m]; avy += svy[m]; avz += svz[m];
          mx += sx[m]; my += sy[m]; mz += sz[m];
        }
        const invn = 1 / nc;
        ax += (avx * invn - vxi) * wA + (mx * invn - x) * wC;
        ay += (avy * invn - vyi) * wA + (my * invn - y) * wC;
        az += (avz * invn - vzi) * wA + (mz * invn - z) * wC;
      }

      // Alarm: decays, spreads from neighbours, and is triggered by hawks.
      let al = sal[k] * decay;
      let eix = sex[k], eiy = sey[k], eiz = sez[k];
      const passed = maxAl * 0.86 - 0.03; // fades out after a dozen or so hops
      if (passed > al) { al = passed; eix = eX; eiy = eY; eiz = eZ; }
      for (let hI = 0; hI < hawks.length; hI++) {
        const hk = hawks[hI];
        const hx = x - hk.x, hy = y - hk.y, hz = z - hk.z;
        const d2 = hx * hx + hy * hy + hz * hz;
        if (d2 < fear2) {
          const d = Math.sqrt(d2) || 1e-3, s = 1 - d / fearR;
          ax += (hx / d) * s * 32; ay += (hy / d) * s * 32; az += (hz / d) * s * 32;
          if (s > al) { al = s; eix = hx / d; eiy = hy / d - 0.3; eiz = hz / d; }
        }
      }
      alarm[i] = al; ex[i] = eix; ey[i] = eiy; ez[i] = eiz;
      if (al > 0.03) { ax += eix * al * 14; ay += eiy * al * 14; az += eiz * al * 14; }

      // Wander: a slowly drifting random direction per bird.
      let wxi = wx[i] + (Math.random() - 0.5) * wander, wyi = wy[i] + (Math.random() - 0.5) * wander * 0.5, wzi = wz[i] + (Math.random() - 0.5) * wander;
      const wl = Math.sqrt(wxi * wxi + wyi * wyi + wzi * wzi) || 1;
      wxi /= wl; wyi /= wl; wzi /= wl;
      wx[i] = wxi; wy[i] = wyi; wz[i] = wzi;
      ax += wxi * wN; ay += wyi * wN * 0.5; az += wzi * wN;

      const cruise = P.speed * (1 + 0.45 * al);
      const st = state[i];

      if (isGeese) {
        const j = this.pred[i];
        if (j < 0) {
          const sk = this.skeins[this.group[i]];
          let wp = sk.wp;
          let dxw = wp[0] - x, dzw = wp[2] - z;
          let dh = Math.hypot(dxw, dzw) || 1;
          if (dh < 160) { sk.wp = wp = this.randomWaypoint(x, z); dxw = wp[0] - x; dzw = wp[2] - z; dh = Math.hypot(dxw, dzw) || 1; }
          const desY = clamp((wp[1] - y) * 0.08, -1.5, 1.5);
          ax += (dxw / dh * cruise - vxi) * 0.35;
          ay += (desY - vyi) * 0.8;
          az += (dzw / dh * cruise - vzi) * 0.35;
        } else {
          const pvx = this.vx[j], pvy = this.vy[j], pvz = this.vz[j];
          const hl = Math.hypot(pvx, pvz) || 1;
          const pfx = pvx / hl, pfz = pvz / hl, rx = -pfz, rz = pfx;
          const span = S.look.span * P.size;
          const back = span * P.formation * 0.95, lat = span * P.formation * 0.85, side = this.side[i];
          const txv = this.px[j] - pfx * back + side * rx * lat;
          const tyv = this.py[j] + 0.08 * span;
          const tzv = this.pz[j] - pfz * back + side * rz * lat;
          let ex2 = (txv - x) * 0.9, ey2 = (tyv - y) * 0.9, ez2 = (tzv - z) * 0.9;
          const el = Math.hypot(ex2, ey2, ez2);
          if (el > 9) { const s = 9 / el; ex2 *= s; ey2 *= s; ez2 *= s; }
          ax += (pvx + ex2 - vxi) * 2.2;
          ay += (pvy + ey2 - vyi) * 2.2;
          az += (pvz + ez2 - vzi) * 2.2;
        }
        if (y < S.minY) ay += (S.minY - y) * 2;
      } else if (isGull && st === LANDING) {
        const dxl = this.tx[i] - x, dyl = this.ty[i] - y, dzl = this.tz[i] - z;
        const d = Math.hypot(dxl, dyl, dzl) || 1e-3;
        if (d < 1.0) { this.sitAt(i, x, z); continue; }
        const want = Math.min(P.speed, 1.2 + d * 0.45);
        ax = (dxl / d * want - vxi) * 3 + sepX * 10;
        ay = (dyl / d * want - vyi) * 3;
        az = (dzl / d * want - vzi) * 3 + sepZ * 10;
      } else {
        let freeFlight = true;
        if (isGull) {
          this.chase[i] = 0;
          const fd = this.sated[i] <= 0 ? this.nearestFood(x, z, 230) : null;
          if (fd) {
            freeFlight = false;
            this.chase[i] = 1;
            const dxf = fd.x - x, dyf = fd.y + 1.2 - y, dzf = fd.z - z;
            const d = Math.hypot(dxf, dyf, dzf) || 1e-3;
            const want = Math.min(P.speed * 1.25, 2 + d * 0.5);
            ax += (dxf / d * want - vxi) * 2.2;
            ay += (dyf / d * want - vyi) * 2.2;
            az += (dzf / d * want - vzi) * 2.2;
            if (d < 1.9 && fd.n > 0) {
              fd.n--; fd.pieces.pop();
              this.sated[i] = rand(10, 25);
              ay += 90; // grab and climb away
            }
          } else {
            const o = this.orbits[this.orbitId[i]];
            const dxo = x - o.x, dzo = z - o.z, dh = Math.hypot(dxo, dzo) || 1;
            const tX = (-dzo / dh) * o.dir, tZ = (dxo / dh) * o.dir;
            const radial = (o.r - dh) / o.r;
            const w = P.soar * (dh < o.r * 3 ? 1 : 0.4);
            ax += ((tX + (dxo / dh) * radial * 1.2) * P.speed - vxi) * 0.6 * w;
            az += ((tZ + (dzo / dh) * radial * 1.2) * P.speed - vzi) * 0.6 * w;
            ay += (o.y - y) * 0.12 * w;
            if (Math.random() < dt * 0.01) this.orbitId[i] = (Math.random() * this.orbits.length) | 0;
            const hw = sc.halfW;
            if (Math.random() < dt * 0.02 && Math.abs(z) < hw - 3 && y < 30 && Math.abs(x) < 300) {
              this.state[i] = LANDING;
              this.tx[i] = x + fx * 26;
              this.ty[i] = sc.waterY;
              this.tz[i] = clamp(z + fz * 26, -hw + 6, hw - 6);
            }
          }
          // keep clear of the rooftops and the street
          const hw = sc.halfW;
          const roof = Math.abs(z) > hw + 2 ? 24 : 0;
          if (y < roof) ay += (roof - y) * 2.5;
          const floor = this.chase[i] ? sc.waterY + 0.8 : 3;
          if (y < floor) ay += (floor - y) * 4;
        }

        if (freeFlight && mode === 'boids') {
          // A faint pull towards the flock's centre keeps one murmuration
          // instead of several drifting apart.
          const F = this.focus;
          const fdx = F[0] - x, fdy = F[1] - y, fdz = F[2] - z;
          const fd = Math.sqrt(fdx * fdx + fdy * fdy + fdz * fdz);
          // gentle inside the flock, firmer for stragglers that drifted off
          const g = P.cohesion * 0.01 * (1 + Math.max(0, fd - 35) / 25);
          ax += fdx * g; ay += fdy * g; az += fdz * g;
        }
        if (freeFlight) {
          // Stay inside the soft ellipsoid home range.
          const qx = (x - C[0]) / Rr[0], qy = (y - C[1]) / Rr[1], qz = (z - C[2]) / Rr[2];
          const rr = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (rr > 0.8) {
            const s = (rr - 0.8) * 14;
            const ddx = C[0] - x, ddy = C[1] - y, ddz = C[2] - z;
            const dl = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) || 1;
            ax += (ddx / dl) * s; ay += (ddy / dl) * s * 1.5; az += (ddz / dl) * s;
          }
        }
        if (y < S.minY) ay += (S.minY - y) * 3;

        // Hold cruise speed.
        const dv = (cruise - sp) * 1.2;
        ax += fx * dv; ay += fy * dv; az += fz * dv;
        if (bounding) ay += this.flap[i] ? 5 : -6;
      }

      AX[i] = ax; AY[i] = ay; AZ[i] = az;
    }
  }

  integrate(dt) {
    const S = this.preset, P = this.params, N = this.n, sc = this.scene;
    const isGull = S.mode === 'gull', isGeese = S.mode === 'geese';
    const wX = this.windX, wZ = this.windZ;
    const { px, py, pz, vx, vy, vz, ax: AX, ay: AY, az: AZ, alarm, bank, state } = this;
    const bankK = Math.min(1, dt * 5);

    for (let i = 0; i < N; i++) {
      if (state[i] === SITTING) { this.sitStep(i, dt); continue; }
      let ax = AX[i], ay = AY[i], az = AZ[i];
      const al = alarm[i];
      const amax = S.maxAccel * (1 + al * 0.8);
      const am = Math.sqrt(ax * ax + ay * ay + az * az);
      if (am > amax) { const s = amax / am; ax *= s; ay *= s; az *= s; }
      let nvx = vx[i] + ax * dt, nvy = vy[i] + ay * dt, nvz = vz[i] + az * dt;
      let sp = Math.sqrt(nvx * nvx + nvy * nvy + nvz * nvz) || 1e-6;
      const slow = isGull && (state[i] === LANDING || this.chase[i]);
      const minS = slow ? 1.2 : S.minSpeed, maxS = S.maxSpeed * (1 + al * 0.35);
      if (sp < minS) { const s = minS / sp; nvx *= s; nvy *= s; nvz *= s; sp = minS; }
      else if (sp > maxS) { const s = maxS / sp; nvx *= s; nvy *= s; nvz *= s; sp = maxS; }
      // birds rarely climb or dive steeper than ~50°
      const vmax = sp * 0.75;
      if (nvy > vmax) nvy = vmax; else if (nvy < -vmax) nvy = -vmax;

      let x = px[i] + (nvx + wX) * dt, y = py[i] + nvy * dt, z = pz[i] + (nvz + wZ) * dt;
      let floor = isGull ? (Math.abs(z) < sc.halfW ? sc.waterY + 0.3 : 0.4) : S.minY * 0.4;
      if (y < floor) { y = floor; if (nvy < 0) nvy *= -0.2; }
      px[i] = x; py[i] = y; pz[i] = z;
      vx[i] = nvx; vy[i] = nvy; vz[i] = nvz;

      // Bank into turns: roll angle from lateral acceleration (coordinated turn).
      const hl = Math.hypot(nvx, nvz) || 1e-6;
      const rx = -nvz / hl, rz = nvx / hl;
      const lat = ax * rx + az * rz;
      const tb = clamp(Math.atan(lat / 9.81) * S.bankGain, -1.25, 1.25);
      bank[i] += (tb - bank[i]) * bankK;

      const effort = clamp(0.3 + nvy * 0.12 + ((P.speed - sp) / P.speed) * 1.5 + al, 0, 1);
      this.flapStep(i, dt, effort);
      if (isGeese) {
        const j = this.pred[i];
        if (j >= 0) this.phase[i] += Math.sin(this.phase[j] - this.phase[i] - 0.35) * dt * 2.5;
      }
      if (this.sated[i] > 0) this.sated[i] -= dt;
    }
  }

  sitStep(i, dt) {
    const sc = this.scene;
    this.timer[i] -= dt;
    this.alarm[i] *= Math.exp(-dt * 2);
    if (this.sated[i] > 0) this.sated[i] -= dt;
    let vx = this.vx[i], vz = this.vz[i];
    // drift with the current, paddle about a little
    const a = Math.atan2(this.wz[i], this.wx[i]) + (Math.random() - 0.5) * dt * 2;
    this.wx[i] = Math.cos(a); this.wz[i] = Math.sin(a);
    vx += (0.22 + this.wx[i] * 0.35 - vx) * dt * 0.4;
    vz += (this.wz[i] * 0.35 - vz) * dt * 0.4;
    let x = this.px[i] + vx * dt, z = this.pz[i] + vz * dt;
    const lim = sc.halfW - 5;
    if (z > lim) { z = lim; vz = -Math.abs(vz); }
    if (z < -lim) { z = -lim; vz = Math.abs(vz); }
    this.px[i] = x; this.pz[i] = z;
    this.py[i] = sc.waterY + 0.03 * Math.sin(this.time * 1.8 + i);
    this.vx[i] = vx; this.vy[i] = 0; this.vz[i] = vz;
    this.bank[i] *= 0.9;
    this.amp[i] += (0 - this.amp[i]) * Math.min(1, dt * 6);
    this.fold[i] += (1 - this.fold[i]) * Math.min(1, dt * 4);

    let go = this.timer[i] <= 0 || this.alarm[i] > 0.25 || Math.abs(x) > 330;
    if (!go && this.sated[i] <= 0 && this.food.length && Math.random() < dt * 1.5) {
      if (this.nearestFood(x, z, 120)) go = true;
    }
    if (go) {
      const h = Math.atan2(vz, vx), sp = 5.5;
      this.state[i] = FLYING;
      this.vx[i] = Math.cos(h) * sp; this.vy[i] = 3.5; this.vz[i] = Math.sin(h) * sp;
      this.flap[i] = 1; this.timer[i] = 1.6;
      this.alarm[i] *= 0.5;
    }
  }

  flapStep(i, dt, effort) {
    const S = this.preset;
    let t = this.timer[i] - dt, flap = this.flap[i];
    let targetAmp, targetFold = 0;
    if (S.flapStyle === 'continuous') {
      targetAmp = S.flapAmp; flap = 1;
    } else if (S.flapStyle === 'bounding') {
      if (t <= 0) { flap ^= 1; t = flap ? rand(0.22, 0.4) : rand(0.12, 0.3); }
      targetAmp = flap ? S.flapAmp : 0;
      targetFold = flap ? 0 : 0.9;
    } else {
      if (t <= 0) {
        flap ^= 1;
        t = flap ? rand(0.5, 1.3) * S.flapBout : rand(0.4, 1.8) * S.glideBout * (1.2 - effort);
      }
      if (effort > 0.8 && !flap) { flap = 1; t = Math.max(t, 0.35); }
      targetAmp = flap ? S.flapAmp * (0.7 + 0.5 * effort) : 0.02;
    }
    this.timer[i] = t; this.flap[i] = flap;
    this.amp[i] += (targetAmp - this.amp[i]) * Math.min(1, dt * 9);
    this.fold[i] += (targetFold - this.fold[i]) * Math.min(1, dt * 14);
    let ph = this.phase[i] + TAU * S.flapHz * (0.85 + 0.3 * effort) * dt;
    if (ph > TAU) ph -= TAU;
    this.phase[i] = ph;
  }

  updateHawks(dt) {
    const P = this.params, S = this.preset, c = this.focus;
    for (const h of this.hawks) {
      h.timer -= dt;
      let tx, ty, tz, speed, accel = 18;
      if (h.mode === 0) { // patrol around the flock
        h.a += dt * 0.15;
        const R = Math.max(S.region.r[0], S.region.r[2]) * 0.8;
        tx = c[0] + Math.cos(h.a) * R; ty = c[1] + S.region.r[1] * 0.9; tz = c[2] + Math.sin(h.a) * R;
        speed = P.speed * 1.1;
        if (h.timer <= 0 && this.n > 0) {
          h.mode = 1; h.timer = rand(3.5, 5.5);
          h.target = (Math.random() * this.n) | 0;
        }
      } else if (h.mode === 1) { // stoop on a target
        const t = h.target;
        tx = this.px[t]; ty = this.py[t]; tz = this.pz[t];
        speed = P.speed * 2.0; accel = 55;
        if (Math.hypot(tx - h.x, ty - h.y, tz - h.z) < 1.5 || h.timer <= 0) { h.mode = 2; h.timer = rand(2.5, 4); }
      } else { // climb out
        const s = Math.hypot(h.vx, h.vz) || 1;
        tx = h.x + (h.vx / s) * 50; ty = h.y + 25; tz = h.z + (h.vz / s) * 50;
        speed = P.speed * 1.4; accel = 25;
        if (h.timer <= 0) { h.mode = 0; h.timer = rand(5, 11); }
      }
      const dx = tx - h.x, dy = ty - h.y, dz = tz - h.z, d = Math.hypot(dx, dy, dz) || 1;
      let ax = (dx / d * speed - h.vx) * 2, ay = (dy / d * speed - h.vy) * 2, az = (dz / d * speed - h.vz) * 2;
      const am = Math.hypot(ax, ay, az);
      if (am > accel) { const s = accel / am; ax *= s; ay *= s; az *= s; }
      h.vx += ax * dt; h.vy += ay * dt; h.vz += az * dt;
      const sp = Math.hypot(h.vx, h.vy, h.vz) || 1, maxS = speed * 1.1;
      if (sp > maxS) { const s = maxS / sp; h.vx *= s; h.vy *= s; h.vz *= s; }
      h.x += (h.vx + this.windX) * dt; h.y += h.vy * dt; h.z += (h.vz + this.windZ) * dt;
      if (h.y < S.minY * 0.5) { h.y = S.minY * 0.5; h.vy = Math.abs(h.vy); }
      const hl = Math.hypot(h.vx, h.vz) || 1;
      const lat = ax * (-h.vz / hl) + az * (h.vx / hl);
      h.bank += (clamp(Math.atan(lat / 9.81), -1.3, 1.3) - h.bank) * Math.min(1, dt * 4);
      const tAmp = h.mode === 1 ? 0.9 : (Math.sin(this.time * 0.7) > 0.6 ? 0.55 : 0.08);
      h.amp += (tAmp - h.amp) * Math.min(1, dt * 5);
      h.fold += ((h.mode === 1 ? 0.3 : 0) - h.fold) * Math.min(1, dt * 5);
      h.phase = (h.phase + TAU * S.flapHz * 0.45 * dt) % TAU;
    }
  }

  updateFood(dt) {
    const sc = this.scene;
    for (const f of this.food) {
      f.age += dt;
      if (f.floating) { f.x += 0.22 * dt; f.y = sc.waterY + 0.03 * Math.sin(this.time * 1.8 + f.z); }
    }
    this.food = this.food.filter((f) => f.n > 0 && f.age < 45);
  }

  computeFocus() {
    let sx = 0, sy = 0, sz = 0, c = 0;
    if (this.preset.mode === 'geese' && this.skeins.length) {
      for (const id of this.skeins[0].members) { sx += this.px[id]; sy += this.py[id]; sz += this.pz[id]; c++; }
    } else {
      const N = this.n, stride = N > 2000 ? 4 : 1;
      for (let i = 0; i < N; i += stride) {
        if (this.state[i] === SITTING) continue;
        sx += this.px[i]; sy += this.py[i]; sz += this.pz[i]; c++;
      }
    }
    if (c) { this.focus[0] = sx / c; this.focus[1] = sy / c; this.focus[2] = sz / c; }
  }

  // ---------------------------------------------------------------- output

  writeInstances() {
    const a = this.instances, N = this.n, size = this.params.size;
    let o = 0;
    for (let i = 0; i < N; i++) {
      let fx = this.vx[i], fy = this.vy[i], fz = this.vz[i];
      const s = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
      a[o++] = this.px[i]; a[o++] = this.py[i]; a[o++] = this.pz[i];
      a[o++] = fx / s; a[o++] = fy / s; a[o++] = fz / s;
      a[o++] = this.bank[i]; a[o++] = this.phase[i]; a[o++] = this.amp[i]; a[o++] = this.fold[i];
      a[o++] = this.scale[i] * size; a[o++] = this.tint[i];
    }
    for (const h of this.hawks) {
      const s = Math.hypot(h.vx, h.vy, h.vz) || 1;
      a[o++] = h.x; a[o++] = h.y; a[o++] = h.z;
      a[o++] = h.vx / s; a[o++] = h.vy / s; a[o++] = h.vz / s;
      a[o++] = h.bank; a[o++] = h.phase; a[o++] = h.amp; a[o++] = h.fold;
      a[o++] = size * 2.4; a[o++] = -1;
    }
    return o / INSTANCE_FLOATS;
  }

  writeFood() {
    const a = this.foodInstances;
    let o = 0, n = 0;
    for (const f of this.food) {
      for (const p of f.pieces) {
        if (n >= MAX_FOOD_PIECES) break;
        a[o++] = f.x + p[0]; a[o++] = f.y + 0.02; a[o++] = f.z + p[1];
        a[o++] = 0.55; a[o++] = 0.16; a[o++] = 0.42;
        a[o++] = 0; a[o++] = p[2];
        a[o++] = 0.95; a[o++] = 0.86; a[o++] = 0.62;
        a[o++] = 0;
        n++;
      }
    }
    return n;
  }
}
