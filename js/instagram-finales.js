/* ============================================================
   instagram-finales.js — las láminas o la imagen FINAL de la persona dentro de un carrusel o imagen generada
   ============================================================
   1) «Subir mis láminas finales»: se ordenan por nombre, se pueden mover, se guardan en
      instagram-programadas/{uid}/{id}/NN.jpg y reemplazan la vista generada (acción imagenesGuardar).
   2) Debajo aparece «Publicar en Instagram» (ahora o programado). Como los videos: si no se publica ni se programa,
   a los 7 días se borra y vuelve el contenido del Laboratorio. Por ahora solo Alumno Demo. */

import { app, auth, db, storage } from './firebase-config.js';
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, deleteObject, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml as esc } from './util-html.js';
import { llamarInstagram } from './instagram-api.js';
import { fechaLarga } from './zona-chile.js';
import { abrirPublicar } from './instagram-reel.js';

const MAX_LAMINAS = 10, ANCHO = 1080, ALTO = 1350;
// La IA lee cada lámina y el servidor las ordena según los textos generados.
const leerEnServidor = httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 120000 });
const rutaLamina = (uid, id, n) => `instagram-programadas/${uid}/${id}/${String(n).padStart(2, '0')}.jpg`;

let registros = {}, uidEscuchado = '', listo = false, dejar = null;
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
  }, err => console.error('Instagram: no se pudieron leer tus imágenes:', err));
}

function registroDe(genId, i) {
  const lista = Object.entries(registros).filter(([, p]) => p && p.tipo === 'imagenes' && p.genId === genId && p.pieza === i);
  lista.sort((a, b) => Number(b[1].creadoEn || 0) - Number(a[1].creadoEn || 0));
  return lista.length ? { id: lista[0][0], ...lista[0][1] } : null;
}

// Cualquier foto queda en JPG de 1080 × 1350 (lo que pide Instagram); si tiene otra forma, se recorta al centro.
async function aJpg(archivo, ancho = ANCHO, alto = ALTO) {
  const img = await createImageBitmap(archivo);
  const c = Object.assign(document.createElement('canvas'), { width: ancho, height: alto });
  const ctx = c.getContext('2d');
  const k = Math.max(ancho / img.width, alto / img.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(img, (ancho - img.width * k) / 2, (alto - img.height * k) / 2, img.width * k, img.height * k);
  return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo preparar la imagen.'))), 'image/jpeg', 0.92));
}

// Copia más chica de la lámina, en texto, para que la IA la lea.
async function paraLeer(archivo) {
  const blob = await aJpg(archivo, 720, 900);
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result).split(',')[1]);
    lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    lector.readAsDataURL(blob);
  });
}

export const ordenarPorNombre = (archivos) => [...archivos].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }));

