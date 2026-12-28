/* ============================================================
   instagram-carrusel.js — "Diseñar y publicar": convierte un carrusel del Laboratorio en láminas y lo publica en Instagram
   ============================================================
   Flujo: la persona abre una propuesta de carrusel → ve las láminas dibujadas con su marca (colores, fuente, @usuario) →
   puede ajustar textos y marca → confirma → las láminas se suben (JPEG) a una carpeta temporal de Storage → el servidor
   las manda a Instagram (acción publicarCarrusel) y borra los archivos. Nada se publica sin el clic de confirmación.
   Fase 3 (prueba): solo equipo UNEQ y Alumno Demo. */

import { auth, db, storage } from './firebase-config.js';
import { ref, get, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml as esc } from './util-html.js';
import { getCurrentRole, esModoDemo } from './main.js';
import { llamarInstagram } from './instagram-api.js';
import { aInputLocal, deInputLocal, fechaLarga, partesChile, chileAMs } from './zona-chile.js';
import { ANCHO, ALTO, PLANTILLAS, FUENTES, MARCA_BASE, normalizarHex, dibujarLamina } from './instagram-lamina.js';
import { PLANTILLAS_FOTO, AJUSTE_BASE, cargarLetraPlantillas, dibujarPlantilla } from './instagram-plantillas.js';

const MAX_LAMINAS = 10;

// El botón "Diseñar y publicar" sale en las propuestas del Alumno Demo. El equipo, al revisar el Laboratorio de un
// alumno real (solo lectura), NO lo ve: no debe publicar contenido de un alumno. Cuando se abra a los alumnos, aquí se
// cambia la condición por (r === 'alumno').
export function puedePublicarInstagram() {
  return !!cuentaCompartida || (getCurrentRole() === 'alumno' && esModoDemo());
}

// Laboratorio UNEQ: todo el equipo publica en la MISMA cuenta (@somosuneq). Esa pantalla activa este modo al abrirse y el
// Laboratorio IA de alumnos lo apaga; en ese modo la conexión y la marca visual son las de la cuenta compartida.
let cuentaCompartida = '';
export function usarCuentaInstagram(cuenta) { cuentaCompartida = cuenta === 'uneq' ? 'uneq' : ''; }
export const enCuentaCompartida = () => !!cuentaCompartida;

// Carrusel de ejemplo para probar la publicación sin generar nada con IA (lo usa el equipo y la revisión de Meta).
export const CARRUSEL_EJEMPLO = {
  laminas: [
    'Así se ve un carrusel hecho en Universo UNEQ',
    'Escribes el texto, eliges tu marca y lo publicas en un clic.',
    'Esta es una publicación de ejemplo.'
  ],
  descripcion: 'Publicación de ejemplo de Universo UNEQ. Se puede borrar.'
};

async function leerMarca(uid, usuarioIg) {
  let m = {};
  try { const s = await get(ref(db, `instagramMarca/${uid}`)); m = s.val() || {}; } catch (err) { console.error('Instagram: no se pudo leer la marca:', err); }
  return {
    color1: normalizarHex(m.color1, MARCA_BASE.color1), color2: normalizarHex(m.color2, MARCA_BASE.color2),
    fuente: FUENTES[m.fuente] ? m.fuente : MARCA_BASE.fuente, plantilla: PLANTILLAS.some(p => p.id === m.plantilla) ? m.plantilla : MARCA_BASE.plantilla,
    usuario: String(m.usuario || usuarioIg || '').replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30)
  };
}

async function leerEstadoIg(uid) {
  try { const s = await get(ref(db, `instagramEstado/${uid}`)); const v = s.val(); return v && v.conectado ? v : null; } catch (err) { return null; }
}

function cargarFuente(familia) {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all([`600 40px "${familia}"`, `700 40px "${familia}"`].map(f => document.fonts.load(f, 'Aáéíóúñ0123456789').catch(() => null)));
}

function canvasABlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen.'))), 'image/jpeg', 0.92));
}

