// Room Zero v11 · the sequence, in the language of the shoebox cover: a white page, the box in the middle, four
// corners of type. 00 the cover (entry.js) -> 01 write -> 02 read (a small language model on this computer reads
// six emotions) -> 03-07 the search: the box tries rooms one after another, and a judge (an image classifier)
// keeps, at each step, the one whose views show the text's emotions best: 03 size & light, 04 layout,
// 05 furniture, 06 the view, 07 the film look -> 08 walk inside -> 09 what remains.
// Nothing moves on by itself: every step waits for Next (Enter); Back (Esc) goes one step back.
import * as THREE from 'three';
import { EMO, readText, readSpans, constraints, marks, hash, rng, reader, fromLexicon } from './emotion.js';
import { roomParams, chooseFilm, buildRoom, disposeRoom, loadModel, ALL_MODELS } from './room.js';
import { Pipeline, features, scoreViews, LOOK_NAMES } from './render.js';
import { Sound } from './sound.js';
import { Drawing, measureItems } from './drawing.js';
import { processSheet } from './process.js';
import { howSheet } from './how.js';
import { createEntry } from './entry.js';
import { Box } from './box.js';
import { Search, STAGES, budgetFor, camFrom as camAt } from './search.js';
import { SIX } from './text.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const frame = () => new Promise(r => requestAnimationFrame(r));
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let DEV = /dev/.test(location.hash), DEMO = /demo/.test(location.hash);   // #demo only types an example sentence for you; every step still waits for your click
addEventListener('hashchange', () => { DEV = /dev/.test(location.hash); });

const EXAMPLES = [
  "After he left, the room was half empty. I still sleep on the left side of the bed; the pillow on the right hasn't been touched in three months. The alarm clock still rings at seven every day.",
  'Sunday afternoon. Mom is making soup in the kitchen, sunlight falls across the bed with the old blanket, and the cat is asleep at my feet.',
  'The year I studied for my exams, I lived in a cubicle with no window. The ceiling was low, the bulb stayed on all night, and the neighbours argued through the wall.',
  'I woke at five in the morning. The wind lifted the curtains, a light rain was falling outside, and there was no one downstairs yet.',
  'After my grandmother died, I went back to clear out her room. A photo of me as a child was still tucked into the mirror.',
];
const GRID = 7;            // 7 x 7 views
const WALK = 14;           // metres of walking (only for the walk's own easing now: nothing wears away)
const PAD = 0.2;           // how close you may walk to a wall or a piece of furniture
const QUALITY = [
  { budget: 2.1e6, taps: 40, msaa: 4 },
  { budget: 1.5e6, taps: 28, msaa: 4 },
  { budget: 1.05e6, taps: 20, msaa: 2 },
  { budget: 0.8e6, taps: 16, msaa: 0 },
  { budget: 0.6e6, taps: 12, msaa: 0 },
  { budget: 0.42e6, taps: 10, msaa: 0 },
];
// v13: a first visit starts one step below the top (the governor climbs or drops from there within seconds)
let qLevel = Math.min(QUALITY.length - 1, Math.max(0, +(localStorage.getItem('rz.quality') ?? 1) || 0));
// the nine steps, as the top-left corner names them
const STEPS = [['01', 'Write'], ['02', 'Read'], ...STAGES.map(s => [s.no, s.name]), ['08', 'Walk'], ['09', 'Remain']];
const EMO_LABEL = Object.fromEntries(EMO);

const sound = new Sound();
const pipe = new Pipeline($('#cv'));
const box = new Box(pipe); box.isBusy = () => S.running;
let MODEL = { film: [], palette: [], filter: [] }, YEARS = {}, LONELY = { weights: {} }, PALETTES = [], RANKNET = null;
const S = { phase: 'entry', busy: false, eyes: 'open', gen: 0, reach: 0 };
window.RZ = S; window.RZP = pipe; window.RZB = box;     // (debugging)
const fovFor = f => innerWidth > innerHeight ? Math.min(f * 0.8, 48) : f;   // a wide screen gets a longer lens

/* ------------------------------------------------------------------ boot */
let loadedN = 0;
const ready = (async () => {
  const [m, l, csv, pal, rn] = await Promise.all([
    fetch('../assets/data/model.json').then(r => r.json()).catch(() => null),
    fetch('../assets/data/lonely_model.json').then(r => r.json()).catch(() => null),
    fetch('../assets/data/frames-manifest.csv').then(r => r.text()).catch(() => ''),
    fetch('../assets/data/palettes.json').then(r => r.json()).catch(() => null),
    fetch('../assets/data/ranknet.json').then(r => r.ok ? r.json() : null).catch(() => null),     // trained by train/train_ranknet.py, when there are votes
    pipe.init().then(() => pipe.setQuality(QUALITY[qLevel])),
  ]);
  if (m) MODEL = m; if (l) LONELY = l; if (pal) PALETTES = pal.palettes; if (rn) RANKNET = rn;
  for (const line of csv.split(/\r?\n/).slice(1)) { const [id, , year] = line.split(','); if (id) YEARS[id] = year; }
  // v13: v12 asked for all 33 pieces of furniture (57 MB) at once, here, before the cover's first room: fine from
  // this disk, slow over the internet (the first room waited behind everything else). Now a room fetches what it
  // needs, and the rest follows in the background, two pieces at a time, once the cover has been up a few seconds.
  setTimeout(() => {
    const q = ALL_MODELS.slice(), idle = self.requestIdleCallback || (f => setTimeout(f, 50));
    const next = () => { const id = q.shift(); if (id) loadModel(id).then(() => loadedN++, () => loadedN++).then(() => idle(next)); };
    next(); next();
  }, 6000);
})();

/* ------------------------------------------------------------------ the two models (start loading on the first
   page after the cover; the cover itself needs neither) */
let judgeP = null, DL = { loaded: 0, total: 0 };
function judge() {
  if (!judgeP) judgeP = import('./judge.js').then(m => new m.Judge().ready);
  return judgeP;
}
function warmModels() {
  if (S.warm) return; S.warm = true;
  import('./loadbar.js').then(m => m.onLoad(p => { DL = p; if (S.phase === 'write' || S.phase === 'reading' || S.waitJudge) corners(); })).catch(() => {});
  reader().then(() => { S.readerOK = true; corners(); }, e => { S.readerErr = String(e); corners(); });
  judge().then(J => { S.judgeOK = J; corners(); }, e => { console.error(e); S.judgeErr = String(e); corners(); });
}
const mb = b => (b / 1048576).toFixed(0);
// v13: which reader read the text (the small one for English, the big one for other languages, see js/mini.js)
function readerName(src = '') { return src === 'lexicon' ? 'word list (the model could not load)' : src.startsWith('mini') ? 'MiniLM, taught by mDeBERTa, in this browser' : 'mDeBERTa, in this browser'; }
function modelLine() {
  const a = S.readerOK ? 'reader ready' : S.readerErr ? 'reader failed: word list instead' : 'reader loading';
  const b = S.judgeOK ? 'judge ready' : S.judgeErr ? 'judge failed' : 'judge loading';
  const d = !(S.readerOK && S.judgeOK) && DL.total ? ` · ${mb(DL.loaded)} / ${mb(DL.total)} MB` : '';
  return `${a} · ${b}${d}`;
}

/* ------------------------------------------------------------------ the corners
   top left: Room Zero, and which of the nine steps you are on; top right: what this step shows (the emotions, the
   search's numbers, the eyes); bottom left: the sentence; bottom right: back and next. */
