/* ============================================================
   laboratorio-ia.js — "Laboratorio IA"
   ALUMNO: bienvenida personalizada, su ficha (voz, Cliente Soñado,
   producto: la IA propone un borrador y él/ella lo aprueba o edita) y un
   botón por etapa del funnel (Atracción, Conexión, Encuentro, Venta)
   que genera Reels, carruseles, DMs y WhatsApp con su propia voz.
   DIRECTOR y COPILOTO: ven la ficha y los contenidos de los alumnos
   (solo lectura). Lo que se configura (preguntas, prompts, etapas) vive
   en laboratorio-ia-config.js.

   Toda la IA corre en el servidor (functions laboratorio*): el navegador
   nunca manda un id de alumno ni puede abrir una etapa que aún no le
   corresponde. Todo texto que viene de la base o de la IA se escapa.
   ============================================================ */

import { conectarGastoIA } from './gasto-ia.js';
import { montarActivos } from './activos-uneq.js';
import { db, auth, app } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { EMOJIS_POR_CATEGORIA } from './emojis-todos.js';
import { fijarDuenoPaleta, paletaActual, htmlPaleta, conectarPaleta } from './paleta-marca.js';
import { getCurrentRole, esModoDemo } from './main.js';
import { pintarTareasLaboratorio } from './laboratorio-tareas.js';
import { cargarPanelInstagram } from './instagram-panel.js';
import { conectarVideoReels } from './video-reel.js';
import { usarCuentaInstagram } from './instagram-carrusel.js';
import { montarPestanasLab, ocultarPestanasLab } from './instagram-calendario.js';
import { elegirHistoria } from './baul-historias.js';
import { baulApi } from './baul-api.js';
import { getFaseDemo, getH2F4Demo, getH4F4Demo, getProgramaDemo, setAlumnoOpen, labCompleto } from './demo.js';
import { htmlPiezas, conectarPiezas, fijarContextoVista, fijarWhatsappVenta, fijarImagenesVista, enlazarAcordeon, cerrarOtrasPeticiones, hayEdicionesSinGuardar, descartarEdiciones } from './laboratorio-ia-vista.js';

const functions = getFunctions(app);
const abrirLaboratorio = httpsCallable(functions, 'laboratorioAbrir', { timeout: 120000 });
const pedirBorradorFicha = httpsCallable(functions, 'laboratorioBorradorFicha', { timeout: 120000 });
const guardarFichaServidor = httpsCallable(functions, 'laboratorioGuardarFicha', { timeout: 60000 });
const generarContenidos = httpsCallable(functions, 'laboratorioGenerar', { timeout: 175000 });
const estrategiaServidor = httpsCallable(functions, 'laboratorioEstrategia', { timeout: 120000 });

// En modo demo se manda la fase que la barra del Demo dice simular y, si activó «Simular H2F4», el texto del H2F4 de prueba
// (ese control vive en la barra de arriba, no en esta pantalla); el servidor solo lo acepta si la cuenta es el demo.
// Modo UNEQ: el mismo Laboratorio, pero para la marca (Laboratorio UNEQ). Todas las llamadas al servidor llevan `uneq: true`.
// El Alumno Demo no tiene tope diario.
const textoContador = () => datos.esDemo ? `Generaciones de hoy: ${datos.usosHoy} (Demo sin límite)` : `Generaciones de hoy: ${datos.usosHoy}/${datos.limiteDia}`;
// Cada contenido lleva su etapa y si es pagado (lo usa «Copiar Prompt»). Se anota sobre el mismo objeto para no perder ediciones.
const marcarPagadas = (g) => (g.piezas || []).map(p => (p ? Object.assign(p, { etapaGen: g.etapa || '', pagada: g.tipoContenido === 'pagado' }) : p));
let modoUneq = false;
const conFase = (pedido) => {
  if (modoUneq) return { ...pedido, uneq: true };
  if (!esModoDemo()) return pedido;
  // El programa es el de la barra del Demo: `datos` puede estar vacío o ser del programa anterior.
  const programa = getProgramaDemo() || (datos && datos.programa);
  const h = getH2F4Demo(programa);
  const h4 = programa === 'open' ? getH4F4Demo() : { activo: false };
  return { ...pedido, faseDemo: getFaseDemo(), ...(h.activo ? { h2f4Demo: h.texto } : {}), ...(h4.activo ? { h4f4Demo: h4.texto } : {}) };
};

const esc = escaparHtml;
const rootEl = () => document.getElementById('lab-contenido');

function mensajeError(err, porDefecto) {
  const m = err && err.message ? String(err.message) : '';
  return m && !/^internal$/i.test(m) ? m : (porDefecto || 'Algo salió mal. Intenta de nuevo.');
}

