// Room Zero v11 · the search. Every decision about the room is made the same way (the teacher: "same decision
// making process for all aspects"): make candidates -> render them -> the judge says which emotions each one
// shows -> keep the one closest to what the text asked for.
//
//   1 size & light  cross-entropy method (CEM): ~12 random rooms around the text's first guess, the best quarter
//                   become the centre and spread of the next round, three rounds. Size, window, sun, lamp,
//                   density, wear, and colours from the palettes found for the 50 film looks.
//   2 layout        where the bed and the window are, as found in the film stills: one room per layout that occurs
//   3 furniture     slot by slot, each piece of the library that fits the slot
//   4 view          49 places to stand in the final room; the judge and Jason's RankNet look at each
//   5 film look     the kept view through each of the 50 looks; the best two are blended
//
// Score: match = exp(-KL(q || p)), q = the text's six shares, p = the judge's six probabilities for a view
// (1 = the view shows exactly the mix of emotions the text has). The RankNet (a surrogate of one team member's
// taste, so far lonely only) adds a nudge in the views stage: toward its lonelier views as far as the text is lonely.
import * as THREE from 'three';
import { SIX } from './text.js';
import { match } from './judge.js';
import { buildRoom, disposeRoom, constrain, LIBRARY } from './room.js';
import { features, scoreViews } from './render.js';
import { rng } from './emotion.js';

export const RANGES = {
  W: [2.6, 5.6], D: [3.0, 6.0], H: [2.3, 3.4], win: [0.6, 2.0], winH: [0.6, 2.0], sill: [0.5, 1.4],
  sunElev: [2, 40], sunAz: [-40, 40], sunI: [0.2, 7.5], skyI: [0.5, 2.8], amb: [0.05, 0.45], lamp: [0, 1],
  density: [0, 1], wear: [0, 1], fog: [0.15, 0.5], curtain: [0.1, 0.9], tint: [0, 1],
};
const KEYS = Object.keys(RANGES);
export const STAGES = [
  { id: 'size', no: '03', name: 'Size & light', say: 'rooms of different sizes, windows, light and colours' },
  { id: 'layout', no: '04', name: 'Layout', say: 'where the bed and the window are, from the film stills' },
  { id: 'furniture', no: '05', name: 'Furniture', say: 'which piece of furniture goes in each place' },
  { id: 'view', no: '06', name: 'View', say: 'where to stand: 49 places in the room' },
  { id: 'film', no: '07', name: 'Film look', say: 'the kept view through 50 film looks' },
];
const JW = 256, JH = 160;                         // the judge's views: the encoder crops the middle 160 x 160
const clamp01 = x => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// a normal random number
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// the two standard views every candidate is judged from: from the door (the middle of the front wall), and from
// the front-right corner across the room
export function judgeCams(room, aspect = JW / JH) {
  const W = room.W, D = room.D, out = [];
  const make = (x, z, tx, ty, tz) => {
    for (let k = 0; k < 6 && !room.free(x, z, 0.15); k++) { x *= 0.85; z *= 0.88; }      // step out of furniture
    const c = new THREE.PerspectiveCamera(64, aspect, 0.05, 40); c.position.set(x, 1.5, z); c.lookAt(tx, ty, tz); c.updateMatrixWorld(); return c;
  };
  out.push(make(0, D / 2 - 0.3, 0, 1.05, -D / 2));
  out.push(make(W / 2 - 0.35, D / 2 - 0.35, -W / 4, 1.0, -D / 3));
  return out;
}

export class Search {
  /* ctx: { pipe, judge, ranknet (weights of the pilot RankNet), palettes, films (model.json film list), years,
            text, q (six shares), w, cons, P0 (roomParams of the text), film0 (the still chooseFilm picked), seed,
            on(event) } */
  constructor(ctx) {
    Object.assign(this, ctx);
    this.r = rng(this.seed + 404);
    this.gen = 0; this.log = { size: [], layout: [], furniture: [], view: null, film: null };
    this.best = { P: this.P0, tags: (this.film0 && this.film0.tags) || null, pick: {}, film: this.film0 };
    this.cost = null;     // seconds per candidate room, measured
  }
  cancel() { this.gen++; }
  emit(type, data) { try { this.on && this.on({ type, ...data }); } catch (e) { console.error(e); } }

