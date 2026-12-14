// Room Zero · building the bedroom.
// Emotions -> continuous room parameters (size, window, light, density, colour); the borrowed film still gives
// the layout (where the bed and the window are); the CC0 furniture library gives the objects.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EMO, rng } from './emotion.js';

/* ------------------------------------------------------------------ emotion anchors */
// colours are display (sRGB) values; light intensities are relative, the camera auto-exposes afterwards
const ANCHOR = {
  lonely:  { W: 4.4, D: 5.4, H: 3.05, win: 1.6, winH: 1.9, sill: 0.7, density: 0.15, sunElev: 6, sunAz: 28, sunI: 2.6, sunCol: [0.78, 0.84, 1.0], sky: [0.50, 0.60, 0.78], skyI: 1.6, amb: 0.22, lamp: 0.15, wall: [0.70, 0.72, 0.73], floor: [0.36, 0.34, 0.33], linen: [0.70, 0.73, 0.76], rug: [0.36, 0.40, 0.45], fog: 0.35, curtain: 0.18, wear: 0.25, breeze: 0.3 },
  warm:    { W: 3.8, D: 4.3, H: 2.75, win: 1.4, winH: 1.55, sill: 0.85, density: 0.85, sunElev: 18, sunAz: -32, sunI: 7.0, sunCol: [1.0, 0.78, 0.52], sky: [1.0, 0.86, 0.68], skyI: 2.2, amb: 0.35, lamp: 0.85, wall: [0.84, 0.74, 0.58], floor: [0.46, 0.29, 0.18], linen: [0.74, 0.46, 0.30], rug: [0.58, 0.24, 0.17], fog: 0.3, curtain: 0.5, wear: 0.1, breeze: 0.5 },
  sad:     { W: 4.0, D: 4.8, H: 2.9, win: 1.25, winH: 1.55, sill: 0.9, density: 0.5, sunElev: 35, sunAz: 0, sunI: 0.6, sunCol: [0.85, 0.88, 0.92], sky: [0.66, 0.69, 0.70], skyI: 2.0, amb: 0.3, lamp: 0.3, wall: [0.62, 0.65, 0.60], floor: [0.33, 0.31, 0.29], linen: [0.60, 0.62, 0.57], rug: [0.36, 0.37, 0.34], fog: 0.45, curtain: 0.45, wear: 0.8, breeze: 0.15 },
  oppress: { W: 3.0, D: 3.7, H: 2.35, win: 0.7, winH: 0.7, sill: 1.35, density: 1.0, sunElev: 30, sunAz: 15, sunI: 0.3, sunCol: [0.60, 0.65, 0.85], sky: [0.07, 0.08, 0.12], skyI: 0.6, amb: 0.06, lamp: 1.0, wall: [0.48, 0.45, 0.34], floor: [0.24, 0.20, 0.16], linen: [0.40, 0.33, 0.27], rug: [0.30, 0.22, 0.18], fog: 0.2, curtain: 0.85, wear: 0.9, breeze: 0.0 },
  joyful:  { W: 4.0, D: 4.4, H: 2.85, win: 1.8, winH: 1.7, sill: 0.7, density: 0.75, sunElev: 26, sunAz: -20, sunI: 7.5, sunCol: [1.0, 0.93, 0.75], sky: [0.62, 0.80, 1.0], skyI: 2.6, amb: 0.42, lamp: 0.4, wall: [0.96, 0.88, 0.70], floor: [0.62, 0.45, 0.30], linen: [0.95, 0.62, 0.55], rug: [0.30, 0.55, 0.75], fog: 0.25, curtain: 0.3, wear: 0.05, breeze: 0.7 },
  calm:    { W: 4.2, D: 4.6, H: 3.0, win: 1.9, winH: 1.9, sill: 0.6, density: 0.3, sunElev: 14, sunAz: 35, sunI: 3.8, sunCol: [1.0, 0.95, 0.88], sky: [0.86, 0.90, 0.95], skyI: 2.6, amb: 0.35, lamp: 0.0, wall: [0.90, 0.88, 0.84], floor: [0.62, 0.53, 0.42], linen: [0.93, 0.92, 0.89], rug: [0.74, 0.70, 0.62], fog: 0.35, curtain: 0.3, wear: 0.05, breeze: 0.8 },
};
const TIME = {
  night:   { sunElev: 32, sunI: 0.45, sunCol: [0.55, 0.62, 0.95], sky: [0.05, 0.06, 0.11], skyI: 0.8 },
  dusk:    { sunElev: 3, sunI: 4.5, sunCol: [1.0, 0.58, 0.38], sky: [0.95, 0.62, 0.50], skyI: 1.8 },
  morning: { sunElev: 9, sunI: 4.2, sunCol: [1.0, 0.90, 0.78], sky: [0.78, 0.85, 0.95], skyI: 2.2 },
  day:     { sunElev: 24, sunI: 6.5, sunCol: [1.0, 0.92, 0.80], sky: [0.82, 0.88, 0.95], skyI: 2.4 },
};
const lerp = (a, b, t) => a + (b - a) * t;

export const ANCHORS = ANCHOR;
// v11: pow = 1 when w is already a set of shares (the text model's q); 2.2 sharpens raw intensities as before
export function roomParams(w, cons, { pow = 2.2 } = {}) {
  const k = {}; let tot = 0;
  for (const [ax] of EMO) { k[ax] = Math.pow(Math.max(w[ax] || 0, 0.001), pow); tot += k[ax]; }
  for (const [ax] of EMO) k[ax] /= tot;
  const P = { mix: k };
  for (const key of Object.keys(ANCHOR.lonely)) {
    const v0 = ANCHOR.lonely[key];
    P[key] = Array.isArray(v0) ? v0.map((_, i) => EMO.reduce((s, [ax]) => s + k[ax] * ANCHOR[ax][key][i], 0))
                               : EMO.reduce((s, [ax]) => s + k[ax] * ANCHOR[ax][key], 0);
  }
  constrain(P, cons);
  P.dominant = Object.entries(k).sort((a, b) => b[1] - a[1])[0][0];
  return P;
}
// what the text says outright (night, rain, no window, the lamp) overrides whatever was chosen; v11: the search
// applies this to every candidate too
export function constrain(P, cons) {
  if (TIME[cons.time]) Object.assign(P, TIME[cons.time]);
  if (cons.time === 'night') P.lamp = Math.max(P.lamp, 0.8);
  if (cons.rain) { P.rain = 1; P.sunI *= 0.12; P.sky = P.sky.map(c => c * 0.55 + 0.2); P.fog += 0.15; }
  if (cons.noWindow) { P.win = 0.55; P.winH = 0.45; P.sill = 1.75; P.sunI *= 0.3; }
  if (cons.lampOff) P.lamp = 0; else if (cons.lamp) P.lamp = Math.max(P.lamp, 0.8);
  return P;
}

