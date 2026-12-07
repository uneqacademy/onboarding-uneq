/* ============================================================
   email-editor.js — Email Marketing: editor del correo por bloques
   ============================================================
   Barra «+ Encabezado, + Texto, + Botón, + Imagen, + Separador» (clic o arrastrar), tarjetas que se reordenan
   arrastrando o con las flechas, y las opciones de cada bloque. La vista previa la pinta email-marketing.js
   (con la plantilla de email-plantilla.js). Las imágenes se achican en el navegador y se suben a
   Storage en email-imagenes/ (no se borran: los correos ya enviados las siguen mostrando). */

import { db, storage } from './firebase-config.js';
import { ref, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as refArchivo, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { bloquesDe, urlSegura, ENCABEZADO } from './email-plantilla.js';

const NOMBRES = { encabezado: 'Encabezado', texto: 'Texto', boton: 'Botón', imagen: 'Imagen', separador: 'Separador' };
const COLORES = ['#07296b', '#184696', '#009fe3', '#1c2740', '#17663a', '#c0392b', '#f5a623', '#ffffff'];
const NUEVOS = {
  encabezado: () => ({ ...ENCABEZADO }),
  texto: () => ({ tipo: 'texto', texto: '', tamano: 'normal', color: '#1c2740', alineacion: 'izquierda' }),
  boton: () => ({ tipo: 'boton', texto: 'Quiero saber más', enlace: '', fondo: '#184696', color: '#ffffff', tamano: 'mediano', completo: false, alineacion: 'centro', borde: 'suave' }),
  imagen: () => ({ tipo: 'imagen', imagen: '', alt: '', enlace: '', ancho: 100 }),
  separador: () => ({ tipo: 'separador', estilo: 'linea', alto: 20 })
};
const MAX_BLOQUES = 30;

// Lo que se guarda además de los bloques, para las listas y para versiones anteriores.
export function resumenDe(bloques) {
  const boton = bloques.find((b) => b.tipo === 'boton' && b.texto && b.enlace);
  return {
    cuerpo: bloques.filter((b) => b.tipo === 'texto').map((b) => String(b.texto || '').trim()).filter(Boolean).join('\n\n').slice(0, 20000),
    titulo: '',
    botonTexto: boton ? boton.texto : '',
    botonUrl: boton ? boton.enlace : ''
  };
}

// Achica una imagen a máximo 1200 px de ancho y la comprime (los GIF se dejan como están).
async function preparar(archivo) {
  if (!/^image\/(jpeg|png|gif|webp)$/.test(archivo.type)) throw new Error('Sube una imagen JPG, PNG, GIF o WEBP.');
  if (archivo.type === 'image/gif') {
    if (archivo.size > 1.5 * 1024 * 1024) throw new Error('El GIF pesa demasiado (máximo 1,5 MB).');
    return { blob: archivo, ext: 'gif' };
  }
  const img = await createImageBitmap(archivo);
  const escala = Math.min(1, 1200 / img.width);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  const g = lienzo.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, lienzo.width, lienzo.height);
  g.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.82));
  if (!blob || blob.size > 2 * 1024 * 1024) throw new Error('La imagen sigue pesando demasiado. Prueba con otra más pequeña.');
  return { blob, ext: 'jpg' };
}