// Lee una foto o un logo del computador/teléfono (no se sube a ningún lado). Detecta si viene sin fondo.
function leerImagen(archivo) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: 40, height: 40 });
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0, 40, 40);
      const d = x.getImageData(0, 0, 40, 40).data;
      let transparentes = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 60) transparentes++;
      URL.revokeObjectURL(url);
      resolve({ img, recortada: transparentes > 120 });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo abrir esa imagen. Usa una JPG o PNG.')); };
    img.src = url;
  });
}

function coloresGuardados() {
  try { return JSON.parse(localStorage.getItem('uneqPlantillasColores')) || {}; } catch (err) { return {}; }
}

/* Abre el editor para una propuesta de carrusel: pieza = { laminas: [texto...], descripcion, titulo }. */
export async function abrirDisenoCarrusel(pieza) {
  const u = auth.currentUser;
  if (!u) return;
  const textos = (pieza.laminas || []).map(t => String(t || '')).slice(0, MAX_LAMINAS);
  if (textos.length < 2) { alert('Un carrusel necesita al menos 2 láminas.'); return; }

  const cuenta = cuentaCompartida;                 // '' = su propia cuenta; 'uneq' = la cuenta compartida del equipo
  const claveIg = cuenta || u.uid;
  const estadoIg = await leerEstadoIg(claveIg);
  const marca = await leerMarca(claveIg, estadoIg && estadoIg.username);
  let guardarTimer = null, ocupado = false;

  const fondo = document.createElement('div');
  fondo.className = 'ig-modal';
  fondo.innerHTML = `
    <div class="ig-modal__caja" role="dialog" aria-modal="true" aria-label="Diseñar y publicar carrusel">
      <div class="ig-modal__cab"><strong>Diseñar y publicar en Instagram</strong><button type="button" class="ig-modal__x" data-cerrar aria-label="Cerrar">×</button></div>
      <div class="ig-modal__cuerpo">
        <div class="ig-modal__marca">
          <label>Plantilla<select data-plantilla>${[...PLANTILLAS_FOTO, ...PLANTILLAS].map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></label>
          <label data-solo-simple>Letra<select data-fuente>${Object.entries(FUENTES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label><span data-etq1>Color 1</span><input type="color" data-color1></label>
          <label><span data-etq2>Color 2</span><input type="color" data-color2></label>
          <label class="ig-modal__usuario" data-solo-simple>Tu @usuario<input type="text" data-usuario maxlength="30" placeholder="tuusuario" autocomplete="off"></label>
        </div>
        <div class="ig-modal__foto hidden" data-solo-foto>
          <label class="btn btn--ghost">Subir mi logo<input type="file" accept="image/*" data-logo hidden></label>
          <button type="button" class="btn btn--ghost" data-mover aria-pressed="false">Mover textos y fotos</button>
          <p>La primera línea de cada lámina es el título. Agrega tus fotos abajo; si vienen sin fondo (PNG) se ven mejor.</p>
        </div>
        <div class="ig-modal__laminas" data-laminas></div>
        <label class="ig-modal__etq">Texto de la publicación (lo que aparece bajo el carrusel)
          <textarea data-caption rows="6" maxlength="2200"></textarea></label>
        <p class="ig-modal__estado" data-estado></p>
        <div class="ig-modal__acciones" data-acciones>
          <button type="button" class="btn btn--ghost" data-descargar>Descargar imágenes</button>
          ${cuenta ? '' : '<button type="button" class="btn btn--ghost" data-programar>Programar publicación</button>'}
          <button type="button" class="btn btn--primary" data-publicar>Publicar en Instagram</button>
        </div>
        <div class="ig-modal__confirmar hidden" data-programacion>
          <label class="ig-modal__etq">¿Cuándo se publica? (hora de Chile)
            <input type="datetime-local" data-cuando></label>
          <p data-programar-texto></p>
          <div class="ig-modal__acciones"><button type="button" class="btn btn--ghost" data-programar-no>Volver a revisar</button><button type="button" class="btn btn--primary" data-programar-si>Sí, programar</button></div>
        </div>
        <div class="ig-modal__confirmar hidden" data-confirmar>
          <p data-confirmar-texto></p>
          <div class="ig-modal__acciones"><button type="button" class="btn btn--ghost" data-no>Volver a revisar</button><button type="button" class="btn btn--primary" data-si>Sí, publicar ahora</button></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(fondo);
  document.body.classList.add('ig-modal-abierto');

  const $ = (s) => fondo.querySelector(s);
  const contLaminas = $('[data-laminas]'), estado = $('[data-estado]');
  $('[data-plantilla]').value = marca.plantilla; $('[data-fuente]').value = marca.fuente;
  $('[data-color1]').value = marca.color1; $('[data-color2]').value = marca.color2; $('[data-usuario]').value = marca.usuario;
  $('[data-caption]').value = String(pieza.descripcion || '');

  // Una lámina = una tarjeta con su vista previa (canvas) y su texto editable
  const canvases = [], areas = [];
  textos.forEach((t, n) => {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'ig-lam';
    const c = document.createElement('canvas');
    c.width = ANCHO; c.height = ALTO; c.className = 'ig-lam__canvas';
    const ta = document.createElement('textarea');
    ta.className = 'ig-lam__texto'; ta.rows = 4; ta.maxLength = 500; ta.value = t;
    ta.setAttribute('aria-label', `Texto de la lámina ${n + 1}`);
    const herr = document.createElement('div');
    herr.className = 'ig-lam__herr hidden';
    herr.dataset.soloFoto = '';
    herr.innerHTML = `<label class="btn btn--ghost">Foto<input type="file" accept="image/*" data-foto hidden></label>
      <button type="button" class="btn btn--ghost" data-quitar title="Quitar la foto">Quitar</button>
      <span>Letra <button type="button" class="btn btn--ghost" data-letra="-0.08" aria-label="Letra más chica">−</button><button type="button" class="btn btn--ghost" data-letra="0.08" aria-label="Letra más grande">+</button></span>
      <span>Foto <button type="button" class="btn btn--ghost" data-zoom="-0.08" aria-label="Foto más chica">−</button><button type="button" class="btn btn--ghost" data-zoom="0.08" aria-label="Foto más grande">+</button></span>`;
    tarjeta.append(c, herr, ta);
    contLaminas.appendChild(tarjeta);
    canvases.push(c); areas.push(ta);
  });

  // Las plantillas con fotos guardan sus colores y su elección en este navegador; la marca de siempre no se toca.
  const fotoElegida = () => PLANTILLAS_FOTO.find(p => p.id === $('[data-plantilla]').value) || null;
  const colores = coloresGuardados();
  const fotos = textos.map(() => null), ajustes = textos.map(() => ({ ...AJUSTE_BASE })), cajas = [];
  let logo = null, moviendo = false;
  const simple = { plantilla: marca.plantilla, color1: marca.color1, color2: marca.color2 };

  const marcaActual = () => {
    if (!fotoElegida()) Object.assign(simple, {
      plantilla: $('[data-plantilla]').value,
      color1: normalizarHex($('[data-color1]').value, MARCA_BASE.color1), color2: normalizarHex($('[data-color2]').value, MARCA_BASE.color2)
    });
    return { ...simple, fuente: $('[data-fuente]').value, usuario: $('[data-usuario]').value.replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30) };
  };
  const coloresDe = (p) => ({ texto: p.texto, fondo: p.fondo, ...colores[p.id] });

  // Muestra los controles de la plantilla elegida y pone sus colores.
  function alCambiarPlantilla() {
    const p = fotoElegida();
    fondo.querySelectorAll('[data-solo-foto]').forEach(el => el.classList.toggle('hidden', !p));
    fondo.querySelectorAll('[data-solo-simple]').forEach(el => el.classList.toggle('hidden', !!p));
    $('[data-etq1]').textContent = p ? 'Color del texto' : 'Color 1';
    $('[data-etq2]').textContent = p ? 'Color del fondo' : 'Color 2';
    $('[data-color1]').value = p ? coloresDe(p).texto : simple.color1;
    $('[data-color2]').value = p ? coloresDe(p).fondo : simple.color2;
    localStorage.setItem('uneqPlantillaFoto', p ? p.id : '');
  }

  function dibujarUna(n, m) {
    const ctx = canvases[n].getContext('2d');
    const p = fotoElegida();
    if (p) cajas[n] = dibujarPlantilla(ctx, { plantilla: p.id, texto: areas[n].value, n, total: canvases.length, colores: coloresDe(p), foto: fotos[n], logo: logo && logo.img, ajuste: ajustes[n] });
    else dibujarLamina(ctx, { texto: areas[n].value, n, total: canvases.length, marca: m, plantilla: m.plantilla });
  }
  async function dibujar() {
    const m = marcaActual();
    await (fotoElegida() ? cargarLetraPlantillas() : cargarFuente(FUENTES[m.fuente]));
    canvases.forEach((c, n) => dibujarUna(n, m));
  }
  function programarGuardadoMarca() {
    clearTimeout(guardarTimer);
    guardarTimer = setTimeout(() => { set(ref(db, `instagramMarca/${claveIg}`), marcaActual()).catch(err => console.error('Instagram: no se pudo guardar la marca:', err)); }, 900);
  }
  $('[data-plantilla]').addEventListener('input', () => { alCambiarPlantilla(); dibujar(); if (!fotoElegida()) programarGuardadoMarca(); });
  fondo.querySelectorAll('[data-color1],[data-color2]').forEach(el => el.addEventListener('input', () => {
    const p = fotoElegida();
    if (p) {
      colores[p.id] = { texto: $('[data-color1]').value, fondo: $('[data-color2]').value };
      localStorage.setItem('uneqPlantillasColores', JSON.stringify(colores));
    } else programarGuardadoMarca();
    dibujar();
  }));
  fondo.querySelectorAll('[data-fuente],[data-usuario]').forEach(el => el.addEventListener('input', () => { dibujar(); programarGuardadoMarca(); }));
  areas.forEach(ta => ta.addEventListener('input', dibujar));

  // Fotos, logo, tamaños
  const abrirImagen = async (input, guardar) => {
    const archivo = input.files && input.files[0];
    input.value = '';
    if (!archivo) return;
    try { guardar(await leerImagen(archivo)); mostrar(''); await dibujar(); }
    catch (err) { mostrar(err.message, true); }
  };
  $('[data-logo]').addEventListener('change', (e) => abrirImagen(e.target, (i) => { logo = i; }));
  contLaminas.querySelectorAll('.ig-lam').forEach((tarjeta, n) => {
    tarjeta.querySelector('[data-foto]').addEventListener('change', (e) => abrirImagen(e.target, (i) => { fotos[n] = i; Object.assign(ajustes[n], { fx: 0, fy: 0, zoom: 1 }); }));
    tarjeta.querySelector('[data-quitar]').addEventListener('click', () => { fotos[n] = null; dibujar(); });
    tarjeta.querySelectorAll('[data-letra]').forEach(b => b.addEventListener('click', () => { ajustes[n].escala = Math.min(1.5, Math.max(0.6, ajustes[n].escala + Number(b.dataset.letra))); dibujar(); }));
    tarjeta.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => { ajustes[n].zoom = Math.min(3, Math.max(0.4, ajustes[n].zoom + Number(b.dataset.zoom))); dibujar(); }));
  });

  // Arrastrar: si se toma sobre el texto se mueve el texto; en cualquier otra parte, la foto.
  $('[data-mover]').addEventListener('click', (e) => {
    moviendo = !moviendo;
    e.target.textContent = moviendo ? 'Listo, dejar de mover' : 'Mover textos y fotos';
    e.target.setAttribute('aria-pressed', String(moviendo));
    contLaminas.classList.toggle('ig-modal__laminas--mover', moviendo);
  });
  canvases.forEach((c, n) => {
    let desde = null;
    const punto = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * ANCHO / r.width, y: (e.clientY - r.top) * ALTO / r.height }; };
    c.addEventListener('pointerdown', (e) => {
      if (!moviendo || ocupado || !fotoElegida()) return;
      const p = punto(e), k = cajas[n];
      const enTexto = k && p.x >= k.x && p.x <= k.x + k.w && p.y >= k.y && p.y <= k.y + k.h;
      desde = { ...p, claves: enTexto || !fotos[n] ? ['tx', 'ty'] : ['fx', 'fy'] };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!desde) return;
      const p = punto(e);
      ajustes[n][desde.claves[0]] += p.x - desde.x;
      ajustes[n][desde.claves[1]] += p.y - desde.y;
      Object.assign(desde, p);
      dibujarUna(n);
    });
    ['pointerup', 'pointercancel'].forEach(t => c.addEventListener(t, () => { desde = null; }));
  });

  const ultima = localStorage.getItem('uneqPlantillaFoto');
  if (PLANTILLAS_FOTO.some(p => p.id === ultima)) $('[data-plantilla]').value = ultima;
  alCambiarPlantilla();
  await dibujar();

  const mostrar = (texto, error) => { estado.textContent = texto || ''; estado.className = 'ig-modal__estado' + (error ? ' ig-modal__estado--error' : ''); };
  const cerrar = () => { if (ocupado) return; clearTimeout(guardarTimer); fondo.remove(); document.body.classList.remove('ig-modal-abierto'); };
  $('[data-cerrar]').addEventListener('click', cerrar);
  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });

  // Descargar las imágenes (por si prefiere publicarlas a mano)
  $('[data-descargar]').addEventListener('click', async () => {
    mostrar('Preparando imágenes…');
    try {
      for (let n = 0; n < canvases.length; n++) {
        const blob = await canvasABlob(canvases[n]);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `carrusel-${String(n + 1).padStart(2, '0')}.jpg`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        await new Promise(r => setTimeout(r, 350));
      }
      mostrar('Listo: se descargaron las imágenes.');
    } catch (err) { mostrar((err && err.message) || 'No se pudieron descargar.', true); }
  });

  // Programar: se elige el día y la hora (hora de Chile); las láminas quedan guardadas y un reloj del servidor las publica.
  const botonProgramar = $('[data-programar]');
  if (botonProgramar) {
    const cuando = $('[data-cuando]');
    const textoProgramar = () => {
      const ms = deInputLocal(cuando.value);
      $('[data-programar-texto]').textContent = Number.isFinite(ms)
        ? `Se publicarán ${canvases.length} láminas en @${estadoIg ? estadoIg.username : ''} el ${fechaLarga(ms)} (hora de Chile). Podrás cambiarla o eliminarla desde la pestaña Calendario. ¿Programar?`
        : 'Elige el día y la hora.';
    };
    cuando.addEventListener('input', textoProgramar);
    botonProgramar.addEventListener('click', () => {
      if (!estadoIg) { mostrar('Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
      if (areas.some(a => !a.value.trim())) { mostrar('Ninguna lámina puede quedar vacía.', true); return; }
      mostrar('');
      const manana = partesChile(Date.now() + 24 * 3600 * 1000);
      cuando.min = aInputLocal(Date.now() + 5 * 60000);
      if (!cuando.value) cuando.value = aInputLocal(chileAMs(manana.y, manana.m, manana.d, 10, 0));
      textoProgramar();
      $('[data-acciones]').classList.add('hidden');
      $('[data-programacion]').classList.remove('hidden');
    });
    $('[data-programar-no]').addEventListener('click', () => { $('[data-programacion]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); });
    $('[data-programar-si]').addEventListener('click', async () => {
      if (ocupado) return;
      const para = deInputLocal(cuando.value);
      if (!Number.isFinite(para) || para < Date.now() + 5 * 60000) { mostrar('Elige una hora al menos 5 minutos más adelante.', true); return; }
      ocupado = true;
      fondo.querySelectorAll('button, textarea, input, select').forEach(el => { el.disabled = true; });
      const subidos = [];
      try {
        const pubId = String(Date.now());
        for (let n = 0; n < canvases.length; n++) {
          mostrar(`Guardando lámina ${n + 1} de ${canvases.length}…`);
          const r = storageRef(storage, `instagram-programadas/${u.uid}/${pubId}/${String(n + 1).padStart(2, '0')}.jpg`);
          await uploadBytes(r, await canvasABlob(canvases[n]), { contentType: 'image/jpeg' });
          subidos.push(r);
        }
        mostrar('Programando…');
        await llamarInstagram('programarCarrusel', { id: pubId, laminas: canvases.length, caption: $('[data-caption]').value, titulo: String(pieza.titulo || areas[0].value || ''), para }, 90000);
        ocupado = false;
        $('[data-programacion]').classList.add('hidden');
        estado.className = 'ig-modal__estado';
        estado.textContent = `¡Programada para el ${fechaLarga(para)}! La verás en la pestaña Calendario.`;
        const cierre = document.createElement('button');
        cierre.type = 'button'; cierre.className = 'btn btn--primary'; cierre.textContent = 'Cerrar';
        cierre.addEventListener('click', cerrar);
        $('[data-acciones]').replaceChildren(cierre);
        $('[data-acciones]').classList.remove('hidden');
        fondo.querySelectorAll('[data-laminas] textarea, [data-caption]').forEach(el => { el.disabled = true; });
        cierre.disabled = false; $('[data-cerrar]').disabled = false;
      } catch (err) {
        subidos.forEach(r => deleteObject(r).catch(() => {}));
        ocupado = false;
        fondo.querySelectorAll('button, textarea, input, select').forEach(el => { el.disabled = false; });
        mostrar((err && err.message) || 'No se pudo programar. Intenta de nuevo.', true);
      }
    });
  }

  // Publicar: primero se pide confirmación explícita
  $('[data-publicar]').addEventListener('click', () => {
    if (!estadoIg) { mostrar(cuenta ? 'Primero conecta la cuenta de Instagram de UNEQ en la Configuración del Laboratorio UNEQ.' : 'Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
    if (areas.some(a => !a.value.trim())) { mostrar('Ninguna lámina puede quedar vacía.', true); return; }
    mostrar('');
    $('[data-confirmar-texto]').textContent = `Se publicarán ${canvases.length} láminas en @${estadoIg.username} con el texto que ves. Después podrás borrarlas solo desde Instagram. ¿Publicar ahora?`;
    $('[data-acciones]').classList.add('hidden');
    $('[data-confirmar]').classList.remove('hidden');
  });
  $('[data-no]').addEventListener('click', () => { $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); });

  $('[data-si]').addEventListener('click', async () => {
    if (ocupado) return;
    ocupado = true;
    fondo.querySelectorAll('button, textarea, input, select').forEach(el => { el.disabled = true; });
    const subidos = [];
    try {
      const pubId = String(Date.now());
      const urls = [];
      for (let n = 0; n < canvases.length; n++) {
        mostrar(`Subiendo lámina ${n + 1} de ${canvases.length}…`);
        const r = storageRef(storage, `instagram-temp/${u.uid}/${pubId}/${String(n + 1).padStart(2, '0')}.jpg`);
        await uploadBytes(r, await canvasABlob(canvases[n]), { contentType: 'image/jpeg' });
        subidos.push(r);
        urls.push(await getDownloadURL(r));
      }
      mostrar('Publicando en Instagram… puede tardar un minuto.');
      const res = await llamarInstagram('publicarCarrusel', { urls, caption: $('[data-caption]').value, ...(cuenta ? { cuenta } : {}) }, 280000);
      ocupado = false;
      $('[data-confirmar]').classList.add('hidden');
      estado.className = 'ig-modal__estado';
      estado.textContent = res.permalink ? '¡Publicado! Míralo aquí: ' : '¡Publicado en tu Instagram!';
      if (res.permalink) {
        const a = document.createElement('a');
        a.href = res.permalink; a.target = '_blank'; a.rel = 'noopener'; a.textContent = res.permalink;
        estado.appendChild(a);
      }
      const cierre = document.createElement('button');
      cierre.type = 'button'; cierre.className = 'btn btn--primary'; cierre.textContent = 'Cerrar';
      cierre.addEventListener('click', cerrar);
      $('[data-acciones]').replaceChildren(cierre);
      $('[data-acciones]').classList.remove('hidden');
      fondo.querySelectorAll('[data-laminas] textarea, [data-caption]').forEach(el => { el.disabled = true; });
      cierre.disabled = false;
      $('[data-cerrar]').disabled = false;
    } catch (err) {
      // Si algo falló, se intentan borrar los archivos temporales y se vuelve a habilitar la pantalla.
      subidos.forEach(r => deleteObject(r).catch(() => {}));
      ocupado = false;
      fondo.querySelectorAll('button, textarea, input, select').forEach(el => { el.disabled = false; });
      $('[data-confirmar]').classList.add('hidden');
      $('[data-acciones]').classList.remove('hidden');
      mostrar((err && err.message) || 'No se pudo publicar. Intenta de nuevo.', true);
    }
  });
}