function fechaLegible(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

/* ---------------- Imágenes genéricas de las vistas previas (las sube el Director) ---------------- */

async function cargarImagenesVista() {
  try {
    const snap = await get(ref(db, 'laboratorioIA/vistaPrevia/imagenes'));
    fijarImagenesVista(snap.exists() ? Object.values(snap.val()).map(x => x && x.url) : []);
  } catch (err) {
    fijarImagenesVista([]); // sin imágenes se usa un fondo de color
  }
}

/* ---------------- Historial (alumno y staff) ---------------- */

// Guarda en la base los textos editados de UNA propuesta (las reglas solo dejan tocar los textos, no el formato ni el título).
function guardarEdicion(alumnoId, genId, i, cambios) {
  return update(ref(db, `laboratorioIA/generaciones/${alumnoId}/${genId}/piezas/${i}`), { ...cambios, editadoEn: Date.now() });
}

// Aprobar (o quitar la aprobación de) una propuesta. Lo guarda el servidor, que es quien aprende de ella.
function aprobarPropuesta(genId, i, { aprobar, nota }) {
  return estrategiaServidor(conFase({ etapa: 'aprobar', genId, i, aprobar, nota }));
}

async function cargarHistorial(alumnoId, contenedor, nombresFormato, editable) {
  contenedor.innerHTML = '<p class="text-soft">Cargando…</p>';
  let lista = [];
  try {
    const snap = await get(ref(db, `laboratorioIA/generaciones/${alumnoId}`));
    lista = snap.exists() ? Object.entries(snap.val()).map(([id, g]) => ({ id, ...g })) : [];
  } catch (err) {
    contenedor.innerHTML = '<p class="text-soft">No se pudo cargar el historial.</p>';
    return;
  }
  lista.sort((a, b) => (b.creadoEn || 0) - (a.creadoEn || 0));
  lista = lista.slice(0, 20);
  if (!lista.length) { contenedor.innerHTML = '<p class="text-soft">Aún no hay contenidos generados.</p>'; return; }
  contenedor.innerHTML = lista.map((g, n) => `
    <details class="lab-historial__item lab-acordeon">
      <summary>${modoUneq && datos && datos.puedeEditarFicha ? `<button type="button" class="luneq-borrar" data-borrar-gen="${n}" title="Eliminar estos contenidos">Eliminar</button>` : ''}<strong>${esc(g.etapaNombre || g.etapa || '')}${g.flujoNombre ? ` · Flujo: ${esc(g.flujoNombre)}` : g.tipoContenido === 'ideas' ? ' · Ideas para tu grupo' : ''}${nombreTipoUneq(g.tipoContenido)}</strong> · ${esc(fechaLegible(g.creadoEn))} · ${(g.piezas || []).length} ${g.flujoNombre ? 'mensajes' : g.tipoContenido === 'ideas' ? 'ideas' : 'propuestas'}</summary>
      <div class="lab-historial__cuerpo" data-g="${n}">${htmlPiezas(marcarPagadas(g), nombresFormato, { editable, aprobar: editable, flujo: g.flujoNombre || '' })}</div>
    </details>`).join('');
  contenedor.querySelectorAll('[data-g]').forEach(div => {
    const gen = lista[Number(div.dataset.g)];
    conectarPiezas(div, marcarPagadas(gen), { genId: gen.id, editable, guardar: (i, cambios) => guardarEdicion(alumnoId, gen.id, i, cambios), aprobar: editable ? (i, d) => aprobarPropuesta(gen.id, i, d) : null });
    if (modoUneq) conectarVideoReels(div, gen.piezas || [], { generacionId: gen.id, etapa: gen.etapa, tipoContenido: gen.tipoContenido });
  });
  // Laboratorio UNEQ: limpiar el historial.
  contenedor.querySelectorAll('[data-borrar-gen]').forEach(b => b.addEventListener('click', async (ev) => {
    ev.preventDefault();   // el botón está en el encabezado: no debe abrir ni cerrar el bloque
    ev.stopPropagation();
    const gen = lista[Number(b.dataset.borrarGen)];
    if (!confirm(`¿Eliminar «${gen.etapaNombre || gen.etapa} · ${fechaLegible(gen.creadoEn)}»? Se borran sus propuestas y los videos subidos desde sus Reels. Lo ya publicado en Instagram no se borra. No se puede deshacer.`)) return;
    b.disabled = true;
    b.textContent = 'Eliminando…';
    try {
      await estrategiaServidor(conFase({ etapa: 'uneq', accion: 'borrarContenido', id: gen.id }));
      const resultado = document.getElementById('lab-resultado');
      if (resultado && gen === lista[0]) resultado.innerHTML = '';
      await cargarHistorial(alumnoId, contenedor, nombresFormato, editable);
    } catch (err) {
      b.disabled = false;
      b.textContent = 'Eliminar';
      alert(mensajeError(err, 'No se pudo eliminar. Intenta de nuevo.'));
    }
  }));
  enlazarAcordeon(rootEl());
}

/* ============================================================
   ALUMNO
   ============================================================ */

let datos = null;       // respuesta de laboratorioAbrir
let alumnoIdActual = null;

function htmlCabeceraAlumno() {
  if (modoUneq) {
    return `
    <div class="lab-hero">
      <div class="lab-hero__saludo">Laboratorio UNEQ 🚀</div>
      <p class="lab-hero__frase">Aquí el equipo crea el contenido de UNEQ (@somosuneq) con la información de las fases y la guía de la marca. Todas las fases están abiertas.</p>
    </div>`;
  }
  const nombre = datos.primerNombre ? `, ${esc(datos.primerNombre)}` : '';
  return `
    <div class="lab-hero">
      <div class="lab-hero__saludo">Hola${nombre} 👋</div>
      ${datos.frase ? `<p class="lab-hero__frase">${esc(datos.frase)}</p>` : ''}
    </div>`;
}

function htmlFichas() {
  if (modoUneq || !datos.seccionesAbiertas.length) return '';   // las de UNEQ se llenan en Configuración (fases)
  return `
    <section class="lab-bloque lab-bloque--fichas">
      <h3>Tu ficha</h3>
      <p class="text-soft lab-bloque__sub">Esto es lo que la IA sabe de ti. Lo armó con lo que ya compartiste en tus hitos; revísalo, corrígelo si hace falta y apruébalo. Con eso, los contenidos sonarán a ti.</p>
      ${datos.seccionesAbiertas.map(s => {
        const p = datos.preguntas[s];
        const f = datos.fichas[s];
        const aprobada = !!(f && f.aprobada);
        return `
        <div class="lab-ficha" data-seccion="${s}">
          <div class="lab-ficha__cab">
            <div class="lab-ficha__txt">
              <strong>${esc(p.titulo)}</strong>
              ${p.descripcion ? `<p class="text-soft">${esc(p.descripcion)}</p>` : ''}
            </div>
            <span class="lab-badge ${aprobada ? 'lab-badge--ok' : 'lab-badge--pend'}">${aprobada ? 'Aprobada ✓' : 'Por revisar'}</span>
            <button type="button" class="btn ${aprobada ? 'btn--ghost' : 'btn--primary'}" data-abrir-ficha="${s}">${aprobada ? 'Ver / editar' : 'Revisar y aprobar'}</button>
          </div>
          <div class="lab-ficha__editor hidden" data-editor="${s}"></div>
        </div>`;
      }).join('')}
    </section>`;
}

function textoEstadoEtapa(id) {
  const e = datos.estadoEtapas[id];
  const info = datos.etapas[id];
  if (e.abierta) return '';
  if (e.motivo === 'desactivada') return 'Disponible pronto.';
  if (e.motivo === 'fase') return `Se activa en la Fase ${info.desdeFase}.`;
  if (e.motivo === 'hito') return `Se activa cuando compartas tu hito ${info.hitoActivador || info.hitoFicha || ''}.`.replace(' .', '.');
  return modoUneq ? 'Primero completa la información de las fases en Configuración.' : 'Primero aprueba tu ficha.';
}

/* --- Estrategia de Encuentro (técnica de la SDV, tipo de contenido, palabra clave, link y fecha) --- */

const resumenEstrategia = (e) => {
  const t = (datos.tecnicas[e.tecnica] || {}).nombre || e.tecnica;
  return `
    <div class="lab-estrategia__resumen">
      <div><strong>Tu SDV:</strong> ${e.fecha ? esc(e.fecha) : '<span class="text-soft">completa la fecha en tu ficha de la SDV</span>'}</div>
      <div><strong>Técnica:</strong> ${esc(t)}</div>
      <div><strong>Contenido:</strong> ${esc((datos.tipos || {})[e.tipo] || e.tipo)}</div>
      ${e.tipo === 'pagado' ? '' : `<div><strong>Palabra clave:</strong> ${esc(e.palabra)}</div>`}
      <div><strong>Link:</strong> ${e.link ? esc(e.link) : '<span class="text-soft">sin link (los textos llevarán [TU LINK])</span>'}</div>
    </div>`;
};

function htmlEstrategiaPanel(e) {
  const tec = e ? e.tecnica : '';
  const tipo = e ? e.tipo : '';
  return `
    <div class="lab-estrategia" id="lab-estrategia-panel">
      <h4>Tu estrategia de Encuentro</h4>
      <p class="text-soft">Esto le da contexto a tus contenidos y define cómo se escriben los llamados a la acción. Puedes cambiarlo cuando quieras.</p>
      <p class="text-soft">La fecha y la hora de tu SDV salen de tu ficha «${esc(((datos.preguntas || {}).fase4 || {}).titulo || '¡Mi SDV lista para despegar!')}».</p>
      <p class="lab-estrategia__estado text-soft ${e ? 'hidden' : ''}" id="lab-estrategia-estado"><span class="lab-spinner"></span> ${modoUneq ? 'Pensando una palabra clave con la ficha de UNEQ…' : `Leyendo tu hito ${esc(((datos.etapas.encuentro || {}).hitoActivador) || 'H2F4')} para proponerte una palabra clave…`}</p>
      <fieldset class="lab-estrategia__campo"><legend>¿Qué técnica usarás?</legend>
        ${Object.entries(datos.tecnicas).map(([k, t]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-est-tecnica" value="${esc(k)}" ${tec === k ? 'checked' : ''}> ${esc(t.nombre)}</label>`).join('')}
      </fieldset>
      <fieldset class="lab-estrategia__campo"><legend>¿Tu contenido es orgánico o pagado?</legend>
        ${Object.entries(datos.tipos).map(([k, n]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-est-tipo" value="${esc(k)}" ${tipo === k ? 'checked' : ''}> ${esc(n)}</label>`).join('')}
      </fieldset>
      <label class="lab-estrategia__campo"><span>Palabra clave para comentar</span>
        <input type="text" id="lab-est-palabra" maxlength="30" value="${esc(e ? e.palabra : '')}" placeholder="Ej: VALIDA">
        <small class="text-soft">Quien comente esta palabra en tus reels y carruseles recibirá tu invitación por DM. Es una sola para toda tu estrategia.</small></label>
      <label class="lab-estrategia__campo"><span id="lab-est-link-etiqueta">Link</span>
        <input type="url" id="lab-est-link" maxlength="500" value="${esc(e ? e.link : '')}" placeholder="https://…">
        <small class="text-soft">Opcional. Si lo dejas vacío, los textos llevarán [TU LINK] para que lo completes.</small></label>
      <p class="lab-error hidden" id="lab-est-error"></p>
      <div class="lab-acciones-pieza">
        <button type="button" class="btn btn--primary" id="lab-est-guardar">Guardar estrategia</button>
        <button type="button" class="btn btn--ghost" id="lab-est-cancelar">Cancelar</button>
      </div>
    </div>`;
}

async function abrirEstrategia() {
  const cont = document.getElementById('lab-estrategia');
  if (!cont) return;
  if (!alternarPanel('est-encuentro')) return;
  const e = datos.estrategia || null;
  cont.innerHTML = htmlEstrategiaPanel(e);
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const q = (id) => document.getElementById(id);
  const actualizarEtiquetaLink = () => {
    const sel = cont.querySelector('input[name="lab-est-tecnica"]:checked');
    const destino = sel ? (datos.tecnicas[sel.value] || {}).destino : '';
    q('lab-est-link-etiqueta').textContent = destino ? `Link de tu ${destino}` : 'Link';
  };
  cont.querySelectorAll('input[name="lab-est-tecnica"]').forEach(r => r.addEventListener('change', actualizarEtiquetaLink));
  actualizarEtiquetaLink();
  q('lab-est-cancelar').addEventListener('click', cerrarPaneles);
  q('lab-est-guardar').addEventListener('click', async () => {
    const err = q('lab-est-error');
    err.classList.add('hidden');
    const tecnica = (cont.querySelector('input[name="lab-est-tecnica"]:checked') || {}).value || '';
    const tipo = (cont.querySelector('input[name="lab-est-tipo"]:checked') || {}).value || '';
    const btn = q('lab-est-guardar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      const r = await estrategiaServidor(conFase({ accion: 'guardar', tecnica, tipo, palabra: q('lab-est-palabra').value, link: q('lab-est-link').value }));
      datos.estrategia = r.data.estrategia;
      pintarAlumno();
    } catch (ex) {
      err.textContent = mensajeError(ex, 'No se pudo guardar tu estrategia. Intenta de nuevo.');
      err.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Guardar estrategia';
    }
  });
  // Primera vez: la IA propone una palabra clave (leída del hito). Solo rellena si sigue vacía.
  if (!e) {
    try {
      const r = await estrategiaServidor(conFase({ accion: 'proponer' }));
      if (!document.getElementById('lab-est-palabra')) return;
      if (!q('lab-est-palabra').value.trim() && r.data.palabra) q('lab-est-palabra').value = r.data.palabra;
    } catch (ex) { /* la propuesta es un extra: puede completarlo a mano */ }
    const est = document.getElementById('lab-estrategia-estado');
    if (est) est.classList.add('hidden');
  }
}

/* --- Estrategia de VENTA: tipo de contenido y a dónde dirige a las personas --- */

const NOMBRES_DESTINO_PAGADO = { pagina: 'Venta directo a página de venta', whatsapp: 'Venta con clic a WhatsApp' };
const nombreDestinoVenta = (e) => (e.tipo === 'pagado' ? NOMBRES_DESTINO_PAGADO[e.destino] : (datos.destinosVenta || {})[e.destino]) || e.destino;

const resumenEstrategiaVenta = (e) => `
  <div class="lab-estrategia__resumen">
    <div><strong>Contenido:</strong> ${esc((datos.tipos || {})[e.tipo] || e.tipo)}</div>
    <div><strong>Dirige a:</strong> ${esc(nombreDestinoVenta(e))}</div>
    ${e.tipo === 'organico' ? `<div><strong>Palabra clave:</strong> ${esc(e.palabra)}</div>` : ''}
    ${e.destino === 'pagina' ? `<div><strong>Página de venta:</strong> ${e.link ? esc(e.link) : '<span class="text-soft">sin link (los textos llevarán [TU LINK])</span>'}</div>` : ''}
    ${e.destino === 'whatsapp' ? `<div><strong>WhatsApp:</strong> ${e.whatsapp ? esc('+' + e.whatsapp) : '<span class="text-soft">sin número (los textos llevarán [TU LINK DE WHATSAPP])</span>'}</div>` : ''}
  </div>`;

async function abrirEstrategiaVenta() {
  const cont = document.getElementById('lab-estrategia');
  if (!cont) return;
  if (!alternarPanel('est-venta')) return;
  const e = datos.estrategiaVenta || null;
  cont.innerHTML = `
    <div class="lab-estrategia" id="lab-estrategia-panel">
      <h4>Tu estrategia de Venta</h4>
      <p class="text-soft">El nombre, la promesa y el precio de tu producto salen de tu ficha. Aquí eliges el tipo de contenido y a dónde llevas a las personas. Puedes cambiarlo cuando quieras.</p>
      <fieldset class="lab-estrategia__campo"><legend>¿Tu contenido es orgánico o pagado?</legend>
        ${Object.entries(datos.tipos).map(([k, n]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-ven-tipo" value="${esc(k)}" ${e && e.tipo === k ? 'checked' : ''}> ${esc(n)}</label>`).join('')}
      </fieldset>
      <fieldset class="lab-estrategia__campo" id="lab-ven-destinos"></fieldset>
      <label class="lab-estrategia__campo" id="lab-ven-palabra-caja"><span>Palabra clave para comentar</span>
        <input type="text" id="lab-ven-palabra" maxlength="30" value="${esc(e ? e.palabra : '')}" placeholder="Ej: QUIERO">
        <small class="text-soft">Quien comente esta palabra en tus reels y carruseles recibirá tu mensaje por DM. Es una sola para toda tu estrategia de Venta.</small></label>
      <label class="lab-estrategia__campo" id="lab-ven-link-caja"><span>Link de tu página de venta</span>
        <input type="url" id="lab-ven-link" maxlength="500" value="${esc(e ? e.link : '')}" placeholder="https://…">
        <small class="text-soft">Opcional. Si lo dejas vacío, los textos llevarán [TU LINK] para que lo completes.</small></label>
      <label class="lab-estrategia__campo" id="lab-ven-wa-caja"><span>Tu número de WhatsApp</span>
        <input type="text" id="lab-ven-wa" maxlength="30" inputmode="tel" value="${esc(e ? e.whatsapp : '')}" placeholder="Con código de país, solo números. Ej: 56912345678">
        <small class="text-soft">Con él armamos tu link directo a WhatsApp. Opcional: si lo dejas vacío, los textos llevarán [TU LINK DE WHATSAPP].</small></label>
      <p class="lab-error hidden" id="lab-ven-error"></p>
      <div class="lab-acciones-pieza">
        <button type="button" class="btn btn--primary" id="lab-ven-guardar">Guardar estrategia</button>
        <button type="button" class="btn btn--ghost" id="lab-ven-cancelar">Cancelar</button>
      </div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const q = (id) => document.getElementById(id);
  const tipoActual = () => (cont.querySelector('input[name="lab-ven-tipo"]:checked') || {}).value || '';
  const destinoActual = () => (cont.querySelector('input[name="lab-ven-destino"]:checked') || {}).value || '';
  const pintarDestinos = () => {
    const tipo = tipoActual();
    const previo = destinoActual() || (e ? e.destino : '');
    const claves = tipo === 'pagado' ? (datos.destinosVentaPagado || Object.keys(NOMBRES_DESTINO_PAGADO)) : Object.keys(datos.destinosVenta || {});
    q('lab-ven-destinos').innerHTML = tipo
      ? `<legend>${tipo === 'pagado' ? '¿Cómo vendes con tus anuncios?' : '¿Dónde diriges a las personas?'}</legend>` +
        claves.map(k => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-ven-destino" value="${esc(k)}" ${previo === k ? 'checked' : ''}> ${esc(tipo === 'pagado' ? NOMBRES_DESTINO_PAGADO[k] : datos.destinosVenta[k])}</label>`).join('')
      : '<legend>¿Dónde diriges a las personas?</legend><p class="text-soft">Primero elige si tu contenido es orgánico o pagado.</p>';
    cont.querySelectorAll('input[name="lab-ven-destino"]').forEach(r => r.addEventListener('change', actualizarCampos));
  };
  const actualizarCampos = () => {
    q('lab-ven-palabra-caja').classList.toggle('hidden', tipoActual() !== 'organico');
    q('lab-ven-link-caja').classList.toggle('hidden', destinoActual() !== 'pagina');
    q('lab-ven-wa-caja').classList.toggle('hidden', destinoActual() !== 'whatsapp');
  };
  cont.querySelectorAll('input[name="lab-ven-tipo"]').forEach(r => r.addEventListener('change', () => { pintarDestinos(); actualizarCampos(); }));
  pintarDestinos();
  actualizarCampos();
  q('lab-ven-cancelar').addEventListener('click', cerrarPaneles);
  q('lab-ven-guardar').addEventListener('click', async () => {
    const err = q('lab-ven-error');
    err.classList.add('hidden');
    const btn = q('lab-ven-guardar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      const r = await estrategiaServidor(conFase({ etapa: 'venta', accion: 'guardar', tipo: tipoActual(), destino: destinoActual(), palabra: q('lab-ven-palabra').value, link: q('lab-ven-link').value, whatsapp: q('lab-ven-wa').value }));
      datos.estrategiaVenta = r.data.estrategia;
      fijarWhatsappVenta(datos.estrategiaVenta.whatsapp);
      pintarAlumno();
    } catch (ex) {
      err.textContent = mensajeError(ex, 'No se pudo guardar tu estrategia. Intenta de nuevo.');
      err.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Guardar estrategia';
    }
  });
  // Primera vez: la IA propone una palabra clave a partir del producto. Solo rellena si sigue vacía.
  if (!e) {
    try {
      const r = await estrategiaServidor(conFase({ etapa: 'venta', accion: 'proponer' }));
      if (q('lab-ven-palabra') && !q('lab-ven-palabra').value.trim() && r.data.palabra) q('lab-ven-palabra').value = r.data.palabra;
    } catch (ex) { /* la propuesta es un extra: puede escribirla a mano */ }
  }
}

/* --- Estrategia de ENCUENTRO en OPEN: la comunidad gratuita de WhatsApp a la que invitas a tu audiencia --- */

const resumenEstrategiaOpen = (e) => `
  <div class="lab-estrategia__resumen">
    <div><strong>Tu comunidad:</strong> ${esc(e.comunidad)}</div>
    ${e.queRecibiran ? `<div><strong>Qué recibirán:</strong> ${esc(e.queRecibiran)}</div>` : ''}
    <div><strong>Contenido:</strong> ${esc((datos.tipos || {})[e.tipo] || e.tipo)}</div>
    ${e.tipo === 'pagado'
      ? `<div><strong>Llegan al grupo:</strong> ${esc((datos.destinosOpenPagado || {})[e.destino] || e.destino)}</div>`
      : `<div><strong>Palabra clave:</strong> ${esc(e.palabra)}</div>`}
    <div><strong>Link del grupo:</strong> ${e.linkGrupo ? esc(e.linkGrupo) : '<span class="text-soft">sin link (los textos llevarán [LINK DEL GRUPO])</span>'}</div>
    ${e.tipo === 'pagado' && e.destino === 'puente' ? `<div><strong>Página puente:</strong> ${e.linkPuente ? esc(e.linkPuente) : '<span class="text-soft">sin link (los textos llevarán [LINK DE TU PÁGINA PUENTE])</span>'}</div>` : ''}
  </div>`;

async function abrirEstrategiaOpen() {
  const cont = document.getElementById('lab-estrategia');
  if (!cont) return;
  if (!alternarPanel('est-open')) return;
  const e = datos.estrategiaOpen || null;
  const destinos = datos.destinosOpenPagado || {};
  cont.innerHTML = `
    <div class="lab-estrategia" id="lab-estrategia-panel">
      <h4>Tu estrategia de Encuentro</h4>
      <p class="text-soft">Aquí invitas a tu audiencia a una <strong>comunidad gratuita de WhatsApp</strong>: un grupo donde se encuentran con personas como ellas y reciben contenido de valor de tu parte, una y otra vez. Define tu comunidad y cómo llegan a ella. Puedes cambiarlo cuando quieras.</p>
      <p class="lab-estrategia__estado text-soft ${e ? 'hidden' : ''}" id="lab-open-estado"><span class="lab-spinner"></span> Leyendo lo que compartiste para proponerte el nombre de tu comunidad y una palabra clave…</p>
      <label class="lab-estrategia__campo"><span>Nombre de tu comunidad</span>
        <input type="text" id="lab-open-comunidad" maxlength="100" value="${esc(e ? e.comunidad : '')}" placeholder="Ej: Mamás Tranquilas">
        <small class="text-soft">Con este nombre invitarás a las personas. Puedes cambiar lo que te propone la IA.</small></label>
      <label class="lab-estrategia__campo"><span>¿Qué recibirán las personas al sumarse?</span>
        <textarea id="lab-open-recibiran" rows="3" maxlength="400" placeholder="Ej: Tips semanales, respuestas a tus dudas e invitaciones a actividades">${esc(e ? e.queRecibiran : '')}</textarea>
        <small class="text-soft">Es la razón para sumarse: contenido de valor, gratis y recurrente.</small></label>
      <fieldset class="lab-estrategia__campo"><legend>¿Tu contenido es orgánico o pagado?</legend>
        ${Object.entries(datos.tipos).map(([k, n]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-open-tipo" value="${esc(k)}" ${e && e.tipo === k ? 'checked' : ''}> ${esc(n)}</label>`).join('')}
      </fieldset>
      <fieldset class="lab-estrategia__campo" id="lab-open-destinos">
        <legend>¿Cómo llegan las personas al grupo?</legend>
        ${Object.entries(destinos).map(([k, n]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-open-destino" value="${esc(k)}" ${(e ? e.destino : 'grupo') === k ? 'checked' : ''}> ${esc(n)}</label>`).join('')}
      </fieldset>
      <label class="lab-estrategia__campo" id="lab-open-palabra-caja"><span>Palabra clave para comentar</span>
        <input type="text" id="lab-open-palabra" maxlength="30" value="${esc(e ? e.palabra : '')}" placeholder="Ej: COMUNIDAD">
        <small class="text-soft">Quien comente esta palabra en tus reels y carruseles recibirá por DM la invitación a tu grupo. Es una sola para toda tu estrategia.</small></label>
      <label class="lab-estrategia__campo"><span>Link de tu grupo de WhatsApp</span>
        <input type="url" id="lab-open-grupo" maxlength="500" value="${esc(e ? e.linkGrupo : '')}" placeholder="https://chat.whatsapp.com/…">
        <small class="text-soft">Opcional. Si lo dejas vacío, los textos llevarán [LINK DEL GRUPO] para que lo completes.</small></label>
      <label class="lab-estrategia__campo" id="lab-open-puente-caja"><span>Link de tu página puente</span>
        <input type="url" id="lab-open-puente" maxlength="500" value="${esc(e ? e.linkPuente : '')}" placeholder="https://…">
        <small class="text-soft">Opcional. La página puente explica tu comunidad y desde ahí se entra al grupo.</small></label>
      <p class="lab-error hidden" id="lab-open-error"></p>
      <div class="lab-acciones-pieza">
        <button type="button" class="btn btn--primary" id="lab-open-guardar">Guardar estrategia</button>
        <button type="button" class="btn btn--ghost" id="lab-open-cancelar">Cancelar</button>
      </div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const q = (id) => document.getElementById(id);
  const tipoActual = () => (cont.querySelector('input[name="lab-open-tipo"]:checked') || {}).value || '';
  const destinoActual = () => (cont.querySelector('input[name="lab-open-destino"]:checked') || {}).value || 'grupo';
  const actualizarCampos = () => {
    const pagado = tipoActual() === 'pagado';
    q('lab-open-destinos').classList.toggle('hidden', !pagado);
    q('lab-open-palabra-caja').classList.toggle('hidden', pagado);
    q('lab-open-puente-caja').classList.toggle('hidden', !(pagado && destinoActual() === 'puente'));
  };
  cont.querySelectorAll('input[name="lab-open-tipo"], input[name="lab-open-destino"]').forEach(r => r.addEventListener('change', actualizarCampos));
  actualizarCampos();
  q('lab-open-cancelar').addEventListener('click', cerrarPaneles);
  q('lab-open-guardar').addEventListener('click', async () => {
    const err = q('lab-open-error');
    err.classList.add('hidden');
    const btn = q('lab-open-guardar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      const pagado = tipoActual() === 'pagado';
      const r = await estrategiaServidor(conFase({ accion: 'guardar', tipo: tipoActual(), destino: pagado ? destinoActual() : 'grupo', palabra: q('lab-open-palabra').value, comunidad: q('lab-open-comunidad').value, queRecibiran: q('lab-open-recibiran').value, linkGrupo: q('lab-open-grupo').value, linkPuente: q('lab-open-puente').value }));
      datos.estrategiaOpen = r.data.estrategia;
      pintarAlumno();
    } catch (ex) {
      err.textContent = mensajeError(ex, 'No se pudo guardar tu estrategia. Intenta de nuevo.');
      err.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Guardar estrategia';
    }
  });
  // Primera vez: la IA propone la palabra clave, el nombre de la comunidad y qué recibirán. Solo rellena lo que siga vacío.
  if (!e) {
    try {
      const r = await estrategiaServidor(conFase({ accion: 'proponer' }));
      if (q('lab-open-palabra') && !q('lab-open-palabra').value.trim() && r.data.palabra) q('lab-open-palabra').value = r.data.palabra;
      if (q('lab-open-comunidad') && !q('lab-open-comunidad').value.trim() && r.data.comunidad) q('lab-open-comunidad').value = r.data.comunidad;
      if (q('lab-open-recibiran') && !q('lab-open-recibiran').value.trim() && r.data.queRecibiran) q('lab-open-recibiran').value = r.data.queRecibiran;
    } catch (ex) { /* la propuesta es un extra: puede completarlo a mano */ }
    const est = document.getElementById('lab-open-estado');
    if (est) est.classList.add('hidden');
  }
}

/* --- Estrategias activas (solo Laboratorio UNEQ): las confirma el Asistente Estratégico; aquí se elige para cuál crear --- */

const CLAVE_ELEGIDA = 'uneq.lab.estrategia';
const activasUneq = () => datos.activasUneq || [];

// Las que sirven para esa etapa (la estrategia Comunidad es solo de Encuentro).
const activasDe = (etapaId) => activasUneq().filter(e => !e.etapas || e.etapas.includes(etapaId));

// En cada etapa queda seleccionada la última confirmada; si la persona elige otra, se recuerda hasta que haya una más nueva.
function activaElegida(etapaId) {
  const lista = activasDe(etapaId);
  if (!lista.length) return null;
  let guardada = {};
  try { guardada = JSON.parse(localStorage.getItem(`${CLAVE_ELEGIDA}.${etapaId}`) || '{}') || {}; } catch (err) { guardada = {}; }
  const ultima = lista[0];   // vienen de la más nueva a la más antigua
  return (guardada.hasta >= ultima.confirmadaEn && lista.find(e => e.id === guardada.id)) || ultima;
}
function elegirActiva(id, etapaId) {
  try { localStorage.setItem(`${CLAVE_ELEGIDA}.${etapaId}`, JSON.stringify({ id, hasta: (activasDe(etapaId)[0] || {}).confirmadaEn || 0 })); } catch (err) { /* sin almacenamiento: vale la última */ }
}

function valorActiva(r) {
  const v = String(r.valor || '');
  if (r.tipo !== 'fecha' && r.tipo !== 'fechahora') return v;
  const [f, h] = v.split('T');
  return `${f.split('-').reverse().join('-')}${h ? ` a las ${h} hrs` : ''}`;
}

function resumenActiva(e, etapaId) {
  const de = (clave) => e.respuestas.find(r => r.clave === clave);
  const filas = [['Producto', de('producto')], ['Modalidad', de('modalidad')], ['Webinar', de('fechaWebinar')], ['Primera clase', de('fechaClases__1')], ['Captación orgánica', de('captacionOrganica')], ['Captación pagada', de('captacionPagada')]];
  const lista = activasDe(etapaId);
  return `
    <div class="lab-estrategia__resumen">
      ${lista.length > 1
        ? `<label class="luneq-activa"><strong>Estrategia:</strong> <select data-activa-uneq="${etapaId}" aria-label="Estrategia para la que se crea contenido">${lista.map(x => `<option value="${esc(x.id)}"${x.id === e.id ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>`
        : `<div><strong>Estrategia:</strong> ${esc(e.nombre)}</div>`}
      ${filas.filter(([, r]) => r && r.valor).map(([n, r]) => `<div><strong>${n}:</strong> ${esc(valorActiva(r))}</div>`).join('')}
    </div>`;
}

function abrirRespuestasUneq(etapaId) {
  const cont = document.getElementById('lab-estrategia');
  const e = activaElegida(etapaId);
  if (!cont || !e) return;
  if (!alternarPanel('resp-uneq-' + etapaId)) return;
  const noEditable = (r) => r.bloqueada || r.clave === 'cantidadClases';
  const campo = (r) => {
    const attr = `data-resp="${esc(r.clave)}"${noEditable(r) ? ' disabled' : ''}`;
    if (r.tipo === 'fecha') return `<input type="date" ${attr} value="${esc(r.valor)}">`;
    if (r.tipo === 'fechahora') return `<input type="datetime-local" ${attr} value="${esc(r.valor)}">`;
    if (r.tipo === 'texto') return `<textarea rows="3" maxlength="2500" ${attr}>${esc(r.valor)}</textarea>`;
    return `<input type="text" maxlength="200" ${attr} value="${esc(r.valor)}">`;
  };
  cont.innerHTML = `
    <div class="lab-estrategia" id="lab-estrategia-panel">
      <h4>${esc(e.nombre)}</h4>
      <p class="text-soft">Puedes corregir las respuestas. La estrategia, la modalidad y la cantidad de clases quedaron fijas al confirmarla. Cambiar una fecha aquí no mueve las tareas del Checklist.</p>
      ${e.respuestas.map(r => `<label class="lab-estrategia__campo"><span>${esc(r.pregunta)}${noEditable(r) ? ' · fija' : ''}</span>${campo(r)}</label>`).join('')}
      <p class="lab-error hidden" id="lab-resp-error"></p>
      <div class="lab-acciones-pieza">
        <button type="button" class="btn btn--primary" id="lab-resp-guardar">Guardar cambios</button>
        <button type="button" class="btn btn--ghost" id="lab-resp-cancelar">Cerrar</button>
      </div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const q = (id) => document.getElementById(id);
  q('lab-resp-cancelar').addEventListener('click', cerrarPaneles);
  q('lab-resp-guardar').addEventListener('click', async () => {
    const err = q('lab-resp-error');
    err.classList.add('hidden');
    const cambios = {};
    cont.querySelectorAll('[data-resp]:not(:disabled)').forEach(c => {
      const r = e.respuestas.find(x => x.clave === c.dataset.resp);
      if (c.value.trim() !== String(r.valor).trim()) cambios[c.dataset.resp] = c.value.trim();
    });
    if (!Object.keys(cambios).length) { cerrarPaneles(); return; }
    const btn = q('lab-resp-guardar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      const r = await estrategiaServidor(conFase({ etapa: 'uneq', accion: 'editar', id: e.id, respuestas: cambios }));
      datos.activasUneq = r.data.activas;
      cerrarPaneles();
      pintarAlumno();
    } catch (ex) {
      err.textContent = mensajeError(ex, 'No se pudieron guardar los cambios. Intenta de nuevo.');
      err.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Guardar cambios';
    }
  });
}

// Laboratorio UNEQ: primero los ángulos y copys paso a paso; debajo quedan Reels, historias, WhatsApp y DMs.
const btnActivos = (id) => `<div class="lab-etapa__acciones lab-etapa__activos"><button type="button" class="btn btn--primary" data-activos="${id}">Ángulos y copys</button></div><p class="text-soft lab-etapa__otros">Reels, historias, WhatsApp y DMs:</p>`;

function abrirActivos(id) {
  if (!alternarPanel(`activos:${id}`)) return;
  const caja = document.getElementById('lab-pagado');
  const activa = id === 'encuentro' || id === 'venta' ? activaElegida(id) : null;
  montarActivos(caja, {
    funnel: id,
    nombreEtapa: `${datos.etapas[id].nombre}${activa ? ` · ${activa.estrategiaNombre}` : ''}`,
    estrategiaId: activa ? activa.id : '',
    emojis: nivelEmojisActual,
    puedeEliminar: datos.puedeEditarFicha === true,
    llamar: (d) => estrategiaServidor(conFase(d)),
    mensajeError,
    alCerrar: cerrarPaneles
  });
  caja.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Botones de cada tarjeta de etapa cuando está abierta. Siempre en el mismo orden: primero los secundarios
// (editar estrategia, flujo de mensajes) y al final el principal, así queda a la misma altura en todas las tarjetas.
function botonesEtapa(id, e) {
  const etapaFlujo = id === 'venta' ? 'venta' : 'encuentro';
  const hayFlujos = (datos.flujos || []).some(f => f.etapa === etapaFlujo);
  const btnFlujo = hayFlujos ? `<button type="button" class="btn btn--ghost" data-flujo="${etapaFlujo}">Flujo de mensajes para tu grupo</button>` : '';
  if (modoUneq && (id === 'encuentro' || id === 'venta')) {   // Laboratorio UNEQ: se crea para una estrategia activa
    const u = activaElegida(id);
    if (!u) return `<div class="lab-etapa__acciones"><p class="lab-etapa__estado">${activasUneq().length ? 'Tus estrategias activas son solo para Encuentro. Para Venta diseña una que también se use en Venta.' : 'Primero diseña una estrategia con el Asistente Estratégico.'}</p><button type="button" class="btn btn--primary" data-ir-asistente>Ir al Dashboard</button></div>`;
    return `${resumenActiva(u, id)}${btnActivos(id)}<div class="lab-etapa__acciones"><button type="button" class="btn btn--ghost" data-respuestas-uneq="${id}">Ver / editar respuestas</button>${btnFlujo}<button type="button" class="btn btn--ghost" data-formatos-libres="${id}">Elegir formatos y cantidad</button><button type="button" class="btn btn--primary" data-generar="${id}">Generar contenidos</button></div>`;
  }
  if (datos.programa === 'open' && id === 'venta') {   // Venta en OPEN: 3 mensajes para validar la intención de compra en la comunidad
    return ventaOpenConfigurada()
      ? `<div class="lab-etapa__acciones lab-etapa__acciones--ac">
      <button type="button" class="btn btn--ghost" data-venta-open="gestionar">Gestionar Mensajes</button>
      <button type="button" class="btn btn--primary" data-venta-open="generar">Generar Contenidos</button>
    </div>`
      : '<div class="lab-etapa__acciones"><button type="button" class="btn btn--primary" data-venta-open="gestionar">Generar Contenidos</button></div>';
  }
  if (datos.programa === 'open' && id === 'encuentro') {   // Encuentro en OPEN: invitar a la comunidad de WhatsApp; primero los ángulos, luego los 3 contenidos
    const c = (datos.angulosAC || {}).encuentro || { total: 0, aprobados: 0 };
    const btnIdeas = (datos.ideas || []).length ? '<button type="button" class="btn btn--ghost" data-ideas-open>Ideas de Mensajes al Grupo</button>' : '';
    if (!c.total) return `<div class="lab-etapa__acciones">${btnIdeas}<button type="button" class="btn btn--primary" data-angulos-ac="encuentro">Definir Ángulos</button></div>`;
    return `<div class="lab-etapa__acciones lab-etapa__acciones--ac">
      ${btnIdeas}
      <button type="button" class="btn btn--ghost" data-angulos-ac="encuentro">Gestionar Ángulos y Formatos</button>
      <button type="button" class="btn btn--primary" data-generar-rapido="encuentro" ${c.aprobados ? '' : 'disabled'}>Generar Contenidos</button>
      ${c.aprobados ? '' : '<p class="lab-etapa__estado">Aprueba al menos un ángulo para generar.</p>'}
    </div>`;
  }
  if (e.hitoActivador) {   // Encuentro
    if (!datos.estrategia) return `<div class="lab-etapa__acciones"><p class="lab-etapa__estado">Primero define tu estrategia.</p>${btnFlujo}<button type="button" class="btn btn--primary" data-estrategia>Definir mi estrategia</button></div>`;
    return `${resumenEstrategia(datos.estrategia)}<div class="lab-etapa__acciones"><button type="button" class="btn btn--ghost" data-estrategia>Editar estrategia</button>${btnFlujo}${datos.estrategia.tipo === 'pagado'
      ? '<button type="button" class="btn btn--primary" data-pagado>Mis ángulos y contenidos</button>'
      : '<button type="button" class="btn btn--primary" data-organico>Elegir y generar contenidos</button>'}</div>`;
  }
  if (id === 'venta') {
    const v = datos.estrategiaVenta;
    if (!v) return `<div class="lab-etapa__acciones"><p class="lab-etapa__estado">Primero define tu estrategia de Venta.</p>${btnFlujo}<button type="button" class="btn btn--primary" data-estrategia-venta>Definir mi estrategia</button></div>`;
    return `${resumenEstrategiaVenta(v)}<div class="lab-etapa__acciones"><button type="button" class="btn btn--ghost" data-estrategia-venta>Editar estrategia</button>${btnFlujo}${v.tipo === 'pagado'
      ? '<button type="button" class="btn btn--primary" data-pagado-venta>Mis ángulos y contenidos</button>'
      : '<button type="button" class="btn btn--primary" data-organico-venta>Elegir y generar contenidos</button>'}</div>`;
  }
  if (id === 'atraccion' || id === 'conexion') {   // alumnos y UNEQ: primero los ángulos, luego los 3 contenidos
    const c = (datos.angulosAC || {})[id] || { total: 0, aprobados: 0 };
    if (!c.total) return `<div class="lab-etapa__acciones"><button type="button" class="btn btn--primary" data-angulos-ac="${id}">Definir Ángulos</button></div>`;
    // Con ángulos: «Gestionar Ángulos» abre todo; «Generar Contenidos» crea 3 de un clic con lo último que se eligió.
    return `<div class="lab-etapa__acciones lab-etapa__acciones--ac">
      <button type="button" class="btn btn--ghost" data-angulos-ac="${id}">Gestionar Ángulos y Formatos</button>
      <button type="button" class="btn btn--primary" data-generar-rapido="${id}" ${c.aprobados ? '' : 'disabled'}>Generar Contenidos</button>
      ${c.aprobados ? '' : '<p class="lab-etapa__estado">Aprueba al menos un ángulo para generar.</p>'}
    </div>`;
  }
  const btnLibre = modoUneq ? `<button type="button" class="btn btn--ghost" data-formatos-libres="${id}">Elegir formatos y cantidad</button>` : '';
  return `${modoUneq ? btnActivos(id) : ''}<div class="lab-etapa__acciones">${btnLibre}<button type="button" class="btn btn--primary" data-generar="${id}">Generar contenidos</button></div>`;
}

/* --- Paneles que se despliegan bajo las tarjetas (estrategia, ángulos, opciones, flujo) ---
   Solo hay uno abierto a la vez. Se minimizan al terminar su acción (guardar o generar) y vuelven a aparecer al pulsar
   de nuevo su botón; pulsar el botón con el panel abierto lo cierra. */

let panelAbierto = '';

function cerrarPaneles() {
  panelAbierto = '';
  ['lab-estrategia', 'lab-pagado'].forEach(id => { const c = document.getElementById(id); if (c) c.innerHTML = ''; });
}
// Devuelve false si el panel ya estaba abierto (y lo cierra); true si hay que abrirlo (cerrando el que hubiera).
function alternarPanel(clave) {
  if (panelAbierto === clave) { cerrarPaneles(); return false; }
  cerrarPaneles();
  panelAbierto = clave;
  return true;
}
function conectarCerrarPanel(cont) {
  cont.querySelectorAll('[data-cerrar-panel]').forEach(b => b.addEventListener('click', cerrarPaneles));
}
const BOTON_CERRAR_PANEL = '<button type="button" class="btn btn--ghost" data-cerrar-panel>Cerrar</button>';

/* --- Flujo de mensajes para el grupo de WhatsApp donde llegaron los leads ---
   Encuentro: ANTES de la SDV (conectar, recordar fecha y hora, aumentar la asistencia en vivo).
   Venta: DESPUÉS de la SDV (comunicar la oferta). Todo sale de la ficha «¡Mi SDV lista para despegar!»:
   al pulsar el botón se genera de inmediato (si hay varios flujos, antes se elige cuál). El Director define los flujos. */

let flujoElegido = '';

const ficha4Aprobada = () => !!(datos.fichas && datos.fichas.fase4 && datos.fichas.fase4.aprobada);
const tituloFicha4 = () => ((datos.preguntas || {}).fase4 || {}).titulo || '¡Mi SDV lista para despegar!';

function iniciarFlujo(etapa, btn) {
  etapaPanel = etapa === 'venta' ? 'venta' : 'encuentro';
  const esVenta = etapaPanel === 'venta';
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  const flujos = (datos.flujos || []).filter(f => f.etapa === etapaPanel);
  const titulo = esVenta ? 'Flujo de mensajes para tu grupo: después de tu SDV' : 'Flujo de mensajes para tu grupo: antes de tu SDV';

  // Sin la ficha de la SDV aprobada no hay fecha ni datos: se guía al alumno hacia ella.
  const conFecha = modoUneq && ((activaElegida(etapaPanel) || {}).respuestas || []).some(r => r.clave === 'fechaWebinar' && r.valor);
  if (modoUneq && !conFecha) {
    if (!alternarPanel('flujo-' + etapaPanel)) return;
    cont.innerHTML = `
      <div class="lab-estrategia lab-pagado">
        <h4>${titulo}</h4>
        <p>Los flujos salen de la fecha y la hora del webinar. Elige una estrategia SDV que las tenga.</p>
        <div class="lab-acciones-pieza">${BOTON_CERRAR_PANEL}</div>
      </div>`;
    conectarCerrarPanel(cont);
    return;
  }
  if (!modoUneq && !ficha4Aprobada()) {
    if (!alternarPanel('flujo-' + etapaPanel)) return;
    cont.innerHTML = `
      <div class="lab-estrategia lab-pagado">
        <h4>${titulo}</h4>
        <p>Para armar tu flujo necesito tu ficha <strong>«${esc(tituloFicha4())}»</strong> revisada y aprobada: de ahí salen la fecha, la hora y los datos de tu SDV.</p>
        <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-flujo-ficha">Ir a mi ficha</button>${BOTON_CERRAR_PANEL}</div>
      </div>`;
    conectarCerrarPanel(cont);
    document.getElementById('lab-flujo-ficha').addEventListener('click', () => {
      cerrarPaneles();
      const tarjeta = document.querySelector('[data-seccion="fase4"]');
      if (tarjeta) { tarjeta.scrollIntoView({ behavior: 'smooth', block: 'center' }); abrirEditorFicha('fase4', false); }
    });
    return;
  }

  // Un solo flujo: se genera al instante, sin pasos intermedios.
  if (flujos.length === 1) {
    cerrarPaneles();
    generarEtapa(etapaPanel, btn, { flujo: flujos[0].id });
    return;
  }

  // Varios flujos: se elige cuál (el panel se minimiza al generar).
  if (!alternarPanel('flujo-' + etapaPanel)) return;
  if (!flujos.some(f => f.id === flujoElegido)) flujoElegido = (flujos[0] || {}).id || '';
  const sdv = (!modoUneq && datos.sdv) || {};
  cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>${titulo}</h4>
      ${sdv.textoFecha ? `<p class="text-soft">Tu SDV: <strong>${esc(sdv.textoFecha)}</strong>. Cada mensaje sale con su día y su hora exactos.</p>` : ''}
      <h5>¿Qué flujo quieres crear?</h5>
      ${flujos.map(f => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-flujo" value="${esc(f.id)}" ${f.id === flujoElegido ? 'checked' : ''}> <span><strong>${esc(f.nombre)}</strong> <span class="text-soft">· ${esc(f.mensajes)} ${f.mensajes === 1 ? 'mensaje' : 'mensajes'} en ${esc(f.hasta - f.desde + 1)} ${f.hasta - f.desde === 0 ? 'día' : 'días'}</span></span></label>`).join('') || '<p class="text-soft">No hay flujos activos por ahora.</p>'}
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-flujo-generar" data-generar-pagado ${flujos.length ? '' : 'disabled'}>Generar flujo de mensajes</button>${BOTON_CERRAR_PANEL}</div>
    </div>`;
  conectarCerrarPanel(cont);
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  cont.querySelectorAll('input[name="lab-flujo"]').forEach(x => x.addEventListener('change', () => { flujoElegido = x.value; }));
  const generar = document.getElementById('lab-flujo-generar');
  generar.addEventListener('click', () => {
    const id = (cont.querySelector('input[name="lab-flujo"]:checked') || {}).value || '';
    if (id) generarEtapa(etapaPanel, generar, { flujo: id });
  });
}

/* --- Contenido pagado: ángulos comunicacionales (de 3 en 3) y creación de los contenidos --- */

let angulos = [];                 // lista actual de ángulos del alumno
const angulosElegidos = new Set(); // ids de los ángulos marcados para crear contenidos
let etapaPanel = 'encuentro';      // etapa del panel de ángulos / opciones que está abierto: 'encuentro' o 'venta'

// Laboratorio UNEQ, Atracción y Conexión: a quién le hablan los ángulos nuevos (un producto de la escalera o en general).
const productoElegido = {};
const conSelectorProducto = () => modoUneq && (etapaPanel === 'atraccion' || etapaPanel === 'conexion') && (datos.productosUneq || []).length > 0;
const htmlSelectorProducto = () => (!conSelectorProducto() ? '' : `
      <label class="lab-estrategia__campo"><span>¿A quién quieres hablarle con los ángulos nuevos?</span><select id="lab-ang-producto">
        <option value="">Cliente Soñado en general</option>
        ${datos.productosUneq.map(p => `<option value="${esc(p.id)}"${productoElegido[etapaPanel] === p.id ? ' selected' : ''}>En el momento de: ${esc(p.nombre)}</option>`).join('')}
      </select></label>`);
const paraQuien = a => (a.productoNombre ? ` <span class="lab-propuesta__angulo">${esc(a.productoNombre)}</span>` : '');

const llamarAngulos = async (accion, extra) => {
  const r = await estrategiaServidor(conFase({ accion, ...(['venta', 'atraccion', 'conexion'].includes(etapaPanel) ? { etapa: etapaPanel } : {}), ...(extra || {}) }));
  angulos = (r.data && r.data.angulos) || [];
  if (r.data && typeof r.data.usosHoy === 'number') {
    datos.usosHoy = r.data.usosHoy;
    const contador = document.getElementById('lab-contador');
    if (contador) contador.textContent = textoContador();
  }
  [...angulosElegidos].forEach(id => { const a = angulos.find(x => x.id === id); if (!a || !a.aprobado) angulosElegidos.delete(id); });
};

function htmlAngulo(a, editando) {
  if (editando) {
    return `
      <div class="lab-angulo lab-angulo--edicion" data-id="${esc(a.id)}">
        <div class="lab-angulo__cab"><span class="lab-angulo__num">Ángulo ${esc(a.numero)}</span></div>
        <label class="lab-estrategia__campo"><span>Título</span><input type="text" data-ang="titulo" maxlength="120" value="${esc(a.titulo)}"></label>
        <label class="lab-estrategia__campo"><span>Explicación</span><textarea data-ang="descripcion" rows="3" maxlength="600">${esc(a.descripcion)}</textarea></label>
        <p class="lab-error hidden" data-ang-error></p>
        <div class="lab-acciones-pieza">
          <button type="button" class="btn btn--primary" data-ang-act="guardar">Guardar cambios</button>
          <button type="button" class="btn btn--ghost" data-ang-act="cancelar">Cancelar</button>
        </div>
      </div>`;
  }
  return `
    <div class="lab-angulo ${a.aprobado ? 'lab-angulo--ok' : ''}" data-id="${esc(a.id)}">
      <div class="lab-angulo__cab" ${esAC() ? `data-ang-abrir="${esc(a.id)}" title="Tocar para cerrar"` : ''}><span class="lab-angulo__num">Ángulo ${esc(a.numero)}</span>${a.aprobado ? '<span class="lab-angulo__ok">Aprobado ✓</span>' : '<span class="lab-angulo__pend">Por aprobar</span>'}</div>
      <div class="lab-angulo__titulo">${esc(a.titulo)}${paraQuien(a)}</div>
      ${a.descripcion ? `<p class="lab-angulo__desc">${esc(a.descripcion)}</p>` : ''}
      <div class="lab-acciones-pieza">
        <button type="button" class="btn ${a.aprobado ? 'btn--ghost' : 'btn--primary'}" data-ang-act="aprobar">${a.aprobado ? 'Quitar aprobación' : 'Aprobar'}</button>
        <button type="button" class="btn btn--ghost" data-ang-act="editar">Editar</button>
        <button type="button" class="btn btn--ghost" data-ang-act="borrar">Borrar</button>
      </div>
    </div>`;
}

const ANGULOS_POR_PAGINA = 10;
let pagAng = 1;          // página de la lista (Atracción y Conexión)
let abiertoAng = null;   // el único ángulo con su caja abierta

// Lista apilada: una línea por ángulo (los más nuevos primero), de 10 en 10. Al tocar una línea se abre su caja y se cierra la anterior.
function htmlListaAC(editandoId) {
  const orden = [...angulos].sort((a, b) => b.numero - a.numero);
  if (editandoId) abiertoAng = editandoId;
  const paginas = Math.max(1, Math.ceil(orden.length / ANGULOS_POR_PAGINA));
  const ya = orden.findIndex(a => a.id === abiertoAng);
  if (editandoId && ya >= 0) pagAng = Math.floor(ya / ANGULOS_POR_PAGINA) + 1;
  pagAng = Math.min(Math.max(1, pagAng), paginas);
  const filas = orden.slice((pagAng - 1) * ANGULOS_POR_PAGINA, pagAng * ANGULOS_POR_PAGINA).map(a => (a.id === abiertoAng
    ? htmlAngulo(a, a.id === editandoId)
    : `<button type="button" class="lab-angrow ${a.aprobado ? 'lab-angrow--ok' : ''}" data-ang-abrir="${esc(a.id)}">
        <span class="lab-angulo__num">Ángulo ${esc(a.numero)}</span>
        <span class="lab-angrow__t">${esc(a.titulo)}${paraQuien(a)}</span>
        ${a.aprobado ? '<span class="lab-angulo__ok">Aprobado ✓</span>' : '<span class="lab-angulo__pend">Por aprobar</span>'}
        <span class="lab-angrow__f" aria-hidden="true">▾</span>
      </button>`)).join('');
  const paginador = paginas > 1 ? `
    <div class="lab-pager">
      <button type="button" class="btn btn--ghost" data-ang-pag="-1" ${pagAng <= 1 ? 'disabled' : ''}>‹ Más nuevos</button>
      <span>Página ${pagAng} de ${paginas}</span>
      <button type="button" class="btn btn--ghost" data-ang-pag="1" ${pagAng >= paginas ? 'disabled' : ''}>Más antiguos ›</button>
    </div>` : '';
  return `<p class="text-soft lab-angulos__total">Tienes ${orden.length} ángulo${orden.length === 1 ? '' : 's'}. Toca uno para ver el detalle.</p><div class="lab-angrows">${filas}</div>${paginador}`;
}

// Mantiene al día los botones de la tarjeta (Definir / Gestionar Ángulos y Generar Contenidos) mientras se gestionan los ángulos.
function refrescarTarjetaAC(etapa) {
  const card = document.querySelector(`.lab-etapa[data-etapa="${etapa}"]`);
  const acciones = card && card.querySelector('.lab-etapa__acciones');
  if (!acciones) return;
  acciones.outerHTML = botonesEtapa(etapa, datos.etapas[etapa]);
  conectarBotonesAC(card);
}

function conectarBotonesAC(el) {
  el.querySelectorAll('[data-angulos-ac]').forEach(b => b.addEventListener('click', () => abrirPagado(b.dataset.angulosAc)));
  el.querySelectorAll('[data-generar-rapido]').forEach(b => b.addEventListener('click', () => generarRapidoAC(b.dataset.generarRapido, b)));
  el.querySelectorAll('[data-ideas-open]').forEach(b => b.addEventListener('click', () => abrirIdeas()));
  el.querySelectorAll('[data-venta-open]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.ventaOpen === 'generar') generarEtapa('venta', b, { medios: mediosVentaOpenGuardados() });
    else abrirVentaOpen();
  }));
}

// «Generar Contenidos» de la tarjeta: un clic, con los últimos ángulos y formatos que se usaron.
async function generarRapidoAC(etapa, btn) {
  const resultado = document.getElementById('lab-resultado');
  cerrarPaneles();
  btn.disabled = true;
  try {
    const r = await estrategiaServidor(conFase({ accion: 'angulosListar', etapa }));
    const aprobados = ((r.data && r.data.angulos) || []).filter(a => a.aprobado);
    const g = leerSeleccionGuardadaAC(etapa);
    if (etapa === 'encuentro' && datos.programa === 'open') {
      // OPEN: el tipo (orgánico o pagado) y el mix son los últimos que se usaron; la primera vez, orgánico con un mix aleatorio.
      const tipoOpen = g && g.tipo ? g.tipo : 'organico';
      const permitidosOpen = formatosOpen(tipoOpen);
      const formatosOpenElegidos = g && g.formatos.length === 3 ? g.formatos : formatosAleatorios(permitidosOpen);
      const ceroOpen = conAnguloCero(etapa) && !!g && g.sel.includes(ID_ANGULO_CERO);
      if (ceroOpen) await revisarBaul();
      const piezasOpen = planPiezasAC(aprobados, g ? g.sel : [], formatosOpenElegidos, permitidosOpen, ceroOpen && hayHistorias ? [ANGULO_CERO] : []);
      if (!piezasOpen.length) {
        datos.angulosAC = { ...(datos.angulosAC || {}), [etapa]: { total: (r.data.angulos || []).length, aprobados: 0 } };
        refrescarTarjetaAC(etapa);
        return;
      }
      const usaPalabra = tipoOpen === 'organico' && piezasOpen.some(p => ['reel', 'carrusel', 'imagen', 'historia'].includes(p.formato));
      if (usaPalabra && !((datos.estrategiaOpen || {}).palabra)) {   // falta la palabra clave: se abre el panel, que la propone
        btn.disabled = false;
        abrirPagado('encuentro');
        return;
      }
      await generarEtapa(etapa, btn, { tipoOpen, piezasOpen });
      return;
    }
    const permitidos = (datos.etapas[etapa] || {}).formatos || ['reel'];
    const usaCero = conAnguloCero(etapa) && !!g && g.sel.includes(ID_ANGULO_CERO);
    if (usaCero) await revisarBaul();
    const piezasAC = planPiezasAC(aprobados, g ? g.sel : [], g ? g.formatos : [], permitidos, usaCero && hayHistorias ? [ANGULO_CERO] : []);
    if (!piezasAC.length) {
      datos.angulosAC = { ...(datos.angulosAC || {}), [etapa]: { total: (r.data.angulos || []).length, aprobados: 0 } };
      refrescarTarjetaAC(etapa);
      return;
    }
    if (modoUneq) {   // lo último que se eligió; si el total no sirve, se abre el panel para ajustarlo
      const planAC = planUneqAC(aprobados, g ? g.sel : [], g ? g.cant : {}, permitidos);
      const total = totalPlanAC(planAC);
      if (!total || total > MAX_PIEZAS_UNEQ_AC) { btn.disabled = false; abrirPagado(etapa); return; }
      await generarEtapa(etapa, btn, { planAC });
      return;
    }
    await generarEtapa(etapa, btn, { piezasAC });
  } catch (err) {
    if (resultado) resultado.innerHTML = `<p class="lab-error">${esc(mensajeError(err, 'No se pudieron generar los contenidos. Intenta de nuevo.'))}</p>`;
  } finally {
    btn.disabled = false;
  }
}

function pintarAngulos(editandoId) {
  const lista = document.getElementById('lab-angulos-lista');
  if (!lista) return;
  if (esAC()) {
    datos.angulosAC = { ...(datos.angulosAC || {}), [etapaPanel]: { total: angulos.length, aprobados: angulos.filter(a => a.aprobado).length } };
    refrescarTarjetaAC(etapaPanel);
  }
  lista.innerHTML = !angulos.length
    ? '<p class="text-soft">Aún no tienes ángulos. Crea los primeros 3 y revísalos: puedes editarlos, borrarlos y aprobarlos antes de generar contenidos.</p>'
    : esAC() ? htmlListaAC(editandoId)
    : angulos.map(a => htmlAngulo(a, a.id === editandoId)).join('');
  if (esAC()) pintarOpcionesAC(); else pintarOpcionesPagado();
}

/* --- Atracción y Conexión: cada clic crea 3 contenidos; cada uno con su ángulo aprobado y su formato --- */

const esEncuentroOpen = () => etapaPanel === 'encuentro' && datos.programa === 'open';
const esAC = () => etapaPanel === 'atraccion' || etapaPanel === 'conexion' || esEncuentroOpen();
const claveSeleccionAC = etapa => `uneq-lab-ac-${alumnoIdActual || 'yo'}-${etapa}`;
function leerSeleccionGuardadaAC(etapa) {
  try {
    const g = JSON.parse(localStorage.getItem(claveSeleccionAC(etapa)) || 'null');
    if (g && Array.isArray(g.sel) && Array.isArray(g.formatos)) return { cant: g.cant || {}, sel: g.sel.filter(x => typeof x === 'string').slice(0, maxAngulosAC()), formatos: g.formatos.slice(0, 3).map(String), tipo: g.tipo === 'pagado' ? 'pagado' : 'organico' };
  } catch (e) { /* sin almacenamiento: se usa lo de siempre */ }
  return null;
}
function guardarSeleccionAC(etapa) {
  try { localStorage.setItem(claveSeleccionAC(etapa), JSON.stringify({ sel: selAC.sel, formatos: selAC.formatos, tipo: selAC.tipo || 'organico', cant: selAC.cant })); } catch (e) { /* no pasa nada */ }
}
const NOMBRES_FORMATO_OPEN = { reel: 'Reel', carrusel: 'Carrusel', imagen: 'Imagen estática', historia: 'Story', wsp_grupo: 'WhatsApp a grupos antiguos', wsp_privado: 'WhatsApp privado' };
const formatosOpen = tipo => ((datos.formatosEncuentroOpen || {})[tipo === 'pagado' ? 'pagado' : 'organico']) || ['reel'];
const formatosAleatorios = permitidos => [0, 1, 2].map(() => permitidos[Math.floor(Math.random() * permitidos.length)]);
// Los 3 contenidos (formato + ángulo) según lo elegido: ninguno = últimos 3 aprobados; uno = 3 de ese; 2 o 3 = 1 por ángulo.
function planPiezasAC(aprobados, sel, formatos, permitidos, extras = []) {
  const disponibles = [...extras, ...aprobados];
  const elegidos = (sel || []).map(id => disponibles.find(a => a.id === id)).filter(Boolean).slice(0, 3);
  const usados = elegidos.length ? elegidos : aprobados.slice(-3);   // el ángulo 0 solo entra si se elige
  if (!usados.length) return [];
  const fs3 = [0, 1, 2].map(i => (permitidos.includes((formatos || [])[i]) ? formatos[i] : permitidos[0]));
  return [0, 1, 2].map(i => ({ formato: fs3[i], angulo: (elegidos.length === 1 ? elegidos[0] : usados[i % usados.length]).id }));
}

/* UNEQ: en vez de 3 contenidos fijos, se elige cuántos de cada formato quiere por cada ángulo. */
const MAX_PIEZAS_UNEQ_AC = 24;
const maxAngulosAC = () => (modoUneq ? 6 : 3);
// Sin nada guardado para un ángulo: 1 del primer formato de la etapa.
const cantidadesAC = (cant, id, permitidos) => Object.fromEntries(permitidos.map((f, i) => {
  const n = ((cant || {})[id] || {})[f];
  return [f, Number.isInteger(n) && n >= 0 && n <= 6 ? n : (i ? 0 : 1)];
}));
// Los ángulos a usar (los elegidos o, si no eligió, los últimos 3 aprobados) con sus cantidades.
function planUneqAC(aprobados, sel, cant, permitidos) {
  const elegidos = (sel || []).map(id => aprobados.find(a => a.id === id)).filter(Boolean);
  return (elegidos.length ? elegidos : aprobados.slice(-3)).map(a => ({ angulo: a.id, cantidades: cantidadesAC(cant, a.id, permitidos) }));
}
const totalPlanAC = plan => plan.reduce((n, p) => n + Object.values(p.cantidades).reduce((x, y) => x + y, 0), 0);

let selAC = null;   // { sel: [ids elegidos, máx. 3], formatos: [f, f, f], abierto: bool, buscar: texto, aviso: texto }
function reiniciarSeleccionAC() {
  const g = leerSeleccionGuardadaAC(etapaPanel);
  const tipo = g && g.tipo ? g.tipo : 'organico';
  const porDefecto = esEncuentroOpen() ? formatosAleatorios(formatosOpen(tipo)) : ['reel', 'reel', 'reel'];   // en OPEN, por defecto el mix es aleatorio
  selAC = { sel: g ? g.sel : [], formatos: g && g.formatos.length === 3 ? g.formatos : porDefecto, cant: (g && g.cant) || {}, tipo, abierto: false, buscar: '', aviso: '' };
}

const normalizarBusqueda = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function fechaAngulo(a) {
  if (!a || !a.creadoEn) return '';
  const d = new Date(a.creadoEn);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}
// Ángulos aprobados que cumplen la búsqueda (por tema, número o fecha), los más nuevos primero.
function angulosFiltradosAC(aprobados, texto) {
  const q = normalizarBusqueda(texto).trim();
  const nuevos = [...aprobados].sort((x, y) => y.numero - x.numero);
  if (!q) return nuevos;
  return nuevos.filter(a => normalizarBusqueda(`${a.numero} ángulo ${a.numero} ${a.titulo} ${a.descripcion} ${fechaAngulo(a)}`).includes(q));
}
function htmlOpcionesAC(aprobados) {
  const lista = angulosFiltradosAC(aprobados, selAC.buscar);
  if (!lista.length) return '<p class="text-soft">No encontré ángulos con esa búsqueda.</p>';
  return lista.map(a => {
    const puesto = selAC.sel.includes(a.id);
    return `<button type="button" class="lab-ac__op ${puesto ? 'lab-ac__op--sel' : ''}" data-ac-elegir="${esc(a.id)}" aria-pressed="${puesto}">
      <span class="lab-ac__op-t"><strong>Ángulo ${esc(a.numero)}:</strong> ${esc(a.titulo)}${paraQuien(a)}</span>
      <span class="lab-ac__op-f">${puesto ? '✓ ' : ''}${esc(fechaAngulo(a))}</span>
    </button>`;
  }).join('');
}

function pintarOpcionesAC() {
  const cont = document.getElementById('lab-pagado-opciones');
  if (!cont) return;
  if (!selAC) reiniciarSeleccionAC();
  const aprobados = angulos.filter(a => a.aprobado);
  const open = esEncuentroOpen();
  const permitidos = open ? formatosOpen(selAC.tipo) : ((datos.etapas[etapaPanel] || {}).formatos || ['reel']);
  const nombreFormato = f => (open ? NOMBRES_FORMATO_OPEN[f] : (datos.formatos[f] || {}).nombre) || f;
  const hayCero = conAnguloCero(etapaPanel);
  if (hayCero && hayHistorias === null) revisarBaul().then(() => { if (esAC()) pintarOpcionesAC(); });
  const disponibles = hayCero && hayHistorias !== false ? [ANGULO_CERO, ...aprobados] : aprobados;
  selAC.sel = selAC.sel.filter(id => disponibles.some(a => a.id === id)).slice(0, maxAngulosAC());
  // Ninguno elegido = los últimos 3 aprobados. Uno = 3 contenidos de ese ángulo. Dos o tres = 1 por ángulo.
  const elegidos = selAC.sel.map(id => disponibles.find(a => a.id === id));
  const usados = elegidos.length ? elegidos : aprobados.slice(-3);
  const anguloDe = i => (elegidos.length === 1 ? elegidos[0] : usados[i % usados.length]);
  selAC.formatos = selAC.formatos.map(f => (permitidos.includes(f) ? f : permitidos[0]));
  guardarSeleccionAC(etapaPanel);
  // Con el ángulo 0 elegido se puede crear aunque todavía no haya ángulos aprobados (espera a saber si hay historias).
  const puede = usados.length > 0 && (hayHistorias === true || !selAC.sel.includes(ID_ANGULO_CERO));
  const ceroPuesto = selAC.sel.includes(ID_ANGULO_CERO);
  const htmlCero = !hayCero ? '' : `
    <button type="button" class="lab-ac__op lab-ac__cero ${ceroPuesto ? 'lab-ac__op--sel' : ''}" data-ac-cero aria-pressed="${ceroPuesto}" ${hayHistorias ? '' : 'disabled'}>
      <span class="lab-ac__op-t"><strong>Ángulo 0:</strong> Mi historia 📖</span>
      <span class="lab-ac__op-f">${ceroPuesto ? '✓ ' : ''}${hayHistorias ? 'Desde tu Baúl' : hayHistorias === false ? 'Agrega una historia en tu Baúl para activarlo' : 'Revisando tu Baúl…'}</span>
    </button>`;
  const varios = permitidos.length > 1;
  const tieneReel = permitidos.includes('reel'), tieneCarrusel = permitidos.includes('carrusel');
  const palabraOpen = ((datos.estrategiaOpen || {}).palabra) || '';
  const usaPalabra = open && selAC.tipo === 'organico' && selAC.formatos.some(f => ['reel', 'carrusel', 'imagen', 'historia'].includes(f));
  const htmlTipoOpen = open ? `
    <h5>¿Cómo vas a invitar?</h5>
    <div class="lab-acciones-pieza lab-ac__presets">
      <button type="button" class="btn ${selAC.tipo === 'organico' ? 'btn--primary' : 'btn--ghost'}" data-ac-tipo="organico" aria-pressed="${selAC.tipo === 'organico'}">Orgánico</button>
      <button type="button" class="btn ${selAC.tipo === 'pagado' ? 'btn--primary' : 'btn--ghost'}" data-ac-tipo="pagado" aria-pressed="${selAC.tipo === 'pagado'}">Pagado</button>
    </div>
    <p class="text-soft lab-pagado__nota">${selAC.tipo === 'pagado' ? 'Para anuncios: Reels o Imagen estática, con un botón para unirse a la comunidad.' : 'Para tus redes y tus chats: la gente comenta una palabra y recibe la invitación, o recibe el link directo en WhatsApp.'}</p>` : '';
  const htmlPalabraOpen = usaPalabra ? `
    <h5>Palabra clave</h5>
    <p class="text-soft lab-pagado__nota">La gente comentará esta palabra para recibir la invitación. Puedes cambiarla.</p>
    <div class="lab-acciones-pieza">
      <input type="text" id="lab-ac-palabra" maxlength="30" value="${esc(palabraOpen)}" placeholder="Ej.: COMUNIDAD" style="max-width:220px;">
      <button type="button" class="btn btn--ghost" data-ac-palabra="proponer">${palabraOpen ? 'Proponer otra con IA' : 'Proponer con IA'}</button>
      <button type="button" class="btn btn--ghost" data-ac-palabra="guardar">Guardar palabra</button>
    </div>
    <p class="lab-error hidden" id="lab-ac-palabra-error"></p>` : '';

  const slots = [0, 1, 2].map(i => {
    const a = puede ? anguloDe(i) : null;
    return `<div class="lab-ac__slot">
      <span class="lab-ac__num">Contenido ${i + 1}</span>
      <span class="lab-ac__ang">${a ? `Ángulo ${esc(a.numero)}: ${esc(a.titulo)}` : '—'}</span>
      ${varios
        ? `<select data-ac-formato="${i}">${permitidos.map(f => `<option value="${esc(f)}" ${selAC.formatos[i] === f ? 'selected' : ''}>${esc(nombreFormato(f))}</option>`).join('')}</select>`
        : `<span class="lab-chip">${esc(nombreFormato(permitidos[0]))}</span>`}
    </div>`;
  }).join('');

  const planLibreAC = modoUneq ? planUneqAC(aprobados, selAC.sel, selAC.cant, permitidos) : null;
  const total = modoUneq ? totalPlanAC(planLibreAC) : 3;
  const resumen = !elegidos.length
    ? 'No elegiste ninguno: usaré tus 3 últimos ángulos.'
    : modoUneq ? 'Usaré los ángulos elegidos.' : elegidos.length === 1 ? 'Haré los 3 contenidos con este ángulo.' : 'Haré 1 contenido por cada ángulo elegido.';
  const filasLibres = !modoUneq ? '' : planLibreAC.map(p => {
    const a = aprobados.find(x => x.id === p.angulo);
    return `<div class="lab-ac__slot">
      <span class="lab-ac__ang">Ángulo ${esc(a.numero)}: ${esc(a.titulo)}</span>
      ${permitidos.map(f => `<label class="lab-ac__cant">${esc(nombreFormato(f))} <select data-ac-cant="${esc(f)}" data-ang="${esc(a.id)}">${[0, 1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${p.cantidades[f] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}
    </div>`;
  }).join('');
  const htmlCantidades = `
    <h5>¿Cuántos quieres de cada ángulo?</h5>
    <div class="lab-ac__slots">${filasLibres}</div>
    <p class="text-soft lab-pagado__nota">${total > MAX_PIEZAS_UNEQ_AC ? `Son ${total}: el máximo por vez es ${MAX_PIEZAS_UNEQ_AC}. Baja alguna cantidad.` : `Se crearán ${total} contenido${total === 1 ? '' : 's'} (máximo ${MAX_PIEZAS_UNEQ_AC} por vez) y gasta 1 generación.`}</p>`;

  cont.innerHTML = `
    <h5>¿Con qué ángulo?</h5>
    ${htmlCero}
    ${aprobados.length || elegidos.length ? `
      <button type="button" class="btn btn--ghost lab-ac__abrir" data-ac-abrir aria-expanded="${selAC.abierto}">${selAC.abierto ? 'Cerrar la lista ▴' : 'Elegir ángulos ▾'}</button>
      ${selAC.abierto ? `
        <div class="lab-ac__picker">
          <input type="search" class="lab-ac__buscar" data-ac-buscar placeholder="Buscar por tema, número o fecha (ej.: 17/12)" value="${esc(selAC.buscar)}" autocomplete="off">
          <div class="lab-ac__opciones" data-ac-opciones>${htmlOpcionesAC(aprobados)}</div>
        </div>` : ''}
      ${selAC.aviso ? `<p class="lab-ac__aviso">${esc(selAC.aviso)}</p>` : ''}
      <div class="lab-ac__elegidos">
        ${elegidos.length
          ? elegidos.map(a => `<button type="button" class="lab-ac__chip" data-ac-quitar="${esc(a.id)}" title="Quitar este ángulo">Ángulo ${esc(a.numero)}: ${esc(a.titulo)} <span aria-hidden="true">✕</span></button>`).join('')
          : ''}
        <p class="text-soft lab-ac__resumen">${esc(resumen)} <span>(Puedes elegir hasta ${maxAngulosAC()}.)</span></p>
      </div>`
      : '<p class="text-soft">Aprueba al menos un ángulo para poder elegirlo aquí.</p>'}
    ${htmlTipoOpen}
    ${modoUneq ? (puede ? htmlCantidades : '') : `
    <h5>¿Qué formato quieres?</h5>
    ${open ? `
      <div class="lab-acciones-pieza lab-ac__presets">
        <button type="button" class="btn btn--ghost" data-ac-preset="aleatorio">Mezcla al azar</button>
        <button type="button" class="btn btn--ghost" data-ac-preset="todos">Uno solo para los 3</button>
      </div>` : ''}
    ${!open && varios && tieneReel && tieneCarrusel ? `
      <div class="lab-acciones-pieza lab-ac__presets">
        <button type="button" class="btn btn--ghost" data-ac-preset="reel,reel,reel">3 Reels</button>
        <button type="button" class="btn btn--ghost" data-ac-preset="carrusel,carrusel,carrusel">3 Carruseles</button>
        <button type="button" class="btn btn--ghost" data-ac-preset="reel,carrusel,reel">Mezclado</button>
      </div>` : ''}
    <div class="lab-ac__slots">${slots}</div>
    ${htmlPalabraOpen}
    <p class="text-soft lab-pagado__nota">Cada clic crea 3 contenidos y gasta 1 generación. ${tieneCarrusel && varios ? 'Los carruseles tienen 10 láminas y la última invita a guardar, comentar o compartir.' : ''}</p>`}
    ${puede ? '' : '<p class="text-soft lab-pagado__nota">El botón se activa cuando tengas al menos un ángulo aprobado.</p>'}
    <button type="button" class="btn btn--primary lab-ac__generar" id="lab-ac-generar" data-generar-pagado ${puede && total > 0 && total <= MAX_PIEZAS_UNEQ_AC ? '' : 'disabled'}>Generar contenidos</button>`;

  cont.querySelector('[data-ac-cero]')?.addEventListener('click', () => {
    if (selAC.sel.includes(ID_ANGULO_CERO)) { selAC.sel = selAC.sel.filter(x => x !== ID_ANGULO_CERO); selAC.aviso = ''; }
    else if (selAC.sel.length >= maxAngulosAC()) selAC.aviso = `Puedes elegir hasta ${maxAngulosAC()} ángulos. Quita uno de abajo para elegir otro.`;
    else { selAC.sel.push(ID_ANGULO_CERO); selAC.aviso = ''; }
    pintarOpcionesAC();
  });
  const abrir = cont.querySelector('[data-ac-abrir]');
  if (abrir) abrir.addEventListener('click', () => { selAC.abierto = !selAC.abierto; selAC.aviso = ''; pintarOpcionesAC(); });
  const buscar = cont.querySelector('[data-ac-buscar]');
  if (buscar) buscar.addEventListener('input', () => {
    selAC.buscar = buscar.value;
    cont.querySelector('[data-ac-opciones]').innerHTML = htmlOpcionesAC(aprobados);   // solo la lista: el cursor no se pierde
  });
  const opciones = cont.querySelector('[data-ac-opciones]');
  if (opciones) opciones.addEventListener('click', ev => {
    const b = ev.target.closest('[data-ac-elegir]');
    if (!b) return;
    const id = b.dataset.acElegir;
    if (selAC.sel.includes(id)) { selAC.sel = selAC.sel.filter(x => x !== id); selAC.aviso = ''; }
    else if (selAC.sel.length >= maxAngulosAC()) { selAC.aviso = `Puedes elegir hasta ${maxAngulosAC()} ángulos. Quita uno de abajo para elegir otro.`; }
    else { selAC.sel.push(id); selAC.aviso = ''; }
    const pos = opciones.scrollTop;
    pintarOpcionesAC();
    const nuevas = document.querySelector('#lab-pagado-opciones [data-ac-opciones]');
    if (nuevas) nuevas.scrollTop = pos;
  });
  cont.querySelectorAll('[data-ac-quitar]').forEach(b => b.addEventListener('click', () => { selAC.sel = selAC.sel.filter(x => x !== b.dataset.acQuitar); selAC.aviso = ''; pintarOpcionesAC(); }));
  cont.querySelectorAll('[data-ac-formato]').forEach(s => s.addEventListener('change', () => { selAC.formatos[Number(s.dataset.acFormato)] = s.value; }));
  cont.querySelectorAll('[data-ac-cant]').forEach(s => s.addEventListener('change', () => {
    const id = s.dataset.ang;
    selAC.cant = { ...selAC.cant, [id]: { ...cantidadesAC(selAC.cant, id, permitidos), [s.dataset.acCant]: Number(s.value) } };
    pintarOpcionesAC();
  }));
  cont.querySelectorAll('[data-ac-preset]').forEach(b => b.addEventListener('click', () => {
    const p = b.dataset.acPreset;
    if (p === 'aleatorio') selAC.formatos = formatosAleatorios(permitidos);
    else if (p === 'todos') selAC.formatos = [selAC.formatos[0], selAC.formatos[0], selAC.formatos[0]];
    else selAC.formatos = p.split(',');
    pintarOpcionesAC();
  }));
  cont.querySelectorAll('[data-ac-tipo]').forEach(b => b.addEventListener('click', () => {
    if (selAC.tipo === b.dataset.acTipo) return;
    selAC.tipo = b.dataset.acTipo;
    selAC.formatos = formatosAleatorios(formatosOpen(selAC.tipo));   // al cambiar de tipo, el mix vuelve a ser aleatorio
    pintarOpcionesAC();
  }));
  const errPalabra = msg => { const e = document.getElementById('lab-ac-palabra-error'); if (e) { e.textContent = msg || ''; e.classList.toggle('hidden', !msg); } };
  cont.querySelectorAll('[data-ac-palabra]').forEach(b => b.addEventListener('click', async () => {
    const campo = document.getElementById('lab-ac-palabra');
    errPalabra('');
    b.disabled = true;
    try {
      if (b.dataset.acPalabra === 'proponer') {
        const r = await estrategiaServidor(conFase({ accion: 'proponer' }));
        campo.value = (r.data && r.data.palabra) || campo.value;
      }
      const palabra = campo.value.trim();
      if (!palabra) { errPalabra('Escribe una palabra clave.'); b.disabled = false; return; }
      const g = await estrategiaServidor(conFase({ accion: 'guardar', palabra }));
      datos.estrategiaOpen = (g.data && g.data.estrategia) || { ...(datos.estrategiaOpen || {}), palabra: palabra.toUpperCase() };
      pintarOpcionesAC();
    } catch (ex) { errPalabra(mensajeError(ex, 'No se pudo guardar la palabra. Intenta de nuevo.')); b.disabled = false; }
  }));
  const btn = cont.querySelector('#lab-ac-generar');
  btn.addEventListener('click', () => {
    if (!puede) return;
    if (open) {
      if (usaPalabra && !palabraOpen) { errPalabra('Primero propón o escribe tu palabra clave y guárdala.'); return; }
      const piezasOpen = [0, 1, 2].map(i => ({ formato: selAC.formatos[i], angulo: anguloDe(i).id }));
      generarEtapa(etapaPanel, btn, { tipoOpen: selAC.tipo, piezasOpen });
      return;
    }
    if (modoUneq) { generarEtapa(etapaPanel, btn, { planAC: planLibreAC }); return; }
    const piezasAC = [0, 1, 2].map(i => ({ formato: selAC.formatos[i], angulo: anguloDe(i).id }));
    generarEtapa(etapaPanel, btn, { piezasAC });
  });
}

function pintarOpcionesPagado() {
  const cont = document.getElementById('lab-pagado-opciones');
  if (!cont) return;
  const recetas = recetasDisponibles('pagado');
  const aprobados = angulos.filter(a => a.aprobado);
  const recetaPrevia = (cont.querySelector('input[name="lab-receta"]:checked') || {}).value || (recetas[0] || [])[0];
  const planPrevio = modoUneq && cont.querySelector('[data-formato]') ? leerPlanLibre(cont) : null;
  cont.innerHTML = `
    ${modoUneq ? htmlSelectorFormatos(planPrevio) : '<h5>¿Qué quieres crear?</h5>'}
    ${modoUneq ? '' : recetas.map(([id, r]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-receta" value="${esc(id)}" ${id === recetaPrevia ? 'checked' : ''}> <span><strong>${esc(r.nombre)}</strong>${r.descripcion ? ` <span class="text-soft">· ${esc(r.descripcion)}</span>` : ''}</span></label>`).join('') || '<p class="text-soft">No hay opciones activas por ahora.</p>'}
    <h5>¿Con qué ángulos?</h5>
    ${aprobados.length
      ? aprobados.map(a => `<label class="lab-estrategia__opcion"><input type="checkbox" data-ang-sel value="${esc(a.id)}" ${angulosElegidos.has(a.id) ? 'checked' : ''}> <span><strong>Ángulo ${esc(a.numero)}:</strong> ${esc(a.titulo)}${paraQuien(a)}</span></label>`).join('')
      : '<p class="text-soft">Aprueba al menos un ángulo para poder elegirlo aquí.</p>'}
    <p class="text-soft lab-pagado__nota">Si eliges más de un ángulo, los contenidos se reparten lo más parejo posible entre ellos.</p>
    <button type="button" class="btn btn--primary" id="lab-pagado-generar" data-generar-pagado ${(modoUneq || recetas.length) && aprobados.length ? '' : 'disabled'}>Generar contenidos</button>`;
  cont.querySelectorAll('[data-ang-sel]').forEach(c => c.addEventListener('change', () => { if (c.checked) angulosElegidos.add(c.value); else angulosElegidos.delete(c.value); }));
  const btn = cont.querySelector('#lab-pagado-generar');
  btn.addEventListener('click', () => {
    const receta = (cont.querySelector('input[name="lab-receta"]:checked') || {}).value || '';
    if (!angulosElegidos.size) { alert('Elige al menos un ángulo aprobado.'); return; }
    if (modoUneq) {
      const plan = leerPlanLibre(cont);
      if (!plan.length) { alert('Elige al menos un formato.'); return; }
      generarEtapa(etapaPanel, btn, { plan, angulos: [...angulosElegidos] });
      return;
    }
    generarEtapa(etapaPanel, btn, { receta, angulos: [...angulosElegidos] });
  });
}

// Las opciones (recetas) que se ofrecen: las de la etapa abierta y, en Venta, solo las del destino que eligió el alumno.
function recetasDisponibles(tipo) {
  return Object.entries(datos.recetas || {}).filter(([, r]) => {
    if (r.tipo !== tipo) return false;
    if (etapaPanel === 'venta') return r.etapa === 'venta' && datos.estrategiaVenta && r.destino === datos.estrategiaVenta.destino;
    if (datos.programa === 'open') return r.etapa === 'open';   // en OPEN, Encuentro tiene sus propias opciones
    return (r.etapa || 'encuentro') === 'encuentro';
  });
}

/* --- Formatos y cantidades libres (solo Laboratorio UNEQ): reemplazan a las recetas --- */

// `previo`: lista [{formato, cantidad}] ya elegida (para no perderla al repintar); sin ella se marcan los formatos de la etapa.
function htmlSelectorFormatos(previo, etapaId) {
  const porDefecto = ((datos.etapas[etapaId || etapaPanel] || {}).formatos) || [];
  const mapa = new Map((previo && previo.length ? previo : porDefecto.map(f => ({ formato: f, cantidad: 2 }))).map(p => [p.formato, p.cantidad]));
  return `
    <h5>¿Qué formatos quieres y cuántos de cada uno?</h5>
    <div class="luneq-formatos">${Object.keys(datos.formatos).filter(f => !datos.formatos[f].etapa || datos.formatos[f].etapa === (etapaId || etapaPanel)).map(f => `
      <div class="luneq-formato">
        <label class="luneq-formato__check"><input type="checkbox" data-formato="${esc(f)}" ${mapa.has(f) ? 'checked' : ''}> ${esc((datos.formatos[f] || {}).nombre || f)}</label>
        <label class="luneq-formato__cant">Cantidad <select data-cantidad="${esc(f)}">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === (mapa.get(f) || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>`).join('')}</div>`;
}
function leerPlanLibre(cont) {
  return [...cont.querySelectorAll('[data-formato]:checked')].map(c => ({ formato: c.dataset.formato, cantidad: Number(cont.querySelector(`[data-cantidad="${c.dataset.formato}"]`).value) || 2 }));
}

// Atracción y Conexión: además del clic de siempre, se pueden elegir los formatos y la cantidad.
function abrirFormatosLibres(etapaId) {
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  if (!alternarPanel('libre-' + etapaId)) return;
  cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>${esc((datos.etapas[etapaId] || {}).nombre || '')}: elige tus formatos</h4>
      ${htmlSelectorFormatos(null, etapaId)}
      <p class="lab-error hidden" id="lab-libre-error"></p>
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-libre-generar" data-generar-pagado>Generar contenidos</button>${BOTON_CERRAR_PANEL}</div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  conectarCerrarPanel(cont);
  cont.querySelector('#lab-libre-generar').addEventListener('click', (ev) => {
    const plan = leerPlanLibre(cont);
    if (!plan.length) { const e = cont.querySelector('#lab-libre-error'); e.textContent = 'Elige al menos un formato.'; e.classList.remove('hidden'); return; }
    generarEtapa(etapaId, ev.currentTarget, { plan });
  });
}

async function abrirPagado(etapa) {
  etapaPanel = etapa === 'venta' || etapa === 'atraccion' || etapa === 'conexion' ? etapa : 'encuentro';
  angulosElegidos.clear();
  angulos = [];
  if (esAC()) reiniciarSeleccionAC();
  pagAng = 1;
  abiertoAng = null;
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  if (!alternarPanel('pagado-' + etapaPanel)) return;
  const esVenta = etapaPanel === 'venta';
  cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>${esAC() ? `${esc((datos.etapas[etapaPanel] || {}).nombre || '')}: tus ángulos` : esVenta ? 'Contenido pagado de Venta: tus ángulos' : 'Contenido pagado: tus ángulos'}</h4>
      <p class="text-soft">${esEncuentroOpen()
        ? 'Un ángulo es un enfoque para que quieran sumarse a tu comunidad de WhatsApp. La IA los crea de a 3 con lo que compartiste sobre tu Cliente Soñado y con la promesa de tu comunidad. Revísalos, edítalos o bórralos y aprueba los que quieras usar. Se guardan, así que no tienes que repetirlos cada vez.'
        : esAC()
        ? 'Un ángulo es el enfoque de tus contenidos: una forma distinta de hablarle a tu Cliente Soñado. La IA los crea de a 3 con lo que compartiste sobre ti y sobre él. Revísalos, edítalos o bórralos y aprueba los que quieras usar. Se guardan para siempre: puedes volver a usarlos cuando quieras. Crear ángulos nuevos gasta 1 generación; usar un ángulo que ya tienes no gasta nada.'
        : esVenta
        ? 'Un ángulo es un enfoque para vender tu producto: una forma distinta de mostrar su promesa y su valor a tu Cliente Soñado. La IA los crea de a 3 a partir de tu producto, y se numeran seguidos. Son distintos de los de Encuentro. Revísalos, edítalos o bórralos, y aprueba los que quieras usar.'
        : datos.programa === 'open'
          ? 'Un ángulo es un enfoque para que quieran sumarse a tu comunidad de WhatsApp: una forma distinta de mostrar el valor de pertenecer a ella. La IA los crea de a 3 con lo que compartiste sobre tu Cliente Soñado, y se numeran seguidos. Revísalos, edítalos o bórralos, y aprueba los que quieras usar.'
          : 'Un ángulo es un enfoque comunicacional para conectar con tu Cliente Soñado. La IA los crea de a 3 con lo que compartiste sobre él, y se numeran seguidos. Revísalos, edítalos o bórralos, y aprueba los que quieras usar.'}</p>
      <div id="lab-angulos-lista"><p class="text-soft"><span class="lab-spinner"></span> Cargando tus ángulos…</p></div>
      <p class="lab-error hidden" id="lab-ang-error"></p>
      ${htmlSelectorProducto()}
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-ang-generar">${esAC() ? 'Crear 3 ángulos nuevos (gasta 1 generación)' : 'Crear 3 ángulos nuevos'}</button>${BOTON_CERRAR_PANEL}</div>
      <div id="lab-pagado-opciones"></div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  conectarCerrarPanel(cont);
  const errorEl = () => document.getElementById('lab-ang-error');
  const mostrarError = (ex, msg) => { const e = errorEl(); if (e) { e.textContent = mensajeError(ex, msg); e.classList.remove('hidden'); } };
  const limpiarError = () => { const e = errorEl(); if (e) e.classList.add('hidden'); };

  document.getElementById('lab-ang-generar').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    limpiarError();
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Creando ángulos…';
    const sel = document.getElementById('lab-ang-producto');
    if (sel) productoElegido[etapaPanel] = sel.value;
    try { await llamarAngulos('angulosGenerar', sel && sel.value ? { productoId: sel.value } : {}); pagAng = 1; abiertoAng = null; pintarAngulos(); } catch (ex) { mostrarError(ex, 'No se pudieron crear los ángulos. Intenta de nuevo.'); }
    btn.disabled = false;
    btn.textContent = original;
  });

  document.getElementById('lab-angulos-lista').addEventListener('click', async (ev) => {
    const abrir = ev.target.closest('[data-ang-abrir]');
    if (abrir) { abiertoAng = abiertoAng === abrir.dataset.angAbrir ? null : abrir.dataset.angAbrir; pintarAngulos(); return; }
    const pag = ev.target.closest('[data-ang-pag]');
    if (pag) { pagAng += Number(pag.dataset.angPag); abiertoAng = null; pintarAngulos(); return; }
    const b = ev.target.closest('[data-ang-act]');
    if (!b) return;
    const card = b.closest('.lab-angulo');
    const id = card.dataset.id;
    const act = b.dataset.angAct;
    limpiarError();
    try {
      if (act === 'editar') { abiertoAng = id; pintarAngulos(id); return; }
      if (act === 'cancelar') { pintarAngulos(); return; }
      b.disabled = true;
      if (act === 'aprobar') {
        const a = angulos.find(x => x.id === id);
        const aprobando = !(a && a.aprobado);
        await llamarAngulos('anguloAprobar', { id, aprobado: aprobando });
        if (aprobando) angulosElegidos.add(id);
      } else if (act === 'borrar') {
        if (!confirm('¿Borrar este ángulo? Los demás conservan su número.')) { b.disabled = false; return; }
        await llamarAngulos('anguloBorrar', { id });
        if (abiertoAng === id) abiertoAng = null;
      } else if (act === 'guardar') {
        const titulo = card.querySelector('[data-ang="titulo"]').value.trim();
        const descripcion = card.querySelector('[data-ang="descripcion"]').value.trim();
        if (!titulo) { const e = card.querySelector('[data-ang-error]'); e.textContent = 'El ángulo necesita un título.'; e.classList.remove('hidden'); b.disabled = false; return; }
        await llamarAngulos('anguloEditar', { id, titulo, descripcion });
      }
      pintarAngulos();
    } catch (ex) {
      b.disabled = false;
      mostrarError(ex, 'No se pudo completar la acción. Intenta de nuevo.');
    }
  });

  try { await llamarAngulos('angulosListar'); } catch (ex) { angulos = []; mostrarError(ex, 'No se pudieron cargar tus ángulos.'); }
  pintarAngulos();
}

/* --- Contenido orgánico: elegir la opción (receta) y, si corresponde, si WhatsApp es grupo o privado --- */

let recetaOrganicaElegida = '';
let wspElegido = '';

function abrirOrganico(etapa) {
  etapaPanel = etapa === 'venta' ? 'venta' : 'encuentro';
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  if (!alternarPanel('organico-' + etapaPanel)) return;
  const esVenta = etapaPanel === 'venta';
  const recetas = recetasDisponibles('organico');
  if (!recetas.some(([id]) => id === recetaOrganicaElegida)) recetaOrganicaElegida = (recetas[0] || [])[0] || '';
  cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>${esVenta ? 'Contenido orgánico de Venta: ¿qué quieres crear?' : 'Contenido orgánico: ¿qué quieres crear?'}</h4>
      <p class="text-soft">${esVenta
        ? 'Elige una opción. Todos los contenidos venden tu producto (su nombre y su promesa salen de tu ficha) y llevan a las personas al destino que elegiste.'
        : datos.programa === 'open'
          ? 'Elige una opción. Todos los contenidos invitan a sumarse a tu comunidad gratuita de WhatsApp y usan tu estrategia: el nombre de tu comunidad, tu palabra clave y el link de tu grupo.'
          : 'Elige una opción. Todos los contenidos usan tu estrategia: tu técnica, tu palabra clave, tu link y la fecha de tu SDV.'}</p>
      ${modoUneq ? htmlSelectorFormatos() : ''}
      ${modoUneq ? '' : recetas.map(([id, r]) => `<label class="lab-estrategia__opcion"><input type="radio" name="lab-receta-org" value="${esc(id)}" ${id === recetaOrganicaElegida ? 'checked' : ''}> <span><strong>${esc(r.nombre)}</strong>${r.descripcion ? `<br><span class="text-soft">${esc(r.descripcion)}</span>` : ''}</span></label>`).join('') || '<p class="text-soft">No hay opciones activas por ahora.</p>'}
      <div id="lab-org-wsp" class="hidden">
        <h5>¿Tu WhatsApp es para grupos o es un mensaje privado?</h5>
        <label class="lab-estrategia__opcion"><input type="radio" name="lab-wsp" value="grupo" ${wspElegido === 'grupo' ? 'checked' : ''}> Para grupos</label>
        <label class="lab-estrategia__opcion"><input type="radio" name="lab-wsp" value="privado" ${wspElegido === 'privado' ? 'checked' : ''}> Mensaje privado</label>
      </div>
      <p class="lab-error hidden" id="lab-org-error"></p>
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-org-generar" data-generar-pagado ${recetas.length || modoUneq ? '' : 'disabled'}>Generar contenidos</button>${BOTON_CERRAR_PANEL}</div>
    </div>`;
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  conectarCerrarPanel(cont);
  const actualizar = () => {
    if (modoUneq) { cont.querySelector('#lab-org-wsp').classList.toggle('hidden', !leerPlanLibre(cont).some(p => p.formato === 'whatsapp')); return; }
    recetaOrganicaElegida = (cont.querySelector('input[name="lab-receta-org"]:checked') || {}).value || '';
    const r = (datos.recetas || {})[recetaOrganicaElegida];
    cont.querySelector('#lab-org-wsp').classList.toggle('hidden', !(r && r.preguntaWsp));
  };
  cont.querySelectorAll('input[name="lab-receta-org"]').forEach(x => x.addEventListener('change', actualizar));
  cont.querySelectorAll('[data-formato]').forEach(x => x.addEventListener('change', actualizar));
  cont.querySelectorAll('input[name="lab-wsp"]').forEach(x => x.addEventListener('change', () => { wspElegido = x.value; }));
  actualizar();
  cont.querySelector('#lab-org-generar').addEventListener('click', (ev) => {
    const r = (datos.recetas || {})[recetaOrganicaElegida];
    const err = cont.querySelector('#lab-org-error');
    err.classList.add('hidden');
    if (modoUneq) {
      const plan = leerPlanLibre(cont);
      const conWsp = plan.some(p => p.formato === 'whatsapp');
      if (!plan.length) { err.textContent = 'Elige al menos un formato.'; err.classList.remove('hidden'); return; }
      if (conWsp && !wspElegido) { err.textContent = 'Elige si el WhatsApp es para grupos o es un mensaje privado.'; err.classList.remove('hidden'); return; }
      generarEtapa(etapaPanel, ev.currentTarget, { plan, wsp: conWsp ? wspElegido : '' });
      return;
    }
    if (!r) return;
    if (r.preguntaWsp && !wspElegido) { err.textContent = 'Elige si tu WhatsApp es para grupos o es un mensaje privado.'; err.classList.remove('hidden'); return; }
    generarEtapa(etapaPanel, ev.currentTarget, { receta: recetaOrganicaElegida, wsp: r.preguntaWsp ? wspElegido : '' });
  });
}

/* --- Ideas para tu grupo (OPEN): se elige el tipo de idea y, salvo en encuestas, el formato --- */

/* --- Venta en OPEN: 3 mensajes (intención, encuesta y apertura privada); intención y apertura en texto, audio o video --- */

const claveVentaOpen = () => `uneq-lab-venta-open-${alumnoIdActual || 'yo'}`;
const MEDIOS_VENTA_OPEN = { texto: 'Texto', audio: 'Audio', video: 'Video' };
function mediosVentaOpenGuardados() {
  try {
    const g = JSON.parse(localStorage.getItem(claveVentaOpen()) || 'null');
    if (Array.isArray(g) && g.length === 3 && g.every(m => MEDIOS_VENTA_OPEN[m])) return g;
  } catch (e) { /* sin almacenamiento */ }
  return ['texto', 'texto', 'texto'];
}
const ventaOpenConfigurada = () => { try { return !!localStorage.getItem(claveVentaOpen()); } catch (e) { return false; } };
const guardarMediosVentaOpen = (medios) => { try { localStorage.setItem(claveVentaOpen(), JSON.stringify(medios)); } catch (e) { /* no pasa nada */ } };

function abrirVentaOpen() {
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  if (!alternarPanel('venta-open')) return;
  const nombres = datos.mensajesVentaOpen || [{ id: 'intencion', nombre: 'Mensaje de intención' }, { id: 'encuesta', nombre: 'Encuesta o pregunta' }, { id: 'apertura', nombre: 'Apertura de conversación privada' }];
  const ayudas = {
    intencion: 'Una pregunta sobre un dolor de tu Cliente Soñado y si quiere solucionarlo hoy. Va al grupo.',
    encuesta: 'Anuncia que se abrirá una opción para trabajar juntos y mide el interés (Me interesa, quiero pero no sé si es el momento, ahora estoy bien…). Va al grupo.',
    apertura: 'El mensaje que envías por privado a quienes mostraron interés, para empezar la conversación.'
  };
  let medios = mediosVentaOpenGuardados();
  const pintar = () => {
    cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>Venta: mensajes para tu comunidad</h4>
      <p class="text-soft">Cada clic crea 3 mensajes que hablan del mismo dolor, para saber quién tiene intención de trabajar contigo. La encuesta va siempre como encuesta; en los otros dos elige texto, audio o video. Gasta 1 generación.</p>
      <div class="lab-ac__slots">${nombres.map((m, i) => `<div class="lab-ac__slot">
        <span class="lab-ac__num">${i + 1}. ${esc(m.nombre)}</span>
        <span class="lab-ac__ang">${esc(ayudas[m.id] || '')}</span>
        ${m.id === 'encuesta'
          ? '<span class="lab-ac__fijo">📊 Encuesta</span>'
          : `<select data-venta-medio="${i}">${Object.entries(MEDIOS_VENTA_OPEN).map(([k, n]) => `<option value="${k}" ${medios[i] === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`}
      </div>`).join('')}</div>
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-venta-open-generar" data-generar-pagado>Generar contenidos</button>${BOTON_CERRAR_PANEL}</div>
    </div>`;
    conectarCerrarPanel(cont);
    cont.querySelectorAll('[data-venta-medio]').forEach(s => s.addEventListener('change', () => { medios[Number(s.dataset.ventaMedio)] = s.value; guardarMediosVentaOpen(medios); }));
    cont.querySelector('#lab-venta-open-generar').addEventListener('click', async (ev) => {
      guardarMediosVentaOpen(medios);
      await generarEtapa('venta', ev.currentTarget, { medios: [...medios] });
      refrescarTarjetaAC('venta');   // desde ahora la tarjeta muestra «Gestionar Mensajes» y «Generar Contenidos»
    });
  };
  pintar();
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

const claveIdeas = () => `uneq_lab_ideas_grupo_${alumnoIdActual || 'x'}`;
// La encuesta solo existe para las preguntas.
const formatosDe = (tipo, medios) => Object.entries(medios).filter(([k]) => k !== 'encuesta' || tipo === 'preguntas');
// Lo último que eligió para cada uno de los 3 mensajes (por defecto: aleatorio, en texto).
function ideasGuardadas(tipos, medios) {
  let v = [];
  try { v = JSON.parse(localStorage.getItem(claveIdeas())) || []; } catch (e) { /* sin almacenamiento */ }
  return [0, 1, 2].map(i => ({
    tipo: v[i] && tipos.some(t => t.id === v[i].tipo) ? v[i].tipo : 'aleatorio',
    medio: v[i] && formatosDe(v[i].tipo, medios).some(([k]) => k === v[i].medio) ? v[i].medio : 'texto',
    historiaId: (v[i] && v[i].historiaId) || ''
  }));
}

function abrirIdeas() {
  const cont = document.getElementById('lab-pagado');
  if (!cont) return;
  if (!alternarPanel('ideas-open')) return;
  const tipos = datos.ideas || [];
  const medios = datos.mediosIdeas || { texto: 'Texto', video: 'Video', audio: 'Audio', encuesta: 'Encuesta' };
  const mensajes = ideasGuardadas(tipos, medios);
  const opciones = (lista, elegido) => lista.map(([k, n]) => `<option value="${esc(k)}" ${elegido === k ? 'selected' : ''}>${esc(n)}</option>`).join('');
  cont.innerHTML = `
    <div class="lab-estrategia lab-pagado">
      <h4>Ideas de Mensajes al Grupo</h4>
      <p class="text-soft">Cada clic crea 3 mensajes para nutrir a las personas que van entrando a tu grupo de WhatsApp. Elige el tipo de contenido y el formato de cada uno. Gasta 1 generación.</p>
      <div class="lab-ac__slots">${mensajes.map((m, i) => `<div class="lab-ac__slot lab-idea-fila">
        <span class="lab-ac__num">Mensaje ${i + 1}</span>
        <label>Tipo de contenido<select data-idea-tipo="${i}">${opciones([['aleatorio', 'Aleatorio'], ...tipos.map(t => [t.id, t.nombre])], m.tipo)}</select></label>
        <label>Formato<select data-idea-medio="${i}">${opciones(formatosDe(m.tipo, medios), m.medio)}</select></label>
        <label class="lab-idea-historia hidden">Historia de tu Baúl<select data-idea-historia="${i}"></select></label>
      </div>`).join('')}</div>
      <div class="lab-acciones-pieza"><button type="button" class="btn btn--primary" id="lab-ideas-generar" data-generar-pagado>Generar contenidos</button>${BOTON_CERRAR_PANEL}</div>
    </div>`;
  conectarCerrarPanel(cont);
  // Baúl (solo Alumno Demo): con tipo «Historia» y al menos una historia guardada, se puede elegir cuál contar.
  let historias = [];
  const pintarHistoria = (i) => {
    const sel = cont.querySelector(`[data-idea-historia="${i}"]`);
    if (!sel) return;
    const visible = mensajes[i].tipo === 'historia' && historias.length > 0;
    sel.closest('label').classList.toggle('hidden', !visible);
    const elegida = historias.some(h => h.id === mensajes[i].historiaId) ? mensajes[i].historiaId : '';
    sel.innerHTML = opciones([['', 'No usar mi Baúl'], ...historias.map(h => [h.id, h.titulo])], elegida);
  };
  if (labCompleto() && !modoUneq) {
    baulApi('listar').then(r => { historias = r.historias || []; mensajes.forEach((m, i) => pintarHistoria(i)); })
      .catch(err => console.error('Baúl:', err));
  }
  const guardar = () => { try { localStorage.setItem(claveIdeas(), JSON.stringify(mensajes)); } catch (e) { /* opcional */ } };
  cont.querySelectorAll('[data-idea-tipo]').forEach(s => s.addEventListener('change', () => {
    const i = Number(s.dataset.ideaTipo), m = mensajes[i];
    m.tipo = s.value;
    if (!formatosDe(m.tipo, medios).some(([k]) => k === m.medio)) m.medio = 'texto';
    cont.querySelector(`[data-idea-medio="${i}"]`).innerHTML = opciones(formatosDe(m.tipo, medios), m.medio);
    pintarHistoria(i);
    guardar();
  }));
  cont.querySelectorAll('[data-idea-medio]').forEach(s => s.addEventListener('change', () => { mensajes[Number(s.dataset.ideaMedio)].medio = s.value; guardar(); }));
  cont.querySelectorAll('[data-idea-historia]').forEach(s => s.addEventListener('change', () => { mensajes[Number(s.dataset.ideaHistoria)].historiaId = s.value; guardar(); }));
  cont.querySelector('#lab-ideas-generar').addEventListener('click', (ev) => {
    generarEtapa('encuentro', ev.currentTarget, { ideas: true, mensajes: mensajes.map(m => ({ tipo: m.tipo, medio: m.medio, ...(m.tipo === 'historia' && historias.some(h => h.id === m.historiaId) ? { historiaId: m.historiaId } : {}) })) });
  });
  cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* --- Nivel de emojis (barra deslizable: se arrastra con el dedo o con el mouse) --- */

const NIVELES_EMOJIS = [
  { nombre: 'Sin emojis', muestra: '' },
  { nombre: 'Pocos', muestra: '🙂' },
  { nombre: 'Algunos', muestra: '🙂✨' },
  { nombre: 'Bastantes', muestra: '😊✨💛🙌' },
  { nombre: 'Todos los que quieras', muestra: '😍🔥✨💛🙌🚀💪' }
];
const NIVEL_EMOJIS_INICIAL = 2;
const claveEmojis = () => `uneq_lab_emojis_${alumnoIdActual || 'x'}`;

function nivelEmojisGuardado() {
  try {
    const n = parseInt(localStorage.getItem(claveEmojis()), 10);
    if (n >= 0 && n < NIVELES_EMOJIS.length) return n;
  } catch (e) { /* sin almacenamiento: se usa el nivel inicial */ }
  return NIVEL_EMOJIS_INICIAL;
}
function nivelEmojisActual() {
  const inp = document.getElementById('lab-emojis-rango');
  const n = inp ? parseInt(inp.value, 10) : NaN;
  return n >= 0 && n < NIVELES_EMOJIS.length ? n : nivelEmojisGuardado();
}

/* --- Emojis favoritos: la persona escribe (o elige) los emojis que ella usa; la IA los usa de preferencia --- */
const claveEmojisFavoritos = () => `uneq_lab_emojis_fav_${alumnoIdActual || 'x'}`;
function emojisFavoritosGuardados() {
  try { return localStorage.getItem(claveEmojisFavoritos()) || ''; } catch (e) { return ''; }
}
// Solo cuenta lo que la persona GUARDÓ (botón Guardar); lo que está a medio escribir no se usa.
function emojisFavoritosActual() {
  return emojisFavoritosGuardados().trim().slice(0, 60);
}

function htmlBarraEmojis() {
  fijarDuenoPaleta(alumnoIdActual);
  const n = nivelEmojisGuardado();
  return `
    <div class="lab-emojis">
      <div class="lab-emojis__cab">
        <label for="lab-emojis-rango"><strong>Nivel de emojis</strong></label>
        <span class="lab-emojis__valor"><span id="lab-emojis-nombre">${esc(NIVELES_EMOJIS[n].nombre)}</span> <span id="lab-emojis-muestra" aria-hidden="true">${NIVELES_EMOJIS[n].muestra}</span></span>
      </div>
      <input type="range" id="lab-emojis-rango" class="lab-emojis__rango" min="0" max="${NIVELES_EMOJIS.length - 1}" step="1" value="${n}"
        aria-label="Nivel de emojis" aria-valuetext="${esc(NIVELES_EMOJIS[n].nombre)}" style="--lab-pos:${(n / (NIVELES_EMOJIS.length - 1)) * 100}%">
      <div class="lab-emojis__extremos"><span>Sin emojis</span><span>Todos los que quieras</span></div>
      <div class="lab-emojis__favoritos">
        <label for="lab-emojis-favoritos"><strong>Tus emojis favoritos</strong> <span class="text-soft">(opcional)</span></label>
        <div class="lab-emojis__fila">
          <input type="text" id="lab-emojis-favoritos" maxlength="60" autocomplete="off" placeholder="Ej. 🔥 💛 🚀 ✨" value="${esc(emojisFavoritosGuardados())}" aria-describedby="lab-emojis-favoritos-nota">
          <button type="button" class="btn btn--primary" id="lab-emojis-guardar">Guardar</button>
          <button type="button" class="btn btn--ghost" id="lab-emojis-editar">Editar</button>
          <button type="button" class="btn btn--ghost lab-emoji-elegir" id="lab-emojis-elegir" aria-expanded="false" aria-controls="lab-emojis-panel">😊 Elegir</button>
        </div>
        <div class="lab-emoji-panel hidden" id="lab-emojis-panel"></div>
        <p class="text-soft lab-emojis__nota" id="lab-emojis-favoritos-nota"></p>
      </div>
      <p class="text-soft lab-emojis__nota">Los guiones de los videos nunca llevan emojis: se leen en voz alta.</p>
      ${htmlPaleta()}
    </div>`;
}

// Campo de emojis favoritos: escribir → Guardar (queda bloqueado) → Editar para cambiarlo.
// «Elegir» (selector con todos los emojis) solo aparece en PC; en celular se usa el teclado.
function conectarEmojisFavoritos(el) {
  const campo = el.querySelector('#lab-emojis-favoritos');
  if (!campo) return;
  const btnGuardar = el.querySelector('#lab-emojis-guardar');
  const btnEditar = el.querySelector('#lab-emojis-editar');
  const btnElegir = el.querySelector('#lab-emojis-elegir');
  const panel = el.querySelector('#lab-emojis-panel');
  const nota = el.querySelector('#lab-emojis-favoritos-nota');
  const NOTA_EDITAR = 'Escribe los emojis que tú usas y presiona Guardar. La IA los usará de preferencia, respetando el nivel de arriba.';
  const NOTA_GUARDADO = 'Guardado ✓ La IA usará estos emojis en tus próximos contenidos. Presiona Editar si quieres cambiarlos.';
  let guardado = !!emojisFavoritosGuardados().trim();

  const cerrarPanel = () => { panel.classList.add('hidden'); btnElegir.setAttribute('aria-expanded', 'false'); };
  const pintar = () => {
    const hayTexto = !!campo.value.trim();
    campo.readOnly = guardado;
    el.querySelector('.lab-emojis__favoritos').classList.toggle('is-guardado', guardado);
    btnGuardar.classList.toggle('hidden', guardado);
    btnGuardar.disabled = !hayTexto;
    btnEditar.classList.toggle('hidden', !guardado);
    btnElegir.classList.toggle('hidden', guardado);
    nota.textContent = guardado ? NOTA_GUARDADO : NOTA_EDITAR;
    if (guardado) cerrarPanel();
  };
  campo.addEventListener('input', () => { btnGuardar.disabled = !campo.value.trim(); });
  campo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); btnGuardar.click(); } });
  btnGuardar.addEventListener('click', () => {
    const valor = campo.value.trim().slice(0, 60);
    if (!valor) return;
    campo.value = valor;
    try { localStorage.setItem(claveEmojisFavoritos(), valor); } catch (e) { /* opcional */ }
    guardado = true;
    pintar();
  });
  btnEditar.addEventListener('click', () => {
    guardado = false;
    pintar();
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  });

  // Selector con todos los emojis (PC)
  let construido = false;
  const construirPanel = () => {
    panel.innerHTML = `
      <div class="lab-emoji-panel__tabs" role="tablist">${EMOJIS_POR_CATEGORIA.map((c, i) => `<button type="button" class="lab-emoji-panel__tab${i === 0 ? ' is-activa' : ''}" data-cat="${i}" role="tab" aria-selected="${i === 0}">${esc(c.nombre)}</button>`).join('')}</div>
      <div class="lab-emoji-panel__grid" role="listbox"></div>`;
    construido = true;
    pintarCategoria(0);
  };
  const pintarCategoria = (i) => {
    panel.querySelectorAll('.lab-emoji-panel__tab').forEach((t) => {
      const activa = Number(t.dataset.cat) === i;
      t.classList.toggle('is-activa', activa);
      t.setAttribute('aria-selected', String(activa));
    });
    panel.querySelector('.lab-emoji-panel__grid').innerHTML = EMOJIS_POR_CATEGORIA[i].emojis.map((e) => `<button type="button" class="lab-emoji-panel__emoji">${e}</button>`).join('');
  };
  btnElegir.addEventListener('click', () => {
    if (!panel.classList.contains('hidden')) { cerrarPanel(); return; }
    if (!construido) construirPanel();
    panel.classList.remove('hidden');
    btnElegir.setAttribute('aria-expanded', 'true');
  });
  panel.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.lab-emoji-panel__tab');
    if (tab) { pintarCategoria(Number(tab.dataset.cat)); return; }
    const op = ev.target.closest('.lab-emoji-panel__emoji');
    if (!op || guardado) return;
    const ini = campo.selectionStart ?? campo.value.length;
    const fin = campo.selectionEnd ?? campo.value.length;
    const nuevo = campo.value.slice(0, ini) + op.textContent + campo.value.slice(fin);
    if (nuevo.length > campo.maxLength) return;
    campo.value = nuevo;
    campo.focus();
    campo.setSelectionRange(ini + op.textContent.length, ini + op.textContent.length);
    btnGuardar.disabled = !campo.value.trim();
  });
  pintar();
}

function conectarBarraEmojis(el) {
  const inp = el.querySelector('#lab-emojis-rango');
  if (!inp) return;
  const mostrar = () => {
    const n = parseInt(inp.value, 10);
    const nivel = NIVELES_EMOJIS[n] || NIVELES_EMOJIS[NIVEL_EMOJIS_INICIAL];
    document.getElementById('lab-emojis-nombre').textContent = nivel.nombre;
    document.getElementById('lab-emojis-muestra').textContent = nivel.muestra;
    inp.setAttribute('aria-valuetext', nivel.nombre);
    inp.style.setProperty('--lab-pos', `${(n / (NIVELES_EMOJIS.length - 1)) * 100}%`);
  };
  conectarEmojisFavoritos(el);
  conectarPaleta(el);
  inp.addEventListener('input', mostrar);
  inp.addEventListener('change', () => { try { localStorage.setItem(claveEmojis(), String(nivelEmojisActual())); } catch (e) { /* opcional */ } });
  mostrar();
}

function htmlEtapas() {
  if (!datos.seccionesAbiertas.length) return '';
  const orden = Object.keys(datos.etapas);
  return `
    <section class="lab-bloque">
      <div class="lab-bloque__cab">
        <h3>Crea tus contenidos</h3>
        <span class="text-soft" id="lab-contador">${textoContador()}</span>
      </div>
      <p class="text-soft lab-bloque__sub">${modoUneq ? 'Un clic por etapa y recibes propuestas listas para editar con la voz de UNEQ.' : 'Un clic por etapa y recibes propuestas listas para editar con tu voz.'}</p>
      ${htmlBarraEmojis()}
      ${modoUneq ? '<div id="lab-tareas"></div>' : ''}
      <div class="lab-etapas">
        ${orden.map((id, n) => {
          const e = datos.etapas[id];
          const abierta = datos.estadoEtapas[id].abierta;
          return `
          <div class="lab-etapa ${abierta ? '' : 'lab-etapa--bloqueada'}" data-etapa="${id}">
            <div class="lab-etapa__num">${n + 1}</div>
            <strong>${esc(e.nombre)}</strong>
            <p class="text-soft">${esc(e.descripcion)}</p>
            ${!abierta ? `<p class="lab-etapa__estado">🔒 ${esc(textoEstadoEtapa(id))}</p>` : botonesEtapa(id, e)}
          </div>`;
        }).join('')}
      </div>
      <div id="lab-estrategia"></div>
      <div id="lab-pagado"></div>
      <div id="lab-resultado"></div>
    </section>
    <section class="lab-bloque">
      <h3>${modoUneq ? 'Contenidos anteriores del equipo' : 'Mis contenidos anteriores'}</h3>
      <div id="lab-historial"></div>
    </section>`;
}

function htmlBloqueado() {
  const desde = Math.min(...Object.values(datos.etapas).map(e => e.desdeFase));
  return `
    <section class="lab-bloque lab-bloqueado">
      <div class="lab-bloqueado__icono">🔒</div>
      <h3>Tu Laboratorio IA se activa en la Fase ${desde}</h3>
      <p class="text-soft">Cuando tu copiloto te lleve a esa fase, aquí podrás crear tus contenidos con un clic. Mientras tanto, publica tus hitos: mientras más cuentes de tu proceso, más a tu medida será todo.</p>
    </section>`;
}

function pintarAlumno() {
  const el = rootEl();
  panelAbierto = '';
  el.innerHTML = htmlCabeceraAlumno() + (datos.seccionesAbiertas.length ? htmlFichas() + htmlEtapas() : htmlBloqueado());
  conectarAlumno(el);
  if (modoUneq) cargarTareas();
  const hist = document.getElementById('lab-historial');
  if (hist && alumnoIdActual) cargarHistorial(alumnoIdActual, hist, datos.formatos, true);
}

/* --- Laboratorio UNEQ: crear contenido desde las tareas de Estrategias --- */

function cargarTareas() {
  pintarTareasLaboratorio(document.getElementById('lab-tareas'), {
    formatos: datos.formatos,
    pedirTareas: async () => (await estrategiaServidor(conFase({ etapa: 'tareas' }))).data.tareas || [],
    crear: (t, formato, btn) => generarEtapa(t.etapa, btn, { tarea: t.id, formato })
  });
}

/* --- Editor de la ficha --- */

function htmlEditorFicha(seccion, respuestas, vacias) {
  const p = datos.preguntas[seccion];
  return `
    ${vacias.length ? `<p class="lab-aviso">La IA no tenía información suficiente para ${vacias.length === 1 ? 'una pregunta' : vacias.length + ' preguntas'}: complétalas tú (están marcadas).</p>` : ''}
    ${p.items.map(i => `
      <div class="field lab-campo ${vacias.includes(i.id) ? 'lab-campo--vacio' : ''}">
        <label for="lab-r-${seccion}-${esc(i.id)}">${esc(i.pregunta)}${i.opcional ? ' <span class="text-soft">(opcional)</span>' : ''}</label>
        ${i.ayuda ? `<div class="lab-campo__ayuda text-soft">${esc(i.ayuda)}</div>` : ''}
        ${i.tipo === 'url'
          ? `<input type="url" id="lab-r-${seccion}-${esc(i.id)}" data-id="${esc(i.id)}" maxlength="500" placeholder="https://…" value="${esc(respuestas[i.id] || '')}">`
          : i.tipo === 'fecha' || i.tipo === 'hora'
          ? `<input type="${i.tipo === 'fecha' ? 'date' : 'time'}" id="lab-r-${seccion}-${esc(i.id)}" data-id="${esc(i.id)}" value="${esc(respuestas[i.id] || '')}" style="max-width:220px;">`
          : `<textarea id="lab-r-${seccion}-${esc(i.id)}" data-id="${esc(i.id)}" rows="4" maxlength="2500">${esc(respuestas[i.id] || '')}</textarea>`}
      </div>`).join('')}
    <p class="lab-error hidden" data-error></p>
    <div class="lab-ficha__acciones">
      <button type="button" class="btn btn--primary" data-guardar-ficha="${seccion}">Guardar y aprobar</button>
      <button type="button" class="btn btn--ghost" data-rehacer-ficha="${seccion}">Rehacer borrador con IA</button>
      <button type="button" class="btn btn--ghost" data-cerrar-ficha="${seccion}">Cerrar</button>
    </div>`;
}

async function abrirEditorFicha(seccion, forzarBorrador) {
  const editor = document.querySelector(`[data-editor="${seccion}"]`);
  if (!editor) return;
  editor.classList.remove('hidden');
  const guardada = datos.fichas[seccion];
  let respuestas = {};
  let vacias = [];
  if (guardada && guardada.aprobada && !forzarBorrador) {
    (guardada.items || []).forEach(i => { respuestas[i.id] = i.respuesta; });
    // Preguntas nuevas que el Director agregó después de aprobar
    vacias = datos.preguntas[seccion].items.filter(i => !i.opcional && !respuestas[i.id]).map(i => i.id);
  } else {
    editor.innerHTML = '<div class="lab-cargando"><span class="lab-spinner"></span> Armando tu borrador con lo que ya compartiste… (puede tardar unos segundos)</div>';
    try {
      const r = await pedirBorradorFicha(conFase({ seccion }));
      respuestas = r.data.respuestas || {};
      vacias = datos.preguntas[seccion].items.filter(i => !i.opcional && !respuestas[i.id]).map(i => i.id);
    } catch (err) {
      respuestas = {};
      vacias = [];
      editor.innerHTML = `<p class="lab-aviso">${esc(mensajeError(err, 'No se pudo armar el borrador.'))} Puedes completar la ficha a mano.</p>`;
      editor.insertAdjacentHTML('beforeend', htmlEditorFicha(seccion, respuestas, vacias));
      conectarEditor(editor, seccion);
      return;
    }
  }
  editor.innerHTML = htmlEditorFicha(seccion, respuestas, vacias);
  conectarEditor(editor, seccion);
}

function conectarEditor(editor, seccion) {
  const errorEl = editor.querySelector('[data-error]');
  editor.querySelector('[data-cerrar-ficha]').addEventListener('click', () => { editor.classList.add('hidden'); editor.innerHTML = ''; });
  const rehacer = editor.querySelector('[data-rehacer-ficha]');
  if (rehacer) rehacer.addEventListener('click', () => {
    if (confirm('Se reemplazarán los textos de esta ficha por un borrador nuevo de la IA. ¿Continuar?')) abrirEditorFicha(seccion, true);
  });
  const btnGuardar = editor.querySelector('[data-guardar-ficha]');
  btnGuardar.addEventListener('click', async () => {
    errorEl.classList.add('hidden');
    const respuestas = {};
    editor.querySelectorAll('textarea[data-id], input[data-id]').forEach(t => { respuestas[t.dataset.id] = t.value.trim(); });
    const falta = datos.preguntas[seccion].items.find(i => !i.opcional && !respuestas[i.id]);
    if (falta) {
      errorEl.textContent = `Falta responder: «${falta.pregunta}»`;
      errorEl.classList.remove('hidden');
      return;
    }
    btnGuardar.disabled = true;
    btnGuardar.textContent = 'Guardando…';
    try {
      await guardarFichaServidor(conFase({ seccion, respuestas }));
      await recargar();
      const aviso = document.createElement('div');
      aviso.className = 'lab-toast';
      aviso.textContent = 'Ficha aprobada ✓ Ya puedes generar contenidos.';
      rootEl().prepend(aviso);
      setTimeout(() => aviso.remove(), 3500);
    } catch (err) {
      errorEl.textContent = mensajeError(err, 'No se pudo guardar. Intenta de nuevo.');
      errorEl.classList.remove('hidden');
      btnGuardar.disabled = false;
      btnGuardar.textContent = 'Guardar y aprobar';
    }
  });
}

/* --- Generar --- */

/* Laboratorio UNEQ: antes de generar se pregunta si el contenido es orgánico o pagado (cada uno tendrá sus Skills).
   Devuelve 'organico', 'pagado' o '' si se cancela. */
function preguntarTipoUneq() {
  return new Promise((resolver) => {
    const fondo = document.createElement('div');
    fondo.className = 'luneq-tipo';
    fondo.innerHTML = `
      <div class="luneq-tipo__caja" role="dialog" aria-modal="true" aria-labelledby="luneq-tipo-titulo">
        <h4 id="luneq-tipo-titulo">¿Estos contenidos serán orgánicos o pagados?</h4>
        <div class="luneq-tipo__opciones">
          <button type="button" class="luneq-tipo__opcion" data-tipo="organico"><strong>🌱 Orgánico</strong><span>Para publicar sin publicidad</span></button>
          <button type="button" class="luneq-tipo__opcion" data-tipo="pagado"><strong>📣 Pagado</strong><span>Anuncios</span></button>
        </div>
        <button type="button" class="btn btn--ghost" data-tipo="">Cancelar</button>
      </div>`;
    const cerrar = (tipo) => { fondo.remove(); document.removeEventListener('keydown', tecla); resolver(tipo); };
    const tecla = (ev) => { if (ev.key === 'Escape') cerrar(''); };
    fondo.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-tipo]');
      if (b) cerrar(b.dataset.tipo); else if (ev.target === fondo) cerrar('');
    });
    document.addEventListener('keydown', tecla);
    (document.getElementById('view-laboratorio-ia') || document.body).appendChild(fondo);
    fondo.querySelector('[data-tipo="organico"]').focus();
  });
}

const nombreTipoUneq = (t) => (modoUneq ? ({ organico: ' · Orgánico', pagado: ' · Pagado' }[t] || '') : '');

// ¿Se va a contar una historia del Baúl? Solo con el ángulo 0: el formato Story de Instagram no tiene que ver con el Baúl.
function llevaHistoria(extra) {
  if (!extra) return false;
  const piezas = extra.piezasAC || extra.piezasOpen || (((datos.recetas || {})[extra.receta] || {}).piezas) || [];
  return Object.values(piezas).some(p => p && p.angulo === ID_ANGULO_CERO);
}

/* Ángulo 0 «Mi historia» (Atracción, Conexión y Encuentro de OPEN): no se guarda con los demás ángulos; existe en pantalla
   mientras haya historias en el Baúl y nunca se elige solo. */
const ID_ANGULO_CERO = 'historia';
const ANGULO_CERO = { id: ID_ANGULO_CERO, numero: 0, titulo: 'Mi historia', aprobado: true };
const conAnguloCero = (etapa) => !modoUneq && labCompleto() && (etapa === 'atraccion' || etapa === 'conexion' || (etapa === 'encuentro' && !!datos && datos.programa === 'open'));
let hayHistorias = null;   // null = todavía no se sabe
document.addEventListener('lab:baul', () => { hayHistorias = null; });

async function revisarBaul() {
  try { hayHistorias = ((await baulApi('listar')).historias || []).length > 0; }
  catch (err) { console.error('Baúl:', err); hayHistorias = false; }
}

document.addEventListener('lab:credito', () => {   // la Bio también gasta una generación
  if (!datos) return;
  datos.usosHoy += 1;
  const contador = document.getElementById('lab-contador');
  if (contador) contador.textContent = textoContador();
});

async function generarEtapa(etapaId, btn, extra) {
  const raiz = rootEl();
  if (hayEdicionesSinGuardar(raiz)) {
    if (!confirm('Tienes cambios sin guardar en una propuesta. Si generas ahora se perderán. ¿Continuar?')) return;
    descartarEdiciones(raiz);
  }
  // Atracción y Conexión con ángulos: igual que los alumnos, sin preguntas; el contenido es orgánico.
  if (modoUneq && extra && extra.planAC) extra = { ...extra, tipo: 'organico' };
  if (modoUneq && !(extra && (extra.flujo || extra.ideas || extra.tipo))) {   // los flujos de mensajes no son ni orgánicos ni pagados
    const tipo = await preguntarTipoUneq();
    if (!tipo) return;
    extra = { ...(extra || {}), tipo };
  }
  // Con el ángulo 0 elegido, puede escoger qué historia de su Baúl contar.
  if (!modoUneq && labCompleto() && llevaHistoria(extra)) {
    const historiaId = await elegirHistoria();
    if (historiaId === null) return;
    if (historiaId) extra = { ...extra, historiaId };
  }
  const resultado = document.getElementById('lab-resultado');
  if (extra && (extra.piezasAC || extra.planAC || extra.piezasOpen || extra.medios)) cerrarPaneles();   // Atracción y Conexión: al generar se limpia la pantalla (los ángulos se abren de nuevo con «Gestionar Ángulos»)
  document.querySelectorAll('[data-generar], [data-generar-pagado]').forEach(b => { b.disabled = true; });
  const textoOriginal = btn.textContent;
  btn.textContent = 'Creando…';
  resultado.innerHTML = '<div class="lab-cargando"><span class="lab-spinner"></span> Creando tus contenidos con tu voz y tu Cliente Soñado… (puede tardar hasta un minuto)</div>';
  resultado.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    // UNEQ: Encuentro y Venta se crean para la estrategia activa seleccionada.
    const activa = modoUneq && (etapaId === 'encuentro' || etapaId === 'venta') ? activaElegida(etapaId) : null;
    const r = await generarContenidos(conFase({ etapa: etapaId, emojis: nivelEmojisActual(), emojisFavoritos: emojisFavoritosActual(), paleta: paletaActual(), ...(activa ? { estrategiaId: activa.id } : {}), ...(extra || {}) }));
    const g = r.data;
    cerrarPaneles();   // el panel desde el que se generó se minimiza; queda solo el resultado
    datos.usosHoy += 1;
    const contador = document.getElementById('lab-contador');
    if (contador) contador.textContent = textoContador();
    resultado.innerHTML = `
      <details class="lab-historial__item lab-acordeon lab-acordeon--nuevo" open>
        <summary><strong>${esc(g.etapaNombre)}${g.flujoNombre ? ` · Flujo: ${esc(g.flujoNombre)}` : g.tipoContenido === 'ideas' ? ': ideas para tu grupo' : ': tus propuestas'}${nombreTipoUneq(g.tipoContenido)}</strong><span class="lab-acordeon__nuevo">Nuevo</span></summary>
        <div class="lab-historial__cuerpo">
          <p class="lab-acordeon__sub">Aprueba las que te gusten (o edítalas primero): el Laboratorio aprende de ellas para escribirte cada vez mejor.</p>
          ${g.tareaId ? `<p class="lab-aviso">${g.tareaActualizada ? 'Quedó copiado en la tarea' : 'No se pudo copiar en la tarea'} «${esc(g.tareaTitulo || '')}». Lo que edites aquí no cambia la copia de la tarea.</p>` : ''}
          ${g.incompleta ? '<p class="lab-aviso">Uno de los formatos no se pudo generar esta vez. Puedes volver a intentarlo.</p>' : ''}
          ${htmlPiezas(marcarPagadas(g), datos.formatos, { editable: true, aprobar: true, flujo: g.flujoNombre || '' })}
        </div>
      </details>`;
    conectarPiezas(resultado, marcarPagadas(g), { genId: g.id, editable: true, guardar: (i, cambios) => guardarEdicion(alumnoIdActual, g.id, i, cambios), aprobar: (i, d) => aprobarPropuesta(g.id, i, d) });
    if (modoUneq) conectarVideoReels(resultado, g.piezas, { generacionId: g.id, etapa: g.etapa || etapaId, tipoContenido: g.tipoContenido });   // «Subir video» en cada Reel
    enlazarAcordeon(raiz);
    cerrarOtrasPeticiones(raiz, resultado.querySelector('details'));   // el nuevo queda abierto y los demás se cierran
    const hist = document.getElementById('lab-historial');
    if (hist && alumnoIdActual) cargarHistorial(alumnoIdActual, hist, datos.formatos, true);
    if (g.tareaId) cargarTareas();
  } catch (err) {
    resultado.innerHTML = `<p class="lab-error">${esc(mensajeError(err, 'No se pudieron generar los contenidos. Intenta de nuevo.'))}</p>`;
  } finally {
    document.querySelectorAll('[data-generar], [data-generar-pagado]').forEach(b => { b.disabled = false; });
    btn.textContent = textoOriginal;
  }
}

function conectarAlumno(el) {
  conectarBarraEmojis(el);
  el.querySelectorAll('[data-abrir-ficha]').forEach(b => b.addEventListener('click', () => {
    const editor = el.querySelector(`[data-editor="${b.dataset.abrirFicha}"]`);
    if (editor && !editor.classList.contains('hidden')) { editor.classList.add('hidden'); editor.innerHTML = ''; return; }
    abrirEditorFicha(b.dataset.abrirFicha, false);
  }));
  el.querySelectorAll('[data-generar]').forEach(b => b.addEventListener('click', () => generarEtapa(b.dataset.generar, b)));
  el.querySelectorAll('[data-activos]').forEach(b => b.addEventListener('click', () => abrirActivos(b.dataset.activos)));
  el.querySelectorAll('[data-formatos-libres]').forEach(b => b.addEventListener('click', () => abrirFormatosLibres(b.dataset.formatosLibres)));
  el.querySelectorAll('[data-estrategia]').forEach(b => b.addEventListener('click', () => abrirEstrategia()));
  el.querySelectorAll('[data-respuestas-uneq]').forEach(b => b.addEventListener('click', () => abrirRespuestasUneq(b.dataset.respuestasUneq)));
  el.querySelectorAll('[data-activa-uneq]').forEach(s => s.addEventListener('change', () => { elegirActiva(s.value, s.dataset.activaUneq); pintarAlumno(); }));
  el.querySelectorAll('[data-ir-asistente]').forEach(b => b.addEventListener('click', () => document.querySelector('#sidebar .nav-item[data-nav="sub-dashboard"]')?.click()));
  el.querySelectorAll('[data-pagado]').forEach(b => b.addEventListener('click', () => abrirPagado()));
  conectarBotonesAC(el);
  el.querySelectorAll('[data-organico]').forEach(b => b.addEventListener('click', () => abrirOrganico('encuentro')));
  el.querySelectorAll('[data-flujo]').forEach(b => b.addEventListener('click', () => iniciarFlujo(b.dataset.flujo, b)));
  el.querySelectorAll('[data-estrategia-open]').forEach(b => b.addEventListener('click', () => abrirEstrategiaOpen()));
  el.querySelectorAll('[data-estrategia-venta]').forEach(b => b.addEventListener('click', () => abrirEstrategiaVenta()));
  el.querySelectorAll('[data-pagado-venta]').forEach(b => b.addEventListener('click', () => abrirPagado('venta')));
  el.querySelectorAll('[data-organico-venta]').forEach(b => b.addEventListener('click', () => abrirOrganico('venta')));
}

async function recargar() {
  const r = await abrirLaboratorio(conFase({}));
  datos = r.data;
  pintarAlumno();
}

// Dos socias comparten un solo Laboratorio: sus datos viven bajo el id de la primera del ciclo (lo mismo hace el servidor).
async function duenoDelLaboratorio(alumnoId) {
  if (!alumnoId || alumnoId.startsWith('demo-')) return alumnoId;
  try {
    const cicloId = (await get(ref(db, `alumnos/${alumnoId}/cicloActualId`))).val();
    if (!cicloId) return alumnoId;
    const ids = (await get(ref(db, `ciclos/${cicloId}/alumnoIds`))).val();
    const lista = Array.isArray(ids) ? ids : Object.values(ids || {});
    return lista.length >= 2 && lista.includes(alumnoId) ? String(lista[0]) : alumnoId;
  } catch (err) { return alumnoId; }
}

// Si se piden dos cargas seguidas (al cambiar filtros del Demo), solo vale la última: una respuesta atrasada no la pisa.
let turnoCarga = 0;

async function cargarComoAlumno() {
  const turno = ++turnoCarga;
  const el = rootEl();
  el.innerHTML = '<div class="lab-cargando"><span class="lab-spinner"></span> Abriendo tu Laboratorio…</div>';
  try {
    const mapa = await get(ref(db, `alumnoPorAuthUid/${auth.currentUser.uid}`));
    alumnoIdActual = mapa.exists() ? String(mapa.val()) : null;
    alumnoIdActual = await duenoDelLaboratorio(alumnoIdActual);
    const r = await abrirLaboratorio(conFase({}));
    if (turno !== turnoCarga) return;
    datos = r.data;
    // Antes de dibujar: en OPEN se habilita el Laboratorio completo.
    const abreOpen = !esModoDemo() && datos.programa === 'open';
    setAlumnoOpen(abreOpen);
    // En OPEN el formato de Instagram Stories se llama «Story», para no confundirlo con las historias del Baúl.
    if (datos.programa === 'open' && (datos.formatos || {}).historia) datos.formatos.historia = { ...datos.formatos.historia, nombre: 'Story' };
    const perfil = datos.perfil || {};
    fijarContextoVista({ nombre: perfil.nombre || datos.primerNombre || '', fotoUrl: perfil.fotoUrl || '', perfil: () => ({ id: alumnoIdActual, fichas: datos && datos.fichas }) });
    fijarWhatsappVenta((datos.estrategiaVenta || {}).whatsapp);
    await cargarImagenesVista();
    if (turno !== turnoCarga) return;
    pintarAlumno();
    // Ya se sabe el programa: en OPEN aparecen las pestañas y la tarjeta de Instagram.
    if (abreOpen) { montarPestanasLab(); cargarPanelInstagram(); }
  } catch (err) {
    if (turno !== turnoCarga) return;
    el.innerHTML = `<div class="panel"><p class="lab-error">${esc(mensajeError(err, 'No se pudo abrir el Laboratorio. Intenta de nuevo.'))}</p></div>`;
  }
}

/* ============================================================
   DIRECTOR Y COPILOTO (solo lectura)
   ============================================================ */

let listaStaff = [];
const FORMATOS_STAFF = { reel: { nombre: 'Reels' }, carrusel: { nombre: 'Carruseles' }, dm: { nombre: 'DMs' }, whatsapp: { nombre: 'WhatsApp' }, imagen: { nombre: 'Imágenes estáticas' }, historia: { nombre: 'Historias' }, email: { nombre: 'Emails' }, idea: { nombre: 'Ideas para el grupo' } };

function faseDe(ciclo) {
  if (!ciclo) return 0;
  if (ciclo.estadoAlumno === 'egresado') return 4;
  const m = String(ciclo.faseMetodologia || '').match(/\d/);
  return m ? Math.min(4, parseInt(m[0], 10)) : 0;
}

async function cargarComoStaff(role) {
  rolStaff = role;
  const el = rootEl();
  el.innerHTML = '<p class="text-soft">Cargando alumnos…</p>';
  try {
    const uid = auth.currentUser.uid;
    const [alumnosSnap, ciclosSnap, perfilSnap] = await Promise.all([
      get(ref(db, 'alumnos')), get(ref(db, 'ciclos')), get(ref(db, `usuarios/${uid}/coachCabeceraBegin`))
    ]);
    const alumnos = alumnosSnap.exists() ? alumnosSnap.val() : {};
    const ciclos = ciclosSnap.exists() ? ciclosSnap.val() : {};
    const cabecera = perfilSnap.exists() && perfilSnap.val() === true;
    listaStaff = [];
    Object.entries(alumnos).forEach(([id, a]) => {
      if (!a || a.esDemo || id.startsWith('demo-')) return;
      const c = a.cicloActualId ? ciclos[a.cicloActualId] : null;
      if (!c || c.esDemo) return;
      const esMio = c.coachId === uid || (cabecera && !c.coachId && ['begin', 'open'].includes(c.programa));
      if (role === 'coach' && !esMio) return;
      listaStaff.push({ id, nombre: `${a.nombre || ''} ${a.apellido || ''}`.trim() || id, programa: c.programa || '', fase: faseDe(c) });
    });
    listaStaff.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    pintarStaff();
  } catch (err) {
    console.error('Laboratorio: no se pudo cargar la lista de alumnos:', err);
    el.innerHTML = '<div class="panel"><p class="lab-error">No se pudo cargar la lista de alumnos.</p></div>';
  }
}

let rolStaff = '';

function pintarStaff() {
  const el = rootEl();
  el.innerHTML = `
    ${rolStaff === 'director' ? '<details class="lab-gasto panel solo-director-pleno" id="lab-gasto"><summary>Gasto de la IA</summary><div id="gasto-ia-cuerpo"></div></details>' : ''}
    <div class="lab-staff">
      <aside class="lab-staff__lista panel">
        <input type="search" id="lab-buscar" placeholder="Buscar alumno…" autocomplete="off">
        <div id="lab-lista"></div>
      </aside>
      <div class="lab-staff__detalle" id="lab-detalle"><p class="text-soft">Elige un alumno para ver su ficha y los contenidos que ha generado.</p></div>
    </div>`;
  const pintarLista = () => {
    const q = (document.getElementById('lab-buscar').value || '').toLowerCase();
    const filas = listaStaff.filter(a => !q || a.nombre.toLowerCase().includes(q));
    document.getElementById('lab-lista').innerHTML = filas.length
      ? filas.map(a => `<button type="button" class="lab-fila" data-id="${esc(a.id)}"><span>${esc(a.nombre)}</span><span class="text-soft">${esc(a.programa.toUpperCase())} · Fase ${a.fase || '—'}</span></button>`).join('')
      : '<p class="text-soft">Sin resultados.</p>';
    document.querySelectorAll('.lab-fila').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('.lab-fila').forEach(x => x.classList.toggle('is-activa', x === b));
      verAlumno(b.dataset.id);
    }));
  };
  document.getElementById('lab-buscar').addEventListener('input', pintarLista);
  pintarLista();
  conectarGastoIA(document.getElementById('lab-gasto'));
}

async function verAlumno(alumnoId) {
  const det = document.getElementById('lab-detalle');
  const a = listaStaff.find(x => x.id === alumnoId);
  det.innerHTML = '<p class="text-soft">Cargando…</p>';
  let fichas = {};
  try {
    const snap = await get(ref(db, `laboratorioIA/fichas/${await duenoDelLaboratorio(alumnoId)}`));
    fichas = snap.exists() ? snap.val() : {};
  } catch (err) { /* se muestra vacío */ }
  const secciones = ['fase1', 'fase2', 'fase3', 'fase4'].filter(s => fichas[s]);
  det.innerHTML = `
    <h3>${esc(a ? a.nombre : '')}</h3>
    <section class="lab-bloque">
      <h4>Ficha</h4>
      ${secciones.length ? secciones.map(s => `
        <div class="lab-ficha lab-ficha--lectura">
          <div class="lab-ficha__cab"><strong>${esc(fichas[s].titulo || s)}</strong><span class="lab-badge ${fichas[s].aprobada ? 'lab-badge--ok' : 'lab-badge--pend'}">${fichas[s].aprobada ? 'Aprobada ✓' : 'Sin aprobar'}</span></div>
          ${(fichas[s].items || []).map(i => `<div class="lab-lectura"><div class="lab-seccion__etiqueta">${esc(i.pregunta)}</div><div class="lab-seccion__texto">${esc(i.respuesta || '—')}</div></div>`).join('')}
        </div>`).join('') : '<p class="text-soft">Todavía no ha aprobado su ficha.</p>'}
    </section>
    <section class="lab-bloque">
      <h4>Contenidos generados</h4>
      <div id="lab-historial-staff"></div>
    </section>`;
  let fotoUrl = '';
  try {
    const f = await get(ref(db, `alumnos/${alumnoId}/fotoUrl`));
    fotoUrl = f.exists() ? f.val() : '';
  } catch (err) { /* sin foto: se muestran las iniciales */ }
  await cargarImagenesVista();
  const dueno = await duenoDelLaboratorio(alumnoId);
  fijarContextoVista({ nombre: a ? a.nombre : '', fotoUrl, perfil: () => ({ id: dueno, fichas }) });
  cargarHistorial(dueno, document.getElementById('lab-historial-staff'), FORMATOS_STAFF);
}

/* ============================================================
   Punto de entrada
   ============================================================ */

// Laboratorio UNEQ: el mismo Laboratorio de los alumnos, pero para la marca (@somosuneq). Lo abre laboratorio-uneq.js.
export async function cargarLaboratorioUneq() {
  modoUneq = true;
  alumnoIdActual = 'uneq';                 // historial, fichas y estrategias de la marca viven bajo este id
  usarCuentaInstagram('uneq');             // todo el equipo publica en la cuenta compartida
  const titulo = document.getElementById('lab-titulo'); if (titulo) titulo.textContent = 'Laboratorio UNEQ';
  // En el Laboratorio UNEQ la cuenta de Instagram se conecta en la Configuración de la sub app: aquí no se muestra el panel.
  const panelIg = document.getElementById('lab-instagram'); if (panelIg) { panelIg.classList.add('hidden'); panelIg.innerHTML = ''; }
  ocultarPestanasLab();   // el calendario de programadas es solo del Laboratorio IA de alumnos
  const el = rootEl();
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML = '<div class="lab-cargando"><span class="lab-spinner"></span> Abriendo el Laboratorio UNEQ…</div>';
  try {
    const r = await abrirLaboratorio(conFase({}));
    datos = r.data;
    fijarContextoVista({ nombre: 'somosuneq', fotoUrl: '', perfil: () => ({ id: 'uneq', fichas: datos && datos.fichas }) });
    fijarWhatsappVenta((datos.estrategiaVenta || {}).whatsapp);
    await cargarImagenesVista();
    pintarAlumno();
  } catch (err) {
    el.innerHTML = `<div class="panel"><p class="lab-error">${esc(mensajeError(err, 'No se pudo abrir el Laboratorio UNEQ. Intenta de nuevo.'))}</p></div>`;
  }
}

export async function cargarLaboratorio() {
  modoUneq = false;
  setAlumnoOpen(false);      // se vuelve a saber al abrir los datos del alumno
  usarCuentaInstagram('');   // aquí cada persona publica en su propia cuenta (la cuenta compartida es del Laboratorio UNEQ)
  // Esta pantalla la comparte el Laboratorio UNEQ: aquí se vuelve al título y se oculta su panel de equipo.
  const titulo = document.getElementById('lab-titulo'); if (titulo) titulo.textContent = 'Laboratorio IA';
  const equipo = document.getElementById('luneq-contenido'); if (equipo) { equipo.classList.add('hidden'); equipo.innerHTML = ''; }
  const role = getCurrentRole();
  // El Director no publica desde aquí: sin franja de conexión con Instagram.
  const franjaIg = document.getElementById('lab-instagram');
  if (role !== 'director') cargarPanelInstagram();
  else if (franjaIg) { franjaIg.classList.add('hidden'); franjaIg.innerHTML = ''; }
  montarPestanasLab();   // pestañas «Crear contenidos» y «Calendario» (por ahora solo Alumno Demo)
  const el = rootEl();
  if (!el) return;
  if (role === 'alumno') return cargarComoAlumno();
  if (role === 'director' || role === 'coach' || role === 'mentor') return cargarComoStaff(role);   // el mentor ve a todos los alumnos (solo lectura)
  el.innerHTML = '';
}

document.querySelectorAll('.nav-item[data-nav="laboratorio-ia"]').forEach(item => {
  item.addEventListener('click', cargarLaboratorio);
});
