/* ============================================================
   email-marketing.js — «Email Marketing» de la sub app Laboratorio UNEQ (solo UNEQ, no alumnos)
   ============================================================
   Pestañas: Correos (borradores, programados, enviados y su editor), Crear con IA, Contactos, Formularios y Ajustes.
   Campos propios, ficha del contacto y formularios de la web: email-formularios.js.
   Datos en emailMarketing/ (reglas: Director/a y Director Estratégico). La IA y el envío por Amazon SES
   los hace el servidor (repo de funciones, email-marketing.js): aquí se escribe en
   emailMarketing/solicitudes (IA) y emailMarketing/pedidos (prueba, enviar ahora, revisar bajas),
   y el servidor responde en el mismo registro. «Programar» es dejar el correo en estado «programado». */

import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, set, update, push, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { renderCorreo, urlSegura } from './email-plantilla.js';
import { fusionar, valorDe, slug } from './email-contactos.js';
import { crearFormularios } from './email-formularios.js';

const esc = escaparHtml;
const ESTADOS = { borrador: 'Borrador', programado: 'Programado', enviando: 'Enviando', enviado: 'Enviado', cancelado: 'Detenido', error: 'Con error' };
const CAMPOS = ['listaId', 'asunto', 'vistaPrevia', 'titulo', 'cuerpo', 'botonTexto', 'botonUrl'];
const PESTANAS = { correos: 'Correos', crear: 'Crear con IA', contactos: 'Contactos', formularios: 'Formularios', ajustes: 'Ajustes' };

let caja = null;
let escuchas = [];
let datos = {};
let vista = 'correos';
let editando = null;        // id del correo abierto
let sucio = false;          // hay algo escrito sin guardar en la pantalla actual
let aviso = { texto: '', tipo: '' };
let listaVista = '';        // filtro de la pestaña Contactos
let buscado = '';