export function crearEditor(h, alCambiarBloques) {
  const { esc, boton, decir } = h;
  let bloques = [];
  let id = null;             // correo cargado
  let abierto = -1;          // bloque con las opciones a la vista
  let arrastre = null;       // { tipo } (nuevo) o { desde } (mover)

  const copia = (x) => JSON.parse(JSON.stringify(x));

  function abrir(correoId, correo, config) {
    if (correoId !== id) abierto = -1;
    id = correoId;
    bloques = copia(bloquesDe(correo, config));
  }

  const select = (i, prop, opciones, valorActual) => `<select data-b="${i}" data-p="${prop}">${opciones.map(([v, n]) => `<option value="${v}"${String(v) === String(valorActual) ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  const campo = (etiqueta, control, ayuda) => `<div class="field"><label>${etiqueta}</label>${control}${ayuda ? `<small class="em-ayuda">${ayuda}</small>` : ''}</div>`;
  const texto = (i, prop, v, extra = '') => `<input type="text" data-b="${i}" data-p="${prop}" value="${esc(v || '')}" ${extra}>`;
  const color = (i, prop, v) => `<div class="em-colores">${COLORES.map((c) => `<button type="button" class="em-color${c.toLowerCase() === String(v).toLowerCase() ? ' is-active' : ''}" style="background:${c}" data-act="bloque-color" data-b="${i}" data-p="${prop}" data-v="${c}" aria-label="Color ${c}"></button>`).join('')}<input type="color" data-b="${i}" data-p="${prop}" value="${/^#[0-9a-f]{6}$/i.test(v) ? v : '#184696'}" aria-label="Otro color"></div>`;
  const alineacion = (i, v) => select(i, 'alineacion', [['izquierda', 'Izquierda'], ['centro', 'Centro'], ['derecha', 'Derecha']], v);
  const subir = (i, b) => `${b.imagen ? `<img class="em-mini" src="${esc(b.imagen)}" alt="">` : ''}
    <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" data-b="${i}" data-subir="1" aria-label="Subir imagen">`;

  function opciones(b, i) {
    if (b.tipo === 'texto') {
      return `${campo('Texto', `<textarea data-b="${i}" data-p="texto" rows="7" maxlength="10000">${esc(b.texto || '')}</textarea>`, `Campos: {nombre}, {apellido}, {telefono}${h.lista(h.datos().campos).map(([c]) => `, {${esc(c)}}`).join('')}. Enlace: [texto](https://…).`)}
        <div class="em-acciones">${boton('bloque-negrita', '<strong>N</strong> Negrita', 'btn--ghost', `data-b="${i}"`)}${boton('bloque-enlace', '🔗 Enlace', 'btn--ghost', `data-b="${i}"`)}</div>
        <div class="field-grid">${campo('Tamaño', select(i, 'tamano', [['titulo', 'Título'], ['subtitulo', 'Subtítulo'], ['normal', 'Normal'], ['pequeno', 'Pequeño']], b.tamano))}${campo('Alineación', alineacion(i, b.alineacion))}</div>
        ${campo('Color del texto', color(i, 'color', b.color))}`;
    }
    if (b.tipo === 'boton') {
      return `<div class="field-grid">${campo('Texto del botón', texto(i, 'texto', b.texto, 'maxlength="60"'))}${campo('Enlace', texto(i, 'enlace', b.enlace, 'maxlength="500" placeholder="https://"'))}
        ${campo('Tamaño', select(i, 'tamano', [['pequeno', 'Pequeño'], ['mediano', 'Mediano'], ['grande', 'Grande']], b.tamano))}${campo('Alineación', alineacion(i, b.alineacion))}
        ${campo('Bordes', select(i, 'borde', [['recto', 'Rectos'], ['suave', 'Suaves'], ['pildora', 'Redondos']], b.borde))}</div>
        <label class="em-casilla"><input type="checkbox" data-b="${i}" data-p="completo"${b.completo ? ' checked' : ''}> Ancho completo</label>
        ${campo('Color del botón', color(i, 'fondo', b.fondo))}${campo('Color de la letra', color(i, 'color', b.color))}`;
    }
    if (b.tipo === 'encabezado') {
      const comun = b.modo === 'imagen'
        ? `${campo('Imagen', subir(i, b), 'Ideal: 1200 × 400 píxeles. Se achica y comprime sola.')}${campo('Descripción (si no carga)', texto(i, 'alt', b.alt, 'maxlength="150"'))}${campo('Enlace al tocarla (opcional)', texto(i, 'enlace', b.enlace, 'maxlength="500" placeholder="https://"'))}`
        : `<div class="field-grid">${campo('Texto', texto(i, 'texto', b.texto, 'maxlength="60"'))}${campo('Alineación', alineacion(i, b.alineacion))}</div>${campo('Color de fondo', color(i, 'fondo', b.fondo))}${campo('Color de la letra', color(i, 'color', b.color))}`;
      return `${campo('Tipo', select(i, 'modo', [['color', 'Franja de color con texto'], ['imagen', 'Imagen']], b.modo))}${comun}
        <div class="em-acciones">${boton('bloque-predeterminado', 'Usar este encabezado en los correos nuevos', 'btn--ghost', `data-b="${i}"`)}</div>`;
    }
    if (b.tipo === 'imagen') {
      return `${campo('Imagen', subir(i, b), 'Se achica y comprime sola.')}${campo('Descripción (si no carga)', texto(i, 'alt', b.alt, 'maxlength="150"'))}
        <div class="field-grid">${campo('Ancho', select(i, 'ancho', [[100, 'Completo'], [75, '3/4'], [50, 'Mitad']], b.ancho))}${campo('Enlace al tocarla (opcional)', texto(i, 'enlace', b.enlace, 'maxlength="500" placeholder="https://"'))}</div>`;
    }
    return `<div class="field-grid">${campo('Tipo', select(i, 'estilo', [['linea', 'Línea'], ['espacio', 'Espacio en blanco']], b.estilo))}${campo('Alto', select(i, 'alto', [[10, 'Chico'], [20, 'Medio'], [40, 'Grande']], b.alto))}</div>`;
  }

  const extracto = (b) => {
    if (b.tipo === 'texto' || b.tipo === 'boton') return String(b.texto || '').replace(/\s+/g, ' ').slice(0, 60) || 'Vacío';
    if (b.tipo === 'encabezado') return b.modo === 'imagen' ? (b.alt || (b.imagen ? 'Imagen' : 'Sin imagen todavía')) : b.texto || 'Vacío';
    if (b.tipo === 'imagen') return b.alt || (b.imagen ? 'Imagen' : 'Sin imagen todavía');
    return b.estilo === 'espacio' ? 'Espacio' : 'Línea';
  };

  function tarjeta(b, i) {
    const si = i === abierto;
    const icono = (act, simbolo, nombre, extra = '') => `<button type="button" class="em-bloque__btn" data-act="${act}" data-b="${i}" aria-label="${nombre}" title="${nombre}" ${extra}>${simbolo}</button>`;
    return `<div class="em-bloque${si ? ' is-abierto' : ''}" data-i="${i}">
      <div class="em-bloque__cab" draggable="true" data-mover="${i}">
        <span class="em-bloque__asa" aria-hidden="true">⠿</span>
        <button type="button" class="em-bloque__nombre" data-act="bloque-abrir" data-b="${i}" aria-expanded="${si}"><strong>${NOMBRES[b.tipo] || b.tipo}</strong><span id="em-extracto-${i}">${esc(extracto(b))}</span></button>
        ${icono('bloque-subir', '↑', 'Subir', i ? '' : 'disabled')}${icono('bloque-bajar', '↓', 'Bajar', i < bloques.length - 1 ? '' : 'disabled')}${icono('bloque-duplicar', '⧉', 'Duplicar')}${icono('bloque-quitar', '✕', 'Eliminar')}
      </div>
      ${si ? `<div class="em-bloque__cuerpo">${opciones(b, i)}</div>` : ''}
    </div>`;
  }

  const lienzo = () => `${bloques.map(tarjeta).join('') || '<p class="em-vacio">Correo vacío. Agrega o arrastra un bloque.</p>'}`;

  const html = () => `<div class="em-paleta" aria-label="Agregar bloques">${Object.entries(NOMBRES).map(([k, n]) => `<button type="button" draggable="true" data-nuevo="${k}" data-act="bloque-nuevo" data-id="${k}">+ ${n}</button>`).join('')}</div>
    <p class="em-ayuda em-solo-pc">Arrastra un bloque a su lugar, o haz clic para agregarlo al final.</p>
    <div id="em-bloques">${lienzo()}</div>`;

  const repintar = () => { const el = h.$('#em-bloques'); if (el) el.innerHTML = lienzo(); };
  const cambio = (conLista) => { h.ensuciar(); if (conLista) repintar(); alCambiarBloques(); };

  function insertar(tipo, en) {
    if (bloques.length >= MAX_BLOQUES) return decir(`Máximo ${MAX_BLOQUES} bloques.`, 'error');
    const i = en === undefined ? bloques.length : en;
    bloques.splice(i, 0, NUEVOS[tipo]());
    abierto = i;
    cambio(true);
  }
  function mover(desde, hasta) {
    if (hasta < 0 || hasta > bloques.length - 1 || desde === hasta) return;
    const [b] = bloques.splice(desde, 1);
    bloques.splice(hasta, 0, b);
    abierto = abierto === desde ? hasta : -1;
    cambio(true);
  }

  // Envuelve lo seleccionado en el texto del bloque (negrita o enlace).
  function envolver(i, antes, despues, porDefecto) {
    const t = h.$(`textarea[data-b="${i}"]`);
    if (!t) return;
    const [a, z] = [t.selectionStart, t.selectionEnd];
    const elegido = t.value.slice(a, z) || porDefecto;
    t.value = `${t.value.slice(0, a)}${antes}${elegido}${despues}${t.value.slice(z)}`;
    bloques[i].texto = t.value;
    t.focus();
    t.setSelectionRange(a + antes.length, a + antes.length + elegido.length);
    cambio(false);
  }

  const indice = (b) => Number(b.dataset.b);

  const acciones = {
    'bloque-nuevo': (b) => insertar(b.dataset.id),
    'bloque-abrir': (b) => { abierto = abierto === indice(b) ? -1 : indice(b); repintar(); },
    'bloque-subir': (b) => mover(indice(b), indice(b) - 1),
    'bloque-bajar': (b) => mover(indice(b), indice(b) + 1),
    'bloque-duplicar': (b) => {
      if (bloques.length >= MAX_BLOQUES) return;
      const i = indice(b);
      bloques.splice(i + 1, 0, copia(bloques[i]));
      abierto = i + 1;
      cambio(true);
    },
    'bloque-quitar': (b) => { bloques.splice(indice(b), 1); abierto = -1; cambio(true); },
    'bloque-color': (b) => { bloques[indice(b)][b.dataset.p] = b.dataset.v; cambio(true); },
    'bloque-negrita': (b) => envolver(indice(b), '**', '**', 'texto en negrita'),
    'bloque-enlace': (b) => {
      const url = urlSegura(window.prompt('Dirección del enlace (https://…)', 'https://') || '');
      if (!url) return decir('Escribe una dirección que empiece con https://', 'error');
      envolver(indice(b), '[', `](${url})`, 'ver aquí');
    },
    async 'bloque-predeterminado'(b) {
      const { tipo, ...encabezado } = bloques[indice(b)];
      if (encabezado.modo === 'imagen' && !encabezado.imagen) return decir('Primero sube la imagen.', 'error');
      await update(ref(db, 'emailMarketing/config'), { encabezado });
      decir('Listo: los correos nuevos empezarán con este encabezado.', 'ok');
    }
  };

  // Devuelven true si el cambio era de un bloque.
  function alEscribir(el) {
    if (el.dataset.b === undefined || !el.dataset.p) return false;
    const b = bloques[indice(el)];
    if (!b) return true;
    b[el.dataset.p] = el.type === 'checkbox' ? el.checked : el.dataset.p === 'ancho' || el.dataset.p === 'alto' ? Number(el.value) : el.value;
    const ex = h.$(`#em-extracto-${indice(el)}`);
    if (ex) ex.textContent = extracto(b);
    cambio(false);
    return true;
  }

  function alCambiar(el) {
    if (el.dataset.subir) {
      const i = indice(el);
      const destino = bloques[i];
      const archivo = el.files && el.files[0];
      if (!archivo || !destino) return true;
      el.disabled = true;
      decir('Subiendo la imagen…');
      (async () => {
        const { blob, ext } = await preparar(archivo);
        const nombre = `email-imagenes/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const donde = refArchivo(storage, nombre);
        await uploadBytes(donde, blob, { contentType: blob.type, cacheControl: 'public,max-age=31536000' });
        destino.imagen = await getDownloadURL(donde);
        if (!bloques.includes(destino)) return;
        cambio(true);
        decir(`Imagen lista (${Math.max(1, Math.round(blob.size / 1024))} KB).`, 'ok');
      })().catch((err) => {
        el.disabled = false;
        decir(/unauthorized|permission/i.test(err.message) ? 'No tienes permiso para subir imágenes (o faltan publicar las reglas de archivos).' : err.message, 'error');
      });
      return true;
    }
    if (el.dataset.b === undefined || !el.dataset.p) return false;
    alEscribir(el);
    if (el.dataset.p === 'modo' || el.type === 'color') repintar();   // cambian las opciones visibles
    return true;
  }

  /* ---- Arrastrar (computador) ---- */
  function limpiarMarcas() { if (h.caja()) h.caja().querySelectorAll('.em-antes, .em-despues').forEach((x) => x.classList.remove('em-antes', 'em-despues')); }

  function destinoDe(e) {
    const t = e.target.closest && e.target.closest('.em-bloque');
    if (!t) return { t: null, en: bloques.length };
    const r = t.getBoundingClientRect();
    const despues = e.clientY > r.top + r.height / 2;
    return { t, despues, en: Number(t.dataset.i) + (despues ? 1 : 0) };
  }

  function conectar(raiz) {
    raiz.addEventListener('dragstart', (e) => {
      const nuevo = e.target.closest && e.target.closest('[data-nuevo]');
      const mov = e.target.closest && e.target.closest('[data-mover]');
      if (!nuevo && !mov) return;
      arrastre = nuevo ? { tipo: nuevo.dataset.nuevo } : { desde: Number(mov.dataset.mover) };
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', 'bloque');
    });
    raiz.addEventListener('dragover', (e) => {
      if (!arrastre || !e.target.closest('#em-bloques')) return;
      e.preventDefault();
      limpiarMarcas();
      const d = destinoDe(e);
      if (d.t) d.t.classList.add(d.despues ? 'em-despues' : 'em-antes');
    });
    raiz.addEventListener('drop', (e) => {
      if (!arrastre || !e.target.closest('#em-bloques')) return;
      e.preventDefault();
      const { en } = destinoDe(e);
      const a = arrastre;
      arrastre = null;
      limpiarMarcas();
      if (a.tipo) insertar(a.tipo, en);
      else mover(a.desde, en > a.desde ? en - 1 : en);
    });
    raiz.addEventListener('dragend', () => { arrastre = null; limpiarMarcas(); });
  }

  return { abrir, html, conectar, acciones, alEscribir, alCambiar, bloques: () => copia(bloques), olvidar() { id = null; abierto = -1; } };
}
