/* ============================================================
   gtm-config.js — datos propios de la agenda para Google Tag Manager.
   El contenedor lo carga js/gtm.js (el de toda la app) y se cambia en la app,
   menú «Seguimiento» del Director General.
   ============================================================ */
(function () {
  window.dataLayer = window.dataLayer || [];

  // Avisa a GTM qué tipo de página es, para poder separar en GTM el
  // tráfico real de leads (publica) del uso interno (director / closer).
  var ruta = location.pathname;
  var tipo = ruta.indexOf('director-comercial') !== -1 ? 'director'
           : ruta.indexOf('closer') !== -1 ? 'closer'
           : 'publica';
  window.dataLayer.push({ tipo_pagina: tipo });
})();
