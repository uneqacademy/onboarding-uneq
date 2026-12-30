/* ============================================================
   subapp-asistente-chat.js — Asistente Estratégico (Dashboard de la sub app «Laboratorio UNEQ»)
   ============================================================
   Primero se elige la etapa del funnel (por ahora solo Encuentro tiene preguntas). Conversa la estrategia: hace las preguntas definidas en Configuración (de a una y según la
   estrategia elegida), confirma cada respuesta antes de seguir, ayuda con ideas de IA en las preguntas abiertas, muestra
   un resumen y, al confirmar, guarda la estrategia como activa y crea su checklist con responsables.
   Datos: estrategias/configFunnel/encuentro (preguntas y checklist), estrategias/borradores/{uid} (conversación a medias),
   estrategias/activas/{id} (confirmadas), tareas/aplicaciones y tareas/lista (checklist), equipoTareas/miembros.
   La IA (ideas) entra por la función laboratorioEstrategia con etapa «asistente». */

import { db, auth, app } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, set, update, push, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { PARTIDA, COPY_TAREAS, gruposDeCopy } from './subapp-funnel-datos.js';
import { normalizar } from './subapp-funnel-info.js';
import { leerProductos } from './subapp-productos.js';
import { mostrarFotoAsistente } from './subapp-asistente.js';
import { PASOS, sumarDias, hoyChile, fechaCorta } from './tareas-comun.js';

const esc = escaparHtml;
const pedirIA = httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 120000 });
const MAX_CLASES = 10;
// Etapas del funnel, cada una con su color de siempre (ver css/subapp-uneq.css).
const ETAPAS = [
  { id: 'atraccion', nombre: 'Atracción' },
  { id: 'conexion', nombre: 'Conexión' },
  { id: 'encuentro', nombre: 'Encuentro' },
  { id: 'venta', nombre: 'Venta' }
];
const FLECHA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const primerNombre = (nombre) => {
  const n = String(nombre || '').trim();
  return !n || n.includes('@') ? '' : n.split(/\s+/)[0];
};

export function htmlAsistente(nombre) {
  const quien = primerNombre(nombre);
  return `
    <div class="sub-asistente">
      <div class="dash-hero">
        <div class="dash-hero__avatar" id="sub-asistente-avatar" aria-hidden="true">✨</div>
        <div class="sub-asistente__rol">Asistente Estratégico</div>
        <h1 class="dash-hero__titulo">Hola${quien ? ` ${esc(quien)}` : ''}, dime qué estrategia diseñaremos hoy</h1>
      </div>
      <div class="sub-asistente__mensajes" id="sub-asistente-mensajes" aria-live="polite"></div>
      <form class="dash-composer" id="sub-asistente-form" autocomplete="off">
        <textarea id="sub-asistente-input" data-autoaltura rows="1" data-enter-envia placeholder="Escribe aquí…" aria-label="Escribe al Asistente Estratégico" maxlength="2000" disabled></textarea>
        <button type="submit" class="dash-composer__enviar" aria-label="Enviar" disabled>${FLECHA}</button>
      </form>
    </div>`;
}

/* ---------------- Preguntas y respuestas ---------------- */

const nombreEstrategia = (estrategias, valor) => (estrategias || []).find((e) => e.nombre === valor);

// Los pasos de la conversación: las preguntas que aplican a la estrategia elegida, repetidas por clase cuando corresponde.
export function pasosDe(preguntas, resp, estrategias) {
  const estrategia = nombreEstrategia(estrategias, resp.estrategia);
  const primera = preguntas.find((p) => p.id === 'estrategia');
  if (!estrategia) return primera ? [{ clave: 'estrategia', p: primera }] : [];
  const clases = Math.min(MAX_CLASES, Number(resp.cantidadClases) || 0);
  const pasos = [];
  preguntas.filter((p) => p.id === 'estrategia' || p.aplica.includes(estrategia.id)).forEach((p) => {
    if (p.porClase && clases) for (let n = 1; n <= clases; n++) pasos.push({ clave: `${p.id}__${n}`, p, clase: n });
    else pasos.push({ clave: p.id, p });
  });
  return pasos;
}

