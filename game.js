'use strict';
// Neon Rush — a tiny WebGL night-city racer. No dependencies, no build step.

// ---------- constants ----------
const VW = 960, VH = 540;
const P = 80, W = 24, HALF = W / 2;          // block pitch, road width
const GRID_N = 7;                             // road lines at 0..7 * P
const LAPS = 3;
const CAR_R = 1.6;
const CP_R = 18;
const START = { x: 0, z: 3.5 * P };
const CPS = [[0, 0], [4, 0], [4, 2], [7, 2], [7, 6], [5, 6], [5, 4], [2, 4], [2, 7], [0, 7]]
  .map(([i, j]) => ({ x: i * P, z: j * P })).concat([START]);
const NCP = CPS.length;                       // last checkpoint is the finish line
const SEG_LEN = CPS.map((c, i) => { const p = CPS[(i + NCP - 1) % NCP]; return Math.hypot(c.x - p.x, c.z - p.z); });
const BEST_KEY = 'neon-rush.best', MUTE_KEY = 'neon-rush.muted';
const STEP = 1 / 120;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function mulberry32(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------- canvases ----------
const glc = document.getElementById('gl');
const hud = document.getElementById('hud');
const DPR = Math.min(2, window.devicePixelRatio || 1);
glc.width = hud.width = VW * DPR;
glc.height = hud.height = VH * DPR;
const ctx = hud.getContext('2d');
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
const gl = glc.getContext('webgl', { antialias: true });
if (!gl) {
  ctx.fillStyle = '#fff'; ctx.font = '20px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('이 브라우저는 WebGL을 지원하지 않습니다.', VW / 2, VH / 2);
  throw new Error('WebGL unavailable');
}

// ---------- shaders ----------
// kind: 0 lit, 1 building (procedural windows), 2 road (procedural markings), 3 emissive
const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol; attribute float aKind;
uniform mat4 uVP; uniform mat4 uModel;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vK;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vN = (uModel * vec4(aNor, 0.0)).xyz; vC = aCol; vK = aKind;
  gl_Position = uVP * w;
}`;
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vK;
uniform vec3 uCam; uniform vec3 uFog; uniform vec3 uLight;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
vec3 roadMark(vec3 c, float m, float along) {
  if (abs(m) < 0.2 && fract(along / 8.0) < 0.5) return vec3(0.95, 0.72, 0.18);
  if (abs(abs(m) - ${(HALF - 0.8).toFixed(1)}) < 0.13) return vec3(0.55);
  return c;
}
void main() {
  vec3 n = normalize(vN);
  vec3 c = vC * (0.45 + 0.55 * max(dot(n, uLight), 0.0));
  if (vK > 0.5 && vK < 1.5) {
    if (abs(n.y) < 0.5 && vW.y > 1.5) {
      float u = abs(n.x) > 0.5 ? vW.z : vW.x;
      vec2 g = vec2(fract(u / 3.0), fract(vW.y / 3.5));
      float win = step(0.22, g.x) * step(g.x, 0.78) * step(0.28, g.y) * step(g.y, 0.78);
      float h = hash(vec3(floor(u / 3.0), floor(vW.y / 3.5), floor(vC.b * 997.0)));
      vec3 wc = h > 0.93 ? vec3(0.4, 0.9, 1.0) : vec3(1.0, 0.82, 0.5);
      c = mix(c, wc * (0.5 + 0.5 * h), win * step(0.5, h));
    }
  } else if (vK > 1.5 && vK < 2.5) {
    float mx = mod(vW.x + ${(P / 2).toFixed(1)}, ${P.toFixed(1)}) - ${(P / 2).toFixed(1)};
    float mz = mod(vW.z + ${(P / 2).toFixed(1)}, ${P.toFixed(1)}) - ${(P / 2).toFixed(1)};
    bool ox = abs(mx) < ${HALF.toFixed(1)};
    bool oz = abs(mz) < ${HALF.toFixed(1)};
    c = vC;
    if (ox && !oz) c = roadMark(c, mx, vW.z);
    if (oz && !ox) c = roadMark(c, mz, vW.x);
  } else if (vK > 2.5) {
    c = vC;
  }
  float d = length(vW - uCam);
  float f = clamp(1.0 - exp(-d * 0.0042), 0.0, 1.0);
  gl_FragColor = vec4(mix(c, uFog, f), 1.0);
}`;
function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const A_POS = gl.getAttribLocation(prog, 'aPos'), A_NOR = gl.getAttribLocation(prog, 'aNor');
const A_COL = gl.getAttribLocation(prog, 'aCol'), A_KIND = gl.getAttribLocation(prog, 'aKind');
[A_POS, A_NOR, A_COL, A_KIND].forEach(a => gl.enableVertexAttribArray(a));
const U_VP = gl.getUniformLocation(prog, 'uVP'), U_MODEL = gl.getUniformLocation(prog, 'uModel');
const U_CAM = gl.getUniformLocation(prog, 'uCam'), U_FOG = gl.getUniformLocation(prog, 'uFog');
const U_LIGHT = gl.getUniformLocation(prog, 'uLight');

// ---------- geometry writers (10 floats per vertex: pos, normal, color, kind) ----------
function vtx(w, x, y, z, nx, ny, nz, c, k) {
  const a = w.a, n = w.n;
  a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = nx; a[n + 4] = ny; a[n + 5] = nz;
  a[n + 6] = c[0]; a[n + 7] = c[1]; a[n + 8] = c[2]; a[n + 9] = k;
  w.n = n + 10;
}
function face(w, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, c, k) {
  vtx(w, ax, ay, az, nx, ny, nz, c, k); vtx(w, bx, by, bz, nx, ny, nz, c, k); vtx(w, cx, cy, cz, nx, ny, nz, c, k);
  vtx(w, ax, ay, az, nx, ny, nz, c, k); vtx(w, cx, cy, cz, nx, ny, nz, c, k); vtx(w, dx, dy, dz, nx, ny, nz, c, k);
}
// Bottom face is skipped: nothing is ever seen from below.
function box(w, x0, y0, z0, x1, y1, z1, c, k) {
  face(w, x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0, c, k);
  face(w, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, c, k);
  face(w, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, c, k);
  face(w, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, c, k);
  face(w, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, c, k);
}

