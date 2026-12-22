/* ============================================================
   email-marketing.js — «Email Marketing» de la sub app Laboratorio UNEQ (solo UNEQ, no alumnos)
   ============================================================
   Menú de la sección (una fila bajo el encabezado): Dashboard, Campañas (con «Crea con IA»), Contactos (Todos, Listas y
   Segmentos), Automatizaciones (Correos automáticos: email-automatizaciones.js; y Formularios) y Ajustes.
   Dashboard: email-dashboard.js. Contactos, listas, segmentos y campañas: email-tablas.js (filtros: email-filtro-ui.js y
   email-segmentos.js; cifras: email-estadisticas.js). Campos, ficha del contacto y formularios: email-formularios.js.
   Datos en emailMarketing/ (reglas: Director/a y Director Estratégico). La IA y el envío por Amazon SES
   los hace el servidor (repo de funciones, email-marketing.js): aquí se escribe en
   emailMarketing/solicitudes (IA) y emailMarketing/pedidos (prueba, enviar ahora, revisar bajas),
   y el servidor responde en el mismo registro. «Programar» es dejar el correo en estado «programado». */

import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, set, update, push, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { renderCorreo, urlSegura } from './email-plantilla.js';
import { crearEditor, resumenDe } from './email-editor.js';
import { revisarCorreo } from './email-revision.js';
import { conBase } from './email-contactos.js';
import { crearTablas, ESTADOS_CONTACTO } from './email-tablas.js';
import { crearFormularios } from './email-formularios.js';
import { crearDashboard } from './email-dashboard.js';
import { crearAutomaticos } from './email-automatizaciones.js';

