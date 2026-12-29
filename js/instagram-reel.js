/* ============================================================
   instagram-reel.js — el video propio dentro de cada Reel generado: subirlo, dejarlo guardado, publicarlo o programarlo
   ============================================================
   1) «Subir mi video»: se sube a instagram-programadas/{uid}/{id}/video.mp4 y queda en la tarjeta del contenido (acción
      videoGuardar). La app NO edita el video. 2) Debajo aparece «Publicar en Instagram» (publicar ahora o programar).
   Si no se publica ni se programa, a los 7 días se borra y la tarjeta vuelve a quedar como al principio. Al publicarse
   también se borra de la nube. Por ahora solo Alumno Demo. */

import { auth, db, storage } from './firebase-config.js';
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytesResumable, deleteObject, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml as esc } from './util-html.js';
import { llamarInstagram } from './instagram-api.js';
import { aInputLocal, deInputLocal, fechaLarga, partesChile, chileAMs } from './zona-chile.js';

const MAX_BYTES = 300 * 1024 * 1024;      // máximo de Instagram para un Reel
const MIN_SEG = 3, MAX_SEG = 15 * 60;

const tipoDe = (f) => (/^video\/(mp4|quicktime)$/.test(f.type) ? f.type : /\.mp4$/i.test(f.name) ? 'video/mp4' : /\.mov$/i.test(f.name) ? 'video/quicktime' : '');
const rutaVideo = (uid, id) => `instagram-programadas/${uid}/${id}/video.mp4`;

/* ---------- Lo guardado de la persona (una sola escucha para todas las tarjetas) ---------- */

let registros = {}, uidEscuchado = '', dejar = null, listo = false;
const zonas = new Set();

function escuchar() {
  const u = auth.currentUser;
  if (!u || uidEscuchado === u.uid) return;
  if (dejar) dejar();
  uidEscuchado = u.uid; registros = {}; listo = false;
  dejar = onValue(ref(db, `instagramProgramadas/${u.uid}`), snap => {
    registros = snap.val() || {};
    listo = true;
    zonas.forEach(z => { if (!z.el.isConnected) zonas.delete(z); else z.pintar(); });
  }, err => console.error('Instagram: no se pudieron leer tus videos:', err));
}

// El video más reciente de este contenido (generación + posición de la propuesta).
function registroDe(genId, i) {
  const lista = Object.entries(registros).filter(([, p]) => p && p.tipo === 'reel' && p.genId === genId && p.pieza === i);
  lista.sort((a, b) => Number(b[1].creadoEn || 0) - Number(a[1].creadoEn || 0));
  return lista.length ? { id: lista[0][0], ...lista[0][1] } : null;
}

const duracionDe = (archivo) => new Promise((resolve) => {
  const v = document.createElement('video');
  const url = URL.createObjectURL(archivo);
  const fin = (s) => { URL.revokeObjectURL(url); resolve(s); };
  v.preload = 'metadata';
  v.onloadedmetadata = () => fin(v.duration);
  v.onerror = () => fin(NaN);
  v.src = url;
});

/* ---------- La zona dentro de la tarjeta del Reel ---------- */