// Si cambia la estrategia se empieza de nuevo; si cambia la cantidad de clases, sobran las respuestas de las que ya no están.
export function guardarRespuesta(resp, clave, valor) {
  if (clave === 'estrategia' && resp.estrategia && resp.estrategia !== valor) return { estrategia: valor };
  const salida = { ...resp, [clave]: valor };
  if (clave === 'cantidadClases') Object.keys(salida).forEach((k) => { const n = Number(k.split('__')[1]); if (n > Number(valor)) delete salida[k]; });
  return salida;
}

export function textoValor(p, valor) {
  const v = String(valor || '');
  if (p.tipo === 'fecha') return fechaCorta(v);
  if (p.tipo === 'fechahora') { const [f, h] = v.split('T'); return `${fechaCorta(f)} a las ${h} hrs`; }
  return v;
}

const tituloPaso = (paso) => (paso.clave === 'estrategia' ? 'Estrategia' : `${paso.p.titulo}${paso.clase ? ` · Clase ${paso.clase}` : ''}`);

// La pregunta tal como la dice el asistente (si no tiene frase propia, su título).
export function fraseDe(paso, resp) {
  const base = String(paso.p.frase || '').trim() || `${paso.p.titulo}${paso.clase ? ' (clase {clase})' : ''}`;
  return base.split('{estrategia}').join(resp.estrategia || '').split('{clase}').join(paso.clase || '');
}

// Fecha desde la que se cuentan los plazos del checklist.
export function fechaBase(estrategia, resp, hoy) {
  const f = estrategia.base === 'hoy' ? hoy : (resp[estrategia.base] || resp[`${estrategia.base}__1`]);
  return String(f || resp.captacionOrganica || hoy).slice(0, 10);
}

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// Cargo del checklist que cubre cada función del equipo (cuando nadie tiene ese cargo escrito).
const CARGOS_DE_FUNCION = {
  gestoraContenidos: 'gestora de contenidos en rrss', diseno: 'diseno e identidad visual', web: 'webmaster',
  automatizaciones: 'automatizaciones', trafficker: 'publicidad y marketing'
};

// La persona del equipo cuyo cargo coincide; si nadie lo tiene, la tarea queda sin asignar.
export function responsableDe(cargo, miembros) {
  const buscado = sinTildes(cargo);
  if (!buscado) return '';
  const activos = Object.entries(miembros || {}).filter(([, m]) => m && m.activo !== false);
  const igual = activos.find(([, m]) => sinTildes(m.cargo) === buscado)
    || activos.find(([, m]) => { const c = sinTildes(m.cargo); return c && (c.includes(buscado) || buscado.includes(c)); })
    || activos.find(([, m]) => Object.keys(m.roles || {}).some((r) => m.roles[r] && CARGOS_DE_FUNCION[r] === buscado));
  return igual ? igual[0] : '';
}

/* ---------------- Conversación ---------------- */

