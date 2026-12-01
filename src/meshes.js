// Procedural low-poly meshes.

// Bird mesh in metres: x = right, y = up, z = forward.
// Vertex layout: x, y, z, part, tip
//   part 0 body, 1 inner wing, 2 outer wing, 3 tail, 4 head/neck, 5 beak
//   tip  0..1 along the outer wing / tail (used for wingtip colouring)
export function buildBirdMesh(L) {
  const v = [];
  const P = (p, part, tip) => v.push(p[0], p[1], p[2], part, tip);
  const tri = (a, b, c, part, ta = 0, tb = 0, tc = 0) => { P(a, part, ta); P(b, part, tb); P(c, part, tc); };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const len = L.len, W = L.width;

  // body: a spindle with a diamond cross-section
  const nose = [0, W * 0.15, len * 0.5], tail = [0, W * 0.1, -len * 0.5], z0 = len * 0.06;
  const ring = [[W, 0, z0], [0, W * 0.85, z0], [-W, 0, z0], [0, -W * 0.9, z0]];
  for (let k = 0; k < 4; k++) {
    const a = ring[k], b = ring[(k + 1) % 4];
    tri(nose, a, b, 0);
    tri(tail, b, a, 0);
  }

  // neck (geese) and head
  let hc;
  if (L.neck > 0.01) {
    const b = [0, W * 0.35, len * 0.38], e = [0, W * 0.55, len * 0.5 + L.neck];
    const ringAt = (c, r) => [add(c, [r, 0, 0]), add(c, [0, r, 0]), add(c, [-r, 0, 0]), add(c, [0, -r, 0])];
    const rb = ringAt(b, W * 0.32), re = ringAt(e, W * 0.22);
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      tri(rb[k], rb[k2], re[k2], 4);
      tri(rb[k], re[k2], re[k], 4);
    }
    hc = [e[0], e[1] + L.head * 0.2, e[2] + L.head * 0.6];
  } else {
    hc = [0, W * 0.35, len * 0.5 - L.head * 0.4];
  }
  const hr = L.head;
  const hF = add(hc, [0, 0, hr * 1.1]), hB = add(hc, [0, 0, -hr]);
  const hR = add(hc, [hr * 0.75, 0, 0]), hL = add(hc, [-hr * 0.75, 0, 0]);
  const hT = add(hc, [0, hr * 0.8, 0]), hD = add(hc, [0, -hr * 0.7, 0]);
  const eq = [hF, hR, hB, hL];
  for (let k = 0; k < 4; k++) {
    tri(hT, eq[k], eq[(k + 1) % 4], 4);
    tri(hD, eq[(k + 1) % 4], eq[k], 4);
  }
  // beak
  const bz = hc[2] + hr * 0.95, bs = hr * 0.32, by = hc[1] - hr * 0.1;
  const q = [[bs, 0], [0, bs * 0.7], [-bs, 0], [0, -bs * 0.7]].map(([x, y]) => [hc[0] + x, by + y, bz]);
  const apex = [hc[0], hc[1] - hr * 0.2, bz + L.beak];
  for (let k = 0; k < 4; k++) tri(q[k], q[(k + 1) % 4], apex, 5);

  // tail fan
  const t0 = [W * 0.45, W * 0.1, -len * 0.38], t1 = [-W * 0.45, W * 0.1, -len * 0.38];
  const t2 = [L.tailW, W * 0.05, -len * 0.5 - L.tailLen], t3 = [-L.tailW, W * 0.05, -len * 0.5 - L.tailLen];
  tri(t0, t2, t3, 3, 0, 1, 1);
  tri(t0, t3, t1, 3, 0, 1, 0);

  // wings: inner arm (root → elbow) and outer hand (elbow → tip)
  const Hs = L.span / 2, R = W * 0.7, E = R + (Hs - R) * L.elbow;
  const lr = len * 0.16, tr = lr - L.chordRoot;
  const le = len * 0.13, te = le - L.chordRoot * 0.92;
  const lt = le - L.tipSweep, tt = lt - L.chordTip;
  for (const s of [1, -1]) {
    const A = [s * R, 0, lr], B = [s * R, 0, tr], C = [s * E, 0, le], D = [s * E, 0, te];
    const T1 = [s * Hs, 0, lt], T2 = [s * Hs, 0, tt];
    tri(A, C, B, 1);
    tri(C, D, B, 1);
    tri(C, T1, D, 2, 0, 1, 0);
    tri(T1, T2, D, 2, 1, 1, 0);
  }
  return { data: new Float32Array(v), root: R, elbow: E };
}

// Unit box (x,z in [-.5,.5], y in [0,1]) with a gable roof whose ridge runs
// along z. Vertex layout: x, y, z, roofFlag. Ridge vertices get lifted by the
// per-instance roof height; with roof height 0 it is a plain box.
export function buildBoxGable() {
  const v = [];
  const P = (p) => v.push(p[0], p[1], p[2], p[3]);
  const quad = (a, b, c, d) => { P(a); P(b); P(c); P(a); P(c); P(d); };
  const A = [-0.5, 0, -0.5, 0], B = [0.5, 0, -0.5, 0], C = [0.5, 0, 0.5, 0], D = [-0.5, 0, 0.5, 0];
  const A1 = [-0.5, 1, -0.5, 0], B1 = [0.5, 1, -0.5, 0], C1 = [0.5, 1, 0.5, 0], D1 = [-0.5, 1, 0.5, 0];
  const RF = [0, 1, 0.5, 1], RB = [0, 1, -0.5, 1];
  quad(A, B, B1, A1);
  quad(B, C, C1, B1);
  quad(C, D, D1, C1);
  quad(D, A, A1, D1);
  P(A1); P(B1); P(RB);
  P(C1); P(D1); P(RF);
  quad(B1, C1, RF, RB);
  quad(D1, A1, RB, RF);
  return new Float32Array(v);
}

// Lumpy icosphere for tree crowns, fitted to the same unit box.
export function buildBlob() {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
               [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
               [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5],
               [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = {};
  const midpoint = (a, b) => {
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (mid[key] === undefined) {
      const p = verts[a], q = verts[b];
      verts.push(norm([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]));
      mid[key] = verts.length - 1;
    }
    return mid[key];
  };
  const next = [];
  for (const [a, b, c] of faces) {
    const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
    next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  faces = next;
  const out = [];
  for (const f of faces) {
    for (const idx of f) {
      const p = verts[idx];
      const j = 0.85 + 0.3 * fract(Math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453);
      out.push(p[0] * 0.5 * j, 0.5 + p[1] * 0.5 * j, p[2] * 0.5 * j, 0);
    }
  }
  return new Float32Array(out);
}

function norm(p) {
  const l = Math.hypot(p[0], p[1], p[2]);
  return [p[0] / l, p[1] / l, p[2] / l];
}
function fract(x) { return x - Math.floor(x); }
