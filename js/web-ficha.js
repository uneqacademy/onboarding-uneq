/* ============================================================
   web-ficha.js — «En base a estrategia»: la Copy responde las preguntas de la plantilla y Diseño genera la página
   ============================================================
   Cada ficha queda en webStudio/fichas/{id} = {estrategiaId, estrategiaNombre, respuestas, lista, paginaId, actualizadaEn}.
   Las estrategias son las confirmadas en el Asistente Estratégico (estrategias/activas, solo lectura aquí). */

import { db } from './firebase-config.js';
import { ref, get, push, update, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml } from './util-html.js';
import { PASOS, NOMBRE_PLANTILLA, faltan, fechaLegible, respuestasIniciales, armarPagina } from './web-webinar.js';

const esc = escaparHtml;

let caja = null;     // donde se dibuja
let app = null;      // lo que presta el creador: {hacer, decir, crearPagina, abrirPagina, hayPagina}
let estrategias = {};
let fichas = {};
let actual = null;   // {id, estrategiaId, estrategiaNombre, respuestas, lista, paginaId}
let paso = 0;
let reloj = null;
let pendiente = false;

const nombreDe = (f) => (f.respuestas && f.respuestas.nombre) || f.estrategiaNombre || 'Sin nombre';
const estadoDe = (f) => (f.paginaId && app.hayPagina(f.paginaId) ? '🎨 Página creada' : f.lista ? '✅ Lista para Diseño' : '✍️ En preparación');

async function guardar() {
  clearTimeout(reloj);
  if (!actual || !pendiente) return;
  pendiente = false;
  const { id, ...datos } = actual;
  datos.actualizadaEn = Date.now();
  try {
    await update(ref(db, `webStudio/fichas/${id}`), datos);
    fichas[id] = datos;
    const marca = caja.querySelector('[data-guardado]');
    if (marca) marca.textContent = 'Guardado ✓';
  } catch (err) {
    pendiente = true;
    console.error('Creación de WEB: no se pudo guardar la ficha', err);
    app.decir('No se pudieron guardar las respuestas. Revisa tu conexión.', 'error');
  }
}

function anotar() {
  pendiente = true;
  clearTimeout(reloj);
  reloj = setTimeout(guardar, 900);
  const marca = caja.querySelector('[data-guardado]');
  if (marca) marca.textContent = 'Guardando…';
}

export async function iniciarFicha(contenedor, prestado) {
  caja = contenedor;
  app = prestado;
  caja.addEventListener('click', alPulsar);
  caja.addEventListener('input', alEscribir);
  caja.addEventListener('change', alEscribir);
  window.addEventListener('beforeunload', (ev) => { if (pendiente) ev.preventDefault(); });
  caja.innerHTML = '<p class="wc-vacio">Cargando…</p>';
  const [a, b] = await Promise.all([
    // Si no se pueden leer las estrategias, igual se puede llenar la ficha a mano
    get(ref(db, 'estrategias/activas')).then((x) => x.val() || {}).catch((err) => { console.warn('Creación de WEB: sin estrategias', err); return {}; }),
    get(ref(db, 'webStudio/fichas')).then((x) => x.val() || {})
  ]);
  estrategias = a;
  fichas = b;
  pintar();
}

export async function nuevaFicha(estrategiaId = '') {
  await guardar();
  const estrategia = estrategias[estrategiaId];
  actual = {
    id: push(ref(db, 'webStudio/fichas')).key,
    estrategiaId: estrategia ? estrategiaId : '',
    estrategiaNombre: estrategia ? estrategia.nombre || '' : '',
    respuestas: respuestasIniciales(estrategia),
    lista: false,
    paginaId: ''
  };
  paso = 0;
  pintar();
}

