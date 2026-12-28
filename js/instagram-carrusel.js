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
import { PLANTILLAS_FOTO, AJUSTE_BASE, cargarLetraPlantillas, dibujarPlantilla, separarTitulo, esClave, estiloTexto, tipoFoto, parrafosDe, coloresDePlantilla } from './instagram-plantillas.js';
import { paletaActual, codigoAHex } from './paleta-marca.js';
import { leerDiseno, guardarDiseno, firmaDe } from './instagram-disenos.js';
import { LETRAS, htmlInicial, leerFormato, conectarBarra, rangosDePalabras } from './instagram-texto.js';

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
      resolve({ img, recortada: transparentes > 120, archivo });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo abrir esa imagen. Usa una JPG o PNG.')); };
    img.src = url;
  });
}

function coloresGuardados() {
  try { return JSON.parse(localStorage.getItem('uneqPlantillasColores')) || {}; } catch (err) { return {}; }
}

// La marca de la persona, con su paleta por encima si eligió una.
async function marcaConPaleta(claveIg, usuarioIg, cuenta) {
  const marca = await leerMarca(claveIg, usuarioIg);
  const [tono1, tono2] = cuenta ? [] : paletaActual();
  if (tono1) Object.assign(marca, { color1: tono1, color2: tono2 || tono1 });
  return marca;
}

// Cada carrusel guarda su propio diseño.
const claveDiseno = (claveIg, origen) => (origen && origen.genId ? `${claveIg}|${origen.genId}|${origen.i}` : '');

/* Vista previa de un carrusel generado: lo que la persona guardó o, si no, la plantilla «Claro» con su marca. */
export async function vistaConPlantilla(tarjeta, pieza, origen) {
  const slides = [...tarjeta.querySelectorAll('.lab-ig__slide')];
  const u = auth.currentUser;
  if (!slides.length || !u) return;
  const lienzos = slides.map((slide) => {
    const c = Object.assign(document.createElement('canvas'), { width: ANCHO / 2, height: ALTO / 2 });
    slide.classList.add('lab-ig__slide--plantilla');
    slide.removeAttribute('style');
    slide.replaceChildren(c);
    return c;
  });
  const cuenta = cuentaCompartida;
  const claveIg = cuenta || u.uid;
  const pintar = async () => {
    const guardado = await leerDiseno(claveDiseno(claveIg, origen));
    if (guardado && guardado.firma === firmaDe(pieza) && guardado.miniaturas.length === lienzos.length) {
      await Promise.all(lienzos.map(async (c, n) => {
        const imagen = await createImageBitmap(guardado.miniaturas[n]);
        const ctx = c.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(imagen, 0, 0, c.width, c.height);
      }));
      return;
    }
    const estadoIg = await leerEstadoIg(claveIg);
    const marca = await marcaConPaleta(claveIg, estadoIg && estadoIg.username, cuenta);
    await cargarFuente(FUENTES[marca.fuente]);
    lienzos.forEach((c, n) => {
      const ctx = c.getContext('2d');
      ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      dibujarLamina(ctx, { texto: String(pieza.laminas[n] || ''), n, total: lienzos.length, marca, plantilla: 'claro' });
    });
  };
  // Si cambia la paleta o la marca, se vuelve a dibujar.
  const alCambiar = () => { if (!tarjeta.isConnected) document.removeEventListener('uneq-plantilla', alCambiar); else pintar(); };
  document.addEventListener('uneq-plantilla', alCambiar);
  await pintar();
}

