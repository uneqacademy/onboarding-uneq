/* ============================================================
   ordenar-tablas.js — Ordenar cualquier lista (tabla) haciendo clic en su encabezado
   ============================================================
   Sirve a todas las tablas «data-table» de la app (alumnos, pagos, mentores, copilotos, sesiones…) sin tocar
   cada pantalla: al hacer clic en un encabezado se ordena de menor a mayor; otro clic, de mayor a menor; un
   tercero, vuelve al orden original. Las pantallas repintan sus tablas solas: un observador vuelve a aplicar el
   orden elegido cada vez que cambian los datos.
   - Entiende textos (A-Z sin importar tildes ni mayúsculas, «Cuota 2» antes de «Cuota 10»), números y montos
     ($1.200.000, 35%, 12 días) y fechas (2026-12-09, 09-12-2026, 09/12/2026, 09 dic 2026). Lo vacío («—») va siempre al final.
   - Una fila con celda combinada (colspan) es el detalle de la fila de arriba: viaja con ella.
   - Se salta los encabezados vacíos (botones), con casillas, o que ya ordenan por su cuenta (data-campo).
   - Una tabla con data-sin-orden no se toca. Las tablas de Email Marketing van aparte (están paginadas). */

const MESES = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11 };
const estados = new WeakMap(); // tabla → { texto, dir: 1 | -1 }
const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;

const limpiar = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const vacio = (t) => !t || /^[—–-]+$/.test(t);

// Primer texto visible de la celda (el nombre en negrita, el monto…; no la letra chica de abajo).
function textoDe(td) {
  if (td.dataset && td.dataset.orden !== undefined) return limpiar(td.dataset.orden);
  const control = td.querySelector('select, input:not([type=checkbox]):not([type=radio]), textarea');
  if (control && !td.textContent.trim()) return limpiar(control.value);
  const paso = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = paso.nextNode())) { const t = limpiar(n.nodeValue); if (t) return t; }
  return '';
}

function comoFecha(t) {
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  m = /^(\d{1,2})\s+(?:de\s+)?([a-záéíóú]{3,})\.?,?\s+(?:de\s+)?(\d{4})/i.exec(t);
  if (m && MESES[m[2].slice(0, 3).toLowerCase()] !== undefined) return Date.UTC(+m[3], MESES[m[2].slice(0, 3).toLowerCase()], +m[1]);
  return null;
}

function comoNumero(t) {
  const m = /^[^\d-]{0,5}(-?\d[\d.,]*)\s*(?:%|d[ií]as?|d)?$/i.exec(t);
  if (!m) return null;
  let n = m[1];
  const puntos = (n.match(/\./g) || []).length;
  const comas = (n.match(/,/g) || []).length;
  if (puntos && comas) { // el último signo es el decimal
    n = n.lastIndexOf(',') > n.lastIndexOf('.') ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '');
  } else if (comas) {
    n = comas === 1 && /,\d{1,2}$/.test(n) ? n.replace(',', '.') : n.replace(/,/g, '');
  } else if (puntos) {
    n = puntos > 1 || /\.\d{3}$/.test(n) ? n.replace(/\./g, '') : n;
  }
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

// Filas de datos con sus filas de detalle (las de celda combinada viajan con la de arriba).
function grupos(tbody, columnas) {
  const lista = [];
  for (const tr of Array.from(tbody.rows)) {
    const detalle = tr.cells.length < columnas || Array.from(tr.cells).some((c) => c.colSpan > 1);
    if (detalle) { if (!lista.length) return null; lista[lista.length - 1].detalle.push(tr); } else lista.push({ tr, detalle: [] });
  }
  return lista;
}

function ordenable(th) {
  return limpiar(th.textContent) && !th.querySelector('input, select, button') && !th.dataset.campo && !th.classList.contains('th-orden-ia') && th.dataset.sinOrden === undefined;
}

function aplicar(tabla) {
  const encabezados = tabla.tHead && tabla.tHead.rows.length ? Array.from(tabla.tHead.rows[tabla.tHead.rows.length - 1].cells) : [];
  const tbody = tabla.tBodies[0];
  if (!encabezados.length || !tbody || tabla.hasAttribute('data-sin-orden') || encabezados.some((th) => th.colSpan > 1)) return;
  encabezados.forEach((th) => {
    const sirve = ordenable(th);
    th.classList.toggle('th-ordenable', sirve);
    if (sirve) th.title = th.title || 'Clic para ordenar';
    th.removeAttribute('aria-sort');
    th.classList.remove('th-orden-asc', 'th-orden-desc');
  });
  const est = estados.get(tabla);
  if (!est) return;
  const col = encabezados.findIndex((th) => ordenable(th) && limpiar(th.textContent) === est.texto);
  if (col < 0) return;
  const th = encabezados[col];
  th.classList.add(est.dir > 0 ? 'th-orden-asc' : 'th-orden-desc');
  th.setAttribute('aria-sort', est.dir > 0 ? 'ascending' : 'descending');

  const filas = grupos(tbody, encabezados.length);
  if (!filas || filas.length < 2) return;
  const crudos = filas.map((f) => textoDe(f.tr.cells[col] || f.tr));
  const llenos = crudos.filter((t) => !vacio(t));
  const tipo = llenos.length && llenos.every((t) => comoFecha(t) !== null) ? 'fecha' : (llenos.length && llenos.every((t) => comoNumero(t) !== null) ? 'numero' : 'texto');
  const claves = crudos.map((t) => (vacio(t) ? null : (tipo === 'fecha' ? comoFecha(t) : tipo === 'numero' ? comoNumero(t) : t)));
  const orden = filas.map((_, i) => i).sort((a, b) => {
    const x = claves[a]; const y = claves[b];
    if (x === null || y === null) return x === y ? a - b : (x === null ? 1 : -1); // lo vacío siempre al final
    const r = tipo === 'texto' ? comparar(x, y) : x - y;
    return r ? r * est.dir : a - b;
  });
  const actuales = Array.from(tbody.rows);
  const nuevas = orden.flatMap((i) => [filas[i].tr, ...filas[i].detalle]);
  if (nuevas.every((tr, i) => tr === actuales[i])) return; // ya está en ese orden
  nuevas.forEach((tr) => tbody.appendChild(tr));
}

let observador = null;
let pendiente = false;
function revisar() {
  pendiente = false;
  if (observador) observador.disconnect();
  document.querySelectorAll('table.data-table').forEach(aplicar);
  conectar();
}
function conectar() { if (observador && document.body) observador.observe(document.body, { childList: true, subtree: true }); }

const originales = new WeakMap(); // tbody → filas en su orden original (antes del primer orden)

document.addEventListener('click', (e) => {
  const th = e.target.closest && e.target.closest('table.data-table thead th');
  if (!th || !th.classList.contains('th-ordenable')) return;
  const tabla = th.closest('table');
  const tbody = tabla.tBodies[0];
  if (!tbody) return;
  const texto = limpiar(th.textContent);
  const est = estados.get(tabla);
  if (!est) originales.set(tbody, Array.from(tbody.rows));
  if (!est || est.texto !== texto) estados.set(tabla, { texto, dir: 1 });
  else if (est.dir > 0) est.dir = -1;
  else { // tercer clic: vuelve al orden original
    estados.delete(tabla);
    const antes = originales.get(tbody) || [];
    if (antes.length === tbody.rows.length && antes.every((tr) => tr.parentNode === tbody)) antes.forEach((tr) => tbody.appendChild(tr));
  }
  revisar();
}, true);

function iniciar() {
  observador = new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(revisar);
  });
  revisar();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
