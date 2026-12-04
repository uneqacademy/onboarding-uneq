/* ================================================================
   Ordenar arrastrando (con eventos de puntero)
   ================================================================
   Reemplaza al arrastre nativo del navegador, que no funciona con el dedo y falla según
   dónde se tome la tarjeta.
     - Mouse: se puede tomar la tarjeta desde cualquier parte (o desde el asa ⠿).
     - Dedo o lápiz: desde el asa ⠿ (así el resto de la pantalla se sigue desplazando).
   Los elementos ordenables llevan data-arrastrable; el asa, data-asa.
   ================================================================ */

const ITEM = '[data-arrastrable]';

export function activarArrastre(contenedor, { puede, info, compatible, alSoltar, alAjeno }) {
  let a = null;                 // arrastre en curso
  let ignorarClick = false;     // el "click" que el navegador dispara al soltar no debe abrir nada

  const limpiar = () => contenedor.querySelectorAll('.ct-drop-antes, .ct-drop-despues').forEach(x => x.classList.remove('ct-drop-antes', 'ct-drop-despues'));

  // En una cuadrícula de varias columnas manda la posición horizontal; en una lista, la vertical.
  function despuesDe(x, y, it) {
    const r = it.getBoundingClientRect();
    if (it.classList.contains('ct-card') && r.width < contenedor.clientWidth * 0.7) return x > r.left + r.width / 2;
    return y > r.top + r.height / 2;
  }

  function iniciar() {
    const r = a.el.getBoundingClientRect();
    const f = a.el.cloneNode(true);
    f.removeAttribute('data-arrastrable');
    f.removeAttribute('data-act');
    f.classList.add('ct-fantasma');
    f.style.width = `${r.width}px`;
    f.style.height = `${r.height}px`;
    document.body.appendChild(f);
    document.body.classList.add('ct-arrastrando-cuerpo');
    a.el.classList.add('is-arrastrando');
    a.fantasma = f;
    a.dx = a.x0 - r.left;
    a.dy = a.y0 - r.top;
    a.activo = true;
  }

  function mover(ev) {
    if (!a || ev.pointerId !== a.pid) return;
    if (!a.activo) {
      if (Math.hypot(ev.clientX - a.x0, ev.clientY - a.y0) < 6) return;
      iniciar();
    }
    ev.preventDefault();
    a.fantasma.style.transform = `translate(${ev.clientX - a.dx}px, ${ev.clientY - a.dy}px)`;
    if (ev.clientY < 80) window.scrollBy(0, -16);
    else if (ev.clientY > window.innerHeight - 80) window.scrollBy(0, 16);
    limpiar();
    a.destino = null;
    a.ajeno = false;
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const it = bajo && bajo.closest(ITEM);
    if (!it || it === a.el || !contenedor.contains(it)) return;
    const otro = info(it);
    if (compatible(a.dato, otro)) {
      const despues = despuesDe(ev.clientX, ev.clientY, it);
      it.classList.add(despues ? 'ct-drop-despues' : 'ct-drop-antes');
      a.destino = { dato: otro, despues };
    } else if (otro.tipo === a.dato.tipo) a.ajeno = true;
  }

  async function terminar(ev, cancelado) {
    if (!a || ev.pointerId !== a.pid) return;
    const fin = a;
    a = null;
    if (!fin.activo) return;
    fin.fantasma.remove();
    fin.el.classList.remove('is-arrastrando');
    document.body.classList.remove('ct-arrastrando-cuerpo');
    limpiar();
    ignorarClick = true;
    setTimeout(() => { ignorarClick = false; }, 300);
    if (cancelado) return;
    if (fin.destino) await alSoltar(fin.dato, fin.destino.dato, fin.destino.despues);
    else if (fin.ajeno && alAjeno) alAjeno(fin.dato);
  }

  contenedor.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || !puede()) return;
    const it = ev.target.closest(ITEM);
    if (!it) return;
    const asa = ev.target.closest('[data-asa]');
    if (!asa && (ev.pointerType !== 'mouse' || ev.target.closest('button, input, label, a, textarea, select'))) return;
    if (asa) ev.preventDefault();
    a = { el: it, dato: info(it), x0: ev.clientX, y0: ev.clientY, pid: ev.pointerId, activo: false, destino: null, ajeno: false };
  });
  window.addEventListener('pointermove', mover, { passive: false });
  window.addEventListener('pointerup', ev => terminar(ev, false));
  window.addEventListener('pointercancel', ev => terminar(ev, true));
  window.addEventListener('keydown', ev => { if (ev.key === 'Escape' && a) terminar({ pointerId: a.pid }, true); });
  // Evita que el navegador inicie su propio arrastre (imágenes o texto seleccionado).
  contenedor.addEventListener('dragstart', ev => { if (ev.target.closest && ev.target.closest(ITEM)) ev.preventDefault(); });
  // En captura: se adelanta a los clics de la sección.
  contenedor.addEventListener('click', ev => {
    if (ignorarClick || (ev.target.closest && ev.target.closest('[data-asa]'))) {
      ignorarClick = false;
      ev.stopPropagation();
      ev.preventDefault();
    }
  }, true);
}