function setWhere(n) { S.step = n; const [no, name] = STEPS[n - 1] || ['', '']; $('#where').innerHTML = no ? `<span class="n">${no}</span>${name}` : ''; }
function setPhase(p) { S.phase = p; document.body.dataset.phase = p; corners(); }
function navFor() {
  const p = S.phase, st = STAGES[S.si] || STAGES[0], nx = STAGES[S.si + 1];
  if (p === 'write') return { back: ['', 'Cover'], next: ['02', 'Read'], dis: !txt.value.trim() };
  if (p === 'reading') return { back: ['01', 'Write'], next: ['03', STAGES[0].name], wait: 'reading…' };
  if (p === 'read') return { back: ['01', 'Write'], next: ['03', STAGES[0].name] };
  if (p === 'search') return S.running ? { back: ['02', 'Read'], next: nx ? [nx.no, nx.name] : ['08', 'Walk in'], wait: S.waitJudge ? 'loading the judge…' : 'searching…' }
    : { back: ['02', 'Read'], next: nx ? [nx.no, nx.name] : ['08', 'Walk in'] };
  if (p === 'walk' || p === 'entering') return { back: ['07', 'Film look'], next: ['09', 'Leave the room'], dis: S.end };
  if (p === 'after') return { back: ['08', 'Walk in again'], next: ['', 'A new room'] };
  return null;
}
function corners() {
  const n = navFor();
  if (n) {
    const lab = ([num, name]) => (num ? `<span class="n">${num}</span>` : '') + name;
    $('#backLbl').innerHTML = lab(n.back); $('#nextLbl').innerHTML = lab(n.next);
    $('#next').disabled = !!n.wait || !!n.dis;
    $('#hint').textContent = n.wait || (S.phase === 'write' ? 'enter  read · esc  cover' : S.phase === 'walk' ? '' : 'enter  next · esc  back');
  }
  if (S.phase === 'write') $('#tr').innerHTML = `<div class="tr-k">Two models, on this computer</div><div class="tr-v">${modelLine()}</div>`;
}
function back() {
  ({ write: newRoom, reading: editText, read: editText, search: showRead, walk: toFilm, entering: toFilm, after: walkIn }[S.phase] || (() => {}))();
}
function next() {
  if ($('#next').disabled) return;
  if (S.phase === 'search') { if (S.si < STAGES.length - 1) runStage(S.si + 1); else walkIn(); return; }
  ({ write: submit, read: startSearch, walk: endWalk, after: newRoom }[S.phase] || (() => {}))();
}
$('#back').addEventListener('click', () => back());
$('#next').addEventListener('click', () => next());
$('#home').addEventListener('click', () => { if (S.phase !== 'entry') newRoom(); });
$('#snd').addEventListener('click', () => { sound.setEnabled(!sound.enabled); $('#snd').textContent = 'Sound ' + (sound.enabled ? 'on' : 'off'); });

// leave the room on purpose: keep what you see now
function endWalk() {
  if (S.phase !== 'walk' || S.end) return;
  if (!S.keep) S.keep = S.eyes === 'open' && S.X.vis > 0.75 ? cvEl.toDataURL('image/jpeg', 0.86) : S.rawShot;
  S.end = true; unlock(); corners();
}
// stop walking without leaving: for going back
function stopWalk() {
  if (S.phase !== 'walk' && S.phase !== 'entering') return;
  S.phase = 'idle';
  unlock(); keys.clear(); wheel = 0;
  openEyes();
  document.body.classList.remove('walking', 'driving', 'blink');
  const lift = $('#lift'); lift.style.transition = 'none'; lift.style.opacity = 0;
}
function openEyes() {
  if (S.eyes !== 'closed') return;
  S.eyes = 'open'; document.body.classList.remove('closed'); $('#eyesBtn').setAttribute('aria-pressed', 'false'); $('#eyesLbl').textContent = 'Eyes open';
}
// throw away the search and every room it made
function dropSearch() {
  if (S.search) S.search.cancel();
  const keep = new Set();
  for (const r of [S.shown, S.stageBest && S.stageBest.room]) if (r && !keep.has(r)) { keep.add(r); }
  box.showEmpty();
  for (const r of keep) if (r !== S.room) disposeRoom(r);
  if (S.room) { disposeRoom(S.room); }
  Object.assign(S, { search: null, shown: null, stageBest: null, room: null, si: -1, running: false, done: [], gazed: false, look: null, scores: null, keep: null, drawing: null });
  $('#ledger').innerHTML = ''; $('#marks').innerHTML = ''; box.after = null; hideSheet50();
}

const ui = $('#ui'), txt = $('#txt'), ghost = $('#ghost');

/* ------------------------------------------------------------------ 00 the cover */
let entry = null;
function showEntry() {
  setPhase('entry'); S.busy = false; clearInterval(ghostTimer); setWhere(0);
  box.stop(); $('#after').classList.remove('on');
  document.body.classList.remove('inside', 'walking', 'closed', 'stage');
  document.body.classList.add('entry');
  entry.start();
  // v12: the models load in their workers while the cover turns, so they are ready by the time you have written
  // v13: 2 s, not 5: on a first visit online the judge (85 MB) is the longest wait, so it starts as soon as the cover is up
  if (!S.warm) setTimeout(() => { if (!S.warm) warmModels(); }, 2000);
}
// from the cover to the writing page: Write a room (empty), or a click on the box (its sentence, to change or keep)
function fromEntry(text) {
  entry.stop();
  document.body.classList.remove('entry');
  txt.value = text || '';
  toWrite();
}
// back to the cover, and forget this room
function newRoom() {
  S.gen++; stopWalk(); toggleHow(false);
  dropSearch();
  $('#after').classList.remove('on'); $('#frame').classList.add('on');
  Object.assign(S, { readDone: false, text: null, reach: 0, spans: null });
  showEntry();
}

/* ------------------------------------------------------------------ 01 write: the sentence is written where the
   cover's sentence was, in the same type; the box waits, empty */
let ghostI = 0, ghostTimer = null;
function cycleGhost() {
  clearInterval(ghostTimer);
  const show = () => { ghost.classList.add('off'); setTimeout(() => { ghost.textContent = EXAMPLES[ghostI++ % EXAMPLES.length]; ghost.classList.toggle('off', !!txt.value); }, 800); };
  ghost.textContent = EXAMPLES[ghostI++ % EXAMPLES.length];
  ghostTimer = setInterval(show, 7000);
}
function sync() {
  txt.style.height = 'auto'; txt.style.height = txt.scrollHeight + 'px';
  const n = txt.value.length;
  ghost.classList.toggle('off', n > 0);
  $('#cnt').textContent = n ? `${n} / 400` : 'Write down something that happened in a room.';
  corners();
}
function toWrite() {
  setWhere(1); setPhase('write'); txt.readOnly = false; warmModels();
  document.body.classList.remove('inside', 'walking', 'closed'); document.body.classList.add('stage');
  $('#frame').classList.add('on'); $('#after').classList.remove('on');
  ui.classList.add('on'); txt.classList.remove('read');
  $('#reading').innerHTML = ''; $('#ledger').innerHTML = ''; $('#marks').innerHTML = '';
  sizeCanvas(); box.zoom = 1.12; box.pulse = false; box.showEmpty(); box.start();
  cycleGhost(); sync();
  if (!DEMO) setTimeout(() => { txt.focus(); txt.setSelectionRange(txt.value.length, txt.value.length); }, 300);
  else if (!txt.value) { txt.value = EXAMPLES[(Math.random() * EXAMPLES.length) | 0]; sync(); }
}
txt.addEventListener('input', sync);
txt.addEventListener('keydown', e => {
  if (S.phase !== 'write') return;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation(); submit(); return; }
  if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); newRoom(); return; }
  if (!e.isComposing && e.key.length === 1) sound.key();
});
function submit() { const t = txt.value.trim(); if (!t || S.busy || S.phase !== 'write') return; enter(t); }
// 01 again, with the sentence still there to change
function editText() {
  S.gen++; stopWalk(); toggleHow(false); dropSearch();
  S.busy = false; toWrite();
}