const C_ROAD = [0.06, 0.06, 0.08], C_WALK = [0.17, 0.17, 0.21], C_GRASS = [0.06, 0.2, 0.1];
const C_TRUNK = [0.2, 0.13, 0.08], C_LEAF = [0.08, 0.3, 0.14], C_DARK = [0.05, 0.05, 0.07];
const C_WHITE = [0.95, 0.95, 0.95], C_RED = [1, 0.12, 0.15], C_HEAD = [1, 1, 0.88];
const PALETTE = [[0.12, 0.13, 0.2], [0.17, 0.15, 0.23], [0.11, 0.17, 0.21], [0.19, 0.19, 0.22], [0.14, 0.12, 0.16]];
const NEON = [[1, 0.2, 0.7], [0.2, 0.9, 1], [0.7, 0.3, 1], [1, 0.6, 0.15], [0.3, 1, 0.5]];
const FOG = [0.035, 0.03, 0.09];
const LIGHT = (() => { const l = Math.hypot(0.4, 0.8, 0.3); return [0.4 / l, 0.8 / l, 0.3 / l]; })();

// ---------- city ----------
const BLOCKS = [];
function tower(w, rnd, x0, z0, x1, z1, h) {
  const base = PALETTE[(rnd() * PALETTE.length) | 0], s = 0.85 + rnd() * 0.3;
  box(w, x0, 0.25, z0, x1, h, z1, [base[0] * s, base[1] * s, base[2] * s], 1);
  if (rnd() < 0.35) box(w, x0 - 0.2, h - 0.6, z0 - 0.2, x1 + 0.2, h - 0.15, z1 + 0.2, NEON[(rnd() * NEON.length) | 0], 3);
  if (h > 35 && rnd() < 0.5) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    box(w, cx - 0.3, h, cz - 0.3, cx + 0.3, h + 7, cz + 0.3, C_DARK, 0);
    box(w, cx - 0.5, h + 7, cz - 0.5, cx + 0.5, h + 7.8, cz + 0.5, C_RED, 3);
  }
}
function park(w, rnd, x0, z0, x1, z1) {
  box(w, x0 + 2, 0.25, z0 + 2, x1 - 2, 0.4, z1 - 2, C_GRASS, 0);
  for (let t = 0; t < 7; t++) {
    const x = x0 + 6 + rnd() * (x1 - x0 - 12), z = z0 + 6 + rnd() * (z1 - z0 - 12), s = 1.6 + rnd() * 1.4;
    box(w, x - 0.3, 0.4, z - 0.3, x + 0.3, 2.6, z + 0.3, C_TRUNK, 0);
    box(w, x - s, 2.2, z - s, x + s, 2.2 + s * 2, z + s, C_LEAF, 0);
  }
}
function buildCity() {
  const w = { a: [], n: 0 };
  box(w, -3 * P, -1, -3 * P, 10 * P, 0, 10 * P, C_ROAD, 2);
  const rnd = mulberry32(20261129);
  for (let i = -1; i <= GRID_N; i++) {
    for (let j = -1; j <= GRID_N; j++) {
      const x0 = i * P + HALF, x1 = (i + 1) * P - HALF, z0 = j * P + HALF, z1 = (j + 1) * P - HALF;
      BLOCKS.push({ x0, z0, x1, z1 });
      box(w, x0, 0, z0, x1, 0.25, z1, C_WALK, 0);
      const r = rnd();
      if (r < 0.1) park(w, rnd, x0, z0, x1, z1);
      else if (r < 0.3) tower(w, rnd, x0 + 4, z0 + 4, x1 - 4, z1 - 4, 30 + rnd() * 55);
      else {
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        const lots = [[x0 + 2, z0 + 2, mx - 1, mz - 1], [mx + 1, z0 + 2, x1 - 2, mz - 1],
                      [x0 + 2, mz + 1, mx - 1, z1 - 2], [mx + 1, mz + 1, x1 - 2, z1 - 2]];
        for (const [a, b, c, d] of lots) {
          const ins = rnd() * 3;
          tower(w, rnd, a + ins, b + ins, c - ins, d - ins, 6 + rnd() * rnd() * 42);
        }
      }
    }
  }
  // start/finish gantry and checkered line
  const sz = START.z;
  box(w, -HALF - 2, 0, sz - 0.5, -HALF - 0.8, 9, sz + 0.5, C_DARK, 0);
  box(w, HALF + 0.8, 0, sz - 0.5, HALF + 2, 9, sz + 0.5, C_DARK, 0);
  box(w, -HALF - 2, 7.6, sz - 0.3, HALF + 2, 9, sz + 0.3, NEON[0], 3);
  for (let c = 0; c < 16; c++) {
    for (let r = 0; r < 2; r++) {
      const x = -HALF + c * 1.5, z = sz - 1.5 + r * 1.5;
      box(w, x, 0, z, x + 1.5, 0.02, z + 1.5, (c + r) % 2 ? C_WHITE : C_DARK, 3);
    }
  }
  return new Float32Array(w.a);
}

