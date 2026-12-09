/* ============================================================
   tareas-comun.js — lo que comparten "Mis tareas" (tareas.js) y Estrategias (equipo y seguimiento).
   Datos:
   · equipoTareas/miembros/{claveCorreo}  → { nombre, correo, cargo, activo }
   · tareas/lista/{id}                    → una tarea; `responsable` es la claveCorreo de quien la hace
   · tareas/aplicaciones/{id}             → cada vez que se aplica una estrategia (con su fecha clave)
   La persona se reconoce por su CORREO: cualquier cuenta de la app con ese correo ve sus tareas.
   ============================================================ */
import { escaparHtml } from './util-html.js';

const esc = escaparHtml;

export const claveCorreo = (correo) => String(correo || '').trim().toLowerCase().replace(/\./g, ',');
export const correoValido = (correo) => /^[^\s@#$\[\]/]+@[^\s@#$\[\]/]+\.[^\s@#$\[\]/]+$/.test(correo);

export const ESTADOS = {
  pendiente: 'Pendiente', proceso: 'En proceso', revision: 'En revisión', correcciones: 'Con correcciones', aprobado: 'Aprobado', completado: 'Completado'
};
// Los que puede poner quien hace la tarea; "Con correcciones" y "Aprobado" los decide quien revisa. "Completado" lo marca
// quien hizo la tarea, solo después de que esté aprobada y con los ajustes hechos.
export const ESTADOS_RESPONSABLE = ['pendiente', 'proceso', 'revision'];

export const PASOS = {
  imagenes: ['Texto de la imagen', 'Diseño', 'Entrega del archivo'],
  videos: ['Guion', 'Grabación', 'Edición', 'Entrega del archivo'],
  textos: ['Redacción', 'Ortografía y formato', 'Entrega'],
  manual: []
};
export const NOMBRE_TIPO = { imagenes: 'Imágenes', videos: 'Videos', textos: 'Textos', manual: 'Otra tarea' };
export const NOMBRE_ETAPA = { atraccion: 'Atracción', conexion: 'Conexión', encuentro: 'Encuentro', venta: 'Venta' };

export const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

export function sumarDias(fecha, dias) {
  if (!fecha || dias === undefined || dias === null || dias === '') return '';
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(dias));
  return d.toISOString().slice(0, 10);
}

export const fechaCorta = (f) => (f ? f.split('-').reverse().join('-') : 'Sin fecha');
export const atrasada = (t) => !!t.fechaEntrega && t.fechaEntrega < hoyChile() && !['aprobado', 'revision', 'completado'].includes(t.estado);

export const ordenarTareas = (pares) => pares.sort((a, b) =>
  String(a[1].fechaEntrega || '9999').localeCompare(String(b[1].fechaEntrega || '9999')) || String(a[1].titulo).localeCompare(String(b[1].titulo), 'es', { numeric: true }));

export const insignias = (t) =>
  `<span class="badge tar-estado tar-estado--${esc(t.estado)}">${esc(ESTADOS[t.estado] || t.estado)}</span>${atrasada(t) ? ' <span class="badge badge--impaga">Atrasada</span>' : ''}`;

// Lo que el Laboratorio UNEQ creó para esta tarea (lo copia el servidor).
export const htmlContenido = (t) => (t.contenido
  ? `<details class="tar-contenido"><summary><strong>Contenido del Laboratorio UNEQ</strong> <span class="text-soft">${esc((t.laboratorio || {}).generadas || '')} creadas</span></summary><div>${conEnlaces(t.contenido)}</div></details>`
  : '');

// Texto de entrega: si trae un enlace http(s), queda clicable.
export const conEnlaces = (texto) => esc(texto || '').replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

/* ---------- Tareas con entregables (Copy) ---------- */
const lista = (x) => (Array.isArray(x) ? x : Object.values(x || {})).filter((v) => v !== null && v !== undefined);
// [{t:'Ángulo 1', items:['…']}] con la clave g{i}_{j} que usa pasosHechos.
export const gruposDe = (t) => lista(t.grupos).map((g, i) => ({ t: String(g.t || ''), items: lista(g.items).map((texto, j) => ({ clave: 'g' + i + '_' + j, texto: String(texto) })) }));
export function avanceDe(t) {
  const hechos = t.pasosHechos || {};
  const todos = gruposDe(t).flatMap((g) => g.items);
  return { hechos: todos.filter((x) => hechos[x.clave]).length, total: todos.length };
}
export const htmlProgreso = (t) => {
  const { hechos, total } = avanceDe(t);
  if (!total) return '';
  const pct = Math.round((hechos / total) * 100);
  return `<div class="tar-progreso" title="${pct}%"><div class="tar-progreso__barra" style="width:${pct}%"></div></div><p class="text-soft tar-progreso__texto">${hechos} de ${total} entregables listos</p>`;
};
// editable: casillas para marcar; si no, solo se muestra cuáles están hechas.
export function htmlEntregables(t, editable) {
  const hechos = t.pasosHechos || {};
  return gruposDe(t).map((g) => {
    const listos = g.items.filter((x) => hechos[x.clave]).length;
    return `<details class="tar-grupo"><summary><strong>${esc(g.t)}</strong> <span class="badge">${listos}/${g.items.length}</span></summary><div class="tar-grupo__items">${g.items.map((x) => editable
      ? `<label class="tar-paso"><input type="checkbox" data-paso="${x.clave}"${hechos[x.clave] ? ' checked' : ''}> ${esc(x.texto)}</label>`
      : `<div class="tar-paso">${hechos[x.clave] ? '☑' : '☐'} ${esc(x.texto)}</div>`).join('')}</div></details>`;
  }).join('');
}
export const htmlIndicaciones = (t) => (t.indicaciones ? `<div class="tar-indicaciones"><strong>Indicaciones generales</strong><p>${esc(t.indicaciones)}</p></div>` : '');
// Link directo al lugar de la app donde se trabaja la tarea, más el link al documento externo si lo hay.
export const htmlRecurso = (t) => (t.seccion || t.enlace
  ? `<div class="tar-recurso">${t.seccion ? `<button type="button" class="btn btn--ghost est-mini" data-ir="${esc(t.seccion)}">Ir a ${esc(t.recurso || 'la sección')} →</button>` : ''}${t.enlace ? ` <a class="btn btn--ghost est-mini" href="${esc(enlaceHttp(t.enlace))}" target="_blank" rel="noopener noreferrer">Abrir documento ↗</a>` : ''}</div>`
  : '');
export const enlaceHttp = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '#');
export function irAlRecurso(seccion) {
  const clic = (q) => document.querySelector(q)?.click();
  if (seccion === 'email') clic('#sidebar .nav-item[data-nav="sub-email"]');
  else {
    clic('#sidebar .nav-item[data-nav="laboratorio-uneq"]');
    if (seccion === 'web') clic('[data-tab-contenido="web"]');
  }
}
