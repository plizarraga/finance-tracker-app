// El tema elegido en este dispositivo: "light", "dark" o "auto", que sigue al teléfono. Va fuera del bundle
// para aplicarse antes del primer pintado, sin parpadeo, y en su archivo, para que la CSP no tenga que
// permitir scripts en línea. La pantalla de Apariencia usa `appTheme`. Los colores viven en `globals.css` y en los
// `theme-color` de `index.html`: aquí solo se dice cuáles valen.
(function () {
  var KEY = "theme";
  var scheme = document.querySelector('meta[name="color-scheme"]');
  var bars = Array.from(document.querySelectorAll('meta[name="theme-color"]')).map(function (meta) {
    var media = meta.getAttribute("media") || "";
    return { meta: meta, media: media, theme: /dark/.test(media) ? "dark" : "light" };
  });
  var theme = read();

  function valid(value) {
    return value === "light" || value === "dark" ? value : "auto";
  }

  function read() {
    try {
      return valid(window.localStorage.getItem(KEY));
    } catch {
      return "auto";
    }
  }

  function apply() {
    var auto = theme === "auto";
    if (auto) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    if (scheme) scheme.content = auto ? "light dark" : theme;
    bars.forEach(function (bar) {
      bar.meta.setAttribute("media", auto ? bar.media : bar.theme === theme ? "all" : "not all");
    });
  }

  window.appTheme = {
    get: function () {
      return theme;
    },
    set: function (value) {
      theme = valid(value);
      apply();
      try {
        window.localStorage.setItem(KEY, theme);
      } catch {
        // Sin dónde guardarlo, dura hasta cerrar la app.
      }
    },
  };

  apply();
})();