// Car faces local +z; model rotation by heading h maps it to (sin h, cos h).
function buildCar(col) {
  const w = { a: [], n: 0 };
  const glass = [0.08, 0.12, 0.2], wing = [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7];
  box(w, -1.5, 0.02, -2.5, 1.5, 0.04, 2.5, [col[0] * 0.35, col[1] * 0.35, col[2] * 0.35], 3); // underglow
  box(w, -1, 0.35, -2.1, 1, 0.9, 2.1, col, 0);
  box(w, -0.85, 0.9, -1.0, 0.85, 1.45, 0.8, glass, 0);
  for (const sx of [-1, 1]) {
    for (const wz of [-1.35, 1.35]) {
      const xa = sx > 0 ? 0.85 : -1.15;
      box(w, xa, 0, wz - 0.38, xa + 0.3, 0.7, wz + 0.38, C_DARK, 0);
    }
    const hx = sx > 0 ? 0.4 : -0.85;
    box(w, hx, 0.6, 2.08, hx + 0.45, 0.78, 2.14, C_HEAD, 3);
    const tx = sx > 0 ? 0.35 : -0.9;
    box(w, tx, 0.62, -2.14, tx + 0.55, 0.8, -2.08, C_RED, 3);
    const px = sx > 0 ? 0.6 : -0.7;
    box(w, px, 0.9, -1.95, px + 0.1, 1.15, -1.8, C_DARK, 0);
  }
  box(w, -1, 1.15, -2.1, 1, 1.22, -1.65, wing, 0);
  return new Float32Array(w.a);
}

// ---------- GL buffers ----------
function makeBuf(data, usage) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  return b;
}
const cityData = buildCity();
const cityBuf = makeBuf(cityData, gl.STATIC_DRAW), cityCount = cityData.length / 10;
const MAX_DYN_V = 24000;
const dyn = { a: new Float32Array(MAX_DYN_V * 10), n: 0 };
const dynBuf = makeBuf(dyn.a.byteLength, gl.DYNAMIC_DRAW);

// ---------- matrices (column-major, written into preallocated arrays) ----------
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const mProj = new Float32Array(16), mView = new Float32Array(16), mVP = new Float32Array(16);
function perspective(o, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  o.fill(0);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
}
function lookAt(o, ex, ey, ez, tx, ty, tz) {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xz = -zx;                     // up(0,1,0) x z
  l = Math.hypot(xx, xz); xx /= l; xz /= l;
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = 0; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * ex + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1;
}
function mul(o, a, b) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}
function setModel(o, x, z, h) {
  const c = Math.cos(h), s = Math.sin(h);
  o[0] = c; o[1] = 0; o[2] = -s; o[3] = 0;
  o[4] = 0; o[5] = 1; o[6] = 0; o[7] = 0;
  o[8] = s; o[9] = 0; o[10] = c; o[11] = 0;
  o[12] = x; o[13] = 0; o[14] = z; o[15] = 1;
}

// ---------- cars ----------
const GRID_SLOTS = [[-5, 8], [5, 8], [-5, 20], [5, 20]];
const CAR_DEFS = [
  { name: 'YOU', col: [0.1, 0.85, 1], ai: false, skill: 1, lane: 0, slot: 3 },
  { name: 'VIPER', col: [1, 0.2, 0.65], ai: true, skill: 0.97, lane: -3.5, slot: 0 },
  { name: 'BOLT', col: [0.55, 1, 0.2], ai: true, skill: 0.94, lane: 0, slot: 1 },
  { name: 'BLAZE', col: [1, 0.55, 0.1], ai: true, skill: 0.9, lane: 3.5, slot: 2 },
];
const cars = CAR_DEFS.map(d => {
  const data = buildCar(d.col);
  return Object.assign({}, d, {
    buf: makeBuf(data, gl.STATIC_DRAW), count: data.length / 10, model: new Float32Array(16),
    inp: { throttle: false, brake: false, steer: 0, drift: false, boost: false },
    sk: new Float32Array(4), skOn: false,
  });
});
const player = cars[0];

function resetCar(c) {
  const [sx, sz] = GRID_SLOTS[c.slot];
  c.x = START.x + sx; c.z = START.z + sz; c.h = Math.PI;
  c.vx = 0; c.vz = 0; c.vf = 0; c.slip = 0; c.steer = 0;
  c.drifting = false; c.driftT = 0; c.gauge = c.ai ? 0 : 0.25; c.boosting = false; c.miniT = 0;
  c.cp = 0; c.lap = 0; c.lapStart = 0; c.bestLap = null; c.done = false; c.finishT = null;
  c.stuckT = 0; c.skOn = false;
}
const isBoosted = c => c.boosting || c.miniT > 0;

function stepCar(c, inp, dt) {
  const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx;
  let vf = c.vx * fx + c.vz * fz, vl = c.vx * rx + c.vz * rz;

  if (!c.drifting && inp.drift && Math.abs(inp.steer) > 0.3 && vf > 14) { c.drifting = true; c.driftT = 0; }
  else if (c.drifting && (!inp.drift || vf < 8)) {
    if (c.driftT > 0.7) { c.miniT = Math.min(1.1, 0.3 + c.driftT * 0.3); if (c === player) sfxMini(); }
    c.drifting = false;
  }
  if (c.drifting) {
    c.driftT += dt;
    c.gauge = Math.min(1, c.gauge + dt * 0.22 * Math.min(1, Math.abs(vl) / 8));
  }
  c.boosting = inp.boost && c.gauge > 0.01;
  if (c.boosting) c.gauge = Math.max(0, c.gauge - dt * 0.4);
  if (c.miniT > 0) c.miniT -= dt;
  const boosted = isBoosted(c);
  const top = (boosted ? 74 : 52) * c.skill;

  if (inp.throttle) { if (vf < top) vf += (boosted ? 48 : 28) * dt * Math.max(0.15, 1 - Math.max(0, vf) / top); }
  else if (!inp.brake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (3 + Math.abs(vf) * 0.03) * dt);
  if (vf > top) vf -= Math.min(vf - top, ((vf - top) * 1.2 + 4) * dt);
  if (inp.brake) { if (vf > 0.5) vf -= 42 * dt; else vf = Math.max(-15, vf - 16 * dt); }
  if (c.drifting) vf -= 2.5 * dt;

  c.steer += (inp.steer - c.steer) * Math.min(1, dt * 12);
  const sp = Math.abs(vf);
  const turn = c.drifting ? 3.1 : 2.4 - 0.9 * Math.min(1, sp / 60);
  c.h -= c.steer * turn * Math.min(1, sp / 7) * Math.sign(vf) * dt;

  // Velocity stays in the old frame; the heading change shows up as slip next step and is
  // bled off by grip. Most of the bled lateral speed goes back into forward speed.
  const k = c.drifting ? 3.2 : 10;
  const nl = vl * Math.exp(-k * dt);
  vf += Math.abs(vl - nl) * (c.drifting ? 0.5 : 0.8) * (vf >= 0 ? 1 : -1);
  vl = nl;
  c.vx = vf * fx + vl * rx; c.vz = vf * fz + vl * rz;
  c.x += c.vx * dt; c.z += c.vz * dt;
  c.vf = vf; c.slip = vl;
  collideBlocks(c);
}