const esc = escaparHtml;
const ESTADOS = { borrador: 'Borrador', programado: 'Programado', enviando: 'Enviando', enviado: 'Enviado', cancelado: 'Detenido', error: 'Con error', automatico: 'Automático' };
const CAMPOS = ['listaId', 'asunto', 'vistaPrevia', 'titulo', 'cuerpo', 'botonTexto', 'botonUrl'];
const DEL_FORMULARIO = ['listaId', 'asunto', 'vistaPrevia'];   // lo demás sale de los bloques
const icono = (trazos) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${trazos}</svg>`;
// Menú de la sección: nombre, nombre corto (pantallas angostas) e ícono.
const PESTANAS = {
  dashboard: ['Dashboard', 'Dashboard', icono('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>')],
  campanas: ['Campañas', 'Campañas', icono('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>')],
  contactos: ['Contactos', 'Contactos', icono('<path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>')],
  automatizaciones: ['Automatizaciones', 'Automat.', icono('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>')],
  ajustes: ['Ajustes', 'Ajustes', icono('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>')]
};
// Lo que muestra cada sección al abrirla, y los nombres antiguos de pantallas que otras partes todavía usan.
const SUB_INICIAL = { contactos: 'todos', campanas: 'lista', automatizaciones: 'automaticos' };
const LEGADO = { listas: ['contactos', 'listas'], formularios: ['automatizaciones', 'formularios'], crear: ['campanas', 'crear'] };

let caja = null;
let escuchas = [];
let datos = {};
let vista = 'dashboard';
let sub = '';               // subsección de la pestaña (Todos/Listas/Segmentos, Mis campañas/Crea con IA, Formularios…)
let editando = null;        // id del correo abierto
let sucio = false;          // hay algo escrito sin guardar en la pantalla actual
let anchoPrevia = 640;      // vista previa: 640 escritorio, 375 teléfono
let verPrevia = false;      // en el teléfono: se ve la vista previa en vez de la edición
let aviso = { texto: '', tipo: '' };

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
    <nav class="em-menu" role="tablist" aria-label="Email Marketing">${Object.entries(PESTANAS).map(([k, [largo, corto, ico]]) => `<button type="button" role="tab" data-tab="${k}">${ico}<span class="em-menu__t"><span class="em-menu__largo">${largo}</span><span class="em-menu__corto">${corto}</span></span></button>`).join('')}</nav>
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
  vista = 'dashboard';
  sub = '';
  formularios.reiniciar();
  tablas.reiniciar();
  dashboard.reiniciar();
  automaticos.reiniciar();
  tablas.verCampanas('enviadas');
  const raiz = cont.querySelector('#em-raiz');
  caja = raiz;
  editor.olvidar();
  editor.conectar(raiz);
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  const pendientes = new Set(['config', 'listas', 'contactos', 'correos', 'campos', 'segmentos', 'formularios', 'formulariosVistos', 'formulariosEstado', 'pendientes', 'metricas', 'estadoSeguimiento', 'automatizaciones', 'autoEstado']);
  [...pendientes].forEach((nodo) => {
    escuchas.push(onValue(ref(db, `emailMarketing/${nodo}`), (s) => {
      if (!raiz.isConnected) return;
      datos[nodo] = nodo === 'campos' ? conBase(s.val()) : s.val() || {};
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
    const si = b.dataset.tab === vista;   // (los nombres antiguos ya se tradujeron en irA)
    b.classList.toggle('is-active', si);
    b.setAttribute('aria-selected', String(si));
  });
  if (editando && !(datos.correos || {})[editando]) editando = null;
  const cuerpo = $('#em-cuerpo');
  const conFicha = vista === 'contactos' && formularios.hayFicha();
  if (conFicha) cuerpo.innerHTML = formularios.htmlFicha();
  else if (vista === 'dashboard') cuerpo.innerHTML = dashboard.html();
  else if (vista === 'contactos') cuerpo.innerHTML = tablas.htmlContactos();
  else if (vista === 'campanas' && editando) { prepararEditor(); cuerpo.innerHTML = htmlEditor(); }
  else if (vista === 'campanas' && sub === 'crear') { cuerpo.innerHTML = `${menuCampanas()}${htmlCrear()}`; cargarEstrategias(); }
  else if (vista === 'campanas') cuerpo.innerHTML = `${menuCampanas()}${tablas.htmlCampanas()}`;
  else if (vista === 'automatizaciones') { cuerpo.innerHTML = htmlAutomatizaciones(); automaticos.alPintar(); }
  else cuerpo.innerHTML = htmlAjustes();
  sucio = false;
  if (vista === 'campanas' && editando) { pintarEstado(); pintarVistaPrevia(); }
  else verPrevia = false;
}

const sePuedeSalir = () => {
  if (sucio && !window.confirm('Hay cambios sin guardar. ¿Salir igual?')) return false;
  sucio = false;
  return true;
};

function irA(nueva, id = null, subNueva = null) {
  if (!sePuedeSalir()) return false;
  if (LEGADO[nueva]) [nueva, subNueva] = LEGADO[nueva];
  formularios.reiniciar();
  tablas.reiniciar();
  dashboard.reiniciar();
  automaticos.reiniciar();
  vista = nueva;
  sub = subNueva || SUB_INICIAL[nueva] || '';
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
  if (c.estado === 'automatico') return `Se envía solo: ${(datos.automatizaciones || {})[c.automatizacionId]?.activo ? 'su automatización está activa' : 'su automatización está pausada'}.`;
  if (c.estado === 'programado') return `Sale el ${fechaLarga(c.programadoEn)}`;
  if (c.estado === 'enviado') return `${fechaLarga(c.enviadoEn)} · ${r ? `${r.enviados} de ${r.total} enviados${r.fallidos ? `, ${r.fallidos} fallidos` : ''}` : ''}`;
  if (c.estado === 'enviando') return r ? `${r.enviados} de ${r.total} enviados` : 'Preparando el envío…';
  if (c.estado === 'error') return c.error || 'No se pudo enviar.';
  return c.sugeridoEn ? `Fecha sugerida: ${fechaLarga(c.sugeridoEn)}` : 'Sin fecha';
}

const enviadoYa = (c) => c.estado === 'enviado' || c.estado === 'enviando';

// Carga los bloques del correo abierto (uno ya enviado se ve como salió, sin el encabezado predeterminado de ahora).
function prepararEditor() {
  const c = datos.correos[editando];
  editor.abrir(editando, c, enviadoYa(c) ? {} : datos.config);
}

function htmlEditor() {
  const c = datos.correos[editando];
  const fijo = enviadoYa(c);
  const auto = c.estado === 'automatico';
  const x = fijo ? 'disabled' : '';
  const pestana = (ver, nombre) => `<button type="button" class="${verPrevia === ver ? 'is-active' : ''}" data-act="ver-previa" data-id="${ver ? 1 : ''}">${nombre}</button>`;
  return `<div class="em-acciones">${auto ? boton('volver-auto', '← Volver a la automatización', 'btn--ghost', `data-id="${esc(c.automatizacionId || '')}"`) : boton('volver', '← Todos los correos')}</div>
    <div id="em-estado"></div>
    <div class="em-sub em-solo-movil">${pestana(false, 'Editar')}${pestana(true, 'Vista previa')}</div>
    <div class="em-editor${verPrevia ? ' ver-previa' : ''}">
      <div class="em-edicion">
        ${panel('Datos del correo', `
          ${auto ? '' : campo('Lista de contactos', `<select id="em-listaId" ${x}>${opcionesListas(c.listaId, 'Elige una lista…')}</select>`)}
          ${campo('Asunto', entrada('em-asunto', c.asunto, `maxlength="200" ${x}`))}
          ${campo('Texto de vista previa', entrada('em-vistaPrevia', c.vistaPrevia, `maxlength="200" ${x}`), 'Se lee junto al asunto en la bandeja de entrada.')}`)}
        ${fijo ? '' : panel('Contenido', editor.html())}
        ${fijo ? '' : '<div id="em-revision"></div>'}
        <div class="em-acciones">${fijo ? '' : boton('guardar', 'Guardar', 'btn--primary')}${auto ? '' : boton('duplicar', 'Duplicar')}${auto || c.estado === 'enviando' ? '' : boton('eliminar', 'Eliminar', 'btn--danger')}</div>
        ${fijo ? '' : panel(auto ? 'Probar' : 'Enviar', `
          ${campo('Prueba a este correo', `<input id="em-prueba" type="email" value="${esc(auth.currentUser?.email || '')}">`)}
          <div class="em-acciones">${boton('prueba', 'Enviar prueba')}</div>
          ${auto ? '' : `${campo('Programar para', `<input id="em-cuando" type="datetime-local" value="${paraSelector(c.programadoEn || (c.sugeridoEn > Date.now() ? c.sugeridoEn : 0))}">`, 'Hora de este computador.')}
          <div class="em-acciones">${boton('programar', 'Programar', 'btn--primary')}${c.estado === 'programado' ? boton('desprogramar', 'Quitar programación') : ''}${boton('ahora', 'Enviar ahora', 'btn--accent')}</div>`}`)}
      </div>
      <div class="em-previa">${panel('Vista previa', `
        <div class="em-bandeja" id="em-bandeja"></div>
        <div class="em-acciones">${boton('ancho', 'Escritorio', anchoPrevia === 640 ? 'btn--ghost is-active' : 'btn--ghost', 'data-ancho="640"')}${boton('ancho', 'Teléfono', anchoPrevia === 375 ? 'btn--ghost is-active' : 'btn--ghost', 'data-ancho="375"')}</div>
        <div class="em-marco" id="em-marco"><iframe id="em-iframe" title="Vista previa del correo" sandbox="allow-same-origin"></iframe></div>`)}</div>
    </div>`;
}

function pintarEstado() {
  const el = $('#em-estado');
  const c = (datos.correos || {})[editando];
  if (el && c) el.innerHTML = `<div class="em-estado">${chip(c.estado)}<span>${esc(detalleDe(c))}</span>${c.estado === 'enviando' ? boton('detener', 'Detener envío', 'btn--danger') : ''}</div>`;
}

function leerEditor() {
  const c = { ...datos.correos[editando] };
  DEL_FORMULARIO.forEach((k) => { if ($(`#em-${k}`)) c[k] = valor(`#em-${k}`); });
  if (enviadoYa(c)) return c;
  const bloques = editor.bloques();
  return { ...c, bloques, ...resumenDe(bloques) };
}

