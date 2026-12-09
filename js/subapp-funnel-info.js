/* ============================================================
   subapp-funnel-info.js — Pestaña «Información» de una etapa del funnel (Configuración de la sub app)
   ============================================================
   Edita las preguntas que definen la estrategia y el borrador de checklist de cada estrategia.
   Datos: estrategias/configFunnel/{etapa} = { preguntas:[…], checklist:{sdv:[…],…}, actualizadoEn }. Usa las reglas de
   «estrategias» (Dirección y Director Estratégico). Lo guardado manda sobre el contenido de partida (subapp-funnel-datos.js). */

import { db } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ESTRATEGIAS, TIPOS_RESPUESTA, CARGOS, PARTIDA, FRASES, COPY_SDV, DISENO_SDV, COPY_TAREAS, CANTIDADES_PARTIDA, CAMPOS_CANTIDAD } from './subapp-funnel-datos.js';

const esc = escaparHtml;
const lista = (x) => Object.values(x || {}).filter(Boolean);   // la base devuelve listas como arreglo u objeto
const copia = (x) => JSON.parse(JSON.stringify(x));
const CARGO_COPY = CARGOS[3];   // «Copywriter y Voz de Marca»
const CARGO_DISENO = CARGOS[4];   // «Diseño e Identidad Visual»

export function normalizar(crudo) {
  const preguntas = lista(crudo && crudo.preguntas).map((p) => ({
    id: String(p.id), titulo: String(p.titulo || ''), tipo: TIPOS_RESPUESTA[p.tipo] ? p.tipo : 'texto',
    aplica: lista(p.aplica), opciones: lista(p.opciones), porClase: !!p.porClase, ia: !!p.ia, bloqueada: !!p.bloqueada, nota: String(p.nota || ''),
    frase: p.frase === undefined ? (FRASES[p.id] || '') : String(p.frase)
  }));
  const checklist = {};
  ESTRATEGIAS.forEach((e) => {
    checklist[e.id] = lista(crudo && crudo.checklist && crudo.checklist[e.id]).map((t) => ({ tarea: String(t.tarea || ''), cargo: String(t.cargo || ''), dias: Number(t.dias) || 0, ...(COPY_TAREAS[t.copy] ? { copy: t.copy } : {}) }));
  });
  // Lo guardado antes de existir las tareas de Copy tenía una sola tarea de textos: se cambia por las 5 (con sus entregables).
  const sdv = checklist.sdv;
  if (sdv.length && !sdv.some((t) => t.copy)) {
    const nuevas = COPY_SDV.map((c) => ({ tarea: COPY_TAREAS[c].titulo, cargo: CARGO_COPY, dias: COPY_TAREAS[c].dias, copy: c }));
    const i = sdv.findIndex((t) => t.cargo === CARGO_COPY);
    sdv.splice(i >= 0 ? i : 1, i >= 0 ? 1 : 0, ...nuevas);
  }
  // Igual con Diseño: la tarea única de piezas gráficas se cambia por las 4 nuevas.
  if (sdv.length && !sdv.some((t) => t.copy && t.copy.startsWith('dis_'))) {
    const nuevas = DISENO_SDV.map((c) => ({ tarea: COPY_TAREAS[c].titulo, cargo: CARGO_DISENO, dias: COPY_TAREAS[c].dias, copy: c }));
    const i = sdv.findIndex((t) => t.cargo === CARGO_DISENO && !t.copy);
    sdv.splice(i >= 0 ? i : sdv.length, i >= 0 ? 1 : 0, ...nuevas);
  }
  const cantidades = {};
  Object.entries(CANTIDADES_PARTIDA).forEach(([id, base]) => {
    cantidades[id] = {};
    Object.entries(base).forEach(([k, v]) => {
      const guardado = crudo && crudo.cantidades && crudo.cantidades[id] && crudo.cantidades[id][k];
      const n = Math.round(Number(guardado === undefined || guardado === null || guardado === '' ? v : guardado));
      cantidades[id][k] = Math.max(CAMPOS_CANTIDAD[k].min, Math.min(CAMPOS_CANTIDAD[k].max, isNaN(n) ? v : n));
    });
  });
  return { preguntas, checklist, cantidades };
}

export function tieneInformacion(etapa) { return !!PARTIDA[etapa]; }

