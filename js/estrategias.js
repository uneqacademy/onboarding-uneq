/* ============================================================
   estrategias.js — Sección "Estrategias" (Director/a, Sub-directora y Director Estratégico).
   Biblioteca de estrategias: datos generales y, por cada etapa del funnel, las imágenes, videos y textos
   requeridos con sus plazos. Nada se borra: se archiva. Las líneas ya escritas en cualquier estrategia se
   pueden volver a agregar sin reescribirlas.
   Datos: estrategias/biblioteca/{id}. Plazos: `plazoDias` respecto a la fecha clave de la estrategia
   (negativo = antes, 0 = ese día, positivo = después, sin valor = sin plazo).
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getCurrentUserNombre } from './main.js';
import { abrirEquipo } from './estrategias-equipo.js';
import { abrirSeguimiento, prepararAplicacion } from './estrategias-seguimiento.js';
import { ref, get, set, update, push, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const esc = escaparHtml;
const RUTA = 'estrategias/biblioteca';

const ETAPAS = [
  { id: 'atraccion', nombre: 'Atracción' },
  { id: 'conexion', nombre: 'Conexión' },
  { id: 'encuentro', nombre: 'Encuentro' },
  { id: 'venta', nombre: 'Venta' }
];

// Campos de cada tipo de requerimiento. `sugerencias` solo ayuda a escribir: se puede poner cualquier texto.
const BLOQUES = [
  { id: 'imagenes', titulo: 'Imágenes requeridas', uno: 'imagen', campos: [
    { id: 'tipo', etiqueta: 'Pieza', sugerencias: ['Anuncio estático', 'Carrusel', 'Historia', 'Portada de reel', 'Banner de página', 'Miniatura de video'] },
    { id: 'formato', etiqueta: 'Formato', sugerencias: ['JPG', 'PNG', 'Vertical 4:5', 'Cuadrado 1:1', 'Vertical 9:16', 'Horizontal 16:9'] },
    { id: 'medidas', etiqueta: 'Medidas', sugerencias: ['1080x1350 px', '1080x1080 px', '1080x1920 px', '1920x1080 px'] }
  ] },
  { id: 'videos', titulo: 'Videos requeridos', uno: 'video', campos: [
    { id: 'tipo', etiqueta: 'Pieza', sugerencias: ['Reel', 'Anuncio en video', 'Historia', 'Video de bienvenida', 'VSL', 'Testimonio'] },
    { id: 'formato', etiqueta: 'Formato', sugerencias: ['Vertical 9:16', 'Horizontal 16:9', 'Cuadrado 1:1', 'Vertical 4:5'] },
    { id: 'duracion', etiqueta: 'Duración', sugerencias: ['15 a 30 segundos', '30 a 60 segundos', '1 a 3 minutos', 'Más de 10 minutos'] }
  ] },
  { id: 'textos', titulo: 'Textos requeridos', uno: 'texto', campos: [
    { id: 'tipo', etiqueta: 'Tipo de texto', sugerencias: ['Copy de anuncio', 'Descripción de publicación', 'Guion de reel', 'Email', 'Mensaje de WhatsApp', 'DM automático', 'Texto de página'] }
  ] }
];

let lista = {};            // estrategias de la biblioteca, por id
let editor = null;         // { id, datos, cambios } mientras se crea o edita
let filtro = { texto: '', etapa: '', archivadas: false };

const caja = () => document.getElementById('estrategias-contenido');
const valores = (x) => Object.values(x || {}).filter(Boolean);
const lineasDe = (etapa, bloque) => valores(etapa && etapa[bloque]);
const nombreEtapa = (id) => (ETAPAS.find(e => e.id === id) || {}).nombre || id;

function textoPlazo(dias) {
  if (dias === null || dias === undefined || dias === '') return 'sin plazo';
  const n = Number(dias);
  if (n === 0) return 'el mismo día';
  return `${Math.abs(n)} ${Math.abs(n) === 1 ? 'día' : 'días'} ${n < 0 ? 'antes' : 'después'}`;
}

const resumenLinea = (l, def) => [
  `${l.cantidad || 1} × ${def.campos.map(c => l[c.id]).filter(Boolean).join(' · ') || def.uno}`,
  textoPlazo(l.plazoDias)
].join(' — ');

const claveLinea = (l, def) => [...def.campos.map(c => l[c.id]), l.cantidad, l.indicaciones, l.plazoDias]
  .map(v => String(v ?? '').trim().toLowerCase()).join('|');

// Todas las líneas distintas ya usadas en cualquier estrategia (incluidas las archivadas), por bloque.
function historialDe(def) {
  const vistas = new Map();
  valores(lista).forEach(e => ETAPAS.forEach(({ id }) => lineasDe((e.etapas || {})[id], def.id).forEach(l => {
    const k = claveLinea(l, def);
    if (!vistas.has(k)) vistas.set(k, { ...l, _de: e.nombre });
  })));
  return [...vistas.values()].sort((a, b) => resumenLinea(a, def).localeCompare(resumenLinea(b, def), 'es', { numeric: true }));
}

/* ---------------- Biblioteca ---------------- */