function pintarVistaPrevia() {
  const marco = $('#em-iframe');
  if (!marco) return;
  const muestra = { apellido: 'Pérez', telefono: '+56 9 1234 5678', correo: 'camila@correo.com' };
  lista(datos.campos).forEach(([id, c]) => { muestra[id] = c.nombre; });
  const c = leerEditor();
  const fijo = enviadoYa(c);
  const m = renderCorreo({ correo: c, config: fijo ? { ...datos.config, encabezado: null } : datos.config, nombre: 'Camila', campos: muestra, enlaceBaja: '#' });
  const pagina = m.html.replace('<head>', '<head><base target="_blank">');
  // Cambiar solo el contenido mantiene el lugar donde se estaba mirando.
  const doc = marco.contentDocument;
  if (marco.dataset.listo && doc && doc.body) doc.body.innerHTML = new DOMParser().parseFromString(pagina, 'text/html').body.innerHTML;
  else { marco.srcdoc = pagina; marco.addEventListener('load', () => { marco.dataset.listo = '1'; }, { once: true }); }
  $('#em-bandeja').innerHTML = `<strong>${esc(m.asunto || 'Sin asunto')}</strong><span>${esc(c.vistaPrevia || '')}</span>`;
  ajustarPrevia();
  const rev = $('#em-revision');
  if (rev) {
    const { avisos, kb } = revisarCorreo({ asunto: c.asunto, bloques: c.bloques, html: m.html });
    rev.innerHTML = avisos.length
      ? `<div class="em-aviso em-aviso--ojo"><strong>Revisa antes de enviar (pesa ${kb} KB):</strong><ul>${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>`
      : `<div class="em-aviso em-aviso--ok">Sin observaciones. El correo pesa ${kb} KB.</div>`;
  }
}