const lista = (x) => Object.entries(x || {}).filter(([, v]) => v);
const $ = (s) => caja && caja.querySelector(s);
const valor = (s) => ($(s) ? $(s).value.trim() : '');
export const claveCorreo = (v) => String(v || '').trim().toLowerCase().replace(/\./g, ',');
export const correoValido = (v) => /^[^\s@#$[\]/,<>;]+@[^\s@#$[\]/,<>;]+\.[^\s@#$[\]/,<>;]+$/.test(String(v || '')) && String(v).length <= 200;
const fechaLarga = (ms) => (ms ? new Date(ms).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const paraSelector = (ms) => { if (!ms) return ''; const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const activosDe = (listaId) => lista(datos.contactos).filter(([, c]) => c.estado === 'activo' && c.listas && c.listas[listaId]).length;
const nombreLista = (id) => (datos.listas && datos.listas[id] ? datos.listas[id].nombre : '');
const opcionesListas = (elegida, vacia) => `<option value="">${vacia}</option>${lista(datos.listas).map(([id, l]) => `<option value="${esc(id)}"${id === elegida ? ' selected' : ''}>${esc(l.nombre)} (${activosDe(id)})</option>`).join('')}`;
const campo = (etiqueta, control, ayuda) => `<div class="field"><label>${etiqueta}</label>${control}${ayuda ? `<small class="em-ayuda">${ayuda}</small>` : ''}</div>`;
const entrada = (id, v, extra = '') => `<input id="${id}" type="text" value="${esc(v || '')}" ${extra}>`;
const area = (id, v, filas, extra = '') => `<textarea id="${id}" rows="${filas}" ${extra}>${esc(v || '')}</textarea>`;
const boton = (act, texto, clase = 'btn--ghost', extra = '') => `<button type="button" class="btn ${clase}" data-act="${act}" ${extra}>${texto}</button>`;
const panel = (titulo, cuerpo) => `<div class="panel em-panel"><div class="panel__header"><h3>${titulo}</h3></div><div class="panel__body">${cuerpo}</div></div>`;

export function htmlEmail() {
  return `<div class="em" id="em-raiz">
    <div class="em-cabecera"><div class="em-cabecera__marca">Laboratorio UNEQ</div><h2>Email Marketing</h2><p>Correos creados con IA, listos para enviar o programar.</p></div>
    <div class="em-pestanas" role="tablist">${Object.entries(PESTANAS).map(([k, n]) => `<button type="button" role="tab" data-tab="${k}">${n}</button>`).join('')}</div>
    <div id="em-aviso" role="status"></div>
    <div id="em-cuerpo"><p class="em-vacio">Cargando…</p></div>
  </div>`;
}

export function conectarEmail(cont) {
  escuchas.forEach((parar) => parar());
  escuchas = [];
  datos = {};
  editando = null;
  sucio = false;
  aviso = { texto: '', tipo: '' };
  vista = 'correos';
  formularios.reiniciar();
  const raiz = cont.querySelector('#em-raiz');
  caja = raiz;
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  const pendientes = new Set(['config', 'listas', 'contactos', 'correos', 'campos', 'formularios', 'formulariosVistos', 'formulariosEstado', 'pendientes']);
  [...pendientes].forEach((nodo) => {
    escuchas.push(onValue(ref(db, `emailMarketing/${nodo}`), (s) => {
      if (!raiz.isConnected) return;
      datos[nodo] = s.val() || {};
      pendientes.delete(nodo);
      if (!pendientes.size) refrescar();
    }, () => {
      if (raiz.isConnected) raiz.querySelector('#em-cuerpo').innerHTML = '<p class="em-vacio">No se pudo abrir Email Marketing. Es solo para la Dirección y el Director Estratégico (si es tu caso, faltan publicar las reglas de Firebase).</p>';
    }));
  });
}

// Llegaron datos nuevos: no se pisa lo que la persona está escribiendo.
function refrescar() {
  if (!sucio) pintar();
  else if (editando) pintarEstado();
}

function decir(texto, tipo = '') {
  aviso = { texto, tipo };
  const el = $('#em-aviso');
  if (el) el.innerHTML = texto ? `<div class="em-aviso em-aviso--${tipo || 'info'}">${esc(texto)}</div>` : '';
}

function pintar() {
  if (!caja || !caja.isConnected) return;
  caja.querySelectorAll('[data-tab]').forEach((b) => {
    const si = b.dataset.tab === vista;
    b.classList.toggle('is-active', si);
    b.setAttribute('aria-selected', String(si));
  });
  if (editando && !(datos.correos || {})[editando]) editando = null;
  const cuerpo = $('#em-cuerpo');
  if (vista === 'correos') cuerpo.innerHTML = editando ? htmlEditor() : htmlCorreos();
  else if (vista === 'crear') { cuerpo.innerHTML = htmlCrear(); cargarEstrategias(); }
  else if (vista === 'contactos') cuerpo.innerHTML = formularios.hayFicha() ? formularios.htmlFicha() : htmlContactos();
  else if (vista === 'formularios') cuerpo.innerHTML = formularios.html();
  else cuerpo.innerHTML = htmlAjustes();
  sucio = false;
  if (vista === 'correos' && editando) { pintarEstado(); pintarVistaPrevia(); }
}

function irA(nueva, id = null) {
  if (sucio && !window.confirm('Hay cambios sin guardar. ¿Salir igual?')) return false;
  formularios.reiniciar();
  vista = nueva;
  editando = id;
  sucio = false;
  decir('');
  pintar();
  return true;
}

/* ---------------- Correos ---------------- */

const chip = (estado) => `<span class="em-chip em-chip--${esc(estado)}">${ESTADOS[estado] || esc(estado)}</span>`;

function detalleDe(c) {
  const r = c.resultado;
  if (c.estado === 'programado') return `Sale el ${fechaLarga(c.programadoEn)}`;
  if (c.estado === 'enviado') return `${fechaLarga(c.enviadoEn)} · ${r ? `${r.enviados} de ${r.total} enviados${r.fallidos ? `, ${r.fallidos} fallidos` : ''}` : ''}`;
  if (c.estado === 'enviando') return r ? `${r.enviados} de ${r.total} enviados` : 'Preparando el envío…';
  if (c.estado === 'error') return c.error || 'No se pudo enviar.';
  return c.sugeridoEn ? `Fecha sugerida: ${fechaLarga(c.sugeridoEn)}` : 'Sin fecha';
}

function htmlCorreos() {
  const todos = lista(datos.correos).sort(([, a], [, b]) => (b.creadoEn || 0) - (a.creadoEn || 0) || (a.orden || 0) - (b.orden || 0));
  const grupos = [];
  todos.forEach(([id, c]) => {
    const clave = c.secuenciaId || id;
    let g = grupos.find((x) => x.clave === clave);
    if (!g) grupos.push(g = { clave, correos: [] });
    g.correos.push([id, c]);
  });
  const fila = ([id, c]) => `<button type="button" class="em-fila" data-act="abrir" data-id="${esc(id)}">
      <span class="em-fila__texto"><strong>${esc(c.asunto || 'Sin asunto')}</strong><small>${esc(detalleDe(c))}${nombreLista(c.listaId) ? ` · ${esc(nombreLista(c.listaId))}` : ''}</small></span>${chip(c.estado)}</button>`;
  const bloque = (g) => {
    if (g.correos.length === 1) return `<div class="em-grupo">${fila(g.correos[0])}</div>`;
    const borradores = g.correos.filter(([, c]) => c.estado === 'borrador').length;
    return `<div class="em-grupo"><div class="em-grupo__titulo"><span>Secuencia · ${esc(g.correos[0][1].secuenciaNombre || '')}</span>
      ${borradores ? boton('programar-secuencia', `Programar secuencia (${borradores})`, 'btn--primary', `data-id="${esc(g.clave)}"`) : ''}</div>${g.correos.map(fila).join('')}</div>`;
  };
  return `<div class="em-acciones">${boton('nuevo', 'Escribir un correo', 'btn--ghost')}${boton('ir-crear', 'Crear con IA', 'btn--primary')}</div>
    ${grupos.length ? grupos.map(bloque).join('') : '<p class="em-vacio">Todavía no hay correos. Crea el primero con IA o escríbelo tú.</p>'}`;
}

function htmlEditor() {
  const c = datos.correos[editando];
  const fijo = c.estado === 'enviado' || c.estado === 'enviando';
  const x = fijo ? 'disabled' : '';
  return `<div class="em-acciones">${boton('volver', '← Todos los correos')}</div>
    <div id="em-estado"></div>
    <div class="em-editor">
      <div>
        ${panel('Contenido', `
          ${campo('Lista de contactos', `<select id="em-listaId" ${x}>${opcionesListas(c.listaId, 'Elige una lista…')}</select>`)}
          ${campo('Asunto', entrada('em-asunto', c.asunto, `maxlength="200" ${x}`))}
          ${campo('Texto de vista previa', entrada('em-vistaPrevia', c.vistaPrevia, `maxlength="200" ${x}`), 'Se lee junto al asunto en la bandeja de entrada.')}
          ${campo('Título dentro del correo', entrada('em-titulo', c.titulo, `maxlength="200" ${x}`))}
          ${campo('Texto', area('em-cuerpo-texto', c.cuerpo, 14, `maxlength="20000" ${x}`), `{nombre} pone el primer nombre. También: {telefono}${lista(datos.campos).map(([id]) => `, {${esc(id)}}`).join('')}. **palabra** la deja en negrita.`)}
          <div class="field-grid">${campo('Texto del botón', entrada('em-botonTexto', c.botonTexto, `maxlength="60" ${x}`))}${campo('Enlace del botón', entrada('em-botonUrl', c.botonUrl, `maxlength="500" placeholder="https://" ${x}`))}</div>
          <div class="em-acciones">${fijo ? '' : boton('guardar', 'Guardar', 'btn--primary')}${boton('duplicar', 'Duplicar')}${c.estado === 'enviando' ? '' : boton('eliminar', 'Eliminar', 'btn--danger')}</div>`)}
        ${fijo ? '' : panel('Enviar', `
          ${campo('Prueba a este correo', `<input id="em-prueba" type="email" value="${esc(auth.currentUser?.email || '')}">`)}
          <div class="em-acciones">${boton('prueba', 'Enviar prueba')}</div>
          ${campo('Programar para', `<input id="em-cuando" type="datetime-local" value="${paraSelector(c.programadoEn || (c.sugeridoEn > Date.now() ? c.sugeridoEn : 0))}">`, 'Hora de este computador.')}
          <div class="em-acciones">${boton('programar', 'Programar', 'btn--primary')}${c.estado === 'programado' ? boton('desprogramar', 'Quitar programación') : ''}${boton('ahora', 'Enviar ahora', 'btn--accent')}</div>`)}
      </div>
      <div class="em-previa">${panel('Vista previa', `
        <div class="em-bandeja" id="em-bandeja"></div>
        <div class="em-acciones">${boton('ancho', 'Escritorio', 'btn--ghost is-active', 'data-ancho="100%"')}${boton('ancho', 'Teléfono', 'btn--ghost', 'data-ancho="375px"')}</div>
        <iframe id="em-iframe" title="Vista previa del correo" sandbox=""></iframe>`)}</div>
    </div>`;
}

function pintarEstado() {
  const el = $('#em-estado');
  const c = (datos.correos || {})[editando];
  if (el && c) el.innerHTML = `<div class="em-estado">${chip(c.estado)}<span>${esc(detalleDe(c))}</span>${c.estado === 'enviando' ? boton('detener', 'Detener envío', 'btn--danger') : ''}</div>`;
}

function leerEditor() {
  const c = { ...datos.correos[editando] };
  CAMPOS.forEach((k) => { const s = k === 'cuerpo' ? '#em-cuerpo-texto' : `#em-${k}`; if ($(s)) c[k] = valor(s); });
  return c;
}

function pintarVistaPrevia() {
  const marco = $('#em-iframe');
  if (!marco) return;
  const muestra = { telefono: '+56 9 1234 5678', correo: 'camila@correo.com' };
  lista(datos.campos).forEach(([id, c]) => { muestra[id] = c.nombre; });
  const m = renderCorreo({ correo: leerEditor(), config: datos.config, nombre: 'Camila', campos: muestra, enlaceBaja: '#' });
  marco.srcdoc = m.html;
  $('#em-bandeja').innerHTML = `<strong>${esc(m.asunto || 'Sin asunto')}</strong><span>${esc(leerEditor().vistaPrevia || '')}</span>`;
}

async function guardar(extra = {}) {
  const c = leerEditor();
  if (c.botonUrl && !urlSegura(c.botonUrl)) throw new Error('El enlace del botón debe empezar con https://');
  const cambios = { actualizadoEn: Date.now(), ...extra };
  CAMPOS.forEach((k) => { cambios[k] = c[k] || ''; });
  sucio = false;
  await update(ref(db, `emailMarketing/correos/${editando}`), cambios);
}

// Lo que falta para poder enviar (mismas condiciones que revisa el servidor).
function faltaPara(c, conLista) {
  if (!datos.config?.remitenteCorreo || !datos.config?.identificacion) return 'Completa el remitente y la identificación en Ajustes.';
  if (!c.asunto || !c.cuerpo) return 'El correo necesita asunto y texto.';
  if (conLista && !c.listaId) return 'Elige la lista de contactos.';
  if (conLista && !activosDe(c.listaId)) return 'Esa lista no tiene contactos activos.';
  return '';
}

// Deja un pedido al servidor y espera su respuesta.
function pedir(nodo, valores, alResponder) {
  const nuevo = push(ref(db, `emailMarketing/${nodo}`));
  let listo = false;
  let parar = null;
  const fin = (r) => { if (listo) return; listo = true; clearTimeout(reloj); setTimeout(() => parar && parar()); alResponder(r, nuevo.key); };
  const reloj = setTimeout(() => fin({ estado: 'error', mensaje: 'El servidor no respondió. Revisa que las funciones de email estén publicadas.' }), 200000);
  return set(nuevo, { ...valores, estado: 'pendiente', creadoPor: auth.currentUser.uid, creadoEn: serverTimestamp() }).then(() => {
    parar = onValue(ref(db, `emailMarketing/${nodo}/${nuevo.key}`), (s) => {
      const r = s.val();
      if (r && r.estado !== 'pendiente') fin(r);
    });
    escuchas.push(() => { clearTimeout(reloj); parar(); });
  }).catch((e) => { clearTimeout(reloj); throw e; });
}

const respuestaPedido = (r) => decir(r.mensaje || '', r.estado === 'error' ? 'error' : 'ok');

const ACCIONES = {
  'abrir': (b) => irA('correos', b.dataset.id),
  'volver': () => irA('correos'),
  'ir-crear': () => irA('crear'),
  async 'nuevo'() {
    const nuevo = push(ref(db, 'emailMarketing/correos'));
    await set(nuevo, { asunto: '', cuerpo: 'Hola {nombre},\n\n', estado: 'borrador', creadoEn: Date.now() });
    irA('correos', nuevo.key);
  },
  async 'guardar'() { await guardar(); decir('Guardado.', 'ok'); pintar(); },
  async 'duplicar'() {
    const c = datos.correos[editando].estado === 'enviado' ? datos.correos[editando] : leerEditor();
    const copia = { estado: 'borrador', creadoEn: Date.now() };
    CAMPOS.forEach((k) => { copia[k] = c[k] || ''; });
    const nuevo = push(ref(db, 'emailMarketing/correos'));
    await set(nuevo, copia);
    sucio = false;
    irA('correos', nuevo.key);
    decir('Copia creada.', 'ok');
  },
  async 'eliminar'() {
    if (!window.confirm('¿Eliminar este correo?')) return;
    const id = editando;
    sucio = false;
    irA('correos');
    await remove(ref(db, `emailMarketing/correos/${id}`));
  },
  async 'prueba'() {
    const para = valor('#em-prueba').toLowerCase();
    const falta = faltaPara(leerEditor(), false) || (correoValido(para) ? '' : 'Escribe un correo válido para la prueba.');
    if (falta) return decir(falta, 'error');
    const id = editando;
    await guardar();
    decir('Enviando la prueba…');
    await pedir('pedidos', { tipo: 'prueba', correoId: id, para }, respuestaPedido);
  },
  async 'programar'() {
    const c = leerEditor();
    const cuando = new Date(valor('#em-cuando')).getTime();
    const falta = faltaPara(c, true) || (cuando > Date.now() ? '' : 'Elige una fecha y hora que todavía no hayan pasado.');
    if (falta) return decir(falta, 'error');
    await guardar({ estado: 'programado', programadoEn: cuando, error: null });
    decir(`Programado para el ${fechaLarga(cuando)} a ${activosDe(c.listaId)} contactos.`, 'ok');
    pintar();
  },
  async 'desprogramar'() { await guardar({ estado: 'borrador', programadoEn: null }); decir('Quedó como borrador.', 'ok'); pintar(); },
  async 'ahora'() {
    const c = leerEditor();
    const falta = faltaPara(c, true);
    if (falta) return decir(falta, 'error');
    if (!window.confirm(`Se enviará «${c.asunto}» ahora a ${activosDe(c.listaId)} contactos de «${nombreLista(c.listaId)}». No se puede deshacer. ¿Enviar?`)) return;
    const id = editando;
    await guardar();
    decir('Pidiendo el envío…');
    await pedir('pedidos', { tipo: 'ahora', correoId: id }, respuestaPedido);
    pintar();
  },
  async 'detener'() { await set(ref(db, `emailMarketing/detener/${editando}`), true); decir('Deteniendo el envío. Lo ya enviado no se puede recuperar.'); },
  'ancho'(b) {
    caja.querySelectorAll('[data-ancho]').forEach((x) => x.classList.toggle('is-active', x === b));
    $('#em-iframe').style.width = b.dataset.ancho;
  },
  async 'programar-secuencia'(b) {
    const borradores = lista(datos.correos).filter(([, c]) => c.secuenciaId === b.dataset.id && c.estado === 'borrador').sort(([, a], [, z]) => a.sugeridoEn - z.sugeridoEn);
    const mal = borradores.map(([, c]) => faltaPara(c, true) || (c.sugeridoEn > Date.now() ? '' : 'Hay correos con la fecha sugerida ya pasada: ábrelos y prográmalos con otra fecha.')).find(Boolean);
    if (mal) return decir(mal, 'error');
    const resumen = borradores.map(([, c]) => `• ${fechaLarga(c.sugeridoEn)} — ${c.asunto} (${activosDe(c.listaId)} contactos)`).join('\n');
    if (!window.confirm(`Se programarán estos correos:\n\n${resumen}\n\n¿Programar?`)) return;
    const cambios = {};
    borradores.forEach(([id, c]) => { cambios[`${id}/estado`] = 'programado'; cambios[`${id}/programadoEn`] = c.sugeridoEn; });
    await update(ref(db, 'emailMarketing/correos'), cambios);
    decir('Secuencia programada.', 'ok');
  },
  'generar': generar,
  'crear-lista': crearLista,
  'agregar': agregarContacto,
  'importar': importar,
  async 'baja'(b) {
    if (!window.confirm('¿Dar de baja este contacto? No volverá a recibir correos.')) return;
    await set(ref(db, `emailMarketing/contactos/${b.dataset.id}/estado`), 'baja');
  },
  async 'sincronizar'() { decir('Revisando bajas y rebotes en Amazon…'); await pedir('pedidos', { tipo: 'sincronizar' }, respuestaPedido); },
  'guardar-ajustes': guardarAjustes
};

const formularios = crearFormularios({
  esc, campo, entrada, area, boton, panel, opcionesListas, nombreLista, lista, valor, decir, pintar, irA, pedir, respuestaPedido, $,
  datos: () => datos,
  caja: () => caja,
  limpiar: () => { sucio = false; },
  estadoContacto: (c) => ESTADOS_CONTACTO[c.estado] || c.estado
});
const accionDe = (nombre) => ACCIONES[nombre] || formularios.acciones[nombre];

async function alHacerClic(e) {
  const tab = e.target.closest('[data-tab]');
  if (tab) return irA(tab.dataset.tab);
  const b = e.target.closest('[data-act]');
  if (!b || !accionDe(b.dataset.act)) return;
  b.disabled = true;
  try {
    await accionDe(b.dataset.act)(b);
  } catch (err) {
    decir(/permission/i.test(err.message) ? 'No tienes permiso para esta acción (o faltan publicar las reglas de Firebase).' : err.message, 'error');
  } finally {
    b.disabled = false;
  }
}

function alEscribir(e) {
  if (e.target.id === 'em-buscar') { buscado = e.target.value; $('#em-tabla').innerHTML = htmlTabla(); return; }
  if (e.target.id === 'em-prueba' || e.target.id === 'em-cuando' || e.target.id === 'em-filtro' || e.target.readOnly) return;
  sucio = true;
  if (editando) pintarVistaPrevia();
}

async function alCambiar(e) {
  if (e.target.id === 'em-filtro') { listaVista = e.target.value; $('#em-tabla').innerHTML = htmlTabla(); }
  if (e.target.id === 'em-archivo' && e.target.files[0]) { $('#em-csv').value = await e.target.files[0].text(); sucio = true; }
}

/* ---------------- Crear con IA ---------------- */

function htmlCrear() {
  return panel('Pídele los correos a la IA', `
    ${campo('¿Qué quieres lograr?', area('em-objetivo', '', 3, 'maxlength="600" placeholder="Ej.: que se inscriban a la clase en vivo del jueves"'))}
    <div class="field-grid">
      ${campo('Cuántos correos', `<select id="em-cantidad">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option${n === 3 ? ' selected' : ''}>${n}</option>`).join('')}</select>`)}
      ${campo('Fecha clave (opcional)', '<input id="em-fecha" type="date">', 'Evento o cierre: la IA propone las fechas alrededor.')}
      ${campo('Lista de contactos', `<select id="em-lista">${opcionesListas('', 'La elijo después')}</select>`)}
      ${campo('Estrategia activa (opcional)', '<select id="em-estrategia"><option value="">Ninguna</option></select>')}
    </div>
    ${campo('A quién va (opcional)', entrada('em-publico', '', 'maxlength="400"'))}
    ${campo('Oferta o evento (opcional)', area('em-oferta', '', 2, 'maxlength="800"'), 'Precios, fechas y cupos: la IA no inventa los que no escribas.')}
    ${campo('Enlace del botón (opcional)', entrada('em-link', '', 'maxlength="400" placeholder="https://"'))}
    ${campo('Indicaciones (opcional)', area('em-indicaciones', '', 3, 'maxlength="2000"'))}
    <div class="em-acciones">${boton('generar', 'Crear correos', 'btn--primary')}</div>`);
}

async function cargarEstrategias() {
  try {
    const activas = (await get(ref(db, 'estrategias/activas'))).val();
    const sel = $('#em-estrategia');
    if (sel) lista(activas).filter(([, e]) => e.estado === 'activa').forEach(([id, e]) => sel.add(new Option(e.nombre || id, id)));
  } catch (err) { /* sin estrategias: se puede crear igual */ }
}

async function generar(b) {
  const pedido = {
    objetivo: valor('#em-objetivo'), cantidad: Number(valor('#em-cantidad')), fechaClave: valor('#em-fecha'), listaId: valor('#em-lista'),
    estrategiaId: valor('#em-estrategia'), publico: valor('#em-publico'), oferta: valor('#em-oferta'), link: valor('#em-link'), indicaciones: valor('#em-indicaciones')
  };
  if (!pedido.objetivo) return decir('Cuenta qué quieres lograr.', 'error');
  if (pedido.link && !urlSegura(pedido.link)) return decir('El enlace debe empezar con https://', 'error');
  decir('La IA está escribiendo. Puede tardar un minuto…');
  const raiz = caja;
  await new Promise((resolver, fallar) => {
    pedir('solicitudes', { tipo: 'generar', datos: pedido }, (r) => {
      resolver();
      if (!raiz.isConnected) return;
      if (r.estado === 'error') return decir(r.error || r.mensaje, 'error');
      sucio = false;
      vista = 'correos';
      editando = null;
      pintar();
      decir('Listos como borradores. Revísalos antes de enviarlos o programarlos.', 'ok');
    }).catch(fallar);
  });
  b.disabled = false;
}

/* ---------------- Contactos ---------------- */

const ESTADOS_CONTACTO = { activo: 'Activo', baja: 'Se dio de baja', rebote: 'Rebota', queja: 'Marcó spam' };

function htmlTabla() {
  const q = buscado.trim().toLowerCase();
  const filas = lista(datos.contactos)
    .filter(([, c]) => !listaVista || (c.listas && c.listas[listaVista]))
    .filter(([, c]) => !q || `${c.correo} ${c.nombre || ''} ${c.telefono || ''} ${Object.values(c.datos || {}).join(' ')}`.toLowerCase().includes(q));
  if (!filas.length) return '<p class="em-vacio">No hay contactos que mostrar.</p>';
  return `<p class="em-ayuda">${filas.length} contactos${filas.length > 100 ? ' (se muestran 100; usa el buscador)' : ''}</p>${filas.slice(0, 100).map(([id, c]) => `
    <div class="em-contacto"><span class="em-fila__texto"><strong>${esc(c.nombre || c.correo)}</strong><small>${esc(c.correo)}${c.telefono ? ` · ${esc(c.telefono)}` : ''}${c.permiso ? ` · ${esc(c.permiso)}` : ''}</small></span>
    ${c.versiones ? '<span class="em-chip em-chip--programado">Datos distintos</span>' : ''}
    <span class="em-chip em-chip--${esc(c.estado)}">${ESTADOS_CONTACTO[c.estado] || esc(c.estado)}</span>
    ${boton('ficha-abrir', 'Ficha', 'btn--ghost', `data-id="${esc(id)}"`)}
    ${c.estado === 'activo' ? boton('baja', 'Dar de baja', 'btn--ghost', `data-id="${esc(id)}"`) : ''}</div>`).join('')}`;
}

const permiso = () => `
  ${campo('¿De dónde vienen estos contactos?', entrada('em-permiso', '', 'maxlength="150" placeholder="Ej.: inscritos a la clase de octubre"'))}
  <label class="em-casilla"><input type="checkbox" id="em-acepto"> Estas personas aceptaron recibir correos de UNEQ.</label>`;

function htmlContactos() {
  const hay = lista(datos.listas).length;
  return `${panel('Listas', `
      <div class="em-linea">${entrada('em-nueva-lista', '', 'maxlength="80" placeholder="Nombre de la lista nueva"')}${boton('crear-lista', 'Crear lista', 'btn--primary')}</div>
      ${hay ? `<div class="em-listas">${lista(datos.listas).map(([id, l]) => `<span class="em-chip">${esc(l.nombre)} · ${activosDe(id)} activos</span>`).join('')}</div>` : ''}`)}
    ${hay ? panel('Agregar contactos', `
      ${campo('A la lista', `<select id="em-destino">${opcionesListas(listaVista, 'Elige una lista…')}</select>`)}
      ${permiso()}
      <div class="field-grid">${campo('Correo (uno)', '<input id="em-uno" type="email">')}${campo('Nombre', entrada('em-uno-nombre', '', 'maxlength="80"'))}${campo('Teléfono (opcional)', '<input id="em-uno-telefono" type="tel" maxlength="40">')}</div>
      <div class="em-acciones">${boton('agregar', 'Agregar')}</div>
      ${campo('O importa muchos: archivo CSV', '<input id="em-archivo" type="file" accept=".csv,.txt,text/csv,text/plain">')}
      ${campo('…o pégalos aquí (una persona por línea)', area('em-csv', '', 5, 'placeholder="correo, nombre"'), 'Con una primera fila de títulos puedes cargar también Teléfono y tus campos.')}
      <div class="em-acciones">${boton('importar', 'Importar', 'btn--primary')}</div>`) : '<p class="em-vacio">Crea una lista para empezar a agregar contactos.</p>'}
    ${panel('Contactos', `
      <div class="em-linea"><input id="em-buscar" type="search" placeholder="Buscar" value="${esc(buscado)}"><select id="em-filtro">${opcionesListas(listaVista, 'Todas las listas')}</select>${boton('sincronizar', 'Revisar bajas y rebotes')}</div>
      <div id="em-tabla">${htmlTabla()}</div>`)}
    ${formularios.htmlCampos()}`;
}

async function crearLista() {
  const nombre = valor('#em-nueva-lista');
  if (!nombre) return decir('Escribe el nombre de la lista.', 'error');
  sucio = false;
  const nueva = push(ref(db, 'emailMarketing/listas'));
  listaVista = nueva.key;
  await set(nueva, { nombre, creadoEn: Date.now() });
  decir('Lista creada.', 'ok');
}

// Separa una línea de CSV (coma, punto y coma o tabulación) respetando comillas.
function celdas(linea, separador) {
  const salida = [''];
  let comillas = false;
  for (const ch of linea) {
    if (ch === '"') comillas = !comillas;
    else if (ch === separador && !comillas) salida.push('');
    else salida[salida.length - 1] += ch;
  }
  return salida.map((c) => c.trim());
}

export function leerCsv(texto, campos) {
  const lineas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lineas.length) return { personas: [], descartadas: 0 };
  const sep = [';', '\t', ','].find((s) => lineas[0].includes(s)) || ',';
  const primera = celdas(lineas[0], sep).map((c) => c.toLowerCase());
  const conTitulos = !primera.some(correoValido);
  const colNombre = conTitulos ? primera.findIndex((c) => /^(nombre|first ?name|name)/.test(c)) : -1;
  const colApellido = conTitulos ? primera.findIndex((c) => /^(apellido|last ?name)/.test(c)) : -1;
  // Columnas que corresponden a Teléfono o a un campo propio, según su título.
  const extras = !conTitulos ? [] : celdas(lineas[0], sep).map((titulo, i) => {
    const t = slug(titulo);
    if (/^(telefono|telefone|phone|celular|whats_?app)/.test(t)) return [i, 'telefono'];
    const propio = Object.entries(campos || {}).find(([id, c]) => c && (id === t || slug(c.nombre) === t));
    return propio ? [i, propio[0]] : null;
  }).filter(Boolean);
  const personas = [];
  let descartadas = 0;
  lineas.slice(conTitulos ? 1 : 0).forEach((l) => {
    const c = celdas(l, sep);
    const correo = (c.find((x) => correoValido(x)) || '').toLowerCase();
    if (!correo) { descartadas++; return; }
    const nombre = colNombre >= 0 ? [c[colNombre], colApellido >= 0 ? c[colApellido] : ''].filter(Boolean).join(' ') : conTitulos ? '' : (c.find((x) => x && !correoValido(x)) || '');
    const valores = { nombre };
    extras.forEach(([i, id]) => { if (c[i]) valores[id] = c[i]; });
    personas.push({ correo, valores });
  });
  return { personas, descartadas };
}

// Un contacto que ya existe conserva su estado (una baja nunca se reactiva) y sus datos: lo distinto se
// guarda como otra versión.
async function sumarContactos(personas) {
  const destino = valor('#em-destino');
  const origen = valor('#em-permiso');
  if (!destino) throw new Error('Elige a qué lista agregarlos.');
  if (!origen || !$('#em-acepto').checked) throw new Error('Indica de dónde vienen y confirma que aceptaron recibir correos.');
  const juntos = new Map();
  personas.forEach((p) => {
    const clave = claveCorreo(p.correo);
    const antes = juntos.get(clave) || (datos.contactos || {})[clave] || null;
    juntos.set(clave, fusionar(antes, p.valores, { correo: p.correo, listaId: destino, origen, en: Date.now() }));
  });
  let nuevos = 0;
  const cambios = [];
  juntos.forEach((c, clave) => {
    const antes = (datos.contactos || {})[clave];
    if (!antes) { nuevos++; cambios.push([clave, c]); return; }
    cambios.push([`${clave}/listas/${destino}`, true]);
    ['nombre', 'telefono'].forEach((k) => { if (c[k] && c[k] !== antes[k]) cambios.push([`${clave}/${k}`, c[k]]); });
    Object.keys(c.datos || {}).forEach((k) => { if (c.datos[k] !== valorDe(antes, k)) cambios.push([`${clave}/datos/${k}`, c.datos[k]]); });
    Object.keys(c.versiones || {}).forEach((k) => { if (!(antes.versiones || {})[k]) cambios.push([`${clave}/versiones/${k}`, c.versiones[k]]); });
  });
  listaVista = destino;
  sucio = false;
  for (let i = 0; i < cambios.length; i += 500) await update(ref(db, 'emailMarketing/contactos'), Object.fromEntries(cambios.slice(i, i + 500)));
  return { nuevos, total: juntos.size };
}

async function agregarContacto() {
  const correo = valor('#em-uno').toLowerCase();
  if (!correoValido(correo)) return decir('Ese correo no es válido.', 'error');
  const { nuevos } = await sumarContactos([{ correo, valores: { nombre: valor('#em-uno-nombre'), telefono: valor('#em-uno-telefono') } }]);
  pintar();
  decir(nuevos ? 'Contacto agregado.' : 'Ya existía: quedó en la lista y no se pisó ningún dato.', 'ok');
}

async function importar() {
  const { personas, descartadas } = leerCsv($('#em-csv').value, datos.campos);
  if (!personas.length) return decir('No encontré correos válidos para importar.', 'error');
  const { nuevos, total } = await sumarContactos(personas);
  pintar();
  decir(`Importados ${total}: ${nuevos} nuevos y ${total - nuevos} que ya existían.${descartadas ? ` ${descartadas} líneas sin correo válido.` : ''}`, 'ok');
}

/* ---------------- Ajustes ---------------- */

function htmlAjustes() {
  const c = datos.config || {};
  return panel('Remitente y envío', `
    <div class="field-grid">
      ${campo('Nombre del remitente', entrada('em-remitenteNombre', c.remitenteNombre, 'maxlength="80" placeholder="UNEQ"'))}
      ${campo('Correo remitente', `<input id="em-remitenteCorreo" type="email" value="${esc(c.remitenteCorreo || '')}" placeholder="hola@news.somosuneq.com">`, 'Debe ser de un dominio verificado en Amazon SES.')}
      ${campo('Las respuestas llegan a (opcional)', `<input id="em-responderA" type="email" value="${esc(c.responderA || '')}">`)}
      ${campo('Región de Amazon', entrada('em-region', c.region || 'us-east-2', 'maxlength="20"'))}
      ${campo('Correos por segundo', `<input id="em-porSegundo" type="number" min="1" max="100" value="${Number(c.porSegundo) || 5}">`, 'Usa como máximo el límite que muestra Amazon SES. En pruebas: 1.')}
    </div>
    ${campo('Identificación al pie de cada correo', area('em-identificacion', c.identificacion, 3, 'maxlength="400" placeholder="Nombre de la empresa, dirección y país"'), 'Es obligatoria. El enlace para darse de baja se agrega solo.')}
    <div class="em-acciones">${boton('guardar-ajustes', 'Guardar ajustes', 'btn--primary')}</div>`);
}

async function guardarAjustes() {
  const c = {
    remitenteNombre: valor('#em-remitenteNombre'), remitenteCorreo: valor('#em-remitenteCorreo').toLowerCase(), responderA: valor('#em-responderA').toLowerCase(),
    region: valor('#em-region') || 'us-east-2', porSegundo: Math.max(1, Math.min(100, Number(valor('#em-porSegundo')) || 5)), identificacion: valor('#em-identificacion')
  };
  if (c.remitenteCorreo && !correoValido(c.remitenteCorreo)) return decir('El correo remitente no es válido.', 'error');
  if (c.responderA && !correoValido(c.responderA)) return decir('El correo de respuestas no es válido.', 'error');
  sucio = false;
  await set(ref(db, 'emailMarketing/config'), c);
  decir('Ajustes guardados.', 'ok');
}
