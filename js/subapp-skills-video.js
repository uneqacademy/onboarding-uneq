/* ============================================================
   subapp-skills-video.js — Pestaña «Skills» de cada etapa: plantillas de edición de los Reels y música
   ============================================================
   Hay una plantilla por etapa y tipo (orgánico y pagado). Las de partida las entrega el servidor
   (video-reels.js); lo que se guarda en estrategias/configSkills/{etapa}/{tipo} manda sobre ellas.
   La música se sube una vez (video-editor/{uid}/biblioteca-{id}/musica.ext) y la usan las plantillas. */

import { db, auth, app } from './firebase-config.js';
import { ref, set, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytes, deleteObject } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { escaparHtml } from './util-html.js';

const esc = escaparHtml;
const storage = getStorage(app);
const pedir = httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 60000 });
const TIPOS = [['organico', '🌱 Orgánico'], ['pagado', '📣 Pagado']];
const CORTES = ['Sin cortes', 'Suaves', 'Naturales', 'Rápidos'];
const ZOOMS = ['Sin zooms', 'Pocos', 'Algunos', 'Bastantes'];
const TIPOS_MUSICA = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac' };

const opciones = (lista, elegido) => lista.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(elegido) ? ' selected' : ''}>${esc(n)}</option>`).join('');

function htmlPlantilla(tipo, titulo, p, musica) {
  const casilla = (campo, texto, si) => `<label class="fi-casilla"><input type="checkbox" data-campo="${campo}"${si ? ' checked' : ''}> ${texto}</label>`;
  return `
    <details class="fi-pregunta" data-plantilla="${tipo}">
      <summary><span class="fi-titulo">Plantilla de Reels · ${titulo}</span></summary>
      <div class="fi-cuerpo">
        <label class="fi-campo"><span>Instrucciones de edición</span><textarea rows="4" maxlength="3000" data-campo="instrucciones">${esc(p.instrucciones)}</textarea></label>
        <label class="fi-campo"><span>Cortes de pausas</span><select data-campo="cortes">${opciones(CORTES.map((n, i) => [i, n]), p.cortes)}</select></label>
        <label class="fi-campo"><span>Zooms</span><select data-campo="zoom">${opciones(ZOOMS.map((n, i) => [i, n]), p.zoom)}</select></label>
        <div class="fi-casillas">${casilla('subtitulos', 'Subtítulos', p.subtitulos)}${casilla('mejoraImagen', 'Mejorar imagen', p.mejoraImagen)}${casilla('mejoraAudio', 'Mejorar voz', p.mejoraAudio)}</div>
        <label class="fi-campo"><span>Música</span><select data-campo="musica">${opciones([['', 'Sin música'], ...musica.map((m) => [m.id, m.nombre])], p.musica)}</select></label>
        <label class="fi-campo"><span>Volumen de la música</span><select data-campo="volumenMusica">${opciones([['bajo', 'Bajo'], ['medio', 'Medio'], ['alto', 'Alto']], p.volumenMusica)}</select></label>
        <label class="fi-campo"><span>Nombre de campaña en pantalla (opcional)</span><input type="text" maxlength="30" data-campo="etiqueta" value="${esc(p.etiqueta)}"></label>
        <div class="fi-casillas">${casilla('cierre', 'Pantalla final con el logo UNEQ', p.cierre.activo)}</div>
        <label class="fi-campo"><span>Llamado a la acción del final</span><input type="text" maxlength="28" data-campo="cierreTitulo" value="${esc(p.cierre.titulo)}"></label>
        <label class="fi-campo"><span>Segunda línea del final</span><input type="text" maxlength="36" data-campo="cierreBajada" value="${esc(p.cierre.bajada)}"></label>
        <div class="fi-acciones"><button type="button" class="btn btn--primary" data-act="guardar">Guardar plantilla</button><span class="text-soft" data-estado aria-live="polite"></span></div>
      </div>
    </details>`;
}

function leer(caja) {
  const v = (c) => caja.querySelector(`[data-campo="${c}"]`);
  return {
    instrucciones: v('instrucciones').value.trim(), cortes: Number(v('cortes').value), zoom: Number(v('zoom').value),
    subtitulos: v('subtitulos').checked, mejoraImagen: v('mejoraImagen').checked, mejoraAudio: v('mejoraAudio').checked,
    musica: v('musica').value, volumenMusica: v('volumenMusica').value, etiqueta: v('etiqueta').value.trim(),
    cierre: { activo: v('cierre').checked, titulo: v('cierreTitulo').value.trim(), bajada: v('cierreBajada').value.trim() }
  };
}

export function montarSkills(panel, etapa) {
  let datos = null;

  async function cargar(aviso = '') {
    try {
      datos = (await pedir({ etapa: 'video', accion: 'plantillas' })).data;
      pintar(aviso);
    } catch (err) {
      console.error('No se pudieron cargar las Skills:', err);
      panel.innerHTML = '<p class="text-soft">No se pudieron cargar las Skills de esta etapa. Revisa tu conexión y vuelve a abrirla.</p>';
    }
  }

  function pintar(aviso) {
    const abiertas = new Set([...panel.querySelectorAll('details[open]')].map((d) => d.dataset.plantilla));
    panel.innerHTML = `
      <p class="text-soft fi-ayuda">Cómo se editan los videos de los Reels de esta etapa. Al subir un video se aplica la plantilla de su tipo, más las instrucciones que escribas para ese video.</p>
      ${TIPOS.map(([t, n]) => htmlPlantilla(t, n, datos.plantillas[etapa][t], datos.musica)).join('')}
      <h3 class="fi-seccion">Música (sirve para todas las etapas)</h3>
      <div class="fi-pregunta"><div class="fi-cuerpo">
        ${datos.musica.length ? datos.musica.map((m) => `<div class="sk-cancion"><span>🎵 ${esc(m.nombre)}</span><button type="button" class="btn btn--ghost" data-act="quitar-musica" data-id="${esc(m.id)}">Quitar</button></div>`).join('') : '<p class="text-soft">Todavía no hay canciones.</p>'}
        <label class="fi-campo"><span>Subir canción (MP3, WAV o M4A, hasta 50 MB)</span><input type="file" data-musica accept=".mp3,.wav,.m4a,.aac,audio/*"></label>
        <p class="text-soft">Sube solo canciones sobre las que UNEQ tenga derechos para publicar y hacer publicidad.</p>
        <span class="text-soft" data-estado-musica aria-live="polite">${esc(aviso)}</span>
      </div></div>`;
    abiertas.forEach((t) => panel.querySelector(`[data-plantilla="${t}"]`)?.setAttribute('open', ''));
    panel.querySelector('[data-musica]').addEventListener('change', subirCancion);
  }

  async function subirCancion(ev) {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    const estado = panel.querySelector('[data-estado-musica]');
    const ext = (archivo.name.split('.').pop() || '').toLowerCase();
    if (!TIPOS_MUSICA[ext] || archivo.size >= 50 * 1024 * 1024) { estado.textContent = 'Usa un MP3, WAV o M4A de menos de 50 MB.'; return; }
    ev.target.disabled = true;
    estado.textContent = 'Subiendo la canción…';
    try {
      const nuevo = push(ref(db, 'estrategias/configSkills/musica'));
      const path = `video-editor/${auth.currentUser.uid}/biblioteca-${nuevo.key}/musica.${ext}`;
      await uploadBytes(storageRef(storage, path), archivo, { contentType: TIPOS_MUSICA[ext] });
      await set(nuevo, { nombre: archivo.name.replace(/\.[^.]+$/, '').slice(0, 80), path });
      await cargar('Canción guardada ✓ Elígela en una plantilla y guarda.');
    } catch (err) {
      console.error('No se pudo subir la canción:', err);
      ev.target.disabled = false;
      estado.textContent = 'No se pudo subir. Revisa tu conexión y tu acceso.';
    }
  }

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || !datos) return;
    if (b.dataset.act === 'guardar') {
      const caja = b.closest('[data-plantilla]');
      const estado = caja.querySelector('[data-estado]');
      const valores = leer(caja);
      b.disabled = true;
      estado.textContent = 'Guardando…';
      try {
        await set(ref(db, `estrategias/configSkills/${etapa}/${caja.dataset.plantilla}`), valores);
        datos.plantillas[etapa][caja.dataset.plantilla] = valores;
        estado.textContent = 'Guardado ✓';
      } catch (err) {
        console.error(err);
        estado.textContent = 'No se pudo guardar. Intenta de nuevo.';
      }
      b.disabled = false;
    } else if (b.dataset.act === 'quitar-musica') {
      const cancion = datos.musica.find((m) => m.id === b.dataset.id);
      if (!confirm(`¿Quitar «${cancion.nombre}»? Las plantillas que la usan quedarán sin música.`)) return;
      b.disabled = true;
      try {
        await remove(ref(db, `estrategias/configSkills/musica/${cancion.id}`));
        // El archivo solo puede borrarlo quien lo subió; si no, queda guardado sin usarse.
        if (cancion.path) await deleteObject(storageRef(storage, cancion.path)).catch(() => {});
        await cargar('Canción quitada ✓');
      } catch (err) {
        console.error(err);
        b.disabled = false;
        alert('No se pudo quitar. Intenta de nuevo.');
      }
    }
  });

  panel.innerHTML = '<p class="text-soft">Cargando…</p>';
  cargar();
}
