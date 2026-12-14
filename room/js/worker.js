// Room Zero v13 · the models, off the page. v13: the reader is the small one (js/mini.js, 22 MB) for English, and the
// big one (mDeBERTa, 339 MB) only for other languages, fetched the first time it is needed; the judge stays on the
// CPU (the graphics-card trial of v12 meant fetching a second, 168 MB copy of CLIP; on this laptop it lost anyway).
// Room Zero v12 · the models, off the page. Two of these run: one reads the text (mDeBERTa), one is the judge's eye
// (CLIP or DINO). In v11 both ran on the page itself, so the page stopped drawing whenever a model thought, and the
// clause highlights (hundreds of readings) held up the whole search.
//
// Messages in : { id, op, args }      op: 'reader:load' | 'read' | 'spans' | 'judge:load' | 'embed'
// Messages out: { id, ok, result } | { id, err } | { id, part } (one clause of 'spans') | { ev: 'progress', e }
//               | { ev: 'judge', info } (the judge moved to a faster device)
import { T } from './models.js';
import { createReader } from './text.js';
import { createMini, needsBig } from './mini.js';

const post = (m, tr) => self.postMessage(m, tr || []);
const progress = e => { if (e && e.file && (e.status === 'progress' || e.status === 'done')) post({ ev: 'progress', e: { file: e.file, status: e.status, loaded: e.loaded, total: e.total } }); };
const base = new URL('../../assets/hf/', import.meta.url).href;

