// Room Zero v12 · the page's side of the two model workers (js/worker.js): 'reader' and 'judge'.
import { progress } from './loadbar.js';

const W = {}, pend = new Map(), listeners = new Set();
let seq = 0;
function worker(name) {
  if (W[name]) return W[name];
  const w = new Worker(new URL('./worker.js?' + name, import.meta.url), { type: 'module', name: 'rz-' + name });
  w.onmessage = ({ data: m }) => {
    if (m.ev === 'progress') return progress(m.e);
    if (m.ev) { for (const fn of listeners) fn(m); return; }
    const p = pend.get(m.id); if (!p) return;
    if ('part' in m) { p.onPart && p.onPart(m.part); return; }
    pend.delete(m.id);
    m.err ? p.rej(new Error(m.err)) : p.res(m.result);
  };
  w.onerror = e => { console.error('worker ' + name, e.message || e); for (const [id, p] of pend) if (p.w === name) { pend.delete(id); p.rej(new Error('worker failed: ' + (e.message || e))); } };
  return (W[name] = w);
}
export function call(name, op, args = {}, onPart = null) {
  const id = ++seq;
  return new Promise((res, rej) => { pend.set(id, { res, rej, onPart, w: name }); worker(name).postMessage({ id, op, args }); });
}
export function onWorkerEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); }
