/* ============================================================
   activos-uneq.js — Laboratorio UNEQ: ángulos y copys paso a paso
   ============================================================
   Se abre desde la tarjeta de cada etapa. Primero se elige orgánico o pagado; luego, en orden: ángulos
   comunicacionales (se aprueban) y, a partir de un ángulo aprobado, copys para gráficas, copys para carruseles,
   captions y, solo en pagado, títulos y descripciones. La cantidad se puede cambiar antes de generar.
   El servidor (activos-uneq.js) guarda todo y lo entrega completo después de cada acción. */

import { escaparHtml } from './util-html.js';
import { leerCarrusel, escribirCarrusel } from './carrusel-texto.js';
import { montarVistaCarrusel } from './laboratorio-ia-vista.js';

const esc = escaparHtml;
const TIPOS = [['organico', '🌱 Orgánico'], ['pagado', '📣 Pagado']];
let tipoElegido = 'organico';

// opciones: { funnel, nombreEtapa, estrategiaId, emojis(), puedeEliminar, llamar(datos), mensajeError(err, porDefecto), alCerrar() }
export function montarActivos(caja, opciones) {
  const { funnel, nombreEtapa, llamar, mensajeError } = opciones;
  let datos = null;
  let anguloId = '';
  let ocupado = false;
  const cantidades = {};
  const abiertos = new Set(['angulos']);

  const panel = document.createElement('div');
  panel.className = 'panel act';
  caja.replaceChildren(panel);
  const vivo = () => panel.isConnected;

  const pedir = async (extra) => (await llamar({ etapa: 'activos', funnel, tipo: tipoElegido, ...extra })).data;
  const aprobados = () => datos.angulos.filter((a) => a.aprobado);

  const cantidad = (a) => `<label class="act__cantidad">Cantidad <input type="number" min="1" max="10" data-cantidad="${a.id}" value="${cantidades[a.id] || a.cantidad}"></label>`;

  function htmlAngulos(a) {
    return `
      <div class="act__fila">${cantidad(a)}<button type="button" class="btn btn--primary" data-generar-activo="angulos">Generar ángulos</button></div>
      ${datos.angulos.length ? datos.angulos.map((g) => `
        <div class="act__item${g.aprobado ? ' act__item--ok' : ''}" data-id="${esc(g.id)}">
          <input type="text" maxlength="120" aria-label="Título del ángulo" data-titulo value="${esc(g.titulo)}">
          <textarea rows="2" maxlength="600" aria-label="Explicación del ángulo" data-descripcion>${esc(g.descripcion)}</textarea>
          <div class="act__botones">
            <button type="button" class="btn ${g.aprobado ? 'btn--ghost' : 'btn--primary'}" data-act="aprobar">${g.aprobado ? 'Aprobado ✓ (quitar)' : 'Aprobar'}</button>
            <button type="button" class="btn btn--ghost" data-act="guardar-angulo">Guardar cambios</button>
            <button type="button" class="btn btn--ghost" data-act="borrar-angulo">Eliminar</button>
          </div>
        </div>`).join('') : '<p class="text-soft">Todavía no hay ángulos en esta etapa.</p>'}`;
  }

  function htmlCopys(a) {
    const ok = aprobados();
    const lotes = datos.lotes.filter((l) => l.activo === a.id);
    const elegir = ok.length ? `
      <div class="act__fila">
        <label class="act__angulo">Ángulo <select data-angulo>${ok.map((g) => `<option value="${esc(g.id)}"${g.id === anguloId ? ' selected' : ''}>${esc(g.titulo)}</option>`).join('')}</select></label>
        ${cantidad(a)}<button type="button" class="btn btn--primary" data-generar-activo="${a.id}">Generar</button>
      </div>` : '<p class="text-soft">Primero aprueba al menos un ángulo en el paso 1.</p>';
    return elegir + lotes.map((l) => `
      <div class="act__lote" data-lote="${esc(l.id)}">
        <div class="act__lote-cab"><strong>${esc(l.anguloTitulo)}</strong><span class="text-soft">${new Date(l.creadoEn).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}</span>${opciones.puedeEliminar ? '<button type="button" class="btn btn--ghost" data-act="borrar-lote">Eliminar</button>' : ''}</div>
        ${l.piezas.map((p, i) => `
          <div class="act__item" data-indice="${i}">
            ${a.id === 'carruseles' ? '<div class="act__vista"></div>' : ''}
            <textarea rows="${Math.min(14, Math.max(2, p.split('\n').length + Math.floor(p.length / 90)))}" maxlength="6000" aria-label="Propuesta ${i + 1}">${esc(p)}</textarea>
            <div class="act__botones"><button type="button" class="btn btn--ghost" data-act="copiar">Copiar</button><button type="button" class="btn btn--ghost" data-act="guardar-pieza">Guardar cambios</button></div>
          </div>`).join('')}
      </div>`).join('');
  }

  function pintar(aviso = '', error = false) {
    if (!vivo()) return;
    if (datos && !aprobados().some((g) => g.id === anguloId)) anguloId = (aprobados()[0] || {}).id || '';
    panel.innerHTML = `
      <div class="act__cab"><h4>Ángulos y copys · ${esc(nombreEtapa)}</h4><button type="button" class="btn btn--ghost" data-act="cerrar">Cerrar</button></div>
      <div class="act__tipos" role="tablist">${TIPOS.map(([t, n]) => `<button type="button" role="tab" aria-selected="${t === tipoElegido}" class="act__tipo${t === tipoElegido ? ' is-active' : ''}" data-tipo="${t}">${n}</button>`).join('')}</div>
      <p class="${error ? 'lab-error' : 'text-soft'}" aria-live="polite">${esc(aviso)}</p>
      ${datos ? datos.activos.map((a, i) => {
        const hechos = a.id === 'angulos' ? `${aprobados().length} aprobados de ${datos.angulos.length}` : `${datos.lotes.filter((l) => l.activo === a.id).length} generados`;
        return `
        <details class="act__paso" data-paso="${a.id}"${abiertos.has(a.id) ? ' open' : ''}>
          <summary><span class="act__num">${i + 1}</span><strong>${esc(a.nombre)}</strong><span class="text-soft">${hechos}</span></summary>
          <div class="act__cuerpo">${a.id === 'angulos' ? htmlAngulos(a) : htmlCopys(a)}</div>
        </details>`;
      }).join('') : ''}`;
    panel.querySelectorAll('.act__vista').forEach((zona) => vistaCarrusel(zona.closest('.act__item')));
    panel.querySelectorAll('details.act__paso').forEach((d) => d.addEventListener('toggle', () => { if (d.open) abiertos.add(d.dataset.paso); else abiertos.delete(d.dataset.paso); }));
  }

  // Vista previa del carrusel (plantilla «Claro») con «Editar y Publicar en Instagram».
  function vistaCarrusel(item) {
    const zona = item.querySelector('.act__vista');
    const campo = item.querySelector('textarea');
    const carrusel = leerCarrusel(campo.defaultValue);
    if (carrusel.laminas.length < 2) { zona.replaceChildren(); return; }
    const id = item.closest('[data-lote]').dataset.lote;
    const indice = Number(item.dataset.indice);
    montarVistaCarrusel(zona, { laminas: carrusel.laminas, descripcion: carrusel.descripcion }, { genId: `activos-${id}`, i: indice }, async (cambios) => {
      const texto = escribirCarrusel({ encabezado: carrusel.encabezado, ...cambios });
      if (texto === campo.defaultValue) return;
      datos = await pedir({ accion: 'loteEditar', id, indice, texto });
      if (!item.isConnected) return;
      campo.value = campo.defaultValue = texto;   // sin repintar: se conserva lo escrito en otros cuadros
      vistaCarrusel(item);
    });
  }

  // Lo escrito sin guardar se perdería al volver a pintar.
  const sinGuardar = () => [...panel.querySelectorAll('.act__item input, .act__item textarea')].some((c) => c.value !== c.defaultValue);

  async function hacer(extra, aviso, listo = '') {
    if (ocupado) return;
    ocupado = true;
    panel.querySelectorAll('button, select').forEach((b) => { b.disabled = true; });
    const estado = panel.querySelector('[aria-live]');
    if (estado) { estado.className = 'text-soft'; estado.textContent = aviso; }
    try {
      datos = await pedir(extra);
      ocupado = false;
      pintar(listo);
    } catch (err) {
      console.error('Laboratorio UNEQ, activos:', err);
      ocupado = false;
      panel.querySelectorAll('button, select').forEach((b) => { b.disabled = false; });
      if (estado) { estado.className = 'lab-error'; estado.textContent = mensajeError(err, 'No se pudo completar. Intenta de nuevo.'); estado.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    }
  }

  async function abrir() {
    datos = null;
    pintar('Cargando…');
    try { datos = await pedir({ accion: 'abrir' }); pintar(); }
    catch (err) {
      console.error('Laboratorio UNEQ, activos:', err);
      pintar(mensajeError(err, 'No se pudo abrir. Intenta de nuevo.'), true);
    }
  }

  panel.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.dataset.angulo !== undefined) { anguloId = el.value; panel.querySelectorAll('[data-angulo]').forEach((s) => { s.value = anguloId; }); }
    if (el.dataset.cantidad) cantidades[el.dataset.cantidad] = Math.max(1, Math.min(10, Math.round(Number(el.value)) || 1));
  });

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || ocupado) return;
    const item = b.closest('.act__item');
    const lote = b.closest('[data-lote]');
    if (b.dataset.act === 'cerrar') { if (!sinGuardar() || confirm('Hay cambios sin guardar. ¿Cerrar igual?')) opciones.alCerrar(); return; }
    if (b.dataset.act === 'copiar') {
      try { await navigator.clipboard.writeText(item.querySelector('textarea').value); b.textContent = 'Copiado ✓'; } catch (e) { b.textContent = 'No se pudo copiar'; }
      return;
    }
    if (b.dataset.tipo) {
      if (b.dataset.tipo === tipoElegido || (sinGuardar() && !confirm('Hay cambios sin guardar. ¿Cambiar igual?'))) return;
      tipoElegido = b.dataset.tipo; anguloId = ''; abrir(); return;
    }
    if (b.dataset.generarActivo) {
      if (sinGuardar() && !confirm('Hay cambios sin guardar y se perderán al generar. ¿Continuar?')) return;
      const activo = b.dataset.generarActivo;
      const campo = b.closest('.act__fila').querySelector('[data-cantidad]');
      abiertos.add(activo);
      hacer({ accion: 'generar', activo, cantidad: Number(campo.value), anguloId, estrategiaId: opciones.estrategiaId, emojis: opciones.emojis() }, 'Creando… puede tardar hasta un minuto.', 'Listo ✓');
      return;
    }
    const act = b.dataset.act;
    if (act === 'aprobar') hacer({ accion: 'anguloAprobar', id: item.dataset.id, aprobado: !item.classList.contains('act__item--ok') }, 'Guardando…');
    else if (act === 'guardar-angulo') hacer({ accion: 'anguloEditar', id: item.dataset.id, titulo: item.querySelector('[data-titulo]').value, descripcion: item.querySelector('[data-descripcion]').value }, 'Guardando…', 'Guardado ✓');
    else if (act === 'borrar-angulo') { if (confirm('¿Eliminar este ángulo? Los copys ya creados con él se conservan.')) hacer({ accion: 'anguloBorrar', id: item.dataset.id }, 'Eliminando…'); }
    else if (act === 'guardar-pieza') hacer({ accion: 'loteEditar', id: lote.dataset.lote, indice: Number(item.dataset.indice), texto: item.querySelector('textarea').value }, 'Guardando…', 'Guardado ✓');
    else if (act === 'borrar-lote') { if (confirm('¿Eliminar este grupo de textos? No se puede deshacer.')) hacer({ accion: 'loteBorrar', id: lote.dataset.lote }, 'Eliminando…'); }
  });

  abrir();
}