/* ------------------------------------------------------------------ the borrowed still */
export function chooseFilm(model, years, w, P, cons, seed) {
  const F = (model && model.film) || [];
  if (!F.length) return null;
  const ls = F.map(f => (f.scores && typeof f.scores.lonely === 'number') ? f.scores.lonely : 0);
  const order = ls.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const pct = new Array(F.length); order.forEach(([, i], rk) => { pct[i] = rk / (F.length - 1); });
  const target = (w.lonely || 0) / Math.max(...EMO.map(([a]) => w[a] || 0), 1e-3);
  const want = cons.time === 'night' ? 'night' : cons.time === 'dusk' ? 'dusk' : cons.time ? 'day' : P.sunI < 1.2 ? 'night' : P.sunElev < 8 ? 'dusk' : 'day';
  const s = F.map((f, i) => -Math.abs(pct[i] - target) * 2 + (f.tags && f.tags.light === want ? 0.6 : 0) - Math.abs((+(f.tags && f.tags.den) || 1) / 2 - P.density) * 0.8);
  const top = s.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const pi = Math.floor(rng(seed + 11)() * top.length), pick = F[top[pi][1]];
  const cands = top.map(([v, i], k) => ({ id: F[i].id, film: F[i].film, year: years[F[i].id] || '', score: v, tags: F[i].tags || {}, lonelyPct: pct[i], picked: k === pi }));
  return { ...pick, year: years[pick.id] || '', pool: F.length, target, want, cands };
}

/* ------------------------------------------------------------------ library */
const LIB = {
  bed: [{ id: 'old_bed_frame', aff: { lonely: 1, sad: 0.8, calm: 0.55 }, mattress: true }, { id: 'vintage_day_bed', aff: { warm: 1, calm: 0.45, joyful: 0.8 } }, { id: 'GothicBed_01', aff: { oppress: 1, sad: 0.3 } }],
  nightstand: [{ id: 'painted_wooden_nightstand', aff: { calm: 0.8, warm: 0.6, sad: 0.6, lonely: 0.5, joyful: 0.6 } }, { id: 'ClassicNightstand_01', aff: { oppress: 1, sad: 0.4 } }],
  chair: [{ id: 'Rockingchair_01', aff: { warm: 1, sad: 0.4, joyful: 0.5 } }, { id: 'painted_wooden_chair_01', aff: { calm: 1, lonely: 0.6 } }, { id: 'WoodenChair_01', aff: { oppress: 1 } }, { id: 'mid_century_lounge_chair', aff: { lonely: 1, joyful: 0.7 } }, { id: 'ArmChair_01', aff: { sad: 1, calm: 0.3 } }],
  cabinet: [{ id: 'vintage_cabinet_01', aff: { oppress: 0.8, warm: 0.5 } }, { id: 'painted_wooden_cabinet', aff: { sad: 1, calm: 0.5, warm: 0.4, joyful: 0.6 } }, { id: 'modern_wooden_cabinet', aff: { calm: 1, lonely: 0.8 } }, { id: 'GothicCabinet_01', aff: { oppress: 1 } }, { id: 'vintage_wooden_drawer_01', aff: { warm: 0.8, sad: 0.5 } }],
  shelf: [{ id: 'wooden_bookshelf_worn', aff: { sad: 0.8, oppress: 0.6, lonely: 0.4 } }, { id: 'painted_wooden_shelves', aff: { warm: 0.8, calm: 0.6, joyful: 1 } }],
  desk: [{ id: 'SchoolDesk_01', aff: { lonely: 0.8, oppress: 0.8 } }, { id: 'small_wooden_table_01', aff: { warm: 0.8, calm: 0.6, sad: 0.6, joyful: 0.7 } }],
  tableLamp: [{ id: 'vintage_oil_lamp', aff: { warm: 1, sad: 0.7, oppress: 0.3 } }, { id: 'desk_lamp_arm_01', aff: { lonely: 0.8, calm: 0.4, joyful: 0.5 } }],
  pendant: [{ id: 'modern_ceiling_lamp_01', aff: { calm: 0.6, lonely: 0.5, joyful: 0.6 } }, { id: 'lightbulb_01', aff: { oppress: 1, sad: 0.5 } }],
};
const choose = (kind, mix, r) => {
  const c = LIB[kind].map(o => [EMO.reduce((s, [ax]) => s + (o.aff ? (o.aff[ax] || 0) : 0) * mix[ax], 0) + r() * 0.08, o]);
  c.sort((a, b) => b[0] - a[0]);
  choose.last = c.map(([v, o]) => ({ id: o.id, score: v }));      // the ranking, for the process sheet
  return c[0][1];
};
export const LIBRARY = LIB;

const loader = new GLTFLoader();
const cache = new Map();
export function loadModel(id) {
  if (!cache.has(id)) cache.set(id, new Promise((res, rej) => loader.load(`../assets/models/${id}/${id}_1k.gltf`, g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    res(g.scene);
  }, undefined, rej)));
  // v12: and a pause after each piece, so a room is built in small steps between frames (the cover keeps turning)
  return cache.get(id).then(async s => { const c = s.clone(true); c.traverse(o => { o.userData.lib = true; }); await tick(); return c; });
}
const tick = () => new Promise(r => setTimeout(r, 0));
export function preload(ids) { return Promise.allSettled(ids.map(loadModel)); }
export const ALL_MODELS = [...new Set([...Object.values(LIB).flat().map(o => o.id), 'wooden_stool_01', 'alarm_clock_01', 'wall_clock', 'Television_01', 'potted_plant_02', 'ceramic_vase_01', 'ornate_mirror_01', 'Ottoman_01', 'book_encyclopedia_set_01'])];