function collideBlocks(c) {
  let hit = 0;
  for (const b of BLOCKS) {
    if (c.x < b.x0 - CAR_R || c.x > b.x1 + CAR_R || c.z < b.z0 - CAR_R || c.z > b.z1 + CAR_R) continue;
    const cx = clamp(c.x, b.x0, b.x1), cz = clamp(c.z, b.z0, b.z1);
    const dx = c.x - cx, dz = c.z - cz, d = Math.hypot(dx, dz);
    let nx, nz, pen;
    if (d > 1e-6) {
      if (d >= CAR_R) continue;
      nx = dx / d; nz = dz / d; pen = CAR_R - d;
    } else {
      const l = c.x - b.x0, r = b.x1 - c.x, t = c.z - b.z0, bt = b.z1 - c.z, m = Math.min(l, r, t, bt);
      if (m === l) { nx = -1; nz = 0; } else if (m === r) { nx = 1; nz = 0; } else if (m === t) { nx = 0; nz = -1; } else { nx = 0; nz = 1; }
      pen = m + CAR_R;
    }
    c.x += nx * pen; c.z += nz * pen;
    const vn = c.vx * nx + c.vz * nz;
    if (vn < 0) {
      c.vx -= 1.3 * vn * nx; c.vz -= 1.3 * vn * nz;
      const fr = 1 - Math.min(0.5, -vn * 0.03);
      c.vx *= fr; c.vz *= fr;
      hit = Math.max(hit, -vn);
    }
  }
  const lo = -HALF + CAR_R, hi = GRID_N * P + HALF - CAR_R;
  if (c.x < lo) { c.x = lo; if (c.vx < 0) { hit = Math.max(hit, -c.vx); c.vx *= -0.3; } }
  if (c.x > hi) { c.x = hi; if (c.vx > 0) { hit = Math.max(hit, c.vx); c.vx *= -0.3; } }
  if (c.z < lo) { c.z = lo; if (c.vz < 0) { hit = Math.max(hit, -c.vz); c.vz *= -0.3; } }
  if (c.z > hi) { c.z = hi; if (c.vz > 0) { hit = Math.max(hit, c.vz); c.vz *= -0.3; } }
  if (hit > 6) {
    c.drifting = false;
    if (c === player) { shake = Math.min(1, hit / 30); sfxCrash(hit); }
    for (let i = 0; i < 10; i++) {
      spawn(c.x, 0.6, c.z, (Math.random() - 0.5) * 14, 3 + Math.random() * 5, (Math.random() - 0.5) * 14, 0.4, 0.12, SPARK, 1);
    }
  }
}

function collideCars() {
  const D = CAR_R * 1.8;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= D || d < 1e-6) continue;
      const nx = dx / d, nz = dz / d, push = (D - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) {
        const j2 = rel * 0.9;
        a.vx += j2 * nx; a.vz += j2 * nz; b.vx -= j2 * nx; b.vz -= j2 * nz;
      }
    }
  }
}

function progress(c) {
  const t = CPS[c.cp];
  return c.lap * NCP + c.cp + clamp(1 - Math.hypot(c.x - t.x, c.z - t.z) / SEG_LEN[c.cp], 0, 1);
}
function checkpoints(c) {
  const t = CPS[c.cp];
  if (Math.hypot(c.x - t.x, c.z - t.z) >= CP_R) return;
  c.cp++;
  if (c.cp < NCP) { if (c === player && state === 'race') sfxCheckpoint(); return; }
  c.cp = 0; c.lap++;
  const lt = raceT - c.lapStart;
  c.lapStart = raceT;
  if (c.bestLap === null || lt < c.bestLap) c.bestLap = lt;
  if (c.lap >= LAPS && !c.done) {
    c.done = true; c.finishT = raceT; finishers.push(c);
    if (c === player) finishRace();
  } else if (c === player && state === 'race') {
    showMsg(c.lap === LAPS - 1 ? 'FINAL LAP' : `LAP ${c.lap + 1}`);
    sfxLap();
  }
}
function respawn(c) {
  const prev = CPS[(c.cp + NCP - 1) % NCP], nx = CPS[c.cp];
  const dx = nx.x - prev.x, dz = nx.z - prev.z, l = Math.hypot(dx, dz);
  c.x = prev.x + dx / l * 6; c.z = prev.z + dz / l * 6; c.h = Math.atan2(dx, dz);
  c.vx = c.vz = c.vf = 0; c.steer = 0; c.drifting = false; c.skOn = false; c.stuckT = 0;
}

