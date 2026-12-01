// Scenery generators. Every prop is one instance of 12 floats:
//   x, y, z, sizeX, sizeY, sizeZ, roofHeight, yaw, r, g, b, kind
// kinds: 0 plain, 1 house (windows), 2 brick/stone, 4 foliage, 5 houseboat

import { mulberry32, TAU } from './math.js';

export const SCENE_IDS = { lake: 1, fields: 2, meadow: 3, canal: 4 };

export function buildScene(kind) {
  const r = mulberry32(1234 + kind.length * 77);
  const R = (a, b) => a + r() * (b - a);
  const houses = [], blobs = [];
  const push = (arr, x, y, z, sx, sy, sz, roof, yaw, col, k) =>
    arr.push(x, y, z, sx, sy, sz, roof, yaw, col[0], col[1], col[2], k);
  const leaf = (dark = 1) => [0.2 * R(0.8, 1.1) * dark, 0.3 * R(0.85, 1.1) * dark, 0.13 * R(0.8, 1.1) * dark];

  const base = {
    id: SCENE_IDS[kind], water: false, ground: true, waterY: 0, lakeR: 0, halfW: 0,
    waveAmp: 1, waterCol: [0.05, 0.08, 0.1], fogMul: 1,
  };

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
