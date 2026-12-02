// GLSL ES 3.00 shaders.

const H = `#version 300 es
precision highp float;
precision highp int;
`;

// Shared lighting / sky / fog code for every fragment shader.
const COMMON = `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uFog;
uniform float uCloud;
uniform float uCloudsOn;
uniform vec2 uWind;
uniform float uUnder;    // 1 underwater
uniform float uWaterY;   // water level; underwater scenes: the surface overhead
uniform float uRays;
uniform float uCaust;
uniform float uExposure; // overall brightness, from the lighting panel

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p + vec2(3.1, 1.7); a *= 0.5; }
  return s;
}
// ---- underwater
// Colour of the water column in direction d, with light shafts. The shafts
// are parallel in the world, so on screen they radiate from the sun's
// direction: noise on the angle around the sun axis.
vec3 waterBase(vec3 d) {
  float h = d.y;
  vec3 col = mix(uGround, uHorizon, smoothstep(-0.8, 0.1, h));
  col = mix(col, uZenith, smoothstep(0.05, 1.0, h) * 0.7);
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (0.16 * pow(sd, 3.0) + 0.28 * pow(sd, 16.0)) * smoothstep(-0.4, 0.6, h);
  if (uCloudsOn > 0.5) {
    vec3 a = normalize(cross(uSunDir, vec3(0.0, 0.0, 1.0)));
    vec3 b = cross(uSunDir, a);
    vec2 pr = vec2(dot(d, a), dot(d, b));
    float pl = length(pr);
    vec2 q = pr / max(pl, 1e-4);
    float n = vnoise(q * 7.0 + vec2(uTime * 0.06, -uTime * 0.04)) * 0.65
            + vnoise(q * 19.0 + vec2(-uTime * 0.09, 2.0)) * 0.35;
    // stronger rays also means more of them
    float thr = 0.5 - 0.07 * clamp(uRays - 0.8, 0.0, 2.5);
    float shaft = smoothstep(thr, thr + 0.37, n);
    float w = (0.2 + 0.8 * max(dot(d, uSunDir), 0.0)) * smoothstep(0.0, 0.3, pl) * smoothstep(-0.7, 0.2, h);
    col += (uSunCol * 0.6 + uZenith * 0.4) * shaft * w * uRays * 0.55;
  }
  return col;
}
// Ridged value noise: bright lines where the noise crosses 0.5, which looks
// like the net of light that waves focus onto the bottom.
float caustic(vec2 p) {
  float t = uTime;
  vec2 q = p * 0.35;
  vec2 w = vec2(vnoise(q * 0.5 + t * 0.10), vnoise(q * 0.5 + vec2(5.2, 1.3) - t * 0.08)) * 2.0;
  float a = vnoise(q + w + t * 0.25);
  float b = vnoise(q * 1.43 - w + vec2(3.7, 8.1) - t * 0.21);
  return pow(1.0 - abs(a * 2.0 - 1.0), 10.0) + pow(1.0 - abs(b * 2.0 - 1.0), 10.0);
}
// Looking up from below: the bright Snell's window straight overhead, the
// rippled mirror of the surface outside it.
vec3 underSky(vec3 d) {
  vec3 col = waterBase(d);
  if (d.y > 0.0) {
    float t = (uWaterY - uCamPos.y) / max(d.y, 0.02);
    vec2 sp = uCamPos.xz + d.xz * t;
    float rip = vnoise(sp * 0.11 + vec2(uTime * 0.25, uTime * 0.13)) * 0.6 + vnoise(sp * 0.37 - vec2(uTime * 0.3, 0.0)) * 0.4;
    float win = smoothstep(0.6, 0.74, d.y);
    vec3 surf = mix(uHorizon * 1.1, uZenith * 1.3 + 0.06, win) * (0.7 + 0.6 * rip);
    float sd = max(dot(d, uSunDir), 0.0);
    surf += uSunCol * (pow(sd, 40.0) * 1.2 + pow(sd, 500.0) * 4.0) * win;
    col = mix(col, surf, exp(-t * uFog * 0.7) * smoothstep(0.0, 0.15, d.y));
  }
  return col;
}

vec3 skyBase(vec3 d) {
  if (uUnder > 0.5) return waterBase(d);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uGround, smoothstep(0.0, -0.3, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (0.20 * pow(sd, 6.0) + 0.5 * pow(sd, 48.0));
  col += uSunCol * 0.22 * pow(sd, 2.0) * exp(-abs(h) * 6.0);
  return col;
}
vec3 skyColor(vec3 d, float clouds) {
  if (uUnder > 0.5) return underSky(d);
  vec3 col = skyBase(d);
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * smoothstep(0.99955, 0.9999, sd) * 3.0;
  if (clouds > 0.5 && uCloudsOn > 0.5 && d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.1) * 0.8 + uWind * uTime * 0.0035;
    float c = fbm(uv);
    float cov = smoothstep(1.0 - uCloud, 1.25 - uCloud, c);
    float thick = smoothstep(0.45, 0.85, c);
    vec3 lit = mix(uHorizon * 1.05 + 0.04, uSunCol * 1.15, pow(sd, 3.0) * 0.8);
    vec3 dark = mix(uZenith, uHorizon, 0.45) * 0.82;
    vec3 cc = mix(lit, dark, thick * 0.7);
    col = mix(col, cc, cov * smoothstep(0.0, 0.18, d.y) * 0.92);
  }
  return col;
}
vec3 applyFog(vec3 col, vec3 wp) {
  vec3 v = wp - uCamPos;
  float d = length(v);
  vec3 dir = v / max(d, 1e-3);
  float f = 1.0 - exp(-d * uFog);
  if (uUnder > 0.5) {
    // water absorbs red first, so things deeper down turn blue-green
    col *= exp(-max(uWaterY - wp.y, 0.0) * vec3(0.028, 0.009, 0.005));
    return mix(col, waterBase(dir), f) * uExposure;
  }
  vec3 fc = skyBase(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.3 + 0.02, dir.z)));
  return mix(col, fc, f) * uExposure;
}
`;

