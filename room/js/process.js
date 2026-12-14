// Room Zero · the process sheet ("All the numbers").
// v11: everything the machine decided for one room, in the order it decided it: the reading, then every candidate
// the judge looked at in each step of the search, with its match to the text. Steps not reached yet are left out.
import { EMO } from './emotion.js';
import { SIX } from './text.js';
import { FEATURE_NAMES, FEATURE_KEYS, LOOK_NAMES } from './render.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n2 = (v, d = 2) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '—');
const sg = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
const bar = (v, max = 1, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(1, v / (max || 1))) * 100}%"></i></span>`;
const LBL = Object.fromEntries(EMO);
const SRC = { nli: 'mDeBERTa-v3 zero-shot reader, on this computer', 'nli (read ahead)': 'mDeBERTa-v3 zero-shot reader (read ahead of time for the cover)', 'nli (cached)': 'mDeBERTa-v3 zero-shot reader (cached reading of this text)', lexicon: 'word list (the model could not load)', mini: 'MiniLM-L6 small reader (22 MB), taught on 2,600 sentences to read like mDeBERTa-v3', 'mini (cached)': 'MiniLM-L6 small reader (cached reading of this text)' };
const top6 = p => SIX.slice().sort((a, b) => p[b] - p[a]).slice(0, 2).map(k => `${LBL[k]} ${p[k].toFixed(2)}`).join(', ');

function section(no, id, title, selector, body) {
  return `<section id="ps-${id}"><header><span class="no">${no}</span><h3>${title}</h3></header><p class="sel">Selector — ${selector}</p>${body}</section>`;
}
function spanned(text, spans) {
  if (!spans || !spans.length) return esc(text);
  let html = '', i = 0;
  for (const [a, b, k] of spans.slice().sort((x, y) => x[0] - y[0])) { if (a < i) continue; html += esc(text.slice(i, a)) + (k ? `<mark>${esc(text.slice(a, b))}</mark><sup class="dim"> ${LBL[k]}</sup>` : esc(text.slice(a, b))); i = b; }
  return html + esc(text.slice(i));
}

