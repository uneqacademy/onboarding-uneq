/* ============================================================
   email-filtro-ui.js — Email Marketing: constructor de filtros (condiciones «y» / «o») para Contactos y Segmentos
   ============================================================
   Guarda las condiciones en edición y las evalúa con email-segmentos.js. Las acciones de las campañas
   (quién recibió, abrió o hizo clic) se leen de la base solo cuando algún filtro las usa. */

import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { db } from './firebase-config.js';
import { camposFiltro, operadoresDe, coincide, tipoDeFiltros, sinValor, campanasUsadas, limpiarCondiciones } from './email-segmentos.js';

export function crearFiltro(h, estados, alAplicar) {
  const { esc } = h;
  let conds = [];
  let abierto = false;
  const ctx = { envios: {}, seguimiento: {} };
  const pedidas = new Set();

  const filtros = () => camposFiltro(h.datos().campos, estados, h.datos().listas, h.datos().correos);
  const tipoDe = () => tipoDeFiltros(filtros());

  // Lee de la base las campañas que algún filtro nombra (una sola vez cada una).
  function cargarCampanas(condiciones, alListo) {
    const faltan = campanasUsadas(condiciones).filter((id) => !pedidas.has(id));
    faltan.forEach((id) => pedidas.add(id));
    if (!faltan.length) return;
    Promise.all(faltan.map(async (id) => {
      const [e, s] = await Promise.all([get(ref(db, `emailMarketing/envios/${id}`)), get(ref(db, `emailMarketing/seguimiento/${id}`))]);
      ctx.envios[id] = e.val() || {};
      ctx.seguimiento[id] = s.val() || {};
    })).then(() => (alListo ? alListo() : alAplicar('campanas'))).catch(() => faltan.forEach((id) => pedidas.delete(id)));
  }

  const opciones = (lista, elegido, vacia) => `${vacia ? `<option value="">${vacia}</option>` : ''}${lista.map(([v, n]) => `<option value="${esc(v)}"${v === elegido ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;

  function controlValor(c, f, i) {
    if (sinValor(c.op)) return '';
    const base = `data-f="valor" data-i="${i}"`;
    if (f.tipo === 'opcion' || f.tipo === 'lista' || f.tipo === 'campana') return `<select ${base}>${opciones(f.opciones || [], c.valor, 'Elige…')}</select>`;
    if (f.tipo === 'fecha' && c.op !== 'ultimos') return `<input type="date" ${base} value="${esc(c.valor || '')}">`;
    if (f.tipo === 'numero' || c.op === 'ultimos') return `<input type="number" ${base} value="${esc(c.valor || '')}" placeholder="0">`;
    return `<input type="text" ${base} value="${esc(c.valor || '')}" maxlength="200" placeholder="Escribe…">`;
  }

  function htmlCond(c, i, lista) {
    const f = lista.find((x) => x.id === c.campo) || lista[0];
    return `<div class="em-cond">
      ${i ? `<select data-f="c" data-i="${i}" class="em-cond__c" aria-label="Unir con la anterior">${opciones([['y', 'Y'], ['o', 'O']], c.c)}</select>` : '<span class="em-cond__si">Si</span>'}
      <select data-f="campo" data-i="${i}" aria-label="Campo">${opciones(lista.map((x) => [x.id, x.nombre]), c.campo)}</select>
      <select data-f="op" data-i="${i}" aria-label="Condición">${opciones(operadoresDe(f.tipo), c.op)}</select>
      ${controlValor(c, f, i)}
      <button type="button" class="em-cond__quitar" data-act="filtro-quitar" data-id="${i}" aria-label="Quitar condición">✕</button></div>`;
  }

  // Parte de adentro del panel (se vuelve a pintar al agregar, quitar o cambiar un campo).
  function htmlPanel(extra, sinNada = 'Sin condiciones: se ven todos los contactos.') {
    const lista = filtros();
    return `${conds.length ? conds.map((c, i) => htmlCond(c, i, lista)).join('') : `<p class="em-ayuda">${sinNada}</p>`}
      <div class="em-acciones">${h.boton('filtro-agregar', '+ Agregar condición')}${conds.length ? h.boton('filtro-limpiar', 'Quitar todas') : ''}</div>${extra || ''}`;
  }

  const normal = (c) => ({ c: c.c === 'o' ? 'o' : 'y', campo: c.campo, op: c.op, valor: c.valor || '' });
  const nueva = () => { const f = filtros()[1]; return { c: 'y', campo: f.id, op: operadoresDe(f.tipo)[0][0], valor: '' }; };

  return {
    conds: () => limpiarCondiciones(conds).filter((c) => sinValor(c.op) || c.valor !== ''),
    todas: () => conds,
    abierto: () => abierto,
    cargar(c) { conds = (c || []).map(normal); abierto = false; cargarCampanas(conds); },
    reiniciar() { conds = []; abierto = false; },
    htmlPanel,
    cargarCampanas,
    // ¿Este contacto cumple los filtros activos? (ctx = datos de campañas ya leídos)
    pasa(c, clave, condiciones) { return coincide(c, clave, condiciones, ctx, tipoDe()); },
    filtros,
    acciones: {
      'filtro-abrir'() { abierto = !abierto; if (abierto && !conds.length) conds = [nueva()]; alAplicar('panel'); },
      'filtro-agregar'() { conds.push(nueva()); alAplicar('panel'); },
      'filtro-quitar'(b) { conds.splice(Number(b.dataset.id), 1); alAplicar('panel'); },
      'filtro-limpiar'() { conds = []; alAplicar('panel'); }
    },
    // Devuelven true si el cambio era del filtro.
    alCambiar(el) {
      if (!el.dataset.f) return false;
      const c = conds[Number(el.dataset.i)];
      if (!c) return true;
      if (el.dataset.f === 'campo') {
        const f = filtros().find((x) => x.id === el.value);
        c.campo = f.id; c.op = operadoresDe(f.tipo)[0][0]; c.valor = '';
      } else if (el.dataset.f === 'op') {
        c.op = el.value;
        if (sinValor(c.op)) c.valor = '';
      } else c[el.dataset.f] = el.value;
      cargarCampanas(conds);
      alAplicar(['campo', 'op'].includes(el.dataset.f) ? 'panel' : 'valor');
      return true;
    },
    alEscribir(el) {
      if (!el.dataset.f) return false;
      const c = conds[Number(el.dataset.i)];
      if (c) c.valor = el.value;
      alAplicar('valor');
      return true;
    }
  };
}