async function cargar() {
  const snap = await get(ref(db, RUTA));
  lista = snap.val() || {};
}

async function abrir() {
  const cont = caja();
  if (!cont) return;
  if (editor) { pintarEditor(); return; }   // volver a la sección no pierde lo que se estaba escribiendo
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  try { await cargar(); }
  catch (err) {
    console.error('No se pudieron leer las estrategias:', err);
    cont.innerHTML = '<p class="text-soft">No se pudieron cargar las estrategias. Intenta de nuevo.</p>';
    return;
  }
  pintarBiblioteca();
}

function pintarBiblioteca() {
  const cont = caja();
  cont.innerHTML = `
    <div class="est-cabecera">
      <p class="text-soft">Biblioteca de estrategias. Todo lo que guardes queda aquí para volver a usarlo.</p>
      <button type="button" class="btn btn--primary" data-act="nueva">+ Nueva estrategia</button>
    </div>
    <div class="field-grid est-filtros">
      <div class="field"><label for="est-buscar">Buscar</label><input id="est-buscar" type="search" placeholder="Nombre o descripción" value="${esc(filtro.texto)}"></div>
      <div class="field"><label for="est-etapa">Etapa del funnel</label><select id="est-etapa"><option value="">Todas</option>
        ${ETAPAS.map(e => `<option value="${e.id}"${filtro.etapa === e.id ? ' selected' : ''}>${e.nombre}</option>`).join('')}</select></div>
    </div>
    <label class="est-check"><input type="checkbox" id="est-archivadas"${filtro.archivadas ? ' checked' : ''}> Ver archivadas</label>
    <div id="est-lista"></div>`;
  cont.querySelector('#est-buscar').addEventListener('input', (ev) => { filtro.texto = ev.target.value; pintarLista(); });
  cont.querySelector('#est-etapa').addEventListener('change', (ev) => { filtro.etapa = ev.target.value; pintarLista(); });
  cont.querySelector('#est-archivadas').addEventListener('change', (ev) => { filtro.archivadas = ev.target.checked; pintarLista(); });
  pintarLista();
}