/* ------------------------------------------------------------------ 02 read */
// the six emotions, top right: the text's intensity (0.5 = no more than a neutral sentence) and its share
function emoRows(w, q, cls = '') {
  const top = SIX.reduce((a, k) => q[k] > q[a] ? k : a, SIX[0]);
  return `<div class="emo6 ${cls}">` + SIX.map(k => `<div class="e6${k === top ? ' top' : ''}"><b>${EMO_LABEL[k]}</b><span><i style="width:${(q[k] * 100).toFixed(1)}%"></i></span><em>${q[k].toFixed(2)}</em></div>`).join('') + '</div>';
}
// the sentence, with the clauses that carried an emotion underlined and named
function paintSpans(text, spans) {
  const rd = $('#reading'); let html = '', i = 0;
  for (const [a, b, k] of (spans || []).slice().sort((x, y) => x[0] - y[0])) {
    if (a < i) continue;
    html += `<span class="gone">${esc(text.slice(i, a))}</span>`;
    html += k ? `<span class="held">${esc(text.slice(a, b))}</span><sup class="emo">${EMO_LABEL[k]}</sup>` : `<span class="gone">${esc(text.slice(a, b))}</span>`;
    i = b;
  }
  html += `<span class="${spans && spans.length ? 'gone' : ''}">${esc(text.slice(i))}</span>`;
  rd.innerHTML = html;
}
async function enter(text) {
  const gen = ++S.gen;
  S.busy = true; setWhere(2); setPhase('reading'); clearInterval(ghostTimer); txt.readOnly = true; txt.blur();
  dropSearch();
  Object.assign(S, { readDone: false, reach: 2, text, spans: null });
  sound.ensure(); box.pulse = true;
  $('#tr').innerHTML = `<div class="tr-k">Reading</div><div class="tr-v">${S.readerOK ? 'the language model reads your text…' : modelLine()}</div>`;
  await ready;
  const r = await readText(text);
  if (gen !== S.gen) return;
  const cons = constraints(text), seed = hash(text);
  const P0 = roomParams(r.q, cons, { pow: 1 });
  const film0 = chooseFilm(MODEL, YEARS, r.q, P0, cons, seed);
  Object.assign(S, { w: r.w, q: r.q, v: r.v, src: r.src, cons, seed, P: P0, P0, film: film0, film0 });
  txt.classList.add('read'); paintSpans(text, r.spans || []);
  $('#tr').innerHTML = `<div class="tr-k">Six emotions · ${readerName(r.src)}</div>` + emoRows(r.w, r.q, 'grow');
  requestAnimationFrame(() => $('#tr .emo6') && $('#tr .emo6').classList.remove('grow'));
  SIX.forEach((k, i) => setTimeout(() => sound.blip(2400 - i * 220, 0.02, 0.012, 'bandpass', 6), 300 + i * 160));
  box.pulse = false;
  S.busy = false; S.readDone = true; setPhase('read');
  // the clause highlights come in after, one clause at a time (they do not change the room)
  if (!r.spans && r.src !== 'lexicon') {
    const got = [];
    readSpans(text, sp => { if (gen !== S.gen) return; got.push(sp); paintSpans(text, got); }).then(all => { if (gen === S.gen) { S.spans = all; paintSpans(text, all); } });
  } else S.spans = r.spans || [];
}
// 02 again: the reading as it was left
function showRead() {
  if (!S.readDone) return;
  S.gen++; stopWalk(); toggleHow(false); dropSearch();
  $('#after').classList.remove('on'); $('#frame').classList.add('on');
  document.body.classList.remove('inside', 'walking', 'closed'); document.body.classList.add('stage'); ui.classList.add('on');
  txt.value = S.text; sync(); txt.readOnly = true; txt.classList.add('read'); paintSpans(S.text, S.spans || []);
  $('#tr').innerHTML = `<div class="tr-k">Six emotions · ${readerName(S.src)}</div>` + emoRows(S.w, S.q);
  sizeCanvas(); box.zoom = 1.12; box.showEmpty(); box.start();
  setWhere(2); setPhase('read');
}

// v13: the frame-time governor of the walk (v7) now also runs on the cover and on the box pages: on a computer that
// cannot keep up, the picture drops to fewer pixels and a lighter lens blur instead of stuttering; on one that can,
// it climbs back. The level is kept (localStorage), so the next page starts where this one ended.
function makeGovernor(apply) {
  // the middle frame of the last 40, not their average: building the next room costs a few 0.1-0.2 s frames, and on
  // a slowed computer the average of those took the cover to the lowest level although it was drawing at 60 a second
  const Q = { f: [], since: 0, cool: 4, warm: 1.2 };
  const g = raw => {
    Q.warm -= raw;
    if (Q.warm >= 0) return;                            // just after a change
    Q.f.push(raw); Q.since += raw;
    if (Q.f.length < 40) return;
    const ms = Q.f.sort((a, b) => a - b)[20] * 1000; Q.f = [];
    if (ms > 26 && qLevel < QUALITY.length - 1) {
      const want = QUALITY[qLevel].budget * 18 / ms;          // the pixels that should take ~18 ms
      let to = qLevel + 1; while (to < QUALITY.length - 1 && QUALITY[to].budget > want) to++;
      apply(to); Q.since = 0; Q.warm = 0.4; Q.cool = Math.min(Q.cool * 2, 40);     // and slower to climb back (no see-saw)
    }
    else if (ms < 17.8 && qLevel > 0 && Q.since > Q.cool) { apply(qLevel - 1); Q.since = 0; Q.cool = Math.min(Q.cool * 2, 40); Q.warm = 0.4; }
  };
  g.pause = (s = 0.6) => { Q.warm = Math.max(Q.warm, s); Q.f = []; };
  return g;
}
function setQLevel(i) {
  qLevel = THREE.MathUtils.clamp(i, 0, QUALITY.length - 1);
  try { localStorage.setItem('rz.quality', qLevel); } catch (_) {}
  pipe.setQuality(QUALITY[qLevel]); sizeCanvas();
}
// for the cover and the box (the walk has its own, which also fixes its camera)
// (the cover and the box are what people see first: they stop at level 3, 0.8 million pixels; only the walk goes lower)
const COVER_FLOOR = 3;
const govern = makeGovernor(i => setQLevel(Math.min(i, COVER_FLOOR)));
box.govern = raw => { if (!S.running) govern(raw); };

function sizeCanvas(budget = QUALITY[S.phase === 'walk' ? qLevel : Math.min(qLevel, COVER_FLOOR)].budget) {
  // a pixel budget keeps the lens blur affordable when the room fills a large screen
  const r = $('#cv').getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(budget / Math.max(1, r.width * r.height)));
  pipe.resize(Math.round(r.width * k), Math.round(r.height * k));
  return k;
}
addEventListener('resize', () => { if (S.phase !== 'walk' && S.phase !== 'entry') sizeCanvas(); });
function camFrom(p, aspect) { const c = new THREE.PerspectiveCamera(fovFor(p.fov), aspect, 0.05, 40); c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); c.updateMatrixWorld(); return c; }
function opaqueMeshes(scene) { const out = []; scene.traverse(o => { if (o.isMesh && !(o.material && (o.material.transparent || o.material.isShaderMaterial))) out.push(o); }); return out; }
function poses(room, seed) {
  const r = rng(seed + 21), out = [], ray = new THREE.Raycaster(), meshes = opaqueMeshes(room.scene);
  const targets = [room.bedCenter, room.winCenter, new THREE.Vector3(0, 1.2, -room.D / 2)];
  let tries = 0;
  while (out.length < GRID * GRID && tries++ < 1500) {
    const x = (r() - 0.5) * (room.W - 0.7), z = (r() - 0.5) * (room.D - 0.7);
    if (!room.free(x, z, 0.3)) continue;
    const tg = targets[r() < 0.55 ? 0 : r() < 0.6 ? 1 : 2];
    const dx = tg.x - x, dz = tg.z - z; if (Math.hypot(dx, dz) < 1.1) continue;
    const yaw = Math.atan2(-dx, -dz) + (r() - 0.5) * 0.9, pitch = -0.13 + r() * 0.15, y = 1.15 + r() * 0.5, fov = 50 + r() * 14;
    const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    ray.set(new THREE.Vector3(x, y, z), dir);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit || hit.distance < 1.6) continue;
    out.push({ x, y, z, yaw, pitch, fov });
  }
  while (out.length < GRID * GRID) out.push({ ...out[out.length % Math.max(1, out.length)] || { x: 0, y: 1.5, z: room.D / 2 - 0.6, yaw: 0, pitch: -0.05, fov: 56 } });
  return out;
}
// expose like a camera, off screen: meter a few of the views, aim for a quiet mid-grey that leans with the mood
async function meter(room, mix, ps) {
  const target = 0.36 + 0.1 * (mix.warm || 0) + 0.1 * (mix.calm || 0) + 0.08 * (mix.joyful || 0) - 0.06 * (mix.oppress || 0) - 0.03 * (mix.lonely || 0);
  pipe.R.shadowMap.needsUpdate = true;
  let ex = 1;
  for (let it = 0; it < 4; it++) {
    // v12: the three views are read back without stopping the page
    const bs = await Promise.all([0, 1, 2].map(j => pipe.rawThumbAsync(room.scene, camAt(ps[j * 7 % ps.length], 1.6), 128, 80, ex)));
    const m = bs.reduce((s, b) => s + features(b.data, 128, 80)[0] / 3, 0);
    ex = THREE.MathUtils.clamp(ex * Math.pow(target / Math.max(m, 0.01), 1.3), 0.05, 40);
  }
  return ex;
}
// a view (RGBA, rows bottom-up) as a picture
function toCanvas({ data, w, h }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) im.data.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  g.putImageData(im, 0, 0); return c;
}

/* ------------------------------------------------------------------ 03-07 the search
   The box tries rooms one after another; top right says which, and how well the judge thinks each matches the
   text; the strip along the bottom keeps one mark per room tried (taller = better match, red = the best so far).
   After each step the box holds the room that was kept, and waits for Next. */
