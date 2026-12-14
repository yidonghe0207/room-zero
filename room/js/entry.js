// Room Zero v5 · the entry page: one room, seen from above like an open shoebox, never the same for long.
// v12: as in v5 again, it closes its eyes and changes room by itself (every few seconds); drag the box to turn it
// round; a click (without dragging) takes its sentence to the writing page. The cover's rooms are presets, made the
// v5 way (word list, sharpened mix of the anchor rooms); the search starts after you write.
// It turns slowly. Every few seconds it closes its eyes (the line drawing, with its measurements), changes into
// the room of another sentence (the drawing stretches to the new size, then redraws), and opens them again on the
// new room, in its own light and film look. Click the box to step inside it; or write your own.
import * as THREE from 'three';

const MORE = [
  'A hotel room by the sea. The window stayed open all night and the curtains never stopped moving.',
  'Our first apartment: a mattress on the floor, boxes everywhere, and a lamp we bought on the way home.',
  'The hospital called at night. I sat on the edge of the bed with the light off until morning.',
  'My birthday party: ten friends squeezed into my tiny room, music, cake on the bed, we laughed until 3 am.',
];
const T_OPEN = 7.5, T_CLOSED = 2.6, T_MORPH = 2.2, FOV = 26, ELEV = THREE.MathUtils.degToRad(48);
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function createEntry(api) {
  const { pipe } = api;
  const LIST = [...api.EXAMPLES, ...MORE];
  const root = document.getElementById('entry'); root.classList.add('shoebox');
  root.innerHTML = `
    <div class="c tl">Room Zero</div>
    <button class="c tr eyes" type="button" id="enNext" title="Close your eyes and see another room (→ key)"><i></i><span id="enEyes">Eyes open</span><span class="nx">· Next room →</span></button>
    <p class="c bl" id="enLine"></p>
    <div class="c br"><div class="enHint">drag to turn the room · click it to start from its sentence</div><button type="button" id="enWrite">Write a room <span aria-hidden="true">→</span></button></div>`;
  const line = root.querySelector('#enLine'), eyesLbl = root.querySelector('#enEyes'), notes = document.getElementById('notes');
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
  let on = false, busy = false, wantIn = false, raf = 0, idx = 0, cur = null, next = null, mode = 'wait', t0 = 0, last = 0, az = 0, demoT = 0, wantNext = false;   // the cover changes room only when you ask
  const mouse = [0, 0], sm = [0, 0];
  // drag to turn: an offset on top of the slow turn, kept after you let go; the room waits a little before it changes
  const drag = { az: 0, el: 0, on: false, moved: 0, x: 0, y: 0, id: -1, last: -1e9 };
  root.addEventListener('pointerdown', e => {
    if (e.target !== root || !on || e.button !== 0) return;
    e.preventDefault();                                               // no text selection while turning
    Object.assign(drag, { on: true, moved: 0, x: e.clientX, y: e.clientY, id: e.pointerId });
    try { root.setPointerCapture(e.pointerId); } catch (_) {}
  });
  root.addEventListener('pointermove', e => {
    if (!drag.on || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 5) { root.classList.add('dragging'); drag.last = performance.now(); }
    drag.az -= dx * 0.0065;
    drag.el = Math.max(-0.5, Math.min(0.55, drag.el + dy * 0.0045));
  });
  const endDrag = e => { if (!drag.on || (e && e.pointerId !== drag.id)) return; drag.on = false; root.classList.remove('dragging'); if (drag.moved > 5) drag.last = performance.now(); };
  root.addEventListener('pointerup', endDrag); root.addEventListener('pointercancel', endDrag);
  const resting = now => !drag.on && now - drag.last > 3500;      // the room changes only while nobody is turning it

  const askNext = () => { if (on && !busy && !wantIn) { wantNext = true; root.classList.add('asking'); } };
  root.querySelector('#enNext').addEventListener('click', e => { e.stopPropagation(); askNext(); });
  addEventListener('keydown', e => { if (on && e.code === 'ArrowRight' && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); askNext(); } });
  root.querySelector('#enWrite').addEventListener('click', e => { e.stopPropagation(); if (on && !busy) api.write(); });
  root.querySelector('.c.br').addEventListener('click', e => e.stopPropagation());
  root.addEventListener('click', e => { if (drag.moved > 5) { drag.moved = 0; return; } if (e.target === root && on && !busy && cur) api.write(cur.text); });   // its sentence, to the writing page
  addEventListener('pointermove', e => { mouse[0] = e.clientX / innerWidth * 2 - 1; mouse[1] = e.clientY / innerHeight * 2 - 1; });
  addEventListener('resize', () => { if (on && !busy) api.sizeCanvas(); });

  /* a room for the box: built out of sight, then opened up — ceiling and the two near walls come off */
  async function make(text) {
    const B = await api.prepare(text, { meter: false });
    const R = B.room;
    const side = R.winWall === 'left' ? 1 : R.winWall === 'right' ? -1 : (B.seed % 2 ? 1 : -1);
    return { B, text, side, fog: R.scene.fog, fogD: R.scene.fog && R.scene.fog.density, cut: ['ceiling', 'front', side > 0 ? 'right' : 'left'], drawing: null, opened: false };
  }
  function openUp(X, open) {
    const R = X.B.room, cut = new Set(X.cut);
    R.scene.traverse(o => {
      if (o.isLight && o.shadow) o.shadow.camera.layers.enable(1);        // what is cut away still casts its shadow
      if (o.userData.sky) { o.layers.set(open ? 2 : 0); return; }
      let k = o.userData.ceiling ? 'ceiling' : null; for (let q = o; q && !k; q = q.parent) if (q.userData.wall) k = q.userData.wall; if (!k && o.userData.cutWith) k = o.userData.cutWith;
      if (k && cut.has(k) && o.isMesh) o.layers.set(open ? 1 : 0);
    });
    if (X.fog) X.fog.density = open ? 0 : X.fogD;     // v12: thinned, not removed (one set of shaders, not two)
    X.opened = open;
  }
  function drawingOf(X) {
    if (X.drawing) return X.drawing;
    const d = new api.Drawing(X.B.room).build(), g = new THREE.Group(), cut = new Set(X.cut);
    for (const c of [...d.scene.children]) { g.add(c); if (c.userData.cut && cut.has(c.userData.cut)) c.visible = false; }
    d.scene.add(g); d.group = g;
    d.mats = []; g.traverse(o => { if (o.isLineSegments) { o.material.transparent = true; d.mats.push([o.material, o.material.opacity]); } });
    X.drawing = d; return d;
  }
  function dispose(X) {
    if (!X || X === handed) return;
    X.B.room.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.isLight && o.shadow && o.shadow.map) o.shadow.dispose();
    });
    if (X.B.room.scene.environment) X.B.room.scene.environment.dispose();
  }
  let handed = null;
  // v12: turned round by hand, the box always has the two walls nearest the camera taken off (a doll's house), so you
  // look in from any side. front = +z, right = +x (the cover's first view looks in over the front and one side)
  function setCut(X, a) {
    const c = Math.cos(a), s = Math.sin(a);
    if (Math.abs(c) < 0.12 || Math.abs(s) < 0.12) return;           // on a corner: keep what it has (no flicker)
    const want = ['ceiling', c > 0 ? 'front' : 'back', s > 0 ? 'right' : 'left'];
    if (want.join() === X.cut.join()) return;
    const was = X.opened; if (was) openUp(X, false);
    X.cut = want; if (was) openUp(X, true);
    if (X.drawing) { const cut = new Set(want); for (const ch of X.drawing.group.children) ch.visible = !(ch.userData.cut && cut.has(ch.userData.cut)); }
  }

  /* the camera: high, a long lens, turning slowly about the room; the box sits a little above the middle */
  function aimAt(X, a, now, k = 1, Y = null) {
    const R = X.B.room, W = Y ? lerp(R.W, Y.B.room.W, k) : R.W, D = Y ? lerp(R.D, Y.B.room.D, k) : R.D, H = Y ? lerp(R.H, Y.B.room.H, k) : R.H;
    const A = innerWidth / innerHeight, t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = (0.56 * Math.hypot(W, D) + 0.35 * H) / t / Math.min(1, A / 1.15);
    const el = ELEV + drag.el - sm[1] * 0.08, azz = a + drag.az + sm[0] * 0.12;
    cam.aspect = A; cam.position.set(Math.sin(azz) * Math.cos(el) * dist, H * 0.3 + Math.sin(el) * dist, Math.cos(azz) * Math.cos(el) * dist);
    cam.lookAt(0, H * 0.3 - 0.06 * dist * t * 2, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  const azOf = (X, s) => X.side * THREE.MathUtils.degToRad(38) + Math.sin(s * 0.11) * 0.32;

  function show(X, now, vis) {
    api.applyLook(X.B);
    X.B.room.update(now / 1000);
    pipe.R.setClearColor(0xffffff, 1);
    const R = X.B.room;
    pipe.render(R.scene, cam, { edge: 0.002, exposure: X.B.exposure * 1.2, focus: cam.position.distanceTo(new THREE.Vector3(0, R.H * 0.3, 0)), aperture: 0.12, base: 0.35, vis, seed: X.B.seed % 97, time: now / 1000, mask: true });
  }
  function sketch(d, w, h) {
    pipe.drawPlain(d.scene, cam);
    d.update(cam, w, h);
  }

  async function blink(to) {
    document.body.classList.add('blink');
    await sleep(260);
    document.body.classList.toggle('closed', to === 'closed');
    eyesLbl.textContent = to === 'closed' ? 'Eyes closed' : 'Eyes open';
    await sleep(90);
    document.body.classList.remove('blink');
  }
  function setLine(text) {
    line.classList.add('off');
    setTimeout(() => { line.textContent = text; line.classList.remove('off'); }, 600);
  }

  // the next room is made while this one is shown
  function queue() {
    if (next) return;
    const text = LIST[idx++ % LIST.length];
    next = { pending: make(text).then(X => { if (!on) { dispose(X); next = null; return; } next = X; }, e => { console.error(e); next = null; }) };
  }
  const ready = X => X && X.B && !X.pending;

  function loop(now) {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;
    // v13: the quality governor counts the frames with the room's eyes open (the line drawing costs next to nothing)
    // and only while nothing is being built or fetched: on a first visit the page is busy unpacking furniture, which a
    // smaller picture would not make any quicker
    const settled = mode === 'open' && cur && (!next || (ready(next) && next.B.exposure != null));
    if (api.govern) { if (settled) api.govern(raw); else api.govern.pause(0.5); }
    sm[0] += (mouse[0] - sm[0]) * 0.04; sm[1] += (mouse[1] - sm[1]) * 0.04;
    const r = document.getElementById('cv').getBoundingClientRect();
    // a room that has just been built is metered here, in the same frame that is then drawn over it
    // v12: metered over a few frames, read back without stopping the turning room
    if (ready(next) && next.B.exposure == null) {
      if (!next.job) next.job = api.meterJob(next.B);
      next.job.step();
      if (next.job.ex != null) { next.B.exposure = next.job.ex; openUp(next, true); }
    }
    if (!cur) {
      if (ready(next) && next.B.exposure != null) { cur = next; next = null; queue(); mode = 'open'; t0 = now; az = azOf(cur, now / 1000); setLine(cur.text); }
      else { pipe.clearToPaper(); return; }        // (the metering views are drawn in a corner: not seen)
    }
    const s = (now - t0) / 1000, clock = now / 1000;
    if (mode !== 'morph') setCut(cur, az + drag.az + sm[0] * 0.12);
    if (wantIn && !busy && (mode === 'open' || mode === 'closed' || mode === 'held')) { wantIn = false; step(); return; }
    if (mode === 'open') {
      az = lerp(az, azOf(cur, clock), 1 - Math.exp(-dt * 1.5));
      aimAt(cur, az, now);
      show(cur, now, 0.98 * ease(s / 2.2));
      if (s > 2.5 && ready(next) && next.B.exposure != null && !next.drawing) drawingOf(next);     // ahead of time, so closing is instant
      if ((wantNext || (s > T_OPEN && resting(now))) && ready(next) && next.B.exposure != null && !busy) {   // every few seconds, as in v5, or when you ask
        wantNext = false; root.classList.remove('asking');
        drawingOf(cur); drawingOf(next); cur.drawing.mount(notes);
        mode = 'closing'; t0 = now;
        blink('closed').then(() => { if (mode === 'closing') { mode = 'closed'; t0 = performance.now(); } });
      }
    } else if (mode === 'closing') {
      aimAt(cur, az, now); show(cur, now, 0.98);
    } else if (mode === 'closed') {
      az = lerp(az, azOf(cur, clock), 1 - Math.exp(-dt * 1.5));
      aimAt(cur, az, now); sketch(cur.drawing, r.width, r.height);
      if (s > T_CLOSED) { mode = 'morph'; t0 = now; notes.style.transition = 'opacity .4s'; notes.style.opacity = 0; }
    } else if (mode === 'morph') {
      // the drawing stretches to the next room's size, then the next room's lines come in over it
      const k = ease(Math.min(1, s / (T_MORPH * 0.6))), f = ease((s / T_MORPH - 0.5) / 0.5);
      const A = cur.B.room, Bn = next.B.room, da = cur.drawing, db = next.drawing;
      da.group.scale.set(lerp(1, Bn.W / A.W, k), lerp(1, Bn.H / A.H, k), lerp(1, Bn.D / A.D, k));
      db.group.scale.set(1, 1, 1);
      az = lerp(az, azOf(next, clock), 1 - Math.exp(-dt * 1.2));
      aimAt(cur, az, now, k, next);
      if (!db.mixed) { db.mixed = new THREE.Scene(); }
      const mix = db.mixed;
      if (da.group.parent !== mix) { mix.add(da.group); mix.add(db.group); }
      for (const [m, o] of da.mats) m.opacity = o * (1 - f);
      for (const [m, o] of db.mats) m.opacity = o * f;
      da.group.traverse(o => { if (o.isMesh) o.visible = f < 0.5 && !(o.userData.cut && cur.cut.includes(o.userData.cut)); });
      db.group.traverse(o => { if (o.isMesh) o.visible = f >= 0.5 && !(o.userData.cut && next.cut.includes(o.userData.cut)); });
      pipe.drawPlain(mix, cam);
      if (s > T_MORPH) {
        mix.remove(da.group); mix.remove(db.group); db.scene.add(db.group);
        for (const [m, o] of db.mats) m.opacity = o;
        db.group.traverse(o => { if (o.isMesh) o.visible = !(o.userData.cut && next.cut.includes(o.userData.cut)); });
        const old = cur; cur = next; next = null; dispose(old); queue();
        db.mount(notes); notes.style.opacity = 1;
        setLine(cur.text);
        mode = 'held'; t0 = now;
      }
    } else if (mode === 'held') {
      aimAt(cur, az, now); sketch(cur.drawing, r.width, r.height);
      if (s > 0.9) {
        mode = 'opening'; t0 = now;
        blink('open').then(() => { if (mode === 'opening') { mode = 'open'; t0 = performance.now() - 600; } });
      }
    } else if (mode === 'opening') {
      aimAt(cur, az, now); sketch(cur.drawing, r.width, r.height);
    }
  }

  /* step into the room in the box: eyes close, the room is put back together, and you stand where its kept view was */
  async function step() {
    if (!on || busy || !cur) return;
    busy = true; clearTimeout(demoT);
    const X = cur;
    document.body.classList.add('blink');
    await sleep(300);
    on = false; cancelAnimationFrame(raf);
    openUp(X, false); handed = X; cur = null;
    document.body.classList.remove('closed'); notes.innerHTML = ''; notes.style.opacity = '';
    api.enterRoom(X.B, null, { developed: false });
    await sleep(200);
    document.body.classList.remove('blink');
    busy = false;
  }

  function start() {
    on = true; busy = false; wantIn = false; wantNext = false; root.classList.remove('asking'); mode = 'wait'; handed = null; root.classList.remove('going'); last = performance.now();
    document.body.classList.remove('closed'); eyesLbl.textContent = 'Eyes open';
    line.textContent = ''; notes.innerHTML = ''; notes.style.opacity = '';
    api.sizeCanvas(); pipe.clearToPaper();
    const fr = document.getElementById('frame'); fr.classList.add('on');
    if (cur) { dispose(cur); cur = null; }
    queue();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function stop() {
    on = false; cancelAnimationFrame(raf); clearTimeout(demoT);
    document.body.classList.remove('closed'); notes.innerHTML = ''; notes.style.opacity = '';
    if (cur && cur !== handed) { dispose(cur); cur = null; }
    if (!handed) document.getElementById('frame').classList.remove('on');
  }
  window.RZE = { get cur() { return cur; }, get next() { return next; }, get mode() { return mode; }, cam };
  return { start, stop };
}
