/* Qué está pendiente para un mentor o copiloto (lo usa la campanita). Solo cálculo, sin lecturas. */

// Las sesiones pasadas se avisan solo dentro de este plazo, para no arrastrar historia antigua.
const DIAS_PENDIENTE = 30;

const fechaCorta = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(f || '') ? `${f.slice(8)}-${f.slice(5, 7)}` : 'sin fecha');
const plural = (n, uno, varios) => (n === 1 ? uno : varios);
const diasDesde = (fecha, hoy) => Math.round((Date.parse(hoy) - Date.parse(fecha)) / 86400000);

function deSesiones({ preguntas, sesiones, asistencia }, hoy, seccion, destino) {
  const avisos = [];
  Object.entries(sesiones || {})
    .sort((a, b) => String(a[1].fecha || '').localeCompare(String(b[1].fecha || '')))
    .forEach(([id, s]) => {
      if (!s || s.estado === 'no_dictada') return;
      const dias = diasDesde(s.fecha, hoy);
      if (!(dias <= DIAS_PENDIENTE)) return;           // también descarta las sin fecha
      const porVer = Object.entries((preguntas || {})[id] || {}).filter(([, p]) => p && !p.revisada).map(([pid]) => `vivo-${pid}`);
      const sinRevisar = porVer.length;
      if (sinRevisar) {
        avisos.push({ texto: `❓ ${sinRevisar} ${plural(sinRevisar, 'pregunta', 'preguntas')} por revisar para tu sesión del ${fechaCorta(s.fecha)}`, seccion, destino, ids: porVer });
      }
      if (dias <= 0) return;                            // hoy o a futuro: todavía no se le pide nada más
      const faltan = [];
      if (!Object.keys((asistencia || {})[id] || {}).length) faltan.push('marcar la asistencia');
      if (!s.resumenUrl && !s.sesion) faltan.push('subir la sesión');
      if (faltan.length) avisos.push({ texto: `📋 Sesión del ${fechaCorta(s.fecha)}: falta ${faltan.join(' y ')}`, seccion, destino, ids: [`falta-${id}`] });
    });
  return avisos;
}

// Un aviso está sin ver mientras traiga algo que todavía no se ha abierto (una pregunta nueva lo vuelve a contar).
export const sinVer = (aviso, vistos) => aviso.ids.some((id) => !vistos.has(id));

export function pendientesMentor({ box, preguntas, sesiones, asistencia }, hoy) {
  const delBox = Object.entries(box || {}).filter(([, p]) => p && p.respuesta && (p.respuesta.estadoRevision || 'sin_revisar') === 'sin_revisar').map(([id]) => `box-${id}`);
  const porRevisar = delBox.length;
  const avisos = porRevisar
    ? [{ texto: `💬 ${porRevisar} ${plural(porRevisar, 'respuesta', 'respuestas')} del BOX Inteligente por revisar`, seccion: 'box-consultas', destino: 'box-mentor-contenido', ids: delBox }]
    : [];
  return avisos.concat(deSesiones({ preguntas, sesiones, asistencia }, hoy, 'mentorias-mentor', 'tabla-mentorias-body'));
}

export function pendientesCopiloto(datos, hoy) {
  return deSesiones(datos, hoy, 'dashboard', 'panel-sesiones-begin');
}