// ---------------------------------------------------------------- sky

export const skyVS = H + `
out vec2 vNdc;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vNdc = p;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const skyFS = H + COMMON + `
uniform mat4 uInvViewProj;
in vec2 vNdc;
out vec4 outColor;
void main() {
  vec4 p = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize(p.xyz / p.w - uCamPos);
  vec3 c = skyColor(d, 1.0) * uExposure;
  c += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- ground & water planes

export const planeVS = H + `
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj;
uniform vec2 uCenter;
uniform float uSize;
uniform float uY;
out vec3 vWorld;
void main() {
  vec3 w = vec3(uCenter.x + aPos.x * uSize, uY, uCenter.y + aPos.y * uSize);
  vWorld = w;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const groundFS = H + COMMON + `
uniform float uScene;
uniform float uLakeR;
uniform float uHalfW;
in vec3 vWorld;
out vec4 outColor;

vec3 fields(vec2 p, float scale, float green) {
  vec2 warp = vec2(fbm(p * 0.003), fbm(p * 0.003 + 5.2)) - 0.5;
  vec2 q = p / scale + warp * 1.5;
  vec2 id = floor(q), f = fract(q);
  float h = hash12(id);
  vec3 c;
  if (h < 0.3) c = vec3(0.29, 0.40, 0.17);
  else if (h < 0.5) c = vec3(0.40, 0.50, 0.22);
  else if (h < 0.5 + 0.17 * (1.0 - green)) c = vec3(0.68, 0.58, 0.33);
  else if (h < 0.75) c = vec3(0.24, 0.35, 0.15);
  else if (h < 0.75 + 0.15 * (1.0 - green)) c = vec3(0.45, 0.34, 0.23);
  else c = vec3(0.34, 0.44, 0.20);
  float dist = length(vWorld - uCamPos);
  float fur = hash12(id + 7.0) > 0.5 ? f.x : f.y;
  c *= 1.0 + 0.07 * sin(fur * scale * 1.3) * clamp(1.0 - dist / 350.0, 0.0, 1.0);
  float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  c = mix(vec3(0.13, 0.19, 0.09), c, smoothstep(0.0, 0.025, e));
  c *= 0.82 + 0.36 * vnoise(p * 0.08);
  return c;
}

// Late-summer farmland: stubble with combine swaths and straw windrows,
// standing wheat, fresh ploughing, pasture and maize, with dark hedge lines.
vec3 harvest(vec2 p, float dist) {
  vec2 warp = vec2(fbm(p * 0.003), fbm(p * 0.003 + 5.2)) - 0.5;
  vec2 q = p / 95.0 + warp * 1.3;
  vec2 id = floor(q), f = fract(q);
  float h = hash12(id);
  float row = (hash12(id + 7.0) > 0.5 ? f.x : f.y) * 95.0;
  float near = clamp(1.0 - dist / 450.0, 0.0, 1.0);
  vec3 c;
  if (h < 0.42) {
    c = vec3(0.80, 0.68, 0.42) * (1.0 + 0.07 * sin(row * 6.2832 / 6.0) * near);
    c = mix(c, vec3(0.93, 0.84, 0.56), smoothstep(0.86, 0.97, fract(row / 6.0)) * 0.7 * near);
  } else if (h < 0.58) {
    c = vec3(0.86, 0.69, 0.33) * (0.88 + 0.24 * vnoise(p * 0.12));
  } else if (h < 0.70) {
    c = vec3(0.40, 0.29, 0.21) * (1.0 + 0.14 * sin(row * 6.2832 / 1.3) * near);
  } else if (h < 0.86) {
    c = vec3(0.32, 0.43, 0.19);
  } else {
    c = vec3(0.23, 0.35, 0.14) * (1.0 + 0.1 * sin(row * 6.2832 / 0.75) * near);
  }
  float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  c = mix(vec3(0.12, 0.17, 0.08), c, smoothstep(0.0, 0.02, e));
  return c * (0.86 + 0.28 * vnoise(p * 0.05));
}

void main() {
  vec2 p = vWorld.xz;
  if (uScene < 1.5 && length(p) < uLakeR) discard;
  if (uScene > 3.5 && abs(p.y) < uHalfW) discard;
  vec3 c;
  float dist = length(vWorld - uCamPos);
  if (uScene > 6.5) {
    c = harvest(p, dist);
  } else if (uScene > 4.5) {
    // sand with ripples, rubble around the reef, and caustics
    float near = clamp(1.0 - dist / 60.0, 0.0, 1.0);
    float rip = sin(dot(p, vec2(0.8, 0.6)) * 2.4 + vnoise(p * 0.25) * 6.0);
    c = vec3(0.78, 0.72, 0.58) * (0.9 + 0.07 * rip * near) * (0.78 + 0.32 * fbm(p * 0.05));
    if (uScene > 5.5) c = mix(c, vec3(0.50, 0.48, 0.42) * (0.8 + 0.4 * vnoise(p * 1.7)), smoothstep(0.55, 0.75, fbm(p * 0.07 + 3.0)) * 0.7);
    float cs = caustic(p) * uCaust * clamp(1.0 - dist / 90.0, 0.0, 1.0);
    vec3 amb = mix(uHorizon, uZenith, 0.5) * 0.7;
    c *= amb + uSunCol * max(uSunDir.y, 0.0) * (0.75 + cs * 1.4);
    outColor = vec4(applyFog(c, vWorld), 1.0);
    return;
  } else if (uScene < 1.5) {
    c = mix(vec3(0.09, 0.11, 0.06), vec3(0.19, 0.18, 0.10), fbm(p * 0.01));
  } else if (uScene < 2.5) {
    c = fields(p, 85.0, 0.0);
  } else if (uScene < 3.5) {
    c = fields(p, 55.0, 1.0);
    c *= 0.9 + 0.2 * vnoise(p * 0.9) * clamp(1.0 - dist / 120.0, 0.0, 1.0);
  } else {
    vec2 b = p * vec2(4.0, 8.0);
    b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;
    vec2 fb = fract(b);
    float near = clamp(1.0 - dist / 120.0, 0.0, 1.0);
    float mortar = smoothstep(0.0, 0.09, min(min(fb.x, 1.0 - fb.x), min(fb.y, 1.0 - fb.y)));
    c = vec3(0.42, 0.36, 0.32) * (1.0 + (0.25 * hash12(floor(b)) - 0.12) * near);
    c *= mix(0.92, mix(0.72, 1.0, mortar), near);
    c = mix(vec3(0.56, 0.54, 0.50), c, step(uHalfW + 0.9, abs(p.y))); // kerb stones
  }
  float diff = max(uSunDir.y, 0.0);
  vec3 amb = mix(uHorizon, uZenith, 0.6) * 0.6;
  c *= amb + uSunCol * diff * 0.95;
  outColor = vec4(applyFog(c, vWorld), 1.0);
}`;

// Water is drawn twice: pass 0 writes the reflection (sky + mirrored scene
// goes on top of it through the stencil), pass 1 blends the water body over
// it with alpha = 1 - fresnel.
export const waterFS = H + COMMON + `
uniform float uScene;
uniform float uLakeR;
uniform float uHalfW;
uniform float uPass;
uniform float uWaveAmp;
uniform vec3 uWaterCol;
in vec3 vWorld;
out vec4 outColor;
void main() {
  vec2 p = vWorld.xz;
  if (uScene < 1.5) { if (length(p) > uLakeR) discard; }
  else if (abs(p.y) > uHalfW) discard;
  float t = uTime;
  vec2 g = vec2(0.0);
  g += vec2(0.8, 0.6)    * 0.050 * cos(dot(p, vec2(0.8, 0.6)) * 0.55 + t * 1.1);
  g += vec2(-0.6, 0.8)   * 0.040 * cos(dot(p, vec2(-0.6, 0.8)) * 0.9 + t * 1.4);
  g += vec2(0.2, -0.98)  * 0.030 * cos(dot(p, vec2(0.2, -0.98)) * 1.7 + t * 1.9);
  g += vec2(-0.9, -0.44) * 0.022 * cos(dot(p, vec2(-0.9, -0.44)) * 2.9 + t * 2.6);
  vec2 q = p * 0.9 + vec2(t * 0.35, -t * 0.22);
  float e = 0.25, h0 = vnoise(q);
  g += vec2(vnoise(q + vec2(e, 0.0)) - h0, vnoise(q + vec2(0.0, e)) - h0) / e * 0.06;
  float dist = length(vWorld - uCamPos);
  g *= uWaveAmp / (1.0 + dist * 0.006);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(vWorld - uCamPos);
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
  F = clamp(F * 1.25 + 0.06, 0.0, 1.0);
  if (uPass < 0.5) {
    vec3 refl = skyColor(r, 1.0);
    refl += uSunCol * pow(max(dot(r, uSunDir), 0.0), 350.0) * 5.0;
    outColor = vec4(applyFog(refl, vWorld), 1.0);
  } else {
    vec3 amb = mix(uHorizon, uZenith, 0.5);
    vec3 body = uWaterCol * (amb * 0.9 + uSunCol * max(uSunDir.y, 0.0) * 0.6);
    outColor = vec4(applyFog(body, vWorld), 1.0 - F);
  }
}`;

// ---------------------------------------------------------------- birds

export const birdVS = H + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aPart;   // x: part id, y: wingtip / tail factor
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec3 iFwd;
layout(location = 4) in vec4 iMisc;   // bank, flap phase, flap amplitude, wing fold
layout(location = 5) in vec2 iMisc2;  // scale, tint
uniform mat4 uViewProj;
uniform float uRoot;
uniform float uElbow;
uniform vec2 uDihedral;
uniform float uMirror;
uniform float uWaterY;
out vec3 vView;
out vec2 vPart;
out float vLocalY;
flat out float vTint;

vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

void main() {
  vec3 p = aPos;
  float part = aPart.x;
  float bank = iMisc.x, ph = iMisc.y, amp = iMisc.z, fold = iMisc.w;
  if (part > 0.5 && part < 2.5) {
    float side = p.x < 0.0 ? -1.0 : 1.0;
    float ax = abs(p.x);
    float rel = ax - uRoot;
    float fk = 1.0 - fold;
    float shrink = 1.0 - 0.82 * fold;
    ax = uRoot + rel * shrink;            // tuck the wing in...
    p.z -= rel * 0.55 * fold;             // ...and sweep it back along the body
    p.y += rel * 0.10 * fold;
    float a1 = (amp * sin(ph) + uDihedral.x) * fk;
    float a2 = (amp * 0.75 * sin(ph - 0.9) + uDihedral.y) * fk;   // outer wing lags the inner
    float elb = uRoot + (uElbow - uRoot) * shrink;
    if (part < 1.5) {
      vec2 r = rot(vec2(ax - uRoot, p.y), a1);
      ax = uRoot + r.x; p.y = r.y;
    } else {
      vec2 e = rot(vec2(elb - uRoot, 0.0), a1);
      vec2 r = rot(vec2(ax - elb, p.y), a1 + a2);
      ax = uRoot + e.x + r.x; p.y = e.y + r.y;
    }
    p.z += 0.08 * (ax - uRoot) * cos(ph) * amp * fk;
    p.x = side * ax;
  }
  p.y -= 0.15 * uElbow * amp * sin(ph + 0.5);
  vec3 f = normalize(iFwd);
  vec3 r = cross(f, vec3(0.0, 1.0, 0.0));
  float rl = length(r);
  r = rl < 1e-4 ? vec3(1.0, 0.0, 0.0) : r / rl;
  vec3 u = cross(r, f);
  float cb = cos(bank), sb = sin(bank);
  vec3 r2 = r * cb - u * sb;
  vec3 u2 = r * sb + u * cb;
  vec3 w = iPos + iMisc2.x * (p.x * r2 + p.y * u2 + p.z * f);
  if (uMirror > 0.5) w.y = 2.0 * uWaterY - w.y;
  vView = w;
  vPart = aPart;
  vLocalY = aPos.y;
  vTint = iMisc2.y;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const birdFS = H + COMMON + `
uniform vec3 uCol[6];   // body, belly, wing, wingtip, head, beak
uniform vec3 uAltHead;  // head colour of the second species in a mixed flock
uniform float uMirror;
in vec3 vView;
in vec2 vPart;
in float vLocalY;
flat in float vTint;
out vec4 outColor;
void main() {
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  vec3 toCam = normalize(uCamPos - vView);
  if (dot(n, toCam) < 0.0) n = -n;
  if (uMirror > 0.5) n.y = -n.y;
  float part = vPart.x;
  vec3 c;
  if (part < 0.5) c = mix(uCol[1], uCol[0], smoothstep(-0.004, 0.006, vLocalY));
  else if (part < 2.5) c = mix(uCol[2], uCol[3], smoothstep(0.5, 0.8, vPart.y));
  else if (part < 3.5) c = mix(uCol[0], uCol[3], vPart.y);
  else if (part < 4.5) c = vTint > 1.5 ? uAltHead : uCol[4];
  else c = uCol[5];
  if (vTint < 0.0) c = c * 0.25 + vec3(0.20, 0.15, 0.10);   // the hawk
  else c *= 0.86 + 0.28 * fract(vTint);
  float ndl = dot(n, uSunDir);
  float diff = max(ndl, 0.0);
  vec3 amb = mix(uGround * 0.7, mix(uHorizon, uZenith, 0.5), 0.5 + 0.5 * n.y) * 0.65;
  float wing = (part > 0.5 && part < 2.5) ? 1.0 : 0.0;
  float trans = wing * pow(max(dot(-toCam, uSunDir), 0.0), 4.0) * 0.35;   // sun through the feathers
  float rim = pow(1.0 - max(dot(n, toCam), 0.0), 4.0);
  vec3 col = c * (amb + uSunCol * (diff * 0.95 + trans)) + uSunCol * rim * 0.06;
  outColor = vec4(applyFog(col, vView), 1.0);
}`;

// ---------------------------------------------------------------- scenery (houses, trees, quay walls, bread)

export const propVS = H + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aRoof;
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec3 iSize;
layout(location = 4) in vec2 iRY;     // roof height, yaw
layout(location = 5) in vec3 iCol;
layout(location = 6) in float iKind;
uniform mat4 uViewProj;
uniform float uMirror;
uniform float uWaterY;
out vec3 vView;
out vec3 vLocal;
flat out vec3 vSize;
flat out vec3 vCol;
flat out float vKind;
flat out float vSeed;
void main() {
  vec3 l = vec3(aPos.x * iSize.x, aPos.y * iSize.y + aRoof * iRY.x, aPos.z * iSize.z);
  float c = cos(iRY.y), s = sin(iRY.y);
  vec3 w = iPos + vec3(c * l.x + s * l.z, l.y, -s * l.x + c * l.z);
  if (uMirror > 0.5) w.y = 2.0 * uWaterY - w.y;
  vView = w;
  vLocal = l;
  vSize = iSize;
  vCol = iCol;
  vKind = iKind;
  vSeed = fract(dot(iPos, vec3(0.1371, 0.0, 0.7313)));
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const propFS = H + COMMON + `
uniform float uMirror;
uniform float uWindowGlow;
in vec3 vView;
in vec3 vLocal;
flat in vec3 vSize;
flat in vec3 vCol;
flat in float vKind;
flat in float vSeed;
out vec4 outColor;
void main() {
  vec3 nW = normalize(cross(dFdx(vView), dFdy(vView)));
  vec3 toCam = normalize(uCamPos - vView);
  if (dot(nW, toCam) < 0.0) nW = -nW;
  if (uMirror > 0.5) nW.y = -nW.y;
  vec3 an = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal))));
  vec3 col = vCol;
  vec3 emis = vec3(0.0);
  int kind = int(vKind + 0.5);
  bool top = an.y > 0.35;
  float dist = length(vView - uCamPos);
  if (kind == 1) {                       // house
    if (top) {
      col = vec3(0.20, 0.18, 0.18) * (0.85 + 0.15 * step(0.5, fract(vLocal.y * 2.5)));
    } else if (vLocal.y < vSize.y - 0.7 && vLocal.y > 0.4) {
      bool sideX = an.x > an.z;
      float u = sideX ? vLocal.z : vLocal.x;
      float w = sideX ? vSize.z : vSize.x;
      float floorH = 3.1;
      float fl = floor(vLocal.y / floorH), fy = fract(vLocal.y / floorH);
      float nw = max(1.0, floor(w / 2.4));
      float cu = (u / w + 0.5) * nw, fx = fract(cu);
      float inWin = step(0.22, fx) * step(fx, 0.78) * step(0.24, fy) * step(fy, 0.86);
      float inGlass = step(0.28, fx) * step(fx, 0.72) * step(0.30, fy) * step(fy, 0.80);
      float lod = clamp(1.0 - dist / 500.0, 0.0, 1.0);
      vec3 sky = skyBase(reflect(-toCam, nW));
      vec3 glass = vec3(0.05, 0.06, 0.08) + sky * 0.35;
      float lit = step(0.62, hash12(vec2(floor(cu), fl) + vSeed * 31.0));
      col = mix(col, vec3(0.92, 0.90, 0.86), inWin * lod);
      col = mix(col, glass, inGlass * lod);
      emis = uWindowGlow * lit * inGlass * vec3(1.0, 0.72, 0.38) * 0.9;
    } else if (vLocal.y >= vSize.y - 0.7 && vLocal.y <= vSize.y) {
      col = mix(col, vec3(0.90, 0.88, 0.84), 0.75);   // white cornice
    }
  } else if (kind == 2) {                // brick / stone
    float u = an.x > an.z ? vLocal.z : vLocal.x;
    vec2 b = vec2(u * 2.2, vLocal.y * 5.0);
    b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;
    vec2 fb = fract(b);
    float near = clamp(1.0 - dist / 150.0, 0.0, 1.0);
    col *= 1.0 + (0.22 * hash12(floor(b)) - 0.1) * near;
    col *= mix(1.0, mix(0.75, 1.0, smoothstep(0.0, 0.08, min(fb.x, fb.y))), near);
    if (top) col = vec3(0.50, 0.48, 0.45);
  } else if (kind == 4) {                // foliage
    float nz = vnoise(vView.xz * 0.35 + vView.y * 0.5 + vSeed * 17.0);
    col *= 0.68 + 0.6 * nz;
  } else if (kind == 6) {                // coral: knobbly, with polyp dimples up close
    float nz = vnoise(vView.xz * 2.3 + vView.y * 1.9 + vSeed * 13.0);
    float pol = vnoise(vView.xz * 11.0 + vView.y * 9.0);
    col *= 0.72 + 0.45 * nz;
    col *= mix(1.0, 0.8 + 0.3 * smoothstep(0.3, 0.7, pol), clamp(1.0 - dist / 25.0, 0.0, 1.0));
  } else if (kind == 7) {                // rock
    col *= 0.7 + 0.5 * fbm(vView.xz * 0.6 + vView.y * 0.8 + vSeed * 9.0);
    if (top) col = mix(col, vec3(0.38, 0.42, 0.30), 0.35);   // a film of algae on top
  } else if (kind == 5) {                // houseboat
    if (top) col = vec3(0.30, 0.27, 0.24);
    else if (vLocal.y > vSize.y * 0.45) col = mix(col, vec3(0.92, 0.9, 0.86), 0.7);
  }
  float diff = max(dot(nW, uSunDir), 0.0);
  vec3 amb = mix(uGround * 0.6, mix(uHorizon, uZenith, 0.6), 0.5 + 0.5 * nW.y) * 0.55;
  if (uUnder > 0.5) diff *= 1.0 + 1.4 * caustic(vView.xz + vView.y * 0.3) * uCaust * max(nW.y, 0.0) * clamp(1.0 - dist / 70.0, 0.0, 1.0);
  vec3 c = col * (amb + uSunCol * diff * 0.85) + emis;
  outColor = vec4(applyFog(c, vView), 1.0);
}`;

// ---------------------------------------------------------------- fish
// Shares the bird's vertex and instance layout. Per instance:
//   iMisc = roll, tail-beat phase, amplitude (fraction of body length), bend

export const fishVS = H + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aPart;   // x: part id, y: fin flex
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec3 iFwd;
layout(location = 4) in vec4 iMisc;
layout(location = 5) in vec2 iMisc2;  // scale, tint
uniform mat4 uViewProj;
uniform float uLen;
out vec3 vView;
out vec3 vLocal;
out vec2 vPart;
flat out float vTint;
void main() {
  vec3 p = aPos;
  float roll = iMisc.x, ph = iMisc.y, amp = iMisc.z, bend = iMisc.w;
  float u = 0.5 - p.z / uLen;             // 0 at the snout, 1 at the tail
  // travelling wave that grows towards the tail (carangiform swimming)
  float env = 0.1 + 0.9 * u * u;
  p.x += amp * uLen * env * sin(ph - u * 5.5);
  // turning: the body curls into a C, head and tail towards the turn
  p.x += bend * uLen * 0.45 * (u - 0.4) * (u - 0.4);
  if (aPart.x > 2.5) p.y += aPart.y * uLen * 0.025 * sin(ph * 1.3 + 1.0);   // pectoral fins scull
  vec3 f = normalize(iFwd);
  vec3 r = cross(f, vec3(0.0, 1.0, 0.0));
  float rl = length(r);
  r = rl < 1e-4 ? vec3(1.0, 0.0, 0.0) : r / rl;
  vec3 up = cross(r, f);
  float cb = cos(roll), sb = sin(roll);
  vec3 r2 = r * cb - up * sb;
  vec3 u2 = r * sb + up * cb;
  vec3 w = iPos + iMisc2.x * (p.x * r2 + p.y * u2 + p.z * f);
  vView = w;
  vLocal = aPos;
  vPart = aPart;
  vTint = iMisc2.y;
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const fishFS = H + COMMON + `
uniform vec3 uCol[5];   // back, belly, fins, markings, eye
uniform float uLen;
uniform float uHeight;
uniform vec3 uEye;      // z, y, radius
uniform float uPattern;
uniform float uSilver;
in vec3 vView;
in vec3 vLocal;
in vec2 vPart;
flat in float vTint;
out vec4 outColor;
void main() {
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  vec3 toCam = normalize(uCamPos - vView);
  if (dot(n, toCam) < 0.0) n = -n;
  float u = 0.5 - vLocal.z / uLen;
  float yN = vLocal.y / uHeight;          // about -1 at the belly, 1 at the back
  float part = vPart.x;
  bool body = part < 0.5;
  int pat = int(uPattern + 0.5);
  // countershading: dark back, pale belly
  vec3 c = mix(uCol[1], uCol[0], smoothstep(-0.15, 0.45, yN));
  if (!body) c = mix(uCol[2], uCol[0], 0.25 * (1.0 - vPart.y));
  else if (pat == 1) {                    // mackerel: wavy tiger bars on the back
    float bars = sin(u * 46.0 + sin(yN * 6.0 + u * 18.0) * 1.8);
    c = mix(c, uCol[3], smoothstep(0.15, 0.4, yN) * smoothstep(0.1, 0.6, bars) * step(0.12, u));
  } else if (pat == 2) {                  // barracuda: dark chevrons on the upper flank
    float b = fract(u * 11.0 - yN * 0.9);
    c = mix(c, uCol[3], step(0.0, yN) * smoothstep(0.55, 0.7, b) * (1.0 - smoothstep(0.85, 1.0, b)) * step(0.2, u) * step(u, 0.9) * 0.75);
  } else if (pat == 3) {                  // anthias: lilac stripe from the eye down to the fin
    float d = abs(yN - (0.15 - (u - 0.05) * 3.2));
    c = mix(c, uCol[3], (1.0 - smoothstep(0.06, 0.16, d)) * step(u, 0.3));
  } else if (pat == 4) {                  // sardine: a row of dark spots behind the gill
    float s = 1.0 - smoothstep(0.16, 0.3, length(vec2(fract(u * 22.0) - 0.5, (yN - 0.32) * 2.2)));
    c = mix(c, uCol[3], s * step(0.17, u) * step(u, 0.55) * 0.85);
  }
  float eye = 1.0 - smoothstep(uEye.z * 0.75, uEye.z, length(vec2(vLocal.z - uEye.x, vLocal.y - uEye.y)));
  if (body) c = mix(c, uCol[4], eye);
  float silver = uSilver * (body ? 1.0 : 0.25);
  if (vTint < 0.0) {                      // the predator: tuna blue over silver
    c = mix(vec3(0.70, 0.74, 0.78), vec3(0.05, 0.09, 0.20), smoothstep(-0.2, 0.35, yN));
    if (!body) c = vec3(0.07, 0.09, 0.15);
    silver = body ? 0.45 : 0.0;
  } else c *= 0.88 + 0.24 * vTint;
  float dist = length(vView - uCamPos);
  float diff = max(dot(n, uSunDir), 0.0);
  diff *= 0.8 + 1.0 * caustic(vView.xz * 1.6) * uCaust * max(n.y, 0.0) * clamp(1.0 - dist / 40.0, 0.0, 1.0);
  vec3 amb = mix(uHorizon * 0.9, mix(uHorizon, uZenith, 0.7) * 1.2, 0.5 + 0.5 * n.y);
  vec3 lit = c * (amb + uSunCol * diff * 1.3);
  // silvery flanks are near-vertical mirrors: they show the water around
  // them, and flash when a turn catches the bright surface
  vec3 rd = reflect(-toCam, n);
  vec3 env = waterBase(rd) * 1.1 + uZenith * (0.32 + smoothstep(0.2, 0.9, rd.y) * 1.3) + uSunCol * pow(max(dot(rd, uSunDir), 0.0), 12.0) * 1.5;
  float flank = 1.0 - abs(n.y) * 0.6;
  float fres = 0.4 + 0.6 * pow(1.0 - max(dot(n, toCam), 0.0), 2.0);
  vec3 col = mix(lit, env * mix(vec3(1.0), c, 0.3) * 1.1, clamp(silver * flank * (0.5 + 0.5 * fres) * (1.0 - eye), 0.0, 1.0));
  outColor = vec4(applyFog(col, vView), 1.0);
}`;
