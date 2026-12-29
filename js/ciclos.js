/* ============================================================
   ciclos.js
   Máquina de estados del proceso de onboarding + acuerdo de pago.

   estadoProceso: asignado -> en_onboarding -> enviado_firma
                  -> en_revision -> firma_procesada
   estadoAlumno:  activo | pausado | egresado | abandono
   ============================================================ */

import { db } from './firebase-config.js';
import {
  ref, push, set, update, get
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

import { parsearMonto, DIAS_PARA_BLOQUEO_PAGO } from './util-pagos.js';

// "meses" = meses de ACCESO. Desde el 27-nov-2026 TODOS duran 12 meses; los ciclos anteriores conservan los de antes (MESES_ANTERIORES).
// (En eXIT el acompañamiento de Maca y Felipe y sus 8 sesiones son solo los primeros 6 meses.)
// Los precios de abajo son los de respaldo: los vigentes los edita el director en
// Configuración (configuracion/general: precioOpenClp, precioBeginClp, … y tipoCambioUsd)
// y se cargan con cargarPreciosProgramas().
export const PROGRAMAS = {
  open:  { label: 'Open',  meses: 12, precioClp: 497000 },
  begin: { label: 'Begin', meses: 12, precioClp: 1500000 },
  next:  { label: 'Next',  meses: 12, precioClp: 3000000 },
  exit:  { label: 'eXIT',  meses: 12, precioClp: 5000000 }
};

// Condiciones anteriores (ciclos sin `condiciones: 'v2'`): no cambian ni sus fechas ni su acuerdo.
export const MESES_ANTERIORES = { open: 2, begin: 4, next: 6, exit: 12 };
export const CONDICIONES_ACTUALES = 'v2';

// Renovación con continuidad: 40% de descuento sobre el precio real si renueva sin cortar
// (hasta 7 días después del vencimiento).
export const DESCUENTO_CONTINUIDAD = 0.4;
export const DIAS_GRACIA_CONTINUIDAD = 7;
// OPEN Vitalicio: precio propio (editable en Configuración). El primer año funciona como OPEN normal;
// desde el segundo, acceso vitalicio a todo lo que no sea acompañamiento en vivo.
export const VITALICIO = { precioClp: 597000 };

export function precioContinuidadClp(programaKey) {
  const p = PROGRAMAS[programaKey];
  return p ? Math.round(p.precioClp * (1 - DESCUENTO_CONTINUIDAD)) : 0;
}

// ¿Este ciclo ya pasó su primer año siendo Vitalicio? (Solo entonces se quita lo que es en vivo.)
export function enModoVitalicio(ciclo) {
  if (!ciclo || ciclo.vitalicio !== true || !ciclo.fechaEgreso) return false;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return hoy.getTime() > new Date(ciclo.fechaEgreso + 'T00:00:00').getTime();
}

// ¿La renovación sigue dentro de la continuidad (vencimiento del ciclo anterior + 7 días)?
export function dentroDeContinuidad(cicloAnterior, hoy = new Date()) {
  if (!cicloAnterior || !cicloAnterior.fechaEgreso) return false;
  const limite = new Date(cicloAnterior.fechaEgreso + 'T00:00:00');
  limite.setDate(limite.getDate() + DIAS_GRACIA_CONTINUIDAD);
  const h = new Date(hoy); h.setHours(0, 0, 0, 0);
  return h.getTime() <= limite.getTime();
}

const ORDEN_ESTADOS = ['asignado', 'en_onboarding', 'enviado_firma', 'en_revision', 'firma_procesada', 'matricula_finalizada'];

const LABELS_ESTADO = {
  asignado: 'Asignado',
  en_onboarding: 'En Onboarding',
  enviado_firma: 'Enviado para Firma',
  en_revision: 'En Revisión',
  firma_procesada: 'Firma Procesada',
  matricula_finalizada: 'Proceso de Matrícula Finalizado'
};

// Días máximos razonables en cada estado antes de marcar al alumno como
// "estancado". Ajustar aquí si el equipo quiere otros plazos.
export const DIAS_ALERTA_POR_ESTADO = {
  asignado: 3,
  en_onboarding: 7,
  enviado_firma: 3,
  en_revision: 5,
  firma_procesada: 3
};

// Días que lleva el ciclo en su estado actual. Los ciclos anteriores a este
// cambio no tienen estadoProcesoDesde: se usa createdAt como aproximación.
// Solo aplica mientras la matrícula está en proceso (no a alumnos activos).
export function diasEnEstadoProceso(ciclo) {
  if (!ciclo || ciclo.estadoAlumno !== 'en_proceso_matricula') return null;
  if (!DIAS_ALERTA_POR_ESTADO[ciclo.estadoProceso]) return null;
  const desde = ciclo.estadoProcesoDesde || ciclo.createdAt;
  if (!desde) return null;
  return Math.max(0, Math.floor((Date.now() - desde) / 86400000));
}

export function estaEstancado(ciclo) {
  const dias = diasEnEstadoProceso(ciclo);
  return dias !== null && dias > DIAS_ALERTA_POR_ESTADO[ciclo.estadoProceso];
}

// De quién es un test del Test Brújula cuando el ciclo tiene dos socios. Los tests nuevos guardan alumnoId;
// los anteriores (sin él) se asignan al socio principal (el primero de ciclo.alumnoIds) o, si el ciclo no
// tiene lista de alumnos, a quien lo mire.
export function testEsDe(test, alumnoId, alumnoIds) {
  if (test.alumnoId) return test.alumnoId === alumnoId;
  const ids = Array.isArray(alumnoIds) ? alumnoIds : Object.values(alumnoIds || {});
  return ids.length === 0 || ids[0] === alumnoId;
}

export function programaLabel(key) {
  return PROGRAMAS[key] ? PROGRAMAS[key].label : key;
}

export function estadoProcesoLabel(estado) {
  return LABELS_ESTADO[estado] || estado;
}

/* Estado único que se muestra en las listas de alumnos (columna «Estado»): junta el proceso de matrícula
   con la situación del alumno. «Activo» = al día y en curso. «Bloqueado Por Pago» sale solo cuando el alumno
   activo tiene una cuota sin pagar con DIAS_PARA_BLOQUEO_PAGO días (o más) de atraso (`diasAtraso`, de
   `diasDeAtraso(acuerdo)`), y vuelve a «Activo» apenas el Director registra el pago. Es solo informativo: no
   cambia lo que el alumno puede ver. Devuelve { clave, texto, clase } (clase = badge del CSS). */
export function estadoGeneral(ciclo, diasAtraso = 0) {
  const estado = ciclo ? ciclo.estadoAlumno : 'activo';
  if (estado === 'pausado') return { clave: 'pausado', texto: 'En Pausa', clase: 'badge--pausado' };
  if (estado === 'egresado') return { clave: 'egresado', texto: 'Egresado', clase: 'badge--egresado' };
  if (estado === 'abandono') return { clave: 'abandono', texto: 'Abandono', clase: 'badge--impaga' };
  if (estado === 'activo' && diasAtraso >= DIAS_PARA_BLOQUEO_PAGO) return { clave: 'bloqueado_pago', texto: 'Bloqueado Por Pago', clase: 'badge--impaga' };
  if (estado === 'en_proceso_matricula') return { clave: 'en_proceso_matricula', texto: estadoProcesoLabel(ciclo.estadoProceso) || 'En Proceso de Matrícula', clase: 'badge--pendiente' };
  return { clave: 'activo', texto: 'Activo', clase: 'badge--activo' };
}

/* --- Crea un ciclo nuevo (llamado desde alumnos.js al crear alumno) --- */
export async function crearCiclo({ alumnoId, coachId, programa, acuerdoPago, modalidadPago, fechaIngreso = null, fechaEgreso = null, acuerdoCerrado = false, vitalicio = false, renovacionContinuidad = false }) {
  const cicloRef = push(ref(db, 'ciclos'));
  const cicloId = cicloRef.key;

  await set(cicloRef, {
    alumnoId,
    coachId,
    programa,
    modalidadPago: modalidadPago || null,
    estadoProceso: 'asignado',
    estadoProcesoDesde: Date.now(),
    estadoAlumno: 'en_proceso_matricula',
    fechaIngreso,
    fechaEgreso,
    bloqueoCoach: false,
    // El copiloto lo ve cuando el acuerdo está cerrado. Al crear al alumno con todos los datos
    // (formulario de Nuevo Alumno) ya nace cerrado; si no, lo cierra el Director con "Guardar Acuerdo" (pagos.js).
    acuerdoCerrado,
    condiciones: CONDICIONES_ACTUALES, // acuerdo y duración desde 27-nov-2026 (12 meses, renovación, Vitalicio)
    vitalicio: !!vitalicio && programa === 'open',
    renovacionContinuidad: !!renovacionContinuidad,
    facturacionActual: '',
    objetivoFacturacion: '',
    situacionPersonal: '',
    objetivosPersonales: '',
    createdAt: Date.now()
  });

  await set(ref(db, `acuerdosPago/${cicloId}`), acuerdoPago);
  await update(ref(db, `alumnos/${alumnoId}`), { cicloActualId: cicloId });

  return cicloId;
}

/* --- Auto-transición asignado -> en_onboarding, al primer guardado del coach --- */
export async function iniciarOnboardingSiCorresponde(cicloId) {
  const snap = await get(ref(db, `ciclos/${cicloId}/estadoProceso`));
  if (snap.exists() && snap.val() === 'asignado') {
    await update(ref(db, `ciclos/${cicloId}`), { estadoProceso: 'en_onboarding', estadoProcesoDesde: Date.now() });
  }
}

/* --- en_onboarding -> enviado_firma (coach genera el acuerdo) --- */
export async function generarAcuerdoYEnviarRevision(cicloId) {
  await update(ref(db, `ciclos/${cicloId}`), { estadoProceso: 'enviado_firma', estadoProcesoDesde: Date.now() });
}

/* --- enviado_firma -> en_revision (director confirma que lo envió a firmar) --- */
export async function marcarEnviadoParaFirma(cicloId) {
  await update(ref(db, `ciclos/${cicloId}`), { estadoProceso: 'en_revision', estadoProcesoDesde: Date.now() });
}

/* --- en_revision -> firma_procesada -> matricula_finalizada (automático e inmediato:
       el director fija la fecha real de firma y, en el mismo paso, se da por
       finalizado el proceso de matrícula) --- */
export async function marcarFirmaProcesada(cicloId, fechaFirmaStr) {
  const snap = await get(ref(db, `ciclos/${cicloId}`));
  const ciclo = snap.exists() ? snap.val() : {};
  // Membresía no tiene fecha de egreso fija — siempre es "hasta fin
  // del mes en curso", recalculada sola cada vez que se muestra (ver
  // fechaEgresoVigente). Lo que se guarda acá es solo un valor de
  // referencia inicial, no el que realmente se usa para mostrarla.
  // Si el alumno ya nació con fecha de ingreso y de egreso (formulario de Nuevo Alumno), se respetan:
  // el ingreso es el día de creación y el egreso sigue la duración del acceso al programa.
  const fechaIngreso = ciclo.fechaIngreso || fechaFirmaStr;
  const fechaEgreso = ciclo.modalidadPago === 'membresia'
    ? fechaEgresoVigente(ciclo)
    : (ciclo.fechaEgreso || calcularFechaEgreso(fechaIngreso, ciclo.programa, ciclo.condiciones !== CONDICIONES_ACTUALES));

  await update(ref(db, `ciclos/${cicloId}`), {
    estadoProceso: 'matricula_finalizada',
    estadoProcesoDesde: Date.now(),
    estadoAlumno: 'activo',
    fechaIngreso,
    fechaEgreso,
    bloqueoCoach: true
  });
}

export function calcularFechaEgreso(fechaIngresoStr, programaKey, condicionesAnteriores = false) {
  const meses = condicionesAnteriores && MESES_ANTERIORES[programaKey]
    ? MESES_ANTERIORES[programaKey]
    : (PROGRAMAS[programaKey] ? PROGRAMAS[programaKey].meses : 12);
  const fecha = new Date(fechaIngresoStr + 'T00:00:00');
  fecha.setMonth(fecha.getMonth() + meses);
  // Se arma con la fecha local (toISOString la pasaba a UTC y podía correr el día).
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

// Para alumnos de Membresía (mismo Next, mismo acceso, pago mes a mes),
// la fecha de egreso NO es fija — es siempre "hasta fin del mes en
// curso", recalculada sola cada vez que se pide, sin guardar nada ni
// necesitar que nada "corra" el día 1. Si el ingreso fue el 20, hoy ya
// muestra fin de ESTE mes; llegado el 1 del mes siguiente, sin tocar
// nada, ya muestra fin del mes nuevo.
export function fechaEgresoVigente(ciclo) {
  if (!ciclo) return null;
  if (ciclo.modalidadPago === 'membresia') {
    const hoy = new Date();
    const ultimoDiaMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
    return ultimoDiaMes.toISOString().slice(0, 10);
  }
  return ciclo.fechaEgreso || null;
}

export async function toggleCandado(cicloId, bloqueado) {
  await update(ref(db, `ciclos/${cicloId}`), { bloqueoCoach: bloqueado });
}

/* --- Render del stepper visual según estadoProceso.
       El último paso, al llegar, se pinta también como "completado"
       (no solo "actual") para que la línea llegue verde hasta el final —
       si no, un paso que nunca tiene un siguiente jamás se marca is-done. --- */
export function renderStepper(estadoActual) {
  const idxActual = ORDEN_ESTADOS.indexOf(estadoActual);
  const esUltimoPaso = idxActual === ORDEN_ESTADOS.length - 1;
  return ORDEN_ESTADOS.map((estado, idx) => {
    let claseEstado = '';
    if (idx < idxActual || (idx === idxActual && esUltimoPaso)) claseEstado = 'is-done';
    else if (idx === idxActual) claseEstado = 'is-current';
    return `<div class="stepper__step ${claseEstado}">
              <div class="stepper__line"></div><div class="stepper__dot"></div>
              <div class="stepper__label">${LABELS_ESTADO[estado]}</div>
            </div>`;
  }).join('');
}

/* --- Decide qué panel de acción mostrar, según rol + estado --- */
// Con el alumno pausado no se muestra ninguna acción del proceso (generar acuerdo, enviar a firma, firma procesada):
// "firma procesada" lo pasaría a Activo sin querer. Al reactivarlo vuelve a verse la acción de su etapa.
export function renderAcciones(estadoProcesoReal, role, listoParaGenerarAcuerdo = true, pausado = false) {
  const estadoProceso = pausado ? null : estadoProcesoReal;
  const panelCoach = document.getElementById('panel-accion-coach');
  const panelEnviarRevision = document.getElementById('panel-accion-enviar-revision');
  const panelFirmaProcesada = document.getElementById('panel-accion-firma-procesada');
  const avisoIncompleto = document.getElementById('aviso-datos-incompletos');

  const debeVerPanelCoach = role === 'coach' && estadoProceso === 'en_onboarding';
  panelCoach.classList.toggle('hidden', !(debeVerPanelCoach && listoParaGenerarAcuerdo));
  if (avisoIncompleto) avisoIncompleto.classList.toggle('hidden', !(debeVerPanelCoach && !listoParaGenerarAcuerdo));
  panelEnviarRevision.classList.toggle('hidden', !(role === 'director' && estadoProceso === 'enviado_firma'));
  panelFirmaProcesada.classList.toggle('hidden', !(role === 'director' && estadoProceso === 'en_revision'));

  const inputFecha = document.getElementById('input-fecha-firma');
  if (inputFecha && !inputFecha.value) {
    inputFecha.value = new Date().toISOString().slice(0, 10);
  }

  const banner = document.getElementById('banner-bloqueo-coach');
  banner.classList.toggle('hidden', !(role === 'coach' && (estadoProceso === 'enviado_firma' || estadoProceso === 'en_revision')));
}

/* ============================================================
   Precios de los programas (editables en Configuración)
   ============================================================ */
const CAMPO_PRECIO_PROGRAMA = { open: 'precioOpenClp', begin: 'precioBeginClp', next: 'precioNextClp', exit: 'precioExitClp' };
let tipoCambioCargado = 0;
let preciosCargadosEn = 0;

// Lee los precios y el tipo de cambio de Configuración (CLP por USD) y los aplica a PROGRAMAS.
// Si no hay nada guardado, o la lectura falla, quedan los precios de respaldo.
export async function cargarPreciosProgramas(forzar = false) {
  if (!forzar && Date.now() - preciosCargadosEn < 30000) return;
  try {
    const snap = await get(ref(db, 'configuracion/general'));
    const c = snap.exists() ? snap.val() : {};
    Object.entries(CAMPO_PRECIO_PROGRAMA).forEach(([programa, campo]) => {
      const precio = parsearMonto(c[campo]);
      if (precio > 0) PROGRAMAS[programa].precioClp = precio;
    });
    const vit = parsearMonto(c.precioVitalicioClp);
    if (vit > 0) VITALICIO.precioClp = vit;
    const tipoCambio = parseFloat(String(c.tipoCambioUsd || '').replace(',', '.'));
    tipoCambioCargado = tipoCambio > 0 ? tipoCambio : 0;
    preciosCargadosEn = Date.now();
    actualizarEtiquetasPrecios();
  } catch (err) {
    console.error('No se pudieron cargar los precios de Configuración (se usan los de respaldo):', err);
  }
}

// Tipo de cambio guardado en Configuración (CLP por USD), o 0 si aún no se define.
export function tipoCambioConfigurado() { return tipoCambioCargado; }

// Textos de las listas de programa: "Begin (3 meses · $1.500.000)".
function actualizarEtiquetasPrecios() {
  ['nuevo-alumno-programa', 'nuevo-ciclo-programa'].forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    select.querySelectorAll('option').forEach(op => {
      const programa = PROGRAMAS[op.value];
      if (programa) op.textContent = `${programa.label} (${programa.meses} meses de acceso · $${programa.precioClp.toLocaleString('es-CL')})`;
    });
  });
}
