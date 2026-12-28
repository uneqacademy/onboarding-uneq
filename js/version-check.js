/* ============================================================
   version-check.js
   No es un módulo — se carga primero que nada, sin esperar a
   Firebase ni a nada más, para detectar lo antes posible si hay
   una versión más nueva publicada.

   Cómo funciona: version.json se pide SIEMPRE con cache: 'no-store'
   (nunca de caché, cueste lo que cueste) y se compara contra
   VERSION_ACTUAL (la que viene escrita en este mismo index.html que
   ya se cargó).

   1) Al abrir la app: si son distintas, recarga la página una sola vez
      (con guarda contra loops) para traer index.html fresco — y con eso,
      las URLs versionadas de css/js fuerzan a pedir de nuevo los archivos.
   2) Con la app YA abierta (instalada o en una pestaña que queda horas):
      cada pocos minutos, y cada vez que la persona vuelve a ella, se
      revisa de nuevo y, si hay versión nueva, se muestra un AVISO
      destacado «Actualizar ahora / Más tarde». Si en version.json va
      "obligatoria": true, el aviso es una ventana central sin «Más tarde»
      (usar solo para correcciones importantes).

   No hay Service Worker en esta app, así que no hay nada de eso que
   "desinstalar" — el problema es caché normal del navegador en los
   archivos .js/.css. De todas formas, se limpia Cache Storage por si
   alguna vez se agrega uno. ============================================================ */

