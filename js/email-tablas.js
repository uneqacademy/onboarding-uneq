/* ============================================================
   email-tablas.js — Email Marketing: Contactos (matriz con columnas a elección), Listas y Campañas
   ============================================================
   Las aperturas y los clics los cuenta el servidor (emailMarketing/metricas/{correo}) cuando Amazon está
   conectado con su conjunto de configuración y su cola; un correo medido lleva «seguimiento: true».
   Las columnas elegidas se guardan en este navegador. Las pantallas las monta email-marketing.js (ayudas en «h»). */

import { db } from './firebase-config.js';
import { ref, set, update, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { fusionar, valorDe, slug } from './email-contactos.js';

const SEGMENTOS = [['activo', 'Activos'], ['baja', 'Suscripciones canceladas'], ['rebote', 'Rebotados'], ['queja', 'Denuncias de spam'], ['noconfirmado', 'No confirmados'], ['todos', 'Todos']];
export const ESTADOS_CONTACTO = { activo: 'Activo', baja: 'Suscripción cancelada', rebote: 'Rebotado', queja: 'Denuncia de spam', noconfirmado: 'No confirmado' };
const FILTROS_CAMPANA = [['enviadas', 'Enviadas'], ['programadas', 'Programadas'], ['borradores', 'Borradores'], ['todas', 'Todas']];
const POR_DEFECTO = ['nombre', 'apellido', 'telefono', 'pais'];
const POR_PAGINA = 100;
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
  let segmento = 'activo';
  let buscado = '';
  let pagina = 0;
  let abierta = null;        // lista abierta en la pestaña Listas
  let panelAbierto = '';     // agregar | importar | columnas
  let filtroCampana = 'enviadas';

  function reiniciar() { segmento = 'activo'; buscado = ''; pagina = 0; abierta = null; panelAbierto = ''; }

  const fecha = (ms) => (ms ? new Date(ms).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const campos = () => lista(h.datos().campos).sort(([, a], [, b]) => (a.creadoEn || 0) - (b.creadoEn || 0));
  const numero = (n) => Number(n || 0).toLocaleString('es-CL');
  const porciento = (parte, total) => (total ? `${(Math.round((parte / total) * 1000) / 10).toLocaleString('es-CL')} %` : '—');
  const fichas = (opciones, activa, act, cuenta) => `<div class="em-segmentos">${opciones.map(([k, n]) => `<button type="button" class="${k === activa ? 'is-active' : ''}" data-act="${act}" data-id="${k}" aria-pressed="${k === activa}">${n} <span>${numero(cuenta(k))}</span></button>`).join('')}</div>`;

  /* ---------------- Matriz de contactos ---------------- */

  const disponibles = () => [['nombre', 'Nombre'], ['apellido', 'Apellido'], ['telefono', 'Teléfono'], ...campos().map(([id, c]) => [id, c.nombre]),
    ['_listas', 'Listas'], ['_origen', 'Origen'], ['_alta', 'Fecha de alta'], ['_estado', 'Estado']];

  function elegidas() {
    let ids = POR_DEFECTO;
    try { const g = JSON.parse(localStorage.getItem(GUARDADAS)); if (Array.isArray(g)) ids = g; } catch (e) { /* sin almacenamiento: por defecto */ }
    return disponibles().filter(([id]) => ids.includes(id));
  }

  function celda(c, id) {
    if (id === '_listas') return Object.keys(c.listas || {}).map(h.nombreLista).filter(Boolean).join(', ');
    if (id === '_origen') return c.permiso || '';
    if (id === '_alta') return c.creadoEn ? fecha(c.creadoEn) : '';
    if (id === '_estado') return ESTADOS_CONTACTO[c.estado] || c.estado;
    return valorDe(c, id);
  }

  // Los de la lista abierta (o todos), en orden de llegada.
  const universo = () => lista(h.datos().contactos).filter(([, c]) => !abierta || (c.listas && c.listas[abierta]))
    .sort(([a, x], [b, y]) => (x.creadoEn || 0) - (y.creadoEn || 0) || a.localeCompare(b));

  function htmlFilas() {
    const todos = universo();
    const q = buscado.trim().toLowerCase();
    const filas = todos.filter(([, c]) => segmento === 'todos' || c.estado === segmento)
      .filter(([, c]) => !q || `${c.correo} ${c.nombre || ''} ${c.apellido || ''} ${c.telefono || ''} ${Object.values(c.datos || {}).join(' ')}`.toLowerCase().includes(q));
    const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
    pagina = Math.min(pagina, paginas - 1);
    const cols = elegidas();
    if (segmento === 'todos' && !cols.some(([id]) => id === '_estado')) cols.push(['_estado', 'Estado']);
    const cuerpo = filas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map(([id, c], i) => `<tr data-act="ficha-abrir" data-id="${esc(id)}">
        <td class="em-num">${pagina * POR_PAGINA + i + 1}</td>
        <td><button type="button" class="em-enlace" data-act="ficha-abrir" data-id="${esc(id)}">${esc(c.correo)}</button>${c.versiones ? '<span class="em-punto" title="Tiene datos distintos guardados">●</span>' : ''}</td>
        ${cols.map(([col]) => `<td>${esc(celda(c, col))}</td>`).join('')}</tr>`).join('');
    return `${fichas(SEGMENTOS, segmento, 'segmento', (k) => (k === 'todos' ? todos.length : todos.filter(([, c]) => c.estado === k).length))}
      ${filas.length ? `<div class="em-matriz"><table><thead><tr><th class="em-num">#</th><th>Correo</th>${cols.map(([, n]) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table></div>
        <div class="em-paginas"><span>Contactos: ${numero(filas.length)}</span>${paginas > 1 ? `${boton('pagina', '← Anterior', 'btn--ghost', `data-id="-1" ${pagina ? '' : 'disabled'}`)}<span>Página ${pagina + 1} de ${paginas}</span>${boton('pagina', 'Siguiente →', 'btn--ghost', `data-id="1" ${pagina < paginas - 1 ? '' : 'disabled'}`)}` : ''}</div>`
    : '<p class="em-vacio">No hay contactos en esta vista.</p>'}`;
  }

  const repintarFilas = () => { const el = h.$('#em-tabla'); if (el) el.innerHTML = htmlFilas(); };

  const permiso = () => `
    ${campo('¿De dónde vienen estos contactos?', entrada('em-permiso', '', 'maxlength="150" placeholder="Ej.: inscritos a la clase de octubre"'))}
    <label class="em-casilla"><input type="checkbox" id="em-acepto"> Estas personas aceptaron recibir correos de UNEQ.</label>`;
  const destino = () => campo('A la lista', `<select id="em-destino">${opcionesListas(abierta || '', 'Elige una lista…')}</select>`);

  function htmlPanel() {
    if (panelAbierto === 'columnas') {
      const si = new Set(elegidas().map(([id]) => id));
      return panel('Columnas que quiero ver', `<div class="em-columnas"><label class="em-casilla"><input type="checkbox" checked disabled> Correo (siempre)</label>
        ${disponibles().map(([id, n]) => `<label class="em-casilla"><input type="checkbox" data-columna="${esc(id)}"${si.has(id) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div>
        <p class="em-ayuda">Se recuerdan en este navegador. Para crear campos nuevos, ve a Ajustes.</p>`);
    }
    if (panelAbierto !== 'agregar' && panelAbierto !== 'importar') return '';
    if (!lista(h.datos().listas).length) return '<p class="em-vacio">Primero crea una lista en la pestaña Listas.</p>';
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

  function htmlContactos() {
    const abre = (id, n) => boton('panel', n, panelAbierto === id ? 'btn--ghost is-active' : 'btn--ghost', `data-id="${id}"`);
    return `<div class="em-acciones">${abre('agregar', 'Agregar contacto')}${abre('importar', 'Importar')}${abre('columnas', 'Columnas')}${boton('sincronizar', 'Revisar bajas y rebotes')}</div>
      ${htmlPanel()}
      <div class="em-linea"><input id="em-buscar" type="search" placeholder="Buscar por correo, nombre, teléfono…" value="${esc(buscado)}"></div>
      <div id="em-tabla">${htmlFilas()}</div>`;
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
      ['nombre', 'apellido', 'telefono'].forEach((k) => { if (c[k] && c[k] !== antes[k]) cambios.push([`${clave}/${k}`, c[k]]); });
      Object.keys(c.datos || {}).forEach((k) => { if (c.datos[k] !== valorDe(antes, k)) cambios.push([`${clave}/datos/${k}`, c.datos[k]]); });
      Object.keys(c.versiones || {}).forEach((k) => { if (!(antes.versiones || {})[k]) cambios.push([`${clave}/versiones/${k}`, c.versiones[k]]); });
    });
    h.limpiar();
    for (let i = 0; i < cambios.length; i += 500) await update(ref(db, 'emailMarketing/contactos'), Object.fromEntries(cambios.slice(i, i + 500)));
    return { nuevos, total: juntos.size };
  }

  /* ---------------- Listas ---------------- */

  const suscriptores = (id) => lista(h.datos().contactos).filter(([, c]) => c.estado === 'activo' && c.listas && c.listas[id]).length;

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

  function htmlListas() {
    if (abierta && (h.datos().listas || {})[abierta]) {
      const l = h.datos().listas[abierta];
      return `<div class="em-acciones">${boton('lista-volver', '← Todas las listas')}</div>
        <div class="em-estado"><strong>${esc(l.nombre)}</strong><span>Creada el ${fecha(l.creadoEn)} · Suscriptores: ${numero(suscriptores(abierta))}</span></div>
        ${htmlContactos()}`;
    }
    abierta = null;
    const todas = lista(h.datos().listas).sort(([, a], [, b]) => (b.creadoEn || 0) - (a.creadoEn || 0));
    return `<div class="em-linea">${entrada('em-nueva-lista', '', 'maxlength="80" placeholder="Nombre de la lista nueva"')}${boton('crear-lista', 'Crear lista', 'btn--primary')}</div>
      ${sinMedir()}
      ${todas.length ? `<div class="em-matriz"><table><thead><tr><th>Lista</th><th>Creada</th><th class="em-cifra">Suscriptores</th><th class="em-cifra">Tasa de apertura</th><th class="em-cifra">Tasa de clics</th></tr></thead>
        <tbody>${todas.map(([id, l]) => { const t = cifras(id); return `<tr data-act="lista-abrir" data-id="${esc(id)}">
          <td><button type="button" class="em-enlace" data-act="lista-abrir" data-id="${esc(id)}">${esc(l.nombre)}</button></td><td>${fecha(l.creadoEn)}</td>
          <td class="em-cifra">${numero(suscriptores(id))}</td><td class="em-cifra">${porciento(t.aperturas, t.enviados)}</td><td class="em-cifra">${porciento(t.clics, t.enviados)}</td></tr>`; }).join('')}</tbody></table></div>`
    : '<p class="em-vacio">Todavía no hay listas. Crea la primera.</p>'}`;
  }

  /* ---------------- Campañas ---------------- */

  const grupoDe = (c) => (c.estado === 'enviado' || c.estado === 'enviando' || c.resultado?.enviados ? 'enviadas' : c.estado === 'programado' ? 'programadas' : 'borradores');
  const cuando = (c) => c.enviadoEn || c.programadoEn || c.sugeridoEn || c.creadoEn || 0;

  function htmlCampanas() {
    const todas = lista(h.datos().correos).sort(([, a], [, b]) => cuando(b) - cuando(a));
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
        <td><button type="button" class="em-enlace" data-act="abrir" data-id="${esc(id)}">${esc(c.asunto || 'Sin asunto')}</button><small>${esc(h.detalleDe(c))}</small></td>
        <td>${h.chip(c.estado)}</td><td>${fecha(cuando(c))}</td><td>${esc(h.nombreLista(c.listaId))}</td>
        <td class="em-cifra">${r ? numero(r.enviados) : '—'}</td><td class="em-cifra">${cifra(m.aperturas)}</td><td class="em-cifra">${cifra(m.clics)}</td>
        <td class="em-cifra">${medido ? porciento(m.clics || 0, m.aperturas) : '—'}</td></tr>`;
    };
    return `<div class="em-acciones">${boton('nuevo', 'Escribir un correo', 'btn--ghost')}${boton('ir-crear', '✨ Crea con IA', 'btn--primary')}</div>
      ${fichas(FILTROS_CAMPANA, filtroCampana, 'filtro-campana', (k) => (k === 'todas' ? todas.length : todas.filter(([, c]) => grupoDe(c) === k).length))}
      ${filtroCampana === 'enviadas' ? sinMedir() : ''}
      ${[...secuencias].map(([id, s]) => `<div class="em-estado"><span>Secuencia · ${esc(s.nombre)}</span>${boton('programar-secuencia', `Programar secuencia (${s.n})`, 'btn--primary', `data-id="${esc(id)}"`)}</div>`).join('')}
      ${filas.length ? `<div class="em-matriz"><table><thead><tr><th>Campaña</th><th>Estado</th><th>Fecha</th><th>Lista</th><th class="em-cifra">Destinatarios</th><th class="em-cifra">Aperturas</th><th class="em-cifra">Clics</th><th class="em-cifra" title="De quienes abrieron, cuántos hicieron clic">CTOR</th></tr></thead><tbody>${filas.map(fila).join('')}</tbody></table></div>`
    : `<p class="em-vacio">${filtroCampana === 'enviadas' ? 'Todavía no has enviado campañas. Tus borradores están en «Borradores».' : 'No hay correos en esta vista.'}</p>`}`;
  }

  /* ---------------- Acciones ---------------- */

  const acciones = {
    segmento(b) { segmento = b.dataset.id; pagina = 0; repintarFilas(); },
    pagina(b) { pagina = Math.max(0, pagina + Number(b.dataset.id)); repintarFilas(); },
    panel(b) { panelAbierto = panelAbierto === b.dataset.id ? '' : b.dataset.id; h.limpiar(); h.pintar(); },
    'filtro-campana'(b) { filtroCampana = b.dataset.id; h.pintar(); },
    'lista-abrir'(b) { if (h.irA('listas')) { abierta = b.dataset.id; h.pintar(); } },
    'lista-volver'() { h.irA('listas'); },
    async 'crear-lista'() {
      const nombre = valor('#em-nueva-lista');
      if (!nombre) return decir('Escribe el nombre de la lista.', 'error');
      h.limpiar();
      await set(push(ref(db, 'emailMarketing/listas')), { nombre, creadoEn: Date.now() });
      h.pintar();
      decir('Lista creada.', 'ok');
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
    }
  };

  return {
    acciones, reiniciar, htmlContactos, htmlListas, htmlCampanas,
    verCampanas(filtro) { filtroCampana = filtro; },
    // Devuelven true si el cambio era de estas pantallas (no cuenta como «sin guardar»).
    alEscribir(el) {
      if (el.id !== 'em-buscar') return !!el.dataset.columna;
      buscado = el.value;
      pagina = 0;
      repintarFilas();
      return true;
    },
    alCambiar(el) {
      if (!el.dataset.columna) return false;
      const marcadas = [...h.caja().querySelectorAll('[data-columna]')].filter((x) => x.checked).map((x) => x.dataset.columna);
      try { localStorage.setItem(GUARDADAS, JSON.stringify(marcadas)); } catch (e) { /* sin almacenamiento */ }
      repintarFilas();
      return true;
    }
  };
}
