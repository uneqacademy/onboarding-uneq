/* ============================================================
   navegacion-atras.js — El botón o gesto «atrás» navega DENTRO de la app
   ============================================================
   La app es de una sola página: sin esto, «atrás» (navegador, teléfono o deslizar) se sale de ella.
   Con sesión abierta, «atrás» hace, en este orden: cierra la ventana emergente o el menú abierto → usa el
   «Volver» de la pantalla → vuelve de una ficha o formulario a su sección → vuelve a la sección anterior.
   Si ya no hay a dónde volver, avisa: un segundo «atrás» sale.
   Cómo: cada toque deja una marca en el historial (los navegadores ignoran las que se crean sin un toque).
   Se usa History.prototype.pushState para que Google Tag Manager no cuente esas marcas como visitas.
   main.js avisa por dónde se va con los eventos «uneq:vista» y «uneq:seccion». */

const MAX_MARCAS = 12;
const MARCA = 'uneqAtras';

let pila = [];          // secciones anteriores
let seccion = null;     // sección actual
let vistaRaiz = null;   // pantalla principal de esa sección
let vistaActual = null;
let volviendo = false;
let ignorarPop = false;
let saliendo = 0;       // hasta cuándo un segundo «atrás» sale
let toqueEnAncla = 0;

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const dentro = () => ['app-shell', 'view-agendamiento'].some((id) => {
  const el = document.getElementById(id);
  return el && !el.classList.contains('hidden');
});
const nivel = () => (history.state && history.state[MARCA]) || 0;
const marcar = (n) => History.prototype.pushState.call(history, { [MARCA]: n }, '', location.href);

function olvidar() { pila = []; seccion = null; vistaRaiz = null; vistaActual = null; }

document.addEventListener('uneq:vista', (e) => { vistaActual = e.detail; });
document.addEventListener('uneq:seccion', (e) => {
  const nueva = e.detail;
  if (seccion && nueva !== seccion && !volviendo) { pila.push(seccion); if (pila.length > 30) pila.shift(); }
  seccion = nueva;
  vistaRaiz = vistaActual;
  volviendo = false;
});
document.addEventListener('rolCambiado', olvidar);

// Cada toque dentro de la app deja una marca más (hasta un tope).
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('a[href^="#"]')) toqueEnAncla = Date.now();
  if (!e.isTrusted) return;
  if (!dentro()) { olvidar(); return; }
  saliendo = 0;
  const n = nivel();
  if (!n) { marcar(1); marcar(2); } // una de reserva: así en el inicio alcanza a avisar antes de salir
  else if (n < MAX_MARCAS) marcar(n + 1);
}, true);

function cerrarEmergente() {
  const abiertas = Array.from(document.querySelectorAll('#hito-lightbox-imagen, #hito-modal-reacciones, .modal-overlay, .rk-modal, .ig-modal, .an-modal, .asis-modal'))
    .filter(visible);
  const caja = abiertas[abiertas.length - 1];
  if (!caja) return false;
  const botones = Array.from(caja.querySelectorAll('button'));
  const cerrar = caja.querySelector('[data-cerrar], .btn-cerrar-lightbox, .btn-cerrar-modal-reacciones, .rk-modal__cerrar, .ig-modal__x, [aria-label="Cerrar"], button[id*="cerrar"], button[class*="cerrar"]')
    || botones.find((b) => ['✕', '×', 'Cerrar', 'Cancelar'].includes(b.textContent.trim()));
  if (cerrar) cerrar.click(); else caja.click(); // muchas se cierran al tocar el fondo
  return true;
}

function irA(destino) {
  volviendo = true;
  const item = document.querySelector(`.nav-item[data-nav="${destino}"]`);
  if (item) item.click();
  else volviendo = false;
  return !!item;
}

// Un paso atrás dentro de la app. Devuelve false si ya no hay a dónde.
function retroceder() {
  if (cerrarEmergente()) return true;
  const menu = document.getElementById('sidebar');
  if (menu && menu.classList.contains('is-open')) {
    const fondo = document.getElementById('sidebar-overlay');
    if (fondo) fondo.click();
    return true;
  }
  const volver = Array.from(document.querySelectorAll('.view:not(.hidden) :is(.ct-volver, .dash-volver, .sub-pagina__volver)')).find(visible);
  if (volver) { volver.click(); return true; }
  if (seccion && vistaRaiz && vistaActual !== vistaRaiz && irA(seccion)) return true;
  while (pila.length) {
    const anterior = pila.pop();
    if (anterior !== seccion && irA(anterior)) return true;
  }
  return false;
}

let aviso = null;
function avisarSalida() {
  if (!aviso) {
    aviso = document.createElement('div');
    aviso.setAttribute('role', 'status');
    aviso.style.cssText = 'position:fixed; left:50%; bottom:90px; transform:translateX(-50%); z-index:3000; background:#1B2A4A; color:#fff; border:1px solid rgba(255,255,255,.25); border-radius:20px; padding:9px 18px; font-size:13px; white-space:nowrap; box-shadow:0 6px 20px rgba(0,0,0,.25);';
    aviso.textContent = 'Toca «atrás» otra vez para salir';
  }
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), 2500);
}

window.addEventListener('popstate', () => {
  if (ignorarPop) { ignorarPop = false; return; }
  if (!dentro() || Date.now() - toqueEnAncla < 400) return;
  if (saliendo > Date.now()) { saliendo = 0; history.back(); return; }
  if (retroceder()) {
    if (!nivel()) marcar(1);
    return;
  }
  // Nada más atrás: se avisa y se deja el historial en su base, para que el siguiente «atrás» salga.
  saliendo = Date.now() + 2500;
  avisarSalida();
  const n = nivel();
  if (n) { ignorarPop = true; history.go(-n); }
});
