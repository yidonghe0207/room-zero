// Room Zero · How it works.
// v11: the whole machine in nine steps, one plain sentence each, shown on the room you are looking at. A step not
// reached yet says so. The full numbers (every candidate the judge looked at) are folded behind one button.
import { EMO } from './emotion.js';
import { SIX } from './text.js';
import { ALL_MODELS } from './room.js';
import { nice } from './drawing.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function marked(text, marksFn) {
  const mk = marksFn(text).sort((a, b) => a[0] - b[0]);
  let html = '', i = 0;
  for (const [a, b] of mk) { if (a < i) continue; html += esc(text.slice(i, a)) + `<mark>${esc(text.slice(a, b))}</mark>`; i = b; }
  return html + esc(text.slice(i));
}

// a floor plan of this room: the walls, the window in red, a footprint for every placed object
function plan(room) {
  const { W, D } = room, s = 170 / Math.max(W, D), w = W * s, d = D * s, px = 34, py = 10;
  const X = x => px + (x + W / 2) * s, Z = z => py + (z + D / 2) * s;
  let g = `<rect x="${px}" y="${py}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" class="room"/>`;
  for (const it of room.log.items) {
    if (!it.at) continue;
    const a = it.at, x0 = X(a.min.x), z0 = Z(a.min.z);
    g += `<rect x="${x0.toFixed(1)}" y="${z0.toFixed(1)}" width="${((a.max.x - a.min.x) * s).toFixed(1)}" height="${((a.max.z - a.min.z) * s).toFixed(1)}" class="fp"/>`;
  }
  const wl = room.log.window, c = wl.center, hw = wl.w / 2;
  const seg = wl.wall === 'back' ? [X(c.x - hw), Z(-D / 2), X(c.x + hw), Z(-D / 2)]
    : wl.wall === 'left' ? [X(-W / 2), Z(c.z - hw), X(-W / 2), Z(c.z + hw)] : [X(W / 2), Z(c.z - hw), X(W / 2), Z(c.z + hw)];
  g += `<line x1="${seg[0].toFixed(1)}" y1="${seg[1].toFixed(1)}" x2="${seg[2].toFixed(1)}" y2="${seg[3].toFixed(1)}" class="win"/>`;
  g += `<text x="${(px + w / 2).toFixed(1)}" y="${(py + d + 17).toFixed(1)}" text-anchor="middle">${W.toFixed(1)} m</text>`;
  g += `<text x="${(px - 8).toFixed(1)}" y="${(py + d / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 ${(px - 8).toFixed(1)} ${(py + d / 2).toFixed(1)})">${D.toFixed(1)} m</text>`;
  return `<svg class="hw-plan" viewBox="0 0 ${(px * 2 + w).toFixed(0)} ${(py + d + 24).toFixed(0)}" role="img" aria-label="Floor plan">${g}</svg>`;
}