function htmlInicio() {
  const activas = Object.entries(estrategias).filter(([, e]) => e && e.estado !== 'archivada').sort((a, b) => (b[1].confirmadaEn || 0) - (a[1].confirmadaEn || 0));
  const mias = Object.entries(fichas).sort((a, b) => (b[1].actualizadaEn || 0) - (a[1].actualizadaEn || 0));
  return `
    <h3>Página en base a estrategia</h3>
    <p class="wc-vacio">1. La Copy elige la estrategia y responde las preguntas de la plantilla «${NOMBRE_PLANTILLA}». 2. Cuando está lista, Diseño genera la página y le pone fotos, logos y colores.</p>
    <label class="wc-campo"><span>Estrategia del Director Estratégico</span><select data-estrategia>
      <option value="">Sin estrategia (llenar desde cero)</option>
      ${activas.map(([id, e]) => `<option value="${esc(id)}">${esc(e.nombre || id)}</option>`).join('')}
    </select>${activas.length ? '' : '<small>Todavía no hay estrategias confirmadas en el Asistente Estratégico.</small>'}</label>
    <button type="button" class="btn btn--primary" data-fact="empezar">✍️ Responder las preguntas</button>
    <div class="wc-fichas">${mias.map(([id, f]) => `
      <div class="wc-fila">
        <div><strong>${esc(nombreDe(f))}</strong><small>${esc(f.estrategiaNombre || 'Sin estrategia')} · ${estadoDe(f)}</small></div>
        <div class="wc-botones">
          <button type="button" class="btn btn--ghost" data-fact="abrir" data-id="${esc(id)}">Ver respuestas</button>
          ${f.paginaId && app.hayPagina(f.paginaId) ? `<button type="button" class="btn btn--primary" data-fact="pagina" data-id="${esc(id)}">Abrir página</button>`
    : f.lista ? `<button type="button" class="btn btn--primary" data-fact="generar" data-id="${esc(id)}">🎨 Generar página</button>` : ''}
          <button type="button" class="btn btn--ghost" data-fact="borrar" data-id="${esc(id)}">Eliminar</button>
        </div>
      </div>`).join('')}</div>`;
}

function htmlPregunta(q) {
  const valor = esc(actual.respuestas[q.id] || '');
  const nombre = `${esc(q.texto)}${q.obligatorio ? ' *' : ''}`;
  const ayuda = q.ayuda ? `<small>${esc(q.ayuda)}</small>` : '';
  const atributos = `data-resp="${q.id}" placeholder="${esc(q.id === 'fechaTexto' ? fechaLegible(actual.respuestas.fechaHora) || q.ejemplo : q.ejemplo ? `Ej.: ${q.ejemplo}` : '')}"`;
  let control;
  if (q.tipo === 'largo' || q.tipo === 'lineas') control = `<textarea rows="3" maxlength="1200" ${atributos}>${valor}</textarea>`;
  else if (q.tipo === 'opcion') control = `<select data-resp="${q.id}">${q.opciones.map((o) => `<option value="${esc(o)}"${(actual.respuestas[q.id] || '') === o ? ' selected' : ''}>${esc(o || '—')}</option>`).join('')}</select>`;
  else if (q.tipo === 'fechahora') control = `<input type="datetime-local" data-resp="${q.id}" value="${valor}">`;
  else control = `<input type="text" maxlength="200" ${atributos} value="${valor}">`;
  return `<label class="wc-campo"><span>${nombre}</span>${control}${ayuda}</label>`;
}

function htmlPreguntas() {
  const s = PASOS[paso];
  const pendientes = faltan(actual.respuestas);
  const ultimo = paso === PASOS.length - 1;
  return `
    <div class="wc-cabeza"><h3>${esc(nombreDe(actual))}</h3><button type="button" class="btn btn--ghost" data-fact="volver">Volver a la lista</button></div>
    <p class="wc-vacio">${esc(actual.estrategiaNombre ? `Estrategia: ${actual.estrategiaNombre}. Lo que ya estaba definido viene escrito: revísalo.` : 'Sin estrategia.')} <span data-guardado></span></p>
    <div class="wc-pasos">${PASOS.map((x, i) => `<button type="button" data-fact="paso" data-id="${i}" class="${i === paso ? 'is-active' : ''}" title="${esc(x.titulo)}" aria-label="${esc(x.titulo)}">${i + 1}</button>`).join('')}</div>
    <fieldset class="wc-bloque"><legend>${paso + 1} de ${PASOS.length} · ${esc(s.titulo)}</legend>
      ${s.nota ? `<p class="wc-vacio">${esc(s.nota)}</p>` : ''}
      ${s.preguntas.map(htmlPregunta).join('')}
    </fieldset>
    <div class="wc-botones">
      ${paso ? '<button type="button" class="btn btn--ghost" data-fact="atras">← Anterior</button>' : ''}
      ${ultimo ? '' : '<button type="button" class="btn btn--primary" data-fact="siguiente">Siguiente →</button>'}
      ${ultimo && !actual.lista ? '<button type="button" class="btn btn--primary" data-fact="lista">✅ La información está lista</button>' : ''}
      ${actual.lista ? '<button type="button" class="btn btn--primary" data-fact="generar">🎨 Generar página</button>' : ''}
    </div>
    ${ultimo && pendientes.length ? `<p class="wc-vacio">Faltan (*): ${pendientes.map((q) => esc(q.texto)).join(' · ')}</p>` : ''}
    ${actual.lista ? '<p class="wc-vacio">✅ Marcada como lista. Si cambias una respuesta, vuelve a generar la página.</p>' : ''}`;
}

