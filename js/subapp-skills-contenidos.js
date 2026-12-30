/* ============================================================
   subapp-skills-contenidos.js — Skill de cada contenido de una etapa del funnel (Configuración de la sub app)
   ============================================================
   Una Skill por cada contenido que se genera en la etapa, y la opción de agregar tipos de contenido propios. Se guardan en
   estrategias/contenidosEtapa/{etapa}/{id}; el servidor (laboratorio-ia.js) las aplica solo en el Laboratorio UNEQ. */

import { db } from './firebase-config.js';
import { ref, get, set, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml } from './util-html.js';

const esc = escaparHtml;
const BASES = { reel: 'Reel (guion y descripción)', carrusel: 'Carrusel (láminas)', imagen: 'Imagen estática', historia: 'Historia (pantallas)', email: 'Email', dm: 'DM de Instagram', whatsapp: 'Mensaje de WhatsApp' };
const FIJOS = { reel: 'Reels', carrusel: 'Carruseles', imagen: 'Imágenes estáticas', historia: 'Historias', whatsapp: 'WhatsApp', dm: 'DMs', email: 'Emails' };
// Atracción y Conexión parten de ángulos y crean Reels y Carruseles; Encuentro y Venta dejan elegir cualquier formato.
const DE_ETAPA = { atraccion: ['angulos', 'reel', 'carrusel'], conexion: ['angulos', 'reel', 'carrusel'], encuentro: Object.keys(FIJOS), venta: Object.keys(FIJOS) };
export const conAngulosPropios = (etapa) => DE_ETAPA[etapa][0] === 'angulos';