function spanned(text, spans) {
  if (!spans || !spans.length) return esc(text);
  let html = '', i = 0;
  for (const [a, b, k] of spans.slice().sort((x, y) => x[0] - y[0])) { if (a < i) continue; html += esc(text.slice(i, a)) + (k ? `<mark title="${k}">${esc(text.slice(a, b))}</mark>` : esc(text.slice(a, b))); i = b; }
  return html + esc(text.slice(i));
}
const LBL = Object.fromEntries(EMO);
export function howSheet(S, marksFn) {
  const q = S.q || {}, R = S.room, top = SIX.slice().sort((a, b) => (q[b] || 0) - (q[a] || 0));
  const judgeName = S.judge ? S.judge.label : 'loads when the search starts';
  const standin = !S.judge || S.judge.kind !== 'trained';
  const L = S.search ? S.search.log : null, n = S.ledgerN || [];
  const later = '<p class="hw-later">not reached yet</p>';
  const bars = SIX.map(k => `<div class="hb${k === top[0] ? ' top' : ''}"><span>${LBL[k]}</span><i><b style="width:${((q[k] || 0) * 100).toFixed(1)}%"></b></i></div>`).join('');
  const step = (no, verb, say, vis, out, tech) => `
    <article class="hw-step">
      <div class="hw-no">${no}</div>
      <h3>${verb}</h3>
      <p class="hw-say">${say}</p>
      <div class="hw-vis">${vis}</div>
      <p class="hw-out">${out}</p>
      <p class="hw-tech">${tech}</p>
    </article>`;
  const best = L && L.size && L.size[0], lay = L && L.layout && L.layout[0], furn = L && L.furniture, V = S.V, F = S.F;
  const placed = R ? R.log.items.filter(i => i.placed) : [];
  const things = placed.slice(0, 6).map(it => `<li><span>${esc(it.slot)}</span>${esc(nice(it.id))}</li>`).join('') + (placed.length > 6 ? `<li class="more">and ${placed.length - 6} more</li>` : '');
  const split = S.rawShot && S.keep ? `<div class="hw-split"><img src="${S.rawShot}" alt="Before the film look"><img class="after" src="${S.keep}" alt="After the film look"><span class="l">before</span><span class="r">after</span></div>`
    : S.rawShot ? `<div class="hw-split"><img class="after" src="${S.rawShot}" alt=""></div>` : '';
  return `
  <header class="hw-head">
    <h2>How a sentence<br>becomes a room</h2>
    <div class="hw-acts"><button class="hw-nums" type="button">All the numbers</button><button class="hw-close" type="button">Close</button></div>
  </header>
  <blockquote class="hw-text">${spanned(S.text, S.spans)}</blockquote>
  <p class="hw-text hw-small">Every choice about the room is made the same way: the machine makes several candidates, photographs them, and an
  image classifier, the <b>judge</b>, says which emotions each photograph shows. The candidate closest to what the text asked for is kept.
  ${standin ? 'The judge is still a <b>stand-in</b> (CLIP compared with written descriptions of the six emotions); the trained judge replaces it as soon as it is trained on our film stills.' : 'The judge was trained on our own labelled film stills.'}</p>
  <div class="hw-steps v11">
    ${step('01–02', 'Read', 'A language model on this computer reads the sentence, whole and clause by clause, and says how much of each of six emotions it carries.', `<div class="hw-bars">${bars}</div>`,
      q[top[0]] ? `Mostly ${LBL[top[0]]}, then ${LBL[top[1]]}` : '', S.src === 'lexicon' ? 'Word list (the model could not load)' : String(S.src).startsWith('mini') ? 'MiniLM-L6 · taught to read like mDeBERTa-v3' : 'mDeBERTa-v3 · zero-shot, "does this text imply…?"')}
    ${step('03', 'Size & light', 'Rooms of different sizes, windows, light and colours are tried, in three rounds; each round starts from the best of the last.', best ? `<p class="hw-big">${best.dims.map(x => x.toFixed(1)).join(' × ')} m</p>` : later,
      best ? `${n[0] || 0} rooms tried · match ${best.m.toFixed(2)}` : '', 'Cross-entropy method · colours from the 50 looks\' found images')}
    ${step('04', 'Layout', 'Where the bed and the window go: each layout found in the film stills is tried.', lay ? `<p class="hw-big"><i>${esc(lay.film ? lay.film.film : '')}</i></p>` : later,
      lay ? `${(L.layout || []).length} layouts tried · match ${lay.m.toFixed(2)}` : '', 'Layouts tagged on 47 film stills')}
    ${step('05', 'Furniture', 'Slot by slot, every piece in the library that fits is tried.', furn && furn.length ? `<ul class="hw-list">${things}</ul>` : later,
      furn && furn.length ? `${n[2] || 0} rooms tried` : '', 'Poly Haven · free 3D models')}
    ${step('06', 'View', 'From 49 places to stand, the judge, with a nudge from Jason\'s RankNet, keeps one.', V && S.wallShot ? `<img class="hw-wall" src="${S.wallShot}" alt="The 49 views, the kept one outlined">` : later,
      V ? `View ${V.pick + 1} of 49 · match ${V.m[V.pick].toFixed(2)}` : '', 'Judge + RankNet (lonely, pilot: 52 votes)')}
    ${step('07', 'Film look', 'The kept view is seen through each of the 50 film looks; the two the judge likes best are blended.', F ? split : later,
      F ? S.look.mix.map(m => m.en).join(' + ') : '', 'WebGL shader · 50 looks fitted to found images')}
    ${step('08–09', 'Walk & remain', 'You walk inside; when you leave, the room keeps the frame you were looking at.', S.keep ? `<div class="hw-split"><img class="after" src="${S.keep}" alt=""></div>` : later,
      '', `judge · ${esc(judgeName)}`)}
  </div>`;
}
