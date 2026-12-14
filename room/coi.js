// Room Zero v12 (v13: same) · lets the models use several CPU threads. Browsers allow that only on a "cross-origin isolated"
// page, which needs two headers our simple local server does not send; coi-sw.js (a service worker, scope: this folder)
// adds them. The first visit reloads once to come under it; if anything fails the page still works, on one thread.
(function () {
  if (window.crossOriginIsolated || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  var tried = sessionStorage.getItem('rz13-coi');
  navigator.serviceWorker.register(new URL('coi-sw.js', document.currentScript.src).href).then(function (reg) {
    if (tried) return;                                         // reloaded once already: do not loop
    var go = function () { sessionStorage.setItem('rz13-coi', '1'); location.reload(); };
    if (navigator.serviceWorker.controller) return go();      // under the worker, but opened before it had the headers
    var w = reg.installing || reg.waiting || reg.active;
    if (w && w.state === 'activated') return go();
    if (w) w.addEventListener('statechange', function () { if (w.state === 'activated') go(); });
  }).catch(function (e) { console.warn('coi: no service worker, the models use one thread', e); });
})();
