/* ============================================================
   email-tablas.js — Email Marketing: Contactos (Todos, Listas y Segmentos) y Campañas
   ============================================================
   Contactos: la misma vista (estado, buscador, filtros, páginas de 10/50/100/200, casillas con acciones en
   bloque y columnas a elección) sirve para Todos, para una lista y para un segmento. Un segmento es un filtro
   guardado en emailMarketing/segmentos/{id} = { nombre, condiciones: [{ c: 'y'|'o', campo, op, valor }] }.
   Las aperturas y los clics los cuenta el servidor (emailMarketing/metricas/{correo} y, por contacto,
   la «actividad» de cada contacto). Las columnas elegidas se guardan en este navegador. Las pantallas las monta
   email-marketing.js (ayudas en «h»). */

import { db } from './firebase-config.js';
import { ref, set, update, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { fusionar, valorDe, slug } from './email-contactos.js';
import { crearFiltro } from './email-filtro-ui.js';
import { describir, ingresoDe, ultimaInscripcion } from './email-segmentos.js';
import { serieContactos, promedios, cifrasLista } from './email-estadisticas.js';
import { graficoBarras } from './email-graficos.js';

const SEGMENTOS = [['activo', 'Activos'], ['baja', 'Suscripciones canceladas'], ['rebote', 'Rebotados'], ['queja', 'Denuncias de spam'], ['noconfirmado', 'No confirmados'], ['todos', 'Todos']];
export const ESTADOS_CONTACTO = { activo: 'Activo', baja: 'Suscripción cancelada', rebote: 'Rebotado', queja: 'Denuncia de spam', noconfirmado: 'No confirmado' };
const FILTROS_CAMPANA = [['enviadas', 'Enviadas'], ['programadas', 'Programadas'], ['borradores', 'Borradores'], ['todas', 'Todas']];
const POR_DEFECTO = ['nombre', 'apellido', 'telefono', 'pais'];
const TAMANOS = [10, 50, 100, 200];
const GUARDADAS = 'em-columnas';

// Separa una línea de CSV (coma, punto y coma o tabulación) respetando comillas.
function celdas(linea, separador) {
  const salida = [''];
  let comillas = false;
  for (const ch of linea) {
    if (ch === '"') comillas = !comillas;
    else if (ch === separador && !comillas) salida.push('');
    else salida[salida.length - 1] += ch;
  }
  return salida.map((c) => c.trim());
}

export function leerCsv(texto, campos, correoValido) {
  const lineas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lineas.length) return { personas: [], descartadas: 0 };
  const sep = [';', '\t', ','].find((s) => lineas[0].includes(s)) || ',';
  const primera = celdas(lineas[0], sep);
  const conTitulos = !primera.some((c) => correoValido(c.toLowerCase()));
  // Columna → campo, según su título.
  const columnas = !conTitulos ? [] : primera.map((titulo, i) => {
    const t = slug(titulo);
    if (/^(nombre|first_?name|name)/.test(t)) return [i, 'nombre'];
    if (/^(apellidos?|last_?name)$/.test(t)) return [i, 'apellido'];
    if (/^(telefono|telefone|phone|celular|whats_?app)/.test(t)) return [i, 'telefono'];
    const propio = Object.entries(campos || {}).find(([id, c]) => c && (id === t || slug(c.nombre) === t));
    return propio ? [i, propio[0]] : null;
  }).filter(Boolean);
  const personas = [];
  let descartadas = 0;
  lineas.slice(conTitulos ? 1 : 0).forEach((l) => {
    const c = celdas(l, sep);
    const correo = (c.find((x) => correoValido(x.toLowerCase())) || '').toLowerCase();
    if (!correo) { descartadas++; return; }
    const valores = {};
    if (conTitulos) columnas.forEach(([i, id]) => { if (c[i]) valores[id] = c[i]; });
    else valores.nombre = c.find((x) => x && !correoValido(x.toLowerCase())) || '';
    personas.push({ correo, valores });
  });
  return { personas, descartadas };
}

