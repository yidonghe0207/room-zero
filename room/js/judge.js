// Room Zero v12 · the judge: looks at a rendered view and says how much of each of the six emotions it shows.
//
// The judge is a frozen image encoder (CLIP ViT-B/32, or DINOv2-small) with a small trained layer on top
// (a "linear head"). It is trained by train/train_judge.py on the film stills Jason collected and labelled with the six
// emotions: this is the classifier the brief asks for, trained on purpose with our bias.
// The trained head lives in assets/data/judge_head.json. Until that file exists, a stand-in is used and the page
// says so: CLIP compares each view with a few written descriptions of each emotion (assets/data/judge_standin.json,
// made by train/make_standin.mjs). Same encoder, same images, same output; only the last layer differs.
//
// A head may also have a depth part (trained on depth maps of the same stills); then every view is also rendered as
// a depth image and both parts vote.
import { SIX } from './text.js';
import { call, onWorkerEvent } from './wclient.js';

const softmax = z => { const m = Math.max(...z), e = z.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b); return e.map(x => x / s); };

// v12: the encoder runs in its own worker (js/worker.js): the page sends the rendered views (RGBA, bottom-up) and gets
// back one unit-length embedding per view; the head (a few hundred multiply-adds) stays here.
export class Judge {
  constructor() { this.ready = this.load(); this.ms = null; this.n = 0; }
  async load() {
    const [head, standin] = await Promise.all([
      fetch('../assets/data/judge_head.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('../assets/data/judge_standin.json').then(r => r.json()),
    ]);
    this.head = head && head.colour ? head : null;
    this.standin = standin;
    this.kind = this.head ? 'trained' : 'stand-in';
    this.encoder = this.head ? (this.head.encoder || 'clip') : 'clip';
    const set = i => { this.device = i.device; this.dtype = i.dtype; this.ms = i.ms; this.threads = i.threads; };
    set(await call('judge', 'judge:load', { encoder: this.encoder }));
    onWorkerEvent(m => { if (m.ev === 'judge') set(m.info); });      // the graphics card turned out faster
    return this;
  }
  get label() { return `${this.kind === 'trained' ? 'trained ' + this.encoder.toUpperCase() + ' head' : 'CLIP zero-shot stand-in'} · ${this.device === 'webgpu' ? 'GPU fp16' : 'CPU 8-bit' + (this.threads > 1 ? ', ' + this.threads + ' threads' : '')}`; }
  // image embeddings, unit length (the views are copied to the worker; the page keeps its own)
  async embed(bufs) {
    const E = await call('judge', 'embed', { bufs: bufs.map(({ data, w, h }) => ({ data, w, h })) });
    this.n += bufs.length;
    return E;
  }
  // six probabilities from one embedding, by one part of the head
  probs(e, part = 'colour') {
    if (!this.head) {         // the stand-in: closeness to the written descriptions, CLIP's own temperature
      const z = SIX.map(k => this.standin.logitScale * this.standin.emb[k].reduce((s, x, j) => s + x * e[j], 0));
      return Object.fromEntries(SIX.map((k, i) => [k, softmax(z)[i]]));
    }
    const H = this.head[part], x = e.map((v, j) => (v - H.mu[j]) / H.sd[j]);
    const z = H.W.map((row, c) => row.reduce((s, w, j) => s + w * x[j], H.b[c]));
    const p = softmax(z), out = Object.fromEntries(SIX.map(k => [k, 1e-3]));
    H.classes.forEach((k, c) => { out[k] = p[c]; });
    const s = SIX.reduce((a, k) => a + out[k], 0); for (const k of SIX) out[k] /= s;
    return out;
  }
  get usesDepth() { return !!(this.head && this.head.depth); }
  // views (and their depth images, if the head has a depth part) -> six probabilities each
  async judge(bufs, depths) {
    const E = await this.embed(bufs);
    let D = null; if (this.usesDepth && depths) D = await this.embed(depths);
    return E.map((e, i) => {
      const p = this.probs(e, 'colour');
      if (!D) return { p, e };
      const pd = this.probs(D[i], 'depth'), k = this.head.depthWeight ?? 0.5;
      return { p: Object.fromEntries(SIX.map(c => [c, (1 - k) * p[c] + k * pd[c]])), e };
    });
  }
}

/* how well a view's six emotions match what the text asked for: exp(-KL(q || p)), 1 = exactly */
export function match(q, p) {
  let kl = 0; for (const k of SIX) if (q[k] > 0) kl += q[k] * Math.log(q[k] / Math.max(p[k], 1e-6));
  return Math.exp(-kl);
}
