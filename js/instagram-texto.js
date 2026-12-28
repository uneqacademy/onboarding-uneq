/* ============================================================
   instagram-texto.js — texto con formato (como en Word) para las plantillas de carrusel
   ============================================================
   Cada lámina tiene un cuadro editable. Lo que se ve ahí (negrita, color, tamaño, alineación…) se lee del navegador
   y se convierte en párrafos con tramos, que instagram-plantillas.js dibuja en la lámina. */

const BASE_PX = 14;   // tamaño de letra del cuadro: un tramo de 14 px es "tamaño normal" de la plantilla
export const LETRAS = ['Montserrat', 'Sora', 'Inter', 'Georgia'];

const escapar = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// HTML inicial del cuadro: un párrafo para el título y uno por cada línea del cuerpo.
export function htmlInicial({ titulo, cuerpo }, esClave) {
  const linea = (l) => l.split(/(\s+)/).map(p => (esClave && esClave(p) ? `<b>${escapar(p)}</b>` : escapar(p))).join('');
  const resto = cuerpo ? cuerpo.split(/\r?\n/).filter(Boolean).map(l => `<p>${linea(l)}</p>`).join('') : '';
  return `<p>${escapar(titulo) || '<br>'}</p>${resto}`;
}

const BLOQUES = /^(P|DIV|LI|UL|OL|H[1-6])$/;

