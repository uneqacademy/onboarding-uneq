/* ============================================================
   web-creador.js — Pestaña «Creación de WEB» del Laboratorio UNEQ (creación libre)
   ============================================================
   Arriba se elige cómo crear (Full IA o con plantilla); abajo queda la vista previa, donde se cambian los textos haciendo
   clic. El dibujo es el mismo del sitio público (web-publica/render.js).
   Datos: webStudio/paginas y webStudio/plantillas (equipo del Laboratorio); webVistas/{clave} (borrador para «Ver en el
   navegador») y webPublicas/{dirección} (lo publicado). La IA entra por `laboratorioEstrategia` con etapa «web». */

import { db, storage, app } from './firebase-config.js';
import { ref, get, set, push, update, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as refArchivo, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { escaparHtml } from './util-html.js';
import { ESTRATEGIAS_WEB } from './web-paginas.js';
import { pintarPagina, enlaceSeguro, tieneFormulario,leerVideo, colorValido, TIPOS_SECCION, TEMA_BASE, ESTILOS, LEGALES, MEDIDAS, CAMPOS_FORMULARIO, camposDe, FUENTES_CSS } from '../web-publica/render.js';
import { aMarcas, quitarMarcas, alineacionDe, conAlineacion } from '../web-publica/formato.js';
import { htmlBarraFormato, conectarBarraFormato } from './web-barra-formato.js';
import { iniciarFicha, nuevaFicha } from './web-ficha.js';
import { NOMBRE_PLANTILLA } from './web-webinar.js';

const esc = escaparHtml;
const SITIO = 'https://web.somosuneq.com';
const pedirIA = (datos) => httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 185000 })({ etapa: 'web', ...datos });

const TIPOS_PAGINA = ESTRATEGIAS_WEB.flatMap((e) => e.paginas.map((p) => ({ id: p.id, nombre: `${e.id.toUpperCase()} · ${p.nombre}` })));
const nombreTipo = (id) => (TIPOS_PAGINA.find((t) => t.id === id) || {}).nombre || 'Página libre';

// Campos que se pueden cambiar en «Ajustes» de cada sección (además de hacer clic en los textos).
const CAMPOS = {
  portada: ['sobretitulo', 'titulo', 'texto', 'boton', 'enlace', 'imagen', 'imagenModo'], video: ['titulo', 'video', 'texto', 'boton', 'enlace', 'imagen', 'imagenModo'],
  barra: ['fecha', 'aviso', 'termina'], logos: ['texto'], perfil: ['titulo', 'insignias', 'texto', 'imagen', 'imagenModo'], testimonios: ['titulo'],
  formulario: ['titulo', 'texto', 'boton', 'nota', 'lugar', 'estilo'], lista: ['titulo', 'texto', 'estilo', 'imagen', 'imagenModo'], texto: ['titulo', 'texto', 'imagen', 'imagenModo'],
  agenda: ['titulo', 'texto', 'imagen', 'imagenModo'], clases: ['titulo', 'texto', 'imagen', 'imagenModo'], precio: ['titulo', 'precio', 'texto', 'boton', 'enlace', 'imagen', 'imagenModo'],
  preguntas: ['titulo', 'imagen', 'imagenModo'], llamado: ['titulo', 'texto', 'boton', 'enlace', 'imagen', 'imagenModo'], pie: ['texto']
};
const CAMPOS_ITEM = { lista: ['imagen', 'icono', 'titulo', 'texto', 'puntos'], logos: ['imagen', 'titulo'], testimonios: ['imagen', 'nombre', 'estrellas', 'titulo', 'texto'], agenda: ['cuando', 'titulo', 'texto'], clases: ['cuando', 'titulo', 'video', 'texto'], precio: ['titulo'], preguntas: ['titulo', 'texto'] };
const ETIQUETAS = {
  sobretitulo: 'Línea sobre el título', titulo: 'Título', texto: 'Texto', boton: 'Texto del botón', enlace: 'Enlace del botón (https://…, /otra-pagina o #formulario)',
  imagen: 'Imagen', imagenModo: 'Cómo va la imagen', video: 'Video (código de VTurb o enlace de YouTube o Vimeo)', nota: 'Nota bajo el botón', estilo: 'Forma', precio: 'Precio', cuando: 'Cuándo', icono: 'Icono (un emoji)',
  fecha: 'Fecha y hora (como se lee)', aviso: 'Aviso destacado', termina: 'La cuenta regresiva termina', insignias: 'Credenciales (una por línea)',
  puntos: 'Puntos con ✓ (uno por línea)', nombre: 'Nombre de la persona', estrellas: 'Estrellas que puso (4 o 5; vacío = sin estrellas)', lugar: 'Dónde va el formulario'
};
const LARGOS = ['texto', 'video', 'puntos', 'insignias', 'nota'];
// Listas desplegables según el campo y la sección
const OPCIONES = {
  estilo: (tipo) => (tipo === 'formulario' ? [['', 'En un cuadro'], ['linea', 'En una línea']] : [['tarjetas', 'Cajas'], ['puntos', 'Lista con ✓'], ['pasos', 'Pasos numerados']]),
  lugar: () => [['', 'En su propia sección'], ['portada', 'Dentro de la portada, junto al titular']]
};
// datetime-local trabaja en la hora del computador; la página guarda el instante exacto
const aHoraLocal = (iso) => { const d = new Date(iso || ''); return isNaN(d) ? '' : new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const COLORES = [['fondo', 'Fondo'], ['texto', 'Texto'], ['acento', 'Botones'], ['acento2', 'Segundo color'], ['acentoTexto', 'Texto del botón'], ['tarjeta', 'Cajas']];

let raiz = null;          // contenedor de la pestaña
let doc = null;           // lo abierto abajo: {clase:'pagina'|'plantilla', id, nombre, slug, tipo, pagina, publicada, vistaClave, origen}
let sucio = false;
let ocupado = false;
let paginas = {};
let plantillas = {};
let listas = {};
let modo = 'ia';          // «ia» o «plantilla»
let ancho = 'telefono';
let seccionAbierta = null;
let fondoAbierto = null;  // sección cuyo panel de fondo está a la vista
const activos = { ia: [], cambio: [] };   // imágenes subidas para la IA, cada una con su instrucción: {url, uso}
const MAX_ACTIVOS = 6;
let relleno = null;       // plantilla que se está rellenando: {nombre, tipo, pagina, nombrePagina, textos:{ruta: valor}, estilo, instrucciones}

const q = (sel) => raiz.querySelector(sel);
const claveNueva = (n, abc) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => abc[b % abc.length]).join('');
const aDireccion = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const copia = (o) => JSON.parse(JSON.stringify(o));
const leerPagina = (texto) => { try { const p = JSON.parse(texto); return p && Array.isArray(p.secciones) ? p : null; } catch (err) { return null; } };
const opcionesTipo = (elegido) => `<option value="">Página libre</option>${TIPOS_PAGINA.map((t) => `<option value="${t.id}"${t.id === elegido ? ' selected' : ''}>${esc(t.nombre)}</option>`).join('')}`;

function decir(texto, clase = '') {
  const e = q('[data-aviso]');
  if (!e) return;
  e.textContent = texto;
  e.className = `wc-aviso${clase ? ` wc-aviso--${clase}` : ''}`;
}

const errorDe = (err) => (err && err.message && !/^(internal|INTERNAL)$/.test(err.message) ? err.message : 'Algo falló. Intenta de nuevo.');

// Una tarea a la vez, con los botones apagados y el motivo si falla.
async function hacer(mensaje, tarea) {
  if (ocupado) return;
  ocupado = true;
  raiz.classList.add('wc-ocupado');
  decir(mensaje, 'espera');
  try { await tarea(); }
  catch (err) { console.error('Creación de WEB:', err); decir(errorDe(err), 'error'); }
  ocupado = false;
  raiz.classList.remove('wc-ocupado');
}

const puedeDescartar = () => !sucio || window.confirm('Hay cambios sin guardar abajo. ¿Descartarlos?');

const opcionesEstilo = (elegido) => [...Object.entries(ESTILOS).map(([id, e]) => [id, e.nombre]), ['auto', 'Que lo decida la IA según mis instrucciones']]
  .map(([id, n]) => `<option value="${id}"${id === elegido ? ' selected' : ''}>${esc(n)}</option>`).join('');

// Si se eligió un estilo, se aplica tal cual: no queda a criterio de la IA.
const conEstilo = (pagina, estilo) => {
  if (!ESTILOS[estilo]) return pagina;
  const logoUrl = (pagina.tema || {}).logoUrl;   // el logo que se subió no se pierde al cambiar de estilo
  return { ...pagina, tema: { ...ESTILOS[estilo].tema, ...(logoUrl ? { logoUrl } : {}) } };
};