function aiDrive(c) {
  const inp = c.inp, t = CPS[c.cp], n = CPS[(c.cp + 1) % NCP];
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  const v = c.vf;
  const dT = Math.hypot(t.x - c.x, t.z - c.z);
  const corner = c.cp < NCP - 1;
  const turnIn = 6 + v * 0.3;
  const aim = corner && dT < turnIn ? n : t;
  const ax = aim.x - c.x, az = aim.z - c.z, dl = Math.hypot(ax, az) || 1;
  const dx = ax - az / dl * c.lane, dz = az + ax / dl * c.lane;
  const a = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
  inp.steer = clamp(a * 2.2, -1, 1);
  const vc = 24 * c.skill;
  let target = 52 * c.skill;
  if (corner && dT < (v * v - vc * vc) / 76 + turnIn + 4) target = vc;
  if (Math.abs(a) > 0.5) target = Math.min(target, vc);
  inp.throttle = v < target; inp.brake = v > target + 2;
  inp.drift = false; inp.boost = false;
}
function readPlayer() {
  const k = player.inp;
  k.throttle = keys.has('KeyW') || keys.has('ArrowUp');
  k.brake = keys.has('KeyS') || keys.has('ArrowDown');
  k.steer = ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0);
  k.drift = keys.has('Space');
  k.boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
}

