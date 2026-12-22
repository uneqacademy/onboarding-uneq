/* ============================================================
   instagram-reel.js — «Subir mi video»: publicar o programar como Reel un video que la persona ya grabó y editó
   ============================================================
   La app NO edita el video. La persona lo elige, lo revisa (vista previa) con su texto y confirma «Publicar ahora» o
   «Programar». Recién ahí se sube a instagram-programadas/{uid}/{id}/video.mp4; el servidor lo publica y lo BORRA de la
   nube. Si falla, queda en el Calendario para reintentar y a los 7 días se borra solo. Por ahora solo Alumno Demo. */

import { auth, db, storage } from './firebase-config.js';
import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytesResumable, deleteObject } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml as esc } from './util-html.js';
import { llamarInstagram } from './instagram-api.js';
import { aInputLocal, deInputLocal, fechaLarga, partesChile, chileAMs } from './zona-chile.js';

const MAX_BYTES = 300 * 1024 * 1024;      // máximo de Instagram para un Reel
const MIN_SEG = 3, MAX_SEG = 15 * 60;

const tipoDe = (f) => (/^video\/(mp4|quicktime)$/.test(f.type) ? f.type : /\.mp4$/i.test(f.name) ? 'video/mp4' : /\.mov$/i.test(f.name) ? 'video/quicktime' : '');