(function () {
  var CADA_MS = 5 * 60 * 1000;       // revisión de fondo
  var POSPONER_MS = 30 * 60 * 1000;  // cuánto dura «Más tarde»

  function limpiarCacheStorage() {
    if (!('caches' in window)) return Promise.resolve();
    return caches.keys().then(function (claves) {
      return Promise.all(claves.map(function (k) { return caches.delete(k); }));
    }).catch(function () { /* nada que hacer si falla */ });
  }

  // location.reload() no basta: los módulos que se importan entre sí van sin
  // ?v= y el navegador puede seguir usando su copia. Antes de recargar se
  // vuelven a bajar, saltándose la caché, todos los .js y .css ya cargados.
  function refrescarArchivos() {
    const cargada = document.readyState === 'complete'
      ? Promise.resolve()
      : new Promise(function (listo) { window.addEventListener('load', listo, { once: true }); });
    return cargada.then(function () {
      const urls = performance.getEntriesByType('resource')
        .map(function (e) { return e.name; })
        .filter(function (u) { return u.indexOf(location.origin + '/') === 0 && /\.(js|css)(\?|$)/.test(u); });
      return Promise.all(urls.map(function (u) {
        return fetch(u, { cache: 'reload' }).catch(function () { /* se sigue con el resto */ });
      }));
    });
  }

  function recargar() {
    return limpiarCacheStorage().then(refrescarArchivos).then(function () { location.reload(); });
  }

  // Devuelve { version, obligatoria } de lo publicado.
  function pedirVersionRemota() {
    return fetch('version.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (datos) { return { version: datos.version, obligatoria: datos.obligatoria === true }; });
  }

  // ---------- Aviso de nueva versión (app ya abierta) ----------
  function inyectarEstilos() {
    if (document.getElementById('uneq-aviso-version-estilos')) return;
    var st = document.createElement('style');
    st.id = 'uneq-aviso-version-estilos';
    st.textContent =
      '.uneq-av{position:fixed;z-index:3000;font-family:Inter,system-ui,sans-serif;color:#fff;box-sizing:border-box}' +
      '.uneq-av *{box-sizing:border-box}' +
      '.uneq-av--barra{left:0;right:0;top:0;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;' +
        'background:linear-gradient(90deg,#1B2A4A,#0F8FD6);box-shadow:0 4px 18px rgba(0,0,0,.35);' +
        'display:flex;align-items:center;justify-content:center;gap:10px 14px;flex-wrap:wrap;text-align:center;font-size:14px;line-height:1.35}' +
      '.uneq-av__txt{font-weight:600}' +
      '.uneq-av__btns{display:flex;gap:8px}' +
      '.uneq-av button{font:inherit;font-weight:700;font-size:13px;border-radius:8px;padding:7px 14px;cursor:pointer;border:1px solid rgba(255,255,255,.7);background:transparent;color:#fff}' +
      '.uneq-av button.uneq-av__ok{background:#fff;color:#1B2A4A;border-color:#fff}' +
      '.uneq-av button:disabled{opacity:.7;cursor:default}' +
      '.uneq-av--fondo{inset:0;background:rgba(10,16,32,.78);display:flex;align-items:center;justify-content:center;padding:20px}' +
      '.uneq-av__caja{background:#fff;color:#1B2A4A;border-radius:16px;padding:26px 24px;max-width:380px;width:100%;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.45)}' +
      '.uneq-av__caja h3{margin:0 0 8px;font-size:19px}' +
      '.uneq-av__caja p{margin:0 0 18px;font-size:14.5px;line-height:1.5;color:#4a5568}' +
      '.uneq-av__caja button.uneq-av__ok{background:#1B2A4A;color:#fff;border-color:#1B2A4A;padding:10px 22px;font-size:14px}';
    document.head.appendChild(st);
  }

  function quitarAviso() {
    var a = document.getElementById('uneq-aviso-version');
    if (a) a.remove();
  }

  function mostrarAviso(version, obligatoria) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { mostrarAviso(version, obligatoria); }, { once: true }); return; }
    var actual = document.getElementById('uneq-aviso-version');
    if (actual && actual.dataset.version === version && actual.dataset.obligatoria === String(obligatoria)) return;
    quitarAviso();
    inyectarEstilos();

    var el = document.createElement('div');
    el.id = 'uneq-aviso-version';
    el.dataset.version = version;
    el.dataset.obligatoria = String(obligatoria);
    el.setAttribute('role', obligatoria ? 'alertdialog' : 'status');
    if (obligatoria) {
      el.className = 'uneq-av uneq-av--fondo';
      el.innerHTML = '<div class="uneq-av__caja"><h3>Actualización importante</h3>' +
        '<p>Hay una nueva versión de la app. Para seguir usándola, actualiza ahora: toma solo unos segundos.</p>' +
        '<button type="button" class="uneq-av__ok">Actualizar ahora</button></div>';
    } else {
      el.className = 'uneq-av uneq-av--barra';
      el.innerHTML = '<span class="uneq-av__txt">✨ Hay una nueva versión de la app con mejoras. Actualiza para tenerla.</span>' +
        '<span class="uneq-av__btns"><button type="button" class="uneq-av__ok">Actualizar ahora</button>' +
        '<button type="button" class="uneq-av__luego">Más tarde</button></span>';
    }
    document.body.appendChild(el);

    var ok = el.querySelector('.uneq-av__ok');
    ok.addEventListener('click', function () {
      ok.disabled = true; ok.textContent = 'Actualizando...';
      recargar();
    });
    var luego = el.querySelector('.uneq-av__luego');
    if (luego) luego.addEventListener('click', function () {
      try { localStorage.setItem('uneq_aviso_pospuesto', JSON.stringify({ version: version, hasta: Date.now() + POSPONER_MS })); } catch (e) { /* sin almacenamiento */ }
      quitarAviso();
    });
  }

  function estaPospuesta(version) {
    try {
      var p = JSON.parse(localStorage.getItem('uneq_aviso_pospuesto') || 'null');
      return !!(p && p.version === version && p.hasta > Date.now());
    } catch (e) { return false; }
  }

  // Revisión de fondo: nunca recarga sola; solo avisa.
  function revisarEnSegundoPlano() {
    return pedirVersionRemota().then(function (remota) {
      if (!remota.version || remota.version === window.VERSION_ACTUAL) { quitarAviso(); return; }
      // Ya se recargó una vez por esta versión y sigue igual (caché atrasada): no insistir.
      if (sessionStorage.getItem('uneq_recargado_por') === remota.version) return;
      if (!remota.obligatoria && estaPospuesta(remota.version)) return;
      mostrarAviso(remota.version, remota.obligatoria);
    }).catch(function () { /* sin conexión: se intenta en la próxima */ });
  }

  // Revisa si hay una versión nueva al abrir. Si feedback=true (botón manual),
  // SIEMPRE vuelve a bajar los archivos y recarga, haya cambio o no.
  // Si no, es el chequeo automático de fondo: recarga una sola vez por
  // versión nueva.
  function verificarActualizacion(feedback) {
    const boton = document.getElementById('btn-buscar-actualizacion');
    if (feedback && boton) { boton.disabled = true; boton.textContent = 'Actualizando...'; }

    return pedirVersionRemota().then(function (remota) {
      const versionRemota = remota.version;
      const huboCambio = versionRemota && versionRemota !== window.VERSION_ACTUAL;
      if (huboCambio) {
        const yaRecargado = sessionStorage.getItem('uneq_recargado_por') === versionRemota;
        sessionStorage.setItem('uneq_recargado_por', versionRemota);
        if (!yaRecargado) return recargar();
      }
      if (feedback) return recargar();
    }).catch(function (err) {
      console.error('No se pudo revisar la versión:', err);
      if (feedback && boton) { boton.disabled = false; boton.textContent = '🔄 Buscar actualización'; }
    });
  }

  // Chequeo automático apenas carga la página (silencioso).
  verificarActualizacion(false);

  // Con la app abierta: cada 5 minutos y al volver a ella.
  setInterval(function () { if (!document.hidden) revisarEnSegundoPlano(); }, CADA_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) revisarEnSegundoPlano(); });
  window.addEventListener('online', revisarEnSegundoPlano);

  // Para pruebas: window.uneqRevisarVersion()
  window.uneqRevisarVersion = revisarEnSegundoPlano;

  // Botón manual, para cuando alguien no quiere esperar: se conecta
  // solo si existe en esta vista (está en el topbar, para todos los
  // roles).
  document.addEventListener('DOMContentLoaded', function () {
    const boton = document.getElementById('btn-buscar-actualizacion');
    if (boton) boton.addEventListener('click', function () { verificarActualizacion(true); });
  });
})();