// ---------- particles & skid marks (fixed pools, no per-frame allocation) ----------
const MAXP = 500;
const parts = Array.from({ length: MAXP }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0, col: null, grav: 0 }));
let pIdx = 0;
const SMOKE = [0.3, 0.3, 0.36], FLAME_A = [1, 0.55, 0.12], FLAME_B = [0.3, 0.9, 1], SPARK = [1, 0.85, 0.3];
function spawn(x, y, z, vx, vy, vz, life, size, col, grav) {
  const p = parts[pIdx]; pIdx = (pIdx + 1) % MAXP;
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.size = size; p.col = col; p.grav = grav || 0;
}
const MAX_SKID = 800;
const skids = new Float32Array(MAX_SKID * 4);
let skidHead = 0, skidCount = 0;
function addSkid(x0, z0, x1, z1) {
  const i = skidHead * 4;
  skids[i] = x0; skids[i + 1] = z0; skids[i + 2] = x1; skids[i + 3] = z1;
  skidHead = (skidHead + 1) % MAX_SKID; skidCount = Math.min(MAX_SKID, skidCount + 1);
}
function carEffects(c) {
  const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx;
  const bx = c.x - fx * 1.35, bz = c.z - fz * 1.35;
  if (c.drifting) {
    const lx = bx - rx * 0.95, lz = bz - rz * 0.95, qx = bx + rx * 0.95, qz = bz + rz * 0.95;
    if (c.skOn) { addSkid(c.sk[0], c.sk[1], lx, lz); addSkid(c.sk[2], c.sk[3], qx, qz); }
    c.sk[0] = lx; c.sk[1] = lz; c.sk[2] = qx; c.sk[3] = qz; c.skOn = true;
    if ((c.smokeTick = !c.smokeTick)) {
      spawn(lx, 0.25, lz, (Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 0.45, 0.28, SMOKE);
      spawn(qx, 0.25, qz, (Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 0.45, 0.28, SMOKE);
    }
  } else c.skOn = false;
  if (isBoosted(c)) {
    const ex = c.x - fx * 2.3, ez = c.z - fz * 2.3;
    for (let i = 0; i < 2; i++) {
      spawn(ex + (Math.random() - 0.5) * 0.8, 0.55, ez + (Math.random() - 0.5) * 0.8,
        c.vx * 0.6 - fx * 8, 0, c.vz * 0.6 - fz * 8, 0.18, 0.32, c.boosting ? FLAME_A : FLAME_B);
    }
  }
}
function updateParticles(dt) {
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.vy -= p.grav * 18 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
}

// ---------- game state ----------
let state = 'title', prevState = 'race', stateT = 0, raceT = 0, cd = 0;
let msg = '', msgT = 0, shake = 0, finishPlace = 0, newRecord = false;
const finishers = [];
const cam = { x: 0, y: 30, z: 0, tx: 0, ty: 0, tz: 0, fov: 62 };
let best = null;
try { best = JSON.parse(localStorage.getItem(BEST_KEY)); } catch (e) { best = null; }

function showMsg(t) { msg = t; msgT = 1.6; }
function startRace() {
  cars.forEach(resetCar);
  finishers.length = 0;
  parts.forEach(p => { p.life = 0; });
  skidCount = 0; skidHead = 0;
  raceT = 0; cd = 3; state = 'countdown'; stateT = 0; newRecord = false;
  followCam(0, true);
  tone(440, 0.15, 'square', 0.08);
}
function finishRace() {
  finishPlace = finishers.indexOf(player) + 1;
  state = 'finish'; stateT = 0;
  const total = player.finishT;
  const rec = best || {};
  newRecord = rec.total == null || total < rec.total;
  best = {
    total: newRecord ? total : rec.total,
    lap: rec.lap == null || player.bestLap < rec.lap ? player.bestLap : rec.lap,
  };
  try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* storage unavailable */ }
  tone(523, 0.18, 'square', 0.1); setTimeout(() => tone(659, 0.18, 'square', 0.1), 160); setTimeout(() => tone(784, 0.35, 'square', 0.1), 320);
}
function toTitle() { state = 'title'; stateT = 0; cars.forEach(resetCar); }
function pause() { prevState = state; state = 'paused'; keys.clear(); }
function resume() { state = prevState; }
function livePosition() {
  if (player.done) return finishPlace;
  const pp = progress(player);
  let pos = 1;
  for (const c of cars) if (c !== player && (c.done || progress(c) > pp)) pos++;
  return pos;
}

// ---------- update ----------
function followCam(dt, snap) {
  const c = player, fx = Math.sin(c.h), fz = Math.cos(c.h);
  const k = snap ? 1 : 1 - Math.exp(-dt * 7);
  cam.x += (c.x - fx * 10 - cam.x) * k;
  cam.y += (4.2 - cam.y) * k;
  cam.z += (c.z - fz * 10 - cam.z) * k;
  cam.tx = c.x + fx * 8; cam.ty = 1.4; cam.tz = c.z + fz * 8;
  const fovT = 62 + Math.max(0, c.vf) * 0.12 + (isBoosted(c) ? 10 : 0);
  cam.fov = snap ? fovT : cam.fov + (fovT - cam.fov) * Math.min(1, dt * 4);
}
function update(dt) {
  stateT += dt;
  if (msgT > 0) msgT -= dt;
  shake = Math.max(0, shake - dt * 2.5);
  if (state === 'paused') return;
  if (state === 'title') {
    const a = stateT * 0.07, cx = 3.5 * P, cz = 3.5 * P;
    cam.x = cx + Math.cos(a) * 330; cam.z = cz + Math.sin(a) * 330; cam.y = 110;
    cam.tx = cx; cam.ty = 0; cam.tz = cz; cam.fov = 60;
    return;
  }
  if (state === 'countdown') {
    const before = Math.ceil(cd);
    cd -= dt;
    if (cd <= 0) { state = 'race'; showMsg('GO!'); tone(880, 0.35, 'square', 0.1); }
    else if (Math.ceil(cd) !== before) tone(440, 0.15, 'square', 0.08);
    followCam(dt, false);
    return;
  }
  raceT += dt;
  if (state === 'race') readPlayer(); else aiDrive(player);
  for (const c of cars) {
    if (!c.ai) continue;
    aiDrive(c);
    c.stuckT = Math.abs(c.vf) < 2 ? c.stuckT + dt : 0;
    if (c.stuckT > 2.5) respawn(c);
  }
  const n = Math.ceil(dt / STEP), h = dt / n;
  for (let s = 0; s < n; s++) {
    for (const c of cars) stepCar(c, c.inp, h);
    collideCars();
    for (const c of cars) checkpoints(c);
  }
  for (const c of cars) carEffects(c);
  updateParticles(dt);
  followCam(dt, false);
}

// ---------- render ----------
function bindAttribs() {
  gl.vertexAttribPointer(A_POS, 3, gl.FLOAT, false, 40, 0);
  gl.vertexAttribPointer(A_NOR, 3, gl.FLOAT, false, 40, 12);
  gl.vertexAttribPointer(A_COL, 3, gl.FLOAT, false, 40, 24);
  gl.vertexAttribPointer(A_KIND, 1, gl.FLOAT, false, 40, 36);
}
function draw(buf, count, model) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  bindAttribs();
  gl.uniformMatrix4fv(U_MODEL, false, model);
  gl.drawArrays(gl.TRIANGLES, 0, count);
}
const tmpC = [0, 0, 0];
function buildDynamic() {
  dyn.n = 0;
  if (state !== 'title') {
    const t = CPS[player.cp], fin = player.cp === NCP - 1;
    const col = fin ? (player.lap === LAPS - 1 ? NEON[3] : NEON[4]) : NEON[1];
    if (!fin) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = t.x + sx * (HALF + 1), z = t.z + sz * (HALF + 1);
        box(dyn, x - 0.35, 0, z - 0.35, x + 0.35, 7, z + 0.35, col, 3);
      }
    }
    const y = 9 + Math.sin(stateT * 3) * 0.6;
    box(dyn, t.x - 0.8, y, t.z - 0.8, t.x + 0.8, y + 1.6, t.z + 0.8, col, 3);
  }
  for (let i = 0; i < skidCount; i++) {
    const o = i * 4, x0 = skids[o], z0 = skids[o + 1], x1 = skids[o + 2], z1 = skids[o + 3];
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
    if (l < 1e-4 || l > 5) continue;
    const px = -dz / l * 0.16, pz = dx / l * 0.16;
    face(dyn, x0 - px, 0.03, z0 - pz, x0 + px, 0.03, z0 + pz, x1 + px, 0.03, z1 + pz, x1 - px, 0.03, z1 - pz, 0, 1, 0, C_DARK, 3);
  }
  for (const p of parts) {
    if (p.life <= 0 || dyn.n > (MAX_DYN_V - 40) * 10) continue;
    const f = p.life / p.max;
    const s = p.col === SMOKE ? p.size * (1.5 - 0.5 * f) : p.size * f;
    const b = p.col === SMOKE ? 0.2 + 0.8 * f : 1;
    tmpC[0] = p.col[0] * b; tmpC[1] = p.col[1] * b; tmpC[2] = p.col[2] * b;
    box(dyn, p.x - s, p.y - s, p.z - s, p.x + s, p.y + s, p.z + s, tmpC, 3);
  }
}
function render() {
  gl.viewport(0, 0, glc.width, glc.height);
  gl.clearColor(FOG[0], FOG[1], FOG[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  const sx = (Math.random() - 0.5) * shake * 1.2, sy = (Math.random() - 0.5) * shake * 1.2;
  perspective(mProj, cam.fov * Math.PI / 180, VW / VH, 0.3, 900);
  lookAt(mView, cam.x + sx, cam.y + sy, cam.z, cam.tx, cam.ty, cam.tz);
  mul(mVP, mProj, mView);
  gl.uniformMatrix4fv(U_VP, false, mVP);
  gl.uniform3f(U_CAM, cam.x, cam.y, cam.z);
  gl.uniform3fv(U_FOG, FOG);
  gl.uniform3fv(U_LIGHT, LIGHT);
  draw(cityBuf, cityCount, IDENT);
  for (const c of cars) { setModel(c.model, c.x, c.z, c.h); draw(c.buf, c.count, c.model); }
  buildDynamic();
  if (dyn.n > 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dyn.a.subarray(0, dyn.n));
    draw(dynBuf, dyn.n / 10, IDENT);
  }
}

// ---------- HUD ----------
function fmt(t) {
  if (t == null) return '-:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}
function neon(text, x, y, size, color, align = 'center', blur = 14) {
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}
function text(t, x, y, size, color, align = 'left', weight = '') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.fillText(t, x, y);
}
function panel(x, y, w, h) { ctx.fillStyle = 'rgba(6, 6, 22, 0.6)'; ctx.fillRect(x, y, w, h); }
const css = c => `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`;

const MM_X = 16, MM_Y = VH - 166, MM_S = 150 / (GRID_N * P + P);
const mmx = x => MM_X + (x + P / 2) * MM_S, mmy = z => MM_Y + (z + P / 2) * MM_S;
function drawMinimap() {
  panel(MM_X - 6, MM_Y - 6, 162, 162);
  ctx.strokeStyle = 'rgba(120, 120, 170, 0.25)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= GRID_N; i++) {
    ctx.moveTo(mmx(i * P), mmy(0)); ctx.lineTo(mmx(i * P), mmy(GRID_N * P));
    ctx.moveTo(mmx(0), mmy(i * P)); ctx.lineTo(mmx(GRID_N * P), mmy(i * P));
  }
  ctx.stroke();
  ctx.strokeStyle = '#ff3fb4'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(mmx(START.x), mmy(START.z));
  for (const c of CPS) ctx.lineTo(mmx(c.x), mmy(c.z));
  ctx.stroke();
  const t = CPS[player.cp];
  ctx.strokeStyle = '#33e6ff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mmx(t.x), mmy(t.z), 6, 0, Math.PI * 2); ctx.stroke();
  for (let i = cars.length - 1; i >= 0; i--) {
    const c = cars[i];
    ctx.fillStyle = css(c.col);
    ctx.beginPath(); ctx.arc(mmx(c.x), mmy(c.z), c === player ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
  }
}
function drawArrow() {
  const c = player, t = CPS[c.cp];
  const fx = Math.sin(c.h), fz = Math.cos(c.h), dx = t.x - c.x, dz = t.z - c.z;
  const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
  ctx.save();
  ctx.translate(VW / 2, 42); ctx.rotate(ang);
  ctx.shadowColor = '#33e6ff'; ctx.shadowBlur = 12; ctx.fillStyle = '#33e6ff';
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawRaceHud() {
  const c = player;
  panel(14, 14, 200, 86);
  text('LAP', 26, 32, 13, '#9aa0c8', 'left', 'bold');
  text(`${Math.min(LAPS, c.lap + 1)}/${LAPS}`, 64, 32, 20, '#fff', 'left', 'bold');
  text('TIME', 26, 58, 13, '#9aa0c8', 'left', 'bold');
  text(fmt(state === 'countdown' ? 0 : (c.done ? c.finishT : raceT)), 72, 58, 18, '#fff', 'left', 'bold');
  text('BEST', 26, 82, 13, '#9aa0c8', 'left', 'bold');
  text(fmt(c.bestLap), 72, 82, 15, '#cfd3ff');

  const pos = livePosition();
  panel(VW - 134, 14, 120, 70);
  neon(`${pos}`, VW - 104, 49, 44, pos === 1 ? '#ffd23f' : '#fff');
  text(`/ ${cars.length}위`, VW - 80, 58, 16, '#9aa0c8');

  panel(VW - 230, VH - 104, 216, 90);
  neon(`${Math.round(Math.abs(c.vf) * 3.6)}`, VW - 92, VH - 72, 40, isBoosted(c) ? '#ffb13f' : '#fff', 'right', 8);
  text('km/h', VW - 86, VH - 66, 14, '#9aa0c8');
  text('BOOST', VW - 218, VH - 32, 12, '#9aa0c8', 'left', 'bold');
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(VW - 170, VH - 39, 146, 14);
  ctx.fillStyle = c.gauge > 0.2 ? '#ff7a2f' : '#8a4a2f';
  ctx.shadowColor = '#ff7a2f'; ctx.shadowBlur = c.boosting ? 14 : 0;
  ctx.fillRect(VW - 170, VH - 39, 146 * c.gauge, 14);
  ctx.shadowBlur = 0;

  drawMinimap();
  if (state !== 'finish') drawArrow();

  if (c.drifting) {
    const charged = c.driftT > 0.7;
    neon(charged ? 'DRIFT ▲' : 'DRIFT', VW / 2, VH - 70, 26, charged ? '#33e6ff' : '#ff3fb4');
  } else if (c.miniT > 0) neon('MINI TURBO!', VW / 2, VH - 70, 24, '#33e6ff');
  if (msgT > 0) neon(msg, VW / 2, VH * 0.32, 48, msg === 'FINAL LAP' ? '#ffb13f' : '#33e6ff', 'center', 20);
  if (state === 'countdown') neon(`${Math.ceil(cd)}`, VW / 2, VH * 0.36, 96, '#ff3fb4', 'center', 26);
}
function drawTitle() {
  ctx.fillStyle = 'rgba(3, 3, 12, 0.45)'; ctx.fillRect(0, 0, VW, VH);
  neon('NEON RUSH', VW / 2, 130, 86, '#ff3fb4', 'center', 30);
  text('밤의 도시를 질주하는 3D 레이싱 · 3랩 · 라이벌 3대', VW / 2, 192, 18, '#cfd3ff', 'center');
  const lines = [
    ['W / ↑', '가속'], ['S / ↓', '브레이크 · 후진'], ['A D / ← →', '조향'],
    ['Space', '드리프트 — 부스트 게이지 충전, 길게 하면 미니 터보'],
    ['Shift', '부스트'], ['R', '마지막 체크포인트로 복귀'], ['P / Esc', '일시정지 · M 소리'],
  ];
  panel(VW / 2 - 250, 226, 500, 196);
  lines.forEach(([k, v], i) => {
    text(k, VW / 2 - 230, 250 + i * 25, 15, '#33e6ff', 'left', 'bold');
    text(v, VW / 2 - 110, 250 + i * 25, 15, '#e6e8ff');
  });
  if (best && best.total != null) text(`최고 기록  ${fmt(best.total)}   ·   베스트 랩  ${fmt(best.lap)}`, VW / 2, 448, 16, '#ffd23f', 'center');
  if (Math.floor(stateT * 2) % 2 === 0) neon('Enter 또는 Space로 시작', VW / 2, 490, 24, '#fff', 'center', 10);
}
function drawFinish() {
  ctx.fillStyle = 'rgba(3, 3, 12, 0.55)'; ctx.fillRect(0, 0, VW, VH);
  neon('FINISH', VW / 2, 120, 72, '#33e6ff', 'center', 26);
  neon(`${finishPlace}위`, VW / 2, 205, 64, finishPlace === 1 ? '#ffd23f' : '#fff', 'center', 20);
  text(`총 기록  ${fmt(player.finishT)}`, VW / 2, 270, 22, '#fff', 'center', 'bold');
  text(`베스트 랩  ${fmt(player.bestLap)}`, VW / 2, 302, 18, '#cfd3ff', 'center');
  if (newRecord) neon('신기록!', VW / 2, 342, 26, '#ffd23f', 'center', 16);
  // Standings: finishers in order, then the rest by live progress.
  const rest = cars.filter(c => !c.done).sort((a, b) => progress(b) - progress(a));
  finishers.concat(rest).forEach((c, i) => {
    const y = 382 + i * 22;
    text(`${i + 1}. ${c.name}`, VW / 2 - 90, y, 15, css(c.col), 'left', 'bold');
    text(c.done ? fmt(c.finishT) : '주행 중', VW / 2 + 90, y, 15, '#cfd3ff', 'right');
  });
  text('Enter 다시 달리기 · Esc 타이틀', VW / 2, 488, 16, '#9aa0c8', 'center');
}
function drawHud() {
  ctx.clearRect(0, 0, VW, VH);
  if (state === 'title') { drawTitle(); return; }
  drawRaceHud();
  if (state === 'finish' && stateT > 1) drawFinish();
  if (state === 'paused') {
    ctx.fillStyle = 'rgba(3, 3, 12, 0.6)'; ctx.fillRect(0, 0, VW, VH);
    neon('PAUSED', VW / 2, VH / 2 - 20, 56, '#33e6ff', 'center', 20);
    text('P 또는 Esc로 계속', VW / 2, VH / 2 + 30, 18, '#cfd3ff', 'center');
  }
}

// ---------- audio ----------
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { muted = false; }
let actx = null, master = null, engOsc = null, engGain = null, sqGain = null;
function initAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(actx.destination);
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 40;
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(lp); lp.connect(engGain); engGain.connect(master); engOsc.start();
    const sq = actx.createOscillator(); sq.type = 'triangle'; sq.frequency.value = 620;
    sqGain = actx.createGain(); sqGain.gain.value = 0;
    sq.connect(sqGain); sqGain.connect(master); sq.start();
  } catch (e) { actx = null; }
}
function tone(freq, dur, type, vol, slide) {
  if (!actx || muted) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
const sfxCheckpoint = () => tone(990, 0.1, 'square', 0.06);
const sfxLap = () => { tone(660, 0.12, 'square', 0.08); setTimeout(() => tone(990, 0.2, 'square', 0.08), 110); };
const sfxMini = () => tone(300, 0.35, 'sawtooth', 0.08, 900);
const sfxCrash = v => tone(120, 0.25, 'sawtooth', Math.min(0.2, v * 0.006), 40);
function updateAudio() {
  if (!actx) return;
  const t = actx.currentTime, on = state === 'race' || state === 'finish' || state === 'countdown';
  const sp = Math.abs(player.vf || 0);
  engOsc.frequency.setTargetAtTime(38 + sp * 2.4 + (isBoosted(player) ? 25 : 0), t, 0.05);
  engGain.gain.setTargetAtTime(on ? 0.06 + Math.min(0.05, sp * 0.001) : 0, t, 0.1);
  sqGain.gain.setTargetAtTime(on && player.drifting ? 0.025 : 0, t, 0.05);
}
function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* storage unavailable */ }
  if (master) master.gain.value = muted ? 0 : 0.5;
}

// ---------- input ----------
const keys = new Set();
const NO_SCROLL = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => {
  if (NO_SCROLL.has(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  initAudio();
  if (e.code === 'KeyM') toggleMute();
  else if (state === 'title' && (e.code === 'Enter' || e.code === 'Space')) startRace();
  else if (state === 'finish' && stateT > 1 && e.code === 'Enter') startRace();
  else if (state === 'finish' && e.code === 'Escape') toTitle();
  else if ((state === 'race' || state === 'countdown') && (e.code === 'KeyP' || e.code === 'Escape')) pause();
  else if (state === 'paused' && (e.code === 'KeyP' || e.code === 'Escape')) resume();
  else if (state === 'race' && e.code === 'KeyR') respawn(player);
});
addEventListener('keyup', e => keys.delete(e.code));
hud.addEventListener('pointerdown', () => { initAudio(); if (state === 'title') startRace(); });
addEventListener('blur', () => { keys.clear(); if (state === 'race' || state === 'countdown') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'race' || state === 'countdown')) pause(); });

// ---------- main loop ----------
cars.forEach(resetCar);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  updateAudio();
  render();
  drawHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
