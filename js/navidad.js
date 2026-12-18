/* ============================================================
   navidad.js — detalles navideños de la app, solo del 1 al 25 de diciembre.
   Se apaga solo después del 25 (sin publicar nada). Script clásico y chico, cargado en el <head>:
   - marca <html class="navidad"> (los estilos están en css/navidad.css);
   - cambia el manifiesto y los íconos por los navideños (gorrito), así quien instala o reinstala
     la app en estas fechas se lleva el ícono navideño;
   - agrega los copos de nieve del Dashboard.
   Para verlo fuera de fecha: agregar ?navidad=1 a la dirección.
   ============================================================ */
(function () {
  var hoy = new Date();
  var activo = hoy.getMonth() === 11 && hoy.getDate() <= 25;
  if (/[?&]navidad=1\b/.test(location.search)) activo = true;
  if (/[?&]navidad=0\b/.test(location.search)) activo = false;
  if (!activo) return;

  document.documentElement.classList.add('navidad');

  function cambiar(selector, atributo, valor) {
    var el = document.querySelector(selector);
    if (el) el.setAttribute(atributo, valor);
  }
  cambiar('link[rel="manifest"]', 'href', 'manifest-navidad.json');
  cambiar('link[rel="apple-touch-icon"]', 'href', 'icons/navidad-apple-touch-icon.png');
  cambiar('link[rel="icon"][sizes="32x32"]', 'href', 'icons/navidad-favicon-32.png');
  cambiar('link[rel="icon"][sizes="16x16"]', 'href', 'icons/navidad-favicon-16.png');

  document.addEventListener('DOMContentLoaded', function () {
    var nieve = document.createElement('div');
    nieve.className = 'nv-nieve';
    nieve.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 14; i++) {
      var copo = document.createElement('span');
      copo.textContent = i % 3 === 0 ? '❄' : '•';
      copo.style.left = (4 + (i * 97) % 92) + '%';
      copo.style.fontSize = (9 + (i * 5) % 9) + 'px';
      copo.style.animationDuration = (11 + (i * 7) % 9) + 's';
      copo.style.animationDelay = '-' + ((i * 13) % 17) + 's';
      nieve.appendChild(copo);
    }
    document.body.appendChild(nieve);
  });
})();
