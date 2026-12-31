/* aplica tema/fonte salvos antes de pintar (sem piscar) */
try {
  var st = JSON.parse(localStorage.getItem('my-lexico-settings-v1')) || {};
  var dark = st.theme === 'dark' ||
    ((!st.theme || st.theme === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.font = st.font || 'normal';
  if (st.reduceMotion) document.documentElement.classList.add('reduce-motion');
  document.querySelector('meta[name="theme-color"]').content = dark ? '#121212' : '#ffffff';
} catch (e) { /* primeira visita */ }

/* PWA: offline depois do primeiro acesso; atualização sem prender em versão velha.
   No APK (host my-lexico.local) os assets já são offline, sem service worker. */
if ('serviceWorker' in navigator && location.hostname !== 'my-lexico.local' &&
    (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault(); window.__lexicoInstallPrompt = event;
  });
  addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      reg.addEventListener('updatefound', function () {
        var sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', function () {
          if (sw.state === 'installed' && navigator.serviceWorker.controller &&
              typeof showToast === 'function')
            showToast('Nova versão do My Lexico disponível.', 'Atualizar',
              function () {
                if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                setTimeout(function () { location.reload(); }, 350);
              });
        });
      });
    }).catch(function () { /* segue online normalmente */ });
  });
}