/* Lee el cuadro y devuelve [{ alinear, tramos: [{ t, negrita, cursiva, subrayado, color, resalte, letra, tam }] }]. */
export function leerFormato(editor) {
  const parrafos = [];
  const colorBase = getComputedStyle(editor).color;
  let actual = null;
  const abrir = (el) => {
    const al = getComputedStyle(el).textAlign;
    actual = { alinear: ['left', 'center', 'right'].includes(al) ? al : '', tramos: [] };
    parrafos.push(actual);
  };
  const estilo = (el) => {
    const s = getComputedStyle(el);
    let subrayado = false, resalte = '';
    for (let e = el; e && e !== editor; e = e.parentElement) {
      const x = getComputedStyle(e);
      if (x.textDecorationLine.includes('underline')) subrayado = true;
      if (!resalte && !BLOQUES.test(e.tagName) && x.backgroundColor !== 'rgba(0, 0, 0, 0)') resalte = x.backgroundColor;
    }
    const letra = LETRAS.find(l => s.fontFamily.replace(/["']/g, '').startsWith(l)) || LETRAS[0];
    return {
      negrita: Number(s.fontWeight) >= 600, cursiva: s.fontStyle === 'italic', subrayado, resalte, letra,
      color: s.color === colorBase ? '' : s.color, mayus: s.textTransform === 'uppercase', tam: parseFloat(s.fontSize) / BASE_PX
    };
  };
  const recorrer = (nodo) => nodo.childNodes.forEach(h => {
    if (h.nodeType === 3) {
      if (!h.nodeValue.replace(/\n/g, '')) return;
      if (!actual) abrir(h.parentElement);
      actual.tramos.push({ t: h.nodeValue, ...estilo(h.parentElement) });
    } else if (h.nodeName === 'BR') {
      if (h.nextSibling) abrir(nodo === editor ? editor : nodo);
    } else if (h.nodeType === 1) {
      const bloque = BLOQUES.test(h.nodeName);
      if (bloque) abrir(h);
      recorrer(h);
      if (bloque) actual = null;
    }
  });
  recorrer(editor);
  return parrafos.filter((p, i) => p.tramos.length || i > 0);
}

// Un rango del navegador por cada palabra del cuadro, en el mismo orden en que se dibujan en la lámina.
export function rangosDePalabras(editor) {
  const rangos = [];
  let abierta = null;
  const cortar = () => { abierta = null; };
  const recorrer = (nodo) => nodo.childNodes.forEach(h => {
    if (h.nodeType === 3) {
      for (let i = 0; i < h.nodeValue.length; i++) {
        if (/[ \t\n\r]/.test(h.nodeValue[i])) { cortar(); continue; }
        if (!abierta) { abierta = document.createRange(); abierta.setStart(h, i); rangos.push(abierta); }
        abierta.setEnd(h, i + 1);
      }
    } else if (h.nodeName === 'BR') cortar();
    else if (h.nodeType === 1) {
      const bloque = BLOQUES.test(h.nodeName);
      if (bloque) cortar();
      recorrer(h);
      if (bloque) cortar();
    }
  });
  recorrer(editor);
  return rangos;
}

/* Conecta la barra de formato con los cuadros. Sin texto marcado, el formato se aplica a todo el cuadro. */
export function conectarBarra(barra, editores) {
  let activo = editores[0], rango = null;
  const guardar = () => {
    const s = document.getSelection();
    if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    const ed = editores.find(e => e.contains(r.commonAncestorContainer));
    if (ed) { activo = ed; rango = r.cloneRange(); }
  };
  editores.forEach(ed => {
    ['keyup', 'mouseup', 'touchend', 'input'].forEach(t => ed.addEventListener(t, guardar));
    ed.addEventListener('focus', () => { if (activo !== ed) { activo = ed; rango = null; } });
    ed.addEventListener('paste', (e) => {          // pegar solo texto, sin el formato de otra página
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });
  });
  document.addEventListener('selectionchange', guardar);

  function aplicar(comando, valor) {
    const ed = activo;
    ed.focus();
    const s = document.getSelection();
    s.removeAllRanges();
    if (rango && !rango.collapsed && ed.contains(rango.commonAncestorContainer)) s.addRange(rango);
    else { const r = document.createRange(); r.selectNodeContents(ed); s.addRange(r); }
    if (comando === 'tamano') {
      // El navegador solo ofrece 7 tamaños: se marca el texto y luego se cambia la marca por el tamaño exacto.
      // El tamaño actual se mide ANTES, porque al marcar el navegador borra el que tenía.
      let nodo = s.getRangeAt(0).startContainer;
      while (nodo.nodeType === 1 && nodo.firstChild) nodo = nodo.childNodes[nodo === s.getRangeAt(0).startContainer ? s.getRangeAt(0).startOffset : 0] || nodo.firstChild;
      const antes = parseFloat(getComputedStyle(nodo.nodeType === 1 ? nodo : nodo.parentElement).fontSize);
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('fontSize', false, '7');
      const nuevos = [];
      ed.querySelectorAll('font[size="7"]').forEach(f => {
        const span = document.createElement('span');
        span.style.fontSize = `${Math.min(36, Math.max(8, antes * valor))}px`;
        f.querySelectorAll('[style]').forEach(x => { x.style.fontSize = ''; });
        span.append(...f.childNodes);
        f.replaceWith(span);
        nuevos.push(span);
      });
      if (nuevos.length) {          // lo marcado sigue marcado, para poder pulsar A+ varias veces
        const r = document.createRange();
        r.setStart(nuevos[0], 0);
        r.setEnd(nuevos[nuevos.length - 1], nuevos[nuevos.length - 1].childNodes.length);
        s.removeAllRanges(); s.addRange(r);
        guardar();
      }
    } else {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(comando, false, valor);
      guardar();
    }
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  }

  barra.querySelectorAll('button').forEach(b => {
    b.addEventListener('mousedown', (e) => e.preventDefault());   // no perder lo marcado
    b.addEventListener('click', () => aplicar(b.dataset.cmd, b.dataset.cmd === 'tamano' ? Number(b.dataset.valor) : undefined));
  });
  barra.querySelectorAll('input[type=color]').forEach(i => i.addEventListener('change', () => aplicar(i.dataset.cmd, i.value)));
  barra.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => { if (sel.value) aplicar('fontName', sel.value); sel.value = ''; }));
  return () => document.removeEventListener('selectionchange', guardar);
}