// La vista previa se dibuja al ancho real (escritorio o teléfono) y se reduce para que quepa.
function ajustarPrevia() {
  const caja2 = $('#em-marco');
  const marco = $('#em-iframe');
  if (!caja2 || !marco || !caja2.clientWidth) return;
  const escala = Math.min(1, caja2.clientWidth / anchoPrevia);
  marco.style.width = `${anchoPrevia}px`;
  marco.style.height = `${Math.round(620 / escala)}px`;
  marco.style.transform = `scale(${escala})`;
  marco.style.left = `${Math.max(0, (caja2.clientWidth - anchoPrevia * escala) / 2)}px`;
}
window.addEventListener('resize', ajustarPrevia);

async function guardar(extra = {}) {
  const c = leerEditor();
  const mal = (c.bloques || []).find((b) => b.enlace && !urlSegura(b.enlace));
  if (mal) throw new Error(`El enlace «${mal.enlace}» debe empezar con https://`);
  const cambios = { actualizadoEn: Date.now(), ...extra };
  CAMPOS.forEach((k) => { cambios[k] = c[k] || ''; });
  cambios.bloques = c.bloques;
  sucio = false;
  await update(ref(db, `emailMarketing/correos/${editando}`), cambios);
}

// Lo que falta para poder enviar (mismas condiciones que revisa el servidor).
function faltaPara(c, conLista) {
  if (!datos.config?.remitenteCorreo || !datos.config?.identificacion) return 'Completa el remitente y la identificación en Ajustes.';
  if (!c.asunto || !c.cuerpo) return 'El correo necesita asunto y al menos un bloque de texto.';
  if ((c.bloques && Object.values(c.bloques) || []).some((b) => b.tipo === 'boton' && !urlSegura(b.enlace))) return 'Hay un botón sin enlace (debe empezar con https://). Complétalo o elimínalo.';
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
  'abrir': (b) => irA('campanas', b.dataset.id),
  'volver': () => irA('campanas'),
  'volver-auto'(b) { if (irA('automatizaciones', null, 'automaticos')) automaticos.abrir(b.dataset.id); },
  async 'nuevo'() {
    const nuevo = push(ref(db, 'emailMarketing/correos'));
    await set(nuevo, { asunto: '', cuerpo: 'Hola {nombre},\n\n', estado: 'borrador', creadoEn: Date.now() });
    irA('campanas', nuevo.key);
  },
  async 'guardar'() { await guardar(); decir('Guardado.', 'ok'); pintar(); },
  async 'duplicar'() {
    await duplicarCampana(datos.correos[editando].estado === 'enviado' ? datos.correos[editando] : leerEditor());
  },
  async 'duplicar-correo'(b) {
    const c = datos.correos[b.dataset.id];
    if (c) await duplicarCampana(c);
  },
  async 'eliminar'() {
    if (!window.confirm('¿Eliminar este correo?')) return;
    const id = editando;
    sucio = false;
    irA('campanas');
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
    anchoPrevia = Number(b.dataset.ancho);
    ajustarPrevia();
  },
  'ver-previa'(b) {
    verPrevia = !!b.dataset.id;
    caja.querySelectorAll('[data-act="ver-previa"]').forEach((x) => x.classList.toggle('is-active', x === b));
    $('.em-editor').classList.toggle('ver-previa', verPrevia);
    ajustarPrevia();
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
  async 'baja'(b) {
    if (!window.confirm('¿Dar de baja este contacto? No volverá a recibir correos.')) return;
    await update(ref(db, `emailMarketing/contactos/${b.dataset.id}`), { estado: 'baja', estadoEn: Date.now() });
  },
  async 'sincronizar'() { decir('Revisando bajas y rebotes en Amazon…'); await pedir('pedidos', { tipo: 'sincronizar' }, respuestaPedido); },
  'guardar-ajustes': guardarAjustes
};

// El contenido de un correo, para copiarlo (sin su estado, sus fechas ni sus resultados).
function copiaDeCorreo(c) {
  const copia = { creadoEn: Date.now() };
  CAMPOS.forEach((k) => { copia[k] = c[k] || ''; });
  if (c.bloques) copia.bloques = Object.values(c.bloques);
  return copia;
}

// La copia de una campaña queda como borrador y se abre para editarla.
async function duplicarCampana(c) {
  const nuevo = push(ref(db, 'emailMarketing/correos'));
  await set(nuevo, { ...copiaDeCorreo(c), estado: 'borrador' });
  sucio = false;
  irA('campanas', nuevo.key);
  decir('Copia creada como borrador. Revísala antes de enviarla.', 'ok');
}

const comunes = {
  esc, campo, entrada, area, boton, panel, opcionesListas, nombreLista, lista, valor, decir, pintar, irA, sePuedeSalir, pedir, respuestaPedido, $,
  claveCorreo, correoValido, chip, detalleDe, faltaPara, copiaDeCorreo,
  sub: () => sub,
  vista: () => vista,
  ensuciar: () => { sucio = true; },
  datos: () => datos,
  caja: () => caja,
  limpiar: () => { sucio = false; },
  estadoContacto: (c) => ESTADOS_CONTACTO[c.estado] || c.estado
};
const formularios = crearFormularios(comunes);
const tablas = crearTablas(comunes);
const dashboard = crearDashboard(comunes);
const editor = crearEditor(comunes, () => pintarVistaPrevia());
const automaticos = crearAutomaticos(comunes);
// En Automatizaciones, los filtros son los de la automatización (no los de Contactos).
const accionDe = (nombre) => (vista === 'automatizaciones' && automaticos.acciones[nombre]) || ACCIONES[nombre] || formularios.acciones[nombre] || tablas.acciones[nombre] || dashboard.acciones[nombre] || editor.acciones[nombre];

async function alHacerClic(e) {
  const tab = e.target.closest('[data-tab]');
  if (tab) return irA(tab.dataset.tab);
  if (e.target.closest('input, select, textarea')) return;   // las casillas y listas de una fila no abren la fila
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
  if (editor.alEscribir(e.target) || e.target.dataset.subir) return;
  if (vista === 'automatizaciones' && automaticos.alEscribir(e.target)) return;
  if (tablas.alEscribir(e.target)) return;
  if (e.target.id === 'em-prueba' || e.target.id === 'em-cuando' || e.target.readOnly) return;
  sucio = true;
  if (editando) pintarVistaPrevia();
}

async function alCambiar(e) {
  if (editor.alCambiar(e.target)) return;
  if (vista === 'automatizaciones' && automaticos.alCambiar(e.target)) return;
  if (tablas.alCambiar(e.target)) return;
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
      vista = 'campanas';
      sub = 'lista';
      editando = null;
      tablas.verCampanas('borradores');
      pintar();
      decir('Listos como borradores. Revísalos antes de enviarlos o programarlos.', 'ok');
    }).catch(fallar);
  });
  b.disabled = false;
}

