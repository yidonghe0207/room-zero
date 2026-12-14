// Room Zero · eyes closed.
// The same room as a line drawing: hidden-line edges of every surface, a half-metre floor grid, the room's
// dimensions, and a label on each object the machine placed (what it chose, from how many, after how many tries).
import * as THREE from 'three';

const ACCENT = 0xff3d00;
const fmt = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
export const nice = id => String(id || '').replace(/_\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase());
const deg = r => { let d = Math.round(THREE.MathUtils.radToDeg(r)) % 360; if (d < 0) d += 360; return d; };

// number every decision and measure where each placed object ended up (also used by the process sheet)
export function measureItems(log) {
  const box = new THREE.Box3();
  log.items.forEach((it, i) => {
    it.no = String(i + 1).padStart(2, '0');
    if (!it.obj) return;
    it.obj.updateMatrixWorld(true); box.setFromObject(it.obj);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    it.at = { x: c.x, y: box.min.y, z: c.z, w: s.x, d: s.z, h: s.y, rot: deg(it.obj.rotation.y), top: box.max.y, min: box.min.clone(), max: box.max.clone() };
  });
}

// v7: the edges of a model are worked out once and kept, so a room that reuses a bed or a chair draws at once
const EDGES = new WeakMap();
function edgesOf(g, angle) {
  let e = EDGES.get(g);
  if (!e || e.angle !== angle) { e = { angle, geo: new THREE.EdgesGeometry(g, angle) }; EDGES.set(g, e); }
  return e.geo;
}

// v13: the outline. EdgesGeometry only draws creases (where two faces meet at an angle), so a soft thing (a mattress,
// a quilt, a round lamp base) had no lines at all, only the white that hid what was behind it. Each piece of furniture
// now also gets its back faces drawn in ink, pushed out one pixel on the screen along their normals: where the object
// ends, that pixel shows past its front faces, which gives the contour (and inner contours, where one part of an
// object passes in front of another) at one pixel, like the other lines.
const HULL_V = `uniform vec2 res; uniform float px;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 d = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy * res;
  float l = length(d);
  if (l > 1e-6) p.xy += d / l * (2.0 * px / res) * p.w;
  gl_Position = p;
}`;
const HULL_F = `uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }`;
const RES = new THREE.Vector2(1, 1);
function hullMat(ink) {
  const m = new THREE.ShaderMaterial({ uniforms: { color: { value: ink.color }, res: { value: RES }, px: { value: 1 } }, vertexShader: HULL_V, fragmentShader: HULL_F, side: THREE.BackSide,
    polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 });   // pushed back as far as the white (thin parts stay white)
  return m;
}
// the size of whatever is being drawn into, in pixels (the outline is one of them wide)
function sizeFrom(r) { const t = r.getRenderTarget(); if (t) RES.set(t.width, t.height); else r.getDrawingBufferSize(RES); }

export class Drawing {
  constructor(room) { this.room = room; this.scene = null; this.labels = []; this.dims = []; }