const pct = x => (x * 100).toFixed(0);
// what the text asked for (the line) against what the judge sees in this room (the bar)
function pairBars(q, p) {
  return '<div class="pair">' + SIX.map(k => `<div class="pr"><b>${EMO_LABEL[k]}</b><span><i style="width:${pct(p ? p[k] : 0)}%"></i><u style="left:${pct(q[k])}%"></u></span><em>${p ? p[k].toFixed(2) : '—'}</em></div>`).join('') + '<div class="pr-key"><u></u> the text &nbsp; <i></i> the judge, on this room</div></div>';
}
function judgeLine() { return S.judge ? `judge · ${S.judge.label}` : ''; }
function trStage(done = false) {
  const st = STAGES[S.si]; if (!st || S.phase !== 'search') return;
  const c = S.cur || {}, rec = S.lastRec, best = S.stageBest;
  let head = `<div class="tr-k">${st.say}</div>`, body = '';
  if (S.waitJudge) body = `<div class="tr-v">loading the judge · ${modelLine()}</div>`;
  else if (st.id === 'size' || st.id === 'layout' || st.id === 'furniture') {
    const what = st.id === 'size' ? `round ${c.round || 1} of ${c.rounds || 3} · room ${c.inRound || 0} of ${c.roundN || '…'}`
      : st.id === 'layout' ? `layout ${(c.i ?? -1) + 1} of ${c.n || '…'}${c.key ? ` · bed ${({ L: 'left', C: 'centre', R: 'right' })[c.key[0]]}, window ${({ L: 'left', R: 'right', B: 'back' })[c.key[1]]} · in ${c.count} stills` : ''}`
      : `room ${(c.i ?? -1) + 1} of ${c.n || '…'}${c.kind ? ` · ${c.kind}: ${c.id.replace(/_/g, ' ')}` : ''}`;
    const dims = c.room ? `${c.room.W.toFixed(2)} × ${c.room.D.toFixed(2)} × ${c.room.H.toFixed(2)} m` : '';
    const pal = st.id === 'size' && c.P && c.P.palette ? ` · colours from <i>${esc(c.P.palette.replace(/_/g, ' '))}</i> ${(c.P.tint * 100).toFixed(0)}%` : st.id === 'size' && c.P ? ' · colours of the text' : '';
    body = done && best ? `<div class="tr-v">kept · match <b>${best.m.toFixed(2)}</b> of ${S.ledgerN[S.si] || 0} rooms tried</div>` + pairBars(S.q, best.rec.p)
      : `<div class="tr-v">${what}</div><div class="tr-v dim">${dims}${pal}</div>` + pairBars(S.q, rec && rec.i === c.i ? rec.p : null) +
        `<div class="tr-m">this room <b>${rec && rec.i === c.i ? rec.m.toFixed(2) : '…'}</b> · best <b>${best ? best.m.toFixed(2) : '…'}</b></div>`;
  } else if (st.id === 'view') {
    const V = S.V;
    body = V ? `<div class="tr-v">kept view ${String(V.pick + 1).padStart(2, '0')} of 49 · match <b>${V.m[V.pick].toFixed(2)}</b></div><div class="tr-v dim">${V.valid.length} views show the bed and are not too dark; the ${V.rkKind} nudges the choice (weight ${V.LAMBDA})</div>` + pairBars(S.q, V.p[V.pick])
      : `<div class="tr-v">${S.viewMsg || 'building the room at full size'}</div>`;
  } else if (st.id === 'film') {
    const F = S.F;
    body = F ? `<div class="tr-v">kept · ${S.look.mix.map(m => `<i>${esc(m.en)}</i> ${(m.k * 100).toFixed(0)}%`).join(' + ')}</div><ol class="tr-list">` + F.ranked.slice(0, 6).map(([id, m], i) => `<li class="${i < 2 ? 'top' : ''}"><span>${esc((pipe.looks[id] && LOOKN[id]) || id.replace(/_/g, ' '))}</span><em>${m.toFixed(2)}</em></li>`).join('') + `</ol><div class="tr-v dim">no look at all: ${F.base.toFixed(2)}</div>`
      : `<div class="tr-v">${S.filmMsg || 'the kept view, through each of the 50 looks'}</div>`;
  }
  $('#tr').innerHTML = head + body + `<div class="tr-j">${judgeLine()}</div>`;
}
const LOOKN = LOOK_NAMES;
function ledgerStage(si) {
  const L = $('#ledger');
  if (!L.querySelector(`[data-s="${si}"]`)) { const g = document.createElement('div'); g.className = 'lg'; g.dataset.s = si; g.innerHTML = `<b>${STAGES[si].no}</b><span></span>`; L.appendChild(g); }
  L.querySelectorAll('.lg').forEach(g => g.classList.toggle('on', +g.dataset.s === si));
  S.ledgerN = S.ledgerN || []; S.ledgerN[si] = 0;
  L.querySelector(`[data-s="${si}"] span`).innerHTML = '';
}
function addTick(si, m, best) {
  const g = $(`#ledger [data-s="${si}"] span`); if (!g) return;
  if (best) g.querySelectorAll('i.best').forEach(t => t.classList.remove('best'));
  const t = document.createElement('i'); t.style.height = (4 + m * 30).toFixed(1) + 'px'; if (best) t.className = 'best'; t.title = m.toFixed(3); g.appendChild(t);
  S.ledgerN[si] = (S.ledgerN[si] || 0) + 1;
}

async function startSearch() {
  if (!S.readDone || S.phase !== 'read') return;
  dropSearch(); S.done = []; S.reach = 3; S.ledgerN = [];
  runStage(0);
}
async function getSearch() {
  if (S.search) return S.search;
  S.waitJudge = true; corners(); trStage();
  const J = await judge();
  S.waitJudge = false; S.judge = J;
  await ready;
  S.budget = budgetFor(J.ms);
  S.search = new Search({ pipe, judge: J, ranknet: LONELY.weights || {}, ranknetE: RANKNET, palettes: PALETTES, films: MODEL.film || [], years: YEARS, text: S.text, q: S.q, w: S.w, cons: S.cons, P0: S.P0, film0: S.film0, seed: S.seed, budget: S.budget, on: onSearch });
  return S.search;
}
async function runStage(si) {
  const gen = ++S.gen;
  S.si = si; S.running = true; S.cur = null; S.lastRec = null; S.stageBest = null; S.V = si === 3 ? null : S.V; S.F = si === 4 ? null : S.F;
  stopWalk(); hideSheet50(); if (si !== 3) { box.after = null; $('#marks').innerHTML = ''; }
  document.body.classList.remove('inside', 'walking', 'closed'); document.body.classList.add('stage'); ui.classList.add('on');
  $('#after').classList.remove('on'); $('#frame').classList.add('on'); box.start();
  setWhere(3 + si); setPhase('search'); S.reach = Math.max(S.reach, 3 + si);
  ledgerStage(si); trStage();
  let search;
  try { search = await getSearch(); } catch (e) { console.error(e); S.waitJudge = false; S.running = false; $('#tr').innerHTML = `<div class="tr-k">The judge could not load</div><div class="tr-v">${esc(e.message || e)}</div>`; corners(); return; }
  if (gen !== S.gen) return;
  corners(); trStage();
  try {
    if (si === 0) await search.size();
    else if (si === 1) await search.layout();
    else if (si === 2) await search.furniture();
    else if (si === 3) await stageView(search, gen);
    else if (si === 4) await stageFilm(search, gen);
  } catch (e) {
    if (gen !== S.gen || /cancelled/.test(e.message)) return;
    console.error(e); S.running = false; corners();
    $('#tr').innerHTML = `<div class="tr-k">This step went wrong</div><div class="tr-v">${esc(e.message)}</div><div class="tr-j">Back, then Next, tries again</div>`;
    return;
  }
  if (gen !== S.gen) return;
  // hold the room that was kept
  if (si < 3 && S.stageBest) {
    const b = S.stageBest;
    if (S.shown && S.shown !== b.room) disposeRoom(S.shown);
    box.show(b.room, { exposure: b.ex, develop: 0.75 }); S.shown = b.room;
  }
  S.running = false; S.done[si] = true;
  sound.blip(900, 0.2, 0.05, 'bandpass', 3);
  trStage(true); corners();
}
function onSearch(ev) {
  if (ev.type === 'show') {
    const old = S.shown;
    box.show(ev.room, { exposure: ev.ex, develop: 0.3 }); S.shown = ev.room; S.cur = ev;
    if (old && old !== ev.room && !(S.stageBest && S.stageBest.room === old) && old !== S.room) disposeRoom(old);
    sound.blip(3200, 0.004, 0.02, 'highpass', 1);
    trStage();
  } else if (ev.type === 'scored') {
    const rec = ev.rec, better = !S.stageBest || rec.m > S.stageBest.m;
    if (better) { const prev = S.stageBest; S.stageBest = { room: S.shown, m: rec.m, ex: rec.ex, rec }; if (prev && prev.room !== S.shown && prev.room !== S.room) disposeRoom(prev.room); }
    S.lastRec = rec; addTick(S.si, rec.m, better); trStage();
  } else if (ev.type === 'viewJudged') { S.viewMsg = `the judge has looked at ${ev.done} of ${ev.n} views`; trStage(); }
  else if (ev.type === 'viewShot') { S.viewMsg = `rendering view ${ev.i + 1} of ${ev.n}`; trStage(); }
  else if (ev.type === 'filmShots') showSheet50(ev.imgs);
  else if (ev.type === 'filmJudged') { S.filmMsg = `the judge has looked at ${ev.done} of ${ev.n} looks`; scoreSheet50(ev.m); trStage(); }
}

