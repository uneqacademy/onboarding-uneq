/* ============================================================
   gtm.js — Google Tag Manager de TODA la app (un solo lugar).

   · El código del contenedor (GTM-XXXXXXX) lo cambia el Director General en la app
     (menú «Seguimiento»). Se guarda en configPublica/gtmId; si no hay nada, o no se
     puede leer, se usa PREDETERMINADO.
   · Va como <script> normal (no módulo) en el <head> de cada página.
   · Protección de datos (todas las páginas menos la agenda, que sigue como siempre):
     GTM no puede escuchar formularios ni leer datos con JavaScript propio, y el pixel de Meta
     no recoge por su cuenta botones ni datos de formularios. Así ningún correo, nombre
     o teléfono de alumnos o del equipo sale de la app. Las visitas se miden igual.
   ============================================================ */
(function () {
  var PREDETERMINADO = 'GTM-WVQXZ9VC';
  var DONDE_ESTA_EL_ID = 'https://onboarding-uneq-default-rtdb.firebaseio.com/configPublica/gtmId.json';
  var FORMATO = /^GTM-[A-Z0-9]{4,12}$/;
  var ESPERA_MAXIMA = 2500;
  var esAgenda = !!(document.currentScript && document.currentScript.getAttribute('data-modo') === 'agenda');

  window.dataLayer = window.dataLayer || [];

  if (!esAgenda) {
    // fsl: escucha de formularios · jsm: JavaScript propio · awec: datos del usuario. (No se bloquea «html»: apagaría la etiqueta del pixel.)
    window.dataLayer.push({ 'gtm.blocklist': ['fsl', 'jsm', 'awec'] });

    // Pixel de Meta: antes de cada «init» se apaga su recolección automática.
    if (!window.fbq) {
      var libreria = false;
      var fbq = function () {
        if (arguments[0] === 'init') {
          enviar(['set', 'autoConfig', false, arguments[1]]);
          // La etiqueta de GTM no descarga el pixel si «fbq» ya existe: se descarga aquí.
          if (!libreria) {
            libreria = true;
            var s = document.createElement('script');
            s.async = true;
            s.src = 'https://connect.facebook.net/en_US/fbevents.js';
            document.head.appendChild(s);
          }
        }
        enviar(arguments);
      };
      var enviar = function (args) {
        if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
        else fbq.queue.push(args);
      };
      fbq.queue = [];
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = '2.0';
      window.fbq = window._fbq = fbq;
    }
  }

  window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });

  function cargar(id) {
    // Nunca se mide una dirección que todavía lleve un código secreto (la agenda no cambia).
    if (!esAgenda && /[?&](oobCode|code|state|token|access_token)=/.test(location.search)) return;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + id;
    document.head.appendChild(s);
  }

  var guardado = new Promise(function (listo) {
    setTimeout(function () { listo(null); }, ESPERA_MAXIMA);
    fetch(DONDE_ESTA_EL_ID)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(listo, function () { listo(null); });
  });
  // Se espera a que la página esté lista: las que reciben un código en la dirección ya lo borraron.
  var pagina = new Promise(function (listo) {
    if (esAgenda || document.readyState !== 'loading') listo();
    else document.addEventListener('DOMContentLoaded', listo);
  });
  Promise.all([guardado, pagina]).then(function (r) {
    cargar(FORMATO.test(r[0]) ? r[0] : PREDETERMINADO);
  });
})();