  /* ---------------------------------------------------------------- the score */
  // like a camera: aim for a mid-grey that leans with the mood (as the walk does). v12: starts from the last room's
  // exposure (rooms in a row are alike) and corrects once from two small views read back without stopping the page
  // (v11: three passes from scratch, each waiting)
  async exposureFor(room, cams, mix) {
    const target = 0.36 + 0.1 * (mix.warm || 0) + 0.1 * (mix.calm || 0) + 0.08 * (mix.joyful || 0) - 0.06 * (mix.oppress || 0) - 0.03 * (mix.lonely || 0);
    let ex = this.lastEx || 1;
    for (let it = 0; it < 1; it++) {
      const bs = await Promise.all(cams.map(c => this.pipe.rawThumbAsync(room.scene, c, 64, 40, ex)));
      const m = bs.reduce((s, b) => s + features(b.data, 64, 40)[0], 0) / bs.length;
      ex = THREE.MathUtils.clamp(ex * Math.pow(target / Math.max(m, 0.01), 1.3), 0.05, 40);
    }
    return (this.lastEx = ex);
  }
  // render a room from its judge views; returns the images (and depth images, if the judge has a depth part)
  async shoot(room, mix) {
    this.pipe.R.shadowMap.needsUpdate = true;
    room.update && room.update(0);
    const cams = judgeCams(room);
    const ex = await this.exposureFor(room, cams, mix);
    const [imgs, depths] = await Promise.all([
      Promise.all(cams.map(c => this.pipe.rawThumbAsync(room.scene, c, JW, JH, ex))),
      this.judge.usesDepth ? Promise.all(cams.map(c => this.pipe.depthThumbAsync(room.scene, c, JW, JH))) : null,
    ]);
    return { imgs, depths, ex };
  }
  async score(imgs, depths) {
    const J = await this.judge.judge(imgs, depths);
    const p = Object.fromEntries(SIX.map(k => [k, J.reduce((s, j) => s + j.p[k], 0) / J.length]));
    return { p, m: match(this.q, p), each: J.map(j => match(this.q, j.p)) };
  }
  // one candidate made ready: built (small textures) and photographed from the judge's views
  async prep(spec) {
    const t0 = performance.now();
    const room = await buildRoom({ renderer: this.pipe.R, P: spec.P, cons: this.cons, film: spec.film || this.best.film, seed: this.seed, exact: true, tags: spec.tags, pick: spec.pick, lite: true });
    const t1 = performance.now();
    const shot = await this.shoot(room, spec.P.mix);
    const pf = this.prof || (this.prof = { n: 0, build: 0, shoot: 0, judge: 0, wall: 0 });
    pf.build += t1 - t0; pf.shoot += performance.now() - t1;
    return { room, shot };
  }
  /* several candidates in a row. v12: while the judge (in its worker) looks at one room, the next one is already being
     built and photographed here, so the two kinds of work overlap instead of taking turns.
     items: [{ spec, extra }]; returns one record per item, in order */
  async tryMany(stage, items, i0 = 0, n = null) {
    const gen = this.gen, out = [];
    let nextP = items.length ? this.prep(items[0].spec) : null, tLast = performance.now();
    const drop = p => p && p.then(c => disposeRoom(c.room), () => {});
    try {
      for (let k = 0; k < items.length; k++) {
        const { spec, extra = {} } = items[k];
        const cur = await nextP; nextP = null;
        if (gen !== this.gen) { disposeRoom(cur.room); throw new Error('cancelled'); }
        const i = i0 + k;
        this.emit('show', { stage, room: cur.room, i, n, ex: cur.shot.ex, P: spec.P, ...extra });      // the page takes the room into the box (and disposes it later)
        const tj = performance.now(), scP = this.score(cur.shot.imgs, cur.shot.depths);
        if (k + 1 < items.length) nextP = this.prep(items[k + 1].spec);
        const sc = await scP;
        const now = performance.now(), dt = (now - tLast) / 1000; tLast = now;
        this.cost = this.cost == null ? dt : lerp(this.cost, dt, 0.3);
        if (this.prof) { this.prof.n++; this.prof.judge += now - tj; this.prof.wall += dt * 1000; }
        const rec = { ...spec, ...sc, i, ex: cur.shot.ex, thumb: cur.shot.imgs[0], dims: [cur.room.W, cur.room.D, cur.room.H] };
        this.emit('scored', { stage, rec, i, n, ...extra });
        out.push(rec);
        if (gen !== this.gen) throw new Error('cancelled');
      }
    } finally { drop(nextP); }
    return out;
  }
  async try(stage, spec, i, n, extra = {}) { return (await this.tryMany(stage, [{ spec, extra }], i, n))[0]; }

