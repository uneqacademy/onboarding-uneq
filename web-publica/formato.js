/* ============================================================
   formato.js — Formato de texto de las páginas web (negrita, color, etc.)
   ============================================================
   Las páginas son datos, nunca HTML: el formato son marcas dentro del texto, y de ellas se crean solo estos elementos.
   [b] negrita · [i] cursiva · [u] subrayado · [s] tachado · [g] grande · [p] pequeño · [c=#rrggbb] color, cada una con su
   cierre ([/b]…). Al comienzo de un texto, [al=izq|cen|der] lo alinea. */

const MARCA = /(\[\/?(?:b|i|u|s|g|p|c)(?:=#[0-9a-fA-F]{6})?\])/;
const ALINEAR = /^\[al=(izq|cen|der)\]/;
export const ALINEACIONES = { izq: 'left', cen: 'center', der: 'right' };

export const quitarMarcas = (v) => String(v || '').replace(ALINEAR, '').split(MARCA).filter((_, i) => !(i % 2)).join('');
export const alineacionDe = (v) => (String(v || '').match(ALINEAR) || [])[1] || '';
export const conAlineacion = (v, a) => `${a ? `[al=${a}]` : ''}${String(v || '').replace(ALINEAR, '')}`;

const ELEMENTOS = { b: 'strong', i: 'em', u: 'u', s: 's', g: 'span', p: 'span', c: 'span' };

// Escribe el texto con su formato dentro de `elemento`.
export function ponerTexto(elemento, valor) {
  const alinear = alineacionDe(valor);
  if (alinear) {
    elemento.style.textAlign = ALINEACIONES[alinear];
    elemento.style.alignSelf = 'stretch';
  }
  const pila = [{ marca: '', nodo: elemento }];
  String(valor || '').replace(ALINEAR, '').split(MARCA).forEach((parte, n) => {
    const actual = pila[pila.length - 1].nodo;
    if (!(n % 2)) { if (parte) actual.append(parte); return; }
    const [, cierre, marca, color] = parte.match(/^\[(\/?)(\w)(?:=(#\w{6}))?\]$/);
    if (cierre) {
      const i = pila.map((x) => x.marca).lastIndexOf(marca);
      if (i > 0) pila.length = i;
      return;
    }
    const nuevo = document.createElement(ELEMENTOS[marca]);
    if (marca === 'g') nuevo.className = 'wp-grande';
    if (marca === 'p') nuevo.className = 'wp-chico';
    if (marca === 'c' && color) nuevo.style.color = color;
    actual.appendChild(nuevo);
    pila.push({ marca, nodo: nuevo });
  });
}

/* ---------- De lo editado en pantalla a marcas ---------- */

function aHex(color) {
  const c = String(color || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
  const m = c.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)/i);
  return m ? `#${m.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : '';
}

function marcasDe(nodo) {
  const nombre = nodo.nodeName;
  const estilo = nodo.style || {};
  const marcas = [];
  const decoracion = `${estilo.textDecoration || ''} ${estilo.textDecorationLine || ''}`;
  if (/^(B|STRONG)$/.test(nombre) || estilo.fontWeight === 'bold' || Number(estilo.fontWeight) >= 600) marcas.push('b');
  if (/^(I|EM)$/.test(nombre) || estilo.fontStyle === 'italic') marcas.push('i');
  if (nombre === 'U' || /underline/.test(decoracion)) marcas.push('u');
  if (/^(S|STRIKE|DEL)$/.test(nombre) || /line-through/.test(decoracion)) marcas.push('s');
  const talla = Number(nodo.getAttribute && nodo.getAttribute('size'));
  if (nodo.classList.contains('wp-grande') || talla >= 4) marcas.push('g');
  if (nodo.classList.contains('wp-chico') || (talla && talla <= 2)) marcas.push('p');
  const color = aHex((nodo.getAttribute && nodo.getAttribute('color')) || estilo.color);
  if (color) marcas.push(`c=${color}`);
  return marcas;
}

export function aMarcas(elemento) {
  let salida = '';
  const recorrer = (nodo) => {
    if (nodo.nodeType === 3) { salida += nodo.textContent.replace(/ /g, ' '); return; }
    if (nodo.nodeType !== 1) return;
    if (nodo.nodeName === 'BR') { salida += '\n'; return; }
    if (/^(DIV|P)$/.test(nodo.nodeName) && salida && !salida.endsWith('\n')) salida += '\n';
    const marcas = marcasDe(nodo);
    marcas.forEach((m) => { salida += `[${m}]`; });
    nodo.childNodes.forEach(recorrer);
    marcas.reverse().forEach((m) => { salida += `[/${m[0]}]`; });
  };
  elemento.childNodes.forEach(recorrer);
  return salida.replace(/\[(b|i|u|s|g|p|c)(=#\w{6})?\]\[\/\1\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