  build() {
    const room = this.room, { W, D, H } = room, sc = new THREE.Scene();
    // v13: pushed further back (was 1, 2; 2.5, 8 let hidden lines under the floor through): edges that lie on a face were drawn half hidden by it, as dashes
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4, side: THREE.DoubleSide });
    const ink = new THREE.LineBasicMaterial({ color: 0x141414 });
    // the black / white toggle: white paper with black ink, or the other way round
    const gridMat = new THREE.LineBasicMaterial({ color: 0xd6d6d6 });
    this.tint = () => {
      const dark = window.RZTheme && window.RZTheme.dark();
      if (dark) { white.color.setRGB(11 / 255, 11 / 255, 11 / 255, THREE.LinearSRGBColorSpace); ink.color.setRGB(0.9, 0.9, 0.9, THREE.LinearSRGBColorSpace); gridMat.color.setRGB(0.2, 0.2, 0.2, THREE.LinearSRGBColorSpace); }
      else { white.color.set(0xffffff); ink.color.set(0x141414); gridMat.color.set(0xd6d6d6); }
    };
    this.tint(); addEventListener('rz-theme', this.tint);
    room.scene.updateMatrixWorld(true);
    const hull = hullMat(ink), furniture = new Set();
    for (const it of room.log.items) if (it.obj) it.obj.traverse(o => { if (o.isMesh) furniture.add(o); });
    room.scene.traverse(o => {
      if (!o.isMesh || !o.visible || !o.geometry) return;
      const m = o.material;
      if (!m || m.isShaderMaterial || (m.transparent && m.opacity < 0.2) || (m.isMeshBasicMaterial && m.fog === false)) return;   // beams, glass, sky
      const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      let cut = o.userData.ceiling ? 'ceiling' : null; for (let q = o; q && !cut; q = q.parent) if (q.userData.wall) cut = q.userData.wall;
      const occ = new THREE.Mesh(g, white); occ.matrixAutoUpdate = false; occ.matrix.copy(o.matrixWorld); occ.userData.cut = cut; sc.add(occ);
      const ls = new THREE.LineSegments(edgesOf(g, tris > 15000 ? 50 : 28), ink); ls.matrixAutoUpdate = false; ls.matrix.copy(o.matrixWorld); ls.userData.cut = cut; sc.add(ls);
      // a closed piece of furniture (one-sided faces, with normals) gets the outline; open, two-sided surfaces
      // (leaves, cloth) would show their whole back in ink, so they keep only their edges
      if (furniture.has(o) && g.attributes.normal && m.side !== THREE.DoubleSide) {
        const h = new THREE.Mesh(g, hull); h.matrixAutoUpdate = false; h.matrix.copy(o.matrixWorld); h.userData.cut = cut; h.userData.hull = true;
        h.onBeforeRender = sizeFrom; sc.add(h);
      }
    });

    // half-metre grid on the floor
    const gp = [];
    for (let x = -W / 2; x <= W / 2 + 1e-6; x += 0.5) gp.push(x, 0.004, -D / 2, x, 0.004, D / 2);
    for (let z = -D / 2; z <= D / 2 + 1e-6; z += 0.5) gp.push(-W / 2, 0.004, z, W / 2, 0.004, z);
    const grid = new THREE.BufferGeometry(); grid.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    sc.add(new THREE.LineSegments(grid, gridMat));

    // footprints of what was placed, and the labels that go with them
    const fp = [];
    this.labels = [];
    if (!room.log.items.every(it => it.no)) measureItems(room.log);
    for (const it of room.log.items) {
      if (!it.at) continue;
      const a = it.at, y = 0.006, x0 = a.min.x, x1 = a.max.x, z0 = a.min.z, z1 = a.max.z;
      fp.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
      this.labels.push({ it, anchor: new THREE.Vector3(a.x, a.top, a.z) });
    }
    const fpg = new THREE.BufferGeometry(); fpg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    sc.add(new THREE.LineSegments(fpg, new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.55 })));

    // dimensions, drawn over everything
    const dp = [], tick = 0.07, o = 0.1;
    const seg = (a, b) => dp.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const wA = V(-W / 2, 0.01, -D / 2 + o), wB = V(W / 2, 0.01, -D / 2 + o);
    seg(wA, wB); seg(V(wA.x, 0.01, wA.z - tick), V(wA.x, 0.01, wA.z + tick)); seg(V(wB.x, 0.01, wB.z - tick), V(wB.x, 0.01, wB.z + tick));
    const side = room.winWall === 'left' ? 1 : -1, xs = side * (W / 2 - o);
    const dA = V(xs, 0.01, -D / 2), dB = V(xs, 0.01, D / 2);
    seg(dA, dB); seg(V(xs - tick, 0.01, dA.z), V(xs + tick, 0.01, dA.z)); seg(V(xs - tick, 0.01, dB.z), V(xs + tick, 0.01, dB.z));
    const hx = -side * (W / 2 - o), hA = V(hx, 0, -D / 2 + o), hB = V(hx, H, -D / 2 + o);
    seg(hA, hB); seg(V(hx - tick, 0, hA.z), V(hx + tick, 0, hA.z)); seg(V(hx - tick, H, hA.z), V(hx + tick, H, hA.z));
    const wl = room.log.window, n = room.n, rt = new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const wc = wl.center.clone().addScaledVector(n, 0.03);
    const wl0 = wc.clone().addScaledVector(rt, -wl.w / 2).setY(wl.sill + wl.h + 0.12), wl1 = wc.clone().addScaledVector(rt, wl.w / 2).setY(wl.sill + wl.h + 0.12);
    seg(wl0, wl1);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    const dl = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false })); dl.renderOrder = 10; sc.add(dl);
    this.dims = [
      { p: wA.clone().lerp(wB, 0.5), t: `W ${W.toFixed(2)} m` },
      { p: dA.clone().lerp(dB, 0.5), t: `D ${D.toFixed(2)} m` },
      { p: hA.clone().lerp(hB, 0.5), t: `H ${H.toFixed(2)} m` },
      { p: wl0.clone().lerp(wl1, 0.5), t: `Window ${wl.w.toFixed(2)} × ${wl.h.toFixed(2)} m · sill ${wl.sill.toFixed(2)}` },
    ];
    this.scene = sc;
    return this;
  }

  /* the label layer: one div per label, one svg for the leaders */
  mount(layer) {
    this.layer = layer; layer.innerHTML = '';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'leaders'); layer.appendChild(this.svg);
    for (const L of this.labels) {
      const it = L.it, a = it.at, d = document.createElement('div'); d.className = 'tag';
      const nc = it.cands ? it.cands.length : 1;
      d.innerHTML = `<b><span>${it.no}</span>${it.slot}</b><i>${nice(it.id)}</i>` +
        `<em>x ${fmt(a.x)}  z ${fmt(a.z)} m</em>` +
        `<em>${nc > 1 ? `picked 1 of ${nc}` : 'only option'} · try ${it.tries}</em>`;
      layer.appendChild(d); L.el = d; L.line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); this.svg.appendChild(L.line);
    }
    for (const dm of this.dims) { const d = document.createElement('div'); d.className = 'dim'; d.textContent = dm.t; layer.appendChild(d); dm.el = d; }
  }

  update(cam, w, h) {
    const v = new THREE.Vector3(), placed = [];
    const proj = p => { v.copy(p).project(cam); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 ? [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h] : null; };
    const hit = r => placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    for (const dm of this.dims) {
      const s = proj(dm.p);
      if (!s) { dm.el.style.opacity = 0; continue; }
      dm.el.style.opacity = 1; dm.el.style.transform = `translate(${s[0] | 0}px,${s[1] | 0}px) translate(-50%,-50%)`;
      const r = dm.el.getBoundingClientRect(); placed.push([r.left, r.top, r.right, r.bottom]);
    }
    const near = this.labels.map(L => ({ L, s: proj(L.anchor), dist: L.anchor.distanceTo(cam.position) })).sort((a, b) => a.dist - b.dist);
    let shown = 0;
    for (const { L, s } of near) {
      const el = L.el;
      if (!s || shown >= 9) { el.style.opacity = 0; L.line.setAttribute('d', ''); continue; }
      const bw = el.offsetWidth, bh = el.offsetHeight, flip = s[0] > w * 0.7;
      let x = flip ? s[0] - 34 - bw : s[0] + 34, y = s[1] - 46 - bh, ok = false;
      for (let k = 0; k < 14 && !ok; k++) {
        const r = [x - 4, y - 4, x + bw + 4, y + bh + 4];
        if (y > 48 && y + bh < h - 52 && x > 8 && x + bw < w - 8 && !hit(r)) { ok = true; placed.push(r); break; }
        y += (k % 2 ? -1 : 1) * (k + 1) * 22;
      }
      if (!ok) { el.style.opacity = 0; L.line.setAttribute('d', ''); continue; }
      shown++;
      el.style.opacity = 1; el.style.transform = `translate(${x | 0}px,${y | 0}px)`;
      const ex = flip ? x + bw : x, ey = y + bh;
      L.line.setAttribute('d', `M${s[0] | 0},${s[1] | 0} L${ex | 0},${ey | 0} M${(s[0] | 0) - 2.5},${s[1] | 0} a2.5,2.5 0 1,0 5,0 a2.5,2.5 0 1,0 -5,0`);
    }
  }
}
