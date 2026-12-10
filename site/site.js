/* sailhack.com landing page. Loaded in <head>, before the page draws, so it can forward to the app first. */
(function () {
  var l = location;
  // 1. The web app moved from / to /app/. Send these straight on, keeping their ?query and #link:
  //    - phones that installed SailHack before the move (their home-screen icon still opens /),
  //    - club start line and tidal stream links (#cl=, #dm=), promo code links (?promo=),
  //      the return from Paddle checkout (?checkout=done) and the ?paywall= preview switch.
  var installed = window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches) || navigator.standalone === true;
  var forApp = function () {
    var q = new URLSearchParams(l.search);
    return /^#(cl|dm)=/.test(l.hash) || q.has('promo') || q.has('checkout') || q.has('paywall');
  };
  if (installed || forApp()) { l.replace('app/' + l.search + l.hash); return; }
  addEventListener('hashchange', function () { if (forApp()) l.replace('app/' + l.search + l.hash); });

  // 2. Same service worker as the app: caches the app as well, so it opens offline later.
  if ('serviceWorker' in navigator && l.protocol !== 'file:') {
    addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

  // 3. Install button: the browser's own prompt where there is one (Chrome, Edge, Android), otherwise the steps.
  var prompt = null;
  addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); prompt = e;
    var b = document.getElementById('installBtn'); if (b) b.hidden = false;
  });
  addEventListener('appinstalled', function () {
    prompt = null; var b = document.getElementById('installBtn'); if (b) b.hidden = true;
  });
  document.addEventListener('DOMContentLoaded', function () {
    var ua = navigator.userAgent, os = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : /android/i.test(ua) ? 'android' : 'desktop';
    var mine = document.querySelector('.platform[data-os="' + os + '"]');
    if (mine) { mine.classList.add('mine'); mine.parentNode.insertBefore(mine, mine.parentNode.firstChild); }
    document.getElementById('installBtn').addEventListener('click', function () {
      if (!prompt) return;
      prompt.prompt();
      prompt.userChoice.then(function () { prompt = null; document.getElementById('installBtn').hidden = true; }, function () {});
    });
    document.querySelectorAll('[data-install]').forEach(function (a) {
      a.addEventListener('click', function (e) { if (prompt) { e.preventDefault(); document.getElementById('installBtn').click(); } });
    });
  });
})();
