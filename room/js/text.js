// Room Zero v11 · reading the text with a small language model that runs on this computer.
// The model (mDeBERTa-v3, multilingual, trained for "does sentence A imply sentence B?", 8-bit, 339 MB) is asked,
// for every emotion, whether the memory implies a few short statements ("This is a lonely memory.", "The writer is
// alone." ...). Because it reads whole sentences, "I am not happy" and "I am very happy" come out opposite (sad /
// joyful), in any language; the old word list could not tell them apart.
// Calibration: the model says "yes" to some statements more readily than to others whatever the text is (sad and
// oppressive ones especially). So, once, it reads eight neutral sentences ("There is a bed in the room."), and
// what it says there is taken off every later reading. Checked on 16 memories with an expected emotion
// (train/test_text.mjs): 14 right, against 12 without calibration.
// The six emotions drive the room; the same reading, clause by clause, only shows which words carried what.
// Works in the page and in Node: the caller hands in transformers.js.
export const MODEL_ID = 'Xenova/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7';
export const SIX = ['lonely', 'warm', 'sad', 'oppress', 'calm', 'joyful'];
// two sets of statements: about the memory as a scene, and about how the writer feels
export const SCENE = {
  lonely: ['The writer is alone.', 'Nobody else is there.', 'This is a lonely memory.'],
  warm: ['This is a warm family memory.', 'The writer is at home with people they love.', 'This is a cosy memory.'],
  sad: ['This is a sad memory.', 'Someone died or left.', 'The writer is grieving.'],
  oppress: ['The writer feels trapped.', 'The room is small and stifling.', 'This is a stressful memory.'],
  calm: ['This is a peaceful, quiet memory.', 'The writer feels calm.', 'Nothing disturbs the stillness.'],
  joyful: ['This is a joyful memory.', 'The writer is having fun.', 'The writer is celebrating.'],
};
export const FEEL = {
  lonely: ['The writer is alone.', 'Someone is missing from the writer\'s life.', 'The writer feels lonely.'],
  warm: ['The writer feels loved and cared for.', 'The room feels cosy and warm.', 'Someone close to the writer is there.'],
  sad: ['The writer is sad.', 'The writer is grieving a loss.', 'Something is gone and will not come back.'],
  oppress: ['The writer feels trapped.', 'The room is cramped and suffocating.', 'The writer is under pressure.'],
  calm: ['The writer feels calm and at peace.', 'It is quiet and still.', 'The writer is relaxed.'],
  joyful: ['The writer is joyful.', 'The writer is laughing.', 'The writer feels joy.'],
};
export const NEUTRAL = ['There is a bed in the room.', 'I went into the room.', 'The room has a window and a door.', 'It was a Tuesday.', '房间里有一张床。', '我走进了房间。', 'The walls are white.', 'I put my bag on the chair.'];
const FEEL_K = 0.4, FEEL_BASE = 0.5;     // how much the feeling set counts, and how much of its bias is taken off
const ALL = [...new Set(SIX.flatMap(k => [...SCENE[k], ...FEEL[k]]))];

// clauses: split on sentence ends and on commas / semicolons, keep their place in the text
export function clauses(text) {
  const out = [], re = /[^.!?;。！？；，,\n]+[.!?;。！？；，,\n]*/g; let m;
  while ((m = re.exec(text))) { const s = m[0].trim(); if (s.replace(/[\s\p{P}]/gu, '').length >= 3) out.push({ s, a: m.index, b: m.index + m[0].length }); }
  return out;
}
const mean = (set, by) => Object.fromEntries(SIX.map(k => [k, set[k].reduce((s, h) => s + by[h], 0) / set[k].length]));
const centre = v => { const m = SIX.reduce((a, k) => a + v[k], 0) / SIX.length; return Object.fromEntries(SIX.map(k => [k, v[k] - m])); };
const sig = x => 1 / (1 + Math.exp(-x));

export const CALIB_KEY = ALL.length + ':' + ALL.join('|').length;     // changes when the statements change
export function createReader(T, { device = 'wasm', onProgress, store, calib } = {}) {
  let pipe = null, base = calib && calib.key === CALIB_KEY ? calib.base : null;   // calib: assets/data/text_calib.json
  async function load() {
    if (!pipe) pipe = T.pipeline('zero-shot-classification', MODEL_ID, { dtype: 'q8', device, progress_callback: onProgress });
    return pipe;
  }
  // probability that `text` implies each statement
  async function raw(text) {
    const r = await (await load())(text, ALL, { multi_label: true, hypothesis_template: '{}' });
    const by = {}; r.labels.forEach((l, i) => { by[l] = r.scores[i]; });
    return { scene: mean(SCENE, by), feel: mean(FEEL, by) };
  }
  async function calibrate() {
    if (base) return base;
    const key = 'rz11:nli-base:' + CALIB_KEY;
    const kept = store && store.get(key);
    if (kept) return (base = kept);
    const b = { scene: Object.fromEntries(SIX.map(k => [k, 0])), feel: Object.fromEntries(SIX.map(k => [k, 0])) };
    for (const n of NEUTRAL) { const r = await raw(n); for (const k of SIX) { b.scene[k] += r.scene[k] / NEUTRAL.length; b.feel[k] += r.feel[k] / NEUTRAL.length; } }
    store && store.set(key, b);
    return (base = b);
  }
  // one score per emotion, around 0: above 0 means the text says it more than a neutral sentence would
  async function score(text) {
    const B = await calibrate(), r = await raw(text);
    const s = centre(Object.fromEntries(SIX.map(k => [k, r.scene[k] - B.scene[k]])));
    const f = centre(Object.fromEntries(SIX.map(k => [k, r.feel[k] - FEEL_BASE * B.feel[k]])));
    return Object.fromEntries(SIX.map(k => [k, s[k] + FEEL_K * f[k]]));
  }
  /* read the whole text.
     v: the calibrated scores; w: six intensities 0..1 (what the page shows; 0.5 = as much as a neutral sentence)
     q: six shares that sum to 1 (what the image judges are asked to match) */
  async function read(text) {
    const t0 = performance.now(), v = await score(text);
    const w = Object.fromEntries(SIX.map(k => [k, +sig(9 * v[k]).toFixed(3)]));
    return { v, w, q: shares(v), ms: Math.round(performance.now() - t0), src: 'nli' };
  }
  // the clauses, one at a time, for the highlights: the emotion each speaks for most, if clearly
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
  return { load, calibrate, read, spans, score };
}

// calibrated scores -> six shares; the contrast is sharpened so the strongest feelings lead
export function shares(v, sharp = 10) {
  const e = SIX.map(k => Math.exp(sharp * v[k])), z = e.reduce((a, b) => a + b);
  return Object.fromEntries(SIX.map((k, i) => [k, +(e[i] / z).toFixed(4)]));
}
