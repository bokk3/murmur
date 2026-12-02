// WebGL2 renderer: instanced birds, procedural sky, water with planar
// reflections (stencil-masked mirrored pass), ground and instanced scenery.

import * as SH from './shaders.js';
import { buildBirdMesh, buildFishMesh, buildBoxGable, buildBlob } from './meshes.js';
import { MAX_BIRDS, INSTANCE_FLOATS, MAX_FOOD_PIECES } from './sim.js';

class Program {
  constructor(gl, vs, fs, name) {
    this.gl = gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        const lines = src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
        throw new Error(`[${name}] shader compile failed:\n${log}\n${lines}`);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[${name}] link failed: ${gl.getProgramInfoLog(p)}`);
    this.p = p;
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      this.u[info.name.replace(/\[0\]$/, '')] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
    }
  }
  use() { this.gl.useProgram(this.p); return this; }
  set(name, v) {
    const u = this.u[name];
    if (!u) return this;
    const gl = this.gl;
    switch (u.type) {
      case gl.FLOAT: gl.uniform1f(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
      default: gl.uniform1i(u.loc, v);
    }
    return this;
  }
  setAll(obj) { for (const k in obj) this.set(k, obj[k]); return this; }
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: true, stencil: true, depth: true, alpha: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.prog = {
      sky: new Program(gl, SH.skyVS, SH.skyFS, 'sky'),
      ground: new Program(gl, SH.planeVS, SH.groundFS, 'ground'),
      water: new Program(gl, SH.planeVS, SH.waterFS, 'water'),
      bird: new Program(gl, SH.birdVS, SH.birdFS, 'bird'),
      fish: new Program(gl, SH.fishVS, SH.fishFS, 'fish'),
      prop: new Program(gl, SH.propVS, SH.propFS, 'prop'),
    };

    this.emptyVao = gl.createVertexArray();

    // Plane quad (two triangles in [-1,1]^2).
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Birds: mesh buffer (rebuilt per species) + dynamic instance buffer.
    this.birdMesh = gl.createBuffer();
    this.birdInst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.birdInst);
    gl.bufferData(gl.ARRAY_BUFFER, (MAX_BIRDS + 8) * INSTANCE_FLOATS * 4, gl.DYNAMIC_DRAW);
    this.birdVao = gl.createVertexArray();
    gl.bindVertexArray(this.birdVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.birdMesh);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.birdInst);
    const S = INSTANCE_FLOATS * 4;
    [[2, 3, 0], [3, 3, 12], [4, 4, 24], [5, 2, 40]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, off);
      gl.vertexAttribDivisor(loc, 1);
    });
    this.birdVerts = 0;

    // Scenery: two meshes, each paired with instance sets.
    const box = buildBoxGable(), blob = buildBlob();
    this.boxMesh = { buf: this.staticBuffer(box), verts: box.length / 4 };
    this.blobMesh = { buf: this.staticBuffer(blob), verts: blob.length / 4 };
    this.houses = this.makeInstanceSet(this.boxMesh);
    this.blobs = this.makeInstanceSet(this.blobMesh);
    this.food = this.makeInstanceSet(this.boxMesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.food.inst);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_FOOD_PIECES * 48, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(null);
  }

  staticBuffer(data) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  makeInstanceSet(mesh) {
    const gl = this.gl;
    const vao = gl.createVertexArray(), inst = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    [[2, 3, 0], [3, 3, 12], [4, 2, 24], [5, 3, 32], [6, 1, 44]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 48, off);
      gl.vertexAttribDivisor(loc, 1);
    });
    gl.bindVertexArray(null);
    return { vao, inst, count: 0, verts: mesh.verts };
  }

  setScene(scene) {
    const gl = this.gl;
    this.scene = scene;
    for (const [set, data] of [[this.houses, scene.houses], [this.blobs, scene.blobs]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, set.inst);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength ? data : new Float32Array(12), gl.STATIC_DRAW);
      set.count = data.length / 12;
    }
  }

  // Load the creature mesh for a preset: a bird, or a fish for the sea realm.
  // Both use the same vertex and instance layout, only the program differs.
  setBird(preset) {
    const gl = this.gl, L = preset.look, c = preset.colors;
    const fish = preset.realm === 'sea';
    const mesh = fish ? buildFishMesh(L) : buildBirdMesh(L);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.birdMesh);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    this.birdVerts = mesh.data.length / 5;
    this.creature = fish ? this.prog.fish : this.prog.bird;
    this.birdUniforms = fish ? {
      uLen: L.len, uHeight: mesh.height, uEye: mesh.eye, uPattern: L.pattern, uSilver: L.silver,
      uCol: new Float32Array([...c.back, ...c.belly, ...c.fin, ...c.mark, ...c.eye]),
    } : {
      uRoot: mesh.root, uElbow: mesh.elbow, uDihedral: L.dihedral, uAltHead: c.altHead || c.head,
      uCol: new Float32Array([...c.body, ...c.belly, ...c.wing, ...c.tip, ...c.head, ...c.beak]),
    };
  }

  // Adaptive resolution: shrink the drawing buffer when frames run long,
  // grow it back when there's headroom.
  adapt(frameMs) {
    this.ftAvg = this.ftAvg === undefined ? frameMs : this.ftAvg * 0.95 + frameMs * 0.05;
    const now = performance.now();
    if (now - (this.lastAdapt || 0) < 1500) return;
    const maxR = Math.min(window.devicePixelRatio || 1, 2), minR = Math.max(0.5, maxR * 0.5);
    if (this.ftAvg > 22 && this.pixelRatio > minR) {
      this.pixelRatio = Math.max(minR, this.pixelRatio - 0.15);
      this.lastAdapt = now;
      this.noGrowUntil = now + 12000; // hysteresis: don't bounce straight back
    } else if (this.ftAvg < 18 && this.pixelRatio < maxR && now > (this.noGrowUntil || 0)) {
      this.pixelRatio = Math.min(maxR, this.pixelRatio + 0.1);
      this.lastAdapt = now + 2000;
    }
  }

  resize() {
    const c = this.canvas, dpr = this.pixelRatio;
    const w = Math.max(1, Math.floor(c.clientWidth * dpr)), h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return w / h;
  }

  drawSet(set) {
    if (!set.count) return;
    const gl = this.gl;
    gl.bindVertexArray(set.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, set.verts, set.count);
  }

  render(f) {
    const gl = this.gl, sc = this.scene, L = f.light, cam = f.cam;
    const el = L.el, az = L.az;
    const common = {
      uViewProj: cam.viewProj, uInvViewProj: cam.invViewProj, uCamPos: cam.pos,
      uSunDir: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)],
      uSunCol: L.sun, uZenith: L.zenith, uHorizon: L.horizon, uGround: L.ground,
      uTime: f.time, uFog: L.fog * sc.fogMul, uCloud: L.cloud || 0,uCloudsOn: f.clouds ? 1 : 0, uWind: f.wind,
      uWindowGlow: L.glow || 0, uWaterY: sc.waterY, uScene: sc.id, uLakeR: sc.lakeR, uHalfW: sc.halfW,
      uUnder: sc.under ? 1 : 0, uRays: L.rays || 0, uCaust: L.caust || 0, uExposure: L.exposure ?? 1,
    };
    const plane = {
      uCenter: [Math.round(cam.target[0] / 100) * 100, Math.round(cam.target[2] / 100) * 100], uSize: 7000,
    };

    // upload dynamic instances
    gl.bindBuffer(gl.ARRAY_BUFFER, this.birdInst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.birds, 0, f.birdCount * INSTANCE_FLOATS);
    this.food.count = f.foodCount;
    if (f.foodCount) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.food.inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.food, 0, f.foodCount * 12);
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.stencilMask(0xff);
    gl.clearColor(0, 0, 0, 1);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    // sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.prog.sky.use().setAll(common);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    const drawBirds = (mirror) => {
      if (!f.birdCount) return;
      this.creature.use().setAll(common).setAll(this.birdUniforms).set('uMirror', mirror);
      gl.bindVertexArray(this.birdVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.birdVerts, f.birdCount);
    };
    const drawProps = (mirror) => {
      this.prog.prop.use().setAll(common).set('uMirror', mirror);
      this.drawSet(this.houses);
      this.drawSet(this.blobs);
      if (!mirror) this.drawSet(this.food);
    };

    if (sc.water) {
      const water = this.prog.water;
      // pass 0: reflected sky, and mark visible water in the stencil
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.ALWAYS, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      water.use().setAll(common).setAll(plane).set('uY', sc.waterY).set('uPass', 0)
        .set('uWaveAmp', sc.waveAmp).set('uWaterCol', sc.waterCol);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // mirrored scene, only where water is visible
      if (f.reflections) {
        gl.stencilFunc(gl.EQUAL, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        gl.depthMask(true);
        drawProps(1);
        drawBirds(1);
      }
      gl.disable(gl.STENCIL_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      // pass 1: water body over the reflection, alpha = 1 - fresnel
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      water.use().set('uPass', 1);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
    }

    gl.depthMask(true);
    if (sc.ground) {
      this.prog.ground.use().setAll(common).setAll(plane).set('uY', 0);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    drawProps(0);
    drawBirds(0);
    gl.bindVertexArray(null);
  }
}