export function processSheet(S) {
  const L = S.search ? S.search.log : {}, q = S.q || {}, out = [], toc = [];
  const add = (no, id, title, sel, body) => { toc.push([no, id, title]); out.push(section(no, id, title, sel, body)); };

  add('01', 'read', 'Reading', SRC[S.src] || S.src, `
    <blockquote>${spanned(S.text, S.spans)}</blockquote>
    <table class="t"><thead><tr><th>emotion</th><th class="num">intensity</th><th></th><th class="num">share q</th><th></th></tr></thead><tbody>
    ${SIX.map(k => `<tr><th>${LBL[k]}</th><td class="num">${n2(S.w[k])}</td><td>${bar(S.w[k])}</td><td class="num">${n2(q[k])}</td><td>${bar(q[k], 1, 'hot')}</td></tr>`).join('')}
    </tbody></table>
    <p class="note">Intensity: the model's calibrated "yes" to statements like "This is a lonely memory.", 0.5 = no more than a neutral sentence. Shares q sum to 1: this is the mix every image is asked to match. Text says outright: ${Object.entries(S.cons || {}).map(([k, v]) => esc(k + (v === true ? '' : '=' + v))).join(', ') || 'nothing'}.</p>`);

  if (S.judge) add('—', 'judge', 'The judge', esc(S.judge.label), `
    <dl class="kv"><dt>encoder</dt><dd>${S.judge.encoder === 'dino' ? 'DINOv2-small' : 'CLIP ViT-B/32'}, ${S.judge.device === 'webgpu' ? 'on the graphics card, 16-bit' : 'on the CPU, 8-bit'} · ${n2(S.judge.ms, 0)} ms per image</dd>
    <dt>head</dt><dd>${S.judge.kind === 'trained' ? `trained on our labelled film stills (${esc(S.judge.head.trained || '')}; cross-validated by film: ${esc(JSON.stringify(S.judge.head.cv || {}))})` : 'stand-in: each view compared with four written descriptions of each emotion (CLIP zero-shot); replaced by train/train_judge.py once the stills are labelled'}</dd>
    <dt>match</dt><dd>exp(−KL(q ‖ p)): 1 when the view shows exactly the text's mix</dd>
    <dt>budget</dt><dd>${S.budget ? `size ${S.budget.sizeRounds.join(' + ')} rooms, ${S.budget.layouts} layouts, up to ${S.budget.furniture} furniture rooms (≈ ${n2(S.budget.perRoom, 2)} s a room here)` : '—'}</dd></dl>`);

  if (L.size && L.size.length) {
    const rows = L.size.slice(0, 16);
    add('03', 'size', 'Size & light', `cross-entropy method, ${L.size.length} rooms in ${Math.max(...L.size.map(r => r.round))} rounds; the text's own first guess was room 1`, `
    <table class="t"><thead><tr><th>#</th><th class="num">round</th><th class="num">W × D × H</th><th>colours</th><th class="num">density</th><th class="num">sun</th><th class="num">lamp</th><th class="num">match</th><th></th></tr></thead><tbody>
    ${rows.map((r, j) => `<tr class="${j === 0 ? 'pick' : ''}"><th>${r.i + 1}</th><td class="num">${r.round}</td><td class="num">${r.dims.map(x => x.toFixed(2)).join(' × ')}</td><td class="dim">${r.P.palette ? esc(LOOK_NAMES[r.P.palette] || r.P.palette) + ' ' + (r.P.tint * 100).toFixed(0) + '%' : 'the text\'s'}</td><td class="num">${n2(r.P.density)}</td><td class="num">${n2(r.P.sunI, 1)}</td><td class="num">${n2(r.P.lamp)}</td><td class="num">${n2(r.m, 3)}</td><td>${bar(r.m, 1, j === 0 ? 'hot' : '')}</td></tr>`).join('')}
    </tbody></table><p class="note">The 16 best of ${L.size.length}. Judge on the kept room: ${top6(L.size[0].p)}.</p>`);
  }
  if (L.layout && L.layout.length) add('04', 'layout', 'Layout', 'one room per bed / window layout found in the film stills', `
    <table class="t"><thead><tr><th>bed · window</th><th>from</th><th class="num">stills</th><th class="num">match</th><th></th></tr></thead><tbody>
    ${L.layout.map((r, j) => `<tr class="${j === 0 ? 'pick' : ''}"><th>${({ L: 'left', C: 'centre', R: 'right' })[r.key[0]]} · ${({ L: 'left', R: 'right', B: 'back' })[r.key[1]]}</th><td><i>${esc(r.film && r.film.film)}</i></td><td class="num">${r.count}</td><td class="num">${n2(r.m, 3)}</td><td>${bar(r.m, 1, j === 0 ? 'hot' : '')}</td></tr>`).join('')}
    </tbody></table>`);
  if (L.furniture && L.furniture.length) add('05', 'furniture', 'Furniture', 'slot by slot, each piece of the library that fits; the winner stays for the next slot', L.furniture.map(row => `
    <table class="t furn"><thead><tr><th>${esc(row.kind)}</th><th class="num">match</th><th></th></tr></thead><tbody>
    ${row.recs.map((r, j) => `<tr class="${j === 0 ? 'pick' : ''}"><th>${esc(r.id.replace(/_/g, ' '))}${r.id === row.was ? ' <span class="dim">(the hand-written table\'s choice)</span>' : ''}</th><td class="num">${n2(r.m, 3)}</td><td>${bar(r.m, 1, j === 0 ? 'hot' : '')}</td></tr>`).join('')}
    </tbody></table>`).join(''));
  if (L.view) {
    const V = L.view, order = V.valid.slice().sort((a, b) => V.fit[b] - V.fit[a]).slice(0, 12);
    const w = FEATURE_KEYS.map((key, j) => [FEATURE_NAMES[j], (S.weights || {})[key] ?? 0]).filter(x => x[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4);
    add('06', 'view', 'View', `49 places to stand; fit = log(match) + ${V.LAMBDA} × (q lonely − 1/6) × RankNet z-score`, `
    ${S.wallShot ? `<img class="wall" src="${S.wallShot}" alt="">` : ''}
    <table class="t"><thead><tr><th>view</th><th class="num">match</th><th class="num">RankNet z</th><th class="num">fit</th><th>judge sees</th></tr></thead><tbody>
    ${order.map(i => `<tr class="${i === V.pick ? 'pick' : ''}"><th>${String(i + 1).padStart(2, '0')}</th><td class="num">${n2(V.m[i], 3)}</td><td class="num">${sg((V.rk[i] - V.rk.reduce((a, b) => a + b, 0) / V.rk.length), 2)}</td><td class="num">${n2(V.fit[i], 3)}</td><td class="dim">${top6(V.p[i])}</td></tr>`).join('')}
    </tbody></table>
    <p class="note">${V.valid.length} of 49 views show the bed and are neither too dark nor too bright. RankNet: the pilot lonely model (Jason's 52 votes), on ${FEATURE_NAMES.length} colour and composition features; strongest weights ${w.map(([k, v]) => `${esc(k)} ${sg(v)}`).join(', ')}.</p>`);
  }
  if (L.film) {
    const F = L.film;
    add('07', 'film', 'Film look', `the kept view through each of the 50 looks; the best two blended by match (no look: ${n2(F.base, 3)})`, `
    <table class="t"><thead><tr><th>look</th><th class="num">match</th><th></th><th>judge sees</th></tr></thead><tbody>
    ${F.ranked.slice(0, 15).map(([id, m, p], j) => `<tr class="${j < 2 ? 'pick' : ''}"><th>${esc(LOOK_NAMES[id] || id)}</th><td class="num">${n2(m, 3)}</td><td>${bar(m, 1, j < 2 ? 'hot' : '')}</td><td class="dim">${top6(p)}</td></tr>`).join('')}
    </tbody></table>`);
  }
  if (S.room) add('—', 'room', 'The room', 'what was built', `
    <dl class="kv"><dt>size</dt><dd>${S.room.W.toFixed(2)} × ${S.room.D.toFixed(2)} × ${S.room.H.toFixed(2)} m · window ${esc(S.room.winWall)}</dd>
    <dt>layout</dt><dd>${S.film ? `<i>${esc(S.film.film)}</i> ${esc(S.film.year || '')} · ${esc(JSON.stringify(S.film.tags))}` : '—'}</dd>
    <dt>objects</dt><dd>${S.room.log.items.filter(i => i.placed).map(i => esc(i.slot)).join(', ')}</dd>
    <dt>exposure</dt><dd>${n2(S.exposure)}</dd></dl>`);

  return `<div class="ps-head"><div><span class="kicker">Process</span><h2>Room No. ${String(S.seed % 10000).padStart(4, '0')}</h2></div><button type="button" class="ps-close" aria-label="Close the process sheet">Close <kbd>P</kbd></button></div>
  <nav class="ps-toc">${toc.map(([no, id, t]) => `<a href="#ps-${id}"><span>${no}</span>${t}</a>`).join('')}</nav>
  ${out.join('')}
  <p class="ps-foot">Room Zero v11 · every number on this sheet was computed in this browser, for this sentence.</p>`;
}
