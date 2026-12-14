// Room Zero v13 · the small reader. A sentence model of 22 MB (all-MiniLM-L6-v2, 8-bit: the meaning of a sentence as
// 384 numbers) and a small layer on top (assets/data/reader_head.json, a few hundred KB) that turns those numbers into
// the same six scores the big reader gives (js/text.js: mDeBERTa, 339 MB). The layer learned them from the big
// reader itself: it read 2,600 sentences about rooms (train/make_corpus.mjs, teach_reader.mjs) and the layer was
// fitted to what it said (train/train_reader.mjs). Sentence by sentence it is not the big reader (same top emotion
// about 2 in 3 on sentences like the training ones, under 1 in 2 on natural memories), but against what people meant
// it does as well: on 81 memories each written for one feeling, the big reader finds that feeling 51% of the time and
// the small one 51% too. 1/15 of the download, ~20 ms instead of 1-2 s.
// It reads English; anything else goes to the big reader.
// Works in the page's worker and in Node: the caller hands in transformers.js.
import { SIX, SCENE, FEEL, clauses, shares } from './text.js';

export const MINI_ID = 'Xenova/all-MiniLM-L6-v2';
const sig = x => 1 / (1 + Math.exp(-x));
// letters outside the Latin alphabets (Chinese, Japanese, Korean, Cyrillic, Greek, Arabic ...) mean the small reader
// would be guessing
export const needsBig = text => /[^\p{Script=Latin}\P{L}]/u.test(text);

// the statements the big reader is asked about (js/text.js); the small one measures how close each clause comes to
// each of them, which is close to what the big one does (it asks, of the whole text, whether it implies each)
export const STATEMENTS = [...new Set(SIX.flatMap(k => [...SCENE[k], ...FEEL[k]]))];
const dot = (a, b, o = 0) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[o + i]; return s; };
// what the layer reads: the whole text's 384 numbers, then for each statement its closeness to the whole text, to
// the closest clause, and to the clauses on average (v13 first tried the 384 numbers alone: 8 of 16 unseen texts
// came out with the big reader's top emotion; the clauses carry what an average over the whole text blurs)
export function featuresOf(whole, parts, stmts) {
  const n = STATEMENTS.length, d = whole.length, f = new Float32Array(d + 3 * n);
  f.set(whole, 0);
  for (let s = 0; s < n; s++) {
    f[d + s] = dot(whole, stmts, s * d);
    let mx = -1, sum = 0; for (const p of parts) { const c = dot(p, stmts, s * d); mx = Math.max(mx, c); sum += c; }
    f[d + n + s] = mx; f[d + 2 * n + s] = sum / parts.length;
  }
  return f;
}

export function headForward(H, x) {
  if (H.mu) { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = (x[i] - H.mu[i]) / H.sd[i]; x = y; }
  const n = H.in, h = H.hidden, z = new Float32Array(h), out = {};
  // v13: the layer that shipped is a straight linear one (ridge regression, hidden = 0): see train/train_reader.mjs
  if (!h) { SIX.forEach((k, o) => { let s = H.b[o]; for (let i = 0; i < n; i++) s += H.W[o * n + i] * x[i]; out[k] = s; }); return out; }
  for (let j = 0; j < h; j++) { let s = H.b1[j]; for (let i = 0; i < n; i++) s += H.W1[j * n + i] * x[i]; z[j] = Math.tanh(s); }
  SIX.forEach((k, o) => { let s = H.b2[o]; for (let j = 0; j < h; j++) s += H.W2[o * h + j] * z[j]; out[k] = H.ysd ? s * H.ysd[o] + H.ymu[o] : s; });
  return out;
}

export function createMini(T, { head, onProgress, device = 'wasm' } = {}) {
  let ext = null;
  async function load() {
    if (!ext) ext = T.pipeline('feature-extraction', MINI_ID, { dtype: 'q8', device, progress_callback: onProgress });
    return ext;
  }
  async function embed(text) { const t = await (await load())(text, { pooling: 'mean', normalize: true }); return Float32Array.from(t.data); }
  let stmts = head && head.stmts ? Float32Array.from(head.stmts) : null;
  async function statements() {
    if (!stmts) { const all = []; for (const s of STATEMENTS) all.push(...await embed(s)); stmts = Float32Array.from(all); }
    return stmts;
  }
  async function features(text) {
    const whole = await embed(text), cl = clauses(text), parts = [];
    if (cl.length > 1) for (const c of cl.slice(0, 12)) parts.push(await embed(c.s)); else parts.push(whole);
    return featuresOf(whole, parts, await statements());
  }
  async function score(text) { return headForward(head, await features(text)); }
  async function read(text) {
    const t0 = performance.now(), v = await score(text);
    const w = Object.fromEntries(SIX.map(k => [k, +sig(9 * v[k]).toFixed(3)]));
    return { v, w, q: shares(v), ms: Math.round(performance.now() - t0), src: 'mini' };
  }
  async function spans(text, onSpan) {
    const cl = clauses(text), out = [];
    if (cl.length < 2) return out;
    for (const c of cl.slice(0, 10)) {
      const v = await score(c.s), [k, x] = SIX.map(k => [k, v[k]]).sort((a, b) => b[1] - a[1])[0];
      const sp = x > 0.08 ? [c.a, c.b, k, +x.toFixed(3)] : [c.a, c.b, null, 0];
      out.push(sp); onSpan && onSpan(sp, out.length, Math.min(cl.length, 10));
    }
    return out;
  }
  return { load, embed, features, statements, score, read, spans };
}
