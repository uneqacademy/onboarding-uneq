/* ============================================================
   gamificacion-puntos.js — acciones que dan puntos en el ranking.
   Los valores de aquí son los iniciales; el director los edita en
   Configuración (configuracion/gamificacion/puntos). El cálculo real
   lo hace la función actualizarRankingProgramado (repo de funciones),
   que tiene esta misma tabla como respaldo.
   tope = máximo de veces por día que suma esa acción (0 = sin tope).
   topeEditable: false cuando la acción ya tiene un límite natural.
   desde / hasta = primer y último mes ("AAAA-MM") en que rige la acción.
   ============================================================ */

// Mientras Contenidos no esté abierto a los alumnos, sus acciones no se muestran en "Cómo sumar puntos".
// Cuando se abra la sección a los alumnos, cambiar a true.
export const CONTENIDOS_ABIERTO_A_ALUMNOS = true;

// Desde este mes los puntos en vivo dependen del programa (igual que MES_VIVO_POR_PROGRAMA en la función).
const VIVO_ANTES = { hasta: '2026-12' };
const VIVO_AHORA = { desde: '2027-01' };

export const ACCIONES_PUNTOS = [
  { clave: 'hito', etiqueta: 'Publicar un hito', puntos: 20, tope: 0, topeEditable: true },
  { clave: 'presentacion', etiqueta: 'Presentación aprobada', puntos: 30, tope: 0, topeEditable: false },
  { clave: 'historia', etiqueta: 'Publicar una Historia real', puntos: 30, tope: 0, topeEditable: true },
  { clave: 'preguntaComunidad', etiqueta: 'Publicar una Pregunta de la Comunidad', puntos: 10, tope: 3, topeEditable: true },
  { clave: 'preguntaBox', etiqueta: 'Hacer una pregunta al BOX', puntos: 5, tope: 3, topeEditable: true, hasta: '2026-12' },
  { clave: 'comentario', etiqueta: 'Comentar en una publicación de otro alumno', puntos: 3, tope: 5, topeEditable: true },
  { clave: 'reaccionRecibida', etiqueta: 'Recibir un ❤️ en tu publicación', puntos: 1, tope: 10, topeEditable: true },
  { clave: 'comentarioRecibido', etiqueta: 'Recibir un comentario en tu publicación', puntos: 2, tope: 10, topeEditable: true },
  { clave: 'entrada', etiqueta: 'Entrar a la app (una vez al día)', puntos: 1, tope: 1, topeEditable: false },
  { clave: 'compartir', etiqueta: 'Compartir una publicación por WhatsApp', puntos: 2, tope: 3, topeEditable: true },
  { clave: 'asistenciaVivo', etiqueta: 'Asistir a una mentoría o sesión en vivo (la registra el mentor)', puntos: 20, tope: 0, topeEditable: true, ...VIVO_ANTES },
  { clave: 'preguntaVivo', etiqueta: 'Dejar una pregunta antes de una mentoría o sesión en vivo (solo suma si asistes: asistir 20 + pregunta 10 = 30)', puntos: 10, tope: 0, topeEditable: false, ...VIVO_ANTES },
  { clave: 'asistenciaVivoOpen', etiqueta: 'OPEN: asistir a una sesión en vivo (la registra quien la dicta)', puntos: 24, tope: 0, topeEditable: false, ...VIVO_AHORA },
  { clave: 'preguntaVivoOpen', etiqueta: 'OPEN: dejar una pregunta antes de la sesión (solo suma si asistes)', puntos: 12, tope: 0, topeEditable: false, ...VIVO_AHORA },
  { clave: 'asistenciaVivoOtros', etiqueta: 'BEGIN, NEXT y eXIT: asistir a una mentoría o sesión en vivo (la registra quien la dicta)', puntos: 10, tope: 0, topeEditable: false, ...VIVO_AHORA },
  { clave: 'preguntaVivoOtros', etiqueta: 'BEGIN, NEXT y eXIT: dejar una pregunta antes de la sesión (solo suma si asistes)', puntos: 5, tope: 0, topeEditable: false, ...VIVO_AHORA },
  { clave: 'fase', etiqueta: 'Pasar de fase', puntos: 50, tope: 0, topeEditable: false },
  // Contenidos (clases). Entre estas cuatro hay un tope diario conjunto de 30 puntos (lo aplica el servidor).
  { clave: 'claseConcluida', etiqueta: 'Concluir una lección (cada una cuenta una vez; hay que haber visto al menos el 70% del video)', puntos: 5, tope: 5, topeEditable: true, deContenidos: true },
  { clave: 'comentarioClase', etiqueta: 'Comentar en una lección (mínimo 15 letras)', puntos: 3, tope: 5, topeEditable: true, deContenidos: true },
  { clave: 'comentarioClaseRecibido', etiqueta: 'Recibir una respuesta a tu comentario de una lección', puntos: 1, tope: 5, topeEditable: true, deContenidos: true },
  { clave: 'valoracionClase', etiqueta: 'Valorar una lección con estrellas (una vez por lección)', puntos: 1, tope: 3, topeEditable: true, deContenidos: true },
  { clave: 'tiempoVideo', etiqueta: 'Ver video de las lecciones (cada 5 minutos realmente vistos)', puntos: 1, tope: 8, topeEditable: true, deContenidos: true },
  { clave: 'moduloCompleto', etiqueta: 'Completar un módulo entero (con 2 lecciones o más)', puntos: 25, tope: 0, topeEditable: false, deContenidos: true }
];

// Mes actual "AAAA-MM" en hora de Chile.
function mesDeHoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
}

// Mezcla lo guardado con los valores iniciales (lo que falte o venga mal usa el inicial).
// Solo entrega las acciones que rigen en el mes indicado.
export function tablaPuntos(guardada, mes = mesDeHoy()) {
  return ACCIONES_PUNTOS.filter(a => (!a.desde || mes >= a.desde) && (!a.hasta || mes <= a.hasta)).map(a => {
    const g = (guardada && guardada[a.clave]) || {};
    return {
      ...a,
      puntos: typeof g.puntos === 'number' && g.puntos >= 0 ? g.puntos : a.puntos,
      tope: typeof g.tope === 'number' && g.tope >= 0 ? g.tope : a.tope
    };
  });
}