export function montarVideoReel(el, pieza, genId, i) {
  const u = auth.currentUser;
  if (!u || !genId) return;
  const tarjeta = el.closest('.lab-reelcard');
  const marco = tarjeta && tarjeta.querySelector('.lab-reel');
  let subiendo = false, videoDe = '', aviso = '', sinImagen = false;

  el.className = 'ig-mio';
  el.innerHTML = '<input type="file" accept="video/mp4,video/quicktime,.mp4,.mov" hidden><div class="ig-mio__cuerpo"></div>';
  const entrada = el.querySelector('input'), cuerpo = el.querySelector('.ig-mio__cuerpo');

  function quitarVideo() {
    videoDe = ''; sinImagen = false;
    if (!marco) return;
    const v = marco.querySelector('.ig-mio__video');
    if (v) v.remove();
    marco.classList.remove('ig-mio__marco');
  }

  // El video de la persona reemplaza al dibujo genérico de la tarjeta.
  async function ponerVideo(id) {
    if (!marco || videoDe === id) return;
    quitarVideo();
    videoDe = id;
    try {
      const url = await getDownloadURL(storageRef(storage, rutaVideo(u.uid, id)));
      if (videoDe !== id) return;
      const v = document.createElement('video');
      v.className = 'ig-mio__video'; v.controls = true; v.playsInline = true; v.preload = 'metadata';
      // Suena pero sin ancho = este equipo no sabe mostrar la imagen (típico del HEVC de iPhone).
      v.addEventListener('loadedmetadata', () => { if (videoDe === id && !v.videoWidth) { sinImagen = true; pintar(); } });
      v.src = url;
      marco.classList.add('ig-mio__marco');
      marco.appendChild(v);
    } catch (err) { videoDe = ''; console.error('Instagram: no se pudo mostrar el video:', err); }
  }

  const boton = (accion, texto, clase = 'btn--ghost') => `<button type="button" class="btn ${clase} lab-btn-copiar" data-mio="${accion}">${texto}</button>`;

  function pintar() {
    if (subiendo) return;
    const r = registroDe(genId, i);
    const conVideo = r && ['borrador', 'programada', 'publicando', 'fallida'].includes(r.estado) && !r.videoBorrado;
    if (conVideo) ponerVideo(r.id); else quitarVideo();
    let html;
    if (!listo) html = '<p class="text-soft ig-mio__nota">Cargando…</p>';
    else if (r && r.estado === 'borrador') {
      html = `<div class="ig-mio__botones">${boton('publicar', 'Publicar en Instagram', 'btn--primary')}${boton('subir', 'Cambiar video')}${boton('quitar', 'Quitar')}</div>
        <p class="text-soft ig-mio__nota">Video guardado hasta el ${esc(fechaLarga(r.expira))}. Si no lo publicas ni lo programas, ese día se borra.</p>`;
    } else if (r && r.estado === 'programada') {
      html = `<p class="ig-mio__nota">🗓️ Programado para el ${esc(fechaLarga(r.para))}. Puedes cambiarlo en la pestaña Calendario.</p>`;
    } else if (r && r.estado === 'publicando') {
      html = '<p class="ig-mio__nota">⏳ Publicando en Instagram… tarda unos minutos.</p>';
    } else if (r && r.estado === 'fallida') {
      html = `<p class="lab-error">No se pudo publicar: ${esc(r.error || 'Instagram no respondió.')}</p>
        <div class="ig-mio__botones">${r.videoBorrado ? '' : boton('publicar', 'Reintentar', 'btn--primary')}${boton('subir', 'Cambiar video')}</div>`;
    } else if (r && r.estado === 'publicada') {
      const enlace = /^https:\/\/(www\.)?instagram\.com\//.test(r.permalink || '') ? ` <a href="${esc(r.permalink)}" target="_blank" rel="noopener">Verlo en Instagram</a>` : '';
      html = `<p class="ig-mio__nota">✅ Publicado en Instagram.${enlace}</p><div class="ig-mio__botones">${boton('subir', 'Subir otro video')}</div>`;
    } else {
      html = `<div class="ig-mio__botones">${boton('subir', 'Subir mi video', 'btn--primary')}</div>
        <p class="text-soft ig-mio__nota">Tu video ya editado: vertical, MP4 o MOV, hasta 300 MB.</p>`;
    }
    if (conVideo && sinImagen) html += '<p class="ig-mio__avisos">⚠️ Tu video está guardado y se escucha, pero este equipo no puede mostrar su imagen. Suele pasar con videos de iPhone en «Alta eficiencia»: míralo en tu celular antes de publicar. Para verlo aquí, expórtalo como MP4 (H.264) y toca «Cambiar video».</p>';
    cuerpo.innerHTML = html + (aviso ? `<p class="lab-error">${esc(aviso)}</p>` : '');
    cuerpo.querySelectorAll('[data-mio]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.mio === 'subir') entrada.click();
      else if (b.dataset.mio === 'publicar') abrirPublicar(pieza, registroDe(genId, i));
      else quitar(registroDe(genId, i), b);
    }));
  }

  async function quitar(r, b) {
    if (!r || !confirm('¿Quitar este video? Se borra de la nube.')) return;
    b.disabled = true;
    try { await llamarInstagram('programadaEliminar', { id: r.id }, 60000); aviso = ''; }
    catch (err) { aviso = (err && err.message) || 'No se pudo quitar. Intenta de nuevo.'; pintar(); }
  }

  async function subir(archivo) {
    const fallar = (texto) => { subiendo = false; aviso = texto; pintar(); };
    aviso = '';
    if (!tipoDe(archivo)) return fallar('Ese archivo no sirve. Sube un video MP4 o MOV.');
    if (archivo.size > MAX_BYTES) return fallar('El video pesa más de 300 MB. Expórtalo con menor calidad y vuelve a subirlo.');
    const seg = await duracionDe(archivo);
    if (Number.isFinite(seg) && (seg < MIN_SEG || seg > MAX_SEG)) return fallar('El video debe durar entre 3 segundos y 15 minutos.');
    subiendo = true;
    const avance = (t) => { cuerpo.innerHTML = `<p class="ig-mio__nota">${esc(t)}</p>`; };
    avance('Subiendo tu video…');
    const id = String(Date.now());
    const destino = storageRef(storage, rutaVideo(u.uid, id));
    try {
      await new Promise((resolve, reject) => {
        const tarea = uploadBytesResumable(destino, archivo, { contentType: tipoDe(archivo) });
        tarea.on('state_changed', s => avance(`Subiendo tu video… ${Math.round((s.bytesTransferred / s.totalBytes) * 100)}% (no cierres la app)`), reject, resolve);
      });
      avance('Guardando…');
      await llamarInstagram('videoGuardar', { id, genId, pieza: i, titulo: String(pieza.titulo || 'Reel') }, 90000);
      subiendo = false;
      pintar();
    } catch (err) {
      deleteObject(destino).catch(() => {});
      console.error('Instagram: no se pudo guardar el video:', err);
      fallar((err && err.message) || 'No se pudo subir el video. Intenta de nuevo.');
    }
  }

  entrada.addEventListener('change', () => { const f = entrada.files && entrada.files[0]; entrada.value = ''; if (f) subir(f); });
  escuchar();
  zonas.add({ el, pintar });
  pintar();
}