export function conectarAsistente(cont) {
  const caratula = cont.querySelector('#sub-asistente-avatar');
  const ponerCaras = () => cont.querySelectorAll('.sub-av').forEach((a) => { a.innerHTML = caratula.innerHTML; });
  mostrarFotoAsistente(caratula).then(ponerCaras);
  const lista = cont.querySelector('#sub-asistente-mensajes');
  const form = cont.querySelector('#sub-asistente-form');
  const input = cont.querySelector('#sub-asistente-input');
  const enviar = form.querySelector('button');

  let config = null;
  let resp = {};
  let alEnviar = null;     // qué hace el cuadro de texto en este momento
  let ocupado = false;

  const uid = auth.currentUser && auth.currentUser.uid;
  const rutaBorrador = () => `estrategias/borradores/${uid}`;
  const vivo = () => cont.contains(lista);

  function componer(accion, texto = 'Escribe aquí…') {
    alEnviar = accion;
    input.disabled = enviar.disabled = !accion;
    input.placeholder = accion ? texto : 'Usa los botones de arriba';
    if (accion) input.focus({ preventScroll: true });
  }

  function decir(quien, html) {
    const d = document.createElement('div');
    d.className = `sub-msg sub-msg--${quien}`;
    d.innerHTML = quien === 'ia' ? `<span class="sub-av" aria-hidden="true">${caratula.innerHTML}</span><div class="sub-msg__txt">${html}</div>` : html;
    lista.appendChild(d);
    // Con la conversación en marcha, el saludo se achica y el chat toma el espacio.
    cont.querySelector('.sub-asistente').classList.toggle('sub-asistente--chat', quien !== 'centro');
    lista.scrollTop = lista.scrollHeight;
    return d;
  }
  const decirYo = (texto) => decir('yo', esc(texto));

  // Mensaje del asistente con botones: al elegir uno, los botones anteriores dejan de servir.
  function preguntarCon(html, botones, quien = 'ia', enLista = false) {
    lista.querySelectorAll('.sub-msg button, .sub-msg input').forEach((b) => { b.disabled = true; });
    const acciones = !botones.length ? '' : enLista
      ? `<ol class="sub-opciones">${botones.map((b, i) => `<li><button type="button" data-b="${i}"><span class="sub-opciones__num">${i + 1}</span>${esc(b.texto)}</button></li>`).join('')}</ol>`
      : `<div class="sub-msg__acciones">${botones.map((b, i) => `<button type="button" class="btn ${b.principal ? 'btn--primary' : 'btn--ghost'}" data-b="${i}">${esc(b.texto)}</button>`).join('')}</div>`;
    const d = decir(quien, `${html}${acciones}`);
    d.querySelectorAll('[data-b]').forEach((el) => el.addEventListener('click', () => { if (!ocupado) botones[Number(el.dataset.b)].al(); }));
    // Si el mensaje es más alto que el chat, se muestra desde la pregunta.
    lista.scrollTop += d.getBoundingClientRect().top - lista.getBoundingClientRect().top - 8;
    return d;
  }

  async function guardarBorrador() {
    try { await set(ref(db, rutaBorrador()), { respuestas: resp, actualizadoEn: serverTimestamp() }); }
    catch (err) { console.error('No se pudo guardar el avance de la estrategia:', err); }
  }

  const losPasos = () => pasosDe(config.preguntas, resp, config.estrategias);
  const pendiente = () => losPasos().find((s) => resp[s.clave] === undefined);

  /* ----- Inicio: la etapa del funnel y la estrategia, centradas ----- */

  function elegirEtapa() {
    if (!vivo()) return;
    lista.innerHTML = '';
    const d = preguntarCon(`<p class="sub-centro__texto">Primero, elige la etapa del funnel</p>
      <div class="sub-eleccion">${ETAPAS.map((e) => `<button type="button" class="sub-opcion" data-etapa="${e.id}">${e.nombre}</button>`).join('')}</div>
      <p class="sub-centro__nota" hidden></p>`, [], 'centro');
    const elegir = (e) => {
      if (e.id === 'encuentro') { lista.innerHTML = ''; siguiente(); return; }
      const nota = d.querySelector('.sub-centro__nota');
      nota.hidden = false;
      nota.textContent = `Todavía no hemos configurado las preguntas de ${e.nombre}. Por ahora podemos diseñar Encuentro.`;
    };
    d.querySelectorAll('[data-etapa]').forEach((b) => b.addEventListener('click', () => elegir(ETAPAS.find((e) => e.id === b.dataset.etapa))));
    componer((t) => {
      const e = ETAPAS.find((x) => sinTildes(x.nombre) === sinTildes(t));
      if (e) elegir(e);
      else { const nota = d.querySelector('.sub-centro__nota'); nota.hidden = false; nota.textContent = 'Elige una de las cuatro etapas.'; }
    }, 'Elige una etapa o escríbela…');
  }

  function preguntarEstrategia(paso) {
    lista.innerHTML = '';
    const d = preguntarCon(`<span class="sub-etiqueta">Encuentro</span>
      <div class="sub-eleccion">${paso.p.opciones.map((o, i) => `<button type="button" class="sub-opcion" data-etapa="encuentro" data-i="${i}">${esc(o)}</button>`).join('')}</div>`,
    [{ texto: '← Cambiar etapa', al: elegirEtapa }], 'centro');
    d.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => confirmar(paso, paso.p.opciones[Number(b.dataset.i)])));
    componer((t) => {
      const o = paso.p.opciones.find((x) => sinTildes(x) === sinTildes(t));
      if (o) confirmar(paso, o); else preguntarEstrategia(paso);
    }, 'Elige una estrategia o escríbela…');
  }

  function siguiente() {
    if (!vivo()) return;
    const paso = pendiente();
    if (paso) preguntar(paso);
    else resumen();
  }

  function preguntar(paso) {
    // La primera vez, la estrategia se elige centrada y sin título: el saludo ya la pregunta.
    if (paso.clave === 'estrategia' && !resp.estrategia) { preguntarEstrategia(paso); return; }
    const { p } = paso;
    const titulo = `<p>${esc(fraseDe(paso, resp))}</p>`;
    if (p.tipo === 'opcion') {
      preguntarCon(titulo, p.opciones.map((o) => ({ texto: o, al: () => { decirYo(o); confirmar(paso, o); } })), 'ia', true);
      componer((t) => {
        const o = (/^\d+$/.test(t) && p.opciones[Number(t) - 1]) || p.opciones.find((x) => sinTildes(x) === sinTildes(t)) || p.opciones.find((x) => sinTildes(x).includes(sinTildes(t)));
        decirYo(t);
        if (o) confirmar(paso, o); else { decir('ia', 'No encontré esa opción. Elige una de la lista.'); preguntar(paso); }
      }, 'Elige una opción o escribe su número…');
    } else if (p.tipo === 'numero') {
      preguntarCon(`${titulo}<span class="text-soft">Escribe un número del 1 al ${MAX_CLASES}.</span>`, []);
      componer((t) => {
        const n = Number(t);
        decirYo(t);
        if (Number.isInteger(n) && n >= 1 && n <= MAX_CLASES) confirmar(paso, String(n));
        else { decir('ia', `Necesito un número entre 1 y ${MAX_CLASES}.`); preguntar(paso); }
      }, 'Cantidad…');
    } else if (p.tipo === 'fecha' || p.tipo === 'fechahora') {
      const conHora = p.tipo === 'fechahora';
      const d = preguntarCon(`${titulo}
        <div class="sub-msg__fecha"><input type="date" aria-label="Fecha" min="${hoyChile()}">${conHora ? '<input type="time" aria-label="Hora (Chile)">' : ''}</div>
        ${conHora ? '<span class="text-soft">Hora de Chile.</span>' : ''}`, [{ texto: 'Listo', principal: true, al: () => {
        const f = d.querySelector('input[type="date"]').value;
        const h = conHora ? d.querySelector('input[type="time"]').value : '';
        if (!f || (conHora && !h)) { d.querySelector('.sub-msg__fecha').classList.add('sub-msg__fecha--falta'); return; }
        const v = conHora ? `${f}T${h}` : f;
        decirYo(textoValor(p, v));
        confirmar(paso, v);
      } }]);
      componer(null);
    } else {
      preguntarCon(titulo, p.ia ? [{ texto: '💡 Dame ideas', al: () => { decirYo('Dame ideas'); ideas(paso, ''); } }] : []);
      escribirRespuesta(paso);
    }
  }

  const escribirRespuesta = (paso) => componer((t) => { decirYo(t); confirmar(paso, t); }, 'Escribe tu respuesta o una indicación…');

  function confirmar(paso, valor) {
    const { p } = paso;
    const inicio = paso.clave === 'estrategia' && !resp.estrategia;
    if (inicio) lista.innerHTML = '';
    const aviso = paso.clave === 'estrategia' && resp.estrategia && resp.estrategia !== valor
      ? 'Al cambiar la estrategia se borran las demás respuestas.'
      : avisoFechas(paso.clave, valor);
    const botones = [{ texto: 'Sí', principal: true, al: () => {
      if (inicio) { lista.innerHTML = ''; decirYo(`Estrategia: ${valor}`); } else decirYo('Sí');
      resp = guardarRespuesta(resp, paso.clave, valor);
      guardarBorrador();
      siguiente();
    } }];
    if (p.tipo === 'texto' && p.ia) botones.push({ texto: '💡 Mejorarlo con ideas', al: () => { decirYo('Mejóralo con ideas'); ideas(paso, valor); } });
    botones.push({ texto: 'Cambiar', al: () => { if (!inicio) decirYo('Cambiar'); preguntar(paso); } });
    preguntarCon(inicio
      ? `<span class="sub-etiqueta">Encuentro</span><p class="sub-centro__texto">¿Confirmo la estrategia <strong>${esc(valor)}</strong>?</p>`
      : `${p.tipo === 'texto' ? `<p>Así quedaría:</p><blockquote>${esc(textoValor(p, valor))}</blockquote><p>¿Lo confirmo?</p>` : `<p><strong>${esc(textoValor(p, valor))}</strong>, anotado. ¿Lo confirmo?</p>`}${aviso ? `<p class="sub-msg__aviso">⚠️ ${esc(aviso)}</p>` : ''}`, botones, inicio ? 'centro' : 'ia');
    if (p.tipo === 'texto') escribirRespuesta(paso); else componer(null);
  }

  function avisoFechas(clave, valor) {
    if (!String(clave).startsWith('captacion')) return '';
    const principal = resp.fechaWebinar || resp.fechaClases__1;
    return principal && valor > principal.slice(0, 10) ? 'La captación quedaría después de la fecha principal. Revisa que sea correcto.' : '';
  }

  async function ideas(paso, mensaje) {
    ocupado = true;
    componer(null);
    lista.querySelectorAll('.sub-msg button').forEach((b) => { b.disabled = true; });
    const espera = decir('ia', '<span class="lab-spinner"></span> Pensando ideas…');
    const pasos = losPasos();
    try {
      const r = await pedirIA({
        uneq: true, etapa: 'asistente', accion: 'ideas', pregunta: paso.p.titulo, nota: paso.p.nota, clase: paso.clase || 0,
        estrategia: resp.estrategia || '', mensaje,
        anteriores: pasos.filter((s) => resp[s.clave] !== undefined && s.clave !== paso.clave).map((s) => ({ pregunta: tituloPaso(s), respuesta: textoValor(s.p, resp[s.clave]) }))
      });
      espera.remove();
      ocupado = false;
      const { comentario, propuestas } = r.data;
      preguntarCon(`${esc(comentario || 'Aquí van algunas ideas:')}<ol>${propuestas.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><span class="text-soft">Elige una, escribe tu versión o dime qué ajustar.</span>`,
        [...propuestas.map((x, i) => ({ texto: `Usar la ${i + 1}`, al: () => { decirYo(`Usar la ${i + 1}`); confirmar(paso, x); } })), { texto: 'Otras ideas', al: () => { decirYo('Otras ideas'); ideas(paso, mensaje); } }]);
      // Lo que se escriba ahora puede ser la respuesta o un ajuste para la IA: se pregunta cuál.
      componer((t) => {
        decirYo(t);
        preguntarCon('¿Es tu respuesta o quieres que ajuste las ideas?', [
          { texto: 'Es mi respuesta', principal: true, al: () => confirmar(paso, t) },
          { texto: 'Ajusta las ideas', al: () => ideas(paso, `${t}\n\nIdeas anteriores:\n${propuestas.join('\n')}`) }
        ]);
      }, 'Escribe tu versión o qué ajustar…');
    } catch (err) {
      console.error('Asistente Estratégico: no se pudieron pedir ideas:', err);
      espera.remove();
      ocupado = false;
      const motivo = ['functions/permission-denied', 'functions/resource-exhausted'].includes(err.code) ? err.message : 'No pude pedir las ideas ahora.';
      preguntarCon(`${esc(motivo)} Puedes escribir tu respuesta o intentarlo de nuevo.`, [{ texto: 'Intentar de nuevo', al: () => ideas(paso, mensaje) }]);
      escribirRespuesta(paso);
    }
  }

  /* ----- Resumen y confirmación final ----- */

  function resumen() {
    const pasos = losPasos();
    const d = preguntarCon(`<p>Listo, esto es lo que definimos. Revísalo con calma: al confirmar, la <strong>estrategia</strong> y la <strong>modalidad</strong> ya no se podrán cambiar.</p>
      <dl class="sub-resumen">${pasos.map((s, i) => `<div><dt>${esc(tituloPaso(s))}</dt><dd>${esc(textoValor(s.p, resp[s.clave]))}</dd><button type="button" class="btn btn--ghost" data-editar="${i}">Cambiar</button></div>`).join('')}</dl>`,
    [{ texto: 'Confirmar estrategia', principal: true, al: () => confirmarEstrategia(d) }, { texto: 'Empezar de nuevo', al: reiniciar }]);
    d.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
      if (ocupado) return;
      const s = pasos[Number(b.dataset.editar)];
      decirYo(`Cambiar: ${tituloPaso(s)}`);
      preguntar(s);
    }));
    componer(null);
  }

  async function confirmarEstrategia(mensaje) {
    if (ocupado) return;
    ocupado = true;
    mensaje.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const espera = decir('ia', '<span class="lab-spinner"></span> Guardando la estrategia y creando el checklist…');
    try {
      const estrategia = nombreEstrategia(config.estrategias, resp.estrategia);
      const pasos = losPasos();
      const hoy = hoyChile();
      const base = fechaBase(estrategia, resp, hoy);
      const nombre = [estrategia.nombre, resp.producto, fechaCorta(base)].filter(Boolean).join(' · ');
      const miembros = (await get(ref(db, 'equipoTareas/miembros'))).val() || {};
      const id = push(ref(db, 'estrategias/activas')).key;
      const appId = push(ref(db, 'tareas/aplicaciones')).key;
      const contexto = pasos.filter((s) => s.p.tipo !== 'texto' || ['promesa', 'nombreSesion', 'nombreRecurso'].includes(s.p.id)).map((s) => `${tituloPaso(s)}: ${textoValor(s.p, resp[s.clave])}`).join('\n');
      const cambios = {};
      cambios[`estrategias/activas/${id}`] = {
        etapa: 'encuentro', nombre, estrategia: estrategia.id, estrategiaNombre: estrategia.nombre, etapas: estrategia.venta ? ['encuentro', 'venta'] : ['encuentro'], producto: resp.producto || '', estado: 'activa', aplicacionId: appId, fechaBase: base,
        respuestas: pasos.map((s) => ({ clave: s.clave, pregunta: tituloPaso(s), valor: resp[s.clave], tipo: s.p.tipo, bloqueada: s.p.bloqueada })),
        confirmadaEn: serverTimestamp(), confirmadaPor: uid
      };
      cambios[`tareas/aplicaciones/${appId}`] = { estrategiaId: id, estrategiaNombre: estrategia.nombre, nombre, fechaClave: base, archivada: false, creadoEn: serverTimestamp() };
      let sinAsignar = 0, pasadas = 0;
      const cantidades = (config.cantidades || {})[estrategia.id] || {};
      // Las tareas de Copy llevan su lista de entregables; si no aplican (p. ej. modalidad sin web o sin correos) no se crean.
      const tareas = (config.checklist[estrategia.id] || []).map((t) => ({ t, grupos: t.copy ? gruposDeCopy(t.copy, cantidades, resp) : undefined })).filter((x) => x.grupos !== null);
      tareas.forEach(({ t, grupos }) => {
        const responsable = responsableDe(t.cargo, miembros);
        const fechaEntrega = sumarDias(base, t.dias);
        if (!responsable) sinAsignar++;
        if (fechaEntrega < hoy) pasadas++;
        const copy = t.copy ? COPY_TAREAS[t.copy] : null;
        cambios[`tareas/lista/${push(ref(db, 'tareas/lista')).key}`] = {
          estado: 'pendiente', creadoEn: serverTimestamp(), creadoPor: uid, actualizadoEn: serverTimestamp(), actualizadoPorNombre: 'Asistente Estratégico',
          aplicacionId: appId, aplicacionNombre: nombre, estrategiaNombre: estrategia.nombre, etapa: 'encuentro', tipo: copy ? 'copy' : 'manual',
          titulo: t.tarea, detalle: `${t.cargo ? `Cargo responsable: ${t.cargo}\n` : ''}${contexto}`, fechaEntrega, responsable, pasos: PASOS.manual,
          responsableNombre: responsable ? ((miembros[responsable] || {}).nombre || '') : '',
          ...(copy ? { copy: t.copy, seccion: copy.seccion, recurso: copy.recurso, indicaciones: copy.indicaciones, ...(grupos ? { grupos } : {}) } : {})
        };
      });
      await update(ref(db), cambios);
      try { await remove(ref(db, rutaBorrador())); } catch (e) { /* el borrador se pisa en la próxima estrategia */ }
      espera.remove();
      ocupado = false;
      resp = {};
      preguntarCon(`✅ <strong>Estrategia confirmada: ${esc(nombre)}</strong>${estrategia.venta ? '' : '<p>Queda solo para Encuentro.</p>'}<p>Creé ${tareas.length} tareas en el Checklist.${sinAsignar ? ` ${sinAsignar} quedaron sin responsable porque nadie del equipo tiene ese cargo.` : ''}${pasadas ? ` ⚠️ ${pasadas} quedan con fecha ya pasada: revísalas.` : ''}</p>`, [
        { texto: 'Ver el Checklist', principal: true, al: () => { document.querySelector('#sidebar .nav-item[data-nav="estrategias"]')?.click(); document.querySelector('[data-pestana="seguimiento"]')?.click(); } },
        { texto: 'Ver el Historial', al: () => document.querySelector('#sidebar .nav-item[data-nav="sub-historial"]')?.click() },
        { texto: 'Diseñar otra estrategia', al: elegirEtapa }
      ]);
      componer(null);
    } catch (err) {
      console.error('Asistente Estratégico: no se pudo confirmar la estrategia:', err);
      espera.remove();
      ocupado = false;
      decir('ia', 'No se pudo guardar. Tus respuestas siguen aquí; intenta de nuevo.');
      resumen();
    }
  }

  async function reiniciar() {
    if (!confirm('¿Borrar las respuestas de esta estrategia y empezar de nuevo?')) return;
    resp = {};
    try { await remove(ref(db, rutaBorrador())); } catch (e) { /* se pisará al responder */ }
    elegirEtapa();
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = input.value.trim();
    if (!texto || !alEnviar || ocupado) return;
    input.value = '';
    input.style.height = '';
    alEnviar(texto);
  });

  (async () => {
    try {
      const [c, b] = await Promise.all([get(ref(db, 'estrategias/configFunnel/encuentro')), get(ref(db, rutaBorrador()))]);
      config = normalizar(c.exists() ? c.val() : PARTIDA.encuentro);
      // El producto de la estrategia se elige entre los de la Fase 3 (así la IA sabe su punto A y B).
      const productos = await leerProductos().catch(() => []);
      const pregunta = config.preguntas.find((p) => p.id === 'producto');
      if (pregunta && productos.length) pregunta.opciones = productos.map((p) => p.nombre);
      if (!vivo()) return;
      const guardadas = (b.val() || {}).respuestas;
      if (!guardadas || !Object.keys(guardadas).length) { elegirEtapa(); return; }
      preguntarCon(`<p class="sub-centro__texto">Tienes una estrategia de <strong>Encuentro</strong> a medias${guardadas.estrategia ? ` (<strong>${esc(guardadas.estrategia)}</strong>)` : ''}. ¿La seguimos?</p>`, [
        { texto: 'Continuar', principal: true, al: () => { lista.innerHTML = ''; resp = guardadas; siguiente(); } },
        { texto: 'Empezar de nuevo', al: async () => { try { await remove(ref(db, rutaBorrador())); } catch (e) { /* se pisará */ } elegirEtapa(); } }
      ], 'centro');
    } catch (err) {
      console.error('No se pudo iniciar el Asistente Estratégico:', err);
      if (vivo()) decir('ia', 'No pude cargar las preguntas. Diseñar estrategias está disponible para la Dirección y el Director Estratégico; si es tu caso, revisa tu conexión y vuelve a abrir el Dashboard.');
    }
  })();
}