/* ------------------------------------------------------------------ procedural textures */
const srgb = (a, m = 1) => new THREE.Color().setRGB(Math.min(1, a[0] * m), Math.min(1, a[1] * m), Math.min(1, a[2] * m), THREE.SRGBColorSpace);
const css = (a, m = 1, al = 1) => `rgba(${a.map(v => Math.round(Math.max(0, Math.min(1, v * m)) * 255)).join(',')},${al})`;
let TEX = 1;     // v11: 0.25 while the search builds candidate rooms (see buildRoom's lite)
function canvasTex(w, h, draw) {
  w = Math.max(16, Math.round(w * TEX)); h = Math.max(16, Math.round(h * TEX));
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h);   // v12: kept on the CPU (its pixels are read back for the grain)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function grainPixels(g, w, h, amt, r) {
  const d = g.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const n = (r() - 0.5) * amt; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
  g.putImageData(d, 0, 0);
}
function blot(g, x, y, rad, c0, c1 = 'rgba(0,0,0,0)', mid) {
  const gr = g.createRadialGradient(x, y, mid ? rad * mid : 0, x, y, rad);
  gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
}
function plasterTex(col, wear, r) {
  return canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = css(col); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) blot(g, r() * w, r() * h, 20 + r() * 160, r() < 0.5 ? 'rgba(255,255,250,0.035)' : 'rgba(40,30,20,0.03)');
    for (let i = 0; i < wear * 26; i++) {           // water stains and tide marks
      const x = r() * w, y = h * (0.55 + r() * 0.45), rad = 30 + r() * 140;
      const gr = g.createRadialGradient(x, y, rad * 0.6, x, y, rad);
      gr.addColorStop(0, 'rgba(110,90,60,0.02)'); gr.addColorStop(0.85, 'rgba(90,70,45,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < wear * 40; i++) {           // vertical streaks
      const x = r() * w, len = 40 + r() * 260, y = h - len * (0.3 + r());
      g.fillStyle = 'rgba(70,58,40,' + (0.015 + r() * 0.03) + ')'; g.fillRect(x, y, 1 + r() * 3, len);
    }
    grainPixels(g, w, h, 9, r);
  });
}
function woodTex(col, wear, r) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const n = 14, pw = w / n;                       // 2.4 m square, 17 cm boards
    for (let i = 0; i < n; i++) {
      let y = -r() * h;
      while (y < h) {
        const len = h * (0.35 + r() * 0.6), m = 0.82 + r() * 0.3;
        g.fillStyle = css(col, m); g.fillRect(i * pw, y, pw, len);
        for (let k = 0; k < 18; k++) {              // grain
          g.strokeStyle = css(col, m * (0.75 + r() * 0.2), 0.35); g.lineWidth = 0.6 + r() * 1.2; g.beginPath();
          const x0 = i * pw + r() * pw; g.moveTo(x0, y);
          for (let s = 0; s <= 10; s++) g.lineTo(x0 + Math.sin(s * 0.7 + k) * 2.5 * r(), y + len * s / 10);
          g.stroke();
        }
        g.fillStyle = 'rgba(20,12,6,0.55)'; g.fillRect(i * pw, y, pw, 1.5);
        y += len;
      }
      g.fillStyle = 'rgba(20,12,6,0.6)'; g.fillRect(i * pw, 0, 1.5, h);
    }
    for (let i = 0; i < wear * 30; i++) blot(g, r() * w, r() * h, 30 + r() * 120, 'rgba(230,220,200,0.06)');
    grainPixels(g, w, h, 10, r);
  });
}
function rugTex(col, r) {
  return canvasTex(512, 768, (g, w, h) => {
    g.fillStyle = css(col); g.fillRect(0, 0, w, h);
    g.strokeStyle = css(col, 0.6, 0.7); g.lineWidth = 10; g.strokeRect(26, 26, w - 52, h - 52);
    g.strokeStyle = css(col, 1.35, 0.5); g.lineWidth = 3; g.strokeRect(48, 48, w - 96, h - 96);
    g.fillStyle = css(col, 0.7, 0.35);
    for (let y = 90; y < h - 90; y += 46) for (let x = 90; x < w - 90; x += 46) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-6, -6, 12, 12); g.restore(); }
    grainPixels(g, w, h, 26, r);
  });
}
function skyTex(sky, sunCol, P, r) {
  return canvasTex(1024, 512, (g, w, h) => {
    const night = sky[0] + sky[1] + sky[2] < 0.6, hz = h * 0.62;
    const gr = g.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, css(sky, 0.8)); gr.addColorStop(1, css(sky.map((c, i) => c * 0.7 + sunCol[i] * 0.3), 1.15));
    g.fillStyle = gr; g.fillRect(0, 0, w, hz);
    const city = (P.mix.lonely + P.mix.oppress + P.mix.sad) > (P.mix.warm + P.mix.calm);
    g.fillStyle = css(sky, night ? 0.5 : 0.42); g.fillRect(0, hz, w, h - hz);
    if (city) {
      let x = 0;
      while (x < w) {
        const bw = 40 + r() * 120, bh = 40 + r() * 190, y = hz - bh; g.fillStyle = css(sky, (night ? 0.35 : 0.55) + r() * 0.12); g.fillRect(x, y, bw, h - y);
        if (night) for (let k = 0; k < bw * bh / 900; k++) if (r() < 0.25) { g.fillStyle = `rgba(255,${190 + r() * 40 | 0},120,${0.5 + r() * 0.5})`; g.fillRect(x + 6 + r() * (bw - 14), y + 8 + r() * (bh - 16), 5, 7); }
        x += bw + r() * 12;
      }
    } else {
      for (let i = 0; i < 70; i++) { const x = r() * w, y = hz - r() * 90, rad = 30 + r() * 80; g.fillStyle = css([0.34, 0.40, 0.30].map((c, k) => c * 0.6 + sky[k] * 0.4), 0.9 + r() * 0.2, 0.9); g.beginPath(); g.ellipse(x, y, rad, rad * 0.8, 0, 0, Math.PI * 2); g.fill(); }
    }
  });
}

/* ------------------------------------------------------------------ build */
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const WALLROT = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI };
const NORMAL = { back: v3(0, 0, 1), left: v3(1, 0, 0), right: v3(-1, 0, 0), front: v3(0, 0, -1) };

/* v11 options, for the search: exact = use P.W, P.D, P.H as they are (the search chose them; otherwise they are
   pulled toward the film still's room as before); tags = the layout to use instead of the film still's; pick =
   {kind: model id} to put a given piece of furniture in a slot; lite = quarter-size textures, for candidate rooms
   that are only looked at once, small. */
