// Recuperación tras un despliegue. Si falta un archivo con hash (una versión vieja que ya no está en el
// servidor), quita el service worker y recarga. Una sola vez cada 10 minutos, para no entrar en un ciclo.
// Va fuera del bundle, porque si el bundle falla no corre nada más, y en su archivo, para que la CSP no
// tenga que permitir scripts en línea. La pantalla de error usa `reloadFresh`.
(function () {
  var KEY = "asset-recovery";
  var WAIT_MS = 10 * 60 * 1000;

  function reload() {
    window.location.reload();
  }

  window.reloadFresh = function () {
    var workers = window.navigator.serviceWorker;
    // Sin conexión, el service worker es lo único que puede abrir la app.
    if (!workers || window.navigator.onLine === false) return reload();
    workers
      .getRegistrations()
      .then(function (registrations) {
        return Promise.all(
          registrations.map(function (registration) {
            return registration.unregister();
          }),
        );
      })
      .then(reload, reload);
  };

  function recover() {
    if (window.navigator.onLine === false) return;
    try {
      if (Date.now() - Number(window.sessionStorage.getItem(KEY) || 0) < WAIT_MS) return;
      window.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    window.reloadFresh();
  }

  window.addEventListener(
    "error",
    function (event) {
      var target = event.target;
      if (!target || target.tagName !== "SCRIPT" || !target.src) return;
      if (target.src.indexOf(window.location.origin + "/assets/") === 0) recover();
    },
    true,
  );
  window.addEventListener("vite:preloadError", recover);
})();