function pintarLista() {
  const q = filtro.texto.trim().toLowerCase();
  const items = Object.entries(lista)
    .filter(([, e]) => e && !!e.archivada === filtro.archivadas)
    .filter(([, e]) => !filtro.etapa || (e.etapas || {})[filtro.etapa])
    .filter(([, e]) => !q || `${e.nombre} ${e.descripcion || ''}`.toLowerCase().includes(q))
    .sort((a, b) => (b[1].actualizadoEn || 0) - (a[1].actualizadoEn || 0));
  const el = document.getElementById('est-lista');
  if (!items.length) {
    el.innerHTML = `<p class="text-soft est-vacio">${valores(lista).length ? 'No hay estrategias que coincidan.' : 'Todavía no hay estrategias. Crea la primera.'}</p>`;
    return;
  }
  el.innerHTML = items.map(([id, e]) => `
    <article class="panel est-tarjeta">
      <div class="panel__body">
        <h3>${esc(e.nombre)}</h3>
        ${e.descripcion ? `<p class="text-soft est-desc">${esc(e.descripcion)}</p>` : ''}
        ${ETAPAS.filter(x => (e.etapas || {})[x.id]).map(x => {
          const et = e.etapas[x.id];
          const total = (b) => lineasDe(et, b).reduce((s, l) => s + (Number(l.cantidad) || 1), 0);
          return `<details class="est-det"><summary><span class="badge">${x.nombre}</span> <span class="text-soft">${total('imagenes')} imágenes · ${total('videos')} videos · ${total('textos')} textos</span></summary>
            ${et.descripcion ? `<p class="est-desc">${esc(et.descripcion)}</p>` : ''}
            ${BLOQUES.map(def => lineasDe(et, def.id).length ? `<h4>${def.titulo}</h4><ul>${lineasDe(et, def.id).map(l => `<li>${esc(resumenLinea(l, def))}${l.indicaciones ? `<br><span class="text-soft">${esc(l.indicaciones)}</span>` : ''}</li>`).join('')}</ul>` : '').join('')}
          </details>`;
        }).join('')}
        <p class="text-soft est-autor">Última edición: ${esc(e.actualizadoPorNombre || '—')}${e.actualizadoEn ? ' · ' + new Date(e.actualizadoEn).toLocaleDateString('es-CL') : ''}</p>
        <div class="est-acciones">
          ${e.archivada ? '' : `<button type="button" class="btn btn--primary" data-act="aplicar" data-id="${esc(id)}">Aplicar</button>`}
          <button type="button" class="btn btn--ghost" data-act="editar" data-id="${esc(id)}">Editar</button>
          <button type="button" class="btn btn--ghost" data-act="duplicar" data-id="${esc(id)}">Duplicar</button>
          <button type="button" class="btn btn--ghost" data-act="archivar" data-id="${esc(id)}">${e.archivada ? 'Restaurar' : 'Archivar'}</button>
        </div>
      </div>
    </article>`).join('');
}

/* ---------------- Formulario ---------------- */

function abrirEditor(id, origen) {
  const datos = JSON.parse(JSON.stringify(origen || {}));
  datos.etapas = datos.etapas || {};
  Object.values(datos.etapas).forEach(et => BLOQUES.forEach(def => { et[def.id] = lineasDe(et, def.id); }));
  editor = { id, datos, cambios: false };
  pintarEditor();
  window.scrollTo(0, 0);
}

const campo = (etiqueta, ruta, valor, extra = '') =>
  `<div class="field"><label>${etiqueta}</label><input data-ruta="${ruta}" value="${esc(valor ?? '')}" ${extra}></div>`;
const area = (etiqueta, ruta, valor, ayuda = '') =>
  `<div class="field"><label>${etiqueta}</label><textarea data-ruta="${ruta}" placeholder="${esc(ayuda)}">${esc(valor ?? '')}</textarea></div>`;