/* ---------- Ventana «Publicar en Instagram» (el video ya está subido) ---------- */

const REEL = { accion: 'programarReel', como: 'Reel', datos: {}, publicado: '¡Publicado! El video ya se borró de la nube.', quePublicacion: 'tu video' };

export async function abrirPublicar(pieza, registro, tipo = REEL) {
  const u = auth.currentUser;
  if (!u || !registro) return;
  let estadoIg = null;
  try { const v = (await get(ref(db, `instagramEstado/${u.uid}`))).val(); estadoIg = v && v.conectado ? v : null; } catch (err) { /* se avisa al publicar */ }
  let ocupado = false, para = 0, ahora = true;

  const fondo = document.createElement('div');
  fondo.className = 'ig-modal';
  fondo.innerHTML = `
    <div class="ig-modal__caja ig-modal__caja--reel" role="dialog" aria-modal="true" aria-label="Publicar en Instagram">
      <div class="ig-modal__cab"><strong>Publicar en Instagram</strong><button type="button" class="ig-modal__x" data-cerrar aria-label="Cerrar">×</button></div>
      <div class="ig-modal__cuerpo">
        <label class="ig-modal__etq">Texto de la publicación
          <textarea data-caption rows="8" maxlength="2200"></textarea></label>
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
  const estado = $('[data-estado]'), cuando = $('[data-cuando]');
  $('[data-caption]').value = String(registro.caption || pieza.descripcion || '');
  const mostrar = (texto, error) => { estado.textContent = texto || ''; estado.className = 'ig-modal__estado' + (error ? ' ig-modal__estado--error' : ''); };
  const bloquear = (si) => fondo.querySelectorAll('button, textarea, input').forEach(el => { el.disabled = si; });
  const cerrar = () => { if (ocupado) return; fondo.remove(); document.body.classList.remove('ig-modal-abierto'); };
  $('[data-cerrar]').addEventListener('click', cerrar);
  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });
  const volver = () => { $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); };
  $('[data-no]').addEventListener('click', volver);

  function textoConfirmar() {
    const usuario = estadoIg ? estadoIg.username : '';
    if (ahora) return `Se publicará ahora como ${tipo.como} en @${usuario}. Después podrás borrarlo solo desde Instagram. ¿Publicar?`;
    const ms = deInputLocal(cuando.value);
    return Number.isFinite(ms) ? `Se publicará como ${tipo.como} en @${usuario} el ${fechaLarga(ms)} (hora de Chile). Podrás cambiarlo o eliminarlo desde el Calendario. ¿Programar?` : 'Elige el día y la hora.';
  }
  cuando.addEventListener('input', () => { $('[data-texto]').textContent = textoConfirmar(); });

  function confirmar(esAhora) {
    if (!estadoIg) { mostrar('Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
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
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn--primary'; b.textContent = 'Cerrar';
    b.addEventListener('click', cerrar);
    $('[data-confirmar]').classList.add('hidden');
    $('[data-acciones]').replaceChildren(b);
    $('[data-acciones]').classList.remove('hidden');
    $('[data-cerrar]').disabled = false;
  }

  $('[data-si]').addEventListener('click', async () => {
    if (ocupado) return;
    para = ahora ? Date.now() : deInputLocal(cuando.value);
    if (!ahora && (!Number.isFinite(para) || para < Date.now() + 5 * 60000)) { mostrar('Elige una hora al menos 5 minutos más adelante.', true); return; }
    ocupado = true;
    bloquear(true);
    if (ahora) {
      // Instagram tarda en procesar el video: desde aquí se puede cerrar la ventana y la publicación sigue sola.
      ocupado = false;
      terminar('Se está publicando. Instagram tarda unos minutos: puedes cerrar esta ventana y seguir.');
    } else mostrar('Programando…');
    try {
      const res = await llamarInstagram(tipo.accion, { ...tipo.datos, id: registro.id, caption: $('[data-caption]').value, titulo: String(pieza.titulo || 'Reel'), ...(ahora ? { ahora: true } : { para }) }, ahora ? 340000 : 90000);
      ocupado = false;
      if (!ahora) terminar(`¡Programado para el ${fechaLarga(para)}! Lo verás en la pestaña Calendario.`);
      else if (fondo.isConnected) terminar(tipo.publicado, res.permalink);
    } catch (err) {
      ocupado = false;
      const motivo = (err && err.message) || 'No se pudo completar. Intenta de nuevo.';
      if (!fondo.isConnected) { alert(`No se pudo publicar ${tipo.quePublicacion}. ${motivo}`); return; }
      bloquear(false);
      $('[data-acciones]').replaceChildren(...botonesIniciales);
      volver();
      mostrar(motivo, true);
    }
  });
}