/* ---------------- Automatizaciones ---------------- */

const SUBS_AUTO = [['automaticos', 'Correos automáticos'], ['formularios', 'Formularios']];

function htmlAutomatizaciones() {
  const menu = `<div class="em-sub">${SUBS_AUTO.map(([k, n]) => `<button type="button" class="${k === sub ? 'is-active' : ''}" data-act="sub" data-id="${k}">${n}</button>`).join('')}</div>`;
  if (sub === 'formularios') return `${menu}${formularios.html()}`;
  return `${menu}${automaticos.html()}`;
}

// Submenú de Campañas: sus campañas y el asistente de IA.
const menuCampanas = () => `<div class="em-sub"><button type="button" class="${sub === 'crear' ? '' : 'is-active'}" data-act="sub" data-id="lista">Mis campañas</button><button type="button" class="${sub === 'crear' ? 'is-active' : ''}" data-act="sub" data-id="crear">✨ Crea con IA</button></div>`;

/* ---------------- Ajustes ---------------- */

function htmlAjustes() {
  const c = datos.config || {};
  return `${panel('Remitente y envío', `
    <div class="field-grid">
      ${campo('Nombre del remitente', entrada('em-remitenteNombre', c.remitenteNombre, 'maxlength="80" placeholder="UNEQ"'))}
      ${campo('Correo remitente', `<input id="em-remitenteCorreo" type="email" value="${esc(c.remitenteCorreo || '')}" placeholder="hola@news.somosuneq.com">`, 'Debe ser de un dominio verificado en Amazon SES.')}
      ${campo('Las respuestas llegan a (opcional)', `<input id="em-responderA" type="email" value="${esc(c.responderA || '')}">`)}
      ${campo('Región de Amazon', entrada('em-region', c.region || 'us-east-2', 'maxlength="20"'))}
      ${campo('Correos por segundo', `<input id="em-porSegundo" type="number" min="1" max="100" value="${Number(c.porSegundo) || 5}">`, 'Usa como máximo el límite que muestra Amazon SES. En pruebas: 1.')}
    </div>
    ${campo('Identificación al pie de cada correo', area('em-identificacion', c.identificacion, 3, 'maxlength="400" placeholder="Nombre de la empresa, dirección y país"'), 'Es obligatoria. El enlace para darse de baja se agrega solo.')}
    <h4 class="em-subtitulo">Aperturas y clics</h4>
    <div class="field-grid">
      ${campo('Conjunto de configuración de Amazon', entrada('em-conjunto', c.conjunto, 'maxlength="64" placeholder="uneq-seguimiento"'))}
      ${campo('Dirección (URL) de la cola de Amazon', entrada('em-cola', c.cola, 'maxlength="200" placeholder="https://sqs.us-east-2.amazonaws.com/…"'), 'Déjalos vacíos mientras no estén creados en Amazon.')}
    </div>
    <div class="em-acciones">${boton('guardar-ajustes', 'Guardar ajustes', 'btn--primary')}</div>`)}
    ${formularios.htmlCampos()}`;
}