export function crearTablas(h) {
  const { esc, campo, entrada, area, boton, panel, opcionesListas, lista, valor, decir } = h;
  let estado = 'activo';
  let buscado = '';
  let pagina = 0;
  let porPagina = 50;
  let abierta = null;        // { lista: id } o { segmento: id } cuando se mira el detalle de una lista o un segmento
  let renombrando = false;   // se está editando el nombre de la lista abierta
  let panelAbierto = '';     // agregar | importar | columnas
  let filtroCampana = 'enviadas';
  let seleccion = new Set();

  const filtro = crearFiltro(h, ESTADOS_CONTACTO, (que) => {
    if (que === 'panel') { const p = h.$('#em-filtro'); if (p) p.innerHTML = htmlFiltro(); }
    pagina = 0;
    repintarFilas();
    // Los números de las cajas de segmentos dependen de las campañas que se terminan de leer.
    if (que === 'campanas' && h.sub() === 'segmentos' && !abierta) h.pintar();
  });

  function reiniciar() { estado = 'activo'; buscado = ''; pagina = 0; abierta = null; renombrando = false; panelAbierto = ''; seleccion = new Set(); filtro.reiniciar(); }

  const fecha = (ms) => (ms ? new Date(ms).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const campos = () => lista(h.datos().campos).sort(([, a], [, b]) => (a.creadoEn || 0) - (b.creadoEn || 0));
  const numero = (n) => Number(n || 0).toLocaleString('es-CL');
  const porciento = (parte, total) => (total ? `${(Math.round((parte / total) * 1000) / 10).toLocaleString('es-CL')} %` : '—');
  const fichas = (opciones, activa, act, cuenta) => `<div class="em-segmentos">${opciones.map(([k, n]) => `<button type="button" class="${k === activa ? 'is-active' : ''}" data-act="${act}" data-id="${k}" aria-pressed="${k === activa}">${n}${cuenta ? ` <span>${numero(cuenta(k))}</span>` : ''}</button>`).join('')}</div>`;
  const miniKpi = (v, n) => `<span class="em-kpi em-kpi--mini"><strong>${numero(v)}</strong><span>${n}</span></span>`;
  const ETIQUETA = Object.fromEntries(SEGMENTOS);
  const personas = (n) => `${numero(n)} contacto${n === 1 ? '' : 's'}`;

  /* ---------------- Matriz de contactos ---------------- */

  const disponibles = () => [['nombre', 'Nombre'], ['apellido', 'Apellido'], ['telefono', 'Teléfono'], ...campos().map(([id, c]) => [id, c.nombre]),
    ['_listas', 'Listas'], ['_origen', 'Origen'], ['_alta', 'Fecha de alta'], ['_estado', 'Estado'], ['_abiertas', 'Campañas abiertas'], ['_clics', 'Campañas con clic']];

  function elegidas() {
    let ids = POR_DEFECTO;
    try { const g = JSON.parse(localStorage.getItem(GUARDADAS)); if (Array.isArray(g)) ids = g; } catch (e) { /* sin almacenamiento: por defecto */ }
    return disponibles().filter(([id]) => ids.includes(id));
  }

  const momento = (ms) => (ms ? new Date(ms).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  // Al ver una lista se suman la fecha en que entró cada persona y, si volvió, la de su última inscripción.
  const colsDeLista = () => (abierta && abierta.lista ? [['_ingreso', 'Entró a esta lista'], ['_ultima', 'Última inscripción']] : []);

  function celda(c, id) {
    if (id === '_ingreso') return momento(ingresoDe(c, abierta.lista));
    if (id === '_ultima') return momento(ultimaInscripcion(c, abierta.lista));
    if (id === '_listas') return Object.keys(c.listas || {}).map(h.nombreLista).filter(Boolean).join(', ');
    if (id === '_origen') return c.permiso || '';
    if (id === '_alta') return c.creadoEn ? fecha(c.creadoEn) : '';
    if (id === '_estado') return ESTADOS_CONTACTO[c.estado] || c.estado;
    if (id === '_abiertas') return String((c.actividad && c.actividad.aperturas) || 0);
    if (id === '_clics') return String((c.actividad && c.actividad.clics) || 0);
    return valorDe(c, id);
  }

  const segmentoAbierto = () => (abierta && abierta.segmento ? (h.datos().segmentos || {})[abierta.segmento] : null);

  // Lo del alcance actual (todos o una lista), en orden de llegada.
  const universo = () => lista(h.datos().contactos).filter(([, c]) => !(abierta && abierta.lista) || (c.listas && c.listas[abierta.lista]))
    .sort(([a, x], [b, y]) => {
      const cuandoLlego = (c) => (abierta && abierta.lista ? ingresoDe(c, abierta.lista) : c.creadoEn) || 0;
      return cuandoLlego(x) - cuandoLlego(y) || a.localeCompare(b);
    });

  // Los que se ven: alcance + filtros + estado + buscador.
  function visibles() {
    const todos = universo();
    const conds = filtro.conds();
    const porFiltro = conds.length ? todos.filter(([clave, c]) => filtro.pasa(c, clave, conds)) : todos;
    const q = buscado.trim().toLowerCase();
    const filas = porFiltro.filter(([, c]) => estado === 'todos' || c.estado === estado)
      .filter(([, c]) => !q || `${c.correo} ${c.nombre || ''} ${c.apellido || ''} ${c.telefono || ''} ${Object.values(c.datos || {}).join(' ')}`.toLowerCase().includes(q));
    return { porFiltro, filas };
  }

  function htmlSeleccion(filas) {
    const n = seleccion.size;
    if (!n) return '';
    const enLista = abierta && abierta.lista;
    return `<div class="em-masivo"><strong>${numero(n)} seleccionado${n === 1 ? '' : 's'}</strong>
      ${filas && filas.length > n ? boton('masivo-todos', `Seleccionar los ${numero(filas.length)}`, 'btn--ghost') : ''}
      <div class="em-masivo__fila"><select id="em-masivo-lista" aria-label="Lista de destino">${opcionesListas('', 'Enviar a un grupo…')}</select>${boton('masivo-lista', 'Agregar a la lista')}</div>
      <div class="em-masivo__fila">${enLista && !(h.datos().listas || {})[enLista]?.general ? boton('masivo-quitar', 'Quitar de esta lista') : ''}${boton('masivo-baja', 'Desuscribir')}${boton('masivo-csv', 'Exportar CSV')}${boton('masivo-eliminar', 'Eliminar', 'btn--danger')}${boton('masivo-nada', 'Cancelar', 'btn--ghost')}</div></div>`;
  }

  function htmlFilas() {
    const { filas } = visibles();
    const paginas = Math.max(1, Math.ceil(filas.length / porPagina));
    pagina = Math.min(pagina, paginas - 1);
    const cols = [...colsDeLista(), ...elegidas()];
    if (estado === 'todos' && !cols.some(([id]) => id === '_estado')) cols.push(['_estado', 'Estado']);
    const pag = filas.slice(pagina * porPagina, (pagina + 1) * porPagina);
    const todasMarcadas = pag.length > 0 && pag.every(([clave]) => seleccion.has(clave));
    const cuerpo = pag.map(([id, c], i) => `<tr data-act="ficha-abrir" data-id="${esc(id)}">
        <td class="em-sel"><input type="checkbox" data-sel="${esc(id)}" aria-label="Elegir ${esc(c.correo)}"${seleccion.has(id) ? ' checked' : ''}></td>
        <td class="em-num">${pagina * porPagina + i + 1}</td>
        <td><button type="button" class="em-enlace" data-act="ficha-abrir" data-id="${esc(id)}">${esc(c.correo)}</button>${c.versiones ? '<span class="em-punto" title="Tiene datos distintos guardados">●</span>' : ''}</td>
        ${cols.map(([col]) => `<td>${esc(celda(c, col))}</td>`).join('')}</tr>`).join('');
    return `<div id="em-masivo">${htmlSeleccion(filas)}</div>
      ${filas.length ? `<div class="em-matriz"><table><thead><tr><th class="em-sel"><input type="checkbox" data-sel-pagina="1" aria-label="Elegir la página"${todasMarcadas ? ' checked' : ''}></th><th class="em-num">#</th><th>Correo</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table></div>
        <div class="em-paginas"><span>Contactos: ${numero(filas.length)}</span>${paginas > 1 ? `${boton('pagina', '← Anterior', 'btn--ghost', `data-id="-1" ${pagina ? '' : 'disabled'}`)}<span>Página ${pagina + 1} de ${paginas}</span>${boton('pagina', 'Siguiente →', 'btn--ghost', `data-id="1" ${pagina < paginas - 1 ? '' : 'disabled'}`)}` : ''}</div>`
    : '<p class="em-vacio">No hay contactos en esta vista.</p>'}`;
  }

  // Vuelve a pintar la tabla y los números de la lista de estados (dependen de los filtros).
  function repintarFilas() {
    const el = h.$('#em-tabla');
    if (!el) return;
    el.innerHTML = htmlFilas();
    const sel = h.$('#em-estado-sel');
    if (sel) {
      const { porFiltro } = visibles();
      [...sel.options].forEach((o) => { o.textContent = `${ETIQUETA[o.value]} (${numero(o.value === 'todos' ? porFiltro.length : porFiltro.filter(([, c]) => c.estado === o.value).length)})`; });
    }
  }

  const permiso = () => `
    ${campo('¿De dónde vienen estos contactos?', entrada('em-permiso', '', 'maxlength="150" placeholder="Ej.: inscritos a la clase de octubre"'))}
    <label class="em-casilla"><input type="checkbox" id="em-acepto"> Estas personas aceptaron recibir correos de UNEQ.</label>`;
  const destino = () => campo('A la lista', `<select id="em-destino">${opcionesListas((abierta && abierta.lista) || '', 'Elige una lista…')}</select>`);

  function htmlPanel() {
    if (panelAbierto === 'columnas') {
      const si = new Set(elegidas().map(([id]) => id));
      return panel('Columnas que quiero ver', `<div class="em-columnas"><label class="em-casilla"><input type="checkbox" checked disabled> Correo (siempre)</label>
        ${disponibles().map(([id, n]) => `<label class="em-casilla"><input type="checkbox" data-columna="${esc(id)}"${si.has(id) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div>
        <p class="em-ayuda">Se recuerdan en este navegador. Para crear campos nuevos, ve a Ajustes.</p>`);
    }
    if (panelAbierto !== 'agregar' && panelAbierto !== 'importar') return '';
    if (!lista(h.datos().listas).length) return '<p class="em-vacio">Primero crea una lista (Contactos › Listas).</p>';
    if (panelAbierto === 'agregar') {
      return panel('Agregar contacto', `${destino()}${permiso()}
        <div class="field-grid">${campo('Correo', '<input id="em-uno" type="email">')}${campo('Nombre', entrada('em-uno-nombre', '', 'maxlength="80"'))}${campo('Apellido', entrada('em-uno-apellido', '', 'maxlength="80"'))}${campo('Teléfono', '<input id="em-uno-telefono" type="tel" maxlength="40">')}${campo('País', entrada('em-uno-pais', '', 'maxlength="60"'))}</div>
        <div class="em-acciones">${boton('agregar', 'Agregar', 'btn--primary')}</div>`);
    }
    return panel('Importar contactos', `${destino()}${permiso()}
      ${campo('Archivo CSV', '<input id="em-archivo" type="file" accept=".csv,.txt,text/csv,text/plain">')}
      ${campo('…o pégalos aquí (una persona por línea)', area('em-csv', '', 5, 'placeholder="Correo;Nombre;Apellido;Teléfono;País"'), 'Con una primera fila de títulos se cargan Nombre, Apellido, Teléfono, País y tus campos.')}
      <div class="em-acciones">${boton('importar', 'Importar', 'btn--primary')}</div>`);
  }

  // Filtros: constructor y, abajo, guardar como segmento (o guardar los cambios del segmento abierto).
  function htmlFiltro() {
    const seg = segmentoAbierto();
    const guardar = seg
      ? `<div class="em-linea">${entrada('em-seg-nombre', seg.nombre, 'maxlength="80" aria-label="Nombre del segmento"')}${boton('segmento-guardar', 'Guardar cambios', 'btn--primary')}</div>`
      : `<div class="em-linea">${entrada('em-seg-nombre', '', 'maxlength="80" placeholder="Nombre del segmento" aria-label="Nombre del segmento"')}${boton('segmento-nuevo', 'Guardar como segmento', 'btn--primary')}</div>`;
    return filtro.abierto() ? panel('Filtros', `${filtro.htmlPanel(guardar)}<p class="em-ayuda">«Y» une más fuerte que «O»: a y b o c = (a y b) o c. El estado se elige aparte, en la lista de arriba.</p>`) : '';
  }

  // Barra con el estado, el buscador, los filtros y el tamaño de página.
  function htmlBarra() {
    const n = filtro.conds().length;
    const { porFiltro } = visibles();
    const cuenta = (k) => (k === 'todos' ? porFiltro.length : porFiltro.filter(([, c]) => c.estado === k).length);
    return `<div class="em-barra">
      <select id="em-estado-sel" aria-label="Estado del contacto">${SEGMENTOS.map(([k, nom]) => `<option value="${k}"${k === estado ? ' selected' : ''}>${nom} (${numero(cuenta(k))})</option>`).join('')}</select>
      <input id="em-buscar" type="search" placeholder="Buscar por correo, nombre, teléfono…" value="${esc(buscado)}">
      ${boton('filtro-abrir', n ? `Filtros (${n})` : 'Filtros', filtro.abierto() || n ? 'btn--ghost is-active' : 'btn--ghost')}
      <select id="em-porpagina" aria-label="Contactos por página">${TAMANOS.map((t) => `<option value="${t}"${t === porPagina ? ' selected' : ''}>${t} por página</option>`).join('')}</select></div>
      <div id="em-filtro">${htmlFiltro()}</div>`;
  }

  // Gráfico de crecimiento mensual y promedios (solo en «Todos»).
  function htmlEstadisticas() {
    const d = h.datos();
    const p = promedios(d.correos, d.metricas, d.contactos);
    const dec = (n) => n.toLocaleString('es-CL');
    return `${panel('Crecimiento de la lista', `${graficoBarras(serieContactos(d.contactos, 'nuevos', 'meses'), { titulo: 'Contactos nuevos por mes' })}<p class="em-ayuda">Contactos nuevos por mes, últimos 12 meses.</p>`)}
      <div class="em-kpis em-kpis--4 em-kpis--solos">
        <div class="em-kpi"><strong>${p.campanas ? `${dec(p.apertura)} %` : '—'}</strong><span>Apertura promedio</span><small>por campaña medida</small></div>
        <div class="em-kpi"><strong>${p.campanas ? `${dec(p.clic)} %` : '—'}</strong><span>Clic promedio</span><small>por campaña medida</small></div>
        <div class="em-kpi"><strong>${dec(p.suscritosMes)}</strong><span>Suscritos</span><small>promedio por mes</small></div>
        <div class="em-kpi"><strong>${dec(p.desuscritosMes)}</strong><span>Desuscritos</span><small>promedio por mes</small></div></div>`;
  }

  function htmlVistaContactos(conEstadisticas) {
    const abre = (id, n) => boton('panel', n, panelAbierto === id ? 'btn--ghost is-active' : 'btn--ghost', `data-id="${id}"`);
    return `<div class="em-acciones">${abre('agregar', '+ Agregar contacto')}${abre('importar', 'Importar')}${abre('columnas', 'Columnas')}</div>
      ${htmlPanel()}
      ${conEstadisticas ? htmlEstadisticas() : ''}
      <div class="panel em-panel"><div class="panel__body">${htmlBarra()}<div id="em-tabla">${htmlFilas()}</div></div></div>`;
  }

  const SUBS = [['todos', 'Todos'], ['listas', 'Listas'], ['segmentos', 'Segmentos']];

  function htmlContactos() {
    const sub = h.sub();
    const menu = `<div class="em-sub">${SUBS.map(([k, n]) => `<button type="button" class="${k === sub ? 'is-active' : ''}" data-act="sub" data-id="${k}">${n}</button>`).join('')}</div>`;
    if (sub === 'listas') return `${menu}${htmlListas()}`;
    if (sub === 'segmentos') return `${menu}${htmlSegmentos()}`;
    return `${menu}${htmlVistaContactos(true)}`;
  }

  // Un contacto que ya existe conserva su estado (una baja nunca se reactiva) y sus datos: lo distinto se
  // guarda como otra versión.
  async function sumarContactos(personas) {
    const aLista = valor('#em-destino');
    const origen = valor('#em-permiso');
    if (!aLista) throw new Error('Elige a qué lista agregarlos.');
    if (!origen || !h.$('#em-acepto').checked) throw new Error('Indica de dónde vienen y confirma que aceptaron recibir correos.');
    const guardados = h.datos().contactos || {};
    const juntos = new Map();
    personas.forEach((p) => {
      const clave = h.claveCorreo(p.correo);
      const antes = juntos.get(clave) || guardados[clave] || null;
      juntos.set(clave, fusionar(antes, p.valores, { correo: p.correo, listaId: aLista, origen, en: Date.now() }));
    });
    let nuevos = 0;
    const cambios = [];
    juntos.forEach((c, clave) => {
      const antes = guardados[clave];
      if (!antes) { nuevos++; cambios.push([clave, c]); return; }
      cambios.push([`${clave}/listas/${aLista}`, true]);
      if ((c.listasEn || {})[aLista] !== undefined && c.listasEn[aLista] !== (antes.listasEn || {})[aLista]) cambios.push([`${clave}/listasEn/${aLista}`, c.listasEn[aLista]]);
      ['nombre', 'apellido', 'telefono'].forEach((k) => { if (c[k] && c[k] !== antes[k]) cambios.push([`${clave}/${k}`, c[k]]); });
      Object.keys(c.datos || {}).forEach((k) => { if (c.datos[k] !== valorDe(antes, k)) cambios.push([`${clave}/datos/${k}`, c.datos[k]]); });
      Object.keys(c.versiones || {}).forEach((k) => { if (!(antes.versiones || {})[k]) cambios.push([`${clave}/versiones/${k}`, c.versiones[k]]); });
    });
    h.limpiar();
    for (let i = 0; i < cambios.length; i += 500) await update(ref(db, 'emailMarketing/contactos'), Object.fromEntries(cambios.slice(i, i + 500)));
    return { nuevos, total: juntos.size };
  }

  // Cambios en bloque sobre los contactos elegidos (de a 500 por envío).
  async function enBloque(armar) {
    const claves = [...seleccion];
    for (let i = 0; i < claves.length; i += 500) {
      const cambios = {};
      claves.slice(i, i + 500).forEach((k) => armar(k, cambios));
      await update(ref(db, 'emailMarketing/contactos'), cambios);
    }
    return claves.length;
  }

  const csvCelda = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  function exportar(claves) {
    const contactos = h.datos().contactos || {};
    const cols = [['correo', 'Correo'], ['nombre', 'Nombre'], ['apellido', 'Apellido'], ['telefono', 'Teléfono'], ...campos().map(([id, c]) => [id, c.nombre]), ['_estado', 'Estado'], ['_listas', 'Listas'], ['_alta', 'Fecha de alta'], ...colsDeLista()];
    const filas = claves.map((k) => contactos[k]).filter(Boolean).map((c) => cols.map(([id]) => csvCelda(id === 'correo' ? c.correo : celda(c, id))).join(','));
    const blob = new Blob([`﻿${cols.map(([, n]) => csvCelda(n)).join(',')}\n${filas.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'contactos.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------------- Listas ---------------- */

  // Destinatarios, aperturas y clics de las campañas medidas de una lista.
  function cifras(listaId) {
    const t = { enviados: 0, aperturas: 0, clics: 0 };
    lista(h.datos().correos).filter(([, c]) => c.listaId === listaId && c.seguimiento && c.resultado).forEach(([id, c]) => {
      const m = (h.datos().metricas || {})[id] || {};
      t.enviados += c.resultado.enviados || 0;
      t.aperturas += m.aperturas || 0;
      t.clics += m.clics || 0;
    });
    return t;
  }

  const sinMedir = () => (h.datos().config?.conjunto && h.datos().config?.cola
    ? (h.datos().estadoSeguimiento?.error ? `<div class="em-aviso em-aviso--error">No se pudieron leer aperturas y clics: ${esc(h.datos().estadoSeguimiento.error)}</div>` : '')
    : '<div class="em-aviso">Las aperturas y los clics todavía no se miden: falta conectarlos en Ajustes. Solo cuentan los envíos hechos después.</div>');

  const nombreOcupado = (nombre, salvo) => lista(h.datos().listas).some(([id, l]) => id !== salvo && String(l.nombre || '').trim().toLowerCase() === nombre.trim().toLowerCase());

  function htmlListas() {
    if (abierta && abierta.lista && (h.datos().listas || {})[abierta.lista]) {
      const l = h.datos().listas[abierta.lista];
      const t = cifras(abierta.lista);
      return `<div class="em-acciones">${boton('volver-grupo', '← Todas las listas')}</div>
        ${renombrando ? `<div class="em-linea">${entrada('em-lista-nombre', l.nombre, 'maxlength="80" aria-label="Nombre de la lista"')}${boton('lista-guardar', 'Guardar nombre', 'btn--primary')}${boton('lista-cancelar', 'Cancelar', 'btn--ghost')}</div>` : ''}
        <div class="em-estado">${renombrando ? '' : `<strong>${esc(l.nombre)}</strong>${l.general ? '<span>Reúne a todos los contactos</span>' : `${boton('lista-renombrar', 'Cambiar nombre', 'btn--ghost')}${boton('lista-eliminar', 'Eliminar lista', 'btn--danger')}`}`}<span>Creada el ${fecha(l.creadoEn)} · Tasa de apertura ${porciento(t.aperturas, t.enviados)} · Tasa de clics ${porciento(t.clics, t.enviados)}</span></div>
        ${htmlVistaContactos(false)}`;
    }
    abierta = null;
    // General primero; el resto, de la más nueva a la más antigua.
    const todas = lista(h.datos().listas).sort(([, a], [, b]) => (b.general ? 1 : 0) - (a.general ? 1 : 0) || (b.creadoEn || 0) - (a.creadoEn || 0));
    return `<div class="em-linea">${entrada('em-nueva-lista', '', 'maxlength="80" placeholder="Nombre de la lista nueva"')}${boton('crear-lista', 'Crear lista', 'btn--primary')}</div>
      ${sinMedir()}
      ${todas.length ? `<div class="em-cajas">${todas.map(([id, l]) => { const c = cifrasLista(h.datos().contactos, id); return `<button type="button" class="em-caja" data-act="lista-abrir" data-id="${esc(id)}">
          <strong>${esc(l.nombre)}</strong><small>Creada el ${fecha(l.creadoEn)}</small>
          <span class="em-kpis em-kpis--3">${miniKpi(c.contactos, 'Contactos')}${miniKpi(c.abiertos, 'Abiertos')}${miniKpi(c.clickeados, 'Clickeados')}</span></button>`; }).join('')}</div>
        <p class="em-ayuda">Abiertos y clickeados: contactos que abrieron o hicieron clic en alguna campaña medida (cuenta los envíos hechos después de activar el seguimiento).</p>`
    : '<p class="em-vacio">Todavía no hay listas. Crea la primera.</p>'}`;
  }

  /* ---------------- Segmentos ---------------- */

  // Cuántos contactos cumplen un segmento, y cuántos de ellos abrieron o hicieron clic.
  function cifrasSegmento(s) {
    const conds = s.condiciones || [];
    const gente = lista(h.datos().contactos).filter(([clave, c]) => filtro.pasa(c, clave, conds)).map(([, c]) => c);
    return { contactos: gente.length, abiertos: gente.filter((c) => c.actividad && c.actividad.aperturas > 0).length, clickeados: gente.filter((c) => c.actividad && c.actividad.clics > 0).length };
  }

  function htmlSegmentos() {
    const segs = lista(h.datos().segmentos).sort(([, a], [, b]) => (b.creadoEn || 0) - (a.creadoEn || 0));
    const seg = segmentoAbierto();
    const textoDe = (s) => describir(s.condiciones, filtro.filtros(), h.datos().listas, h.datos().correos) || 'Sin condiciones';
    if (abierta && abierta.segmento && seg) {
      return `<div class="em-acciones">${boton('volver-grupo', '← Todos los segmentos')}${boton('segmento-eliminar', 'Eliminar segmento', 'btn--danger')}</div>
        <div class="em-estado"><strong>${esc(seg.nombre)}</strong><span>${esc(textoDe(seg))}</span></div>
        ${htmlVistaContactos(false)}`;
    }
    abierta = null;
    segs.forEach(([, s]) => filtro.cargarCampanas(s.condiciones, () => { if (h.sub() === 'segmentos' && !abierta) h.pintar(); }));
    return `<p class="em-ayuda">Un segmento es un filtro guardado. Para crear uno, ve a <strong>Todos</strong> › <strong>Filtros</strong>, agrega las condiciones y pulsa «Guardar como segmento».</p>
      ${segs.length ? `<div class="em-cajas">${segs.map(([id, s]) => { const c = cifrasSegmento(s); return `<button type="button" class="em-caja" data-act="segmento-abrir" data-id="${esc(id)}">
          <strong>${esc(s.nombre)}</strong><small>${esc(textoDe(s))}</small>
          <span class="em-kpis em-kpis--3">${miniKpi(c.contactos, 'Contactos')}${miniKpi(c.abiertos, 'Abiertos')}${miniKpi(c.clickeados, 'Clickeados')}</span></button>`; }).join('')}</div>`
    : '<p class="em-vacio">Todavía no hay segmentos.</p>'}`;
  }

  /* ---------------- Campañas ---------------- */

  const grupoDe = (c) => (c.estado === 'enviado' || c.estado === 'enviando' || c.resultado?.enviados ? 'enviadas' : c.estado === 'programado' ? 'programadas' : 'borradores');
  const cuando = (c) => c.enviadoEn || c.programadoEn || c.sugeridoEn || c.creadoEn || 0;

  function htmlCampanas() {
    const todas = lista(h.datos().correos).filter(([, c]) => c.estado !== 'automatico').sort(([, a], [, b]) => cuando(b) - cuando(a));
    const filas = todas.filter(([, c]) => filtroCampana === 'todas' || grupoDe(c) === filtroCampana);
    const secuencias = new Map();
    if (filtroCampana === 'borradores') {
      filas.filter(([, c]) => c.secuenciaId && c.estado === 'borrador').forEach(([, c]) => {
        const s = secuencias.get(c.secuenciaId) || { nombre: c.secuenciaNombre || '', n: 0 };
        s.n++;
        secuencias.set(c.secuenciaId, s);
      });
    }
    const fila = ([id, c]) => {
      const r = c.resultado;
      const m = (h.datos().metricas || {})[id] || {};
      const medido = c.seguimiento && r;
      const cifra = (n) => (medido ? `${numero(n)} <small>${porciento(n || 0, r.enviados)}</small>` : '—');
      return `<tr data-act="abrir" data-id="${esc(id)}">
        <td><button type="button" class="em-enlace" data-act="abrir" data-id="${esc(id)}">${esc(c.asunto || 'Sin asunto')}</button><small>${esc(h.detalleDe(c))}</small>${boton('duplicar-correo', 'Duplicar', 'btn--ghost em-duplicar', `data-id="${esc(id)}"`)}</td>
        <td>${h.chip(c.estado)}</td><td>${fecha(cuando(c))}</td><td>${esc(h.nombreLista(c.listaId))}</td>
        <td class="em-cifra">${r ? numero(r.enviados) : '—'}</td><td class="em-cifra">${cifra(m.aperturas)}</td><td class="em-cifra">${cifra(m.clics)}</td>
        <td class="em-cifra">${medido ? porciento(m.clics || 0, m.aperturas) : '—'}</td></tr>`;
    };
    return `<div class="em-acciones">${boton('nuevo', '+ Crear nueva campaña', 'btn--primary')}</div>
      ${fichas(FILTROS_CAMPANA, filtroCampana, 'filtro-campana', (k) => (k === 'todas' ? todas.length : todas.filter(([, c]) => grupoDe(c) === k).length))}
      ${filtroCampana === 'enviadas' ? sinMedir() : ''}
      ${[...secuencias].map(([id, s]) => `<div class="em-estado"><span>Secuencia · ${esc(s.nombre)}</span>${boton('programar-secuencia', `Programar secuencia (${s.n})`, 'btn--primary', `data-id="${esc(id)}"`)}</div>`).join('')}
      ${filas.length ? `<div class="em-matriz"><table><thead><tr><th>Campaña</th><th>Estado</th><th>Fecha</th><th>Lista</th><th class="em-cifra">Destinatarios</th><th class="em-cifra">Aperturas</th><th class="em-cifra">Clics</th><th class="em-cifra" title="De quienes abrieron, cuántos hicieron clic">CTOR</th></tr></thead><tbody>${filas.map(fila).join('')}</tbody></table></div>`
    : `<p class="em-vacio">${filtroCampana === 'enviadas' ? 'Todavía no has enviado campañas. Tus borradores están en «Borradores».' : 'No hay correos en esta vista.'}</p>`}`;
  }

  /* ---------------- Acciones ---------------- */

  const acciones = {
    ...filtro.acciones,
    'filtro-abrir'(b) {
      filtro.acciones['filtro-abrir'](b);
      const p = h.$('#em-filtro');
      if (p) p.innerHTML = htmlFiltro();
      b.classList.toggle('is-active', filtro.abierto() || filtro.conds().length > 0);
    },
    pagina(b) { pagina = Math.max(0, pagina + Number(b.dataset.id)); repintarFilas(); },
    panel(b) { panelAbierto = panelAbierto === b.dataset.id ? '' : b.dataset.id; h.limpiar(); h.pintar(); },
    'filtro-campana'(b) { filtroCampana = b.dataset.id; h.pintar(); },
    sub(b) { h.irA(h.vista(), null, b.dataset.id); },
    'lista-abrir'(b) { abierta = { lista: b.dataset.id }; renombrando = false; seleccion = new Set(); filtro.reiniciar(); h.pintar(); },
    'lista-renombrar'() { renombrando = true; h.pintar(); h.$('#em-lista-nombre')?.focus(); },
    async 'lista-eliminar'() {
      const id = abierta && abierta.lista;
      const l = id && (h.datos().listas || {})[id];
      if (!l || l.general) return;
      // Si algo la usa para recibir o enviar, primero hay que cambiarlo.
      const usos = [
        ...lista(h.datos().formularios).filter(([, f]) => f.listaId === id).map(([, f]) => `el formulario «${f.nombre}»`),
        ...lista(h.datos().automatizaciones).filter(([, a]) => a.tipo === 'lista' && a.valor === id).map(([, a]) => `la automatización «${a.nombre || 'sin nombre'}»`),
        ...lista(h.datos().correos).filter(([, c]) => c.listaId === id && (c.estado === 'programado' || c.estado === 'enviando')).map(([, c]) => `la campaña programada «${c.asunto}»`)
      ];
      if (usos.length) return decir(`No se puede eliminar todavía: la usa ${usos.join(', ')}. Cámbiale la lista (o elimínalo) primero.`, 'error');
      const miembros = lista(h.datos().contactos).filter(([, c]) => c.listas && c.listas[id]).map(([k]) => k);
      if (!window.confirm(`¿Eliminar la lista «${l.nombre}»? Sus ${personas(miembros.length)} no se borran: siguen en General. No se puede deshacer.`)) return;
      for (let i = 0; i < miembros.length; i += 500) {
        const cambios = {};
        miembros.slice(i, i + 500).forEach((k) => ['listas', 'listasEn', 'porFormulario'].forEach((n) => { cambios[`${k}/${n}/${id}`] = null; }));
        await update(ref(db, 'emailMarketing/contactos'), cambios);
      }
      await remove(ref(db, `emailMarketing/listas/${id}`));
      h.irA('contactos', null, 'listas');
      decir(`Lista «${l.nombre}» eliminada.`, 'ok');
    },
    'lista-cancelar'() { renombrando = false; h.limpiar(); h.pintar(); },
    async 'lista-guardar'() {
      const id = abierta && abierta.lista;
      const nombre = valor('#em-lista-nombre');
      if (!id) return;
      if (!nombre) return decir('La lista necesita un nombre.', 'error');
      if (nombreOcupado(nombre, id)) return decir('Ya hay otra lista con ese nombre.', 'error');
      // Solo cambia el nombre: contactos, formularios y automatizaciones usan la clave de la lista.
      await update(ref(db, `emailMarketing/listas/${id}`), { nombre });
      renombrando = false;
      h.limpiar();
      h.pintar();
      decir('Nombre cambiado.', 'ok');
    },
    'segmento-abrir'(b) {
      const s = (h.datos().segmentos || {})[b.dataset.id];
      if (!s) return;
      abierta = { segmento: b.dataset.id };
      seleccion = new Set();
      filtro.cargar(s.condiciones);
      h.pintar();
    },
    'volver-grupo'() { h.irA('contactos', null, h.sub()); },
    async 'crear-lista'() {
      const nombre = valor('#em-nueva-lista');
      if (!nombre) return decir('Escribe el nombre de la lista.', 'error');
      h.limpiar();
      await set(push(ref(db, 'emailMarketing/listas')), { nombre, creadoEn: Date.now() });
      h.pintar();
      decir('Lista creada.', 'ok');
    },
    async 'segmento-nuevo'() {
      const nombre = valor('#em-seg-nombre');
      const condiciones = filtro.conds();
      if (!nombre) return decir('Escribe un nombre para el segmento.', 'error');
      if (!condiciones.length) return decir('Agrega al menos una condición con su valor.', 'error');
      await set(push(ref(db, 'emailMarketing/segmentos')), { nombre, condiciones, creadoEn: Date.now() });
      decir('Segmento guardado. Lo encuentras en Contactos › Segmentos.', 'ok');
    },
    async 'segmento-guardar'() {
      const nombre = valor('#em-seg-nombre');
      const condiciones = filtro.conds();
      if (!nombre || !condiciones.length) return decir('El segmento necesita nombre y al menos una condición.', 'error');
      await update(ref(db, `emailMarketing/segmentos/${abierta.segmento}`), { nombre, condiciones });
      decir('Segmento actualizado.', 'ok');
    },
    async 'segmento-eliminar'() {
      const s = segmentoAbierto();
      if (!s || !window.confirm(`¿Eliminar el segmento «${s.nombre}»? Los contactos no se tocan.`)) return;
      const id = abierta.segmento;
      h.irA('contactos', null, 'segmentos');
      await remove(ref(db, `emailMarketing/segmentos/${id}`));
    },
    async agregar() {
      const correo = valor('#em-uno').toLowerCase();
      if (!h.correoValido(correo)) return decir('Ese correo no es válido.', 'error');
      const valores = { nombre: valor('#em-uno-nombre'), apellido: valor('#em-uno-apellido'), telefono: valor('#em-uno-telefono'), pais: valor('#em-uno-pais') };
      const { nuevos } = await sumarContactos([{ correo, valores }]);
      h.pintar();
      decir(nuevos ? 'Contacto agregado.' : 'Ya existía: quedó en la lista y no se pisó ningún dato.', 'ok');
    },
    async importar() {
      const { personas, descartadas } = leerCsv(h.$('#em-csv').value, h.datos().campos, h.correoValido);
      if (!personas.length) return decir('No encontré correos válidos para importar.', 'error');
      const { nuevos, total } = await sumarContactos(personas);
      panelAbierto = '';
      h.pintar();
      decir(`Importados ${total}: ${nuevos} nuevos y ${total - nuevos} que ya existían.${descartadas ? ` Líneas sin correo válido: ${descartadas}.` : ''}`, 'ok');
    },
    'masivo-nada'() { seleccion = new Set(); repintarFilas(); },
    'masivo-todos'() { visibles().filas.forEach(([k]) => seleccion.add(k)); repintarFilas(); },
    'masivo-csv'() { exportar([...seleccion]); },
    async 'masivo-lista'() {
      const id = valor('#em-masivo-lista');
      if (!id) return decir('Elige a qué lista enviarlos.', 'error');
      const ahora = Date.now();
      const contactos = h.datos().contactos || {};
      const n = await enBloque((k, c) => {
        if (((contactos[k] || {}).listas || {})[id]) return;   // ya estaba: conserva su fecha
        c[`${k}/listas/${id}`] = true;
        c[`${k}/listasEn/${id}`] = ahora;
      });
      decir(`${personas(n)} agregado${n === 1 ? '' : 's'} a «${h.nombreLista(id)}».`, 'ok');
    },
    async 'masivo-quitar'() {
      if (!abierta || !abierta.lista || !window.confirm(`¿Quitar ${personas(seleccion.size)} de esta lista? Siguen existiendo en Todos.`)) return;
      const lid = abierta.lista;
      const n = await enBloque((k, c) => { ['listas', 'listasEn', 'porFormulario'].forEach((n2) => { c[`${k}/${n2}/${lid}`] = null; }); });
      seleccion = new Set();
      decir(`${personas(n)} quitado${n === 1 ? '' : 's'} de la lista.`, 'ok');
    },
    async 'masivo-baja'() {
      if (!window.confirm(`¿Desuscribir a ${personas(seleccion.size)}? No volverán a recibir correos.`)) return;
      const ahora = Date.now();
      const n = await enBloque((k, c) => { c[`${k}/estado`] = 'baja'; c[`${k}/estadoEn`] = ahora; });
      decir(`${personas(n)} desuscrito${n === 1 ? '' : 's'}.`, 'ok');
    },
    async 'masivo-eliminar'() {
      if (!window.confirm(`¿Eliminar ${personas(seleccion.size)}? No se puede deshacer.`)) return;
      const n = await enBloque((k, c) => { c[k] = null; });
      seleccion = new Set();
      decir(`${personas(n)} eliminado${n === 1 ? '' : 's'}.`, 'ok');
    }
  };

  return {
    acciones, reiniciar, htmlContactos, htmlCampanas,
    verCampanas(f) { filtroCampana = f; },
    // Devuelven true si el cambio era de estas pantallas (no cuenta como «sin guardar»).
    alEscribir(el) {
      if (filtro.alEscribir(el)) return true;
      if (el.id === 'em-seg-nombre') return true;
      if (el.id !== 'em-buscar') return !!el.dataset.columna;
      buscado = el.value;
      pagina = 0;
      repintarFilas();
      return true;
    },
    alCambiar(el) {
      if (filtro.alCambiar(el)) return true;
      if (el.id === 'em-estado-sel') { estado = el.value; pagina = 0; repintarFilas(); return true; }
      if (el.id === 'em-porpagina') { porPagina = Number(el.value) || 50; pagina = 0; repintarFilas(); return true; }
      if (el.id === 'em-masivo-lista') return true;
      if (el.dataset.sel || el.dataset.selPagina) {
        if (el.dataset.sel) { if (el.checked) seleccion.add(el.dataset.sel); else seleccion.delete(el.dataset.sel); }
        else visibles().filas.slice(pagina * porPagina, (pagina + 1) * porPagina).forEach(([k]) => { if (el.checked) seleccion.add(k); else seleccion.delete(k); });
        repintarFilas();
        return true;
      }
      if (!el.dataset.columna) return false;
      const marcadas = [...h.caja().querySelectorAll('[data-columna]')].filter((x) => x.checked).map((x) => x.dataset.columna);
      try { localStorage.setItem(GUARDADAS, JSON.stringify(marcadas)); } catch (e) { /* sin almacenamiento */ }
      repintarFilas();
      return true;
    }
  };
}