// Devuelve { hayCambios() } para que la página avise antes de salir.
export function montarInformacion(caja, etapa) {
  const ruta = `estrategias/configFunnel/${etapa}`;
  let datos = null;
  let cambios = false;
  const abiertas = new Set();

  const marcar = () => { cambios = true; const e = caja.querySelector('#fi-estado'); if (e) e.textContent = 'Hay cambios sin guardar.'; };

  const chips = (p) => p.aplica.length === ESTRATEGIAS.length ? '<span class="fi-chip">Todas</span>'
    : ESTRATEGIAS.filter((e) => p.aplica.includes(e.id)).map((e) => `<span class="fi-chip">${e.nombre}</span>`).join('');

  function htmlPregunta(p, i) {
    const fija = p.id === 'estrategia';   // de ella dependen las demás: sus opciones no se tocan
    const casilla = (campo, texto) => `<label class="fi-casilla"><input type="checkbox" data-p="${i}" data-campo="${campo}"${p[campo] ? ' checked' : ''}${fija ? ' disabled' : ''}> ${texto}</label>`;
    return `
      <details class="fi-pregunta" data-id="${esc(p.id)}"${abiertas.has(p.id) ? ' open' : ''}>
        <summary><span class="fi-num">${i + 1}</span><span class="fi-titulo">${esc(p.titulo || 'Pregunta sin título')}</span><span class="fi-chips">${chips(p)}</span></summary>
        <div class="fi-cuerpo">
          <label class="fi-campo"><span>Pregunta</span><input type="text" maxlength="150" data-p="${i}" data-campo="titulo" value="${esc(p.titulo)}"></label>
          ${fija ? '' : `<label class="fi-campo"><span>Cómo lo pregunta el asistente (admite {estrategia} y {clase})</span><textarea rows="2" maxlength="400" data-p="${i}" data-campo="frase">${esc(p.frase)}</textarea></label>`}
          <label class="fi-campo"><span>Tipo de respuesta</span><select data-p="${i}" data-campo="tipo"${fija ? ' disabled' : ''}>${Object.entries(TIPOS_RESPUESTA).map(([k, n]) => `<option value="${k}"${p.tipo === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <fieldset class="fi-campo"><legend>Se pregunta en</legend><div class="fi-casillas">${ESTRATEGIAS.map((e) => `<label class="fi-casilla"><input type="checkbox" data-p="${i}" data-aplica="${e.id}"${p.aplica.includes(e.id) ? ' checked' : ''}${fija ? ' disabled' : ''}> ${e.nombre}</label>`).join('')}</div></fieldset>
          ${p.tipo === 'opcion' ? `<label class="fi-campo"><span>Opciones (una por línea)</span><textarea rows="${Math.max(4, p.opciones.length + 1)}" data-p="${i}" data-campo="opciones"${fija ? ' readonly' : ''}>${esc(p.opciones.join('\n'))}</textarea></label>` : ''}
          <div class="fi-casillas">
            ${casilla('ia', 'El asistente puede dar ideas')}
            ${casilla('porClase', 'Se responde por cada clase')}
            ${casilla('bloqueada', 'No se puede editar después de confirmar')}
          </div>
          <label class="fi-campo"><span>Nota para el asistente (opcional)</span><textarea rows="3" maxlength="1500" data-p="${i}" data-campo="nota">${esc(p.nota)}</textarea></label>
          <div class="fi-acciones">
            <button type="button" class="btn btn--ghost" data-act="subir" data-p="${i}"${i === 0 || fija || i === 1 ? ' disabled' : ''}>↑ Subir</button>
            <button type="button" class="btn btn--ghost" data-act="bajar" data-p="${i}"${i === datos.preguntas.length - 1 || fija ? ' disabled' : ''}>↓ Bajar</button>
            ${fija ? '' : `<button type="button" class="btn btn--ghost" data-act="quitar" data-p="${i}">Eliminar pregunta</button>`}
          </div>
        </div>
      </details>`;
  }

  function htmlChecklist(e) {
    const filas = datos.checklist[e.id];
    return `
      <details class="fi-pregunta" data-id="chk-${e.id}"${abiertas.has(`chk-${e.id}`) ? ' open' : ''}>
        <summary><span class="fi-titulo">${e.nombre}</span><span class="fi-chips"><span class="fi-chip">${filas.length} tareas</span></span></summary>
        <div class="fi-cuerpo">
          <p class="text-soft">Plazos contados desde <strong>${e.fechaBase}</strong>: número negativo = días antes, 0 = ese día, positivo = días después.</p>
          <div class="fi-tarea fi-tarea--titulo" aria-hidden="true"><span>Tarea</span><span>Cargo responsable</span><span>Días</span><span></span></div>
          ${filas.map((t, i) => `
            <div class="fi-tarea">
              <input type="text" maxlength="200" aria-label="Tarea" data-chk="${e.id}" data-t="${i}" data-campo="tarea" value="${esc(t.tarea)}">
              <input type="text" maxlength="80" aria-label="Cargo responsable" list="fi-cargos" data-chk="${e.id}" data-t="${i}" data-campo="cargo" value="${esc(t.cargo)}">
              <input type="number" min="-365" max="365" aria-label="Días" data-chk="${e.id}" data-t="${i}" data-campo="dias" value="${t.dias}">
              <button type="button" class="btn btn--ghost" aria-label="Quitar tarea" data-act="quitar-tarea" data-chk="${e.id}" data-t="${i}">✕</button>
            </div>`).join('')}
          <div class="fi-acciones"><button type="button" class="btn btn--ghost" data-act="agregar-tarea" data-chk="${e.id}">+ Agregar tarea</button></div>
        </div>
      </details>`;
  }

  function htmlCantidades() {
    return Object.keys(datos.cantidades).map((id) => {
      const e = ESTRATEGIAS.find((x) => x.id === id);
      return `
      <details class="fi-pregunta" data-id="cant-${id}"${abiertas.has(`cant-${id}`) ? ' open' : ''}>
        <summary><span class="fi-titulo">${e.nombre}</span><span class="fi-chips"><span class="fi-chip">Copy y Diseño</span></span></summary>
        <div class="fi-cuerpo">
          <p class="text-soft">Con estas cantidades se arma la lista de entregables de cada tarea de Copy y de Diseño cuando se confirma la estrategia. Las páginas del sitio (Copy e imágenes) salen de la modalidad elegida; las gráficas de anuncios son 3 por ángulo, una por cada copy.</p>
          <div class="field-grid">
            ${Object.entries(CAMPOS_CANTIDAD).map(([k, c]) => `<label class="fi-campo"><span>${esc(c.nombre)}</span><input type="number" min="${c.min}" max="${c.max}" data-cant="${id}" data-campo="${k}" value="${datos.cantidades[id][k]}"></label>`).join('')}
          </div>
        </div>
      </details>`;
    }).join('');
  }

  function pintar() {
    caja.innerHTML = `
      <p class="text-soft fi-ayuda">Lo que se debe saber para definir la estrategia. El Asistente Estratégico hará estas preguntas de a una, según la estrategia elegida.</p>
      <h3 class="fi-seccion">Preguntas</h3>
      ${datos.preguntas.map(htmlPregunta).join('')}
      <div class="fi-acciones"><button type="button" class="btn btn--ghost" data-act="agregar">+ Agregar pregunta</button></div>
      <h3 class="fi-seccion">Cantidades del Copy</h3>
      ${htmlCantidades()}
      <h3 class="fi-seccion">Checklist por estrategia <span class="fi-borrador">Borrador</span></h3>
      ${ESTRATEGIAS.map(htmlChecklist).join('')}
      <datalist id="fi-cargos">${CARGOS.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
      <div class="fi-barra">
        <button type="button" class="btn btn--primary" data-act="guardar">Guardar cambios</button>
        <button type="button" class="btn btn--ghost" data-act="original">Volver al borrador original</button>
        <span class="text-soft" id="fi-estado" aria-live="polite">${cambios ? 'Hay cambios sin guardar.' : ''}</span>
      </div>`;
    caja.querySelectorAll('details.fi-pregunta').forEach((d) => d.addEventListener('toggle', () => { if (d.open) abiertas.add(d.dataset.id); else abiertas.delete(d.dataset.id); }));
  }

  function alEscribir(ev) {
    const el = ev.target;
    const { p, t, chk, campo, aplica, cant } = el.dataset;
    if (cant !== undefined) {
      const c = CAMPOS_CANTIDAD[campo];
      datos.cantidades[cant][campo] = Math.max(c.min, Math.min(c.max, Math.round(Number(el.value)) || 0));
      marcar();
      return;
    }
    if (chk !== undefined && t !== undefined) {
      datos.checklist[chk][Number(t)][campo] = campo === 'dias' ? Math.max(-365, Math.min(365, Math.round(Number(el.value)) || 0)) : el.value;
      marcar();
      return;
    }
    if (p === undefined) return;
    const preg = datos.preguntas[Number(p)];
    if (aplica) preg.aplica = ESTRATEGIAS.map((e) => e.id).filter((id) => (id === aplica ? el.checked : preg.aplica.includes(id)));
    else if (campo === 'opciones') preg.opciones = el.value.split('\n');
    else preg[campo] = el.type === 'checkbox' ? el.checked : el.value;
    marcar();
    const tarjeta = el.closest('.fi-pregunta');
    if (campo === 'titulo') tarjeta.querySelector('.fi-titulo').textContent = el.value || 'Pregunta sin título';
    if (aplica) tarjeta.querySelector('.fi-chips').innerHTML = chips(preg);
    if (campo === 'tipo') { pintar(); }
  }

  async function guardar(boton) {
    const estado = caja.querySelector('#fi-estado');
    const limpio = copia(datos);
    limpio.preguntas.forEach((p) => { p.titulo = p.titulo.trim(); p.opciones = p.opciones.map((o) => o.trim()).filter(Boolean); });
    const mala = limpio.preguntas.find((p) => !p.titulo || !p.aplica.length || (p.tipo === 'opcion' && !p.opciones.length));
    if (mala) {
      abiertas.add(mala.id); pintar();
      caja.querySelector('#fi-estado').textContent = `Revisa «${mala.titulo || 'Pregunta sin título'}»: necesita título, al menos una estrategia${mala.tipo === 'opcion' ? ' y opciones' : ''}.`;
      return;
    }
    ESTRATEGIAS.forEach((e) => { limpio.checklist[e.id] = limpio.checklist[e.id].filter((t) => t.tarea.trim()); });
    boton.disabled = true;
    estado.textContent = 'Guardando…';
    try {
      await set(ref(db, ruta), { ...limpio, actualizadoEn: serverTimestamp() });
      datos = limpio; cambios = false; pintar();
      caja.querySelector('#fi-estado').textContent = 'Guardado ✓';
    } catch (err) {
      console.error('No se pudo guardar la configuración de la etapa:', err);
      boton.disabled = false;
      estado.textContent = 'No se pudo guardar. Revisa tu conexión; lo que escribiste sigue aquí.';
    }
  }

  function alPulsar(ev) {
    const b = ev.target.closest('[data-act]');
    if (!b || !datos) return;
    const { act, p, t, chk } = b.dataset;
    const i = Number(p);
    if (act === 'guardar') { guardar(b); return; }
    if (act === 'original') {
      if (!confirm('Se reemplazarán las preguntas y el checklist de esta pantalla por el borrador original. Para que quede así, después tendrás que guardar. ¿Continuar?')) return;
      datos = normalizar(PARTIDA[etapa]);
    } else if (act === 'agregar') {
      const id = `p${Date.now().toString(36)}`;
      datos.preguntas.push({ id, titulo: '', tipo: 'texto', aplica: ESTRATEGIAS.map((e) => e.id), opciones: [], porClase: false, ia: true, bloqueada: false, nota: '', frase: '' });
      abiertas.add(id);
    } else if (act === 'quitar') {
      if (!confirm(`¿Eliminar la pregunta «${datos.preguntas[i].titulo || 'sin título'}»?`)) return;
      datos.preguntas.splice(i, 1);
    } else if (act === 'subir' || act === 'bajar') {
      const j = act === 'subir' ? i - 1 : i + 1;
      [datos.preguntas[i], datos.preguntas[j]] = [datos.preguntas[j], datos.preguntas[i]];
    } else if (act === 'agregar-tarea') datos.checklist[chk].push({ tarea: '', cargo: '', dias: 0 });
    else if (act === 'quitar-tarea') datos.checklist[chk].splice(Number(t), 1);
    marcar();
    pintar();
  }

  caja.innerHTML = '<p class="text-soft">Cargando…</p>';
  caja.addEventListener('input', (ev) => { if (datos && ev.target.type !== 'checkbox' && ev.target.tagName !== 'SELECT') alEscribir(ev); });
  caja.addEventListener('change', (ev) => { if (datos && (ev.target.type === 'checkbox' || ev.target.tagName === 'SELECT')) alEscribir(ev); });
  caja.addEventListener('click', alPulsar);

  // Si no se puede leer lo guardado no se muestra el editor: así nunca se pisa con el borrador.
  (async () => {
    try {
      const snap = await get(ref(db, ruta));
      datos = normalizar(snap.exists() ? snap.val() : PARTIDA[etapa]);
      pintar();
    } catch (err) {
      console.error('No se pudo leer la configuración de la etapa:', err);
      caja.innerHTML = '<p class="text-soft">No se pudo cargar la información de esta etapa. Revisa tu conexión y vuelve a abrirla.</p>';
    }
  })();

  return { hayCambios: () => cambios };
}
