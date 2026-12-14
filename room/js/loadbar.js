// Room Zero v12 · download progress of the model files, summed over every file (both workers report here), for the
// corners that say "reader loading · 120 / 430 MB". No model code on this side: the models run in js/worker.js.
const files = new Map(), listeners = new Set();
export function onLoad(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function progress(e) {
  if (!e || !e.file) return;
  const f = files.get(e.file) || { loaded: 0, total: 0 };
  if (e.status === 'progress') { f.loaded = e.loaded || 0; f.total = e.total || f.total; }
  if (e.status === 'done') f.loaded = f.total = f.total || 1;
  files.set(e.file, f);
  let a = 0, b = 0; for (const v of files.values()) { a += v.loaded; b += v.total; }
  for (const fn of listeners) fn({ loaded: a, total: b, file: e.file, status: e.status });
}