function pintar() {
  caja.innerHTML = actual ? htmlPreguntas() : htmlInicio();
}

function alEscribir(ev) {
  const e = ev.target;
  if (!actual || !e.dataset.resp) return;
  if ((actual.respuestas[e.dataset.resp] || '') === e.value) return;
  actual.respuestas[e.dataset.resp] = e.value;
  anotar();
}

async function generar(id) {
  if (actual) await guardar();
  const f = id ? fichas[id] : actual;
  if (!f) return;
  const pendientes = faltan(f.respuestas);
  if (pendientes.length) return app.decir(`Antes falta responder: ${pendientes.map((q) => q.texto).join(' · ')}`, 'error');
  const clave = id || actual.id;
  const paginaId = app.crearPagina(armarPagina(f.respuestas), `Registro · ${nombreDe(f)}`.slice(0, 80), 'sdv_registro');
  if (!paginaId) return;
  try {
    await update(ref(db, `webStudio/fichas/${clave}`), { paginaId });
    if (fichas[clave]) fichas[clave].paginaId = paginaId;
    if (actual && actual.id === clave) actual.paginaId = paginaId;
  } catch (err) {
    console.warn('Creación de WEB: la ficha no quedó unida a su página', err);
  }
}

async function alPulsar(ev) {
  const b = ev.target.closest('[data-fact]');
  if (!b) return;
  const { fact, id } = b.dataset;
  if (fact === 'empezar') return nuevaFicha(caja.querySelector('[data-estrategia]').value);
  if (fact === 'abrir') {
    const f = fichas[id];
    actual = { id, estrategiaId: f.estrategiaId || '', estrategiaNombre: f.estrategiaNombre || '', respuestas: { ...(f.respuestas || {}) }, lista: !!f.lista, paginaId: f.paginaId || '' };
    paso = 0;
  } else if (fact === 'volver') { await guardar(); actual = null; }
  else if (fact === 'paso') { await guardar(); paso = Number(id); }
  else if (fact === 'atras') { await guardar(); paso -= 1; }
  else if (fact === 'siguiente') { await guardar(); paso += 1; }
  else if (fact === 'lista') {
    const pendientes = faltan(actual.respuestas);
    if (pendientes.length) return app.decir(`Antes falta responder: ${pendientes.map((q) => q.texto).join(' · ')}`, 'error');
    actual.lista = true;
    anotar();
    await guardar();
    app.decir('Lista. Diseño ya puede generar la página.', 'ok');
  } else if (fact === 'generar') return generar(id);
  else if (fact === 'pagina') return app.abrirPagina(fichas[id].paginaId);
  else if (fact === 'borrar') {
    if (!window.confirm(`¿Eliminar las respuestas de «${nombreDe(fichas[id])}»? La página creada, si la hay, no se borra.`)) return;
    return app.hacer('Eliminando…', async () => {
      await remove(ref(db, `webStudio/fichas/${id}`));
      delete fichas[id];
      pintar();
      app.decir('Eliminada.', 'ok');
    });
  }
  pintar();
  caja.scrollIntoView({ block: 'nearest' });
}
