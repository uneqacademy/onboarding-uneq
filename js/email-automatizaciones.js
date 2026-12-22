/* ============================================================
   email-automatizaciones.js — Email Marketing: correos que salen solos (Automatizaciones → Correos automáticos)
   ============================================================
   Una automatización es: cuándo se envía (disparador y espera), condiciones opcionales y su correo (un correo con
   estado «automatico», que se escribe con el mismo editor de bloques). Datos en emailMarketing/automatizaciones; los
   envía el servidor (repo de funciones, email-automatizaciones.js), que deja sus cifras en emailMarketing/autoEstado. */

import { ref, set, update, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { db } from './firebase-config.js';
import { crearFiltro } from './email-filtro-ui.js';
import { describir, limpiarCondiciones } from './email-segmentos.js';
import { ESTADOS_CONTACTO } from './email-tablas.js';

const TIPOS = [
  ['lista', 'Alguien entra a una lista'],
  ['apertura', 'Alguien abre un correo'],
  ['clic', 'Alguien hace clic en un correo'],
  ['sinAbrir', 'Alguien no abre una campaña'],
  ['fecha', 'Es el cumpleaños (u otra fecha) de alguien']
];
const UNIDADES = [['min', 'minutos'], ['horas', 'horas'], ['dias', 'días']];
const NOMBRE_UNIDAD = { min: ['minuto', 'minutos'], horas: ['hora', 'horas'], dias: ['día', 'días'] };
const MIDEN = ['apertura', 'clic', 'sinAbrir'];

const tiempo = (e) => `${e.n} ${NOMBRE_UNIDAD[e.unidad || 'min'][Number(e.n) === 1 ? 0 : 1]}`;

export function crearAutomaticos(h) {
  const { esc, campo, entrada, boton, panel, decir } = h;
  let abierta = null;      // id de la automatización abierta
  let ficha = null;        // lo que se está editando (se guarda con «Guardar»)
  const filtro = crearFiltro(h, ESTADOS_CONTACTO, (que) => {
    if (que === 'campanas') return;
    h.ensuciar();
    if (que === 'panel') pintarFiltro();
  });

  const todas = () => h.lista(h.datos().automatizaciones);
  const correoDe = (id) => (h.datos().correos || {})[id] || {};
  const nombreCorreo = (id) => correoDe(id).asunto || 'correo sin asunto';
  const camposFecha = () => h.lista(h.datos().campos).filter(([, c]) => c.tipo === 'fecha');

  function cuando(a) {
    const que = {
      lista: `Cuando alguien entra a «${h.nombreLista(a.valor) || '…'}»`,
      apertura: `Cuando alguien abre ${a.valor ? `«${nombreCorreo(a.valor)}»` : 'cualquier correo'}`,
      clic: `Cuando alguien hace clic en ${a.valor ? `«${nombreCorreo(a.valor)}»` : 'cualquier correo'}`,
      sinAbrir: `Si no abre «${a.valor ? nombreCorreo(a.valor) : '…'}»`,
      fecha: `El día de «${(h.datos().campos || {})[a.valor]?.nombre || '…'}»`
    }[a.tipo];
    const e = a.espera || {};
    if (a.tipo === 'fecha') return `${que}, cerca de las 10:00`;
    if (a.tipo === 'sinAbrir') return `${que} en ${tiempo(e)}`;
    return `${que} · ${Number(e.n) ? `${tiempo(e)} después` : 'al instante'}`;
  }

  const estadoDe = (a) => `<span class="em-chip${a.activo ? ' em-chip--activo' : ''}">${a.activo ? 'Activa' : 'Pausada'}</span>`;

  function cifras(id, a) {
    const e = (h.datos().autoEstado || {})[id] || {};
    const m = (h.datos().metricas || {})[a.correoId] || {};
    return `Enviados ${e.enviados || 0} · Abiertos ${m.aperturas || 0} · Clics ${m.clics || 0}`;
  }

  /* ---------------- Lista ---------------- */

  function htmlLista() {
    const filas = todas().sort(([, a], [, b]) => (b.creadoEn || 0) - (a.creadoEn || 0));
    return `<div class="em-acciones">${boton('auto-nueva', '+ Nueva automatización', 'btn--primary')}</div>
      ${filas.length ? `<div class="em-cajas">${filas.map(([id, a]) => {
    const error = (h.datos().autoEstado || {})[id]?.error;
    return `<div class="em-caja-grupo"><button type="button" class="em-caja" data-act="auto-abrir" data-id="${esc(id)}">
          <span>${estadoDe(a)}</span><strong>${esc(a.nombre || 'Sin nombre')}</strong>
          <small>${esc(cuando(a))}</small><small>${esc(cifras(id, a))}</small>
          ${error ? `<small class="em-mal">${esc(error)}</small>` : ''}</button>${boton('auto-duplicar', 'Duplicar', 'btn--ghost em-duplicar', `data-id="${esc(id)}"`)}</div>`;
  }).join('')}</div>`
    : '<p class="em-vacio">Aún no tienes correos automáticos. Por ejemplo: una bienvenida cuando alguien se inscribe en una lista.</p>'}`;
  }

  /* ---------------- Una automatización ---------------- */

  const opciones = (lista, elegido) => lista.map(([v, n]) => `<option value="${esc(v)}"${v === elegido ? ' selected' : ''}>${esc(n)}</option>`).join('');

  // Correos sobre los que se puede medir una apertura o un clic (menos el propio).
  function correosElegibles(a) {
    return h.lista(h.datos().correos)
      .filter(([id, c]) => id !== a.correoId && (c.asunto || id === a.valor))
      .filter(([id, c]) => (a.tipo === 'sinAbrir' ? ['borrador', 'programado'].includes(c.estado) || id === a.valor : true))
      .sort(([, x], [, y]) => (y.creadoEn || 0) - (x.creadoEn || 0))
      .map(([id, c]) => [id, `${c.asunto || 'Sin asunto'}${c.estado === 'automatico' ? ' (automático)' : c.estado === 'enviado' ? ' (enviada)' : c.estado === 'programado' ? ' (programada)' : ''}`]);
  }

  function htmlDisparador(a) {
    if (a.tipo === 'lista') {
      return `${campo('Lista', `<select id="em-auto-valor">${h.opcionesListas(a.valor, 'Elige una lista…')}</select>`, 'Quienes ya estaban en la lista antes de activarla no reciben el correo.')}
        <label class="em-casilla"><input type="checkbox" id="em-auto-manual"${a.manual ? ' checked' : ''}> Incluir también a quienes agrego o importo a mano (si no, solo quienes llegan por un formulario).</label>`;
    }
    if (a.tipo === 'fecha') {
      const fechas = camposFecha();
      return fechas.length
        ? campo('Campo de fecha', `<select id="em-auto-valor">${opciones([['', 'Elige un campo…'], ...fechas.map(([id, c]) => [id, c.nombre])], a.valor)}</select>`, 'Se envía una vez al año, el día que coincide con esa fecha, cerca de las 10:00 de Chile.')
        : '<div class="em-aviso em-aviso--ojo">Primero crea un campo de tipo fecha (por ejemplo «Cumpleaños») en Ajustes, y pídelo en tu formulario.</div>';
    }
    if (a.tipo === 'sinAbrir') {
      return campo('Campaña', `<select id="em-auto-valor">${opciones([['', 'Elige una campaña…'], ...correosElegibles(a)], a.valor)}</select>`, 'Elige una que todavía no hayas enviado: el plazo cuenta desde que la envías.');
    }
    return campo('Correo', `<select id="em-auto-valor">${opciones([['', 'Cualquier correo'], ...correosElegibles(a)], a.valor)}</select>`);
  }

  function htmlEspera(a) {
    if (a.tipo === 'fecha') return '';
    const e = a.espera || {};
    const sinAbrir = a.tipo === 'sinAbrir';
    return campo(sinAbrir ? 'Plazo para abrirla' : 'Cuánto esperar',
      `<div class="em-espera"><input id="em-auto-n" type="number" min="${sinAbrir ? 1 : 0}" max="365" value="${Number(e.n) || 0}" inputmode="numeric"><select id="em-auto-unidad">${opciones(sinAbrir ? UNIDADES.slice(1) : UNIDADES, e.unidad || 'min')}</select></div>`,
      sinAbrir ? 'Saber quién abrió es aproximado: algunos programas de correo ocultan o simulan la apertura.' : 'Con 0 sale al instante (en menos de un minuto).');
  }

  function htmlFicha() {
    const a = ficha;
    const c = correoDe(a.correoId);
    const error = (h.datos().autoEstado || {})[abierta]?.error;
    return `<div class="em-acciones">${boton('auto-volver', '← Todas las automatizaciones')}</div>
      <div class="em-estado">${estadoDe(a)}<span>${esc(cifras(abierta, a))}</span></div>
      ${error ? `<div class="em-aviso em-aviso--error">Último problema: ${esc(error)}</div>` : ''}
      ${panel('1. Cuándo se envía', `
        ${campo('Nombre (solo lo ves tú)', entrada('em-auto-nombre', a.nombre, 'maxlength="80" placeholder="Ej.: Bienvenida a la clase gratis"'))}
        ${campo('Cuando…', `<select id="em-auto-tipo">${opciones(TIPOS, a.tipo)}</select>`)}
        ${htmlDisparador(a)}
        ${htmlEspera(a)}`)}
      ${panel('2. Solo si… (opcional)', '<div id="em-auto-filtro"></div>')}
      ${panel('3. El correo', `
        <div class="em-bandeja"><strong>${esc(c.asunto || 'Todavía sin asunto')}</strong><span>${esc(c.vistaPrevia || '')}</span></div>
        <div class="em-acciones">${boton('auto-correo', c.asunto ? 'Editar el correo' : 'Escribir el correo', 'btn--accent')}</div>`)}
      <p class="em-ayuda">Cada persona recibe esta automatización una sola vez${a.tipo === 'fecha' ? ' al año' : ''}. A quien se dio de baja no se le escribe.</p>
      <div class="em-acciones">${boton('auto-guardar', 'Guardar', 'btn--primary')}${a.activo ? boton('auto-pausar', 'Pausar') : boton('auto-activar', 'Activar', 'btn--accent')}${boton('auto-duplicar', 'Duplicar', 'btn--ghost', `data-id="${esc(abierta)}"`)}${boton('auto-eliminar', 'Eliminar', 'btn--danger')}</div>`;
  }

  function pintarFiltro() {
    const el = h.$('#em-auto-filtro');
    if (el) el.innerHTML = filtro.htmlPanel('', 'Sin condiciones: se envía a todos los que cumplan lo de arriba.');
  }

  // Lo escrito en pantalla pasa a la ficha.
  function leer() {
    const v = (id) => (h.$(id) ? h.$(id).value.trim() : null);
    if (v('#em-auto-nombre') !== null) ficha.nombre = v('#em-auto-nombre');
    if (v('#em-auto-valor') !== null) ficha.valor = v('#em-auto-valor');
    if (v('#em-auto-n') !== null) ficha.espera = { n: Math.max(0, Math.min(365, Math.round(Number(v('#em-auto-n')) || 0))), unidad: v('#em-auto-unidad') };
    if (h.$('#em-auto-manual')) ficha.manual = h.$('#em-auto-manual').checked;
  }

  function abrir(id) {
    const a = (h.datos().automatizaciones || {})[id];
    if (!a) return;
    abierta = id;
    ficha = { ...a, espera: { n: 0, unidad: 'min', ...(a.espera || {}) } };
    filtro.cargar(Object.values(a.condiciones || {}));
    h.limpiar();
    h.pintar();
  }

  async function guardar(extra = {}) {
    leer();
    const cambios = {
      nombre: ficha.nombre || '', tipo: ficha.tipo, valor: ficha.valor || '', espera: ficha.espera,
      manual: ficha.tipo === 'lista' && !!ficha.manual, condiciones: limpiarCondiciones(filtro.conds()), actualizadoEn: Date.now(), ...extra
    };
    Object.assign(ficha, cambios);
    h.limpiar();
    await update(ref(db, `emailMarketing/automatizaciones/${abierta}`), cambios);
  }

  // Lo que falta para activarla.
  function falta() {
    leer();
    const a = ficha;
    if (!a.nombre) return 'Ponle un nombre.';
    if (a.tipo === 'lista' && !h.nombreLista(a.valor)) return 'Elige la lista.';
    if (a.tipo === 'fecha' && !(h.datos().campos || {})[a.valor]) return 'Elige el campo de fecha.';
    if (a.tipo === 'sinAbrir' && !a.valor) return 'Elige la campaña.';
    if (a.tipo === 'sinAbrir' && (!a.espera.n || a.espera.unidad === 'min')) return 'El plazo para abrirla debe ser de al menos 1 hora.';
    if (MIDEN.includes(a.tipo) && !h.datos().config?.conjunto) return 'Para usar aperturas y clics hay que completar «Aperturas y clics» en Ajustes.';
    return h.faltaPara(correoDe(a.correoId), false);
  }

  const acciones = {
    'auto-abrir': (b) => abrir(b.dataset.id),
    'auto-volver'() {
      if (!h.sePuedeSalir()) return;
      abierta = null;
      decir('');
      h.pintar();
    },
    async 'auto-nueva'() {
      const auto = push(ref(db, 'emailMarketing/automatizaciones'));
      const correo = push(ref(db, 'emailMarketing/correos'));
      await set(correo, { asunto: '', cuerpo: 'Hola {nombre},\n\n', estado: 'automatico', automatizacionId: auto.key, creadoEn: Date.now() });
      const nueva = { nombre: '', activo: false, tipo: 'lista', valor: '', espera: { n: 0, unidad: 'min' }, correoId: correo.key, creadoEn: Date.now() };
      await set(auto, nueva);
      abierta = auto.key;
      ficha = nueva;
      filtro.cargar([]);
      h.pintar();
    },
    async 'auto-guardar'() {
      if (ficha.activo) { const mal = falta(); if (mal) return decir(`Está activa y le falta algo: ${mal}`, 'error'); }
      await guardar();
      h.pintar();
      decir('Guardado.', 'ok');
    },
    async 'auto-activar'() {
      const mal = falta();
      if (mal) return decir(mal, 'error');
      if (ficha.tipo === 'sinAbrir' && correoDe(ficha.valor).estado === 'enviado'
        && !window.confirm('Esa campaña ya se envió: solo saldrá lo que ya estaba en espera. ¿Activar igual?')) return;
      await guardar({ activo: true });
      h.pintar();
      decir(`Activada. ${cuando(ficha)}.`, 'ok');
    },
    async 'auto-pausar'() {
      await guardar({ activo: false });
      h.pintar();
      decir('Pausada: no saldrán correos de esta automatización.', 'ok');
    },
    // La copia queda pausada, con su propio correo, y se abre para editarla y activarla.
    async 'auto-duplicar'(b) {
      const a = (h.datos().automatizaciones || {})[b.dataset.id];
      if (!a || !h.sePuedeSalir()) return;
      const auto = push(ref(db, 'emailMarketing/automatizaciones'));
      const correo = push(ref(db, 'emailMarketing/correos'));
      await set(correo, { ...h.copiaDeCorreo(correoDe(a.correoId)), estado: 'automatico', automatizacionId: auto.key });
      const copia = {
        ...a, nombre: `${(a.nombre || 'Sin nombre').slice(0, 72)} (copia)`, activo: false, correoId: correo.key, creadoEn: Date.now(),
        condiciones: Object.values(a.condiciones || {}), actualizadoEn: Date.now()
      };
      await set(auto, copia);
      abrir(auto.key);
      decir('Copia creada y pausada. Revísala y pulsa Activar.', 'ok');
    },
    async 'auto-eliminar'() {
      if (!window.confirm('¿Eliminar esta automatización y su correo?')) return;
      const id = abierta;
      const { correoId } = ficha;
      abierta = null;
      h.limpiar();
      await remove(ref(db, `emailMarketing/automatizaciones/${id}`));
      await remove(ref(db, `emailMarketing/correos/${correoId}`));
      h.pintar();
    },
    async 'auto-correo'() {
      const id = ficha.correoId;
      await guardar();
      h.irA('campanas', id);
    },
    ...filtro.acciones
  };

  return {
    acciones,
    abrir,
    reiniciar() { abierta = null; ficha = null; filtro.reiniciar(); },
    html() {
      if (abierta && !(h.datos().automatizaciones || {})[abierta]) abierta = null;
      return abierta ? htmlFicha() : htmlLista();
    },
    alPintar: pintarFiltro,
    descripcion: (a) => `${cuando(a)}${Object.values(a.condiciones || {}).length ? `, solo si ${describir(Object.values(a.condiciones), filtro.filtros(), h.datos().listas, h.datos().correos)}` : ''}`,
    // Devuelven true si el cambio era de esta pantalla.
    alCambiar(el) {
      if (!abierta) return false;
      if (el.dataset.f) return filtro.alCambiar(el);
      if (!String(el.id).startsWith('em-auto-')) return false;
      leer();
      if (el.id === 'em-auto-tipo') {
        if (el.value === 'sinAbrir') ficha.espera = { n: 2, unidad: 'dias' };
        else if (ficha.tipo === 'sinAbrir') ficha.espera = { n: 0, unidad: 'min' };
        ficha.tipo = el.value;
        ficha.valor = '';
        h.pintar();
      }
      h.ensuciar();
      return true;
    },
    alEscribir(el) {
      if (!abierta) return false;
      if (el.dataset.f) return filtro.alEscribir(el);
      if (!String(el.id).startsWith('em-auto-')) return false;
      h.ensuciar();
      return true;
    }
  };
}
