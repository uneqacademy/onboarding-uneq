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
  pendiente: 'Pendiente', proceso: 'En proceso', revision: 'En revisión', correcciones: 'Con correcciones', aprobado: 'Aprobado'
};
// Los que puede poner quien hace la tarea; "Con correcciones" y "Aprobado" los decide quien revisa.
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
export const atrasada = (t) => !!t.fechaEntrega && t.fechaEntrega < hoyChile() && !['aprobado', 'revision'].includes(t.estado);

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