/* Abre el editor para una propuesta de carrusel: pieza = { laminas: [texto...], descripcion, titulo }. */
export async function abrirDisenoCarrusel(pieza, opciones = {}) {
  const u = auth.currentUser;
  if (!u) return;
  const textos = (pieza.laminas || []).map(t => String(t || '')).slice(0, MAX_LAMINAS);
  if (textos.length < 2) { alert('Un carrusel necesita al menos 2 láminas.'); return; }

  const cuenta = cuentaCompartida;                 // '' = su propia cuenta; 'uneq' = la cuenta compartida del equipo
  const claveIg = cuenta || u.uid;
  const estadoIg = await leerEstadoIg(claveIg);
  const marca = await marcaConPaleta(claveIg, estadoIg && estadoIg.username, cuenta);
  let guardarTimer = null, ocupado = false, modificado = false;
  const clave = claveDiseno(claveIg, opciones.origen);
  const guardado = await leerDiseno(clave);
  // Si la propuesta cambió después de guardar, se conservan fotos y colores, pero se usan los textos nuevos.
  const mismosTextos = !!guardado && guardado.firma === firmaDe(pieza);
  if (guardado) Object.assign(marca, guardado.marca);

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
          <label>Código #<input type="text" data-codigo="1" maxlength="9" spellcheck="false" autocomplete="off" placeholder="#000000"></label>
          <label><span data-etq2>Color 2</span><input type="color" data-color2></label>
          <label>Código #<input type="text" data-codigo="2" maxlength="9" spellcheck="false" autocomplete="off" placeholder="#000000"></label>
          <label class="ig-modal__usuario" data-solo-simple>Tu @usuario<input type="text" data-usuario maxlength="30" placeholder="tuusuario" autocomplete="off"></label>
        </div>
        <div class="ig-modal__foto hidden" data-solo-foto>
          <label class="btn btn--ghost">Subir mi logo<input type="file" accept="image/*" data-logo hidden></label>
          <span>Logo <button type="button" class="btn btn--ghost" data-logo-zoom="-0.1" aria-label="Logo más chico">−</button><button type="button" class="btn btn--ghost" data-logo-zoom="0.1" aria-label="Logo más grande">+</button></span>
          <p>Las fotos y el logo grises son de ejemplo: no se publican. Arrastra con el dedo o el mouse el texto, la foto o el logo.</p>
        </div>
        <div class="ig-barra hidden" data-solo-foto data-barra>
          <button type="button" data-cmd="bold" title="Negrita"><b>N</b></button>
          <button type="button" data-cmd="italic" title="Cursiva"><i>K</i></button>
          <button type="button" data-cmd="underline" title="Subrayado"><u>S</u></button>
          <button type="button" data-cmd="tamano" data-valor="0.87" title="Letra más chica">A−</button>
          <button type="button" data-cmd="tamano" data-valor="1.15" title="Letra más grande">A+</button>
          <button type="button" data-cmd="justifyLeft" title="Alinear a la izquierda">⇤ Izq.</button>
          <button type="button" data-cmd="justifyCenter" title="Centrar">Centro</button>
          <button type="button" data-cmd="justifyRight" title="Alinear a la derecha">Der. ⇥</button>
          <label title="Color de la letra">Color<input type="color" data-cmd="foreColor" value="#1c4190"></label>
          <label title="Resaltar">Resaltar<input type="color" data-cmd="hiliteColor" value="#ffe066"></label>
          <select aria-label="Tipo de letra"><option value="">Letra…</option>${LETRAS.map(l => `<option>${l}</option>`).join('')}</select>
          <button type="button" data-cmd="removeFormat" title="Quitar el formato">Limpiar</button>
          <small>Toca una palabra en la lámina (o marca varias en el cuadro de abajo) y cambia solo esas. Sin marcar nada, cambia todo el texto.</small>
        </div>
        <div class="ig-pasar hidden" data-solo-foto><button type="button" class="btn btn--ghost" data-pasar="-1">‹ Anterior</button><button type="button" class="btn btn--ghost" data-pasar="1">Siguiente ›</button></div>
        <div class="ig-modal__laminas" data-laminas></div>
        <label class="ig-modal__etq">Texto de la publicación (lo que aparece bajo el carrusel)
          <textarea data-caption rows="6" maxlength="2200"></textarea></label>
        <p class="ig-modal__estado" data-estado></p>
        <div class="ig-modal__acciones" data-acciones>
          ${clave ? '<button type="button" class="btn btn--primary" data-guardar>Guardar</button>' : ''}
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
  // Las casillas de código muestran el color elegido (menos la que se está escribiendo).
  const pintarCodigos = () => [1, 2].forEach(n => {
    const caja = $(`[data-codigo="${n}"]`);
    if (document.activeElement !== caja) caja.value = $(`[data-color${n}]`).value.toUpperCase();
  });
  [1, 2].forEach(n => {
    const caja = $(`[data-codigo="${n}"]`), color = $(`[data-color${n}]`);
    const aplicar = (corto) => {
      const c = codigoAHex(caja.value, corto);
      if (c && c !== color.value) { color.value = c; color.dispatchEvent(new Event('input')); }
    };
    caja.addEventListener('input', () => aplicar(false));
    caja.addEventListener('change', () => { aplicar(true); caja.value = color.value.toUpperCase(); });
  });

  // Una lámina = una tarjeta con su vista previa (canvas) y su texto editable
  const canvases = [], areas = [], editores = [];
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
      <span>Foto <button type="button" class="btn btn--ghost" data-zoom="-0.08" aria-label="Foto más chica">−</button><button type="button" class="btn btn--ghost" data-zoom="0.08" aria-label="Foto más grande">+</button></span>`;
    ta.dataset.soloSimple = '';
    const ed = document.createElement('div');
    ed.className = 'ig-rico hidden';
    ed.dataset.soloFoto = '';
    ed.contentEditable = 'true';
    ed.setAttribute('role', 'textbox');
    ed.setAttribute('aria-multiline', 'true');
    ed.setAttribute('aria-label', `Texto de la lámina ${n + 1}`);
    tarjeta.append(c, herr, ta, ed);
    contLaminas.appendChild(tarjeta);
    canvases.push(c); areas.push(ta); editores.push(ed);
  });

  // Las plantillas con fotos guardan sus colores y su elección en este navegador; la marca de siempre no se toca.
  const fotoElegida = () => PLANTILLAS_FOTO.find(p => p.id === $('[data-plantilla]').value) || null;
  const colores = guardado ? { ...guardado.colores } : coloresGuardados();
  const fotos = textos.map(() => undefined), ajustes = textos.map(() => ({ ...AJUSTE_BASE })), cajas = [];
  let logo = null;
  const logoAjuste = { x: 0, y: 0, z: 1 }, escrito = textos.map(() => null);   // texto plano con el que se armó cada cuadro
  document.execCommand('defaultParagraphSeparator', false, 'p');
  const simple = { plantilla: marca.plantilla, color1: marca.color1, color2: marca.color2 };

  const marcaActual = () => {
    if (!fotoElegida()) Object.assign(simple, {
      plantilla: $('[data-plantilla]').value,
      color1: normalizarHex($('[data-color1]').value, MARCA_BASE.color1), color2: normalizarHex($('[data-color2]').value, MARCA_BASE.color2)
    });
    return { ...simple, fuente: $('[data-fuente]').value, usuario: $('[data-usuario]').value.replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 30) };
  };
  const coloresDe = (p) => coloresDePlantilla(p.id, paletaActual(), colores[p.id]);

  const textoDe = (n) => (fotoElegida() ? textoPlano(editores[n]) : areas[n].value).trim();
  const hayVacias = () => areas.some((a, n) => !textoDe(n));
  // Láminas que piden foto y todavía muestran la de ejemplo (esa no se publica).
  const avisoEjemplos = () => {
    const p = fotoElegida();
    if (!p) return '';
    const sin = canvases.filter((c, n) => fotos[n] === undefined && tipoFoto(p.id, n, canvases.length)).length;
    return (sin ? ` OJO: ${sin} lámina(s) no tienen tu foto; saldrán sin foto.` : '') + (logo ? '' : ' No subiste logo: saldrá sin logo.');
  };
  // Lo que se descarga o publica: la lámina sin las fotos ni el logo de ejemplo.
  const final = (n) => {
    if (!fotoElegida()) return canvases[n];
    const c = Object.assign(document.createElement('canvas'), { width: ANCHO, height: ALTO });
    pintarFoto(c.getContext('2d'), n, false);
    return c;
  };
  const pintarFoto = (ctx, n, ejemplo) => dibujarPlantilla(ctx, {
    plantilla: fotoElegida().id, texto: areas[n].value, parrafos: leerFormato(editores[n]), n, total: canvases.length,
    colores: coloresDe(fotoElegida()), foto: fotos[n], logo: logo && logo.img, logoAjuste, ejemplo, ajuste: ajustes[n]
  });
  // El cuadro editable se ve con los mismos colores y estilo que la lámina.
  function prepararEditores(p) {
    editores.forEach((ed, n) => {
      const e = estiloTexto(p.id, n, canvases.length);
      ed.className = 'ig-rico' + (e.mayus ? ' ig-rico--mayus' : '') + (e.negritaCuerpo ? ' ig-rico--negrita' : '') + (e.cursivaCuerpo ? ' ig-rico--cursiva' : '') + (e.cursivaTitulo ? ' ig-rico--cursivat' : '');
      ed.style.color = coloresDe(p).texto;
      ed.style.background = coloresDe(p).fondo;
      if (escrito[n] !== areas[n].value) { ed.innerHTML = htmlInicial(separarTitulo(areas[n].value), esClave); escrito[n] = areas[n].value; }
    });
  }

  // El texto tal como se escribió (sin las mayúsculas que pone la plantilla).
  const textoPlano = (ed) => leerFormato(ed).map(p => p.tramos.map(t => t.t).join('')).join('\n').trim();

  // Muestra los controles de la plantilla elegida y pone sus colores.
  function alCambiarPlantilla() {
    const p = fotoElegida();
    // Al volver a una plantilla sin fotos, el texto editado pasa al cuadro simple.
    if (!p) editores.forEach((ed, n) => {
      if (escrito[n] !== null && textoPlano(ed)) { areas[n].value = textoPlano(ed); escrito[n] = areas[n].value; }
    });
    fondo.querySelectorAll('[data-solo-foto]').forEach(el => el.classList.toggle('hidden', !p));
    fondo.querySelectorAll('[data-solo-simple]').forEach(el => el.classList.toggle('hidden', !!p));
    contLaminas.classList.toggle('ig-modal__laminas--foto', !!p);
    $('[data-etq1]').textContent = p ? 'Color del texto' : 'Color 1';
    $('[data-etq2]').textContent = p ? 'Color del fondo' : 'Color 2';
    $('[data-color1]').value = p ? coloresDe(p).texto : simple.color1;
    $('[data-color2]').value = p ? coloresDe(p).fondo : simple.color2;
    pintarCodigos();
    if (p) prepararEditores(p);
  }

  function dibujarUna(n, m) {
    const ctx = canvases[n].getContext('2d');
    const p = fotoElegida();
    if (p) cajas[n] = pintarFoto(ctx, n, true);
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
    pintarCodigos();
    const p = fotoElegida();
    if (p) {
      colores[p.id] = { texto: $('[data-color1]').value, fondo: $('[data-color2]').value };
      localStorage.setItem('uneqPlantillasColores', JSON.stringify(colores));
      prepararEditores(p);
    } else programarGuardadoMarca();
    dibujar();
  }));
  fondo.querySelectorAll('[data-fuente],[data-usuario]').forEach(el => el.addEventListener('input', () => { dibujar(); programarGuardadoMarca(); }));
  areas.forEach(ta => ta.addEventListener('input', dibujar));
  editores.forEach((ed, n) => ed.addEventListener('input', () => dibujarUna(n)));
  const soltarBarra = conectarBarra($('[data-barra]'), editores);
  fondo.querySelectorAll('[data-pasar]').forEach(b => b.addEventListener('click', () => contLaminas.scrollBy({ left: Number(b.dataset.pasar) * 254, behavior: 'smooth' })));
  fondo.querySelectorAll('[data-logo-zoom]').forEach(b => b.addEventListener('click', () => { logoAjuste.z = Math.min(2.5, Math.max(0.4, logoAjuste.z + Number(b.dataset.logoZoom))); dibujar(); }));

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
    tarjeta.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => { ajustes[n].zoom = Math.min(3, Math.max(0.4, ajustes[n].zoom + Number(b.dataset.zoom))); dibujar(); }));
  });

  // Arrastrar (siempre activo): se mueve el logo, el texto o la foto según dónde se tome.
  const dentro = (p, k) => k && p.x >= k.x && p.x <= k.x + k.w && p.y >= k.y && p.y <= k.y + k.h;
  function marcarPalabra(n, p) {
    const i = (cajas[n].palabras || []).findIndex(k => dentro(p, k));
    const rango = i >= 0 ? rangosDePalabras(editores[n])[i] : null;
    if (!rango) return;
    editores[n].focus({ preventScroll: true });
    const s = document.getSelection();
    s.removeAllRanges(); s.addRange(rango);
  }
  // La palabra marcada en el cuadro se señala también en la lámina.
  const senalar = () => {
    if (!fondo.isConnected) return document.removeEventListener('selectionchange', senalar);
    const s = document.getSelection();
    if (!fotoElegida() || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    const n = editores.findIndex(e => e.contains(r.commonAncestorContainer));
    if (n < 0) return;
    dibujarUna(n);
    if (r.collapsed) return;
    const ctx = canvases[n].getContext('2d');
    ctx.save(); ctx.strokeStyle = '#2f76ff'; ctx.lineWidth = 5;
    rangosDePalabras(editores[n]).forEach((w, i) => {
      const k = cajas[n].palabras[i];
      if (k && r.compareBoundaryPoints(Range.END_TO_START, w) < 0 && r.compareBoundaryPoints(Range.START_TO_END, w) > 0) ctx.strokeRect(k.x - 6, k.y, k.w + 12, k.h);
    });
    ctx.restore();
  };
  document.addEventListener('selectionchange', senalar);
  canvases.forEach((c, n) => {
    let desde = null;
    const punto = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * ANCHO / r.width, y: (e.clientY - r.top) * ALTO / r.height }; };
    c.addEventListener('pointerdown', (e) => {
      if (ocupado || !fotoElegida() || !cajas[n]) return;
      const p = punto(e), hayFoto = fotos[n] || (fotos[n] === undefined && tipoFoto(fotoElegida().id, n, canvases.length));
      desde = { ...p, inicio: p, movido: false, que: dentro(p, cajas[n].logo) ? 'logo' : dentro(p, cajas[n].texto) || !hayFoto ? 'texto' : 'foto' };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!desde) return;
      const p = punto(e), dx = p.x - desde.x, dy = p.y - desde.y;
      // Un toque no mueve nada: solo se considera arrastre si se desplaza un poco.
      if (!desde.movido && Math.hypot(p.x - desde.inicio.x, p.y - desde.inicio.y) < 14) return;
      desde.movido = true;
      modificado = true;
      if (desde.que === 'logo') { logoAjuste.x += dx; logoAjuste.y += dy; }
      else if (desde.que === 'texto') { ajustes[n].tx += dx; ajustes[n].ty += dy; }
      else { ajustes[n].fx += dx; ajustes[n].fy += dy; }
      Object.assign(desde, p);
      dibujarUna(n);
    });
    // Al soltar el logo, las demás láminas lo muestran en el mismo lugar.
    ['pointerup', 'pointercancel'].forEach(t => c.addEventListener(t, (e) => {
      const toque = t === 'pointerup' && desde && !desde.movido ? desde.inicio : null;
      const logoMovido = desde && desde.movido && desde.que === 'logo';
      desde = null;
      if (logoMovido) dibujar();
      if (toque) marcarPalabra(n, toque);
    }));
    // Sin esto, el navegador quitaría la selección del cuadro al tocar la lámina.
    c.addEventListener('mousedown', (e) => e.preventDefault());
  });

  $('[data-plantilla]').value = 'claro';   // se abre igual que la vista previa; las demás se eligen aquí
  if (guardado) {
    // Todo como lo dejó al guardar.
    $('[data-plantilla]').value = guardado.plantilla;
    if (mismosTextos) {
      $('[data-caption]').value = guardado.caption;
      guardado.textos.forEach((t, n) => { if (areas[n]) areas[n].value = t; });
      guardado.rico.forEach((h, n) => { if (editores[n] && h !== null) { editores[n].innerHTML = h; escrito[n] = areas[n].value; } });
    }
    guardado.ajustes.forEach((a, n) => { if (ajustes[n]) Object.assign(ajustes[n], a); });
    Object.assign(logoAjuste, guardado.logoAjuste);
    try {
      await Promise.all(guardado.fotos.map(async (f, n) => { if (n < fotos.length) fotos[n] = f ? await leerImagen(f) : f; }));
      if (guardado.logo) logo = await leerImagen(guardado.logo);
    } catch (err) { console.error('Instagram: no se pudo recuperar una foto guardada:', err); }
  }
  alCambiarPlantilla();
  await dibujar();

  const mostrar = (texto, error) => { estado.textContent = texto || ''; estado.className = 'ig-modal__estado' + (error ? ' ig-modal__estado--error' : ''); };
  const cerrar = () => {
    if (ocupado) return;
    if (clave && modificado && !confirm('Tienes cambios sin guardar. ¿Cerrar sin guardar?')) return;
    quitar();
  };
  const quitar = () => { soltarBarra(); clearTimeout(guardarTimer); document.dispatchEvent(new CustomEvent('uneq-plantilla')); fondo.remove(); document.body.classList.remove('ig-modal-abierto'); };
  $('[data-cerrar]').addEventListener('click', cerrar);
  ['input', 'change'].forEach(t => fondo.addEventListener(t, () => { modificado = true; }));
  fondo.addEventListener('click', (e) => { if (e.target.closest('[data-quitar], [data-zoom], [data-logo-zoom], [data-barra] button')) modificado = true; });

  // Guardar: textos a la base (para que queden y la IA aprenda de ellos) y el diseño en este navegador.
  const botonGuardar = $('[data-guardar]');
  if (botonGuardar) botonGuardar.addEventListener('click', async () => {
    if (ocupado) return;
    if (hayVacias()) { mostrar('Ninguna lámina puede quedar vacía.', true); return; }
    ocupado = true;
    botonGuardar.disabled = true;
    mostrar('Guardando…');
    try {
      const laminas = (pieza.laminas || []).map((t, n) => (n < areas.length ? textoDe(n).slice(0, 500) : t));
      const cambios = { laminas, descripcion: $('[data-caption]').value.trim().slice(0, 2500) };
      const miniaturas = [];
      for (let n = 0; n < canvases.length; n++) miniaturas.push(await canvasABlob(final(n)));
      const p = fotoElegida();
      const m = marcaActual();
      const diseno = {
        firma: firmaDe({ ...pieza, ...cambios }), plantilla: $('[data-plantilla]').value,
        marca: { plantilla: m.plantilla, fuente: m.fuente, color1: m.color1, color2: m.color2, usuario: m.usuario },
        colores, caption: cambios.descripcion, textos: areas.map((a, n) => (p ? textoDe(n) : a.value)),
        rico: editores.map((ed, n) => (escrito[n] === null || !p ? null : ed.innerHTML)),
        ajustes, logoAjuste, miniaturas,
        fotos: fotos.map(f => f && f.archivo), logo: logo && logo.archivo
      };
      // Primero el diseño: al guardar los textos, la tarjeta se vuelve a dibujar y ya lo encuentra.
      await guardarDiseno(clave, diseno);
      if (opciones.alGuardar) await opciones.alGuardar(cambios);
      ocupado = false;
      modificado = false;
      quitar();
    } catch (err) {
      console.error('Instagram: no se pudo guardar:', err);
      ocupado = false;
      botonGuardar.disabled = false;
      mostrar('No se pudo guardar. Intenta de nuevo.', true);
    }
  });
  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });

  // Descargar las imágenes (por si prefiere publicarlas a mano)
  $('[data-descargar]').addEventListener('click', async () => {
    mostrar('Preparando imágenes…');
    try {
      for (let n = 0; n < canvases.length; n++) {
        const blob = await canvasABlob(final(n));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `carrusel-${String(n + 1).padStart(2, '0')}.jpg`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        await new Promise(r => setTimeout(r, 350));
      }
      mostrar('Listo: se descargaron las imágenes.' + avisoEjemplos());
    } catch (err) { mostrar((err && err.message) || 'No se pudieron descargar.', true); }
  });

  // Programar: se elige el día y la hora (hora de Chile); las láminas quedan guardadas y un reloj del servidor las publica.
  const botonProgramar = $('[data-programar]');
  if (botonProgramar) {
    const cuando = $('[data-cuando]');
    const textoProgramar = () => {
      const ms = deInputLocal(cuando.value);
      $('[data-programar-texto]').textContent = Number.isFinite(ms)
        ? `Se publicarán ${canvases.length} láminas en @${estadoIg ? estadoIg.username : ''} el ${fechaLarga(ms)} (hora de Chile). Podrás cambiarla o eliminarla desde la pestaña Calendario.${avisoEjemplos()} ¿Programar?`
        : 'Elige el día y la hora.';
    };
    cuando.addEventListener('input', textoProgramar);
    botonProgramar.addEventListener('click', () => {
      if (!estadoIg) { mostrar('Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
      if (hayVacias()) { mostrar('Ninguna lámina puede quedar vacía.', true); return; }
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
      fondo.classList.add('ig-modal--ocupado');
      const subidos = [];
      try {
        const pubId = String(Date.now());
        for (let n = 0; n < canvases.length; n++) {
          mostrar(`Guardando lámina ${n + 1} de ${canvases.length}…`);
          const r = storageRef(storage, `instagram-programadas/${u.uid}/${pubId}/${String(n + 1).padStart(2, '0')}.jpg`);
          await uploadBytes(r, await canvasABlob(final(n)), { contentType: 'image/jpeg' });
          subidos.push(r);
        }
        mostrar('Programando…');
        await llamarInstagram('programarCarrusel', { id: pubId, laminas: canvases.length, caption: $('[data-caption]').value, titulo: String(pieza.titulo || textoDe(0) || ''), para }, 90000);
        modificado = false;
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
      fondo.classList.remove('ig-modal--ocupado');
        mostrar((err && err.message) || 'No se pudo programar. Intenta de nuevo.', true);
      }
    });
  }

  // Publicar: primero se pide confirmación explícita
  $('[data-publicar]').addEventListener('click', () => {
    if (!estadoIg) { mostrar(cuenta ? 'Primero conecta la cuenta de Instagram de UNEQ en la Configuración del Laboratorio UNEQ.' : 'Primero conecta tu Instagram en el panel de arriba del Laboratorio.', true); return; }
    if (hayVacias()) { mostrar('Ninguna lámina puede quedar vacía.', true); return; }
    mostrar('');
    $('[data-confirmar-texto]').textContent = `Se publicarán ${canvases.length} láminas en @${estadoIg.username} con el texto que ves. Después podrás borrarlas solo desde Instagram.${avisoEjemplos()} ¿Publicar ahora?`;
    $('[data-acciones]').classList.add('hidden');
    $('[data-confirmar]').classList.remove('hidden');
  });
  $('[data-no]').addEventListener('click', () => { $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); });

  $('[data-si]').addEventListener('click', async () => {
    if (ocupado) return;
    ocupado = true;
    fondo.querySelectorAll('button, textarea, input, select').forEach(el => { el.disabled = true; });
    fondo.classList.add('ig-modal--ocupado');
    const subidos = [];
    try {
      const pubId = String(Date.now());
      const urls = [];
      for (let n = 0; n < canvases.length; n++) {
        mostrar(`Subiendo lámina ${n + 1} de ${canvases.length}…`);
        const r = storageRef(storage, `instagram-temp/${u.uid}/${pubId}/${String(n + 1).padStart(2, '0')}.jpg`);
        await uploadBytes(r, await canvasABlob(final(n)), { contentType: 'image/jpeg' });
        subidos.push(r);
        urls.push(await getDownloadURL(r));
      }
      mostrar('Publicando en Instagram… puede tardar un minuto.');
      const res = await llamarInstagram('publicarCarrusel', { urls, caption: $('[data-caption]').value, ...(cuenta ? { cuenta } : {}) }, 280000);
      modificado = false;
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
      fondo.classList.remove('ig-modal--ocupado');
      $('[data-confirmar]').classList.add('hidden');
      $('[data-acciones]').classList.remove('hidden');
      mostrar((err && err.message) || 'No se pudo publicar. Intenta de nuevo.', true);
    }
  });
}
