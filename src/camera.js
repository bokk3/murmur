// Smoothed orbit camera with follow, auto-orbit, mouse + touch controls.

import { mat4, clamp } from './math.js';

export class OrbitCamera {
  constructor(el) {
    this.el = el;
    this.yaw = 0; this.pitch = 0.1; this.dist = 200; this.target = [0, 50, 0];
    this.goal = { yaw: 0, pitch: 0.1, dist: 200, target: [0, 50, 0] };
    this.follow = true;
    this.orbitOn = true;
    this.orbitSpeed = 0.02;
    this.minY = 1;
    this.maxY = Infinity;
    this.fov = (50 * Math.PI) / 180;
    this.pos = [0, 0, 0];
    this.view = mat4.create();
    this.proj = mat4.create();
    this.viewProj = mat4.create();
    this.invViewProj = mat4.create();
    this.lastInteract = -1e9;
    this.onClick = null;
    this.onFollowChange = null;
    this.ptrs = new Map();
    this.bind();
  }

  reset(c, minY, maxY = Infinity) {
    this.goal = { yaw: c.yaw, pitch: c.pitch, dist: c.dist, target: c.target.slice() };
    this.yaw = c.yaw; this.pitch = c.pitch; this.dist = c.dist; this.target = c.target.slice();
    this.follow = c.follow;
    this.orbitSpeed = c.orbit || 0.015;
    this.minY = minY;
    this.maxY = maxY; // underwater: stay below the surface
  }

  bind() {
    const el = this.el;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(),
        pan: e.button === 2 || e.button === 1 || e.shiftKey });
      this.lastInteract = performance.now();
      if (this.ptrs.size === 2) this.pinch = this.pinchDist();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      this.lastInteract = performance.now();
      if (this.ptrs.size === 2) {
        const d = this.pinchDist();
        if (this.pinch) this.goal.dist = clamp(this.goal.dist * (this.pinch / d), 6, 1800);
        this.pinch = d;
        return;
      }
      if (p.pan) this.panBy(dx, dy);
      else {
        this.goal.yaw -= dx * 0.005;
        this.goal.pitch = clamp(this.goal.pitch + dy * 0.004, -0.6, 1.45);
      }
    });
    const up = (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) this.pinch = 0;
      const moved = Math.hypot(e.clientX - p.sx, e.clientY - p.sy);
      if (moved < 6 && performance.now() - p.t < 400 && !p.pan && this.onClick) {
        const r = el.getBoundingClientRect();
        this.onClick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.lastInteract = performance.now();
      this.goal.dist = clamp(this.goal.dist * Math.exp(e.deltaY * 0.0012), 6, 1800);
    }, { passive: false });
  }

  pinchDist() {
    const [a, b] = [...this.ptrs.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }

  panBy(dx, dy) {
    if (this.follow) { this.follow = false; this.onFollowChange?.(false); }
    const s = this.dist * 0.0016;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    // camera right = (cos yaw, 0, -sin yaw); forward on ground = (-sin yaw, 0, -cos yaw)
    const g = this.goal.target;
    g[0] -= cy * dx * s; g[2] += sy * dx * s;
    g[1] += dy * s;
  }

  update(dt, focus) {
    if (this.follow && focus) {
      const k = 1 - Math.exp(-dt * 1.3);
      for (let i = 0; i < 3; i++) this.goal.target[i] += (focus[i] - this.goal.target[i]) * k;
    }
    if (this.orbitOn && performance.now() - this.lastInteract > 2500) this.goal.yaw += this.orbitSpeed * dt;
    const k = 1 - Math.exp(-dt * 7);
    this.yaw += (this.goal.yaw - this.yaw) * k;
    this.pitch += (this.goal.pitch - this.pitch) * k;
    this.dist += (this.goal.dist - this.dist) * k;
    for (let i = 0; i < 3; i++) this.target[i] += (this.goal.target[i] - this.target[i]) * k;
  }

  compute(aspect) {
    const cp = Math.cos(this.pitch), t = this.target;
    const p = this.pos;
    p[0] = t[0] + this.dist * cp * Math.sin(this.yaw);
    p[1] = t[1] + this.dist * Math.sin(this.pitch);
    p[2] = t[2] + this.dist * cp * Math.cos(this.yaw);
    if (p[1] < this.minY) p[1] = this.minY;
    if (p[1] > this.maxY) p[1] = this.maxY;
    mat4.lookAt(this.view, p, t, [0, 1, 0]);
    mat4.perspective(this.proj, this.fov, aspect, 0.5, 9000);
    mat4.multiply(this.viewProj, this.proj, this.view);
    mat4.invert(this.invViewProj, this.viewProj);
  }

  // World-space ray through a point given in [0,1] screen coordinates.
  ray(u, v) {
    const nx = u * 2 - 1, ny = 1 - v * 2;
    const a = mat4.transformPoint([0, 0, 0], this.invViewProj, nx, ny, -1);
    const b = mat4.transformPoint([0, 0, 0], this.invViewProj, nx, ny, 1);
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(d[0], d[1], d[2]);
    return { o: a, d: [d[0] / l, d[1] / l, d[2] / l] };
  }
}