  /* ---------------------------------------------------------------- 1 size & light (CEM) */
  toUnit(P) { return KEYS.map(k => k === 'tint' ? 0.35 : clamp01((P[k] - RANGES[k][0]) / (RANGES[k][1] - RANGES[k][0]))); }
  fromUnit(u, pal) {
    const P = JSON.parse(JSON.stringify(this.P0));
    KEYS.forEach((k, j) => { if (k !== 'tint') P[k] = lerp(RANGES[k][0], RANGES[k][1], clamp01(u[j])); });
    const t = clamp01(u[KEYS.indexOf('tint')]), pl = this.palettes[pal];
    if (pl) for (const c of ['wall', 'floor', 'linen', 'rug']) P[c] = lerp3(this.P0[c], pl[c], t);
    P.palette = pl ? pl.id : null; P.tint = t;
    return constrain(P, this.cons);       // night, rain, no window, the lamp: the text still overrides
  }
  async size() {
    const gen = this.gen, nP = this.palettes.length;
    let mu = this.toUnit(this.P0), sd = KEYS.map(k => k === 'tint' ? 0.3 : 0.2);
    let pw = new Array(nP).fill(1 / nP);
    const rounds = this.budget.sizeRounds.slice(), all = [], t0 = performance.now();
    let n0 = 0;
    for (let rd = 0; rd < rounds.length; rd++) {
      // after the first round the real cost of a room is known: the later rounds shrink to fit ~16 s (never grow)
      if (rd > 0 && this.cost) {
        const left = Math.max(0, SIZE_SECONDS - (performance.now() - t0) / 1000), fit = Math.round(left / this.cost);
        const want = rounds.slice(rd).reduce((s, x) => s + x, 0);
        if (fit < want) for (let k = rd; k < rounds.length; k++) rounds[k] = Math.max(3, Math.round(rounds[k] * fit / want));
      }
      const n = rounds[rd], cands = [];
      for (let i = 0; i < n; i++) {
        if (rd === 0 && i === 0) { cands.push({ u: mu.slice(), pal: -1 }); continue; }       // the text's first guess, as it is
        const u = mu.map((m, j) => clamp01(m + sd[j] * gauss(this.r)));
        let x = this.r(), pal = 0; while (pal < nP - 1 && (x -= pw[pal]) > 0) pal++;
        cands.push({ u, pal });
      }
      const items = cands.map((c, i) => {
        const P = c.pal < 0 ? constrain(JSON.parse(JSON.stringify(this.P0)), this.cons) : this.fromUnit(c.u, c.pal);
        if (c.pal < 0) { P.palette = null; P.tint = 0; }
        return { spec: { P }, extra: { round: rd + 1, rounds: rounds.length, inRound: i + 1, roundN: n } };
      });
      const recs = await this.tryMany('size', items, n0, null);
      recs.forEach((rec, i) => { rec.u = cands[i].u; rec.pal = cands[i].pal; rec.round = rd + 1; all.push(rec); });
      if (gen !== this.gen) throw new Error('cancelled');
      n0 += n;
      // the best quarter (at least three) set the next round
      const el = recs.concat(all.filter(a => a.round < rd + 1)).sort((a, b) => b.m - a.m).slice(0, Math.max(3, Math.round(n / 4)));
      mu = mu.map((m, j) => lerp(m, el.reduce((s, e) => s + e.u[j], 0) / el.length, 0.75));
      sd = sd.map((s0, j) => { const m = el.reduce((s, e) => s + e.u[j], 0) / el.length; const v = Math.sqrt(el.reduce((s, e) => s + (e.u[j] - m) ** 2, 0) / el.length); return Math.max(0.04, lerp(s0, v, 0.6)); });
      const f = new Array(nP).fill(0.2 / nP); for (const e of el) if (e.pal >= 0) f[e.pal] += 0.8 / el.length;
      const fs = f.reduce((a, b) => a + b); pw = pw.map((p, k) => 0.5 * p + 0.5 * f[k] / fs);
      this.emit('round', { stage: 'size', round: rd + 1, rounds: rounds.length, best: el[0] });
    }
    all.sort((a, b) => b.m - a.m);
    this.best.P = all[0].P; this.log.size = all;
    return all[0];
  }

