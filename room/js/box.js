// Room Zero v11 · the box. The cover's open shoebox (seen from above, ceiling and two near walls taken off, turning
// slowly) becomes the stage of every page after it: an empty wire box while you write and while the text is read,
// then each candidate room the search tries, one after another in the same box, then the room it kept.
import * as THREE from 'three';

const FOV = 26, ELEV = THREE.MathUtils.degToRad(48);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const ink = () => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#0b0b0b');

export class Box {
  constructor(pipe) {
    this.pipe = pipe; this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
    this.dims = [4, 4.5, 2.8]; this.az = THREE.MathUtils.degToRad(38); this.on = false; this.raf = 0;
    this.cur = null; this.t0 = 0; this.mouse = [0, 0]; this.sm = [0, 0]; this.after = null;
    this.side = 1; this.vis = 0.98; this.look = null; this.exposure = 1;
    addEventListener('pointermove', e => { this.mouse[0] = e.clientX / innerWidth * 2 - 1; this.mouse[1] = e.clientY / innerHeight * 2 - 1; });
    this.empty = this.wire(4, 4.6, 2.8);
  }
  // the empty box: its edges only
  wire(W, D, H) {
    const s = new THREE.Scene(), g = new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D));
    const m = new THREE.LineBasicMaterial({ color: ink(), transparent: true, opacity: 0.85 });
    const l = new THREE.LineSegments(g, m); l.position.y = H / 2; s.add(l);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: ink(), transparent: true, opacity: 0.035, depthWrite: false })); fl.rotation.x = -Math.PI / 2; s.add(fl);
    s.userData = { W, D, H, line: l, mat: m };
    addEventListener('rz-theme', () => { m.color.copy(ink()); fl.material.color.copy(ink()); });
    return s;
  }
  /* show a room in the box. opts: { exposure, look (shader params, or null = no film look yet), seed } */
  show(room, opts = {}) {
    if (this.cur && this.cur !== room) this.close(this.cur);
    this.cur = room; this.t0 = performance.now();
    this.exposure = opts.exposure ?? this.exposure; this.look = opts.look ?? null; this.seed = opts.seed ?? 0;
    this.side = room.winWall === 'left' ? 1 : room.winWall === 'right' ? -1 : this.side;
    this.open(room);
    this.pipe.R.shadowMap.needsUpdate = true;
    this.develop = opts.develop ?? 0.45;
  }
  showEmpty() { if (this.cur) this.close(this.cur); this.cur = null; this.t0 = performance.now(); }
  // ceiling, the front wall and one side wall go to layer 1 (not drawn, still casting shadows)
  cutOf(room) { return new Set(['ceiling', 'front', this.side > 0 ? 'right' : 'left']); }
  open(room, open = true) {
    const cut = this.cutOf(room);
    if (!room.userData) room.userData = {};
    // v12: the fog is thinned to nothing rather than taken away: with and without fog are two sets of shaders, and
    // every new room would have both compiled (the page stops while they compile)
    const fog = room.scene.fog;
    if (fog && room.userData.fogD === undefined) room.userData.fogD = fog.density;
    room.scene.traverse(o => {
      if (o.isLight && o.shadow) o.shadow.camera.layers.enable(1);
      if (o.userData.sky) { o.layers.set(open ? 2 : 0); return; }
      let k = o.userData.ceiling ? 'ceiling' : null; for (let q = o; q && !k; q = q.parent) if (q.userData.wall) k = q.userData.wall; if (!k && o.userData.cutWith) k = o.userData.cutWith;
      if (k && cut.has(k) && o.isMesh) o.layers.set(open ? 1 : 0);
    });
    if (fog) fog.density = open ? 0 : room.userData.fogD;
    room.userData.open = open;
  }
  close(room) { if (room && room.userData && room.userData.open) this.open(room, false); }
  // run a function with the room shown put back together (for rendering it from inside)
  closed(fn) { const r = this.cur; if (r) this.close(r); try { return fn(); } finally { if (r && this.cur === r) this.open(r, true); } }
  release() { const r = this.cur; if (r) this.close(r); this.cur = null; return r; }

  aim(now) {
    const k = 1 - Math.exp(-this.dt * 2.2), d = this.cur ? [this.cur.W, this.cur.D, this.cur.H] : [this.empty.userData.W, this.empty.userData.D, this.empty.userData.H];
    this.dims = this.dims.map((v, i) => lerp(v, d[i], k));
    const [W, D, H] = this.dims, A = innerWidth / innerHeight, t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = (0.56 * Math.hypot(W, D) + 0.35 * H) / t / Math.min(1, A / 1.15) * (this.zoom || 1);
    const want = this.side * THREE.MathUtils.degToRad(38) + Math.sin(now / 1000 * 0.11) * 0.32;
    this.az = lerp(this.az, want, 1 - Math.exp(-this.dt * 1.2));
    const el = ELEV - this.sm[1] * 0.08, azz = this.az + this.sm[0] * 0.12, c = this.cam;
    c.aspect = A; c.position.set(Math.sin(azz) * Math.cos(el) * dist, H * 0.3 + Math.sin(el) * dist, Math.cos(azz) * Math.cos(el) * dist);
    c.lookAt(0, H * 0.3 - 0.06 * dist * t * 2, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  frame(now) {
    this.dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now;
    this.sm[0] += (this.mouse[0] - this.sm[0]) * 0.04; this.sm[1] += (this.mouse[1] - this.sm[1]) * 0.04;
    this.aim(now);
    const P = this.pipe, R = P.R;
    if (!this.cur) {
      const e = this.empty, u = e.userData, s = (now - this.t0) / 1000;
      u.mat.opacity = 0.2 + 0.65 * ease(s / 0.8) * (this.pulse ? 0.75 + 0.25 * Math.cos(now / 1000 * 2.4) : 1);
      P.drawPlain(e, this.cam);
    } else {
      const s = (now - this.t0) / 1000, room = this.cur;
      if (this.look) for (const [k, v] of Object.entries(this.look)) if (P.filter.uniforms['u_' + k]) P.filter.uniforms['u_' + k].value = v;
      P.bypass = !this.look;
      R.setClearColor(0xffffff, 1);
      room.update && room.update(now / 1000);
      const vis = lerp(this.develop, 0.98, ease(s / 0.9));
      P.render(room.scene, this.cam, { edge: 0.002, exposure: this.exposure * 1.2, focus: this.cam.position.distanceTo(new THREE.Vector3(0, room.H * 0.3, 0)), aperture: 0.12, base: 0.35, vis, seed: this.seed % 97, time: now / 1000, mask: true });
      P.bypass = false;
    }
    if (this.after) this.after(this.cam, now);
  }
  start() {
    if (this.on) return; this.on = true; this.last = 0;
    // v12: while the search is working (isBusy, set by the page) the box draws at most 30 times a second, leaving the graphics card
    // time for the search's own views
    const loop = now => {
      if (!this.on) return; this.raf = requestAnimationFrame(loop);
      if (this.isBusy && this.isBusy() && now - (this.drawn || 0) < 31) return;
      if (this.govern && this.drawn) this.govern((now - this.drawn) / 1000);      // v13: the page's quality governor
      this.drawn = now; this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.on = false; cancelAnimationFrame(this.raf); }
  // where a point of the room is on the screen, in CSS pixels
  project(v, rect) { const p = v.clone().project(this.cam); return [(p.x + 1) / 2 * rect.width, (1 - p.y) / 2 * rect.height, p.z]; }
}