/* 06 · the view: the room at full size, 49 places to stand, each judged; marks in the box show where they are */
async function stageView(search, gen) {
  S.viewMsg = 'building the room at full size'; trStage();
  const room = await search.finalRoom();
  if (gen !== S.gen) { disposeRoom(room); return; }
  measureItems(room.log);
  const ps = poses(room, S.seed), ex = await meter(room, S.q, ps);
  if (gen !== S.gen) { disposeRoom(room); return; }
  const V = await search.view(room, ps, ex);
  if (gen !== S.gen) { disposeRoom(room); return; }
  if (S.room && S.room !== room) disposeRoom(S.room);
  Object.assign(S, { room, pose: ps[V.pick], poses: ps, exposure: ex, P: search.best.P, film: search.best.film, V,
    scores: V.fit, feats: V.feats, valid: V.valid, pick: V.pick, pct: null, weights: LONELY.weights || {}, views: ps.length, pickScore: V.fit[V.pick], drawing: null });
  for (let i = 0; i < V.m.length; i++) addTick(3, V.m[i], i === V.pick);
  // the kept view, larger, before any film look; and the 49 as a contact sheet, for How it works
  S.rawShot = toCanvas(pipe.rawThumb(room.scene, camAt(S.pose, 1.6), 640, 400, ex)).toDataURL('image/jpeg', 0.9);
  S.wallShot = wallOf(V.imgs, V.pick);
  const old = S.shown; box.show(room, { exposure: ex, develop: 0.4 }); S.shown = room;
  if (old && old !== room) disposeRoom(old);
  S.stageBest = null;
  marksFor(V, ps);
}
function wallOf(imgs, pick) {
  const tw = 128, th = 80, g = 4, o = document.createElement('canvas'); o.width = GRID * tw + (GRID - 1) * g; o.height = GRID * th + (GRID - 1) * g;
  const x = o.getContext('2d'); x.fillStyle = window.RZTheme && RZTheme.dark() ? '#0b0b0b' : '#fff'; x.fillRect(0, 0, o.width, o.height);
  imgs.forEach((b, i) => { const px = (i % GRID) * (tw + g), py = Math.floor(i / GRID) * (th + g); x.drawImage(toCanvas(b), px, py, tw, th); if (i === pick) { x.strokeStyle = '#ff3d00'; x.lineWidth = 4; x.strokeRect(px + 2, py + 2, tw - 4, th - 4); } else { x.fillStyle = window.RZTheme && RZTheme.dark() ? 'rgba(11,11,11,.55)' : 'rgba(255,255,255,.5)'; x.fillRect(px, py, tw, th); } });
  return o.toDataURL('image/jpeg', 0.82);
}
// one mark per place to stand: size = how well its view matched; the kept one red, with the way it looks
function marksFor(V, ps) {
  const svg = $('#marks'), NS = 'http://www.w3.org/2000/svg';
  svg.innerHTML = '';
  const lo = Math.min(...V.m), hi = Math.max(...V.m), els = ps.map((p, i) => {
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', (1.6 + 5.5 * (V.m[i] - lo) / Math.max(1e-6, hi - lo)).toFixed(2));
    c.setAttribute('class', i === V.pick ? 'pk' : V.valid.includes(i) ? 'ok' : 'no'); svg.appendChild(c); return c;
  });
  const ray = document.createElementNS(NS, 'line'); ray.setAttribute('class', 'pk'); svg.appendChild(ray);
  const lab = document.createElementNS(NS, 'text'); lab.setAttribute('class', 'pk'); lab.textContent = `kept ${String(V.pick + 1).padStart(2, '0')}`; svg.appendChild(lab);
  const v = new THREE.Vector3();
  box.after = () => {
    const r = $('#frame').getBoundingClientRect();
    ps.forEach((p, i) => { const [x, y] = box.project(v.set(p.x, p.y, p.z), r); els[i].setAttribute('cx', x.toFixed(1)); els[i].setAttribute('cy', y.toFixed(1)); });
    const p = ps[V.pick], [x0, y0] = box.project(v.set(p.x, p.y, p.z), r), [x1, y1] = box.project(v.set(p.x - Math.sin(p.yaw) * 0.9, p.y + Math.sin(p.pitch) * 0.9, p.z - Math.cos(p.yaw) * 0.9), r);
    ray.setAttribute('x1', x0); ray.setAttribute('y1', y0); ray.setAttribute('x2', x1); ray.setAttribute('y2', y1);
    lab.setAttribute('x', x0 + 9); lab.setAttribute('y', y0 - 9);
  };
}

/* 07 · the film look: the kept view through each of the 50 looks, all judged; the best two are blended */
const sheet50 = $('#sheet50');
function showSheet50(imgs) {
  sheet50.innerHTML = imgs.map((b, i) => `<figure data-id="${b.id}"><span></span><figcaption><b>${esc(LOOKN[b.id] || b.id.replace(/_/g, ' '))}</b><em></em></figcaption></figure>`).join('');
  sheet50.querySelectorAll('figure').forEach((f, i) => f.firstChild.appendChild(toCanvas(imgs[i])));
  sheet50.hidden = false; requestAnimationFrame(() => sheet50.classList.add('on'));
}
function scoreSheet50(m) { sheet50.querySelectorAll('figure').forEach((f, i) => { if (m[i] != null) f.querySelector('em').textContent = m[i].toFixed(2); }); }
function hideSheet50() { sheet50.classList.remove('on'); setTimeout(() => { if (!sheet50.classList.contains('on')) { sheet50.hidden = true; sheet50.innerHTML = ''; } }, 600); }
async function stageFilm(search, gen) {
  box.after = null; $('#marks').innerHTML = '';
  S.filmMsg = 'the kept view, through each of the 50 looks'; trStage();
  const F = await box.closed(() => search.film(S.room, S.pose, S.exposure));
  if (gen !== S.gen) return;
  S.F = F;
  S.look = pipe.makeLook(F.mix.map(([id, k]) => [id, k]), F.ranked.map(([id, m]) => [id, m]), F.ranked.length);
  const top = new Set(F.mix.map(([id]) => id));
  sheet50.querySelectorAll('figure').forEach(f => f.classList.toggle('top', top.has(f.dataset.id)));
  F.ranked.forEach(([, m], i) => addTick(4, m, i === 0));
  await sleep(1600); if (gen !== S.gen) return;
  hideSheet50();
  box.show(S.room, { exposure: S.exposure, look: S.look.params, develop: 0.5 }); S.shown = S.room;
}

/* ------------------------------------------------------------------ 08 walk in: the box closes around you, and you
   stand where the kept view was taken */
async function walkIn() {
  if (!S.room || !S.look) return;
  const gen = ++S.gen;
  stopWalk(); toggleHow(false); hideSheet50(); box.after = null; $('#marks').innerHTML = '';
  document.body.classList.add('blink');
  await sleep(280); if (gen !== S.gen) return;
  box.stop(); box.release(); S.shown = null;
  document.body.classList.remove('stage'); document.body.classList.add('inside');
  $('#after').classList.remove('on'); $('#frame').classList.add('on');
  txt.value = S.text; sync(); txt.readOnly = true;
  S.keep = null; S.reach = Math.max(S.reach || 0, 8); setWhere(8);
  applyLook(S); pipe.bypass = false;
  pipe.R.shadowMap.needsUpdate = true;
  sound.start(S.q, { rain: S.cons.rain, clock: S.cons.clock });
  $('#tr').innerHTML = '';
  walk({ developed: false });
  await sleep(120); document.body.classList.remove('blink');
}
// back from the walk to the room in the box, with its film look
function toFilm() {
  if (!S.room) return;
  S.gen++; stopWalk(); toggleHow(false);
  sound.fade && sound.fade(1.5);
  $('#after').classList.remove('on'); $('#frame').classList.add('on');
  document.body.classList.remove('inside', 'walking', 'closed'); document.body.classList.add('stage'); ui.classList.add('on');
  sizeCanvas(); box.show(S.room, { exposure: S.exposure, look: S.look.params, develop: 0.6 }); S.shown = S.room; box.start();
  S.si = STAGES.length - 1; S.running = false; setWhere(7); setPhase('search'); trStage(true);
}

