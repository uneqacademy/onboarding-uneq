/* ============================================================
   web-barra-formato.js — Barra de formato del editor de páginas web
   ============================================================
   Actúa sobre lo seleccionado en la vista previa (si no hay selección, sobre todo el texto donde está el cursor). Usa los
   comandos de edición del navegador; el resultado se guarda como marcas (web-publica/formato.js). */

import { ALINEACIONES, conAlineacion } from '../web-publica/formato.js';

const COLORES = [['#ffffff', 'Blanco'], ['#12203a', 'Azul oscuro'], ['#22d3ee', 'Celeste'], ['#2f76ff', 'Azul'], ['#b52ad0', 'Morado'], ['#ff4fa3', 'Rosado'], ['#ffcb3d', 'Amarillo'], ['#22b573', 'Verde']];

const boton = (accion, valor, contenido, titulo) => `<button type="button" data-formato="${accion}" data-valor="${valor}" title="${titulo}" aria-label="${titulo}">${contenido}</button>`;

export const htmlBarraFormato = () => `
  <div class="wc-formato" data-barra-formato role="toolbar" aria-label="Formato del texto">
    ${boton('bold', '', '<b>N</b>', 'Negrita')}${boton('italic', '', '<i>K</i>', 'Cursiva')}${boton('underline', '', '<u>S</u>', 'Subrayado')}${boton('strikeThrough', '', '<s>T</s>', 'Tachado')}
    <span></span>
    ${boton('fontSize', '2', 'A−', 'Texto pequeño')}${boton('fontSize', '3', 'A', 'Tamaño normal')}${boton('fontSize', '5', 'A+', 'Texto grande')}
    <span></span>
    ${COLORES.map(([c, n]) => boton('foreColor', c, `<i style="background:${c}"></i>`, `Color ${n}`)).join('')}
    <label title="Otro color">🎨<input type="color" data-otro-color value="#2f76ff" aria-label="Otro color"></label>
    <span></span>
    ${boton('alinear', 'izq', '⇤', 'Alinear a la izquierda')}${boton('alinear', 'cen', '↔', 'Centrar')}${boton('alinear', 'der', '⇥', 'Alinear a la derecha')}
    <span></span>
    ${boton('removeFormat', '', '✕ formato', 'Quitar el formato')}
  </div>`;

/* `sombra`: la vista previa. `alAlinear(ruta, aplicar)`: cambia el valor guardado de ese texto. */
export function conectarBarraFormato(barra, sombra, { alAlinear, avisar }) {
  let guardada = null;   // última selección dentro de la vista: el selector de color la hace perder

  const seleccion = () => (sombra.getSelection ? sombra.getSelection() : window.getSelection());
  const textoDe = (nodo) => {
    const e = nodo && (nodo.nodeType === 1 ? nodo : nodo.parentElement);
    return e ? e.closest('[data-ruta]') : null;
  };
  const recordar = () => {
    const s = seleccion();
    if (s && s.rangeCount && textoDe(s.anchorNode) && sombra.contains(s.anchorNode)) guardada = s.getRangeAt(0).cloneRange();
  };
  sombra.addEventListener('keyup', recordar);
  sombra.addEventListener('mouseup', recordar);
  sombra.addEventListener('input', recordar);

  const aplicar = (accion, valor) => {
    recordar();
    const texto = guardada && textoDe(guardada.startContainer);
    if (!texto || !texto.isConnected) return avisar('Primero haz clic en el texto (o selecciona una parte) y luego elige el formato.');
    if (accion === 'alinear') {
      texto.style.textAlign = ALINEACIONES[valor];
      texto.style.alignSelf = 'stretch';
      return alAlinear(texto, (v) => conAlineacion(v, valor));
    }
    texto.focus({ preventScroll: true });
    const s = seleccion();
    s.removeAllRanges();
    s.addRange(guardada);
    if (guardada.collapsed) s.selectAllChildren(texto);
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(accion, false, valor || null);
    texto.dispatchEvent(new Event('input', { bubbles: true }));
    recordar();
  };

  barra.addEventListener('mousedown', (ev) => { if (ev.target.closest('[data-formato]')) ev.preventDefault(); });   // no suelta la selección
  barra.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-formato]');
    if (b) aplicar(b.dataset.formato, b.dataset.valor);
  });
  barra.querySelector('[data-otro-color]').addEventListener('change', (ev) => aplicar('foreColor', ev.target.value));
}