  /* ---------------------------------------------------------------- 2 layout */
  layouts() {
    const F = this.films || [], seen = new Map();
    // rank the stills as chooseFilm does (closest to the text), then keep the first still of each bed / window layout
    const ranked = F.map(f => ({ f, s: (f.tags && f.tags.light === (this.film0 && this.film0.want) ? 0.3 : 0) + this.r() * 0.01 })).sort((a, b) => b.s - a.s);
    for (const { f } of ranked) {
      const t = f.tags || {}; if (!t.bed || !t.win) continue;
      const key = t.bed + t.win; if (!seen.has(key)) seen.set(key, { key, tags: { ...t }, film: { ...f, year: this.years[f.id] || '' }, count: 0 });
      seen.get(key).count++;
    }
    return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, this.budget.layouts);
  }
  async layout() {
    const gen = this.gen, L = this.layouts(), recs = [];
    const got = await this.tryMany('layout', L.map(l => ({ spec: { P: this.best.P, tags: l.tags, film: l.film }, extra: { key: l.key, count: l.count } })), 0, L.length);
    got.forEach((rec, i) => { rec.key = L[i].key; rec.count = L[i].count; recs.push(rec); });
    if (gen !== this.gen) throw new Error('cancelled');
    recs.sort((a, b) => b.m - a.m);
    if (recs[0]) { this.best.tags = recs[0].tags; this.best.film = recs[0].film; }
    this.log.layout = recs;
    return recs[0];
  }

  /* ---------------------------------------------------------------- 3 furniture */
  async furniture() {
    const gen = this.gen;
    // which slots this room fills: build it once and read its log
    const probe = await buildRoom({ renderer: this.pipe.R, P: this.best.P, cons: this.cons, film: this.best.film, seed: this.seed, exact: true, tags: this.best.tags, lite: true });
    const used = new Map();
    for (const it of probe.log.items) for (const [kind, list] of Object.entries(LIBRARY)) if (it.placed && list.some(o => o.id === it.id) && !used.has(kind)) used.set(kind, it.id);
    disposeRoom(probe);
    const order = ['bed', 'cabinet', 'chair', 'shelf', 'desk', 'nightstand', 'tableLamp', 'pendant'].filter(k => used.has(k));
    const pick = {}, rows = [];
    // as many pieces as fit in ~12 s at the measured cost of a room, and never more than the budget allows
    const fit = this.cost ? Math.max(4, Math.round(FURN_SECONDS / this.cost)) : Infinity;
    let n = 0; const total = Math.min(this.budget.furniture, fit, order.reduce((s, k) => s + LIBRARY[k].length, 0));
    for (const kind of order) {
      if (n >= total) break;
      const opts = LIBRARY[kind].slice(0, Math.max(0, total - n));
      const recs = await this.tryMany('furniture', opts.map(o => ({ spec: { P: this.best.P, tags: this.best.tags, pick: { ...pick, [kind]: o.id } }, extra: { kind, id: o.id } })), n, total);
      n += opts.length;
      recs.forEach((rec, i) => { rec.kind = kind; rec.id = opts[i].id; });
      if (gen !== this.gen) throw new Error('cancelled');
      if (!recs.length) break;
      recs.sort((a, b) => b.m - a.m);
      pick[kind] = recs[0].id;
      rows.push({ kind, recs, was: used.get(kind) });
    }
    this.best.pick = pick; this.log.furniture = rows;
    return { pick, rows };
  }

  /* ---------------------------------------------------------------- 4 view (in the final room, full size) */
  async finalRoom() {
    return buildRoom({ renderer: this.pipe.R, P: this.best.P, cons: this.cons, film: this.best.film, seed: this.seed, exact: true, tags: this.best.tags, pick: this.best.pick });
  }
  async view(room, ps, exposure) {
    const gen = this.gen, aspect = JW / JH, cams = ps.map(p => camFrom(p, aspect));
    this.pipe.R.shadowMap.needsUpdate = true;
    // v12: seven views at a time are drawn and read back without stopping the page; each group goes to the judge
    // while the next is drawn
    const N = cams.length, imgs = new Array(N), feats = new Array(N), depths = this.judge.usesDepth ? new Array(N) : null, J = [];
    let chain = Promise.resolve();
    for (let i = 0; i < N; i += 7) {
      const cs = cams.slice(i, i + 7);
      const [bs, ds] = await Promise.all([Promise.all(cs.map(c => this.pipe.rawThumbAsync(room.scene, c, JW, JH, exposure))),
        depths ? Promise.all(cs.map(c => this.pipe.depthThumbAsync(room.scene, c, JW, JH))) : null]);
      if (gen !== this.gen) throw new Error('cancelled');
      bs.forEach((b, k) => { imgs[i + k] = b; feats[i + k] = features(b.data, JW, JH); if (ds) depths[i + k] = ds[k]; });
      this.emit('viewShot', { i: i + bs.length - 1, n: N, img: bs[bs.length - 1] });
      const jp = this.judge.judge(bs, ds);
      chain = chain.then(async () => { J.push(...await jp); if (gen === this.gen) this.emit('viewJudged', { done: J.length, n: N, p: J.map(j => j.p) }); });
    }
    await chain;
    if (gen !== this.gen) throw new Error('cancelled');
    const m = J.map(j => match(this.q, j.p));
    // the RankNet (pilot: lonely, from Jason's 52 votes): standardised over these views, it pulls toward its
    // lonelier views as far as the text is lonely, away from them as far as it is not
    const z = a => { const mu = a.reduce((x, y) => x + y, 0) / a.length, sd = Math.sqrt(a.reduce((x, y) => x + (y - mu) ** 2, 0) / a.length) || 1; return a.map(v => (v - mu) / sd); };
    const LAMBDA = 0.35, R = this.ranknetE;
    let rk, lean, rkTerm, rkKind;
    if (R && R.encoder === this.judge.encoder && R.emotions && Object.keys(R.emotions).length) {
      // the trained RankNet (train/train_ranknet.py): one score per emotion on the judge's own embeddings; each
      // pulls as far as the text has more of that emotion than an even mix
      const per = {}; for (const [k, h] of Object.entries(R.emotions)) per[k] = z(J.map(j => h.w.reduce((s, w, d) => s + w * (j.e[d] - R.mu[d]) / R.sd[d], 0)));
      rkTerm = J.map((_, i) => Object.entries(per).reduce((s, [k, v]) => s + ((this.q[k] || 0) - 1 / SIX.length) * v[i], 0));
      rk = per.lonely || rkTerm; lean = null; rkKind = `RankNet (${R.voter}, ${Object.keys(R.emotions).length} emotions)`;
    } else {
      // the pilot (lonely only, Jason's 52 votes, 9 hand-made features): toward its lonelier views as far as the
      // text is lonely, away from them as far as it is not
      rk = scoreViews(feats, this.ranknet || {}); lean = (this.q.lonely || 0) - 1 / SIX.length;
      const zr = z(rk); rkTerm = zr.map(v => lean * v); rkKind = 'pilot RankNet (lonely, 52 votes)';
    }
    const fit = m.map((x, i) => Math.log(Math.max(x, 1e-6)) + LAMBDA * rkTerm[i]);
    // a kept view has to show the bed and must not be mostly black or white: the room has to read as a bedroom
    const sees = ps.map(p => { const c = camFrom(p, aspect), fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); return fr.containsPoint(room.bedCenter); });
    let valid = ps.map((_, i) => i).filter(i => sees[i] && feats[i][0] > 0.12 && feats[i][0] < 0.88 && feats[i][4] < 0.6);
    if (valid.length < 5) valid = ps.map((_, i) => i).filter(i => feats[i][0] > 0.08);
    if (!valid.length) valid = ps.map((_, i) => i);
    const pick = valid.reduce((a, i) => fit[i] > fit[a] ? i : a, valid[0]);
    this.log.view = { m, rk, rkTerm, rkKind, fit, valid, pick, p: J.map(j => j.p), lean: lean ?? 0, LAMBDA, feats, imgs };
    return this.log.view;
  }

  /* ---------------------------------------------------------------- 5 film look */
  async film(room, pose, exposure) {
    const gen = this.gen, ids = Object.keys(this.pipe.looks), cam = camFrom(pose, JW / JH);
    const looks = ids.map(id => ({ id, params: this.pipe.lookParams([[id, 1]]) }));
    this.pipe.R.shadowMap.needsUpdate = true;
    const [raw, imgs] = await Promise.all([this.pipe.rawThumbAsync(room.scene, cam, JW, JH, exposure), this.pipe.lookThumbsAsync(room.scene, cam, JW, JH, exposure, looks)]);
    if (gen !== this.gen) throw new Error('cancelled');
    this.emit('filmShots', { imgs, raw });
    const baseP = this.score([raw]), J = [];
    // all fifty go to the judge at once, in batches of ten; the page hears as each batch comes back
    const parts = []; for (let i = 0; i < imgs.length; i += 10) parts.push(this.judge.judge(imgs.slice(i, i + 10)));
    for (const p of parts) {
      J.push(...await p);
      if (gen !== this.gen) throw new Error('cancelled');
      this.emit('filmJudged', { done: J.length, n: imgs.length, m: J.map(j => match(this.q, j.p)) });
    }
    const base = (await baseP).m;
    const ranked = ids.map((id, i) => [id, match(this.q, J[i].p), J[i].p]).sort((a, b) => b[1] - a[1]);
    // blend the best two, by how well each matched
    const top = ranked.slice(0, 2), tot = top.reduce((s, t) => s + t[1], 0) || 1;
    const mix = top.map(([id, m]) => [id, m / tot, m]);
    this.log.film = { ranked, base, mix, imgs };
    return this.log.film;
  }
}

export function camFrom(p, aspect) {
  const c = new THREE.PerspectiveCamera(innerWidth > innerHeight ? Math.min(p.fov * 0.8, 48) : p.fov, aspect, 0.05, 40);
  c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); c.updateMatrixWorld(); return c;
}

/* how many candidates this computer can afford: the judge's speed was measured when it loaded (ms per image);
   a candidate room is ~2 images plus building and rendering (~0.35 s; v12: the two overlap). Aim for about 18 s of
   searching in all; once the first rooms are timed, size & light keeps to ~9 s and furniture to ~6 s. */
const SIZE_SECONDS = 9, FURN_SECONDS = 6;
export function budgetFor(judgeMs) {
  const per = Math.max(0.35, 2 * (judgeMs || 150) / 1000);   // seconds per candidate room
  const rooms = Math.max(14, Math.min(40, Math.round(18 / per)));
  const size = Math.round(rooms * 0.5), lay = 7, furn = Math.max(4, rooms - size - lay);
  const r1 = Math.max(6, Math.round(size * 0.45)), r2 = Math.max(4, Math.round(size * 0.32)), r3 = Math.max(3, size - r1 - r2);
  return { sizeRounds: [r1, r2, r3], layouts: lay, furniture: furn, perRoom: per };
}