/* ------------------------------------------------------------------ 04 walking */
const keys = new Set(); let wheel = 0, drag = null, lastInput = 0, hover = [0, 0], autoOn = false, unlockedAt = 0;
const KEY = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', ShiftLeft: 'run', ShiftRight: 'run' };
// v7: the automatic walk is off unless you turn it on with T; any input of yours takes the camera back from it
const touch = () => { lastInput = performance.now(); if (S.X) S.X.touched = true; };
const locked = () => document.pointerLockElement === cvEl;
const unlock = () => { if (locked()) document.exitPointerLock(); };
function setAuto(on) { autoOn = on; $('#autoLbl').textContent = `T auto walk ${on ? 'on' : 'off'}`; }
document.addEventListener('pointerlockchange', () => { if (!locked()) unlockedAt = performance.now(); document.body.classList.toggle('locked', locked()); });
addEventListener('keydown', e => {
  if (S.phase === 'entry' || e.isComposing) return;
  if (e.target === txt && S.phase === 'write') return;            // the writing field has its own keys
  if (e.code === 'Escape' && sheetOpen()) { toggleSheet(false); return; }
  if (e.code === 'Escape' && howOpen()) { toggleHow(false); return; }
  if (e.code === 'KeyP' && S.text && ['read', 'search', 'walk', 'after'].includes(S.phase)) { toggleHow(); return; }
  if (howOpen()) return;
  if (S.phase === 'walk') {
    if (e.code === 'Escape' && (locked() || performance.now() - unlockedAt < 250)) { unlock(); return; }   // the first esc only frees the mouse
    if (e.code === 'KeyT') { setAuto(!autoOn); touch(); return; }
    if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); blink(); return; }
    if (e.code === 'KeyF' && DEV) { pipe.bypass = !pipe.bypass; return; }
    const k = KEY[e.code]; if (k) { keys.add(k); touch(); e.preventDefault(); return; }
  }
  if (e.repeat) return;
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); next(); return; }
  if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); back(); }
});
addEventListener('keyup', e => { const k = KEY[e.code]; if (k) keys.delete(k); });
addEventListener('blur', () => keys.clear());
const cvEl = $('#cv');
cvEl.addEventListener('wheel', e => { if (S.phase !== 'walk') return; e.preventDefault(); wheel = THREE.MathUtils.clamp(wheel - e.deltaY * 0.004, -1.5, 1.5); touch(); }, { passive: false });
// v7: a click captures the mouse, and then the mouse is your eyes (esc gives it back); dragging still works
cvEl.addEventListener('pointerdown', e => {
  if (S.phase !== 'walk') return; touch();
  if (e.pointerType === 'mouse' && !locked() && cvEl.requestPointerLock) { try { const q = cvEl.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (_) {} }
  drag = { x: e.clientX, y: e.clientY }; try { cvEl.setPointerCapture(e.pointerId); } catch (_) {}   // can fail while the pointer lock is being taken
});
const look = (dx, dy, k) => { S.X.yaw -= dx * k; S.X.pitch = THREE.MathUtils.clamp(S.X.pitch - dy * k * 0.85, -0.75, 0.55); touch(); };
cvEl.addEventListener('pointermove', e => {
  if (S.phase !== 'walk') return;
  if (locked()) { hover = [0, 0]; look(e.movementX, e.movementY, 0.0021); return; }
  const r = cvEl.getBoundingClientRect(); hover = [((e.clientX - r.left) / r.width - 0.5) * 2, ((e.clientY - r.top) / r.height - 0.5) * 2];
  if (!drag) return;
  look(e.clientX - drag.x, e.clientY - drag.y, 0.0036);
  drag = { x: e.clientX, y: e.clientY };
});
cvEl.addEventListener('pointerup', () => { drag = null; });
cvEl.addEventListener('pointerleave', () => { hover = [0, 0]; });
addEventListener('resize', () => { if (S.phase === 'walk') { sizeCanvas(QUALITY[qLevel].budget); S.cam.aspect = pipe.w / pipe.h; S.cam.fov = fovFor(S.pose.fov); S.cam.updateProjectionMatrix(); } });
$('#eyesBtn').addEventListener('click', () => { if (S.phase === 'walk') blink(); });
$('#procBtn').addEventListener('click', () => toggleHow());

/* eyes: a blink, then the other way of seeing the same room */
async function blink(to) {
  if (S.blinking) return;
  const next = to || (S.eyes === 'open' ? 'closed' : 'open');
  if (next === S.eyes) return;
  S.blinking = true;
  if (next === 'closed' && !S.drawing) { S.drawing = new Drawing(S.room).build(); S.drawing.mount($('#notes')); }
  document.body.classList.add('blink'); sound.blip(220, 0.12, 0.04, 'lowpass', 0.8);
  await sleep(260);
  S.eyes = next; document.body.classList.toggle('closed', next === 'closed');
  $('#eyesBtn').setAttribute('aria-pressed', String(next === 'closed')); $('#eyesLbl').textContent = next === 'closed' ? 'Eyes closed' : 'Eyes open';
  await sleep(90);
  document.body.classList.remove('blink');
  await sleep(260); S.blinking = false;
}

/* How it works: five plain steps over the whole screen */
const how = $('#how');
const howOpen = () => how.classList.contains('on');
function toggleHow(on = !howOpen()) {
  if (on && !S.text) return;
  if (on) {
    unlock();
    if (!S.keep && S.phase === 'walk' && S.eyes === 'open' && S.X && S.X.vis > 0.75) S.keep = cvEl.toDataURL('image/jpeg', 0.86);
    $('#howIn').innerHTML = howSheet(S, marks);
    $('#howIn .hw-close').addEventListener('click', () => toggleHow(false));
    $('#howIn .hw-nums').addEventListener('click', () => toggleSheet());
    how.hidden = false; how.scrollTop = 0; requestAnimationFrame(() => how.classList.add('on'));
  } else { toggleSheet(false); how.classList.remove('on'); setTimeout(() => { if (!howOpen()) how.hidden = true; }, 500); }
  $('#procBtn').classList.toggle('on', on); document.body.classList.toggle('how', on);
}

/* all the numbers: the full process sheet, on top of How it works */
const sheet = $('#sheet');
const sheetOpen = () => sheet.classList.contains('on');
function toggleSheet(on = !sheetOpen()) {
  if (on && !S.text) return;
  if (on) {
    $('#sheetIn').innerHTML = processSheet(S, marks);
    $('#sheetIn .ps-close').addEventListener('click', () => toggleSheet(false));
    sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('on'));
  } else { sheet.classList.remove('on'); setTimeout(() => { if (!sheetOpen()) sheet.hidden = true; }, 600); }
}

/* v7: what the lens focuses on. Instead of casting a ray through every triangle of every model (tens of thousands),
   the ray meets the room's six faces and the box around each placed object. */
const _ray = new THREE.Ray(), _box = new THREE.Box3(), _hit = new THREE.Vector3();
function focusDistance(room, cam) {
  _ray.origin.copy(cam.position); cam.getWorldDirection(_ray.direction);
  const o = _ray.origin, d = _ray.direction, lo = [-room.W / 2, 0, -room.D / 2], hi = [room.W / 2, room.H, room.D / 2];
  let t = Infinity;
  ['x', 'y', 'z'].forEach((a, i) => { if (d[a] > 1e-6) t = Math.min(t, (hi[i] - o[a]) / d[a]); else if (d[a] < -1e-6) t = Math.min(t, (lo[i] - o[a]) / d[a]); });
  for (const it of room.log.items) {
    if (!it.at) continue;
    _box.set(it.at.min, it.at.max);
    if (_box.containsPoint(o)) continue;
    if (_ray.intersectBox(_box, _hit)) t = Math.min(t, _hit.distanceTo(o));
  }
  return t;
}

