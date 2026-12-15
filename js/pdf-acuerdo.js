/* ============================================================
   pdf-acuerdo.js
   Genera el Acuerdo de Prestación de Servicios de Mentoría real
   (texto legal completo de UNEQ) y lo sube a Firebase Storage en
   /acuerdos/{cicloId}.pdf, guardando la URL en
   acuerdosPago/{cicloId}/pdfUrl. Se dispara desde el botón del
   coach "Generar Acuerdo y Enviar a Revisión".

   Nota de diseño: los títulos de cláusula van en negrita; el
   texto DENTRO de los párrafos va en formato normal, sin
   negritas a media frase (mezclar negrita/normal en la misma
   línea con jsPDF requiere posicionamiento manual palabra por
   palabra — no cambia el contenido ni el valor legal).

   fecha_ingreso/fecha_egreso: como no existen aún en este punto
   del flujo (se fijan recién al marcar Firma Procesada), se usa
   la fecha de generación del documento como inicio estimado —
   NO se guarda en el ciclo, es solo para el texto del PDF.
   ============================================================ */

import { db, storage } from './firebase-config.js';
import { ref, get, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { jsPDF } from "https://esm.sh/jspdf@4.2.1";
import { programaLabel } from './ciclos.js';

const MARGEN_X = 20;
const ANCHO_UTIL = 170;
const ALTO_MAX = 277;

function parsearMontoCLP(valor) {
  if (typeof valor === 'number') return valor;
  if (!valor) return 0;
  const limpio = valor.toString().replace(/\./g, '').replace(',', '.');
  return parseFloat(limpio) || 0;
}

function formatFechaLarga(fechaStr) {
  if (!fechaStr) return '—';
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(fechaStr + 'T00:00:00'));
}

function formatDireccion(dir) {
  if (!dir) return '—';
  const partes = [
    [dir.calle, dir.numero].filter(Boolean).join(' '),
    dir.departamento,
    dir.comuna,
    dir.region,
    dir.pais
  ].filter(Boolean);
  return partes.length ? partes.join(', ') : '—';
}