export function montarSkillsContenidos(panel, etapa) {
  const ruta = `estrategias/contenidosEtapa/${etapa}`;
  let guardados = null;
  let nuevo = false;
  const cambiados = new Set();

  const esPropio = (id) => /^x[a-z0-9]+$/.test(id);
  const opciones = (elegida) => Object.entries(BASES).map(([k, n]) => `<option value="${k}"${k === elegida ? ' selected' : ''}>${n}</option>`).join('');

  const htmlCampos = (c, propio) => `
    ${propio ? `<label class="fi-campo"><span>Nombre del contenido</span><input type="text" maxlength="40" data-campo="nombre" value="${esc(c.nombre || '')}"></label>
    <label class="fi-campo"><span>Se presenta como</span><select data-campo="base">${opciones(c.base || 'reel')}</select></label>
    <label class="fi-campo"><span>Cantidad de partida (Encuentro y Venta)</span><input type="number" min="1" max="6" data-campo="cantidad" value="${c.cantidad || 3}"></label>` : ''}
    <label class="fi-campo"><span>Skill: cómo se escribe y genera</span><textarea rows="7" maxlength="6000" data-campo="instrucciones" placeholder="Objetivo, estructura, duración o largo, tono, llamado a la acción, qué siempre y qué nunca.${propio ? '' : ' Si lo dejas vacío, la IA usa la guía general de este formato.'}">${esc(c.instrucciones || '')}</textarea></label>`;

  const htmlItem = (id) => {
    const c = guardados[id] || {};
    const propio = esPropio(id);
    const nombre = id === 'angulos' ? 'Ángulos comunicacionales' : propio ? c.nombre : FIJOS[id];
    return `
      <details class="fi-pregunta" data-contenido="${esc(id)}">
        <summary><span class="fi-titulo">${esc(nombre)}</span><span class="fi-chips">${propio ? '<span class="fi-chip">Agregado por ti</span>' : ''}<span class="fi-chip">${c.instrucciones ? 'Con Skill' : 'Sin Skill propia'}</span></span></summary>
        <div class="fi-cuerpo">
          ${htmlCampos(c, propio)}
          <div class="fi-acciones"><button type="button" class="btn btn--primary" data-act="guardar">Guardar</button>${propio ? '<button type="button" class="btn btn--ghost" data-act="quitar">Eliminar tipo de contenido</button>' : ''}<span class="text-soft" data-estado aria-live="polite"></span></div>
        </div>
      </details>`;
  };

  function pintar() {
    const abiertas = new Set([...panel.querySelectorAll('details[open]')].map((d) => d.dataset.contenido));
    // Lo escrito y no guardado en otras cajas se conserva al repintar.
    const borradores = [...panel.querySelectorAll('[data-contenido]')].filter((d) => cambiados.has(d.dataset.contenido))
      .map((d) => [d.dataset.contenido, [...d.querySelectorAll('[data-campo]')].map((e) => [e.dataset.campo, e.value])]);
    const propios = Object.keys(guardados).filter((id) => esPropio(id) && guardados[id].nombre);
    panel.innerHTML = `
      ${[...DE_ETAPA[etapa], ...propios].map(htmlItem).join('')}
      ${nuevo ? `<div class="fi-pregunta"><div class="fi-cuerpo" data-contenido="nuevo">
          ${htmlCampos({}, true)}
          <div class="fi-acciones"><button type="button" class="btn btn--primary" data-act="guardar">Agregar</button><button type="button" class="btn btn--ghost" data-act="cancelar">Cancelar</button><span class="text-soft" data-estado aria-live="polite"></span></div>
        </div></div>` : '<div class="fi-acciones"><button type="button" class="btn btn--ghost" data-act="agregar">+ Agregar tipo de contenido</button></div>'}`;
    abiertas.forEach((id) => panel.querySelector(`details[data-contenido="${id}"]`)?.setAttribute('open', ''));
    borradores.forEach(([id, campos]) => campos.forEach(([campo, valor]) => {
      const e = panel.querySelector(`[data-contenido="${id}"] [data-campo="${campo}"]`);
      if (e) e.value = valor;
    }));
  }

  async function guardar(caja, boton) {
    const id = caja.dataset.contenido === 'nuevo' ? `x${Date.now().toString(36)}` : caja.dataset.contenido;
    const v = (c) => (caja.querySelector(`[data-campo="${c}"]`) || {}).value;
    const estado = caja.querySelector('[data-estado]');
    const dato = { instrucciones: v('instrucciones').trim() };
    if (esPropio(id)) {
      dato.nombre = v('nombre').trim();
      dato.base = v('base');
      dato.cantidad = Math.max(1, Math.min(6, Math.round(Number(v('cantidad'))) || 3));
      if (!dato.nombre) { estado.textContent = 'Escribe el nombre del contenido.'; return; }
    }
    boton.disabled = true;
    estado.textContent = 'Guardando…';
    try {
      await set(ref(db, `${ruta}/${id}`), dato);
      guardados[id] = dato;
      cambiados.delete(caja.dataset.contenido);
      if (caja.dataset.contenido === 'nuevo') nuevo = false;
      pintar();
      const aviso = panel.querySelector(`[data-contenido="${id}"] [data-estado]`);
      if (aviso) aviso.textContent = 'Guardado ✓';
    } catch (err) {
      console.error('No se pudo guardar la Skill:', err);
      boton.disabled = false;
      estado.textContent = 'No se pudo guardar. Lo que escribiste sigue aquí.';
    }
  }

  panel.addEventListener('input', (ev) => { const c = ev.target.closest('[data-contenido]'); if (c) cambiados.add(c.dataset.contenido); });
  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || !guardados) return;
    const caja = b.closest('[data-contenido]');
    if (b.dataset.act === 'guardar') await guardar(caja, b);
    else if (b.dataset.act === 'agregar') { nuevo = true; pintar(); }
    else if (b.dataset.act === 'cancelar') { nuevo = false; cambiados.delete('nuevo'); pintar(); }
    else if (b.dataset.act === 'quitar') {
      const id = caja.dataset.contenido;
      if (!confirm(`¿Eliminar «${guardados[id].nombre}» y su Skill? Lo que ya se generó no cambia.`)) return;
      b.disabled = true;
      try { await remove(ref(db, `${ruta}/${id}`)); delete guardados[id]; cambiados.delete(id); pintar(); }
      catch (err) { console.error(err); b.disabled = false; alert('No se pudo eliminar. Intenta de nuevo.'); }
    }
  });

  panel.innerHTML = '<p class="text-soft">Cargando…</p>';
  (async () => {
    // Si no se puede leer lo guardado no se muestra el editor, para no pisarlo.
    try { guardados = (await get(ref(db, ruta))).val() || {}; pintar(); }
    catch (err) {
      console.error('No se pudieron cargar las Skills de contenidos:', err);
      panel.innerHTML = '<p class="text-soft">No se pudieron cargar las Skills de los contenidos. Revisa tu conexión y vuelve a abrir la etapa.</p>';
    }
  })();

  return { hayCambios: () => cambiados.size > 0 };
}