function walk({ developed = false } = {}) {
  S.end = false; setWhere(8); setPhase('walk'); cvEl.focus();
  document.body.classList.add('walking');
  const p = S.pose, room = S.room;
  const cam = S.cam = new THREE.PerspectiveCamera(fovFor(p.fov), pipe.w / pipe.h, 0.05, 40);
  S.X = { x: p.x, z: p.z, y: p.y, yaw: p.yaw, pitch: p.pitch, v: 0, vs: 0, turn: 0, dist: 0, foot: 0, t0: performance.now() - (developed ? 5000 : 0), focus: 2.5, look: [0, 0], peak: false, fading: false, out: 0, demo: 0, touched: false };
  lastInput = performance.now() - 1500;
  let last = performance.now(), frameN = 0, fps = 60;
  // v7: quality follows the frame time (see QUALITY; v13: the same governor as the cover's)
  const setLevel = i => { setQLevel(i); cam.aspect = pipe.w / pipe.h; cam.updateProjectionMatrix(); };
  const walkGov = makeGovernor(setLevel);
  setLevel(qLevel);
  if (!S.drawing) S.drawing = new Drawing(room).build();
  S.drawing.mount($('#notes'));
  const lift = $('#lift'), camline = $('#camline');
  setTimeout(() => { lift.style.transition = 'opacity 3s ease'; lift.style.opacity = 0; }, 700);
  const tick = now => {
    if (S.phase !== 'walk') return;
    if (howOpen()) { last = now; requestAnimationFrame(tick); return; }     // the room waits while you read
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now; fps = lerp(fps, 1 / Math.max(raw, 1e-3), 0.05); frameN++;
    const X = S.X, t = (now - X.t0) / 1000, closed = S.eyes === 'closed';
    // v7: the automatic walk only runs when T has turned it on, and only after 2.5 s without input of yours
    const idle = autoOn && (now - lastInput) / 1000 > 2.5;
    document.body.classList.toggle('driving', idle);
    // quality: average the frame time over 30 frames (eyes open only; hitches over 0.25 s are ignored)
    if (!closed) walkGov(raw);
    // intention
    let f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) + wheel, s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), turn = (keys.has('tr') ? 1 : 0) - (keys.has('tl') ? 1 : 0);
    const run = keys.has('run') ? 1.7 : 1;
    wheel *= Math.exp(-dt * 2.2);
    const fwd = new THREE.Vector2(-Math.sin(X.yaw), -Math.cos(X.yaw));
    const ahead = room.free(X.x + fwd.x * 0.7, X.z + fwd.y * 0.7, 0.3);
    let orbit = 0;
    if (idle) {                       // a slow long take: keep the bed and the window in view, close in while there is room, else drift sideways around them
      const fx = room.bedCenter.x * 0.6 + room.winCenter.x * 0.4, fz = room.bedCenter.z * 0.6 + room.winCenter.z * 0.4;
      const dx = fx - X.x, dz = fz - X.z, want = Math.atan2(-dx, -dz) + Math.sin(t * 0.13) * 0.18;
      let dy = want - X.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      turn = THREE.MathUtils.clamp(-dy * 0.9, -0.35, 0.35);
      const far = Math.hypot(dx, dz) > 1.7;
      f = ahead && far ? 0.2 : 0;
      if (!f) {                       // drift sideways; if both sides are closed, step back out of the corner
        const side = d => room.free(X.x + Math.cos(X.yaw) * d * 0.5, X.z - Math.sin(X.yaw) * d * 0.5, 0.3);
        orbit = X.orbitDir || 1;
        if (!side(orbit)) { orbit = -orbit; X.orbitDir = orbit; }
        if (side(orbit)) s = orbit * 0.35;
        else { orbit = 0; if (room.free(X.x - fwd.x * 0.6, X.z - fwd.y * 0.6, 0.3)) f = -0.15; }
      }
      /* no idle wear: standing still, the room waits for you */
    }
    // v7: your own walking is twice as fast and answers at once; the automatic walk keeps its slow, smooth pace
    const vMax = idle ? 0.55 : 1.15 * run, sMax = idle ? 0.4 : 0.95 * run, turnRate = idle ? 0.65 : 1.8, kk = 1 - Math.exp(-dt * (idle ? 3 : 10));
    X.v = lerp(X.v, f * vMax, kk); X.vs = lerp(X.vs, s * sMax, kk); X.turn = lerp(X.turn, turn, kk);
    X.yaw -= X.turn * turnRate * dt;
    const mvx = (fwd.x * X.v + Math.cos(X.yaw) * X.vs) * dt, mvz = (fwd.y * X.v - Math.sin(X.yaw) * X.vs) * dt;
    let moved = 0;
    if (room.free(X.x + mvx, X.z, PAD)) { X.x += mvx; moved += Math.abs(mvx); }
    if (room.free(X.x, X.z + mvz, PAD)) { X.z += mvz; moved += Math.abs(mvz); }
    const turnDist = Math.abs(X.turn) * turnRate * dt * 0.1;          // turning also uses the room up, a little
    X.dist += (moved + turnDist) * (closed ? 0.5 : 1); X.foot += moved;
    if (X.foot > 0.55) { X.foot = 0; sound.step(); }
    const pr = Math.min(1, X.dist / WALK);
    // the curve: hazy, then closest at a third of the way, then leaving
    const clar = lerp(0.4, 1, ease(Math.max(Math.min(1, pr / 0.33), (t - 0.3) / 6)));   // comes into focus, then stays: it only goes when you leave
    const dev = ease((t - 0.3) / 4.5);
    if (S.end) X.out += dt;
    const vis = X.vis = dev * (0.84 + 0.16 * clar) * (S.end ? 1 - ease(X.out / 2.5) : 1);
    if (S.end && !X.fading) { X.fading = true; sound.fade(S.end ? 2.5 : 5); }
    // camera, breathing a little like a held camera
    X.look[0] = lerp(X.look[0], -hover[0] * 0.05, 1 - Math.exp(-dt * 2)); X.look[1] = lerp(X.look[1], -hover[1] * 0.03, 1 - Math.exp(-dt * 2));
    cam.position.set(X.x + Math.sin(t * 0.7) * 0.006, X.y + Math.sin(t * 1.1) * 0.008, X.z);
    cam.rotation.set(X.pitch + X.look[1] + Math.sin(t * 0.53) * 0.004, X.yaw + X.look[0] + Math.sin(t * 0.37) * 0.005, Math.sin(t * 0.29) * 0.003, 'YXZ');
    cam.updateMatrixWorld();
    room.update(t);
    if (closed && S.drawing) {
      pipe.drawPlain(S.drawing.scene, cam);
      const r = cvEl.getBoundingClientRect(); S.drawing.update(cam, r.width, r.height);
      if (frameN % 4 === 0) camline.textContent = `EYES CLOSED — THE DRAWING\neye  x ${X.x.toFixed(2)}  z ${X.z.toFixed(2)}  h ${X.y.toFixed(2)} m\nlook ${((THREE.MathUtils.radToDeg(-X.yaw) % 360 + 360) % 360).toFixed(0)}°  lens ${cam.fov.toFixed(0)}° vertical`;
    } else {
      if (frameN % 4 === 0) { const d = focusDistance(room, cam); if (d < 40) X.focusT = d; }
      X.focus = lerp(X.focus, (X.focusT || 2.5) * (1 + Math.sin(t * 0.45) * 0.08), 1 - Math.exp(-dt * 1.2));
      pipe.render(room.scene, cam, { edge: 0.004, exposure: S.exposure, focus: X.focus, aperture: 0.25 + (1 - clar) * 1.1, base: 0.4 + (1 - clar) * 6.5, vis, seed: S.seed % 97, time: t });
      if (!X.peak && (pr > 0.3 || t > 7)) { X.peak = true; S.keep = cvEl.toDataURL('image/jpeg', 0.86); }
    }
    if (DEV) devInfo({ pr, vis, clar, fps, ms: 1000 / Math.max(1, fps) });
    if (S.end && X.out > 2.6) { if (!S.keep) S.keep = cvEl.toDataURL('image/jpeg', 0.86); leave(); return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
// in the demo, close the eyes once and open the process sheet once, so both are seen
function demoBeats(pr) {
  const X = S.X;
  if (X.demo === 0 && pr > 0.36) { X.demo = 1; blink('closed'); setTimeout(() => blink('open'), 8000); }
  if (X.demo === 1 && pr > 0.5 && S.eyes === 'open') { X.demo = 2; toggleHow(true); setTimeout(() => toggleHow(false), 8000); }
}


/* ------------------------------------------------------------------ 09 what remains: the frame it kept, in the
   middle of the page; the sentence stays bottom left; how the room was made, top right */
async function leave() {
  S.gen++; stopWalk(); S.reach = 9; setWhere(9); setPhase('after');
  openEyes(); toggleHow(false);
  const gen = S.gen;
  $('#frame').classList.remove('on'); $('#dev').hidden = true;
  document.body.classList.remove('walking');
  await sleep(900); if (gen !== S.gen) return;
  $('#notes').innerHTML = '';
  if (S.room) {
    const no = String(S.seed % 10000).padStart(4, '0'), f = S.film, R = S.room, top = SIX.slice().sort((a, b) => S.q[b] - S.q[a]);
    $('#no').innerHTML = `<span>No. ${no}</span><span>view ${String(S.pick + 1).padStart(2, '0')} of 49</span>`;
    $('#keep').src = S.keep || S.rawShot || '';
    const placed = R.log.items.filter(i => i.placed).length, nTried = (S.ledgerN || []).reduce((a, b) => a + (b || 0), 0);
    const facts = [
      ['read', top.slice(0, 2).map(k => `${EMO_LABEL[k]} ${S.q[k].toFixed(2)}`).join(', ')],
      ['room', `${R.W.toFixed(2)} × ${R.D.toFixed(2)} × ${R.H.toFixed(2)} m${S.P && S.P.palette ? `, colours from <i>${esc(LOOKN[S.P.palette] || S.P.palette)}</i>` : ''}`],
      ['layout', f ? `<i>${esc(f.film)}</i>${f.year ? ' (' + f.year + ')' : ''}` : '—'],
      ['furniture', `${placed} objects`],
      ['view', `${S.pick + 1} of 49${S.V ? `, match ${S.V.m[S.pick].toFixed(2)}` : ''}`],
      ['film', S.look.mix.map(m => esc(m.en)).join(' + ')],
      ['judged', `${nTried} views and rooms, ${S.judge ? esc(S.judge.label) : ''}`],
    ];
    $('#tr').innerHTML = `<dl id="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  }
  $('#after').classList.add('on'); document.body.classList.remove('inside'); document.body.classList.add('stage');
  S.busy = false;
}

/* ------------------------------------------------------------------ dev */
function devInfo({ pr, vis, clar, fps, ms = 0 }) {
  const d = $('#dev'); d.hidden = false;
  const P = S.P;
  d.textContent = [
    `text    (${S.src})  ` + SIX.map(k => k + ' ' + (S.q[k] || 0).toFixed(2)).join('  '),
    `says    ` + Object.entries(S.cons).map(([k, v]) => k + (v === true ? '' : '=' + v)).join(' '),
    `layout  ${S.film ? S.film.film + ' · ' + S.film.id + ' · ' + JSON.stringify(S.film.tags) : '—'}`,
    `room    W ${S.room.W.toFixed(2)}  D ${S.room.D.toFixed(2)}  H ${S.room.H.toFixed(2)}  window ${S.room.winWall}  density ${P.density.toFixed(2)}  palette ${P.palette || '—'} ${(P.tint || 0).toFixed(2)}`,
    `light   sun ${P.sunI.toFixed(1)} @ ${P.sunElev.toFixed(0)}°  lamp ${P.lamp.toFixed(2)}  exposure ${S.exposure.toFixed(2)}`,
    `look    ` + S.look.mix.map(m => `${m.id} ${(m.k * 100).toFixed(0)}%`).join(' + ') + (pipe.bypass ? '  FILTER OFF' : '  (F toggles)'),
    `view    kept ${S.pick + 1} · match ${S.V ? S.V.m[S.pick].toFixed(3) : '—'} · ${S.judge ? S.judge.label : ''}`,
    `walk    ${(pr * 100).toFixed(0)}%  clarity ${clar.toFixed(2)}  visibility ${vis.toFixed(2)}  ${fps.toFixed(0)} fps  eyes ${S.eyes}`,
    `quality level ${qLevel} · ${pipe.w}×${pipe.h} px · ${QUALITY[qLevel].taps} lens taps · msaa ${pipe.msaa} · ${ms.toFixed(1)} ms/frame · auto ${autoOn ? 'on' : 'off'}`,
  ].join('\n');
}

/* ------------------------------------------------------------------ the cover's rooms (built ahead, fast: the
   cover's sentences were read ahead of time, and their rooms are made from the emotions' anchor rooms, without
   the search; they are teasers. A click on one takes its sentence to the writing page.) */
async function prepare(text, { meter = S.phase === 'entry' } = {}) {
  await ready;
  // v12: the cover's rooms are made exactly as v5 made them: the word list's intensities, sharpened (pow 2.2)
  const seed = hash(text), r = fromLexicon(text), cons = constraints(text);
  const P = roomParams(r.w, cons), film = chooseFilm(MODEL, YEARS, r.w, P, cons, seed);
  const keepLook = S.look;
  const look = pipe.chooseLook(r.w, MODEL);
  const room = await buildRoom({ renderer: pipe.R, P, cons, film, seed });
  measureItems(room.log);
  const B = { text, seed, w: r.w, q: r.q, src: r.src, cons, P, film, look, room };
  B.exposure = meter ? meterExposure(B) : null;
  if (keepLook && S.phase !== 'entry') { pipe.look = keepLook; applyLook(S); }
  return B;
}
// each room keeps its own film look; put it on the shader before drawing that room
function applyLook(B) {
  for (const [k, v] of Object.entries(B.look.params)) if (pipe.filter.uniforms['u_' + k]) pipe.filter.uniforms['u_' + k].value = v;
  pipe.filter.uniforms.u_rain.value = B.cons.rain ? 0.3 : 0;
}
function ensureSize(w, h) { if (pipe.w < w || pipe.h < h) pipe.resize(Math.max(pipe.w, w), Math.max(pipe.h, h)); }
function meterExposure(B, ps = poses(B.room, B.seed)) {
  const a = innerWidth / innerHeight, cw = 160, ch = Math.round(160 / a);
  ensureSize(cw, ch);
  pipe.R.shadowMap.needsUpdate = true;
  const mx = B.P.mix, target = 0.36 + 0.1 * mx.warm + 0.1 * mx.calm + 0.08 * (mx.joyful || 0) - 0.06 * mx.oppress - 0.03 * mx.lonely;
  let ex = 1;
  for (let it = 0; it < 4; it++) {
    let m = 0;
    for (let j = 0; j < 3; j++) { const cam = camFrom(ps[j * 7 % ps.length], a); m += features(pipe.thumb(B.room.scene, cam, 0, 0, cw, ch, ex), cw, ch)[0] / 3; }
    ex = THREE.MathUtils.clamp(ex * Math.pow(target / Math.max(m, 0.01), 1.3), 0.05, 40);
  }
  return ex;
}
/* v12: the same metering for the cover, without stopping it: each of the four passes draws its three views off
   screen and reads them back later; the cover calls step() every frame until ex is set. */
function meterJob(B, ps = poses(B.room, B.seed)) {
  const a = innerWidth / innerHeight, cw = 160, ch = Math.round(160 / a);
  const mx = B.P.mix, target = 0.36 + 0.1 * mx.warm + 0.1 * mx.calm + 0.08 * (mx.joyful || 0) - 0.06 * mx.oppress - 0.03 * mx.lonely;
  const job = { ex: null, it: 0, cur: 1, wait: null, compiled: false };
  job.step = () => {
    if (job.ex != null || job.wait) return;
    if (job.it === 0) pipe.R.shadowMap.needsUpdate = true;
    const reads = [0, 1, 2].map(j => pipe.acesThumbAsync(B.room.scene, camFrom(ps[j * 7 % ps.length], a), cw, ch, job.cur));
    job.wait = Promise.all(reads).then(bufs => {
      const m = bufs.reduce((s, b) => s + features(b, cw, ch)[0] / 3, 0);
      job.cur = THREE.MathUtils.clamp(job.cur * Math.pow(target / Math.max(m, 0.01), 1.3), 0.05, 40);
      job.wait = null; if (++job.it >= 4) job.ex = job.cur;
    }, () => { job.wait = null; job.ex = job.cur; });
  };
  return job;
}

/* ------------------------------------------------------------------ go */
entry = createEntry({
  pipe, sound, EXAMPLES, prepare, applyLook, enterRoom: (B) => fromEntry(B.text), meter: meterExposure, meterJob, write: fromEntry, fovFor, sizeCanvas, Drawing, govern,
  ready, phase: () => S.phase, demo: () => DEMO,
});
showEntry();