function capitalizar(texto) {
  if (!texto) return '';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/* --- Beneficios por programa (texto estático, tal cual lo definiste) --- */
const BENEFICIOS = {
  begin: {
    items: [
      'Contenido pregrabado de ejecución práctica — Nivel Inicial, para las 4 fases de la metodología 2E (acceso: 1 año)',
      'BOX Inteligente de consultas específicas por temática disponible 24/7, con Mentor IA, el cual es un CLON entrenado personalmente por el Mentor Humano especialista en esa temática. Las respuestas son revisadas y validadas por el mentor Humano y las complementa en caso de ser necesario (tiempo de respuesta: 10 segundos). Los alumnos podrán enviar hasta 5 preguntas por semana en total, con un máximo de 1 pregunta por Mentor — vigente durante el programa: 4 meses',
      'Comunidad Exclusiva en APP propia de UNEQ (acceso: 6 meses)',
      'Sesiones semanales grupales con copiloto de cabecera capacitado para revisar avances y resolver dudas de contenidos, además de responder preguntas previamente recibidas y algunas en vivo si el tiempo lo permite (vigente durante el programa: 4 meses)',
      '1 sesión mensual grupal con Maca y Felipe (vigente durante el programa: 4 meses)',
      'Acceso a Membresía ONE, con clases todos los miércoles a las 9:00 hrs (acceso: 4 meses)',
      'Acceso al Programa de Acompañamiento Sinergia (acceso: de por vida)',
      'Acceso al Curso Tu Cliente Soñado (acceso: de por vida)',
      'Grupo de WhatsApp exclusivo Begin (acceso: 6 meses)',
      'Grupo de WhatsApp Ex-Alumnos Begin (acceso: de por vida, una vez finalizado el programa)',
      'Plantillas prediseñadas listas para usar'
    ],
    duracion: 'Duración del programa (sesiones en vivo y BOX de consultas): 4 meses.',
    nota: null
  },
  next: {
    items: [
      'Contenido pregrabado de ejecución práctica — Nivel Inicial + Nivel Intermedio, para las 4 fases de la metodología 2E (acceso: de por vida)',
      'BOX Inteligente de consultas específicas por temática disponible 24/7, con Mentor IA, el cual es un CLON entrenado personalmente por el Mentor Humano especialista en esa temática. Las respuestas son revisadas y validadas por el mentor Humano y las complementa en caso de ser necesario (tiempo de respuesta: 10 segundos). Los alumnos podrán enviar hasta 8 preguntas por semana en total, con un máximo de 3 preguntas por Mentor — vigente durante el programa: 6 meses',
      'Comunidad Exclusiva en APP propia de UNEQ (vigente durante el programa: 6 meses)',
      'Copiloto personalizado disponible de Lunes a viernes de 9:00 a 18:00 hrs. por whatsapp, para accountability, motivación, guía para el consumo de contenidos y resolución de dudas sobre el funcionamiento del programa. (vigente durante el programa: 6 meses)',
      'Mentorías en vivo de lunes a viernes, con temáticas: Lunes Copywriting, Martes Mentalidad-Estrategia-Tráfico, Miércoles Identidad Visual y Redes Sociales, Jueves Ventas Energéticas, Viernes Gestión de Proyectos y Estructuración de Calendarios. Puedes enviar preguntas hasta 12 horas antes para cada sesión y serán respondidas de forma personalizada. (vigente durante el programa: 6 meses)',
      'Acceso a Membresía ONE, con clases todos los miércoles a las 9:00 hrs (acceso: 6 meses)',
      'Acceso al Programa de Acompañamiento Sinergia (acceso: de por vida)',
      'Acceso al Curso Tu Cliente Soñado (acceso: de por vida)',
      'Plantillas prediseñadas listas para usar',
      'Acceso a equipo del alumno, si lo requiere (hasta 2 personas)',
      'Grupo de WhatsApp UNEQ Mentoring (acceso: 6 meses)',
      'Grupo de WhatsApp Ex-Alumnos UNEQ Mentoring (acceso: de por vida, una vez finalizado el programa)',
      'Hotseat el primer martes de cada mes (acceso: 1 año)',
      'Acceso gratuito a todos los eventos online que realice la Academia (acceso: 1 año)',
      '1 acceso general al evento presencial Sinergia on Stage',
      'Agencia UNEQ creará la página de aterrizaje (Landing Page) y bienvenida para la SDV (Sesión de Validación), además del montaje de las campañas base en META ADS. No incluye por parte de UNEQ las modificaciones, optimizaciones, ni seguimiento de estos montajes. El alumno por su cuenta podrá editar esos archivos cuando lo desee.'
    ],
    duracion: 'Duración del programa (sesiones en vivo y BOX Inteligente de consultas): 6 meses.',
    nota: null
  },
  exit: {
    items: [
      'Contenido pregrabado de ejecución práctica — Nivel Básico, Intermedio y Avanzado, para las 4 fases de la metodología 2E (acceso: de por vida)',
      'BOX Inteligente de consultas específicas por temática disponible 24/7, con Mentor IA, el cual es un CLON entrenado personalmente por el Mentor Humano especialista en esa temática. Las respuestas son revisadas y validadas por el mentor Humano y las complementa en caso de ser necesario (tiempo de respuesta: 10 segundos). Los alumnos podrán enviar hasta 8 preguntas por semana en total, con un máximo de 3 preguntas por Mentor — vigente durante el programa: 12 meses',
      'Comunidad Exclusiva en APP propia de UNEQ (vigente durante el programa: 12 meses)',
      'Mentorías en vivo de lunes a viernes, con temáticas: Lunes Copywriting, Martes Mentalidad-Estrategia-Tráfico, Miércoles Identidad Visual y Redes Sociales, Jueves Ventas Energéticas, Viernes Gestión de Proyectos y Estructuración de Calendarios. Puedes enviar preguntas hasta 12 horas antes para cada sesión y serán respondidas de forma personalizada. (vigente durante el programa: 12 meses)',
      'Acceso a Membresía ONE, con clases todos los miércoles a las 9:00 hrs (acceso: 1 año)',
      'Acceso al Programa de Acompañamiento Sinergia (acceso: de por vida)',
      'Acceso al Curso Tu Cliente Soñado (acceso: de por vida)',
      'Plantillas prediseñadas listas para usar',
      'Acceso a equipo del alumno, si lo requiere (hasta 2 personas)',
      'Grupo de WhatsApp UNEQ Mentoring (vigente durante el programa: 1 año)',
      'Grupo de WhatsApp privado y exclusivo con Maca y Felipe (vigente durante el programa: 6 meses)',
      'Grupo de WhatsApp Ex-Alumnos UNEQ Mentoring (acceso: de por vida, una vez finalizado el programa)',
      '8 sesiones personalizadas en Zoom con Maca y Felipe, directo (deben utilizarse dentro de los primeros 6 meses del programa)',
      'Hotseat el primer martes de cada mes (acceso: 1 año)',
      'Acceso gratuito a todos los eventos online que realice la Academia (acceso: 1 año)',
      '2 accesos generales al evento presencial Sinergia on Stage',
      'Agencia UNEQ creará la página de aterrizaje (Landing Page) y bienvenida para la SDV (Sesión de Validación), además del montaje de las campañas base en META ADS. No incluye por parte de UNEQ las modificaciones, optimizaciones, ni seguimiento de estos montajes. El alumno por su cuenta podrá editar esos archivos cuando lo desee.'
    ],
    duracion: 'Duración del programa (sesiones en vivo y BOX Inteligente de consultas): 12 meses.',
    nota: '(En eXIT no se incluye Copiloto Personalizado; este es reemplazado por el acompañamiento directo de Maca y Felipe a través de WhatsApp privado y las 8 sesiones personalizadas en Zoom realizadas durante 6 meses desde el ingreso)'
  }
};

// OPEN: derivado de BEGIN según el texto definido por el equipo — sin la sesión mensual con
// Maca y Felipe ni Sinergia, una sola sesión semanal con el copiloto de cabecera, BOX de 3
// preguntas por semana y todo lo temporal en 2 meses.
BENEFICIOS.open = {
  items: BENEFICIOS.begin.items
    .filter(t => !t.includes('Maca y Felipe') && !t.includes('Sinergia'))
    .map(t => t
      .replace('hasta 5 preguntas por semana', 'hasta 3 preguntas por semana')
      .replace('Sesiones semanales grupales con copiloto', 'Sesión semanal grupal con copiloto')
      .replace(/\(acceso: (1 año|6 meses|4 meses)\)/g, '(acceso: 2 meses)')
      .replace(/\(vigente durante el programa: 4 meses\)/g, '(vigente durante el programa: 2 meses)')
      .replace(/vigente durante el programa: 4 meses$/, 'vigente durante el programa: 2 meses')
      .replace('exclusivo Begin', 'exclusivo Open')
      .replace('Ex-Alumnos Begin', 'Ex-Alumnos Open')),
  duracion: 'Duración del programa (BOX de consultas y sesiones con el copiloto de cabecera): 2 meses.',
  nota: null
};

/* --- Condiciones desde el 27-nov-2026 (ciclo.condiciones === 'v2'): todos los programas duran 12 meses.
   Lo que era "de por vida" se mantiene; los plazos de 2, 4 o 6 meses pasan a 12. Lo que es solo del
   primer tramo del acompañamiento de Maca y Felipe en eXIT (6 meses) no cambia. --- */
function a12Meses(texto, programa) {
  if (programa === 'exit' && texto.includes('privado y exclusivo con Maca y Felipe')) return texto;
  return texto
    .replace(/\((acceso|vigente durante el programa): (?:\d+ meses|1 año)\)/g, '($1: 12 meses)')
    .replace(/vigente durante el programa: \d+ meses$/, 'vigente durante el programa: 12 meses');
}

function beneficiosV2(programa) {
  if (programa === 'open') {
    return {
      items: BENEFICIOS.begin.items
        .filter(t => !t.includes('Maca y Felipe') && !t.includes('Sinergia'))
        .map(t => a12Meses(t
          .replace('hasta 5 preguntas por semana', 'hasta 3 preguntas por semana')
          .replace('Sesiones semanales grupales con copiloto', 'Sesión semanal grupal con copiloto')
          .replace('exclusivo Begin', 'exclusivo Open')
          .replace('Ex-Alumnos Begin', 'Ex-Alumnos Open'), 'open')),
      duracion: 'Duración del programa (BOX de consultas y sesiones con el copiloto de cabecera): 12 meses.',
      nota: null
    };
  }
  const base = BENEFICIOS[programa] || BENEFICIOS.begin;
  return {
    items: base.items.map(t => a12Meses(t, programa)),
    duracion: base.duracion.replace(/: \d+ meses\.$/, ': 12 meses.'),
    nota: base.nota
  };
}

const ORDINALES = ['PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO', 'SEXTO', 'SÉPTIMO', 'OCTAVO', 'NOVENO', 'DÉCIMO', 'UNDÉCIMO', 'DUODÉCIMO'];

// "cambio" (opcional, ver cambio-programa.js): { ciclo, acuerdo, desde } con los datos del contrato nuevo aún sin firmar.
export async function generarPdfAcuerdo(alumnoId, cicloId, cambio = null) {
  const [alumnoSnap, cicloSnap, acuerdoSnap] = await Promise.all([
    get(ref(db, `alumnos/${alumnoId}`)),
    get(ref(db, `ciclos/${cicloId}`)),
    get(ref(db, `acuerdosPago/${cicloId}`))
  ]);
  const alumno = alumnoSnap.exists() ? alumnoSnap.val() : {};
  const ciclo = { ...(cicloSnap.exists() ? cicloSnap.val() : {}), ...(cambio ? cambio.ciclo : {}) };
  const acuerdo = cambio ? cambio.acuerdo : (acuerdoSnap.exists() ? acuerdoSnap.val() : {});
  const moneda = acuerdo.moneda || 'CLP';

  // --- Socio/a: si el ciclo tiene más de una persona, el acuerdo se
  //     redacta y firma a nombre de ambas. ---
  const idsProyectoAcuerdo = Array.isArray(ciclo.alumnoIds) && ciclo.alumnoIds.length ? ciclo.alumnoIds : [alumnoId];
  const otrosSnaps = await Promise.all(idsProyectoAcuerdo.filter(id => id !== alumnoId).map(id => get(ref(db, `alumnos/${id}`))));
  const alumnosProyecto = [alumno, ...otrosSnaps.filter(s => s.exists()).map(s => s.val())];

  const esV2 = ciclo.condiciones === 'v2';           // acuerdo con las condiciones desde el 27-nov-2026
  const esUpgrade = !!ciclo.upgradeVitalicio;        // pasó (o está pasando) de OPEN anual a OPEN Vitalicio
  const esVitalicio = esV2 && ciclo.programa === 'open' && (ciclo.vitalicio === true || esUpgrade);
  const hoyStr = new Date().toISOString().slice(0, 10);
  const esMembresia = ciclo.modalidadPago === 'membresia';
  // Fechas reales del ciclo (ya escritas a mano en "Ciclo Actual") en
  // vez de inventar "hoy" — este era justo el bug: el PDF ignoraba lo
  // que ya se había cargado y usaba la fecha en que se generaba el
  // PDF. Membresía no tiene fecha de egreso fija (ver más abajo).
  const fechaIngresoEstimada = ciclo.fechaIngreso || hoyStr;
  const fechaEgresoEstimada = esMembresia ? null : ciclo.fechaEgreso;

  const montoTotal = parsearMontoCLP(acuerdo.montoTotal);
  const descuento = parsearMontoCLP(acuerdo.descuento);
  const abono = parsearMontoCLP(acuerdo.abono);
  const traspaso = parsearMontoCLP(acuerdo.traspaso);
  const saldo = Math.max(montoTotal - descuento - abono - traspaso, 0);

  const nombreCompleto = alumnosProyecto
    .map(a => `${a.nombre || ''} ${a.apellido || ''}`.trim())
    .filter(Boolean)
    .join(' y ');
  let nombreCoach = '—';
  if (ciclo.coachId) {
    const coachSnap = await get(ref(db, `usuarios/${ciclo.coachId}/nombre`));
    if (coachSnap.exists()) nombreCoach = coachSnap.val();
  }
  const clausulaCoach = ['begin', 'open'].includes(ciclo.programa)
    ? `El Alumno/a será acompañado/a durante este proceso por el Copiloto de Cabecera del programa ${ciclo.programa === 'open' ? 'OPEN' : 'BEGIN'}.`
    : `El Alumno/a será acompañado/a durante este proceso por su copiloto asignado/a, ${nombreCoach}.`;

  const doc = new jsPDF();
  let y = 22;

  function saltoDePaginaSiNecesario(altura) {
    if (y + altura > ALTO_MAX) {
      doc.addPage();
      y = 20;
    }
  }

  function parrafo(texto, { size = 10.5, style = 'normal', spacingAfter = 5, indentPrimeraLinea = 0 } = {}) {
    doc.setFontSize(size);
    doc.setFont('helvetica', style);
    const lineas = doc.splitTextToSize(texto, ANCHO_UTIL - indentPrimeraLinea);
    const alturaLinea = size * 0.42;
    lineas.forEach(linea => {
      saltoDePaginaSiNecesario(alturaLinea);
      doc.text(linea, MARGEN_X, y);
      y += alturaLinea;
    });
    y += spacingAfter;
  }

  function tituloSeccion(texto) {
    saltoDePaginaSiNecesario(12);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(texto, MARGEN_X, y);
    y += 7;
  }

  let nClausula = 0;
  function clausula(titulo) { tituloSeccion(`${ORDINALES[nClausula++]}: ${titulo}`); }

  function bullets(items) {
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'normal');
    const alturaLinea = 4.4;
    items.forEach(item => {
      const lineas = doc.splitTextToSize('•  ' + item, ANCHO_UTIL - 4);
      lineas.forEach((linea, idx) => {
        saltoDePaginaSiNecesario(alturaLinea);
        doc.text(linea, MARGEN_X + (idx === 0 ? 0 : 4), y);
        y += alturaLinea;
      });
    });
    y += 3;
  }

  function tablaCuotas(cuotas) {
    if (!cuotas.length) {
      parrafo('Sin cuotas registradas.', { style: 'normal' });
      return;
    }
    saltoDePaginaSiNecesario(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Fecha', MARGEN_X, y);
    doc.text('Monto', MARGEN_X + 55, y);
    y += 2;
    doc.setDrawColor(180);
    doc.line(MARGEN_X, y, MARGEN_X + ANCHO_UTIL, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    cuotas.forEach(c => {
      saltoDePaginaSiNecesario(6);
      doc.text(formatFechaLarga(c.fecha), MARGEN_X, y);
      doc.text(`${c.monto || '—'} ${moneda}`, MARGEN_X + 55, y);
      y += 6;
    });
    y += 4;
  }

  // --- Título ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ACUERDO DE PRESTACIÓN DE SERVICIOS DE MENTORÍA', 105, y, { align: 'center' });
  y += 12;

  // --- Intro y partes — con socio/a, se nombra y describe a ambas
  //     personas por separado (RUT y domicilio propios de cada una) ---
  const descripcionPartes = alumnosProyecto
    .map(a => `${`${a.nombre || ''} ${a.apellido || ''}`.trim()}, RUT ${a.rut || '—'}, con domicilio en ${formatDireccion(a.direccion)}`)
    .join(', y ');
  parrafo(
    `En Santiago de Chile, con fecha ${formatFechaLarga(hoyStr)}, entre AGENCIA UNEQ LTDA., RUT 77.438.998-9, representada en este acto por don Luis Felipe Gostling, RUT 13.673.392-3, y doña Macarena Francisca Cruz Montt, RUT 16.143.054-4, en adelante "UNEQ"; y ${descripcionPartes}, en adelante "el/la Alumno/a" (o "los/las Alumnos/as" si corresponde a más de una persona); se acuerda celebrar el presente Acuerdo de Prestación de Servicios de Mentoría, sujeto a las siguientes cláusulas:`
  );

  // --- PRIMERO ---
  clausula('Objeto del Acuerdo');
  parrafo(
    esMembresia
      ? `UNEQ se compromete a prestar al Alumno/a servicios de mentoría bajo el programa ${programaLabel(ciclo.programa)}, bajo la modalidad de Membresía (pago mensual), basado en la metodología propia 2E, con fecha de inicio el ${formatFechaLarga(fechaIngresoEstimada)}. Al tratarse de una Membresía, el presente Acuerdo no tiene una fecha de término fija, y se mantiene vigente mientras el/la Alumno/a se encuentre al día con el pago mensual correspondiente, hasta que ocurra alguno de los siguientes eventos: (a) el/la Alumno/a comunique su renuncia voluntaria a continuar en el programa; o (b) UNEQ dé por terminado el presente Acuerdo, lo que podrá ocurrir si se registran quince (15) días corridos de atraso en el pago de la mensualidad correspondiente, contados desde la fecha en que dicho pago debía efectuarse — en cuyo caso se entenderá que el/la Alumno/a ha desistido de continuar en el programa, sin perjuicio de las mensualidades ya devengadas y no pagadas a la fecha.`
      : `UNEQ se compromete a prestar al Alumno/a servicios de mentoría bajo el programa ${programaLabel(ciclo.programa)}, basado en la metodología propia 2E, con fecha de inicio el ${formatFechaLarga(fechaIngresoEstimada)} y fecha de término estimada el ${formatFechaLarga(fechaEgresoEstimada)}.`
  );
  parrafo(clausulaCoach);

  // --- SEGUNDO ---
  clausula('Condiciones Económicas');
  const textoDescuento = descuento > 0 ? ', que incluye un descuento aplicado sobre el valor de lista' : '';
  if (esV2 && ciclo.programa === 'open') {
    parrafo(`El valor de ${esVitalicio ? 'OPEN Vitalicio' : 'OPEN'} es de ${acuerdo.montoTotal || '—'} ${moneda}${textoDescuento}.`);
  } else {
    parrafo(`El valor total del programa ${programaLabel(ciclo.programa)} es de ${acuerdo.montoTotal || '—'} ${moneda}${textoDescuento}.`);
  }
  if (esUpgrade) {
    const anterior = acuerdo.acuerdoAnterior || {};
    parrafo(`El presente Acuerdo corresponde al paso (upgrade) de OPEN a OPEN Vitalicio y reemplaza al acuerdo anterior suscrito por el/la Alumno/a. El valor de OPEN, que el/la Alumno/a ya contrató, es de ${anterior.montoTotal || '—'} ${moneda}; se considera lo ya pagado por ese programa y el/la Alumno/a abona la diferencia correspondiente, según el calendario de pagos que sigue. El plazo del primer año de la modalidad Vitalicio se cuenta desde la fecha de ingreso original al programa OPEN, indicada en la cláusula Primera, y no se reinicia con este upgrade.`);
  }
  if (cambio) {
    parrafo(`El presente Acuerdo corresponde al cambio del programa ${programaLabel(cambio.desde)} al programa ${programaLabel(ciclo.programa)} y reemplaza, dejándolo sin efecto, al acuerdo anterior suscrito por el/la Alumno/a, incluidas sus cuotas pendientes. El plazo del nuevo programa se cuenta desde la fecha de inicio indicada en la cláusula Primera.`);
  }
  parrafo('La forma de pago acordada es la siguiente:');
  if (traspaso > 0) parrafo(`Monto ya pagado que se traspasa desde el acuerdo anterior: ${acuerdo.traspaso} ${moneda}.`);
  const fechaAbono = (cambio || acuerdo.traspaso) && acuerdo.fechaAbono ? acuerdo.fechaAbono : ciclo.createdAt ? new Date(ciclo.createdAt).toISOString().slice(0, 10) : null;
  parrafo(`Abono inicial: ${acuerdo.abono || '0'} ${moneda}, pagado con fecha ${formatFechaLarga(fechaAbono)}`);
  parrafo(`Saldo: ${saldo.toLocaleString('es-CL')} ${moneda}, según el siguiente calendario de cuotas:`);

  const cuotasArr = acuerdo.cuotas ? Object.values(acuerdo.cuotas).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')) : [];
  tablaCuotas(cuotasArr);

  parrafo('En Chile, UNEQ emite factura por los servicios prestados. Para alumnos extranjeros, el comprobante de pago es emitido a través de la plataforma Hotmart.');

  // --- TERCERO ---
  clausula('Compromisos de UNEQ');
  parrafo('UNEQ se compromete a otorgar al Alumno/a acceso a los siguientes contenidos y beneficios, correspondientes al programa contratado:');
  const beneficios = esV2 ? beneficiosV2(ciclo.programa) : (BENEFICIOS[ciclo.programa] || BENEFICIOS.begin);
  bullets(beneficios.items);
  parrafo(beneficios.duracion, { style: 'bold' });
  if (beneficios.nota) parrafo(beneficios.nota, { style: 'italic' });

  // --- CUARTO ---
  clausula('Compromisos del Alumno/a');
  parrafo('El Alumno/a se compromete a participar activamente, asistir a las sesiones acordadas, y cumplir con los pagos en las fechas establecidas.');
  parrafo('El Alumno/a declara comprender que los resultados de esta mentoría no dependen exclusivamente de UNEQ, sino principalmente del esfuerzo, compromiso y ejecución del propio Alumno/a, y que dichos resultados están sujetos a múltiples variables externas que escapan del control de UNEQ (mercado, industria, contexto económico, entre otras). Cada proyecto es único, por lo que los resultados obtenidos por otros alumnos no constituyen garantía ni referencia vinculante de los resultados que el Alumno/a pueda obtener.');
  parrafo('Asimismo, el Alumno/a declara entender que, para aplicar correctamente los contenidos entregados y obtener resultados, es probable que deba considerar inversión adicional propia en publicidad y/o herramientas digitales, según su caso particular.');

  // --- QUINTO ---
  clausula('Atraso en Pagos');
  parrafo('En caso de atraso en el pago de alguna cuota acordada, el Alumno/a podría perder el acceso a los activos del programa y a las mentorías en vivo mientras dicho atraso se mantenga vigente. El acceso se restablece una vez regularizado el pago.');

  // --- SEXTO ---
  clausula('Retiro y Congelamiento');
  parrafo('En caso de retiro voluntario del Alumno/a durante el desarrollo del programa, no procederá devolución de los montos pagados.');
  parrafo('El Alumno/a tendrá derecho a solicitar un (1) congelamiento de su participación en el programa, por un período máximo de tres (3) meses. La fecha de término del programa se extenderá automáticamente por el mismo número de días que dure el congelamiento.');

  // --- Renovación y continuidad (solo acuerdos con las condiciones nuevas) ---
  if (esV2) {
    clausula('Duración, Renovación y Continuidad');
    parrafo('Todos los programas de UNEQ tienen una duración de doce (12) meses, contados desde la fecha de inicio indicada en la cláusula Primera.');
    parrafo('Al término del programa, el Alumno/a podrá renovar su participación por un nuevo período de doce (12) meses. Si la renovación se realiza con continuidad, es decir, sin interrupción entre el término de este programa y el inicio del nuevo período, y a más tardar dentro de los siete (7) días corridos siguientes a la fecha de término, el Alumno/a accederá a un precio especial de continuidad, equivalente al precio de lista vigente del programa con un cuarenta por ciento (40%) de descuento.');
    parrafo('Transcurrido ese plazo de siete (7) días, la renovación se regirá por el precio de lista vigente a la fecha de renovación, sin el descuento de continuidad. La renovación se formaliza mediante un nuevo acuerdo y no es obligatoria.');
  }
  if (esVitalicio) {
    clausula('Modalidad Vitalicio');
    parrafo('El Alumno/a contrata el programa OPEN bajo la modalidad Vitalicio, por el valor indicado en la cláusula Segunda. Durante el primer año, contado desde la fecha de inicio, el programa funciona en las mismas condiciones del programa OPEN descritas en la cláusula Tercera.');
    parrafo('A partir del segundo año, el Alumno/a mantiene acceso vitalicio a la plataforma de UNEQ y a todos los contenidos, herramientas y beneficios descritos en la cláusula Tercera que no requieren acompañamiento en vivo, sin necesidad de renovar ni de pagar valores adicionales. Las mentorías en vivo, las sesiones con el Copiloto de Cabecera, el acompañamiento del Copiloto de Cabecera y el acceso a la Membresía ONE se incluyen durante el primer año, mientras el Alumno/a se encuentra activo en el programa. Desde el segundo año quedan excluidos únicamente: (a) las mentorías en vivo; (b) las sesiones con el Copiloto de Cabecera; (c) el acompañamiento del Copiloto de Cabecera; y (d) la Membresía ONE.');
    parrafo('Por "acceso vitalicio" se entiende el acceso mientras la plataforma de UNEQ se mantenga en operación. UNEQ podrá actualizar, mejorar, reemplazar o reorganizar los contenidos y herramientas. Siguen siendo aplicables las demás cláusulas del presente Acuerdo, en particular las de comportamiento en la comunidad.');
  }

  // --- SÉPTIMO ---
  clausula('Comportamiento y Convivencia en la Comunidad');
  parrafo('El respeto hacia el equipo de UNEQ, copilotos y demás miembros de la comunidad es un valor fundamental e innegociable. Cualquier conducta que atente contra este principio, o contra los valores de UNEQ, será causal de expulsión inmediata del programa, sin derecho a devolución de los montos pagados.');

  // --- OCTAVO ---
  clausula('Confidencialidad y Propiedad Intelectual');
  parrafo('La metodología 2E, materiales, contenidos y demás recursos entregados durante el programa son de propiedad exclusiva de UNEQ, y su uso queda restringido exclusivamente al desarrollo personal del Alumno/a, quedando prohibida su reproducción, distribución o uso comercial no autorizado.');

  // --- NOVENO ---
  clausula('Protección de Datos Personales');
  parrafo('Universo UNEQ protege la información personal del Alumno/a conforme a la normativa vigente. Los datos ingresados en la plataforma se almacenan en la infraestructura de Google Cloud / Firebase, con acceso restringido por reglas de seguridad y autenticación, y cifrado tanto en tránsito como en reposo.');
  parrafo('Las respuestas generadas por inteligencia artificial se procesan a través de la API paga de Google Gemini, bajo la cual Google se compromete contractualmente a no utilizar la información enviada (preguntas, respuestas, ni contenido de mentores o alumnos) para entrenar o mejorar sus propios modelos de IA.');
  parrafo('Universo UNEQ tampoco utiliza los datos personales de sus alumnos con fines distintos a la prestación del servicio contratado.');

  // --- DÉCIMO ---
  clausula('Jurisdicción');
  parrafo('Para todos los efectos legales derivados del presente acuerdo, las partes fijan su domicilio en la ciudad de Santiago de Chile, sometiéndose a la jurisdicción de sus Tribunales.');

  // --- FIRMAS ---
  tituloSeccion('FIRMAS');
  parrafo('Firmado electrónicamente por las partes a través de Google Workspace.', { spacingAfter: 22 });
  parrafo('Felipe Gostling, RUT 13.673.392-3 en representación de Agencia UNEQ Ltda.', { spacingAfter: 22 });
  parrafo('Macarena Cruz, RUT 16.143.054-4 en representación de Agencia UNEQ Ltda.', { spacingAfter: 22 });
  alumnosProyecto.forEach((a, idx) => {
    const nombreFirma = `${a.nombre || ''} ${a.apellido || ''}`.trim();
    parrafo(`${nombreFirma}, RUT: ${a.rut || '—'}`, { spacingAfter: idx === alumnosProyecto.length - 1 ? 10 : 22 });
  });

  // --- Subir a Storage y guardar la URL ---
  const blob = doc.output('blob');
  // En un upgrade a Vitalicio el PDF va en otra ruta: así el acuerdo anterior queda guardado como respaldo.
  // Cada vez que se genera, el archivo lleva un nombre propio: si se sobrescribiera el mismo, el enlace anterior
  // (el de «Ver PDF» ya abierto, o uno ya compartido) dejaría de funcionar con error 403.
  const archivoRef = storageRef(storage, `acuerdos/${cicloId}${cambio ? '-cambio' : esUpgrade ? '-vitalicio' : ''}-${Date.now()}.pdf`);
  await uploadBytes(archivoRef, blob);
  const url = await getDownloadURL(archivoRef);

  await update(ref(db, `acuerdosPago/${cicloId}${cambio ? '/cambioPendiente' : ''}`), { pdfUrl: url });
  return url;
}
