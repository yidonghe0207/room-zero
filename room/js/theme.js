// Room Zero · the black / white toggle (the same file in every version).
// Loaded as a plain script in <head>, so the page is painted in the right colours from the first frame.
// The choice is kept in localStorage ('rz.theme') and shared by every version. The button sits in the top right
// corner; the page's own stylesheet places and styles it (.rz-theme). Scripts that paint canvases or 3D scenes
// listen for the 'rz-theme' event and read RZTheme.dark().
(function () {
  const KEY = 'rz.theme', root = document.documentElement;
  let t = 'light';
  try { t = localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (_) {}
  root.dataset.theme = t; root.style.colorScheme = t;
  const labels = (document.currentScript && document.currentScript.dataset.labels || 'White/Black').split('/');
  let btn = null;
  const sync = () => {
    if (!btn) return;
    btn.querySelector('[data-t=light]').classList.toggle('on', t === 'light');
    btn.querySelector('[data-t=dark]').classList.toggle('on', t === 'dark');
    btn.setAttribute('aria-pressed', String(t === 'dark'));
  };
  function set(next) {
    t = next === 'dark' ? 'dark' : 'light';
    root.dataset.theme = t; root.style.colorScheme = t;
    try { localStorage.setItem(KEY, t); } catch (_) {}
    sync();
    dispatchEvent(new CustomEvent('rz-theme', { detail: t }));
  }
  window.RZTheme = { get: () => t, dark: () => t === 'dark', set, toggle: () => set(t === 'dark' ? 'light' : 'dark') };
  function mount() {
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'rz-theme';
    btn.setAttribute('aria-label', 'Black or white page');
    btn.innerHTML = `<span data-t="light">${labels[0]}</span><i aria-hidden="true">/</i><span data-t="dark">${labels[1]}</span>`;
    btn.addEventListener('click', e => { e.stopPropagation(); window.RZTheme.toggle(); btn.blur(); });
    btn.addEventListener('pointerdown', e => e.stopPropagation());
    btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); window.RZTheme.toggle(); } });
    document.body.appendChild(btn);
    sync();
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