function htmlLinea(etapa, def, l, i) {
  const ruta = `etapas.${etapa}.${def.id}.${i}`;
  const dias = l.plazoDias;
  const sinPlazo = dias === null || dias === undefined || dias === '';
  const cuando = l._cuando || (sinPlazo ? '' : Number(dias) < 0 ? 'antes' : Number(dias) > 0 ? 'despues' : 'mismo');
  const numero = l._dias ?? (sinPlazo || Number(dias) === 0 ? '' : Math.abs(Number(dias)));
  return `
    <div class="est-linea">
      <div class="field-grid">
        ${def.campos.map(c => campo(c.etiqueta, `${ruta}.${c.id}`, l[c.id], `list="est-sug-${def.id}-${c.id}"`)).join('')}
        ${campo('Cantidad', `${ruta}.cantidad`, l.cantidad, 'type="number" min="1" max="500" step="1" inputmode="numeric"')}
        <div class="field"><label>Plazo de entrega</label><select data-ruta="${ruta}._cuando">
          ${[['', 'Sin plazo'], ['antes', 'Antes de la fecha clave'], ['mismo', 'El mismo día'], ['despues', 'Después de la fecha clave']]
            .map(([v, n]) => `<option value="${v}"${cuando === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        ${campo('Días', `${ruta}._dias`, numero, `type="number" min="1" max="730" step="1" inputmode="numeric"${cuando === 'antes' || cuando === 'despues' ? '' : ' disabled'}`)}
      </div>
      ${area('Indicaciones', `${ruta}.indicaciones`, l.indicaciones, 'Qué debe transmitir, referencias, detalles')}
      <button type="button" class="btn btn--ghost est-mini" data-act="quitar-linea" data-etapa="${etapa}" data-bloque="${def.id}" data-i="${i}">Quitar</button>
    </div>`;
}

function htmlEtapa(x) {
  const et = editor.datos.etapas[x.id];
  return `
    <section class="panel est-etapa">
      <div class="panel__header"><h3>${x.nombre}</h3></div>
      <div class="panel__body">
        ${area('Descripción de esta etapa', `etapas.${x.id}.descripcion`, et.descripcion, 'Qué se busca lograr en esta etapa')}
        ${BLOQUES.map(def => {
          const previas = historialDe(def);
          return `<h4>${def.titulo}</h4>
            ${(et[def.id] || []).map((l, i) => htmlLinea(x.id, def, l, i)).join('')}
            <div class="est-acciones">
              <button type="button" class="btn btn--ghost" data-act="agregar-linea" data-etapa="${x.id}" data-bloque="${def.id}">+ Agregar ${def.uno}</button>
              ${previas.length ? `<select class="est-previas" data-etapa="${x.id}" data-bloque="${def.id}" aria-label="Agregar ${def.uno} ya usado">
                <option value="">Agregar uno ya usado…</option>
                ${previas.map((l, i) => `<option value="${i}">${esc(resumenLinea(l, def))} (${esc(l._de || '')})</option>`).join('')}</select>` : ''}
            </div>`;
        }).join('')}
      </div>
    </section>`;
}

function pintarEditor() {
  const cont = caja();
  const d = editor.datos;
  cont.innerHTML = `
    <div class="est-cabecera">
      <h2>${editor.id ? 'Editar estrategia' : 'Nueva estrategia'}</h2>
      <button type="button" class="btn btn--ghost" data-act="cancelar">Volver a la biblioteca</button>
    </div>
    <section class="panel">
      <div class="panel__body">
        ${campo('Nombre de la estrategia', 'nombre', d.nombre, 'maxlength="120"')}
        ${area('Descripción de la estrategia', 'descripcion', d.descripcion, 'En qué consiste y cómo se aplica')}
        <div class="field-grid">
          ${campo('Objetivo (opcional)', 'objetivo', d.objetivo)}
          ${campo('Oferta o producto (opcional)', 'oferta', d.oferta)}
          ${campo('Link (opcional)', 'link', d.link)}
          ${campo('Palabra clave (opcional)', 'palabraClave', d.palabraClave)}
        </div>
        <h4>Etapas del funnel</h4>
        <div class="est-etapas">
          ${ETAPAS.map(x => `<label class="est-check"><input type="checkbox" data-etapa-activa="${x.id}"${d.etapas[x.id] ? ' checked' : ''}> ${x.nombre}</label>`).join('')}
        </div>
      </div>
    </section>
    ${ETAPAS.filter(x => d.etapas[x.id]).map(htmlEtapa).join('')}
    ${BLOQUES.map(def => def.campos.map(c => `<datalist id="est-sug-${def.id}-${c.id}">${[...new Set([...c.sugerencias, ...historialDe(def).map(l => l[c.id]).filter(Boolean)])].map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>`).join('')).join('')}
    <p class="est-error hidden" id="est-error" role="alert"></p>
    <div class="est-acciones">
      <button type="button" class="btn btn--primary" data-act="guardar">Guardar estrategia</button>
      <button type="button" class="btn btn--ghost" data-act="cancelar">Cancelar</button>
    </div>`;
}

function escribir(ruta, valor) {
  const partes = ruta.split('.');
  const ultima = partes.pop();
  const destino = partes.reduce((o, p) => o[p], editor.datos);
  destino[ultima] = valor;
  editor.cambios = true;
}

// Ordena el borrador para guardarlo: textos sin espacios sobrantes, líneas vacías fuera y plazo en un solo número.
function limpiar() {
  const d = editor.datos;
  const t = (v) => String(v ?? '').trim();
  const salida = { nombre: t(d.nombre), descripcion: t(d.descripcion), objetivo: t(d.objetivo), oferta: t(d.oferta), link: t(d.link), palabraClave: t(d.palabraClave), etapas: {} };
  if (!salida.nombre) throw new Error('Ponle un nombre a la estrategia.');
  const activas = ETAPAS.filter(x => d.etapas[x.id]);
  if (!activas.length) throw new Error('Elige al menos una etapa del funnel.');
  activas.forEach(x => {
    const et = d.etapas[x.id];
    // `activa` mantiene la etapa aunque todavía no tenga nada escrito (la base no guarda objetos vacíos).
    const nueva = { activa: true, descripcion: t(et.descripcion) };
    BLOQUES.forEach(def => {
      nueva[def.id] = (et[def.id] || []).map(l => {
        if (![...def.campos.map(c => l[c.id]), l.indicaciones].some(v => t(v))) return null;
        const cantidad = Number(l.cantidad || 1);
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) throw new Error(`${x.nombre}: la cantidad debe ser un número entre 1 y 500.`);
        const linea = { cantidad, indicaciones: t(l.indicaciones) };
        def.campos.forEach(c => { linea[c.id] = t(l[c.id]); });
        const sinTocar = l._cuando === undefined && l._dias === undefined;
        const cuando = l._cuando ?? (l.plazoDias === undefined || l.plazoDias === null ? '' : l.plazoDias < 0 ? 'antes' : l.plazoDias > 0 ? 'despues' : 'mismo');
        if (sinTocar && cuando) linea.plazoDias = Number(l.plazoDias);
        else if (cuando === 'mismo') linea.plazoDias = 0;
        else if (cuando === 'antes' || cuando === 'despues') {
          const dias = Number(l._dias ?? Math.abs(Number(l.plazoDias)));
          if (!Number.isInteger(dias) || dias < 1 || dias > 730) throw new Error(`${x.nombre}: indica cuántos días ${cuando === 'antes' ? 'antes' : 'después'} (entre 1 y 730).`);
          linea.plazoDias = cuando === 'antes' ? -dias : dias;
        }
        return linea;
      }).filter(Boolean);
    });
    salida.etapas[x.id] = nueva;
  });
  return salida;
}

async function guardar(btn) {
  const errorEl = document.getElementById('est-error');
  errorEl.classList.add('hidden');
  const mostrar = (m) => { errorEl.textContent = m; errorEl.classList.remove('hidden'); };
  let datos;
  try { datos = limpiar(); } catch (err) { mostrar(err.message); return; }
  btn.disabled = true; btn.textContent = 'Guardando…';
  const id = editor.id || push(ref(db, RUTA)).key;
  const previo = lista[id] || {};
  try {
    await set(ref(db, `${RUTA}/${id}`), {
      ...datos,
      archivada: !!previo.archivada,
      creadoEn: previo.creadoEn || serverTimestamp(),
      creadoPorNombre: previo.creadoPorNombre || getCurrentUserNombre(),
      actualizadoEn: serverTimestamp(),
      actualizadoPor: auth.currentUser.uid,
      actualizadoPorNombre: getCurrentUserNombre()
    });
    editor = null;
    await abrir();
  } catch (err) {
    console.error('No se pudo guardar la estrategia:', err);
    btn.disabled = false; btn.textContent = 'Guardar estrategia';
    mostrar('No se pudo guardar. Revisa tu conexión e intenta de nuevo; lo que escribiste sigue aquí.');
  }
}

/* ---------------- Pestañas: Biblioteca, Seguimiento y Equipo ---------------- */

let pestana = 'biblioteca';
const CAJAS = { biblioteca: 'estrategias-contenido', seguimiento: 'estrategias-seguimiento', equipo: 'estrategias-equipo' };

function mostrarPestana(nombre) {
  pestana = nombre;
  // «Equipo» se abre como sección propia de la sub app: ahí no se muestran las pestañas.
  document.querySelector('.est-pestanas')?.classList.toggle('hidden', nombre === 'equipo');
  Object.entries(CAJAS).forEach(([k, id]) => document.getElementById(id)?.classList.toggle('hidden', k !== nombre));
  document.querySelectorAll('[data-pestana]').forEach(b => {
    b.classList.toggle('btn--primary', b.dataset.pestana === nombre);
    b.classList.toggle('btn--ghost', b.dataset.pestana !== nombre);
  });
  if (nombre === 'biblioteca') abrir();
  else if (nombre === 'seguimiento') abrirSeguimiento(document.getElementById(CAJAS.seguimiento));
  else abrirEquipo(document.getElementById(CAJAS.equipo));
}

/* ---------------- Eventos ---------------- */

async function alHacerClic(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const { act, id, etapa, bloque, i } = b.dataset;
  if (act === 'nueva') abrirEditor(null, null);
  else if (act === 'aplicar') { prepararAplicacion(lista[id], id); mostrarPestana('seguimiento'); window.scrollTo(0, 0); }
  else if (act === 'editar') abrirEditor(id, lista[id]);
  else if (act === 'duplicar') {
    const copia = { ...lista[id], nombre: `${lista[id].nombre} (copia)` };
    abrirEditor(null, copia);
    editor.cambios = true;
  } else if (act === 'archivar') {
    const archivada = !lista[id].archivada;
    b.disabled = true;
    try {
      await update(ref(db, `${RUTA}/${id}`), { archivada, actualizadoEn: serverTimestamp(), actualizadoPor: auth.currentUser.uid, actualizadoPorNombre: getCurrentUserNombre() });
      await abrir();
    } catch (err) { console.error(err); b.disabled = false; alert('No se pudo cambiar. Intenta de nuevo.'); }
  } else if (act === 'cancelar') {
    if (editor.cambios && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
    editor = null;
    abrir();
  } else if (act === 'guardar') guardar(b);
  else if (act === 'agregar-linea') {
    const et = editor.datos.etapas[etapa];
    (et[bloque] = et[bloque] || []).push({ cantidad: 1 });
    editor.cambios = true;
    pintarEditor();
  } else if (act === 'quitar-linea') {
    editor.datos.etapas[etapa][bloque].splice(Number(i), 1);
    editor.cambios = true;
    pintarEditor();
  }
}

function alCambiar(ev) {
  const el = ev.target;
  if (!editor) return;
  if (el.dataset.ruta) {
    escribir(el.dataset.ruta, el.value);
    if (el.dataset.ruta.endsWith('._cuando')) {
      const dias = el.closest('.est-linea').querySelector('[data-ruta$="._dias"]');
      dias.disabled = !(el.value === 'antes' || el.value === 'despues');
    }
    return;
  }
  if (ev.type !== 'change') return;
  if (el.dataset.etapaActiva) {
    const etapa = el.dataset.etapaActiva;
    editor.ocultas = editor.ocultas || {};
    // Desmarcar y volver a marcar no pierde lo escrito.
    if (el.checked) editor.datos.etapas[etapa] = editor.ocultas[etapa] || {};
    else { editor.ocultas[etapa] = editor.datos.etapas[etapa]; delete editor.datos.etapas[etapa]; }
    editor.cambios = true;
    pintarEditor();
  } else if (el.classList.contains('est-previas') && el.value !== '') {
    const def = BLOQUES.find(x => x.id === el.dataset.bloque);
    const { _de, ...linea } = historialDe(def)[Number(el.value)];
    const et = editor.datos.etapas[el.dataset.etapa];
    (et[def.id] = et[def.id] || []).push({ ...linea });
    editor.cambios = true;
    pintarEditor();
  }
}

const contenedor = caja();
if (contenedor) {
  contenedor.addEventListener('click', alHacerClic);
  contenedor.addEventListener('input', alCambiar);
  contenedor.addEventListener('change', alCambiar);
}
document.querySelectorAll('[data-pestana]').forEach(b => b.addEventListener('click', () => mostrarPestana(b.dataset.pestana)));
document.querySelector('.nav-item[data-nav="estrategias"]')?.addEventListener('click', () => mostrarPestana(pestana === 'equipo' ? 'biblioteca' : pestana));
window.addEventListener('uneq:abrir-equipo', () => mostrarPestana('equipo'));
window.addEventListener('uneq:abrir-estrategias', () => mostrarPestana(pestana));
window.addEventListener('beforeunload', (ev) => { if (editor && editor.cambios) { ev.preventDefault(); ev.returnValue = ''; } });
// Al cerrar sesión no queda nada de la sesión anterior.
document.getElementById('btn-logout')?.addEventListener('click', () => { editor = null; lista = {}; pestana = 'biblioteca'; });