export function montarImagenesFinales(el, pieza, genId, i) {
  const u = auth.currentUser;
  if (!u || !genId) return;
  const esCarrusel = pieza.tipo === 'carrusel';
  const tarjeta = el.closest('.lab-ig, .lab-imgcard');
  const destino = tarjeta && tarjeta.querySelector(esCarrusel ? '[data-slides]' : '.lab-imagen__marco');
  let avisosOrden = [], notaOrden = '', leyendo = false;
  let subiendo = false, elegidas = null, puestas = '', originales = null, aviso = '';

  el.className = 'ig-mio';
  el.innerHTML = `<input type="file" accept="image/*" ${esCarrusel ? 'multiple' : ''} hidden><div class="ig-mio__cuerpo"></div>`;
  const entrada = el.querySelector('input'), cuerpo = el.querySelector('.ig-mio__cuerpo');

  function ajustarPuntos(n) {
    const puntos = tarjeta && tarjeta.querySelector('.lab-ig__puntos');
    if (puntos) puntos.innerHTML = Array.from({ length: n }, (_, k) => `<span class="lab-ig__punto ${k === 0 ? 'is-activo' : ''}"></span>`).join('');
  }

  // Devuelve la tarjeta a lo que generó el Laboratorio.
  function quitarVista() {
    puestas = '';
    if (!destino || !originales) return;
    destino.replaceChildren(...originales);
    originales = null;
    if (esCarrusel) ajustarPuntos(destino.children.length);
    tarjeta.classList.remove('ig-mio--final');
  }

  async function ponerVista(r) {
    const firma = `${r.id}:${r.laminas}`;
    if (!destino || puestas === firma) return;
    puestas = firma;
    try {
      const urls = await Promise.all(Array.from({ length: r.laminas }, (_, n) => getDownloadURL(storageRef(storage, rutaLamina(u.uid, r.id, n + 1)))));
      if (puestas !== firma) return;
      if (!originales) originales = [...destino.childNodes];
      destino.replaceChildren(...urls.map((url, n) => {
        const img = Object.assign(document.createElement('img'), { src: url, alt: esCarrusel ? `Lámina ${n + 1}` : 'Tu imagen final', className: 'ig-mio__foto' });
        if (!esCarrusel) return img;
        const slide = Object.assign(document.createElement('div'), { className: 'lab-ig__slide lab-ig__slide--plantilla' });
        slide.appendChild(img);
        return slide;
      }));
      if (esCarrusel) { destino.scrollLeft = 0; ajustarPuntos(urls.length); }
      tarjeta.classList.add('ig-mio--final');
    } catch (err) { puestas = ''; console.error('Instagram: no se pudieron mostrar tus imágenes:', err); }
  }

  const boton = (accion, texto, clase = 'btn--ghost') => `<button type="button" class="btn ${clase} lab-btn-copiar" data-mio="${accion}">${texto}</button>`;
  const subirTexto = esCarrusel ? 'Subir mis láminas finales' : 'Subir mi imagen final';

  function pintar() {
    if (subiendo || leyendo || elegidas) return;
    const r = registroDe(genId, i);
    const conArchivos = r && ['borrador', 'programada', 'publicando', 'fallida'].includes(r.estado);
    if (conArchivos) ponerVista(r); else quitarVista();
    // Con imágenes propias, el editor de plantillas ya no aplica.
    const editor = tarjeta && tarjeta.querySelector('[data-ig-publicar]');
    if (editor) editor.classList.toggle('hidden', !!conArchivos);
    let html;
    if (!listo) html = '<p class="text-soft ig-mio__nota">Cargando…</p>';
    else if (r && r.estado === 'borrador') {
      html = `<div class="ig-mio__botones">${boton('publicar', 'Publicar en Instagram', 'btn--primary')}${boton('subir', 'Cambiar')}${boton('quitar', 'Quitar')}</div>
        <p class="text-soft ig-mio__nota">Guardado hasta el ${esc(fechaLarga(r.expira))}. Si no lo publicas ni lo programas, ese día se borra.</p>`;
    } else if (r && r.estado === 'programada') {
      html = `<p class="ig-mio__nota">🗓️ Programado para el ${esc(fechaLarga(r.para))}. Puedes cambiarlo en la pestaña Calendario.</p>`;
    } else if (r && r.estado === 'publicando') {
      html = '<p class="ig-mio__nota">⏳ Publicando en Instagram…</p>';
    } else if (r && r.estado === 'fallida') {
      html = `<p class="lab-error">No se pudo publicar: ${esc(r.error || 'Instagram no respondió.')}</p>
        <div class="ig-mio__botones">${boton('publicar', 'Reintentar', 'btn--primary')}${boton('subir', 'Cambiar')}${boton('quitar', 'Quitar')}</div>`;
    } else if (r && r.estado === 'publicada') {
      const enlace = /^https:\/\/(www\.)?instagram\.com\//.test(r.permalink || '') ? ` <a href="${esc(r.permalink)}" target="_blank" rel="noopener">Verlo en Instagram</a>` : '';
      html = `<p class="ig-mio__nota">✅ Publicado en Instagram.${enlace}</p><div class="ig-mio__botones">${boton('subir', subirTexto)}</div>`;
    } else {
      html = `<div class="ig-mio__botones">${boton('subir', subirTexto, 'btn--primary')}</div>
        <p class="text-soft ig-mio__nota">${esCarrusel ? 'Elige todas las láminas de una vez (de 2 a 10).' : 'Tu diseño terminado.'} Medida ideal: 1080 × 1350.</p>`;
    }
    cuerpo.innerHTML = html + (aviso ? `<p class="lab-error">${esc(aviso)}</p>` : '');
    cuerpo.querySelectorAll('[data-mio]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.mio === 'subir') entrada.click();
      else if (b.dataset.mio === 'publicar') publicar();
      else quitar(registroDe(genId, i), b);
    }));
  }

  function publicar() {
    const r = registroDe(genId, i);
    abrirPublicar(pieza, r, {
      accion: 'programarCarrusel', como: r && r.laminas > 1 ? 'carrusel' : 'imagen', datos: { laminas: r && r.laminas },
      publicado: '¡Publicado en Instagram!', quePublicacion: 'tu publicación'
    });
  }

  async function quitar(r, b) {
    if (!r || !confirm('¿Quitar tus imágenes? Se borran de la nube y vuelve el contenido del Laboratorio.')) return;
    b.disabled = true;
    try { await llamarInstagram('programadaEliminar', { id: r.id }, 60000); aviso = ''; }
    catch (err) { aviso = (err && err.message) || 'No se pudo quitar. Intenta de nuevo.'; pintar(); }
  }

  // Antes de guardar: se ven en orden y se pueden mover.
  function revisarOrden() {
    const urls = elegidas.map(f => URL.createObjectURL(f));
    cuerpo.innerHTML = `<p class="ig-mio__nota">${esc(notaOrden)} (${elegidas.length} láminas). Usa las flechas si alguna quedó cambiada.</p>
      ${avisosOrden.length ? `<ul class="ig-mio__avisos">${avisosOrden.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      <div class="ig-mio__orden">${urls.map((url, n) => `<figure><img src="${url}" alt="Lámina ${n + 1}"><figcaption><button type="button" data-mover="${n}" data-paso="-1" ${n === 0 ? 'disabled' : ''} aria-label="Mover antes">‹</button><span>${n + 1}</span><button type="button" data-mover="${n}" data-paso="1" ${n === urls.length - 1 ? 'disabled' : ''} aria-label="Mover después">›</button></figcaption></figure>`).join('')}</div>
      <div class="ig-mio__botones">${boton('guardar', 'Guardar', 'btn--primary')}${boton('cancelar', 'Cancelar')}</div>`;
    cuerpo.querySelectorAll('img').forEach(img => img.addEventListener('load', () => URL.revokeObjectURL(img.src), { once: true }));
    cuerpo.querySelectorAll('[data-mover]').forEach(b => b.addEventListener('click', () => {
      const a = Number(b.dataset.mover), z = a + Number(b.dataset.paso);
      [elegidas[a], elegidas[z]] = [elegidas[z], elegidas[a]];
      revisarOrden();
    }));
    cuerpo.querySelector('[data-mio="guardar"]').addEventListener('click', () => { const lista = elegidas; elegidas = null; subir(lista); });
    cuerpo.querySelector('[data-mio="cancelar"]').addEventListener('click', () => { elegidas = null; pintar(); });
  }

  // Ordena las láminas según el texto que trae cada una; si no se puede, quedan por nombre de archivo.
  async function leerYOrdenar(lista) {
    leyendo = true; avisosOrden = []; notaOrden = 'Revisa el orden';
    cuerpo.innerHTML = '<p class="ig-mio__nota">🔎 Leyendo tus láminas para ordenarlas…</p>';
    try {
      const imagenes = await Promise.all(lista.map(paraLeer));
      const { data } = await leerEnServidor({ etapa: 'laminas', genId, i, imagenes });
      const ordenadas = (data.orden || []).map(n => lista[n]).filter(Boolean);
      if (ordenadas.length !== lista.length) throw new Error('orden incompleto');
      lista = ordenadas;
      avisosOrden = data.avisos || [];
      notaOrden = avisosOrden.length ? 'Las ordené según sus textos, pero revisa esto' : 'Ordenadas según sus textos ✓';
    } catch (err) {
      console.error('Instagram: no se pudieron leer las láminas:', err);
      notaOrden = 'No pude leer los textos: las ordené por el nombre del archivo';
    }
    leyendo = false;
    elegidas = lista;
    revisarOrden();
  }

  async function subir(archivos) {
    subiendo = true; aviso = '';
    const avance = (t) => { cuerpo.innerHTML = `<p class="ig-mio__nota">${esc(t)}</p>`; };
    const id = String(Date.now());
    const subidas = [];
    try {
      for (let n = 0; n < archivos.length; n++) {
        avance(`Subiendo ${n + 1} de ${archivos.length}… (no cierres la app)`);
        const destinoNube = storageRef(storage, rutaLamina(u.uid, id, n + 1));
        await uploadBytes(destinoNube, await aJpg(archivos[n]), { contentType: 'image/jpeg' });
        subidas.push(destinoNube);
      }
      avance('Guardando…');
      await llamarInstagram('imagenesGuardar', { id, genId, pieza: i, laminas: archivos.length, titulo: String(pieza.titulo || '') }, 90000);
      subiendo = false;
      pintar();
    } catch (err) {
      subidas.forEach(r => deleteObject(r).catch(() => {}));
      console.error('Instagram: no se pudieron guardar las imágenes:', err);
      subiendo = false;
      aviso = (err && err.message) || 'No se pudieron subir las imágenes. Intenta de nuevo.';
      pintar();
    }
  }

  entrada.addEventListener('change', () => {
    const lista = ordenarPorNombre(entrada.files || []);
    entrada.value = '';
    if (!lista.length) return;
    aviso = '';
    if (lista.some(f => !/^image\//.test(f.type))) aviso = 'Sube solo imágenes (JPG o PNG).';
    else if (esCarrusel && (lista.length < 2 || lista.length > MAX_LAMINAS)) aviso = `Elige todas las láminas de una vez: de 2 a ${MAX_LAMINAS}.`;
    if (aviso) { pintar(); return; }
    if (!esCarrusel) { subir(lista.slice(0, 1)); return; }
    leerYOrdenar(lista);
  });
  escuchar();
  zonas.add({ el, pintar });
  pintar();
}