export async function buildRoom({ renderer, P, cons, film, seed, exact = false, tags: tagsIn = null, pick = null, lite = false }) {
  TEX = lite ? 0.25 : 1;
  try { return await build({ renderer, P, cons, film, seed, exact, tagsIn, pick }); } finally { TEX = 1; }
}
// throw a room away: its own geometry, textures and shadow maps (not the furniture models, which are shared)
export function disposeRoom(room) {
  if (!room) return;
  room.scene.traverse(o => {
    if (o.isLight && o.shadow && o.shadow.map) o.shadow.dispose();
    if (o.userData.lib) return;
    if (o.geometry) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { for (const k of ['map', 'roughnessMap', 'normalMap', 'alphaMap']) if (m[k] && m[k].isCanvasTexture) m[k].dispose(); m.dispose(); }
  });
  if (room.scene.environment) room.scene.environment.dispose();
}
async function build({ renderer, P, cons, film, seed, exact, tagsIn, pick }) {
  const r = rng(seed + 3);
  const tags = tagsIn || (film && film.tags) || { room: 'A', bed: 'C', win: 'B', den: '1', light: 'day' };
  const PRE = { A: [4.0, 4.2, 2.8], B: [3.0, 5.4, 2.7], C: [4.2, 4.6, 3.1], D: [5.0, 4.1, 3.0] }[tags.room] || [4, 4.4, 2.8];
  const W = exact ? P.W : lerp(PRE[0], P.W, 0.6), D = exact ? P.D : lerp(PRE[1], P.D, 0.6), H = exact ? P.H : lerp(PRE[2], P.H, 0.7), T = 0.2;
  // the slot ranking is still made (and logged), but a piece the search chose takes the slot
  const chooseP = kind => { const c = choose(kind, mix0, r); const o = pick && pick[kind] && LIB[kind].find(x => x.id === pick[kind]); return o || c; };
  const mix0 = P.mix;
  const scene = new THREE.Scene();
  const updaters = [];
  const rects = [];
  const mix = P.mix;
  // everything the machine decided, for the process sheet and the drawing
  const log = { items: [], gen: [], room: { preset: tags.room, presetDims: PRE, anchor: [P.W, P.D, P.H], W, D, H } };
  const note = (slot, obj, o) => log.items.push({ slot, obj, placed: !!obj, cands: null, tries: 1, ...o });

  /* materials */
  // (v12: one texture per step, with a pause between, as above)
  const wallMap = plasterTex(P.wall, P.wear, r); await tick();
  const ceilMap = plasterTex([0.92, 0.91, 0.89], P.wear * 0.4, r); await tick();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: wallMap, roughness: 0.93 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: srgb(P.wall, 1.06), map: ceilMap, roughness: 0.95 });
  const floorTex = woodTex(P.floor, P.wear, r); floorTex.repeat.set(W / 2.4, D / 2.4); await tick();
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5 + P.wear * 0.3, metalness: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: srgb(P.wall, 1.12), roughness: 0.6 });

  /* floor, ceiling */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T, T, D + 2 * T), ceilMat); ceil.position.y = H + T / 2; ceil.userData.ceiling = true; ceil.castShadow = ceil.receiveShadow = true; scene.add(ceil);
  const under = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T, T, D + 2 * T), floorMat); under.position.y = -T / 2 - 0.002; under.castShadow = true; scene.add(under);

  /* window placement */
  const winWall = { L: 'left', R: 'right', B: 'back' }[tags.win] || 'back';
  const ww = Math.min(P.win, (winWall === 'back' ? W : D) - 1.2), wh = Math.min(P.winH, H - P.sill - 0.25), sill = Math.min(P.sill, H - wh - 0.2);
  const along = winWall === 'back' ? (r() - 0.5) * Math.max(0, W - ww - 1.6) * 0.6 : -D * 0.12 + (r() - 0.5) * 0.4;
  const winCenter = winWall === 'back' ? v3(along, sill + wh / 2, -D / 2) : winWall === 'left' ? v3(-W / 2, sill + wh / 2, along) : v3(W / 2, sill + wh / 2, along);
  log.window = { wall: winWall, w: ww, h: wh, sill, center: winCenter.clone() };
  log.gen.push('walls, floor and ceiling', 'window frame, sill and glass', 'sky outside the window');

  function wall(name, len, hole) {
    const g = new THREE.Group();
    const box = (x0, x1, y0, y1, mat = wallMat, z = 0, d = T) => {
      if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return null;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, d), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
    };
    const L = len / 2;
    if (!hole) box(-L, L, 0, H);
    else {
      const a = hole.c - hole.w / 2, b = hole.c + hole.w / 2, f = 0.055, fz = T * 0.1, fd = T * 0.6;
      box(-L, a, 0, H); box(b, L, 0, H); box(a, b, 0, hole.y0); box(a, b, hole.y0 + hole.h, H);
      box(a, b, hole.y0, hole.y0 + f, trimMat, fz, fd); box(a, b, hole.y0 + hole.h - f, hole.y0 + hole.h, trimMat, fz, fd);
      box(a, a + f, hole.y0, hole.y0 + hole.h, trimMat, fz, fd); box(b - f, b, hole.y0, hole.y0 + hole.h, trimMat, fz, fd);
      box(hole.c - 0.02, hole.c + 0.02, hole.y0, hole.y0 + hole.h, trimMat, -0.02, 0.05);
      box(a, b, hole.y0 + hole.h * 0.62 - 0.02, hole.y0 + hole.h * 0.62 + 0.02, trimMat, -0.02, 0.05);
      box(a - 0.06, b + 0.06, hole.y0 - 0.035, hole.y0, trimMat, 0.06, T + 0.12);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(hole.w, hole.h), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.045, depthWrite: false }));
      glass.position.set(hole.c, hole.y0 + hole.h / 2, -0.02); g.add(glass);
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.MeshBasicMaterial({ map: skyTex(P.sky, P.sunCol, P, r), color: new THREE.Color(P.skyI, P.skyI, P.skyI), fog: false }));
      sky.position.set(hole.c, hole.y0 + hole.h * 0.35, -T / 2 - 4.5); sky.userData.sky = true; g.add(sky);
    }
    const sk = new THREE.Mesh(new THREE.BoxGeometry(Math.min(len, name === 'back' || name === 'front' ? W : D), 0.09, 0.018), trimMat); sk.position.set(0, 0.045, T / 2 + 0.009); sk.receiveShadow = true; g.add(sk);
    const pos = { back: v3(0, 0, -D / 2 - T / 2), front: v3(0, 0, D / 2 + T / 2), left: v3(-W / 2 - T / 2, 0, 0), right: v3(W / 2 + T / 2, 0, 0) }[name];
    g.position.copy(pos); g.rotation.y = WALLROT[name]; g.userData.wall = name; scene.add(g);
  }
  const holeC = { back: winCenter.x, left: -winCenter.z, right: winCenter.z }[winWall];
  for (const name of ['back', 'front', 'left', 'right']) {
    const len = (name === 'back' || name === 'front') ? W + 2 * T : D;
    wall(name, len, name === winWall ? { c: holeC, w: ww, y0: sill, h: wh } : null);
  }

  /* sun through the window */
  const n = NORMAL[winWall].clone();
  const hz = n.clone().applyAxisAngle(v3(0, 1, 0), THREE.MathUtils.degToRad(P.sunAz));
  const el = THREE.MathUtils.degToRad(Math.max(P.sunElev, 1));
  const travel = v3(hz.x * Math.cos(el), -Math.sin(el), hz.z * Math.cos(el)).normalize();
  const sun = new THREE.DirectionalLight(srgb(P.sunCol), P.sunI);
  sun.position.copy(winCenter).addScaledVector(travel, -12); sun.target.position.copy(winCenter).addScaledVector(travel, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(srgb(P.sky), srgb(P.floor), P.amb * 0.9); scene.add(hemi);
  const tHit = winCenter.y / Math.max(Math.sin(el), 0.05);
  const patch = winCenter.clone().addScaledVector(travel, Math.min(tHit, 6));
  patch.x = THREE.MathUtils.clamp(patch.x, -W / 2 + 0.3, W / 2 - 0.3); patch.z = THREE.MathUtils.clamp(patch.z, -D / 2 + 0.3, D / 2 - 0.3); patch.y = 0.35;
  const bounce = new THREE.PointLight(srgb(P.sunCol.map((c, i) => c * 0.5 + P.floor[i] * 0.5)), P.sunI * 0.9, 0, 2); bounce.position.copy(patch); scene.add(bounce);
  scene.fog = new THREE.FogExp2(srgb(P.sky.map((c, i) => c * 0.4 + P.wall[i] * 0.6)), 0.012 + P.fog * 0.03);

  /* light beam: soft additive slices along the sun's path, plus dust */
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { col: { value: srgb(P.sunCol) }, k: { value: Math.min(1, P.sunI / 6) * (0.05 + P.fog * 0.09) }, time: { value: 0 } },
    vertexShader: 'attribute vec2 bt; varying vec2 vB; varying vec3 vW; void main(){ vB=bt; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform vec3 col; uniform float k,time; varying vec2 vB; varying vec3 vW; float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);} float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);} void main(){ float a=pow(1.-vB.x,1.6)*smoothstep(0.,.18,vB.y)*(1.-smoothstep(.82,1.,vB.y))*smoothstep(0.,.12,vB.x); float nn=.55+.45*n3(vW*1.6+vec3(0.,time*.05,time*.03)); gl_FragColor=vec4(col*a*k*nn,1.); }',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const right = v3(0, 1, 0).cross(n).normalize();
  const corner = (u, v) => winCenter.clone().addScaledVector(right, (u - 0.5) * ww).add(v3(0, (v - 0.5) * wh, 0)).addScaledVector(n, 0.02);
  const LB = 5.5;
  const slice = (p0, p1) => {
    const p2 = p1.clone().addScaledVector(travel, LB), p3 = p0.clone().addScaledVector(travel, LB);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([p0, p1, p2, p3].flatMap(p => [p.x, p.y, p.z]), 3));
    geo.setAttribute('bt', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(geo, beamMat); m.renderOrder = 5; m.frustumCulled = false; scene.add(m);
  };
  if (P.sunI > 0.8 && !cons.rain) {
    for (let i = 0; i < 7; i++) { const u = 0.08 + i / 6 * 0.84; slice(corner(u, 0), corner(u, 1)); }
    for (let i = 0; i < 5; i++) { const v = 0.1 + i / 4 * 0.8; slice(corner(0, v), corner(1, v)); }
  }
  {
    const N = 650, pos = new Float32Array(N * 3), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = corner(r(), r()).addScaledVector(travel, r() * LB * 0.8).addScaledVector(n, r() * 0.2);
      if (r() < 0.12) p.set((r() - 0.5) * W * 0.9, 0.3 + r() * (H - 0.6), (r() - 0.5) * D * 0.9);
      pos.set([p.x, p.y, p.z], i * 3); ph[i] = r() * 100;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, col: { value: srgb(P.sunCol) }, k: { value: 0.08 + Math.min(1, P.sunI / 5) * 0.4 }, wc: { value: winCenter }, tr: { value: travel } },
      vertexShader: 'attribute float ph; uniform float time; uniform vec3 wc,tr; varying float vA; void main(){ vec3 p=position+vec3(sin(time*.11+ph)*.06,sin(time*.07+ph*1.7)*.09,cos(time*.09+ph*.6)*.06); vec3 d=p-wc; float al=dot(d,tr); float off=length(d-tr*al); vA=(.25+.75*(1.-smoothstep(.2,1.1,off))*step(0.,al))*(.5+.5*sin(time*.6+ph*3.)); vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=clamp(3.2/(-mv.z),1.,3.2); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 col; uniform float k; varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=(1.-smoothstep(0.,.5,d)); gl_FragColor=vec4(col*a*vA*k,1.); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    updaters.push(t => { mat.uniforms.time.value = t; beamMat.uniforms.time.value = t; });
  }

  /* curtains: two sheer panels that breathe with the air */
  log.gen.push('curtains (cloth simulated by a wave field)', 'light beam and dust');
  {
    const heavy = P.curtain > 0.7;
    const cmat = new THREE.MeshStandardMaterial({ color: srgb(P.linen.map(c => c * 0.5 + 0.45)), side: THREE.DoubleSide, transparent: !heavy, opacity: 0.5 + P.curtain * 0.4, roughness: 1, emissive: srgb(P.sky), emissiveIntensity: P.skyI * 0.05 });
    const top = Math.min(H - 0.04, sill + wh + 0.3), ch = top - Math.max(0.02, sill * 0.4);
    for (const side of [-1, 1]) {
      const cw = ww * (0.25 + P.curtain * 0.35) + 0.25;
      const geo = new THREE.PlaneGeometry(cw, ch, 28, 14); const base = geo.attributes.position.array.slice();
      const m = new THREE.Mesh(geo, cmat); m.castShadow = heavy; m.receiveShadow = true;
      const cx = side < 0 ? -ww / 2 - 0.25 + cw / 2 : ww / 2 + 0.25 - cw / 2;
      const ctr = winCenter.clone().addScaledVector(right, cx).addScaledVector(n, 0.12); ctr.y = top - ch / 2;
      m.position.copy(ctr); m.lookAt(ctr.clone().add(n)); m.userData.cutWith = winWall; scene.add(m);   // (v12: taken off with its wall)
      const ph = r() * 10, br = P.breeze * (cons.rain ? 0.3 : 1);
      updaters.push(t => {
        const a = geo.attributes.position.array;
        for (let i = 0; i < a.length; i += 3) {
          const x = base[i], y = base[i + 1], hang = (ch / 2 - y) / ch;
          a[i + 2] = Math.sin(x * 26 + ph) * 0.035 + br * hang * hang * (0.09 * Math.sin(t * 0.7 + ph + x * 2) + 0.05 * Math.sin(t * 1.9 + y * 3 + ph));
        }
        geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
      });
    }
  }

  /* placement helpers */
  const tmpBox = new THREE.Box3(), sz = new THREE.Vector3(), ct = new THREE.Vector3();
  const bounds = o => { o.updateMatrixWorld(true); tmpBox.setFromObject(o); return { min: tmpBox.min.clone(), max: tmpBox.max.clone(), size: tmpBox.getSize(sz).clone(), center: tmpBox.getCenter(ct).clone() }; };
  const keepClear = { x0: -0.75, x1: 0.75, z0: D / 2 - 1.5, z1: D / 2 };
  const over = (a, b, pad = 0.05) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
  const winSpan = winWall === 'back' ? [winCenter.x - ww / 2 - 0.15, winCenter.x + ww / 2 + 0.15] : [winCenter.z - ww / 2 - 0.15, winCenter.z + ww / 2 + 0.15];
  function putAt(obj, wallName, a, gap = 0.02) {
    obj.rotation.y = WALLROT[wallName]; obj.position.set(0, 0, 0);
    const b = bounds(obj), s = b.size; let x, z;
    if (wallName === 'back') { x = a; z = -D / 2 + s.z / 2 + gap; }
    if (wallName === 'front') { x = a; z = D / 2 - s.z / 2 - gap; }
    if (wallName === 'left') { z = a; x = -W / 2 + s.x / 2 + gap; }
    if (wallName === 'right') { z = a; x = W / 2 - s.x / 2 - gap; }
    obj.position.set(x - b.center.x, -b.min.y, z - b.center.z);
    return { x0: x - s.x / 2, x1: x + s.x / 2, z0: z - s.z / 2, z1: z + s.z / 2, h: s.y, top: s.y, cx: x, cz: z, wall: wallName };
  }
  let lastTries = 0;
  function tryWalls(obj, walls, opt = {}) {
    lastTries = 0;
    for (const wn of walls) {
      const len = (wn === 'back' || wn === 'front') ? W : D;
      const ts = []; for (let t = 0; t <= 1.0001; t += 0.07) ts.push(t);
      ts.sort(() => r() - 0.5); if (opt.prefer != null) ts.sort((p, q) => Math.abs(p - opt.prefer) - Math.abs(q - opt.prefer));
      for (const t of ts) {
        obj.rotation.y = WALLROT[wn]; obj.position.set(0, 0, 0);
        const s = bounds(obj).size, half = (wn === 'back' || wn === 'front') ? s.x / 2 : s.z / 2;
        if (2 * half > len - 0.06) break;
        const a = -len / 2 + half + 0.03 + (len - 2 * half - 0.06) * t;
        lastTries++;
        const rc = putAt(obj, wn, a);
        if (rects.some(q => over(rc, q))) continue;
        if (!opt.ignoreClear && over(rc, keepClear, 0)) continue;
        if (wn === winWall && rc.h > sill - 0.05) { const lo = wn === 'back' ? rc.x0 : rc.z0, hi = wn === 'back' ? rc.x1 : rc.z1; if (lo < winSpan[1] && hi > winSpan[0]) continue; }
        scene.add(obj); rects.push(rc); return rc;
      }
    }
    return null;
  }
  const otherWalls = ['left', 'right', 'back', 'front'].filter(x => x !== winWall);
  const sideWalls = ['left', 'right'].filter(x => x !== winWall);

  /* bed: headboard against the back wall, side from the borrowed still */
  const bedPick = chooseP('bed'), bedCands = choose.last;
  const bedModel = await loadModel(bedPick.id);
  let bedHost = bedModel;
  { bedModel.rotation.y = 0; const s0 = bounds(bedModel).size; if (s0.x > s0.z * 1.15) { const g = new THREE.Group(); bedModel.rotation.y = Math.PI / 2; g.add(bedModel); bedHost = g; } }
  const bs = (() => { bedHost.rotation.y = 0; return bounds(bedHost).size; })();
  const bedA = { L: -W / 2 + bs.x / 2 + 0.04, C: 0, R: W / 2 - bs.x / 2 - 0.04 }[tags.bed] ?? 0;
  const bedRect = putAt(bedHost, 'back', bedA); scene.add(bedHost); rects.push(bedRect);
  note('Bed', bedHost, { id: bedPick.id, cands: bedCands, why: `headboard to the back wall, ${{ L: 'left', C: 'centred', R: 'right' }[tags.bed] || 'centred'} as in the film still` });
  log.gen.push(bedPick.mattress ? 'mattress, duvet and pillows' : bedPick.id === 'vintage_day_bed' ? 'nothing (the day bed is made up)' : 'duvet and pillows');
  {
    bedHost.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(v3(bedRect.cx, 3, bedRect.cz + 0.2), v3(0, -1, 0));
    const hit = ray.intersectObject(bedHost, true)[0];
    let top = hit ? hit.point.y : 0.45;
    const mw = (bedRect.x1 - bedRect.x0) - 0.14, ml = (bedRect.z1 - bedRect.z0) - 0.22;
    const linen = new THREE.MeshStandardMaterial({ color: srgb(P.linen), roughness: 0.97 });
    const white = new THREE.MeshStandardMaterial({ color: srgb([0.93, 0.92, 0.89]), roughness: 0.97 });
    const zc = (bedRect.z0 + bedRect.z1) / 2 + 0.02;
    if (bedPick.mattress) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(mw, 0.2, ml, 4, 0.07), white);
      m.position.set(bedRect.cx, top + 0.1, zc); m.castShadow = m.receiveShadow = true; scene.add(m); top += 0.2;
    }
    if (bedPick.id !== 'vintage_day_bed') {
      const dl = ml * 0.68, geo = new THREE.PlaneGeometry(mw + 0.7, dl + 0.35, 60, 44); geo.rotateX(-Math.PI / 2);
      const a = geo.attributes.position.array, rw = r() * 10;
      for (let i = 0; i < a.length; i += 3) {
        let x = a[i], z = a[i + 2], y = 0.035;
        const ex = Math.abs(x) - mw / 2, ez = z - dl / 2;
        if (ex > 0) { y -= ex * 0.95; x = Math.sign(x) * (mw / 2 + 0.02 + ex * 0.08); }
        if (ez > 0) { y -= ez * 0.95; z = dl / 2 + 0.02 + ez * 0.08; }
        y += 0.022 * Math.sin(x * 9 + rw) * Math.sin(z * 7 - rw) + 0.012 * Math.sin(x * 23 + z * 17 + rw);
        a[i] = x; a[i + 1] = Math.max(y, -top + 0.12); a[i + 2] = z;
      }
      geo.computeVertexNormals();
      const duvet = new THREE.Mesh(geo, linen); duvet.position.set(bedRect.cx, top, zc + ml / 2 - dl / 2 + 0.05); duvet.castShadow = duvet.receiveShadow = true; scene.add(duvet);
      const nP = mw > 1.2 ? 2 : 1;
      for (let i = 0; i < nP; i++) {
        const pw = Math.min(0.62, mw / nP - 0.06), pg = new RoundedBoxGeometry(pw, 0.14, 0.4, 4, 0.065); const pa = pg.attributes.position.array;
        for (let j = 0; j < pa.length; j += 3) pa[j + 1] *= 1 - 0.35 * Math.pow(Math.min(1, Math.abs(pa[j]) / (pw / 2)), 2);
        pg.computeVertexNormals();
        const pil = new THREE.Mesh(pg, white); pil.position.set(bedRect.cx + (nP === 2 ? (i ? 1 : -1) * mw / 4 : 0), top + 0.07, zc - ml / 2 + 0.3); pil.rotation.y = (r() - 0.5) * 0.12; pil.castShadow = pil.receiveShadow = true; scene.add(pil);
      }
    }
  }

  /* nightstand + lamp */
  const lampI = P.lamp;
  const pendant = lampI > 0.3 && (mix.oppress > 0.35 || (mix.calm > 0.4 && r() < 0.5));
  let ns = null;
  if (P.density > 0.1 || (lampI > 0.3 && !pendant) || cons.clock) {
    const nsPick = chooseP('nightstand'), nsCands = choose.last;
    const nsm = await loadModel(nsPick.id);
    nsm.rotation.y = 0; const s = bounds(nsm).size;
    const sides = bedRect.cx > 0.2 ? [-1, 1] : [1, -1];
    let nsTries = 0;
    for (const sg of sides) {
      nsTries++;
      const a = sg > 0 ? bedRect.x1 + s.x / 2 + 0.05 : bedRect.x0 - s.x / 2 - 0.05;
      if (a + s.x / 2 > W / 2 - 0.02 || a - s.x / 2 < -W / 2 + 0.02) continue;
      const rc = putAt(nsm, 'back', a);
      if (winWall === 'back' && rc.h > sill - 0.05 && rc.x0 < winSpan[1] && rc.x1 > winSpan[0]) continue;
      ns = rc; scene.add(nsm); rects.push(ns); break;
    }
    note('Nightstand', ns ? nsm : null, { id: nsPick.id, cands: nsCands, tries: nsTries, why: ns ? 'beside the bed, on the side away from the wall' : 'no space beside the bed' });
  }
  const lights = [];
  const glowTex = canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,214,160,1)'); gr.addColorStop(0.25, 'rgba(255,180,110,.35)'); gr.addColorStop(1, 'rgba(255,160,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  function lampLight(pos, inten) {
    const L = new THREE.PointLight(srgb([1.0, 0.72, 0.45]), inten, 0, 2); L.position.copy(pos);
    L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.003; L.shadow.radius = 5; scene.add(L); lights.push(L);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1, 1, 1).multiplyScalar(0.6 + inten * 0.12), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.position.copy(pos); glow.scale.setScalar(0.45); scene.add(glow);
    const ph = r() * 10; updaters.push(t => { L.intensity = inten * (1 + 0.035 * Math.sin(t * 9 + ph) * Math.sin(t * 2.3)); });
  }
  if (lampI > 0.12) {
    if (pendant) {
      const pk = chooseP('pendant'), pc = choose.last, lm = await loadModel(pk.id); lm.traverse(o => { if (o.isMesh) o.castShadow = false; });
      note('Ceiling lamp', lm, { id: pk.id, cands: pc, why: `lamp ${lampI.toFixed(2)}; hung from the ceiling in an ${mix.oppress > 0.35 ? 'oppressive' : 'calm'} room` });
      const b = bounds(lm); const px = bedRect.cx * 0.3, pz = Math.min(bedRect.z1 + 0.4, D / 2 - 0.6);
      const drop = pk.id === 'lightbulb_01' ? 0.7 : 0;
      lm.position.set(px - b.center.x, H - drop - b.max.y, pz - b.center.z); scene.add(lm);
      if (drop) { const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, drop, 6), new THREE.MeshStandardMaterial({ color: 0x111111 })); cord.position.set(px, H - drop / 2, pz); scene.add(cord); }
      const bb = bounds(lm); lampLight(v3(px, bb.min.y + (pk.id === 'lightbulb_01' ? bb.size.y * 0.6 : 0.12), pz), 3 + lampI * 9);
      if (pk.id === 'lightbulb_01') lm.traverse(o => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(1, 0.75, 0.45); o.material.emissiveIntensity = 2.5; } });
    } else if (ns) {
      const pk = chooseP('tableLamp'), pc = choose.last, lm = await loadModel(pk.id); lm.traverse(o => { if (o.isMesh) o.castShadow = false; });
      note('Table lamp', lm, { id: pk.id, cands: pc, why: `lamp ${lampI.toFixed(2)}; stands on the nightstand` });
      lm.rotation.y = (r() - 0.5) * 0.5; const b = bounds(lm);
      lm.position.set(ns.cx - b.center.x - 0.05, ns.top - b.min.y, ns.cz - b.center.z - 0.03); scene.add(lm);
      const bb = bounds(lm); lampLight(v3(bb.center.x, bb.min.y + bb.size.y * (pk.id === 'vintage_oil_lamp' ? 0.55 : 0.82), bb.center.z + (pk.id === 'desk_lamp_arm_01' ? 0.1 : 0)), 1.5 + lampI * 4);
    }
  }
  if (cons.clock && ns) { const ck = await loadModel('alarm_clock_01'); ck.rotation.y = -0.4; const b = bounds(ck); ck.position.set(ns.cx + 0.12 - b.center.x, ns.top - b.min.y, ns.cz + 0.05 - b.center.z); scene.add(ck); note('Alarm clock', ck, { id: 'alarm_clock_01', why: 'the text mentions a clock' }); }

  /* the chair: turned to the window if there is room, otherwise against a wall */
  {
    const chPick = chooseP('chair'), chCands = choose.last;
    const chair = await loadModel(chPick.id);
    const p = winCenter.clone().addScaledVector(n, 1.0).addScaledVector(right, (r() - 0.5) * 0.5);
    chair.rotation.y = Math.atan2(-n.x, -n.z) + (r() - 0.5) * 0.7;
    const b = bounds(chair); chair.position.set(p.x - b.center.x, -b.min.y, p.z - b.center.z);
    const rc = { x0: p.x - b.size.x / 2, x1: p.x + b.size.x / 2, z0: p.z - b.size.z / 2, z1: p.z + b.size.z / 2, h: b.size.y };
    const inside = rc.x0 > -W / 2 && rc.x1 < W / 2 && rc.z0 > -D / 2 && rc.z1 < D / 2;
    if (inside && !rects.some(q => over(rc, q, 0.02)) && !over(rc, keepClear, -0.2)) { scene.add(chair); rects.push(rc); note('Chair', chair, { id: chPick.id, cands: chCands, why: 'turned toward the window, a metre in' }); }
    else { const wr = tryWalls(chair, otherWalls); note('Chair', wr ? chair : null, { id: chPick.id, cands: chCands, tries: 1 + lastTries, why: wr ? 'no room by the window; against a wall' : 'no room by the window or the walls' }); }
  }

  /* the rest, by density and by what the text names */
  const want = [], WHY = {}, dn = P.density.toFixed(2);
  const add = (k, why) => { want.push(k); WHY[k] = why; };
  if (P.density > 0.3) add('cabinet', `density ${dn} > 0.30`);
  if (P.density > 0.5 || cons.desk || cons.books) add('desk', cons.desk || cons.books ? 'the text mentions a desk or books' : `density ${dn} > 0.50`);
  if (P.density > 0.62) add('shelf', `density ${dn} > 0.62`);
  if (P.density > 0.75) add('cabinet2', `density ${dn} > 0.75`);
  if (P.density > 0.6 || cons.plant) add('plant', cons.plant ? 'the text mentions a plant' : `density ${dn} > 0.60`);
  if (cons.tv) add('tv', 'the text mentions a TV');
  if (cons.mirror || mix.sad > 0.35) add('mirror', cons.mirror ? 'the text mentions a mirror' : `sad ${mix.sad.toFixed(2)} > 0.35`);
  if (cons.vase) add('vase', 'the text mentions flowers or a vase');
  if (mix.oppress > 0.3 || (cons.clock && !ns)) add('wallclock', mix.oppress > 0.3 ? `oppressive ${mix.oppress.toFixed(2)} > 0.30` : 'the text mentions a clock');
  if (P.density > 0.8 && mix.warm > 0.3) add('ottoman', `density ${dn} > 0.80 and warm`);
  let deskRc = null, cabRc = null;
  for (const k of want) {
    try {
      if (k === 'cabinet' || k === 'cabinet2') { const pk = chooseP('cabinet'), pc = choose.last; const o = await loadModel(pk.id); const rc = tryWalls(o, k === 'cabinet' ? sideWalls.concat(otherWalls) : otherWalls); if (rc && !cabRc) cabRc = rc; note(k === 'cabinet' ? 'Cabinet' : 'Second cabinet', rc ? o : null, { id: pk.id, cands: pc, tries: lastTries, why: WHY[k] + (rc ? `; against the ${rc.wall} wall` : '; no free wall') }); }
      if (k === 'shelf') { const pk = chooseP('shelf'), pc = choose.last; const o = await loadModel(pk.id); const rc = tryWalls(o, otherWalls); note('Shelf', rc ? o : null, { id: pk.id, cands: pc, tries: lastTries, why: WHY[k] + (rc ? `; against the ${rc.wall} wall` : '; no free wall') }); }
      if (k === 'desk') {
        const pk = chooseP('desk'), pc = choose.last; const o = await loadModel(pk.id); deskRc = tryWalls(o, [winWall, ...sideWalls, ...otherWalls], { prefer: 0.5 });
        note('Desk', deskRc ? o : null, { id: pk.id, cands: pc, tries: lastTries, why: WHY[k] + (deskRc ? `; ${deskRc.wall === winWall ? 'under the window' : 'against the ' + deskRc.wall + ' wall'}` : '; no free wall') });
        if (deskRc) {
          const nn = NORMAL[deskRc.wall];
          const st = await loadModel('wooden_stool_01'); const b = bounds(st);
          st.position.set(deskRc.cx + nn.x * 0.55 - b.center.x, -b.min.y, deskRc.cz + nn.z * 0.55 - b.center.z); scene.add(st); note('Stool', st, { id: 'wooden_stool_01', why: 'goes with the desk' });
          if (cons.books || r() < 0.5) { const bk = await loadModel('book_encyclopedia_set_01'); bk.rotation.y = WALLROT[deskRc.wall]; const bb = bounds(bk); bk.position.set(deskRc.cx - bb.center.x - nn.z * 0.25, deskRc.top - bb.min.y, deskRc.cz - bb.center.z + nn.x * 0.25); scene.add(bk); note('Books', bk, { id: 'book_encyclopedia_set_01', why: cons.books ? 'the text mentions books' : 'on the desk, by chance' }); }
        }
      }
      if (k === 'plant') { const o = await loadModel('potted_plant_02'); const rc = tryWalls(o, [winWall, ...otherWalls], { prefer: r() < 0.5 ? 0 : 1 }); note('Plant', rc ? o : null, { id: 'potted_plant_02', tries: lastTries, why: WHY[k] }); }
      if (k === 'tv') { const o = await loadModel('Television_01'); const host = cabRc && cabRc.h < 1.2 ? cabRc : deskRc; let ok = true; if (host) { o.rotation.y = WALLROT[host.wall]; const b = bounds(o); o.position.set(host.cx - b.center.x, host.top - b.min.y, host.cz - b.center.z); scene.add(o); } else ok = !!tryWalls(o, otherWalls); note('Television', ok ? o : null, { id: 'Television_01', tries: host ? 1 : lastTries, why: WHY[k] + (host ? '; on top of furniture' : '') }); }
      if (k === 'vase') { const o = await loadModel('ceramic_vase_01'); const host = deskRc || cabRc || ns; if (host) { const b = bounds(o); o.position.set(host.cx + 0.15 - b.center.x, host.top - b.min.y, host.cz - b.center.z); scene.add(o); } note('Vase', host ? o : null, { id: 'ceramic_vase_01', why: WHY[k] }); }
      if (k === 'mirror' || k === 'wallclock') {
        const o = await loadModel(k === 'mirror' ? 'ornate_mirror_01' : 'wall_clock'); const wn = sideWalls[k === 'mirror' ? 0 : sideWalls.length - 1] || 'front';
        o.rotation.y = WALLROT[wn]; const b = bounds(o); const y = k === 'mirror' ? 0.7 : H - 0.5;
        const a = (r() - 0.5) * ((wn === 'front' ? W : D) - 1.6);
        const pw = wn === 'left' ? v3(-W / 2 + b.size.x / 2 + 0.01, 0, a) : wn === 'right' ? v3(W / 2 - b.size.x / 2 - 0.01, 0, a) : v3(a, 0, D / 2 - b.size.z / 2 - 0.01);
        o.position.set(pw.x - b.center.x, y - b.min.y, pw.z - b.center.z); scene.add(o);
        note(k === 'mirror' ? 'Mirror' : 'Wall clock', o, { id: k === 'mirror' ? 'ornate_mirror_01' : 'wall_clock', why: WHY[k] + `; on the ${wn} wall` });
      }
      if (k === 'ottoman') { const o = await loadModel('Ottoman_01'); const b = bounds(o); const rc = { x0: bedRect.cx - b.size.x / 2, x1: bedRect.cx + b.size.x / 2, z0: bedRect.z1 + 0.08, z1: bedRect.z1 + 0.08 + b.size.z }; const ok = !rects.some(q => over(rc, q, 0)); if (ok) { o.position.set(bedRect.cx - b.center.x, -b.min.y, bedRect.z1 + b.size.z / 2 + 0.08 - b.center.z); scene.add(o); rects.push(rc); } note('Ottoman', ok ? o : null, { id: 'Ottoman_01', why: WHY[k] + '; at the foot of the bed' }); }
    } catch (e) { console.warn('place', k, e); }
  }
  if (P.density > 0.25 || mix.warm > 0.3) {
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.0), new THREE.MeshStandardMaterial({ map: rugTex(P.rug, r), roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.rotation.z = Math.PI / 2 + (r() - 0.5) * 0.08; rug.position.set(bedRect.cx * 0.8, 0.004, Math.min(bedRect.z1 + 0.55, D / 2 - 0.8)); rug.receiveShadow = true; scene.add(rug);
    log.gen.push('rug (woven pattern drawn in code)');
  }

  /* environment light: a coarse copy of this room, so reflections and fill carry its colours */
  {
    const es = new THREE.Scene();
    const k = P.amb * 0.7 + Math.min(P.sunI, 7) * 0.035 + lampI * 0.08;
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), new THREE.MeshBasicMaterial({ color: srgb(P.wall).multiplyScalar(k), side: THREE.BackSide })); box.position.y = H / 2; es.add(box);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: srgb(P.floor).multiplyScalar(k * 0.9) })); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.01; es.add(fl);
    const wp = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: srgb(P.sky).multiplyScalar(P.skyI * 1.4), side: THREE.DoubleSide })); wp.position.copy(winCenter).addScaledVector(n, 0.05); wp.lookAt(winCenter.clone().add(n)); es.add(wp);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshBasicMaterial({ color: srgb(P.sunCol).multiplyScalar(Math.min(P.sunI, 7) * 0.25), side: THREE.DoubleSide })); sp.rotation.x = -Math.PI / 2; sp.position.set(patch.x, 0.02, patch.z); es.add(sp);
    for (const L of lights) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.7, 0.45).multiplyScalar(L.intensity * 0.4) })); s.position.copy(L.position); es.add(s); }
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.04).texture; pm.dispose();
  }

  const free = (x, z, pad = 0.28) => Math.abs(x) < W / 2 - pad && Math.abs(z) < D / 2 - pad && !rects.some(q => x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad);
  const update = t => { for (const f of updaters) f(t); };
  // v12: always two shadow-casting lamp lights (unused ones dark and tiny): the number of lights is part of every
  // shader, so rooms with 0, 1 or 2 lamps each had all their shaders compiled anew, and the page stopped meanwhile
  for (let k = lights.length; k < 2; k++) {
    const L = new THREE.PointLight(0x000000, 0, 0.01, 2); L.position.set(0, -3, 0); L.castShadow = true; L.shadow.mapSize.set(16, 16);
    L.userData.pad = true; scene.add(L);
  }
  return { scene, W, D, H, T, rects, free, update, winCenter, winWall, bedCenter: v3(bedRect.cx, 0.6, bedRect.cz), n, bedModel: bedPick.id, log };
}