/* pieza = { titulo, descripcion } (la propuesta de Reel del Laboratorio). */
export async function abrirSubirReel(pieza) {
  const u = auth.currentUser;
  if (!u) return;
  let estadoIg = null;
  try { const v = (await get(ref(db, `instagramEstado/${u.uid}`))).val(); estadoIg = v && v.conectado ? v : null; } catch (err) { /* se avisa al publicar */ }
  let archivo = null, vistaUrl = '', ocupado = false, para = 0, ahora = true;

  const fondo = document.createElement('div');
  fondo.className = 'ig-modal';
  fondo.innerHTML = `
    <div class="ig-modal__caja ig-modal__caja--reel" role="dialog" aria-modal="true" aria-label="Subir mi video">
      <div class="ig-modal__cab"><strong>Subir mi video</strong><button type="button" class="ig-modal__x" data-cerrar aria-label="Cerrar">×</button></div>
      <div class="ig-modal__cuerpo">
        <p class="ig-reel__ayuda">Elige tu video <strong>ya editado</strong>: vertical, MP4 o MOV, hasta 300 MB. Cuando se publique se borra de la nube.</p>
        <label class="btn btn--ghost ig-reel__elegir">Elegir video<input type="file" data-archivo accept="video/mp4,video/quicktime,.mp4,.mov" hidden></label>
        <video class="ig-reel__video hidden" data-video controls playsinline preload="metadata"></video>
        <label class="ig-modal__etq">Texto de la publicación
          <textarea data-caption rows="6" maxlength="2200"></textarea></label>
        <p class="ig-modal__estado" data-estado></p>
        <div class="ig-modal__acciones" data-acciones>
          <button type="button" class="btn btn--ghost" data-programar>Programar</button>
          <button type="button" class="btn btn--primary" data-publicar>Publicar ahora</button>
        </div>
        <div class="ig-modal__confirmar hidden" data-confirmar>
          <label class="ig-modal__etq hidden" data-fila-cuando>¿Cuándo se publica? (hora de Chile)<input type="datetime-local" data-cuando></label>
          <p data-texto></p>
          <div class="ig-modal__acciones"><button type="button" class="btn btn--ghost" data-no>Volver a revisar</button><button type="button" class="btn btn--primary" data-si></button></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(fondo);
  document.body.classList.add('ig-modal-abierto');

  const $ = (s) => fondo.querySelector(s);
  const video = $('[data-video]'), estado = $('[data-estado]'), cuando = $('[data-cuando]');
  $('[data-caption]').value = String(pieza.descripcion || '');
  const mostrar = (texto, error) => { estado.textContent = texto || ''; estado.className = 'ig-modal__estado' + (error ? ' ig-modal__estado--error' : ''); };
  const bloquear = (si) => fondo.querySelectorAll('button, textarea, input').forEach(el => { el.disabled = si; });
  const cerrar = () => { if (ocupado) return; if (vistaUrl) URL.revokeObjectURL(vistaUrl); fondo.remove(); document.body.classList.remove('ig-modal-abierto'); };
  $('[data-cerrar]').addEventListener('click', cerrar);
  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });

  const volver = () => { $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); };
  $('[data-no]').addEventListener('click', volver);

  $('[data-archivo]').addEventListener('change', (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    volver();
    archivo = null;
    if (vistaUrl) URL.revokeObjectURL(vistaUrl);
    vistaUrl = '';
    video.classList.add('hidden'); video.removeAttribute('src');
    if (!tipoDe(f)) { mostrar('Ese archivo no sirve. Sube un video MP4 o MOV.', true); return; }
    if (f.size > MAX_BYTES) { mostrar('El video pesa más de 300 MB. Expórtalo con menor calidad y vuelve a subirlo.', true); return; }
    archivo = f;
    vistaUrl = URL.createObjectURL(f);
    video.src = vistaUrl; video.classList.remove('hidden');
    mostrar('');
  });
  video.addEventListener('loadedmetadata', () => {
    const s = video.duration;
    if (Number.isFinite(s) && (s < MIN_SEG || s > MAX_SEG)) { archivo = null; mostrar('El video debe durar entre 3 segundos y 15 minutos.', true); }
  });

  function textoConfirmar() {
    const usuario = estadoIg ? estadoIg.username : '';
    if (ahora) return `Se publicará ahora como Reel en @${usuario}. Después podrás borrarlo solo desde Instagram. ¿Publicar?`;
    const ms = deInputLocal(cuando.value);
    return Number.isFinite(ms) ? `Se publicará como Reel en @${usuario} el ${fechaLarga(ms)} (hora de Chile). Podrás cambiarlo o eliminarlo desde el Calendario. ¿Programar?` : 'Elige el día y la hora.';
  }
  cuando.addEventListener('input', () => { $('[data-texto]').textContent = textoConfirmar(); });

  function confirmar(esAhora) {
    if (!estadoIg) { mostrar('Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
    if (!archivo) { mostrar('Primero elige tu video.', true); return; }
    ahora = esAhora;
    mostrar('');
    if (!ahora) {
      const manana = partesChile(Date.now() + 24 * 3600 * 1000);
      cuando.min = aInputLocal(Date.now() + 5 * 60000);
      if (!cuando.value) cuando.value = aInputLocal(chileAMs(manana.y, manana.m, manana.d, 10, 0));
    }
    $('[data-fila-cuando]').classList.toggle('hidden', ahora);
    $('[data-texto]').textContent = textoConfirmar();
    $('[data-si]').textContent = ahora ? 'Sí, publicar ahora' : 'Sí, programar';
    $('[data-acciones]').classList.add('hidden');
    $('[data-confirmar]').classList.remove('hidden');
  }
  const botonesIniciales = [...$('[data-acciones]').children];   // se reponen si falla después de mostrar «Cerrar»
  $('[data-publicar]').addEventListener('click', () => confirmar(true));
  $('[data-programar]').addEventListener('click', () => confirmar(false));

  function terminar(texto, permalink) {
    estado.className = 'ig-modal__estado';
    estado.textContent = texto;
    if (permalink) {
      const a = document.createElement('a');
      a.href = permalink; a.target = '_blank'; a.rel = 'noopener'; a.textContent = permalink;
      estado.append(' ', a);
    }
    const boton = document.createElement('button');
    boton.type = 'button'; boton.className = 'btn btn--primary'; boton.textContent = 'Cerrar';
    boton.addEventListener('click', cerrar);
    $('[data-confirmar]').classList.add('hidden');
    $('[data-acciones]').replaceChildren(boton);
    $('[data-acciones]').classList.remove('hidden');
    $('[data-cerrar]').disabled = false;
  }

  $('[data-si]').addEventListener('click', async () => {
    if (ocupado || !archivo) return;
    para = ahora ? Date.now() : deInputLocal(cuando.value);
    if (!ahora && (!Number.isFinite(para) || para < Date.now() + 5 * 60000)) { mostrar('Elige una hora al menos 5 minutos más adelante.', true); return; }
    ocupado = true;
    bloquear(true);
    const pubId = String(Date.now());
    const destino = storageRef(storage, `instagram-programadas/${u.uid}/${pubId}/video.mp4`);
    try {
      await new Promise((resolve, reject) => {
        const tarea = uploadBytesResumable(destino, archivo, { contentType: tipoDe(archivo) });
        tarea.on('state_changed', s => mostrar(`Subiendo tu video… ${Math.round((s.bytesTransferred / s.totalBytes) * 100)}% (no cierres esta ventana)`), reject, resolve);
      });
      if (ahora) {
        // Instagram tarda en procesar el video: desde aquí se puede cerrar la ventana y la publicación sigue sola.
        ocupado = false;
        terminar('Tu video ya subió y se está publicando. Instagram tarda unos minutos: puedes cerrar esta ventana y seguir. Lo verás en la pestaña Calendario.');
      } else mostrar('Programando…');
      const res = await llamarInstagram('programarReel', { id: pubId, caption: $('[data-caption]').value, titulo: String(pieza.titulo || 'Reel'), ...(ahora ? { ahora: true } : { para }) }, ahora ? 340000 : 90000);
      ocupado = false;
      if (ahora) { if (fondo.isConnected) terminar('¡Publicado! El video ya se borró de la nube.', res.permalink); }
      else terminar(`¡Programado para el ${fechaLarga(para)}! Lo verás en la pestaña Calendario.`);
    } catch (err) {
      ocupado = false;
      // Si el servidor ya lo guardó (por ejemplo, falló la publicación), queda en el Calendario: no se borra el video.
      let guardada = false;
      try { guardada = (await get(ref(db, `instagramProgramadas/${u.uid}/${pubId}`))).exists(); } catch (e) { guardada = true; }
      const motivo = (err && err.message) || 'No se pudo completar. Intenta de nuevo.';
      if (!fondo.isConnected) {   // ya había cerrado la ventana: se avisa igual
        if (!guardada) deleteObject(destino).catch(() => {});
        alert(`No se pudo publicar tu video. ${motivo}${guardada ? ' Quedó guardado en el Calendario para reintentar.' : ''}`);
        return;
      }
      if (guardada) { terminar(''); mostrar(`${motivo} Quedó guardado en el Calendario: revísalo y reintenta desde ahí.`, true); return; }
      deleteObject(destino).catch(() => {});
      bloquear(false);
      $('[data-acciones]').replaceChildren(...botonesIniciales);
      volver();
      mostrar(motivo, true);
    }
  });
}