/* ------------------------------------------------------------------ the reader */
let reader = null, mini = null;
// the small reader, if its layer is there (assets/data/reader_head.json); null if not, and the big one reads
async function miniLoad() {
  if (!mini) mini = (async () => {
    const head = await fetch(new URL('../../assets/data/reader_head.json', import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!head) return null;
    const M = createMini(T, { head, onProgress: progress }); await M.load();
    return M;
  })();
  return mini;
}
async function readerFor(text) { const M = await miniLoad(); return M && !needsBig(text || '') ? M : bigLoad(); }
async function readerLoad() { return (await miniLoad()) || bigLoad(); }
async function bigLoad() {
  if (!reader) reader = (async () => {
    const calib = await fetch(new URL('../../assets/data/text_calib.json', import.meta.url)).then(r => r.json()).catch(() => null);
    const R = createReader(T, { device: 'wasm', onProgress: progress, store: null, calib });
    await R.load(); await R.calibrate();
    return R;
  })();
  return reader;
}

/* ------------------------------------------------------------------ the judge's eye */
const IDS = { clip: 'Xenova/clip-vit-base-patch32', dino: 'Xenova/dinov2-small' };
let eye = null;
// what the image processor does (shortest edge to `size`, centre square of `crop`, scale to 0..1, normalise), done
// here directly on the rendered pixels; in v11 the processor resized through a canvas, which read back from the
// graphics card and cost seconds per stage. (Bilinear here, bicubic in the processor: the difference is a few grey
// levels at the edges.)
function pixels(bufs, pre) {
  const S = pre.size.shortest_edge, C = pre.crop_size.height, mean = pre.image_mean, std = pre.image_std;
  const out = new Float32Array(bufs.length * 3 * C * C), plane = C * C;
  bufs.forEach(({ data, w, h }, b) => {
    const sc = S / Math.min(w, h), nw = Math.round(w * sc), nh = Math.round(h * sc);
    const ox = Math.floor((nw - C) / 2), oy = Math.floor((nh - C) / 2), o = b * 3 * plane;
    for (let y = 0; y < C; y++) {
      // readPixels rows run bottom-up: image row Y is buffer row h-1-Y
      const v = Math.min(h - 1, Math.max(0, (oy + y + 0.5) / sc - 0.5)), y0 = Math.floor(v), y1 = Math.min(h - 1, y0 + 1), fy = v - y0;
      const r0 = (h - 1 - y0) * w * 4, r1 = (h - 1 - y1) * w * 4;
      for (let x = 0; x < C; x++) {
        const u = Math.min(w - 1, Math.max(0, (ox + x + 0.5) / sc - 0.5)), x0 = Math.floor(u), x1 = Math.min(w - 1, x0 + 1), fx = u - x0;
        const a = r0 + x0 * 4, bb = r0 + x1 * 4, c = r1 + x0 * 4, d = r1 + x1 * 4, i = y * C + x;
        for (let ch = 0; ch < 3; ch++) {
          const val = (data[a + ch] * (1 - fx) + data[bb + ch] * fx) * (1 - fy) + (data[c + ch] * (1 - fx) + data[d + ch] * fx) * fy;
          out[o + ch * plane + i] = (val / 255 - mean[ch]) / std[ch];
        }
      }
    }
  });
  return new T.Tensor('float32', out, [bufs.length, 3, C, C]);
}
async function loadEye(encoder, device) {
  const id = IDS[encoder], dtype = device === 'webgpu' ? 'fp16' : 'q8';
  const o = { device, dtype, progress_callback: progress };
  const model = encoder === 'dino' ? await T.AutoModel.from_pretrained(id, o) : await T.CLIPVisionModelWithProjection.from_pretrained(id, o);
  return { model, device, dtype };
}
async function runEye(E, bufs) {
  const r = await E.model({ pixel_values: pixels(bufs, eye.pre) });
  const t = eye.encoder === 'dino' ? (r.pooler_output || r.last_hidden_state) : r.image_embeds;
  const d = t.dims[t.dims.length - 1], stride = eye.encoder === 'dino' && !r.pooler_output ? t.dims[1] * d : d;
  const out = [];
  for (let b = 0; b < bufs.length; b++) {
    const e = Float32Array.from(t.data.subarray ? t.data.subarray(b * stride, b * stride + d) : t.data.slice(b * stride, b * stride + d));
    let n = 0; for (const x of e) n += x * x; n = Math.sqrt(n) || 1; for (let j = 0; j < d; j++) e[j] /= n;
    out.push(e);
  }
  return out;
}
const probe = () => ({ data: new Uint8Array(256 * 160 * 4).fill(128), w: 256, h: 160 });
async function timeEye(E) {
  await runEye(E, [probe()]);                                   // the first run builds everything: not counted
  const t0 = performance.now(); await runEye(E, [probe(), probe(), probe(), probe()]);
  return (performance.now() - t0) / 4;
}
async function judgeLoad({ encoder = 'clip' }) {
  if (eye) return eye.ready;
  eye = { encoder, busy: Promise.resolve() };
  eye.ready = (async () => {
    eye.pre = await fetch(base + IDS[encoder] + '/preprocessor_config.json').then(r => r.json());
    eye.cur = await loadEye(encoder, 'wasm');
    eye.ms = await timeEye(eye.cur);
    return info();
  })();
  return eye.ready;
}
const info = () => ({ encoder: eye.encoder, device: eye.cur.device, dtype: eye.cur.dtype, ms: eye.ms, threads: T.env.backends.onnx.wasm.numThreads });
async function embed({ bufs }) {
  await eye.ready;
  const out = [];
  // one batch at a time, in the order asked
  const job = eye.busy.then(async () => { for (let i = 0; i < bufs.length; i += 8) out.push(...await runEye(eye.cur, bufs.slice(i, i + 8))); });
  eye.busy = job.catch(() => {});
  await job;
  return out;
}

/* ------------------------------------------------------------------ messages */
self.onmessage = async ({ data: { id, op, args = {} } }) => {
  try {
    let result;
    if (op === 'reader:load') { await readerLoad(); result = true; }
    else if (op === 'read') result = await (await readerFor(args.text)).read(args.text);
    else if (op === 'spans') result = await (await readerFor(args.text)).spans(args.text, sp => post({ id, part: sp }));
    else if (op === 'judge:load') result = await judgeLoad(args);
    else if (op === 'embed') { const E = await embed(args); post({ id, ok: true, result: E }, E.map(e => e.buffer)); return; }
    else throw new Error('unknown op ' + op);
    post({ id, ok: true, result });
  } catch (e) { post({ id, err: String(e && e.stack || e) }); }
};