// Lo que la IA avisa que no pudo hacer.
const conAvisos = (texto, avisos) => (avisos && avisos.length ? `${texto} Ojo, esto no se pudo hacer: ${avisos.join(' · ')}` : texto);

/* ---------------- Datos ---------------- */

async function cargar() {
  const [a, b, c] = await Promise.all([get(ref(db, 'webStudio/paginas')), get(ref(db, 'webStudio/plantillas')), get(ref(db, 'emailMarketing/listas'))]);
  paginas = a.val() || {};
  plantillas = b.val() || {};
  listas = c.val() || {};
}

function abrirDoc(nuevo, pendiente) {
  if (relleno) { relleno = null; pintarRelleno(); }
  doc = nuevo;
  activos.cambio = [];
  sucio = !!pendiente;
  seccionAbierta = null;
  fondoAbierto = null;
  pintarEditor();
  q('[data-editor]').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const docDePagina = (id) => {
  const p = paginas[id];
  const pagina = p && leerPagina(p.contenido);
  return pagina && { clase: 'pagina', id, nombre: p.nombre || '', slug: p.slug || '', tipo: p.tipo || '', pagina, publicada: p.publicada || '', vistaClave: p.vistaClave || '' };
};

function paginaNueva(pagina, nombre, tipo) {
  return { clase: 'pagina', id: push(ref(db, 'webStudio/paginas')).key, nombre, slug: aDireccion(nombre), tipo, pagina, publicada: '', vistaClave: '' };
}

async function guardar() {
  const contenido = JSON.stringify(doc.pagina);
  if (contenido.length > 200000) throw new Error('La página es demasiado larga. Quita alguna sección.');
  const nombre = doc.nombre.trim() || (doc.clase === 'pagina' ? 'Página sin nombre' : 'Plantilla sin nombre');
  const datos = doc.clase === 'pagina'
    ? { nombre, slug: doc.slug, tipo: doc.tipo, contenido, publicada: doc.publicada, vistaClave: doc.vistaClave, actualizadaEn: Date.now() }
    : { nombre, tipo: doc.tipo, contenido, origen: doc.origen || '', vistaClave: doc.vistaClave || '', actualizadaEn: Date.now() };
  const donde = doc.clase === 'pagina' ? 'paginas' : 'plantillas';
  await set(ref(db, `webStudio/${donde}/${doc.id}`), datos);
  (doc.clase === 'pagina' ? paginas : plantillas)[doc.id] = datos;
  doc.nombre = nombre;
  sucio = false;
  pintarPlantillas();
  pintarMisPaginas();
}

/* ---------------- Crear ---------------- */

async function crearConIA() {
  const instrucciones = q('[data-ia-instrucciones]').value.trim();
  const tipo = q('[data-ia-tipo]').value;
  const nombre = q('[data-ia-nombre]').value.trim();
  const estilo = q('[data-ia-estilo]').value;
  if (!nombre) return decir('Ponle un nombre a la página.', 'error');
  if (instrucciones.length < 15) return decir('Cuéntale a la IA qué quieres en la página (al menos una frase).', 'error');
  if (!puedeDescartar()) return;
  await hacer('La IA está armando tu página. Puede tardar hasta un minuto…', async () => {
    const { data } = await pedirIA({ accion: 'crear', tipo, instrucciones, estilo, activos: activos.ia });
    abrirDoc(paginaNueva(conEstilo(data.pagina, estilo), nombre, tipo), true);
    decir(conAvisos('Lista. Revísala abajo: haz clic en cualquier texto para cambiarlo.', data.avisos), 'ok');
  });
}

async function crearPlantilla() {
  const nombre = q('[data-pl-nombre]').value.trim();
  const tipo = q('[data-pl-tipo]').value;
  const porUrl = q('[data-pl-origen]:checked').value === 'url';
  const url = q('[data-pl-url]').value.trim();
  const instrucciones = q('[data-pl-instrucciones]').value.trim();
  if (!nombre) return decir('Ponle un nombre a la plantilla.', 'error');
  if (porUrl && !/^https?:\/\/\S+\.\S+/i.test(url)) return decir('Pega la dirección completa, empezando por https://', 'error');
  if (!porUrl && instrucciones.length < 15) return decir('Describe la plantilla (al menos una frase).', 'error');
  if (!puedeDescartar()) return;
  await hacer(porUrl ? 'Leyendo esa página y armando la plantilla. Puede tardar hasta un minuto…' : 'Armando la plantilla. Puede tardar hasta un minuto…', async () => {
    const { data } = await pedirIA({ ...(porUrl ? { accion: 'url', url } : { accion: 'crear', plantilla: true }), tipo, instrucciones });
    abrirDoc({ clase: 'plantilla', id: push(ref(db, 'webStudio/plantillas')).key, nombre, tipo, pagina: conEstilo(data.pagina, 'laboratorio'), origen: porUrl ? url.slice(0, 300) : '' }, true);
    await guardar();   // queda guardada para el próximo uso
    decir(conAvisos('Plantilla guardada. Revísala abajo; si cambias algo, pulsa «Guardar plantilla».', data.avisos), 'ok');
  });
}

/* ---------------- Rellenar una plantilla ---------------- */

// Casillas de lo que pide el formulario (`marca` es el atributo con el que se reconocen)
const htmlCamposForm = (s, marca) => `<div class="wc-campo"><span>El formulario pide</span><div class="wc-radios">${CAMPOS_FORMULARIO.map(([id, n]) =>
  `<label><input type="checkbox" ${marca} value="${id}"${camposDe(s).includes(id) ? ' checked' : ''}${id === 'correo' ? ' disabled' : ''}> ${n}${id === 'correo' ? ' (siempre)' : ''}</label>`).join('')}</div></div>`;
const marcarCampo = (s, e) => { s.campos = camposDe({ campos: e.checked ? [...camposDe(s), e.value] : camposDe(s).filter((c) => c !== e.value) }); };

// Dónde puede ir la imagen según la sección
const MODOS = {
  portada: [['arriba', 'De encabezado, arriba'], ['fondo', 'De fondo de la portada'], ['abajo', 'Debajo del texto']],
  otras: [['abajo', 'Debajo del texto'], ['izquierda', 'A la izquierda del texto'], ['derecha', 'A la derecha del texto']]
};
const modosDe = (tipo) => (tipo === 'portada' ? MODOS.portada : MODOS.otras);
const SIN_IMAGEN = ['formulario', 'pie', 'barra'];
const elegido = (s, donde) => (donde === 's' ? s : s.items[Number(donde)]);
const NOMBRES = { sobretitulo: 'Línea sobre el título', titulo: 'Título', texto: 'Texto', boton: 'Texto del botón', precio: 'Precio', nota: 'Nota bajo el botón', cuando: 'Cuándo' };

function usarPlantilla(id) {
  const p = plantillas[id];
  const pagina = p && leerPagina(p.contenido);
  if (!pagina || !puedeDescartar()) return;
  delete pagina.formulario;   // cada página elige su propia lista
  if (pagina.tema) delete pagina.tema.logoUrl;
  // Una plantilla sin huecos marcados (las primeras) ofrece imagen en la portada y en las secciones de texto
  const marcada = pagina.secciones.some((s) => s.pideImagen);
  pagina.secciones.forEach((s) => {
    if (!marcada && ['portada', 'texto'].includes(s.tipo)) s.pideImagen = true;
    if (s.imagen) s.pideImagen = true;
    if (s.pideImagen && !s.imagenModo) s.imagenModo = s.tipo === 'portada' && !s.imagen ? 'arriba' : 'abajo';
  });
  doc = null;
  sucio = false;
  pintarEditor();
  relleno = { nombre: p.nombre, tipo: p.tipo || '', pagina, nombrePagina: '', textos: {}, logo: '', estilo: 'laboratorio', instrucciones: '' };
  pintarRelleno();
  decir('');
  q('[data-rellenar]').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function campoRelleno(ruta, nombre, ejemplo, largo) {
  const valor = esc(relleno.textos[ruta] || '');
  return `<label class="wc-campo"><span>${nombre}</span>${largo
    ? `<textarea rows="3" maxlength="4000" data-rtexto="${ruta}" placeholder="${esc(quitarMarcas(ejemplo))}">${valor}</textarea>`
    : `<input type="text" maxlength="500" data-rtexto="${ruta}" value="${valor}" placeholder="${esc(quitarMarcas(ejemplo))}">`}</label>`;
}

function campoImagen(donde, nombre, url, medida) {
  return `<div class="wc-campo"><span>${nombre} <small>· ${medida}</small></span>
    <div class="wc-activo">${url ? `<img src="${esc(url)}" alt="">` : ''}
      <label class="btn btn--ghost wc-subir">${url ? 'Cambiar' : '🖼️ Subir'}<input type="file" accept="image/jpeg,image/png" class="hidden" data-rimagen="${donde}"></label>
      ${url ? `<button type="button" class="btn btn--ghost" data-act="quitar-rimagen" data-id="${donde}">Quitar</button>` : ''}</div></div>`;
}

function htmlSeccionRelleno(s, i, hayFormulario) {
  const base = `secciones.${i}`;
  const soloImagen = s.tipo === 'texto' && s.pideImagen && !s.titulo && !s.texto;
  const campos = ['sobretitulo', 'titulo', 'precio', 'texto', 'boton', 'nota']
    .filter((c) => s[c] || (!soloImagen && ((c === 'titulo' && !['pie', 'barra', 'logos'].includes(s.tipo)) || (c === 'texto' && ['portada', 'texto', 'pie'].includes(s.tipo)))))
    .map((c) => campoRelleno(`${base}.${c}`, NOMBRES[c], s[c], c === 'texto'));
  if (s.boton && !hayFormulario) campos.push(campoRelleno(`${base}.enlace`, 'Enlace del botón', s.enlace || 'https://…'));
  if (s.tipo === 'video') campos.push(campoRelleno(`${base}.video`, 'Video (código de VTurb o enlace de YouTube o Vimeo) · horizontal 16:9', 'Pega aquí tu video', true));
  if (s.tipo === 'formulario') campos.push(htmlCamposForm(s, `data-rcampoform="${i}"`));
  if (s.pideImagen) {
    campos.push(`<label class="wc-campo"><span>Cómo va la imagen</span><select data-rmodo="${i}">${modosDe(s.tipo)
      .map(([v, n]) => `<option value="${v}"${s.imagenModo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`);
    campos.push(campoImagen(i, 'Imagen', s.imagen, MEDIDAS[s.imagenModo]));
  }
  const items = (s.items || []).map((x, j) => `<fieldset class="wc-item"><legend>Elemento ${j + 1}</legend>
    ${['nombre', 'cuando', 'titulo', 'texto', 'puntos'].filter((c) => x[c]).map((c) => campoRelleno(`${base}.items.${j}.${c}`, NOMBRES[c] || ETIQUETAS[c], x[c], c === 'texto' || c === 'puntos')).join('')}
    ${s.tipo === 'clases' ? campoRelleno(`${base}.items.${j}.video`, 'Video de la clase · 16:9', 'Pega aquí el video', true) : ''}</fieldset>`).join('');
  return `<fieldset class="wc-bloque"><legend>${i + 1}. ${esc(TIPOS_SECCION[s.tipo] || s.tipo)}</legend>${campos.join('')}${items}</fieldset>`;
}

function pintarRelleno() {
  const c = q('[data-rellenar]');
  if (!relleno) { c.innerHTML = ''; return; }
  const hayFormulario = tieneFormulario(relleno.pagina);
  c.innerHTML = `
    <div class="wc-caja">
      <div class="wc-cabeza"><h3>Usar plantilla: ${esc(relleno.nombre)}</h3><button type="button" class="btn btn--ghost" data-act="cerrar-relleno">Cancelar</button></div>
      <p class="wc-vacio">Completa lo que tengas. El texto que dejes vacío queda con el ejemplo en gris; la imagen que no subas, no se muestra.</p>
      <label class="wc-campo"><span>Nombre de la página</span><input type="text" maxlength="80" data-rnombre value="${esc(relleno.nombrePagina)}"></label>
      <label class="wc-campo"><span>Estilo visual</span><select data-restilo>${[...Object.entries(ESTILOS).map(([id, e]) => [id, e.nombre]), ['instrucciones', 'Definirlo con mis instrucciones']]
    .map(([id, n]) => `<option value="${id}"${relleno.estilo === id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="wc-campo${relleno.estilo === 'instrucciones' ? '' : ' hidden'}" data-rcampo-estilo><span>Cómo quieres el estilo</span><textarea rows="3" maxlength="1500" data-rinstrucciones placeholder="Ej.: fondo blanco, botones verdes, letra elegante">${esc(relleno.instrucciones)}</textarea></label>
      ${campoImagen('logo', 'Logo (opcional; si no subes uno va el de UNEQ)', relleno.logo, MEDIDAS.logo)}
      ${relleno.pagina.secciones.map((s, i) => htmlSeccionRelleno(s, i, hayFormulario)).join('')}
      <button type="button" class="btn btn--primary" data-act="crear-relleno">Crear página</button>
    </div>`;
}

async function subirRelleno(archivo, donde) {
  if (!esImagen(archivo)) return decir(NO_IMAGEN, 'error');
  await hacer('Subiendo la imagen…', async () => {
    const url = await subirArchivo(archivo);
    if (donde === 'logo') relleno.logo = url;
    else relleno.pagina.secciones[Number(donde)].imagen = url;
    pintarRelleno();
    decir('Imagen puesta.', 'ok');
  });
}

async function crearDesdePlantilla() {
  const nombre = relleno.nombrePagina.trim();
  if (!nombre) return decir('Ponle un nombre a la página.', 'error');
  const { estilo, instrucciones } = relleno;
  if (estilo === 'instrucciones' && instrucciones.trim().length < 5) return decir('Describe el estilo que quieres.', 'error');
  let pagina = copia(relleno.pagina);
  Object.entries(relleno.textos).forEach(([ruta, valor]) => {
    if (!valor.trim()) return;
    const partes = ruta.split('.');
    const ultimo = partes.pop();
    const objeto = partes.reduce((o, p) => (o ? o[p] : o), pagina);
    if (objeto) objeto[ultimo] = valor.trim();
  });
  pagina.secciones.forEach((s) => {
    if (!s.imagen) delete s.imagenModo;
    delete s.pideImagen;
  });
  await hacer(estilo === 'instrucciones' ? 'La IA está definiendo el estilo…' : 'Creando la página…', async () => {
    if (estilo === 'instrucciones') {
      // De la IA se toma solo el diseño: los textos, imágenes y secciones quedan tal como se llenaron.
      const { data } = await pedirIA({ accion: 'crear', tipo: relleno.tipo, base: pagina, instrucciones: `Cambia SOLO el diseño (tema: estilo, colores y letra), sin tocar textos ni secciones: ${instrucciones.trim()}` });
      pagina.tema = { ...(pagina.tema || {}), ...(data.pagina.tema || {}) };
    } else pagina = conEstilo(pagina, estilo);
    if (relleno.logo) pagina.tema = { ...(pagina.tema || {}), logoUrl: relleno.logo };
    const tipo = relleno.tipo;
    relleno = null;
    pintarRelleno();
    abrirDoc(paginaNueva(pagina, nombre, tipo), true);
    decir('Página lista. Revísala abajo y guárdala o publícala.', 'ok');
  });
}

async function pedirCambio() {
  const pedido = q('[data-cambio]').value.trim();
  if (pedido.length < 5 && !activos.cambio.length) return decir('Escribe qué cambio quieres.', 'error');
  await hacer('La IA está haciendo el cambio…', async () => {
    const { data } = await pedirIA({ accion: 'crear', tipo: doc.tipo, instrucciones: pedido || 'Agrega las imágenes subidas según su uso.', base: doc.pagina, plantilla: doc.clase === 'plantilla', activos: activos.cambio });
    activos.cambio = [];
    const anterior = doc.pagina;
    doc.pagina = data.pagina;
    if (anterior.formulario) doc.pagina.formulario = anterior.formulario;
    sucio = true;
    seccionAbierta = null;
    pintarEditor();
    decir(conAvisos('Cambio hecho. Si no te gusta, pulsa «Deshacer».', data.avisos), 'ok');
    const b = q('[data-act="deshacer"]');
    b.classList.remove('hidden');
    b.onclick = () => { doc.pagina = anterior; pintarEditor(); decir('Volvimos a la versión anterior.', 'ok'); };
  });
}

/* ---------------- Publicar ---------------- */

function revisarFaltantes() {
  const faltan = [];
  const texto = JSON.stringify(doc.pagina);
  if (/\[completar/i.test(texto)) faltan.push('Hay datos marcados como [completar …].');
  doc.pagina.secciones.forEach((s) => {
    if (s.tipo === 'video' && !leerVideo(s.video)) faltan.push('Hay una sección de video sin video.');
    if (s.boton && !enlaceSeguro(s.enlace) && !tieneFormulario(doc.pagina)) faltan.push(`El botón «${quitarMarcas(s.boton)}» no tiene enlace.`);
  });
  return [...new Set(faltan)];
}

async function verEnNavegador() {
  const ventana = window.open('', '_blank');   // se abre antes de guardar para que el navegador no la bloquee
  await hacer('Preparando la vista previa…', async () => {
    try {
      if (!doc.vistaClave) doc.vistaClave = claveNueva(32, '0123456789abcdef');
      await set(ref(db, `webVistas/${doc.vistaClave}`), { contenido: JSON.stringify(doc.pagina), en: Date.now() });
      await guardar();
    } catch (err) {
      if (ventana) ventana.close();
      throw err;
    }
    const url = `${SITIO}/?vista=${doc.vistaClave}`;
    if (ventana) { ventana.opener = null; ventana.location.replace(url); decir('Vista previa abierta en otra pestaña.', 'ok'); }
    else decir(`Tu navegador bloqueó la pestaña. Ábrela aquí: ${url}`, 'ok');
  });
}

// Cada página con registro tiene su propia conexión en Email Marketing, ya asignada.
async function conectarFormulario() {
  const f = doc.pagina.formulario || {};
  const datos = {
    nombre: `Web: ${doc.nombre}`.slice(0, 80), listaId: f.listaId, activo: true, listo: true,
    mapa: { nombre: 'nombre', apellido: 'apellido', correo: 'correo', whatsapp: 'telefono', pagina: 'ignorar' }
  };
  if (!f.clave) {
    f.clave = claveNueva(32, 'abcdefghijklmnopqrstuvwxyz0123456789');
    datos.creadoEn = Date.now();
  }
  await update(ref(db, `emailMarketing/formularios/${f.clave}`), datos);
  doc.pagina.formulario = f;
}

async function publicar() {
  const slug = aDireccion(doc.slug);
  if (!slug) return decir('Escribe la dirección de la página.', 'error');
  if (LEGALES.some((l) => l.slug === slug)) return decir(`La dirección «${slug}» es de las páginas legales. Usa otra.`, 'error');
  if (tieneFormulario(doc.pagina) && !((doc.pagina.formulario || {}).listaId && listas[doc.pagina.formulario.listaId])) {
    q('[data-ajustes-pagina]').open = true;
    return decir('Elige en «Ajustes de la página» a qué lista de Email Marketing entran los registros.', 'error');
  }
  const faltan = revisarFaltantes();
  const aviso = faltan.length ? `Antes de publicar, ojo:\n• ${faltan.join('\n• ')}\n\n` : '';
  if (!window.confirm(`${aviso}¿Publicar en ${SITIO}/${slug}? La podrá ver cualquier persona con el enlace.`)) return;
  await hacer('Publicando…', async () => {
    const actual = (await get(ref(db, `webPublicas/${slug}`))).val();
    if (actual && actual.paginaId !== doc.id) throw new Error(`La dirección «${slug}» ya la usa otra página. Cambia la dirección.`);
    if (tieneFormulario(doc.pagina)) await conectarFormulario();
    const anterior = doc.publicada;
    doc.slug = slug;
    await set(ref(db, `webPublicas/${slug}`), { contenido: JSON.stringify(doc.pagina), paginaId: doc.id, publicadaEn: Date.now() });
    if (anterior && anterior !== slug) await remove(ref(db, `webPublicas/${anterior}`));
    doc.publicada = slug;
    await guardar();
    pintarEditor();
    decir(`Publicada en ${SITIO}/${slug}`, 'ok');
  });
}

async function despublicar(id) {
  const p = paginas[id];
  if (!p || !p.publicada || !window.confirm(`¿Sacar de internet ${SITIO}/${p.publicada}? La página queda guardada como borrador.`)) return;
  await hacer('Sacando de internet…', async () => {
    await remove(ref(db, `webPublicas/${p.publicada}`));
    await update(ref(db, `webStudio/paginas/${id}`), { publicada: '' });
    p.publicada = '';
    if (doc && doc.id === id) { doc.publicada = ''; pintarEditor(); }
    pintarMisPaginas();
    decir('Ya no está publicada.', 'ok');
  });
}

async function eliminar(clase, id) {
  const cosa = (clase === 'pagina' ? paginas : plantillas)[id];
  if (!cosa) return;
  const extra = cosa.publicada ? ` También deja de verse en ${SITIO}/${cosa.publicada}.` : '';
  if (!window.confirm(`¿Eliminar «${cosa.nombre}»?${extra} No se puede deshacer.`)) return;
  await hacer('Eliminando…', async () => {
    if (cosa.publicada) await remove(ref(db, `webPublicas/${cosa.publicada}`));
    if (cosa.vistaClave) await remove(ref(db, `webVistas/${cosa.vistaClave}`));
    await remove(ref(db, `webStudio/${clase === 'pagina' ? 'paginas' : 'plantillas'}/${id}`));
    delete (clase === 'pagina' ? paginas : plantillas)[id];
    if (doc && doc.id === id) { doc = null; sucio = false; pintarEditor(); }
    pintarPlantillas();
    pintarMisPaginas();
    decir('Eliminada.', 'ok');
  });
}

/* ---------------- Imágenes ---------------- */

const esImagen = (a) => !!a && a.type.startsWith('image/') && a.size <= 10 * 1024 * 1024;
const NO_IMAGEN = 'Elige una imagen (JPG o PNG) de hasta 10 MB.';

// Achica la imagen, la sube y devuelve su dirección.
async function subirArchivo(archivo) {
  const url = URL.createObjectURL(archivo);
  let blob;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, 1600 / img.naturalWidth);
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const tipo = archivo.type === 'image/png' ? 'image/png' : 'image/jpeg';
    blob = await new Promise((ok) => lienzo.toBlob(ok, tipo, 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
  if (!blob || blob.size >= 2 * 1024 * 1024) throw new Error('La imagen sigue siendo muy pesada. Prueba con una JPG más pequeña.');
  // Misma carpeta (y regla) que las imágenes de los correos: no se reemplazan ni se borran.
  const donde = refArchivo(storage, `email-imagenes/web-${Date.now()}-${claveNueva(6, 'abcdefghijklmnopqrstuvwxyz')}.${blob.type === 'image/png' ? 'png' : 'jpg'}`);
  await uploadBytes(donde, blob, { contentType: blob.type, cacheControl: 'public,max-age=31536000' });
  return getDownloadURL(donde);
}

async function subirImagen(archivo, destino) {
  if (!esImagen(archivo)) return decir(NO_IMAGEN, 'error');
  await hacer('Subiendo la imagen…', async () => {
    destino.imagen = await subirArchivo(archivo);
    sucio = true;
    pintarAjustesSeccion();
    pintarVista();
    decir('Imagen puesta.', 'ok');
  });
}

async function subirActivos(archivos, grupo) {
  const lista = [...archivos].slice(0, MAX_ACTIVOS - activos[grupo].length);
  if (!lista.length) return decir(`Puedes subir hasta ${MAX_ACTIVOS} imágenes.`, 'error');
  if (!lista.every(esImagen)) return decir(NO_IMAGEN, 'error');
  await hacer('Subiendo las imágenes…', async () => {
    for (const archivo of lista) {
      activos[grupo].push({ url: await subirArchivo(archivo), uso: '' });
      pintarActivos(grupo);
    }
    decir('Listo. Escribe al lado de cada imagen cómo usarla.', 'ok');
  });
}

const htmlActivos = (grupo) => `<div class="wc-activos" data-activos="${grupo}"></div>`;

function pintarActivos(grupo) {
  const c = q(`[data-activos="${grupo}"]`);
  if (!c) return;
  c.innerHTML = `
    ${activos[grupo].map((a, i) => `
      <div class="wc-activo">
        <img src="${esc(a.url)}" alt="Imagen ${i + 1}">
        <input type="text" maxlength="200" data-uso="${grupo}:${i}" value="${esc(a.uso)}" placeholder="Cómo usarla: encabezado, fondo de portada, logo, foto del mentor…" aria-label="Cómo usar la imagen ${i + 1}">
        <button type="button" class="btn btn--ghost" data-act="quitar-activo" data-id="${grupo}:${i}" aria-label="Quitar la imagen ${i + 1}">✕</button>
      </div>`).join('')}
    ${activos[grupo].length < MAX_ACTIVOS ? `<label class="btn btn--ghost wc-subir">🖼️ Subir imagen<input type="file" accept="image/jpeg,image/png" multiple class="hidden" data-activo="${grupo}"></label>` : ''}`;
}

/* ---------------- Pantalla ---------------- */

function pintarBase() {
  raiz.innerHTML = `
    <div class="wc-origen" role="group" aria-label="De dónde parte la página">
      <button type="button" class="wc-opcion is-active" data-origen="libre"><strong>✍️ Creación libre</strong><span>Tú decides qué crear.</span></button>
      <button type="button" class="wc-opcion" data-origen="estrategia"><strong>🎯 En base a estrategia</strong><span>La Copy responde y Diseño genera la página.</span></button>
    </div>
    <div class="wc-caja hidden" data-origen-panel="estrategia"></div>
    <div class="wc-caja" data-origen-panel="libre">
      <div class="wc-pestanas" role="tablist">
        <button type="button" role="tab" data-modo="ia">✨ Full IA</button>
        <button type="button" role="tab" data-modo="plantilla">🧩 Con plantilla</button>
      </div>
      <div data-panel="ia">
        <label class="wc-campo"><span>Nombre de la página</span><input type="text" maxlength="80" data-ia-nombre placeholder="Ej.: Masterclass de enero"></label>
        <label class="wc-campo"><span>Tipo de página (aplica sus Skills de Configuración)</span><select data-ia-tipo>${opcionesTipo('')}</select></label>
        <label class="wc-campo"><span>Estilo visual</span><select data-ia-estilo>${opcionesEstilo('laboratorio')}</select></label>
        <label class="wc-campo"><span>Instrucciones</span><textarea rows="5" maxlength="4000" data-ia-instrucciones placeholder="Qué ofreces, a quién, fecha y hora, qué quieres que haga la persona, estilo y colores…"></textarea></label>
        <div class="wc-campo"><span>Imágenes (opcional)</span>${htmlActivos('ia')}</div>
        <button type="button" class="btn btn--primary" data-act="crear-ia">Crear página</button>
      </div>
      <div data-panel="plantilla">
        <p class="wc-vacio">La plantilla es el esqueleto. Al usarla te pide los textos, imágenes y videos, y ahí eliges el estilo.</p>
        <div data-plantillas></div>
        <details class="wc-nueva" data-nueva>
          <summary>➕ Crear nueva plantilla</summary>
          <label class="wc-campo"><span>Nombre de la plantilla</span><input type="text" maxlength="80" data-pl-nombre></label>
          <label class="wc-campo"><span>Tipo de página</span><select data-pl-tipo>${opcionesTipo('')}</select></label>
          <div class="wc-radios">
            <label><input type="radio" name="wc-origen" value="texto" data-pl-origen checked> Describiéndola</label>
            <label><input type="radio" name="wc-origen" value="url" data-pl-origen> Desde la URL de otra página</label>
          </div>
          <label class="wc-campo hidden" data-campo-url><span>URL de la página</span><input type="url" maxlength="500" data-pl-url placeholder="https://…">
            <small>Se toma su estructura. Los textos, imágenes, logos y marca no se copian.</small></label>
          <label class="wc-campo"><span>Qué secciones necesita</span><textarea rows="4" maxlength="4000" data-pl-instrucciones placeholder="Ej.: encabezado con imagen, video, 3 beneficios, preguntas frecuentes y botón final"></textarea></label>
          <button type="button" class="btn btn--primary" data-act="crear-plantilla">Crear plantilla</button>
        </details>
      </div>
    </div>
    <div data-rellenar></div>
    <p class="wc-aviso" data-aviso role="status" aria-live="polite"></p>
    <div data-editor></div>
    <div class="wc-caja"><h3>Mis páginas</h3><div data-mias></div></div>`;
}

function pintarModo() {
  raiz.querySelectorAll('[data-modo]').forEach((b) => { const si = b.dataset.modo === modo; b.classList.toggle('is-active', si); b.setAttribute('aria-selected', String(si)); });
  raiz.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== modo));
}

let fichaLista = null;   // promesa: la zona «En base a estrategia» ya se cargó
function mostrarOrigen(origen) {
  raiz.querySelectorAll('[data-origen]').forEach((b) => b.classList.toggle('is-active', b.dataset.origen === origen));
  raiz.querySelectorAll('[data-origen-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.origenPanel !== origen));
  q('[data-rellenar]').classList.toggle('hidden', origen !== 'libre');
  if (origen !== 'estrategia') return Promise.resolve();
  fichaLista = fichaLista || iniciarFicha(q('[data-origen-panel="estrategia"]'), {
    hacer,
    decir,
    hayPagina: (id) => !!paginas[id],
    abrirPagina: (id) => ACCIONES['abrir-pagina'](id),
    // La página generada queda guardada de inmediato, para que no se pierda el trabajo de la Copy
    async crearPagina(pagina, nombre, tipo) {
      if (!puedeDescartar()) return '';
      const nueva = paginaNueva(pagina, nombre, tipo);
      abrirDoc(nueva, true);
      await hacer('Creando la página…', async () => { await guardar(); decir('Página creada. Sube las fotos y logos con ⚙ en cada sección, elige la lista de registros y publícala.', 'ok'); });
      return nueva.id;
    }
  }).catch((err) => {
    console.error('Creación de WEB:', err);
    fichaLista = null;
    decir('No se pudieron cargar las estrategias. Revisa tu conexión.', 'error');
    throw err;
  });
  return fichaLista;
}

const porFecha = (o) => Object.entries(o).sort(([, a], [, b]) => (b.actualizadaEn || 0) - (a.actualizadaEn || 0));
const boton = (act, id, texto, clase = 'btn--ghost') => `<button type="button" class="btn ${clase}" data-act="${act}" data-id="${esc(id)}">${texto}</button>`;

function pintarPlantillas() {
  const c = q('[data-plantillas]');
  const incluida = `
    <div class="wc-fila">
      <div><strong>${NOMBRE_PLANTILLA}</strong><small>Incluida en el sistema · SDV · se llena respondiendo preguntas</small></div>
      <div class="wc-botones">${boton('webinar', 'webinar', 'Usar', 'btn--primary')}</div>
    </div>`;
  c.innerHTML = incluida + porFecha(plantillas).map(([id, p]) => `
    <div class="wc-fila">
      <div><strong>${esc(p.nombre)}</strong><small>${esc(nombreTipo(p.tipo))}${p.origen ? ' · desde URL' : ''}</small></div>
      <div class="wc-botones">${boton('usar', id, 'Usar', 'btn--primary')}${boton('abrir-plantilla', id, 'Ver y editar')}${boton('borrar-plantilla', id, 'Eliminar')}</div>
    </div>`).join('');
}

function pintarMisPaginas() {
  const c = q('[data-mias]');
  c.innerHTML = porFecha(paginas).map(([id, p]) => `
    <div class="wc-fila">
      <div><strong>${esc(p.nombre)}</strong><small>${p.publicada
    ? `🟢 Publicada · <a href="${SITIO}/${esc(p.publicada)}" target="_blank" rel="noopener">web.somosuneq.com/${esc(p.publicada)}</a>`
    : '⚪ Borrador'}</small></div>
      <div class="wc-botones">${boton('abrir-pagina', id, 'Abrir', 'btn--primary')}${p.publicada ? boton('despublicar', id, 'Sacar de internet') : ''}${boton('borrar-pagina', id, 'Eliminar')}</div>
    </div>`).join('') || '<p class="wc-vacio">Aquí quedarán las páginas que crees.</p>';
}

function htmlAjustesPagina() {
  const p = doc.pagina;
  const tema = { ...TEMA_BASE, ...(p.tema || {}) };
  const f = p.formulario || {};
  const conForm = doc.clase === 'pagina' && tieneFormulario(p);
  return `
    <details class="wc-nueva" data-ajustes-pagina>
      <summary>🎨 Ajustes de la página${conForm ? ' y registros' : ''}</summary>
      <label class="wc-campo"><span>Título de la pestaña del navegador</span><input type="text" maxlength="90" data-pagina-titulo value="${esc(p.titulo || '')}"></label>
      ${doc.clase === 'plantilla' ? '<p class="wc-vacio">El estilo y los colores se eligen al usar la plantilla.</p>' : `
      <label class="wc-campo"><span>Estilo visual</span><select data-estilo>${Object.entries(ESTILOS).map(([id, e]) => `<option value="${id}"${(tema.estilo === id || (id === 'claro' && tema.estilo === 'plano')) ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>
      <label class="wc-casilla"><input type="checkbox" data-logo${tema.logo ? ' checked' : ''}> Mostrar el logo de UNEQ arriba</label>
      ${tema.logoUrl ? '<p class="wc-casilla">Estás usando el logo que subiste. <button type="button" class="btn btn--ghost" data-act="quitar-logo">Quitarlo</button></p>' : ''}
      <div class="wc-colores">${COLORES.map(([c, n]) => `<label>${n}<input type="color" data-color="${c}" value="${colorValido(tema[c]) ? tema[c] : TEMA_BASE[c]}"></label>`).join('')}</div>
      <label class="wc-campo"><span>Tipo de letra</span><select data-fuente>${[['moderna', 'Moderna'], ['elegante', 'Elegante'], ['fuerte', 'Fuerte']].map(([v, n]) => `<option value="${v}"${tema.fuente === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`}
      ${conForm ? `
        <label class="wc-campo"><span>Los registros entran a esta lista de Email Marketing</span><select data-form="listaId"><option value="">Elige una lista…</option>${Object.entries(listas).map(([id, l]) => `<option value="${esc(id)}"${id === f.listaId ? ' selected' : ''}>${esc((l && l.nombre) || id)}</option>`).join('')}</select>
          ${Object.keys(listas).length ? '' : '<small>Primero crea una lista en Email Marketing → Contactos → Listas.</small>'}</label>
        <label class="wc-campo"><span>Después de registrarse, ir a (enlace del grupo o /otra-pagina)</span><input type="text" maxlength="500" data-form="destino" value="${esc(f.destino || '')}" placeholder="/bienvenida"></label>
        <label class="wc-campo"><span>Si no hay enlace, mostrar este mensaje</span><input type="text" maxlength="200" data-form="gracias" value="${esc(f.gracias || '')}" placeholder="¡Listo! Ya quedó tu registro."></label>` : ''}
    </details>`;
}

function pintarEditor() {
  const c = q('[data-editor]');
  if (!doc) { c.innerHTML = ''; return; }
  const esPagina = doc.clase === 'pagina';
  c.innerHTML = `
    <div class="wc-caja wc-editor">
      <div class="wc-cabeza">
        <h3>${esPagina ? 'Tu página' : 'Plantilla'}</h3>
        ${boton('cerrar', doc.id, 'Cerrar')}
      </div>
      <div class="wc-datos">
        <label class="wc-campo"><span>Nombre</span><input type="text" maxlength="80" data-doc="nombre" value="${esc(doc.nombre)}"></label>
        ${esPagina
    ? `<label class="wc-campo"><span>Dirección</span><span class="wc-direccion"><em>web.somosuneq.com/</em><input type="text" maxlength="60" data-doc="slug" value="${esc(doc.slug)}"></span></label>`
    : `<label class="wc-campo"><span>Tipo de página</span><select data-doc="tipo">${opcionesTipo(doc.tipo)}</select></label>`}
      </div>
      <div class="wc-botones">
        ${boton('guardar', doc.id, esPagina ? 'Guardar borrador' : 'Guardar plantilla')}
        ${boton('ver', doc.id, '👁 Ver en el navegador')}
        ${esPagina ? boton('publicar', doc.id, doc.publicada ? 'Publicar cambios' : 'Publicar', 'btn--primary') : ''}
        ${esPagina ? boton('como-plantilla', doc.id, 'Guardar como plantilla') : ''}
      </div>
      <div class="wc-cambio">
        <input type="text" maxlength="1000" data-cambio placeholder="Pide un cambio a la IA: «agrega preguntas frecuentes», «fondo oscuro»…" aria-label="Pedir un cambio a la IA">
        ${boton('cambio', doc.id, 'Aplicar')}
        <button type="button" class="btn btn--ghost hidden" data-act="deshacer">Deshacer</button>
      </div>
      ${htmlActivos('cambio')}
      ${htmlAjustesPagina()}
      <div class="wc-barra-vista">
        <p>Haz clic en un <strong>texto</strong> para escribir, en una <strong>imagen</strong> para cambiarla y en el <strong>fondo</strong> para elegir color o foto. Con ⚙ cambias enlaces y videos.</p>
        <div class="wc-anchos">
          <button type="button" data-ancho="telefono">📱 Teléfono</button>
          <button type="button" data-ancho="computador">💻 Computador</button>
        </div>
      </div>
      <div data-ajustes-seccion></div>
      ${htmlBarraFormato()}
      <div class="wc-marco" data-marco><div data-vista></div></div>
      <div class="wc-flotante hidden" data-panel-fondo></div>
    </div>`;
  pintarActivos('cambio');
  pintarVista();
  conectarBarraFormato(q('[data-barra-formato]'), q('[data-vista]').shadowRoot, {
    avisar: (m) => decir(m, 'error'),
    alAlinear(texto, aplicar) {
      const partes = texto.dataset.ruta.split('.');
      const ultimo = partes.pop();
      const objeto = partes.reduce((o, p) => (o ? o[p] : o), doc.pagina);
      if (objeto) { objeto[ultimo] = aplicar(objeto[ultimo]); sucio = true; }
    }
  });
  pintarAjustesSeccion();
  pintarFondo();
}

/* ---------------- Clic en la vista: imágenes y fondos ---------------- */

function ponerDato(ruta, valor) {
  const partes = ruta.split('.');
  const ultimo = partes.pop();
  if (partes[0] === 'tema' && !doc.pagina.tema) doc.pagina.tema = { ...TEMA_BASE };
  const objeto = partes.reduce((o, p) => (o ? o[p] : o), doc.pagina);
  if (objeto) objeto[ultimo] = valor;
}

// Abre el selector de archivos, sube la imagen y la pone donde se pidió
function pedirFoto(ruta, despues) {
  if (ocupado) return;
  const entrada = document.createElement('input');
  entrada.type = 'file';
  entrada.accept = 'image/jpeg,image/png';
  const destino = doc;
  entrada.onchange = async () => {
    const archivo = entrada.files[0];
    if (!esImagen(archivo)) return decir(NO_IMAGEN, 'error');
    await hacer('Subiendo la imagen…', async () => {
      const url = await subirArchivo(archivo);
      if (doc !== destino) return;
      ponerDato(ruta, url);
      if (despues) despues();
      sucio = true;
      pintarAjustesSeccion();
      pintarVista();
      pintarFondo();
      decir('Imagen puesta.', 'ok');
    });
  };
  entrada.click();
}

const nombreSeccion = (s) => TIPOS_SECCION[s.tipo] || s.tipo;

function pintarFondo() {
  const c = q('[data-panel-fondo]');
  if (!c) return;
  const s = fondoAbierto === null ? null : doc.pagina.secciones[fondoAbierto];
  c.classList.toggle('hidden', !s);
  if (!s) { c.innerHTML = ''; return; }
  const tema = { ...TEMA_BASE, ...(doc.pagina.tema || {}) };
  const muestras = [...new Set(['#ffffff', tema.tarjeta, tema.fondo, tema.acento, tema.acento2, '#0b1f4d', '#050a1c', '#000000'].filter(colorValido).map((x) => x.toLowerCase()))];
  const conImagen = !SIN_IMAGEN.includes(s.tipo) && !['logos', 'testimonios'].includes(s.tipo) && !s.avatares;
  c.innerHTML = `
    <div class="wc-cabeza"><h4>🎨 Fondo de «${esc(nombreSeccion(s))}»</h4><button type="button" class="btn btn--ghost" data-act="fondo-cerrar">Listo</button></div>
    <div class="wc-muestras">
      ${muestras.map((x) => `<button type="button" data-act="fondo-color" data-id="${x}" style="background:${x}" aria-label="Color ${x}" title="${x}"></button>`).join('')}
      <label title="Otro color">🎨<input type="color" data-fondocolor value="${colorValido(s.colorFondo) ? s.colorFondo : '#ffffff'}"></label>
    </div>
    <div class="wc-botones">
      <button type="button" class="btn btn--ghost" data-act="fondo-imagen">🖼️ ${s.imagenFondo ? 'Cambiar foto de fondo' : 'Foto de fondo'}</button>
      ${conImagen ? `<button type="button" class="btn btn--ghost" data-act="seccion-imagen">${s.imagen ? '🖼️ Cambiar imagen' : '➕ Poner imagen'}</button>` : ''}
      ${conImagen && s.imagen ? '<button type="button" class="btn btn--ghost" data-act="seccion-sin-imagen">Quitar imagen</button>' : ''}
      <label class="btn btn--ghost wc-letra">Color de letra<input type="color" data-letracolor value="${colorValido(s.colorTexto) ? s.colorTexto : '#12203a'}"></label>
      <button type="button" class="btn btn--ghost" data-act="fondo-original">Volver al original</button>
    </div>`;
}

// Cambios del panel de fondo sobre la sección abierta
function cambiarFondo(cambio) {
  const s = doc.pagina.secciones[fondoAbierto];
  if (!s) return;
  cambio(s);
  sucio = true;
  pintarVista();
}

const CSS_EDITOR = `
[data-ruta] { outline:1px dashed transparent; outline-offset:3px; cursor:text; min-width:1ch; }
[data-ruta]:hover { outline-color:#ff9f1a; }
[data-ruta]:focus { outline:2px solid #ff9f1a; }
[data-seccion] { position:relative; }
[data-foto] { cursor:pointer; outline:2px dashed transparent; outline-offset:2px; }
[data-foto]:hover { outline-color:#ff9f1a; filter:brightness(1.08); }
.wc-control { position:absolute; top:6px; right:6px; display:flex; gap:4px; z-index:2; }
.wc-control button { font:700 13px system-ui,sans-serif; border:0; border-radius:8px; min-width:30px; height:30px; background:rgba(12,24,52,.82); color:#fff; cursor:pointer; }
.wp-pie { padding-top:44px; }
.wp-barra .wc-control { top:100%; margin-top:4px; }
.wp-heroform .wc-control { top:-14px; right:auto; left:10px; }
.wp-barra .wc-control:hover { opacity:1; }
`;

function pintarVista() {
  const donde = q('[data-vista]');
  if (!donde) return;
  q('[data-marco]').classList.toggle('wc-marco--telefono', ancho === 'telefono');
  raiz.querySelectorAll('[data-ancho]').forEach((b) => b.classList.toggle('is-active', b.dataset.ancho === ancho));
  // La vista vive en su propia «burbuja» (shadow DOM): ni la app cambia la página ni la página cambia la app.
  const sombra = donde.shadowRoot || donde.attachShadow({ mode: 'open' });
  if (!donde.dataset.conectado) {
    donde.dataset.conectado = '1';
    sombra.addEventListener('input', (ev) => {
      const e = ev.target.closest('[data-ruta]');
      if (!e) return;
      const partes = e.dataset.ruta.split('.');
      const ultimo = partes.pop();
      const objeto = partes.reduce((o, p) => (o ? o[p] : o), doc.pagina);
      if (objeto) { objeto[ultimo] = conAlineacion(aMarcas(e), alineacionDe(objeto[ultimo])); sucio = true; }
    });
    // Enter es un salto de línea y lo pegado entra sin el formato de donde venía
    sombra.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || !ev.target.closest('[data-ruta]')) return;
      ev.preventDefault();
      document.execCommand('insertLineBreak');
    });
    sombra.addEventListener('paste', (ev) => {
      ev.preventDefault();
      document.execCommand('insertText', false, ev.clipboardData.getData('text/plain'));
    });
    sombra.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-control]');
      if (b) return controlSeccion(b.dataset.control, Number(b.closest('[data-seccion]').dataset.seccion));
      if (ev.target.closest('a, summary')) ev.preventDefault();   // en el editor no se navega ni se cierran preguntas
      const foto = ev.target.closest('[data-foto]');
      if (foto) return pedirFoto(foto.dataset.foto);
      // Clic en un texto o en el formulario: se escribe. Clic en cualquier otro sitio de la sección: su fondo.
      const escribiendo = ev.target.closest('[data-ruta], input, select, textarea, summary, .wc-control');
      const seccion = ev.target.closest('[data-seccion]');
      const i = !escribiendo && seccion ? Number(seccion.dataset.seccion) : null;
      if (i !== fondoAbierto) { fondoAbierto = i; pintarFondo(); }
    });
    sombra.addEventListener('submit', (ev) => ev.preventDefault());
  }
  pintarPagina(sombra, doc.pagina, { editar: true });
  const hoja = document.createElement('style');
  hoja.textContent = CSS_EDITOR;
  sombra.prepend(hoja);
  sombra.querySelectorAll('[data-ruta]').forEach((e) => e.setAttribute('contenteditable', 'true'));
  sombra.querySelectorAll('[data-seccion]').forEach((s) => {
    const barra = document.createElement('div');
    barra.className = 'wc-control';
    barra.innerHTML = '<button type="button" data-control="fondo" title="Fondo de la sección">🎨</button><button type="button" data-control="ajustes" title="Ajustes de la sección">⚙</button><button type="button" data-control="subir" title="Subir">↑</button><button type="button" data-control="bajar" title="Bajar">↓</button><button type="button" data-control="quitar" title="Quitar sección">✕</button>';
    s.appendChild(barra);
  });
}

function controlSeccion(accion, i) {
  const s = doc.pagina.secciones;
  if (accion === 'fondo') { fondoAbierto = i; pintarFondo(); return; }
  if (accion === 'ajustes') {
    seccionAbierta = seccionAbierta === i ? null : i;
    pintarAjustesSeccion();
    if (seccionAbierta !== null) q('[data-ajustes-seccion]').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  if (accion === 'quitar') {
    if (!window.confirm(`¿Quitar la sección «${TIPOS_SECCION[s[i].tipo]}»?`)) return;
    s.splice(i, 1);
  } else {
    const j = accion === 'subir' ? i - 1 : i + 1;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
  }
  seccionAbierta = null;
  fondoAbierto = null;
  sucio = true;
  pintarAjustesSeccion();
  pintarVista();
  pintarFondo();
}

function htmlCampo(campo, valor, donde, tipo) {
  const atributos = `data-campo="${campo}" data-donde="${donde}"`;
  if (OPCIONES[campo]) {
    return `<label class="wc-campo"><span>${campo === 'estilo' ? 'Forma' : ETIQUETAS[campo]}</span><select ${atributos}>${OPCIONES[campo](tipo).map(([v, n]) => `<option value="${v}"${(valor || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  }
  if (campo === 'termina') return `<label class="wc-campo"><span>${ETIQUETAS[campo]}</span><input type="datetime-local" ${atributos} value="${aHoraLocal(valor)}"></label>`;
  if (campo === 'imagenModo') {
    return `<label class="wc-campo"><span>${ETIQUETAS[campo]}</span><select ${atributos}>${modosDe(tipo).map(([v, n]) => `<option value="${v}"${(valor || 'abajo') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  }
  if (campo === 'imagen') {
    return `<div class="wc-campo"><span>${ETIQUETAS[campo]}</span><span class="wc-botones">
      <label class="btn btn--ghost">${valor ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" accept="image/jpeg,image/png" class="hidden" data-subir="${donde}"></label>
      ${valor ? `<button type="button" class="btn btn--ghost" data-act="quitar-imagen" data-id="${donde}">Quitar</button>` : ''}</span></div>`;
  }
  valor = quitarMarcas(valor);
  return `<label class="wc-campo"><span>${ETIQUETAS[campo]}</span>${LARGOS.includes(campo)
    ? `<textarea rows="${campo === 'video' ? 2 : 3}" maxlength="4000" ${atributos}>${esc(valor || '')}</textarea>`
    : `<input type="text" maxlength="500" ${atributos} value="${esc(valor || '')}">`}</label>`;
}

function pintarAjustesSeccion() {
  const c = q('[data-ajustes-seccion]');
  if (!c) return;
  const s = seccionAbierta === null ? null : doc.pagina.secciones[seccionAbierta];
  if (!s) { c.innerHTML = ''; return; }
  const camposItem = CAMPOS_ITEM[s.tipo];
  c.innerHTML = `
    <div class="wc-seccion">
      <div class="wc-cabeza"><h4>⚙ ${esc(TIPOS_SECCION[s.tipo])}</h4><button type="button" class="btn btn--ghost" data-act="cerrar-seccion">Listo</button></div>
      ${doc.clase === 'plantilla' && !SIN_IMAGEN.includes(s.tipo) ? `<label class="wc-casilla"><input type="checkbox" data-pideimagen${s.pideImagen ? ' checked' : ''}> Esta sección lleva imagen</label>` : ''}
      ${(CAMPOS[s.tipo] || []).map((campo) => htmlCampo(campo, s[campo], 's', s.tipo)).join('')}
      ${s.tipo === 'formulario' ? htmlCamposForm(s, 'data-campoform') : ''}
      ${s.tipo === 'pie' ? '' : `<label class="wc-campo"><span>Fondo</span><select data-campo="fondo" data-donde="s">${[['normal', 'Normal'], ['suave', 'Suave'], ['acento', 'Color de los botones']].map(([v, n]) => `<option value="${v}"${(s.fondo || 'normal') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`}
      ${camposItem ? `
        ${(s.items || []).map((x, j) => `<fieldset class="wc-item"><legend>Elemento ${j + 1}</legend>${camposItem.map((campo) => htmlCampo(campo, x[campo], String(j), s.tipo)).join('')}
          <button type="button" class="btn btn--ghost" data-act="quitar-item" data-id="${j}">Quitar elemento</button></fieldset>`).join('')}
        <button type="button" class="btn btn--ghost" data-act="nuevo-item">➕ Agregar elemento</button>` : ''}
    </div>`;
}

/* ---------------- Eventos ---------------- */

const ACCIONES = {
  'crear-ia': crearConIA,
  webinar: async () => {
    await mostrarOrigen('estrategia');
    await nuevaFicha();
    q('[data-origen-panel="estrategia"]').scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'crear-plantilla': crearPlantilla,
  usar: (id) => usarPlantilla(id),
  'abrir-plantilla'(id) {
    const p = plantillas[id];
    const pagina = p && leerPagina(p.contenido);
    if (pagina && puedeDescartar()) abrirDoc({ clase: 'plantilla', id, nombre: p.nombre, tipo: p.tipo || '', pagina, origen: p.origen || '', vistaClave: p.vistaClave || '' });
  },
  'abrir-pagina'(id) {
    const d = docDePagina(id);
    if (d && puedeDescartar()) abrirDoc(d);
  },
  'borrar-plantilla': (id) => eliminar('plantilla', id),
  'borrar-pagina': (id) => eliminar('pagina', id),
  despublicar,
  cerrar() { if (puedeDescartar()) { doc = null; sucio = false; pintarEditor(); decir(''); } },
  guardar: () => hacer('Guardando…', async () => { await guardar(); decir('Guardado ✓', 'ok'); }),
  ver: verEnNavegador,
  publicar,
  'como-plantilla': () => {
    const nombre = window.prompt('Nombre de la plantilla:', doc.nombre);
    if (!nombre || !nombre.trim()) return;
    return hacer('Guardando la plantilla…', async () => {
      const pagina = copia(doc.pagina);
      delete pagina.formulario;
      pagina.secciones.forEach((s) => { if (s.imagen) s.pideImagen = true; });
      const nueva = push(ref(db, 'webStudio/plantillas'));
      const datos = { nombre: nombre.trim().slice(0, 80), tipo: doc.tipo, contenido: JSON.stringify(pagina), origen: '', actualizadaEn: Date.now() };
      await set(nueva, datos);
      plantillas[nueva.key] = datos;
      pintarPlantillas();
      decir('Plantilla guardada. La encuentras en «Con plantilla».', 'ok');
    });
  },
  cambio: pedirCambio,
  'crear-relleno': crearDesdePlantilla,
  'cerrar-relleno'() { relleno = null; pintarRelleno(); decir(''); },
  'quitar-rimagen'(donde) {
    if (donde === 'logo') relleno.logo = '';
    else delete relleno.pagina.secciones[Number(donde)].imagen;
    pintarRelleno();
  },
  'quitar-activo'(id) {
    const [grupo, i] = id.split(':');
    activos[grupo].splice(Number(i), 1);
    pintarActivos(grupo);
  },
  'quitar-logo'() {
    delete doc.pagina.tema.logoUrl;
    sucio = true;
    pintarEditor();
    q('[data-ajustes-pagina]').open = true;
  },
  'fondo-cerrar'() { fondoAbierto = null; pintarFondo(); },
  'fondo-color': (color) => cambiarFondo((s) => { s.colorFondo = color; delete s.imagenFondo; }),
  'fondo-original'() {
    cambiarFondo((s) => { delete s.colorFondo; delete s.imagenFondo; delete s.colorTexto; });
    pintarFondo();
  },
  'fondo-imagen': () => pedirFoto(`secciones.${fondoAbierto}.imagenFondo`),
  'seccion-imagen'() {
    const s = doc.pagina.secciones[fondoAbierto];
    pedirFoto(`secciones.${fondoAbierto}.imagen`, () => { if (!s.imagenModo) s.imagenModo = s.tipo === 'portada' ? 'arriba' : 'abajo'; });
  },
  'seccion-sin-imagen'() { cambiarFondo((s) => { delete s.imagen; }); pintarFondo(); },
  'cerrar-seccion'() { seccionAbierta = null; pintarAjustesSeccion(); },
  'quitar-imagen'(donde) { delete elegido(doc.pagina.secciones[seccionAbierta], donde).imagen; sucio = true; pintarAjustesSeccion(); pintarVista(); },
  'nuevo-item'() {
    const s = doc.pagina.secciones[seccionAbierta];
    s.items = [...(s.items || []), { titulo: 'Nuevo elemento' }];
    sucio = true;
    pintarAjustesSeccion();
    pintarVista();
  },
  'quitar-item'(j) {
    doc.pagina.secciones[seccionAbierta].items.splice(Number(j), 1);
    sucio = true;
    pintarAjustesSeccion();
    pintarVista();
  }
};

function alCambiar(ev) {
  const e = ev.target;
  if (e.matches('[data-pl-origen]')) {
    q('[data-campo-url]').classList.toggle('hidden', e.value !== 'url');
    return;
  }
  if (relleno && e.closest('[data-rellenar]')) {
    if (e.dataset.rimagen !== undefined) { if (ev.type === 'change') subirRelleno(e.files[0], e.dataset.rimagen); }
    else if (e.dataset.rcampoform !== undefined) marcarCampo(relleno.pagina.secciones[Number(e.dataset.rcampoform)], e);
    else if (e.dataset.rtexto) relleno.textos[e.dataset.rtexto] = e.value;
    else if (e.matches('[data-rnombre]')) relleno.nombrePagina = e.value;
    else if (e.matches('[data-rinstrucciones]')) relleno.instrucciones = e.value;
    else if (e.matches('[data-restilo]')) { relleno.estilo = e.value; q('[data-rcampo-estilo]').classList.toggle('hidden', e.value !== 'instrucciones'); }
    else if (e.dataset.rmodo !== undefined && ev.type === 'change') { relleno.pagina.secciones[Number(e.dataset.rmodo)].imagenModo = e.value; pintarRelleno(); }
    return;
  }
  if (e.dataset.activo) {
    if (ev.type === 'change') subirActivos(e.files, e.dataset.activo);
    return;
  }
  if (e.dataset.uso) {
    const [grupo, i] = e.dataset.uso.split(':');
    activos[grupo][Number(i)].uso = e.value;
    return;
  }
  if (!doc) return;
  if (e.dataset.fondocolor !== undefined) { cambiarFondo((s) => { s.colorFondo = e.value; delete s.imagenFondo; }); return; }
  if (e.dataset.letracolor !== undefined) { cambiarFondo((s) => { s.colorTexto = e.value; }); return; }
  if (e.dataset.subir !== undefined) {
    if (ev.type !== 'change') return;
    const s = doc.pagina.secciones[seccionAbierta];
    subirImagen(e.files[0], elegido(s, e.dataset.subir));
    return;
  }
  if (e.dataset.doc) doc[e.dataset.doc] = e.dataset.doc === 'slug' && ev.type === 'change' ? (e.value = aDireccion(e.value)) : e.value;
  else if (e.dataset.paginaTitulo !== undefined) doc.pagina.titulo = e.value;
  else if (e.dataset.color) { doc.pagina.tema = { ...TEMA_BASE, ...(doc.pagina.tema || {}), [e.dataset.color]: e.value }; pintarVista(); }
  else if (e.matches('[data-estilo]')) {
    if (ev.type !== 'change') return;
    doc.pagina = conEstilo(doc.pagina, e.value);
    sucio = true;
    pintarEditor();
    q('[data-ajustes-pagina]').open = true;
    return;
  } else if (e.matches('[data-logo]')) { doc.pagina.tema = { ...TEMA_BASE, ...(doc.pagina.tema || {}), logo: e.checked }; pintarVista(); }
  else if (e.matches('[data-fuente]')) { doc.pagina.tema = { ...TEMA_BASE, ...(doc.pagina.tema || {}), fuente: e.value }; pintarVista(); }
  else if (e.dataset.form) doc.pagina.formulario = { ...(doc.pagina.formulario || {}), [e.dataset.form]: e.value.trim() };
  else if (e.matches('[data-campoform]')) {
    marcarCampo(doc.pagina.secciones[seccionAbierta], e);
    pintarVista();
  } else if (e.matches('[data-pideimagen]')) {
    const s = doc.pagina.secciones[seccionAbierta];
    if (e.checked) s.pideImagen = true; else delete s.pideImagen;
    pintarVista();
  } else if (e.dataset.campo) {
    const s = doc.pagina.secciones[seccionAbierta];
    const objeto = s && elegido(s, e.dataset.donde);
    if (!objeto) return;
    if (e.dataset.campo === 'termina') objeto.termina = e.value ? new Date(e.value).toISOString() : '';
    else objeto[e.dataset.campo] = e.value;
    pintarVista();
  } else return;
  sucio = true;
}

function conectar() {
  raiz.addEventListener('click', (ev) => {
    const origen = ev.target.closest('[data-origen]');
    if (origen) { mostrarOrigen(origen.dataset.origen).catch(() => {}); return; }
    const modoNuevo = ev.target.closest('[data-modo]');
    if (modoNuevo) { modo = modoNuevo.dataset.modo; pintarModo(); return; }
    const anchoNuevo = ev.target.closest('[data-ancho]');
    if (anchoNuevo) { ancho = anchoNuevo.dataset.ancho; pintarVista(); return; }
    const b = ev.target.closest('[data-act]');
    if (!b || ocupado) return;
    const accion = ACCIONES[b.dataset.act];
    if (accion) accion(b.dataset.id);
  });
  raiz.addEventListener('input', alCambiar);
  raiz.addEventListener('change', alCambiar);
  window.addEventListener('beforeunload', (ev) => { if (sucio) ev.preventDefault(); });
}

let montado = false;
// La llama subapp-uneq.js cada vez que se muestra la pestaña.
export async function abrirCreadorWeb(contenedor) {
  if (!contenedor || montado) return;
  montado = true;
  raiz = contenedor;
  if (!document.getElementById('wc-fuentes')) {
    const l = document.createElement('link');
    l.id = 'wc-fuentes';
    l.rel = 'stylesheet';
    l.href = FUENTES_CSS;
    document.head.appendChild(l);
  }
  raiz.innerHTML = '<p class="wc-vacio">Cargando…</p>';
  try {
    await cargar();
  } catch (err) {
    console.error('Creación de WEB:', err);
    raiz.innerHTML = '<p class="wc-vacio">No se pudo cargar. Revisa tu conexión y tu acceso, y vuelve a abrir la pestaña.</p>';
    montado = false;
    return;
  }
  pintarBase();
  conectar();
  pintarModo();
  pintarActivos('ia');
  pintarPlantillas();
  pintarMisPaginas();
}
