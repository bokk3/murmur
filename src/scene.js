// Scenery generators. Every prop is one instance of 12 floats:
//   x, y, z, sizeX, sizeY, sizeZ, roofHeight, yaw, r, g, b, kind
// kinds: 0 plain, 1 house (windows), 2 brick/stone, 4 foliage, 5 houseboat, 6 coral, 7 rock

import { mulberry32, TAU } from './math.js';

export const SCENE_IDS = { lake: 1, fields: 2, meadow: 3, canal: 4, ocean: 5, reef: 6, farmland: 7 };

export function buildScene(kind) {
  const r = mulberry32(1234 + kind.length * 77);
  const R = (a, b) => a + r() * (b - a);
  const houses = [], blobs = [];
  const push = (arr, x, y, z, sx, sy, sz, roof, yaw, col, k) =>
    arr.push(x, y, z, sx, sy, sz, roof, yaw, col[0], col[1], col[2], k);
  const leaf = (dark = 1) => [0.2 * R(0.8, 1.1) * dark, 0.3 * R(0.85, 1.1) * dark, 0.13 * R(0.8, 1.1) * dark];

  const base = {
    id: SCENE_IDS[kind], water: false, ground: true, waterY: 0, lakeR: 0, halfW: 0,
    waveAmp: 1, waterCol: [0.05, 0.08, 0.1], fogMul: 1, under: false,
  };

  // Underwater scenes: the sea floor is the ground plane at y = 0 and the
  // surface sits at waterY. The camera stays between the two.
  const rock = (x, z, s, h) => {
    const g = R(0.32, 0.46);
    push(blobs, x, -s * 0.18, z, s * R(0.9, 1.3), h, s * R(0.8, 1.2), 0, R(0, TAU), [g, g * R(0.95, 1.02), g * R(0.9, 1.0)], 7);
  };
  if (kind === 'ocean') {
    // Open water over a sandy bottom with scattered boulders for scale.
    for (let i = 0; i < 160; i++) {
      const a = R(0, TAU), d = Math.sqrt(r()) * 420, s = R(1.5, 7);
      rock(Math.cos(a) * d, Math.sin(a) * d, s, s * R(0.4, 0.8));
    }
    return { ...base, under: true, waterY: 55, fogMul: 1,
             houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }
  if (kind === 'reef') {
    // A patch reef: rocky bommies crowned with coral, ringed by rubble and sand.
    const coralCols = [[0.85, 0.45, 0.30], [0.62, 0.36, 0.62], [0.88, 0.74, 0.34], [0.42, 0.62, 0.48],
                       [0.80, 0.56, 0.52], [0.36, 0.48, 0.66], [0.92, 0.84, 0.70]];
    const coral = () => coralCols[(r() * coralCols.length) | 0].map((c) => c * R(0.85, 1.1));
    for (let b = 0; b < 26; b++) {
      // the first bommie is the big one in the middle that the anthias live on
      const a = R(0, TAU), d = b === 0 ? 0 : 14 + Math.sqrt(r()) * 40, bx = Math.cos(a) * d, bz = Math.sin(a) * d;
      const bs = b === 0 ? 10 : R(3, 8), bh = b === 0 ? 3.4 : R(1.2, 3.2);
      rock(bx, bz, bs, bh);
      const nc = b === 0 ? 160 : 14 + bs * 3, spread = bs * (b === 0 ? 0.75 : 0.6);
      for (let k = 0; k < nc; k++) {
        const ca = R(0, TAU), cd = Math.sqrt(r()) * spread, cx = bx + Math.cos(ca) * cd, cz = bz + Math.sin(ca) * cd;
        const top = bh * 0.8 * (1 - (cd / spread) ** 2 * 0.6);
        const t = r();
        if (t < 0.45) {        // brain and boulder corals
          const s = R(0.6, 1.8);
          push(blobs, cx, top - s * 0.25, cz, s, s * R(0.5, 0.8), s * R(0.8, 1.2), 0, R(0, TAU), coral(), 6);
        } else if (t < 0.7) {  // table corals: wide and flat
          const s = R(1.2, 2.6);
          push(blobs, cx, top + R(0.2, 0.8), cz, s, s * 0.16, s * R(0.8, 1.1), 0, R(0, TAU), coral(), 6);
        } else if (t < 0.88) { // pillar corals
          const s = R(0.35, 0.7);
          push(blobs, cx, top - 0.2, cz, s, R(1.2, 2.8), s, 0, R(0, TAU), coral(), 6);
        } else {               // sea fans: thin discs standing on edge
          const s = R(1.0, 2.2);
          push(blobs, cx, top - 0.1, cz, 0.12, s, s * R(0.8, 1.2), 0, R(0, TAU), [0.62, 0.30, 0.55].map((c) => c * R(0.8, 1.2)), 6);
        }
      }
    }
    for (let i = 0; i < 220; i++) {   // rubble and lone coral heads on the sand
      const a = R(0, TAU), d = R(10, 90), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (r() < 0.6) rock(x, z, R(0.4, 1.6), R(0.3, 0.8));
      else { const s = R(0.4, 1.2); push(blobs, x, -0.1, z, s, s * 0.6, s, 0, R(0, TAU), coral(), 6); }
    }
    for (let i = 0; i < 90; i++) {
      const a = R(0, TAU), d = R(90, 420), s = R(2, 8);
      rock(Math.cos(a) * d, Math.sin(a) * d, s, s * R(0.3, 0.7));
    }
    return { ...base, under: true, waterY: 26, fogMul: 1,
             houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }

  if (kind === 'lake') {
    // A wide lake ringed by a dark treeline: the classic winter roost.
    for (let i = 0; i < 1100; i++) {
      const a = R(0, TAU), d = R(1030, 1300), s = R(28, 60);
      push(blobs, Math.cos(a) * d, R(-8, -2), Math.sin(a) * d, s, R(16, 40), s * R(0.7, 1.2), 0, R(0, TAU), leaf(0.35), 4);
    }
    // reed beds along the shore
    for (let i = 0; i < 260; i++) {
      const a = R(0, TAU), d = R(985, 1030), s = R(10, 24);
      push(blobs, Math.cos(a) * d, -1.5, Math.sin(a) * d, s, R(3, 5), s * R(0.5, 1), 0, R(0, TAU), [0.30, 0.24, 0.13], 4);
    }
    return { ...base, water: true, lakeR: 1000, waveAmp: 1.0, waterCol: [0.05, 0.08, 0.11], fogMul: 0.75,
             houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }

  if (kind === 'canal') {
    // An Amsterdam-style canal: brick quays, elms, gabled houses, houseboats.
    const hw = 13, waterY = -1.6, quay = 7;
    const palette = [[0.45, 0.20, 0.15], [0.35, 0.17, 0.12], [0.55, 0.28, 0.18], [0.22, 0.16, 0.13],
                     [0.82, 0.78, 0.70], [0.62, 0.55, 0.45], [0.25, 0.30, 0.28], [0.50, 0.24, 0.20],
                     [0.70, 0.66, 0.60], [0.30, 0.20, 0.16]];
    const boatCols = [[0.15, 0.28, 0.22], [0.12, 0.18, 0.32], [0.45, 0.12, 0.10], [0.20, 0.20, 0.22]];
    for (const side of [-1, 1]) {
      let x = -460;
      while (x < 460) {
        const w = R(5.5, 9.5);
        if (r() < 0.04) { x += R(10, 16); continue; }
        const h = R(10.5, 17.5), d = R(12, 17), roof = r() < 0.15 ? 0 : R(2.5, 5.5);
        const col = palette[(r() * palette.length) | 0].map((c) => c * R(0.9, 1.1));
        push(houses, x + w / 2, 0, side * (hw + quay + d / 2), w, h, d, roof, 0, col, 1);
        x += w + R(0, 0.15);
      }
      push(houses, 0, waterY - 0.8, side * (hw + 0.4), 940, -waterY + 0.8 + 0.12, 0.8, 0, 0, [0.38, 0.27, 0.22], 2);
      for (let x2 = -450; x2 < 450; x2 += R(9, 13)) {
        const tz = side * (hw + 3.2 + R(-0.3, 0.3)), s = R(6, 8.5);
        push(blobs, x2, R(3.2, 4.2), tz, s, R(7, 10), s * R(0.85, 1.1), 0, R(0, TAU), leaf(1), 4);
        push(houses, x2, 0, tz, 0.45, 4.6, 0.45, 0, 0, [0.22, 0.17, 0.13], 0);
      }
      for (let k = 0; k < 8; k++) {
        const bx = -400 + k * 105 + R(-30, 30);
        push(houses, bx, waterY - 0.4, side * (hw - 2.6), R(14, 20), 2.5, 4.2, 0, 0, boatCols[(r() * 4) | 0], 5);
      }
    }
    for (const bx of [-190, 150]) push(houses, bx, -0.55, 0, 9, 0.8, 2 * hw + 3, 0, 0, [0.42, 0.31, 0.25], 2);
    return { ...base, water: true, waterY, halfW: hw, waveAmp: 0.35, waterCol: [0.05, 0.085, 0.075], fogMul: 1.0,
             houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }

  if (kind === 'farmland') {
    // Harvest-time farmland round a village: stubble and standing wheat,
    // poplar rows, and a copse of tall beeches where the corvids roost.
    const roost = { x: 0, z: 0, r: 55, top: 0 };
    const perches = [];
    for (let t = 0; t < 46; t++) {
      const a = R(0, TAU), d = Math.sqrt(r()) * roost.r;
      const x = roost.x + Math.cos(a) * d, z = roost.z + Math.sin(a) * d;
      const trunkH = R(5.5, 8.5), s = R(13, 18), h = R(15, 21);
      push(houses, x, 0, z, 0.9, trunkH + 2, 0.9, 0, 0, [0.20, 0.17, 0.14], 0);
      push(blobs, x, trunkH, z, s, h, s * R(0.85, 1.15), 0, R(0, TAU), leaf(R(0.75, 0.95)), 4);
      roost.top = Math.max(roost.top, trunkH + h);
      // perches spread over the upper half of the crown
      for (let k = 0; k < 55; k++) {
        let u, v, w;
        do { u = R(-1, 1); v = R(0.15, 1); w = R(-1, 1); } while (u * u + v * v + w * w > 1);
        const l = Math.hypot(u, v, w) || 1;
        perches.push(x + (u / l) * s * 0.47, trunkH + h * (0.5 + (v / l) * 0.46), z + (w / l) * s * 0.47);
      }
    }
    // poplar rows along farm tracks
    for (let row = 0; row < 7; row++) {
      const a = R(0, TAU), d = R(180, 700), ox = Math.cos(a) * d, oz = Math.sin(a) * d, dir = R(0, TAU);
      const n = 12 + ((r() * 18) | 0);
      for (let k = 0; k < n; k++) {
        const x = ox + Math.cos(dir) * k * 9, z = oz + Math.sin(dir) * k * 9;
        push(blobs, x, 1.5, z, R(4, 5.5), R(20, 26), R(4, 5.5), 0, R(0, TAU), leaf(R(0.8, 1.0)), 4);
      }
    }
    // hedgerows and copses
    for (let c = 0; c < 110; c++) {
      const cx = R(-2300, 2300), cz = R(-2300, 2300);
      if (Math.hypot(cx, cz) < 160) continue;
      const k = 3 + ((r() * 9) | 0);
      for (let j = 0; j < k; j++) {
        const s = R(8, 15);
        push(blobs, cx + R(-25, 25), R(-1, 0), cz + R(-25, 25), s, R(9, 17), s, 0, R(0, TAU), leaf(0.8), 4);
      }
    }
    // the village: houses round a church with a tall tower
    const vx = -430, vz = 260;
    const walls = [[0.80, 0.76, 0.68], [0.55, 0.28, 0.20], [0.62, 0.34, 0.24], [0.86, 0.84, 0.80]];
    for (let k = 0; k < 46; k++) {
      const a = R(0, TAU), d = R(35, 140), x = vx + Math.cos(a) * d, z = vz + Math.sin(a) * d;
      push(houses, x, 0, z, R(7, 11), R(5, 7), R(8, 12), R(3.5, 5), R(0, TAU), walls[(r() * 4) | 0], 1);
    }
    push(houses, vx, 0, vz, 13, 11, 32, 7, 0.3, [0.58, 0.52, 0.44], 2);           // nave
    push(houses, vx - 5.5, 0, vz - 18, 8, 36, 8, 14, 0.3, [0.56, 0.50, 0.42], 2);  // tower
    return { ...base, fogMul: 0.85, roost, perches: new Float32Array(perches),
             houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }

  if (kind === 'fields') {
    // Patchwork farmland with copses and the odd farmhouse.
    for (let c = 0; c < 150; c++) {
      const cx = R(-2300, 2300), cz = R(-2300, 2300), k = 3 + ((r() * 10) | 0);
      for (let j = 0; j < k; j++) {
        const s = R(8, 16);
        push(blobs, cx + R(-28, 28), R(-1, 0), cz + R(-28, 28), s, R(9, 18), s, 0, R(0, TAU), leaf(0.8), 4);
      }
    }
    for (let f = 0; f < 30; f++) {
      const x = R(-2000, 2000), z = R(-2000, 2000), yaw = R(0, TAU);
      push(houses, x, 0, z, R(9, 14), R(5, 7), R(8, 11), R(3, 4.5), yaw, [0.78, 0.73, 0.64], 1);
      push(houses, x + 22, 0, z + 8, R(12, 18), R(6, 8), R(18, 26), R(4, 6), yaw, [0.45, 0.16, 0.12], 0);
    }
    return { ...base, fogMul: 0.9, houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
  }

  // meadow: a clearing ringed by woodland
  for (let i = 0; i < 320; i++) {
    const a = R(0, TAU), d = R(110, 280), s = R(8, 18);
    push(blobs, Math.cos(a) * d, R(-1, 0), Math.sin(a) * d, s, R(10, 22), s * R(0.8, 1.2), 0, R(0, TAU), leaf(R(0.7, 1.1)), 4);
  }
  for (let i = 0; i < 40; i++) {
    const a = R(0, TAU), d = R(30, 100), s = R(3, 6);
    push(blobs, Math.cos(a) * d, -0.5, Math.sin(a) * d, s, R(2, 4), s, 0, R(0, TAU), leaf(0.9), 4);
  }
  return { ...base, fogMul: 1.1, houses: new Float32Array(houses), blobs: new Float32Array(blobs) };
}