async function guardarAjustes() {
  const c = {
    remitenteNombre: valor('#em-remitenteNombre'), remitenteCorreo: valor('#em-remitenteCorreo').toLowerCase(), responderA: valor('#em-responderA').toLowerCase(),
    conjunto: valor('#em-conjunto'), cola: valor('#em-cola'),
    region: valor('#em-region') || 'us-east-2', porSegundo: Math.max(1, Math.min(100, Number(valor('#em-porSegundo')) || 5)), identificacion: valor('#em-identificacion')
  };
  if (c.remitenteCorreo && !correoValido(c.remitenteCorreo)) return decir('El correo remitente no es válido.', 'error');
  if (c.responderA && !correoValido(c.responderA)) return decir('El correo de respuestas no es válido.', 'error');
  if (c.conjunto && !/^[A-Za-z0-9_-]{1,64}$/.test(c.conjunto)) return decir('El nombre del conjunto solo lleva letras, números, guiones y guion bajo.', 'error');
  if (c.cola && !/^https:\/\/sqs\.[a-z]{2}-[a-z]+-\d\.amazonaws\.com\/\d{12}\/[A-Za-z0-9_-]{1,80}$/.test(c.cola)) return decir('Esa dirección no es una cola de Amazon (empieza con https://sqs.).', 'error');
  if (!c.conjunto !== !c.cola) return decir('Para medir aperturas y clics completa el conjunto y la cola, o deja ambos vacíos.', 'error');
  sucio = false;
  await update(ref(db, 'emailMarketing/config'), c);   // sin borrar el encabezado predeterminado
  decir('Ajustes guardados.', 'ok');
}
