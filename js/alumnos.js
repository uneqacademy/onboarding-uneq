/* ============================================================
   alumnos.js
   CRUD de alumnos, listas dinámicas por rol, y carga/guardado
   de la Ficha de Alumno (Datos Generales + Ciclo Actual).
   Las transiciones de estado viven en ciclos.js.
   ============================================================ */

import { db, auth, storage } from './firebase-config.js';
import { escaparHtml, notaAHtml } from './util-html.js';
import { textoPrograma } from './etiqueta-programa.js';
import {
  ref, get, set, update, push
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import {
  ref as storageRef, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import {
  PROGRAMAS, VITALICIO, precioContinuidadClp, dentroDeContinuidad, cargarPreciosProgramas, tipoCambioConfigurado, calcularFechaEgreso, programaLabel, estadoProcesoLabel, estadoGeneral, diasEnEstadoProceso, estaEstancado, DIAS_ALERTA_POR_ESTADO,
  crearCiclo, iniciarOnboardingSiCorresponde, generarAcuerdoYEnviarRevision,
  marcarEnviadoParaFirma, marcarFirmaProcesada, toggleCandado, renderStepper, renderAcciones
} from './ciclos.js';
import { getFaseDemo, setFaseDemo, getH2F4Demo, setH2F4Demo, getH4F4Demo, setH4F4Demo, setProgramaDemo } from './demo.js';
import { guardarSub, borrarSub, registrarRestauradores } from './main.js';
import { showView, marcarNavActivo, setNav, setCandado, aplicarBloqueoCamposFicha, getCurrentRole, getCurrentUserNombre, getCurrentRolesDisponibles, applyRole, esSubdirectora } from './main.js';
import { cargarTestParaCiclo } from './test.js';
import { cargarAcuerdoParaCiclo } from './pagos.js';
import { cargarBitacoraParaCiclo } from './bitacora.js';
import { generarPdfAcuerdo } from './pdf-acuerdo.js';
import './respaldo.js';
import { cargarMiEvaluacionCoach } from './coaches.js';
import { cargarDashboardMentor, cargarAlumnosMentor, cargarPerfilMentor, cargarMentoriasView, cargarBoxMentor } from './mentores.js';
import { cargarSesionesBeginCoach } from './dashboard-coach.js';
import { actualizarCampanaEquipo } from './notificaciones-equipo.js';

// BEGIN y OPEN no llevan copiloto individual: los ve el Copiloto de Cabecera.
const sinCopilotoIndividual = (programa) => programa === 'begin' || programa === 'open';

// Moneda del acuerdo de pago según el país: Chile siempre en CLP; el extranjero en USD.
const monedaPorResidencia = (residencia) => (residencia === 'extranjero' ? 'USD' : 'CLP');
const residenciaDePais = (nombrePais) => (nombrePais === 'Chile' ? 'chile' : 'extranjero');

// País inferido del teléfono: +56 → Chile; otro código con "+" → extranjero; sin pista → null.
function residenciaDesdeTelefono(telefono) {
  const t = String(telefono || '').replace(/[^0-9+]/g, '');
  if (!t) return null;
  if (t.startsWith('+')) return t.startsWith('+56') ? 'chile' : 'extranjero';
  if (t.startsWith('56') && t.length >= 11) return 'chile';
  return null;
}

// 'chile' | 'extranjero' de un alumno ya guardado: lo marcado al crearlo; si no, el país de su
// dirección; si no, su teléfono; sin pistas, Chile.
function residenciaDeAlumno(alumno) {
  if (alumno && alumno.residencia) return alumno.residencia;
  const pais = alumno && alumno.direccion && alumno.direccion.pais;
  if (pais) return /chile/i.test(pais) ? 'chile' : 'extranjero';
  return residenciaDesdeTelefono(alumno && alumno.telefono) || 'chile';
}
import { actualizarBotonAccesoAlumno, cargarDashboardAlumno } from './alumno-portal.js';
import { parsearMonto, formatMonto, hoyISO } from './util-pagos.js';
import { montarSelectorTelefono, activarSelectoresTelefono } from './telefono-pais.js';
import { conectarCascadaDireccion, prepararCamposDireccionVacios, precargarDireccionGuardada, nombrePaisDesdeCodigo, codigoPaisDesdeNombre, poblarSelectPaisesPorNombre } from './geodata.js';
import './configuracion.js';
import { bloqueosDeAlumno } from './hitos.js';
import './mis-datos.js';
import './informe-ia.js';
import './asistente-uneq.js';
import './dashboard-director.js';
import { calcularKpisAlumnos } from './kpis-alumnos.js';
import './clon-entrenamiento.js';

let coachesMap = {};       // uid -> nombre, solo se llena para el director
let currentAlumnoId = null;
let origenPreOnboardingId = null; // si viene de Pre-Onboarding, se borra ese registro al crear con éxito
export function limpiarOrigenPreOnboarding() { origenPreOnboardingId = null; }

// Si cancela sin crear, no debe quedar "pegado" a un origen de
// Pre-Onboarding para la próxima vez que abra este formulario.
['btn-cancelar-nuevo-alumno', 'btn-cancelar-nuevo-alumno-2', 'btn-nuevo-alumno'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', () => { origenPreOnboardingId = null; });
});

// Prellena el formulario de "Nuevo Alumno" con los datos de un lead
// tomado desde Pre-Onboarding, y recuerda su id para borrarlo de ahí
// una vez que el alumno quede creado con éxito.
export function abrirCrearAlumnoDesdePreOnboarding({ id, nombre, telefono, correo, programa }) {
  origenPreOnboardingId = id;
  const partes = (nombre || '').trim().split(/\s+/);
  document.getElementById('nuevo-alumno-nombre').value = partes[0] || '';
  document.getElementById('nuevo-alumno-apellido').value = partes.slice(1).join(' ');
  paisManualNuevoAlumno = false;
  selectorTelefonoNuevo.establecerNumero(telefono || '');
  sincronizarPaisConTelefonoNuevoAlumno();
  document.getElementById('nuevo-alumno-email').value = correo || '';
  if (programa) document.getElementById('nuevo-alumno-programa').value = programa;
  actualizarCampoMembresiaSegunPrograma();
  actualizarCampoCoachSegunPrograma('nuevo-alumno-programa', 'campo-nuevo-alumno-coach', 'aviso-nuevo-alumno-begin-sin-coach');
  actualizarFormularioNuevoAlumno();
  showView('view-crear-alumno');
  marcarNavActivo('alumnos');
  document.getElementById('topbar-title').textContent = 'Nuevo Alumno';
}
let currentCicloId = null;
let bloqueoActual = false;
let estadoProcesoActual = null;

function capitalizar(texto) {
  if (!texto) return '';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatFecha(fechaStr) {
  if (!fechaStr) return '—';
  const fecha = new Date(fechaStr + 'T00:00:00');
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(fecha);
}

function claseBadgeEstadoAlumno(estado) {
  if (estado === 'en_proceso_matricula') return 'badge--pendiente';
  if (estado === 'pausado') return 'badge--pausado';
  if (estado === 'egresado') return 'badge--egresado';
  if (estado === 'abandono') return 'badge--impaga';
  return 'badge--activo';
}

function labelEstadoAlumno(estado) {
  if (estado === 'en_proceso_matricula') return 'En Proceso de Matrícula';
  if (estado === 'pausado') return 'Pausado';
  if (estado === 'egresado') return 'Egresado';
  if (estado === 'abandono') return 'Abandono';
  return 'Activo';
}

const FASE_METODOLOGIA_LABELS = { fase1: 'Fase 1', fase2: 'Fase 2', fase3: 'Fase 3', fase4: 'Fase 4' };
function faseMetodologiaLabel(fase) {
  return FASE_METODOLOGIA_LABELS[fase] || 'Sin definir';
}

function proximaCuotaPendiente(cuotas) {
  const pendientes = cuotas.filter(c => c.estado !== 'pagada' && c.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return pendientes.length ? formatFecha(pendientes[0].fecha) : '—';
}

function estadoPagoDeAcuerdo(acuerdo) {
  if (!acuerdo || !acuerdo.cuotas || Object.keys(acuerdo.cuotas).length === 0) {
    return { texto: '—', clase: '', proxCuota: '—' };
  }
  const cuotas = Object.values(acuerdo.cuotas);
  if (cuotas.some(c => c.estado === 'impaga')) {
    return { texto: 'Impaga', clase: 'badge--impaga', proxCuota: proximaCuotaPendiente(cuotas) };
  }
  if (cuotas.every(c => c.estado === 'pagada')) {
    return { texto: 'Al día', clase: 'badge--pagada', proxCuota: '—' };
  }
  return { texto: 'Pendiente', clase: 'badge--pendiente', proxCuota: proximaCuotaPendiente(cuotas) };
}

/* --- Edad automática, según Fecha de Nacimiento vs. hoy --- */
function calcularEdad(fechaNacStr) {
  if (!fechaNacStr) return '';
  const nacimiento = new Date(fechaNacStr + 'T00:00:00');
  const hoy = new Date();
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const noHaCumplidoAunEsteAnio = (hoy.getMonth() < nacimiento.getMonth()) ||
    (hoy.getMonth() === nacimiento.getMonth() && hoy.getDate() < nacimiento.getDate());
  if (noHaCumplidoAunEsteAnio) edad--;
  return edad >= 0 ? edad : '';
}

function actualizarEdad() {
  const fecha = document.getElementById('datos-fecha-nacimiento').value;
  document.getElementById('datos-edad').value = fecha ? `${calcularEdad(fecha)} años` : '';
}

const inputFechaNacimiento = document.getElementById('datos-fecha-nacimiento');
if (inputFechaNacimiento) inputFechaNacimiento.addEventListener('change', actualizarEdad);

/* --- Ocupación: muestra el campo de especialidad solo para las que lo piden --- */
const OCUPACIONES_CON_ESPECIALIDAD = ['Coach', 'Terapeuta', 'Ingeniero/a', 'Consultor/a', 'Otro'];

/* --- Foto de perfil del alumno (Storage) --- */
export const PLACEHOLDER_FOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#E4E7EC"/><circle cx="40" cy="32" r="14" fill="#9AA4B2"/><ellipse cx="40" cy="70" rx="24" ry="18" fill="#9AA4B2"/></svg>'
);

const btnCambiarFoto = document.getElementById('btn-cambiar-foto');
const inputFoto = document.getElementById('datos-foto-input');
if (btnCambiarFoto && inputFoto) {
  btnCambiarFoto.addEventListener('click', () => { if (!btnCambiarFoto.disabled) inputFoto.click(); });
  inputFoto.addEventListener('change', async () => {
    const file = inputFoto.files[0];
    if (!file || !currentAlumnoId) return;
    btnCambiarFoto.disabled = true;
    const textoOriginal = btnCambiarFoto.textContent;
    btnCambiarFoto.textContent = 'Subiendo...';
    try {
      const archivoRef = storageRef(storage, `fotos-alumnos/${currentAlumnoId}`);
      await uploadBytes(archivoRef, file);
      const url = await getDownloadURL(archivoRef);
      await update(ref(db, `alumnos/${currentAlumnoId}`), { fotoUrl: url });
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } catch (err) {
      alert('No se pudo subir la foto. Intenta de nuevo.');
      btnCambiarFoto.disabled = false;
    } finally {
      btnCambiarFoto.textContent = textoOriginal;
      inputFoto.value = '';
    }
  });
}


/* --- Redes sociales: se escribe el usuario, la URL se arma sola --- */
const PLATAFORMAS_REDES = ['Instagram', 'Facebook', 'TikTok', 'YouTube', 'LinkedIn', 'Otro'];

const URL_REDES = {
  Instagram: u => `https://instagram.com/${u.replace(/^@/, '')}`,
  Facebook: u => `https://facebook.com/${u.replace(/^@/, '')}`,
  TikTok: u => `https://tiktok.com/@${u.replace(/^@/, '')}`,
  YouTube: u => `https://youtube.com/@${u.replace(/^@/, '')}`,
  LinkedIn: u => `https://linkedin.com/in/${u.replace(/^@/, '')}`,
  Otro: u => (u.startsWith('http') ? u : `https://${u}`)
};

function construirUrlRed(plataforma, usuario) {
  if (!usuario) return '';
  const fn = URL_REDES[plataforma] || URL_REDES.Otro;
  return fn(usuario.trim());
}

function agregarFilaRedSocial(entrada) {
  const tbody = document.getElementById('tabla-redes-sociales-body');
  if (!tbody) return;
  const tr = document.createElement('tr');
  const opciones = PLATAFORMAS_REDES.map(p =>
    `<option value="${p}" ${entrada && entrada.plataforma === p ? 'selected' : ''}>${p}</option>`
  ).join('');
  tr.innerHTML = `
    <td><select class="red-social-plataforma">${opciones}</select></td>
    <td><input class="red-social-usuario" placeholder="usuario o URL" value="${escaparHtml(entrada ? (entrada.usuario || '') : '')}"></td>
    <td><a href="#" class="btn btn--ghost red-social-visitar" target="_blank" rel="noopener" style="font-size:11px; padding:4px 8px;">Visitar Perfil</a></td>
    <td><button class="btn btn--danger red-social-quitar" style="font-size:11px; padding:4px 8px;">Quitar</button></td>`;
  tbody.appendChild(tr);

  const selectPlataforma = tr.querySelector('.red-social-plataforma');
  const inputUsuario = tr.querySelector('.red-social-usuario');
  const linkVisitar = tr.querySelector('.red-social-visitar');

  function actualizarLink() {
    const url = construirUrlRed(selectPlataforma.value, inputUsuario.value);
    linkVisitar.href = url || '#';
  }
  actualizarLink();
  selectPlataforma.addEventListener('change', actualizarLink);
  inputUsuario.addEventListener('input', actualizarLink);
  tr.querySelector('.red-social-quitar').addEventListener('click', () => tr.remove());
}

const btnAgregarRedSocial = document.getElementById('btn-agregar-red-social');
if (btnAgregarRedSocial) btnAgregarRedSocial.addEventListener('click', () => agregarFilaRedSocial());


function validarDatosGenerales(alumno) {
  const faltantes = [];
  const check = (valor, id) => { if (!valor || !valor.toString().trim()) faltantes.push(id); };
  if (!alumno) return ['datos-nombre', 'datos-apellido', 'datos-rut', 'datos-fecha-nacimiento', 'datos-genero', 'datos-telefono', 'datos-email', 'datos-ocupacion', 'datos-direccion-calle', 'datos-direccion-numero', 'datos-direccion-comuna', 'datos-direccion-region', 'datos-direccion-pais'];
  const dir = alumno.direccion || {};
  check(alumno.nombre, 'datos-nombre');
  check(alumno.apellido, 'datos-apellido');
  check(alumno.rut, 'datos-rut');
  check(alumno.fechaNacimiento, 'datos-fecha-nacimiento');
  check(alumno.genero, 'datos-genero');
  check(alumno.telefono, 'datos-telefono');
  check(alumno.email, 'datos-email');
  check(alumno.ocupacion, 'datos-ocupacion');
  check(dir.calle, 'datos-direccion-calle');
  check(dir.numero, 'datos-direccion-numero');
  check(dir.comuna, 'datos-direccion-comuna');
  check(dir.region, 'datos-direccion-region');
  check(dir.pais, 'datos-direccion-pais');
  if (OCUPACIONES_CON_ESPECIALIDAD.includes(alumno.ocupacion) && !alumno.ocupacionEspecialidad) faltantes.push('datos-ocupacion-especialidad');
  return faltantes;
}

function datosGeneralesCompletos(alumno) {
  return validarDatosGenerales(alumno).length === 0;
}

function validarCiclo(ciclo) {
  const faltantes = [];
  const check = (valor, id) => { if (!valor || !valor.toString().trim()) faltantes.push(id); };
  if (!ciclo) return ['ciclo-facturacion-actual', 'ciclo-objetivo-facturacion', 'ciclo-situacion-personal', 'ciclo-objetivos-personales'];
  check(ciclo.facturacionActual, 'ciclo-facturacion-actual');
  check(ciclo.objetivoFacturacion, 'ciclo-objetivo-facturacion');
  check(ciclo.situacionPersonal, 'ciclo-situacion-personal');
  check(ciclo.objetivosPersonales, 'ciclo-objetivos-personales');
  return faltantes;
}

function cicloCompleto(ciclo) {
  return validarCiclo(ciclo).length === 0;
}

function marcarCamposFaltantes(ids) {
  document.querySelectorAll('.tab-panel[data-panel="datos"] input, .tab-panel[data-panel="datos"] select, .tab-panel[data-panel="ciclo"] input, .tab-panel[data-panel="ciclo"] textarea')
    .forEach(el => { el.style.border = ''; el.style.backgroundColor = ''; });
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.style.border = '1.5px solid #C0392B'; el.style.backgroundColor = '#FDEDED'; }
  });
}

function actualizarCampoEspecialidad() {
  const ocupacion = document.getElementById('datos-ocupacion').value;
  const campo = document.getElementById('campo-ocupacion-especialidad');
  campo.classList.toggle('hidden', !OCUPACIONES_CON_ESPECIALIDAD.includes(ocupacion));
}

const selectOcupacion = document.getElementById('datos-ocupacion');
if (selectOcupacion) selectOcupacion.addEventListener('change', actualizarCampoEspecialidad);

/* --- Teléfono de la ficha: el selector de país lo pone telefono-pais.js (como en todos los campos de
       teléfono); su `.value` ya lee y escribe el número completo ("+56 987654321"). --- */
function setTelefono(valor) {
  const input = document.getElementById('datos-telefono');
  if (input) input.value = valor || '';
}

function getTelefono() {
  const input = document.getElementById('datos-telefono');
  return input ? input.value.trim() : '';
}

function poblarSelectCoaches(selectEl, selectedCoachId) {
  selectEl.innerHTML = '';
  Object.entries(coachesMap).forEach(([uid, nombre]) => {
    const opt = document.createElement('option');
    opt.value = uid;
    opt.textContent = nombre;
    if (uid === selectedCoachId) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

let copilotoCabeceraNombre = '';
async function cargarCoaches() {
  const snap = await get(ref(db, 'usuarios'));
  coachesMap = {};
  copilotoCabeceraNombre = '';
  if (snap.exists()) {
    Object.entries(snap.val()).forEach(([uid, u]) => {
      const tieneRolCoach = (u.roles && typeof u.roles === 'object') ? u.roles.coach === true : u.rol === 'coach';
      if (tieneRolCoach) coachesMap[uid] = u.nombre || u.email;
      if (tieneRolCoach && u.coachCabeceraBegin === true && u.activo !== false) copilotoCabeceraNombre = u.nombre || u.email;
    });
  }
  const selectNuevoAlumno = document.getElementById('nuevo-alumno-coach');
  if (selectNuevoAlumno) poblarSelectCoaches(selectNuevoAlumno, null);

  const selectFiltroDirector = document.getElementById('filtro-director-coach');
  if (selectFiltroDirector) {
    const valorPrevio = selectFiltroDirector.value;
    selectFiltroDirector.innerHTML = '<option value="">Copiloto: Todos</option>'
      + Object.entries(coachesMap).map(([uid, nombre]) => `<option value="${escaparHtml(uid)}">${escaparHtml(nombre)}</option>`).join('');
    selectFiltroDirector.value = valorPrevio;
  }
  const selectFiltroDashDirector = document.getElementById('filtro-dash-director-coach');
  if (selectFiltroDashDirector) {
    const valorPrevio = selectFiltroDashDirector.value;
    selectFiltroDashDirector.innerHTML = '<option value="">Copiloto: Todos</option>'
      + Object.entries(coachesMap).map(([uid, nombre]) => `<option value="${escaparHtml(uid)}">${escaparHtml(nombre)}</option>`).join('');
    selectFiltroDashDirector.value = valorPrevio;
  }
}

// Refresca la lista de coaches cada vez que se abre "Nuevo Alumno" — evita que
// quede desactualizada si se agregó un coach después del login, sin recargar.
const btnNuevoAlumnoRefrescaCoaches = document.getElementById('btn-nuevo-alumno');
if (btnNuevoAlumnoRefrescaCoaches) {
  btnNuevoAlumnoRefrescaCoaches.addEventListener('click', () => {
    if (getCurrentRole() === 'director') cargarCoaches();
  });
}

/* --- Indicadores de onboarding de la lista: acceso creado + ficha completa.
       Todo se calcula con datos que ya existen (authUid y los mismos campos
       obligatorios de validarDatosGenerales), no se guarda nada nuevo. --- */
const ETIQUETAS_CAMPO_FICHA = {
  'datos-nombre': 'Nombre', 'datos-apellido': 'Apellido', 'datos-rut': 'RUT',
  'datos-fecha-nacimiento': 'Fecha de nacimiento', 'datos-genero': 'Género',
  'datos-telefono': 'Teléfono', 'datos-email': 'Correo', 'datos-ocupacion': 'Ocupación',
  'datos-ocupacion-especialidad': 'Especialidad', 'datos-direccion-calle': 'Calle',
  'datos-direccion-numero': 'Número', 'datos-direccion-comuna': 'Comuna',
  'datos-direccion-region': 'Región', 'datos-direccion-pais': 'País'
};

function indicadorDiasEnEstado(ciclo) {
  const dias = diasEnEstadoProceso(ciclo);
  if (dias === null) return '';
  const plazo = DIAS_ALERTA_POR_ESTADO[ciclo.estadoProceso];
  if (estaEstancado(ciclo)) {
    return ` <span class="badge badge--impaga" title="Lleva ${dias} días en este estado (lo normal es hasta ${plazo})">⏳ ${dias} d</span>`;
  }
  return ` <span class="text-soft" style="font-size:11px;" title="Días en este estado">${dias} d</span>`;
}

// "✉️ Enviado 19 oct" cuando la función enviarAccesoAlumno ya mandó el correo (guarda
// accesoEnviadoEn). Los accesos creados antes de esa función no tienen la fecha: se
// muestran como "no enviado por correo" (en gris, no es una alerta: pudieron recibirlo a mano).
function indicadorEnvioAcceso(alumno) {
  if (!alumno.authUid) return '';
  const ts = Number(alumno.accesoEnviadoEn || 0);
  if (!ts) {
    return '<span class="text-soft" style="font-size:11px;" title="No consta un envío automático del acceso por correo">✉️ Sin envío</span>';
  }
  const fecha = new Date(ts);
  const corta = fecha.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
  const completa = fecha.toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' });
  return `<span class="badge badge--activo" title="Correo con el acceso enviado el ${escaparHtml(completa)}">✉️ Enviado ${escaparHtml(corta)}</span>`;
}

function celdaOnboardingAlumno(alumno) {
  const conAcceso = !!alumno.authUid;
  const faltantes = validarDatosGenerales(alumno);
  const accesoHtml = conAcceso
    ? '<span class="badge badge--activo" title="El alumno ya tiene usuario para entrar a la app">🔑 Con acceso</span>'
    : '<span class="badge badge--pendiente" title="Todavía no se le creó el acceso">🔑 Sin acceso</span>';
  const fichaHtml = faltantes.length === 0
    ? '<span class="badge badge--activo" title="Todos los datos generales están completos">📋 Ficha completa</span>'
    : `<span class="badge badge--pendiente" title="Falta: ${escaparHtml(faltantes.map(id => ETIQUETAS_CAMPO_FICHA[id] || id).join(', '))}">📋 Faltan ${faltantes.length} dato${faltantes.length === 1 ? '' : 's'}</span>`;
  const envioHtml = indicadorEnvioAcceso(alumno);
  return `<td style="white-space:nowrap;">${accesoHtml} ${envioHtml} ${fichaHtml}</td>`;
}

/* --- Construye una fila <tr> de alumno, con columnas según el contexto --- */
function crearFilaAlumno(alumnoId, alumno, ciclo, columnas, acuerdo, nombreOverride) {
  const tr = document.createElement('tr');
  tr.className = 'row-alumno';

  const nombreCompleto = nombreOverride || (`${alumno.nombre || ''} ${alumno.apellido || ''}`.trim() || '(sin nombre)');
  const coachNombre = ciclo
    ? (ciclo.coachId ? (coachesMap[ciclo.coachId] || '—') : (sinCopilotoIndividual(ciclo.programa) ? '🚩 Copiloto de Cabecera' : '—'))
    : '—';
  const programa = ciclo ? textoPrograma(programaLabel(ciclo.programa), ciclo) : '—';
  const estadoProceso = ciclo ? estadoProcesoLabel(ciclo.estadoProceso) : '—';
  const estadoAlumno = ciclo ? ciclo.estadoAlumno : 'activo';

  let html = `<td><img src="${escaparHtml(alumno.fotoUrl || PLACEHOLDER_FOTO)}" alt="" style="width:28px; height:28px; border-radius:50%; object-fit:cover; vertical-align:middle; margin-right:8px;">${escaparHtml(nombreCompleto)}</td>`;
  if (columnas.coach) html += `<td>${escaparHtml(coachNombre)}</td>`;
  const estadoGen = estadoGeneral(ciclo);
  html += `<td>${programa}</td><td><span class="badge ${estadoGen.clase}">${escaparHtml(estadoGen.texto)}</span>${indicadorDiasEnEstado(ciclo)}</td>`;
  if (columnas.onboarding) html += celdaOnboardingAlumno(alumno);
  if (columnas.fase) {
    html += `<td>${ciclo ? faseMetodologiaLabel(ciclo.faseMetodologia) : '—'}</td>`;
  }
  if (columnas.fechas) {
    html += `<td>${formatFecha(ciclo && ciclo.fechaIngreso)}</td><td>${formatFecha(ciclo && ciclo.fechaEgreso)}</td>`;
  }
  if (columnas.dias) {
    let diasActivo = '—', diasRestantes = '—';
    if (ciclo && ciclo.fechaIngreso) {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      const ingreso = new Date(ciclo.fechaIngreso + 'T00:00:00');
      diasActivo = Math.max(0, Math.round((hoy - ingreso) / (1000 * 60 * 60 * 24)));
    }
    if (ciclo && ciclo.fechaEgreso) {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      const egreso = new Date(ciclo.fechaEgreso + 'T00:00:00');
      const restantes = Math.round((egreso - hoy) / (1000 * 60 * 60 * 24));
      diasRestantes = restantes < 0 ? 'Vencido' : restantes;
    }
    html += `<td>${diasActivo}</td><td>${diasRestantes}</td>`;
  }
  if (columnas.pago) {
    const montoTexto = acuerdo && acuerdo.montoTotal ? `${acuerdo.montoTotal} ${acuerdo.moneda || ''}`.trim() : '—';
    const estadoPago = estadoPagoDeAcuerdo(acuerdo);
    html += `<td class="solo-director-pleno">${estadoPago.proxCuota}</td><td class="solo-director-pleno">${montoTexto}</td><td class="solo-director-pleno"><span class="badge ${estadoPago.clase}">${estadoPago.texto}</span></td>`;
  }
  tr.innerHTML = html;
  tr.addEventListener('click', () => abrirFicha(alumnoId));
  return tr;
}

/* --- Recarga las 4 tablas de alumnos según el rol de la sesión actual --- */
/* --- Filtros de "Todos los alumnos" — tanto en la vista Alumnos como
       en el widget del Dashboard (2 tablas, 2 juegos de filtros
       independientes con el mismo formato). --- */
function pasaFiltrosDirector(alumno, ciclo, prefijo) {
  const fCoach = document.getElementById(`filtro-${prefijo}-coach`)?.value || '';
  const fPrograma = document.getElementById(`filtro-${prefijo}-programa`)?.value || '';
  const fEstado = document.getElementById(`filtro-${prefijo}-estado`)?.value || '';
  const fNombre = (document.getElementById(`filtro-${prefijo}-nombre`)?.value || '').toLowerCase().trim();

  if (fCoach && (!ciclo || ciclo.coachId !== fCoach)) return false;
  if (fPrograma && (!ciclo || ciclo.programa !== fPrograma)) return false;
  if (fEstado && (!ciclo || estadoGeneral(ciclo).clave !== fEstado)) return false;
  if (fNombre) {
    const nombreCompleto = `${alumno.nombre || ''} ${alumno.apellido || ''}`.toLowerCase();
    if (!nombreCompleto.includes(fNombre)) return false;
  }
  return true;
}

export async function cargarListasAlumnos() {
  const role = getCurrentRole();
  const promesas = [get(ref(db, 'alumnos')), get(ref(db, 'ciclos'))];
  if (role === 'director' && !esSubdirectora()) promesas.push(get(ref(db, 'acuerdosPago')));

  const [alumnosSnap, ciclosSnap, acuerdosSnap] = await Promise.all(promesas);
  const alumnos = alumnosSnap.exists() ? alumnosSnap.val() : {};
  const ciclos = ciclosSnap.exists() ? ciclosSnap.val() : {};
  const acuerdos = (acuerdosSnap && acuerdosSnap.exists()) ? acuerdosSnap.val() : {};
  const uid = auth.currentUser ? auth.currentUser.uid : null;

  // --- Si soy coach, reviso si tengo el flag de Coach de Cabecera (BEGIN):
  //     me hace ver también, en mi LISTA de alumnos, a todos los de BEGIN
  //     (aunque no tengan coach individual asignado). El conteo/KPI de
  //     arriba NO se toca con esto — se queda solo con Next/eXIT. ---
  let esCoachCabeceraBegin = false;
  if (role === 'coach' && uid) {
    const cabeceraSnap = await get(ref(db, `usuarios/${uid}/coachCabeceraBegin`));
    esCoachCabeceraBegin = cabeceraSnap.exists() && cabeceraSnap.val() === true;
  }

  const tbodyDashDirector = document.getElementById('tabla-alumnos-dashboard-director');
  const tbodyDashCoach = document.getElementById('tabla-alumnos-dashboard-coach');
  const tbodyDirector = document.getElementById('tabla-alumnos-director');
  const tbodyCoach = document.getElementById('tabla-alumnos-coach');
  [tbodyDashDirector, tbodyDashCoach, tbodyDirector, tbodyCoach].forEach(t => { if (t) t.innerHTML = ''; });

  // Agrupa por ciclo — 2 personas compartiendo el mismo ciclo ("socias")
  // aparecen en UNA sola fila combinada ("Paz y Andrea"), no 2 filas
  // separadas. Un set por tabla, porque cada una filtra distinto.
  const ciclosVistos = { dashDirector: new Set(), director: new Set(), dashCoach: new Set(), coach: new Set() };
  const nombreCombinadoDeCiclo = (cicloId, alumnoActual) => {
    if (!cicloId) return `${alumnoActual.nombre || ''} ${alumnoActual.apellido || ''}`.trim();
    const nombres = Object.values(alumnos)
      .filter(a => a.cicloActualId === cicloId && !a.esDemo)
      .map(a => `${a.nombre || ''} ${a.apellido || ''}`.trim())
      .filter(Boolean);
    return nombres.join(' y ') || '(sin nombre)';
  };

  Object.entries(alumnos).forEach(([alumnoId, alumno]) => {
    if (alumno.esDemo) return; // Alumno Demo del director — nunca aparece en listas ni cuenta en nada
    const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
    const acuerdo = alumno.cicloActualId ? acuerdos[alumno.cicloActualId] : null;
    const claveGrupo = alumno.cicloActualId || alumnoId; // sin ciclo, cada quien es su propio grupo
    const nombreFila = nombreCombinadoDeCiclo(alumno.cicloActualId, alumno);

    if (role === 'director') {
      if (tbodyDashDirector && pasaFiltrosDirector(alumno, ciclo, 'dash-director') && !ciclosVistos.dashDirector.has(claveGrupo)) {
        ciclosVistos.dashDirector.add(claveGrupo);
        tbodyDashDirector.appendChild(crearFilaAlumno(alumnoId, alumno, ciclo, { coach: true, fechas: false, pago: true, onboarding: true }, acuerdo, nombreFila));
      }
      if (tbodyDirector && pasaFiltrosDirector(alumno, ciclo, 'director') && !ciclosVistos.director.has(claveGrupo)) {
        ciclosVistos.director.add(claveGrupo);
        tbodyDirector.appendChild(crearFilaAlumno(alumnoId, alumno, ciclo, { coach: true, fechas: true, pago: false, onboarding: true }, null, nombreFila));
      }
    } else if (role === 'coach') {
      // Ocultar SOLO si el ciclo quedó marcado explícitamente como acuerdoCerrado:false
      // (ciclos nuevos, antes de "Guardar Acuerdo"). Los ciclos anteriores a esta
      // regla no traen el campo (undefined) y deben seguir visibles para su coach.
      const acuerdoPendiente = ciclo && ciclo.acuerdoCerrado === false;
      const esMio = ciclo && ciclo.coachId === uid && !acuerdoPendiente;
      const esBeginDeCabecera = ciclo && sinCopilotoIndividual(ciclo.programa) && esCoachCabeceraBegin && !acuerdoPendiente;
      if (!ciclo || !(esMio || esBeginDeCabecera)) return;
      if (tbodyDashCoach && !ciclosVistos.dashCoach.has(claveGrupo)) {
        ciclosVistos.dashCoach.add(claveGrupo);
        tbodyDashCoach.appendChild(crearFilaAlumno(alumnoId, alumno, ciclo, { coach: false, fase: true, fechas: true, dias: true, pago: false, onboarding: true }, null, nombreFila));
      }
      if (tbodyCoach && !ciclosVistos.coach.has(claveGrupo)) {
        ciclosVistos.coach.add(claveGrupo);
        tbodyCoach.appendChild(crearFilaAlumno(alumnoId, alumno, ciclo, { coach: false, fase: true, fechas: true, dias: true, pago: false, onboarding: true }, null, nombreFila));
      }
    }
  });

  const setTexto = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  if (role === 'director') {
    // Las 4 cajas del Dashboard (js/dashboard-director.js) leen estos números.
    window.uneqKpisDirector = calcularKpisAlumnos(alumnos, ciclos, acuerdos);
    window.dispatchEvent(new CustomEvent('uneq:kpis-director'));
  } else if (role === 'coach') {
    let activos = 0, enOnboarding = 0, esperandoDirector = 0;
    const ciclosContadosKpiCoach = new Set();
    Object.values(alumnos).forEach(alumno => {
      const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
      if (!ciclo || ciclo.coachId !== uid) return;
      if (ciclosContadosKpiCoach.has(alumno.cicloActualId)) return;
      ciclosContadosKpiCoach.add(alumno.cicloActualId);
      if (ciclo.estadoAlumno === 'activo') activos++;
      if (ciclo.estadoAlumno !== 'pausado' && ciclo.estadoProceso === 'en_onboarding') enOnboarding++;
      if (ciclo.estadoAlumno !== 'pausado' && (ciclo.estadoProceso === 'enviado_firma' || ciclo.estadoProceso === 'en_revision')) esperandoDirector++;
    });
    setTexto('kpi-coach-alumnos-activos', activos);
    setTexto('kpi-coach-en-onboarding', enOnboarding);
    setTexto('kpi-coach-esperando-director', esperandoDirector);
  }
}

['filtro-director-coach', 'filtro-director-programa', 'filtro-director-estado', 'filtro-director-nombre',
 'filtro-dash-director-coach', 'filtro-dash-director-programa', 'filtro-dash-director-estado', 'filtro-dash-director-nombre'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', cargarListasAlumnos);
});

async function renderHistorialCiclos(ciclosAnterioresIds) {
  const contenedor = document.getElementById('historial-ciclos-contenido');
  if (!contenedor) return;

  if (!ciclosAnterioresIds || !ciclosAnterioresIds.length) {
    contenedor.className = 'panel__body text-soft';
    contenedor.textContent = 'Este alumno aún no ha cursado ciclos anteriores. Cuando tome un nuevo nivel, aparecerá aquí el resumen de cada ciclo pasado.';
    return;
  }

  const snaps = await Promise.all(ciclosAnterioresIds.map(id => get(ref(db, `ciclos/${id}`))));
  const ciclosConId = ciclosAnterioresIds
    .map((id, idx) => ({ id, datos: snaps[idx].exists() ? snaps[idx].val() : null }))
    .filter(c => c.datos);

  contenedor.className = 'panel__body';
  contenedor.innerHTML = ciclosConId.map(({ id, datos: c }) => `
    <div style="padding:10px 0; border-bottom:0.5px solid var(--border);">
      <div class="flex-between">
        <div>
          <strong>${programaLabel(c.programa)}</strong>
          <span class="text-soft" style="font-size:12px;"> · ${formatFecha(c.fechaIngreso)} — ${formatFecha(c.fechaEgreso)} · ${labelEstadoAlumno(c.estadoAlumno)}</span>
        </div>
        <button class="btn btn--ghost btn-ver-detalle-historico" data-ciclo-id="${id}" style="font-size:11px; padding:4px 8px;">Ver Detalle</button>
      </div>
      <div class="hidden" id="detalle-historico-${id}" style="margin-top:10px;"></div>
    </div>`).join('') || '<p class="text-soft">Sin datos.</p>';

  contenedor.querySelectorAll('.btn-ver-detalle-historico').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cicloId = btn.dataset.cicloId;
      const panel = document.getElementById(`detalle-historico-${cicloId}`);

      if (!panel.classList.contains('hidden')) {
        panel.classList.add('hidden');
        panel.innerHTML = '';
        btn.textContent = 'Ver Detalle';
        return;
      }

      btn.textContent = 'Cargando...';
      const [testsSnap, bitacoraSnap] = await Promise.all([
        get(ref(db, `ciclos/${cicloId}/tests`)),
        get(ref(db, `bitacora/${cicloId}`))
      ]);

      const tests = testsSnap.exists() ? Object.values(testsSnap.val()) : [];
      const entradasBitacora = bitacoraSnap.exists() ? Object.values(bitacoraSnap.val()) : [];

      const testsHtml = tests.length
        ? tests.sort((a, b) => b.completadoAt - a.completadoAt).map(t => {
            const fecha = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(t.completadoAt));
            const p = t.promedios || {};
            return `<div style="font-size:13px; padding:4px 0;">${fecha} — Fase1: ${p.fase1 ?? '—'} · Fase2: ${p.fase2 ?? '—'} · Fase3: ${p.fase3 ?? '—'} · Fase4: ${p.fase4 ?? '—'}</div>`;
          }).join('')
        : '<p class="text-soft" style="font-size:13px;">Sin tests registrados en este ciclo.</p>';

      const bitacoraHtml = entradasBitacora.length
        ? entradasBitacora.sort((a, b) => b.createdAt - a.createdAt).map(e => `
            <div style="font-size:13px; padding:6px 0; border-top:0.5px solid var(--border);">
              <strong>${escaparHtml(e.titulo || '')}</strong> — ${formatFecha(e.fecha)} · ${escaparHtml(e.canal || '')}<br>${notaAHtml(e.notas)}
            </div>`).join('')
        : '<p class="text-soft" style="font-size:13px;">Sin entradas de bitácora en este ciclo.</p>';

      panel.innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px;">
          <div><strong style="font-size:13px;">Tests realizados</strong>${testsHtml}</div>
          <div><strong style="font-size:13px;">Bitácora</strong>${bitacoraHtml}</div>
        </div>`;
      panel.classList.remove('hidden');
      btn.textContent = 'Ocultar Detalle';
    });
  });
}

/* --- Bloqueo general de Datos/Ciclo tras guardar, con botón "Editar" ---
       Director: el botón desbloquea todo. Coach: Correo, Teléfono,
       Dirección y Redes Sociales, más Fase/WhatsApp en Ciclo Actual.
       Facturación Actual, Objetivo Facturación, Situación Personal y
       Objetivos Personales quedan SIEMPRE editables para el coach (sin
       importar si el resto está bloqueado). Programa, Fecha Ingreso,
       Fecha Egreso y Coach Asignado quedan SIEMPRE fijos para el
       coach — solo el director los puede tocar. */
function aplicarBloqueoDatosCiclo(bloqueado, role) {
  document.querySelectorAll('.tab-panel[data-panel="datos"] input, .tab-panel[data-panel="datos"] select, .tab-panel[data-panel="datos"] textarea')
    .forEach(el => { if (el.id !== 'datos-edad' && el.id !== 'datos-foto-input') el.disabled = bloqueado; });

  document.querySelectorAll('.tab-panel[data-panel="ciclo"] input, .tab-panel[data-panel="ciclo"] textarea')
    .forEach(el => {
      if (['ciclo-fecha-ingreso', 'ciclo-fecha-egreso', 'ciclo-whatsapp-grupo'].includes(el.id)) return;
      // El coach siempre puede editar estos 4, sin importar si el
      // resto de la pestaña está bloqueado o no.
      if (role === 'coach' && ['ciclo-facturacion-actual', 'ciclo-objetivo-facturacion', 'ciclo-situacion-personal', 'ciclo-objetivos-personales'].includes(el.id)) {
        el.disabled = false;
        return;
      }
      el.disabled = bloqueado;
    });

  // Fecha Ingreso, Fecha Egreso y Coach Asignado: el coach nunca los
  // edita, sin importar si la sección está bloqueada o no (quedan
  // siempre fijos para él). El director sigue con el flujo normal de
  // bloqueo/"Editar".
  const inputFechaIngresoCiclo = document.getElementById('ciclo-fecha-ingreso');
  const inputFechaEgresoCiclo = document.getElementById('ciclo-fecha-egreso');
  if (inputFechaIngresoCiclo) inputFechaIngresoCiclo.disabled = role === 'coach' ? true : bloqueado;
  if (inputFechaEgresoCiclo) inputFechaEgresoCiclo.disabled = role === 'coach' ? true : bloqueado;

  const selectFase = document.getElementById('ciclo-fase-metodologia');
  if (selectFase) selectFase.disabled = role === 'coach' ? false : bloqueado;

  const selectCoach = document.getElementById('ciclo-coach');
  if (selectCoach) selectCoach.disabled = role === 'coach' ? true : bloqueado;

  const btnWhatsapp = document.getElementById('ciclo-whatsapp-toggle');
  if (btnWhatsapp) btnWhatsapp.disabled = bloqueado;

  const btnFoto = document.getElementById('btn-cambiar-foto');
  if (btnFoto) btnFoto.disabled = bloqueado;

  document.querySelectorAll('#tabla-redes-sociales-body select, #tabla-redes-sociales-body input, #tabla-redes-sociales-body button')
    .forEach(el => { el.disabled = bloqueado; });
  const btnAgregarRed = document.getElementById('btn-agregar-red-social');
  if (btnAgregarRed) btnAgregarRed.disabled = bloqueado;
}

function habilitarEdicionParcialCoach() {
  ['datos-email', 'datos-telefono', 'datos-direccion-calle', 'datos-direccion-numero',
    'datos-direccion-depto', 'datos-direccion-comuna', 'datos-direccion-region', 'datos-direccion-pais',
    'ciclo-fase-metodologia', 'ciclo-whatsapp-toggle', 'btn-cambiar-foto',
    'ciclo-facturacion-actual', 'ciclo-objetivo-facturacion', 'ciclo-situacion-personal', 'ciclo-objetivos-personales'
  ].forEach(id => { const el = document.getElementById(id); if (el) el.disabled = false; });

  document.querySelectorAll('#tabla-redes-sociales-body select, #tabla-redes-sociales-body input, #tabla-redes-sociales-body button')
    .forEach(el => { el.disabled = false; });
  const btnAgregarRed = document.getElementById('btn-agregar-red-social');
  if (btnAgregarRed) btnAgregarRed.disabled = false;
}

const btnEditarDatosCiclo = document.getElementById('btn-editar-datos-ciclo');
if (btnEditarDatosCiclo) {
  btnEditarDatosCiclo.addEventListener('click', () => {
    if (getCurrentRole() === 'director') {
      aplicarBloqueoDatosCiclo(false, 'director');
    } else {
      habilitarEdicionParcialCoach();
    }
    btnEditarDatosCiclo.classList.add('hidden');
  });
}

/* --- Switch visual del grupo de WhatsApp --- */
function actualizarBotonWhatsapp(activo) {
  const btn = document.getElementById('ciclo-whatsapp-toggle');
  const hidden = document.getElementById('ciclo-whatsapp-grupo');
  if (!btn || !hidden) return;
  hidden.value = activo ? 'true' : 'false';
  btn.className = activo ? 'badge badge--activo' : 'badge badge--impaga';
  btn.textContent = activo ? '✓ Ya se unió' : 'Aún no se une al grupo';
  btn.style.cssText = 'cursor:pointer; border:none; margin-top:8px; padding:8px 14px; font-size:13px;';
}

const btnWhatsappToggle = document.getElementById('ciclo-whatsapp-toggle');
if (btnWhatsappToggle) {
  btnWhatsappToggle.addEventListener('click', () => {
    const hidden = document.getElementById('ciclo-whatsapp-grupo');
    actualizarBotonWhatsapp(hidden.value !== 'true');
  });
}


/* --- Abre la ficha de un alumno con sus datos reales --- */
async function abrirFicha(alumnoId) {
  if (getCurrentRole() === 'director') await cargarCoaches();

  const alumnoSnap = await get(ref(db, `alumnos/${alumnoId}`));
  if (!alumnoSnap.exists()) return;
  const alumno = alumnoSnap.val();

  currentAlumnoId = alumnoId;
  currentCicloId = alumno.cicloActualId || null;

  actualizarBotonAccesoAlumno(alumnoId, !!alumno.authUid);

  let ciclo = null;
  if (currentCicloId) {
    const cicloSnap = await get(ref(db, `ciclos/${currentCicloId}`));
    ciclo = cicloSnap.exists() ? cicloSnap.val() : null;
  }

  const role = getCurrentRole();

  // --- Socios: otros alumnos que comparten este mismo ciclo (mismo
  //     proyecto) — se buscan por cicloActualId, no hay una lista
  //     aparte que mantener sincronizada. ---
  let socios = [[alumnoId, alumno]];
  if (currentCicloId) {
    const todosSnap = await get(ref(db, 'alumnos'));
    const todos = todosSnap.exists() ? todosSnap.val() : {};
    socios = Object.entries(todos).filter(([, a]) => a.cicloActualId === currentCicloId);
    if (!socios.some(([id]) => id === alumnoId)) socios.push([alumnoId, alumno]);
  }
  const nombreCompletoDe = (a) => `${a.nombre || ''} ${a.apellido || ''}`.trim();
  const nombreCombinado = socios.map(([, a]) => nombreCompletoDe(a)).filter(Boolean).join(' y ') || '(sin nombre)';

  // El socio/a "principal" es el primero que quedó guardado en la
  // lista del ciclo (el que ya existía antes de agregar a alguien más).
  // Al ver la ficha de un socio/a AGREGADO, se ocultan las pestañas
  // compartidas (Ciclo Actual, Bitácora) — ya se ven completas en la
  // pestaña del principal, no hace falta repetirlas.
  const idPrincipal = (ciclo && Array.isArray(ciclo.alumnoIds) && ciclo.alumnoIds.length) ? ciclo.alumnoIds[0] : alumnoId;
  const esSocioAgregado = socios.length >= 2 && alumnoId !== idPrincipal;
  ['ciclo', 'bitacora'].forEach(tabClave => {
    document.querySelector(`.tab[data-tab="${tabClave}"]`)?.classList.toggle('hidden', esSocioAgregado);
  });

  const btnAgregarSocio = document.getElementById('btn-agregar-socio');
  if (btnAgregarSocio) btnAgregarSocio.classList.toggle('hidden', role !== 'coach' || socios.length >= 2);

  const panelSelector = document.getElementById('panel-selector-socios');
  const selectorBotones = document.getElementById('selector-socios-botones');
  if (panelSelector && selectorBotones) {
    panelSelector.classList.toggle('hidden', socios.length < 2);
    if (socios.length >= 2) {
      selectorBotones.innerHTML = socios.map(([id, a]) => `
        <button type="button" class="btn ${id === alumnoId ? 'btn--primary' : 'btn--ghost'} btn-seleccionar-socio" data-socio-id="${id}" style="font-size:12px; padding:6px 14px;">${escaparHtml(nombreCompletoDe(a) || '(sin nombre)')}</button>`).join('');
      selectorBotones.querySelectorAll('.btn-seleccionar-socio').forEach(btn => {
        btn.addEventListener('click', () => abrirFicha(btn.dataset.socioId));
      });
    }
  }

  // Siempre resetea a "Datos Generales" al abrir una ficha — evita que quede
  // pegada una pestaña restringida (ej. Pago) de una sesión o alumno anterior.
  document.querySelectorAll('.tab[data-tab]').forEach(t => t.classList.toggle('is-active', t.dataset.tab === 'datos'));
  document.querySelectorAll('.tab-panel[data-panel]').forEach(p => p.classList.toggle('is-active', p.dataset.panel === 'datos'));

  document.getElementById('ficha-nombre-alumno').textContent = nombreCombinado;
  document.getElementById('ficha-foto-alumno').src = alumno.fotoUrl || PLACEHOLDER_FOTO;
  document.getElementById('ficha-rut').textContent = alumno.rut || '—';
  document.getElementById('ficha-programa').textContent = ciclo ? textoPrograma(programaLabel(ciclo.programa), ciclo) : '—';
  document.getElementById('ficha-coach-nombre').textContent = ciclo
    ? (role === 'coach' ? getCurrentUserNombre() : (ciclo.coachId ? (coachesMap[ciclo.coachId] || '—') : (sinCopilotoIndividual(ciclo.programa) ? '🚩 Copiloto de Cabecera' : '—')))
    : '—';

  const badge = document.getElementById('ficha-badge-estado');
  const estadoFicha = estadoGeneral(ciclo);
  badge.textContent = ciclo && ciclo.estadoAlumno === 'en_proceso_matricula' ? labelEstadoAlumno('en_proceso_matricula') : estadoFicha.texto;
  badge.className = 'badge ' + estadoFicha.clase;

  document.getElementById('datos-foto-preview').src = alumno.fotoUrl || PLACEHOLDER_FOTO;
  document.getElementById('datos-nombre').value = alumno.nombre || '';
  document.getElementById('datos-apellido').value = alumno.apellido || '';
  document.getElementById('datos-rut').value = alumno.rut || '';
  document.getElementById('datos-fecha-nacimiento').value = alumno.fechaNacimiento || '';
  const avisoAlumnoEl = document.getElementById('datos-actualizado-alumno');
  if (avisoAlumnoEl) {
    if (alumno.actualizadoPorAlumnoEn) {
      avisoAlumnoEl.textContent = `✏️ El alumno actualizó sus datos el ${formatFecha(new Date(alumno.actualizadoPorAlumnoEn).toISOString().slice(0, 10))}. Revísalos antes de generar el acuerdo.`;
      avisoAlumnoEl.classList.remove('hidden');
    } else {
      avisoAlumnoEl.classList.add('hidden');
    }
  }
  actualizarEdad();
  document.getElementById('datos-genero').value = alumno.genero || '';
  setTelefono(alumno.telefono || '');
  document.getElementById('datos-email').value = alumno.email || '';
  const avisoSyncEl = document.getElementById('datos-email-aviso-sync');
  if (avisoSyncEl) {
    if (alumno.avisoSyncCorreo) {
      avisoSyncEl.textContent = `⚠️ ${alumno.avisoSyncCorreo}`;
      avisoSyncEl.classList.remove('hidden');
    } else {
      avisoSyncEl.classList.add('hidden');
    }
  }
  const dir = alumno.direccion || {};
  document.getElementById('datos-direccion-calle').value = dir.calle || '';
  document.getElementById('datos-direccion-numero').value = dir.numero || '';
  document.getElementById('datos-direccion-depto').value = dir.departamento || '';
  if (dir.pais || dir.region || dir.comuna) {
    await precargarDireccionGuardada({ pais: dir.pais, region: dir.region, comuna: dir.comuna });
  } else {
    await prepararCamposDireccionVacios();
  }
  document.getElementById('datos-ocupacion').value = alumno.ocupacion || '';
  document.getElementById('datos-ocupacion-especialidad').value = alumno.ocupacionEspecialidad || '';
  actualizarCampoEspecialidad();

  const tbodyRedes = document.getElementById('tabla-redes-sociales-body');
  tbodyRedes.innerHTML = '';
  const redes = alumno.redesSociales ? Object.values(alumno.redesSociales) : [];
  redes.forEach(agregarFilaRedSocial);

  const selectCoach = document.getElementById('ciclo-coach');
  if (role === 'director') {
    poblarSelectCoaches(selectCoach, ciclo ? ciclo.coachId : null);
    selectCoach.disabled = false;
  } else {
    selectCoach.innerHTML = `<option>${escaparHtml(getCurrentUserNombre())}</option>`;
    selectCoach.disabled = true;
  }

  // --- Fecha Ingreso/Egreso: el director siempre las puede corregir a
  //     mano (casos especiales, alumnos antiguos que se cargan con su
  //     fecha real) — coach/mentor las ven, pero bloqueadas. Independiente
  //     del bloqueo general de la ficha (ver aplicarBloqueoDatosCiclo). ---
  const inputFechaIngresoCiclo = document.getElementById('ciclo-fecha-ingreso');
  const inputFechaEgresoCiclo = document.getElementById('ciclo-fecha-egreso');
  const puedeEditarFechasCiclo = role === 'director';
  if (inputFechaIngresoCiclo) inputFechaIngresoCiclo.disabled = !puedeEditarFechasCiclo;
  if (inputFechaEgresoCiclo) inputFechaEgresoCiclo.disabled = !puedeEditarFechasCiclo;

  if (ciclo) {
    document.getElementById('ciclo-programa').value = ciclo.programa || 'begin';
    document.getElementById('ciclo-fecha-ingreso').value = ciclo.fechaIngreso || '';
    document.getElementById('ciclo-fecha-egreso').value = ciclo.fechaEgreso || '';
    document.getElementById('ciclo-facturacion-actual').value = ciclo.facturacionActual || '';
    document.getElementById('ciclo-objetivo-facturacion').value = ciclo.objetivoFacturacion || '';
    document.getElementById('ciclo-situacion-personal').value = ciclo.situacionPersonal || '';
    document.getElementById('ciclo-objetivos-personales').value = ciclo.objetivosPersonales || '';
    document.getElementById('ciclo-fase-metodologia').value = ciclo.faseMetodologia || '';
    actualizarBotonWhatsapp(!!ciclo.enGrupoWhatsapp);
  }
  actualizarCampoCoachSegunPrograma('ciclo-programa', 'campo-ciclo-coach', 'aviso-ciclo-begin-sin-coach');

  const estadoProceso = ciclo ? ciclo.estadoProceso : 'asignado';
  estadoProcesoActual = estadoProceso;
  const estadoAlumnoActual = ciclo ? ciclo.estadoAlumno : null;
  document.getElementById('ficha-stepper').innerHTML = renderStepper(estadoProceso);

  document.getElementById('panel-marcar-egresado').classList.toggle('hidden', !(role === 'director' && estadoAlumnoActual === 'activo'));
  actualizarPanelBloqueoPago(ciclo, role);
  actualizarPanelCongelar(ciclo, role);
  document.getElementById('panel-nuevo-ciclo').classList.toggle('hidden', !(role === 'director' && estadoAlumnoActual === 'egresado'));
  if (role === 'director' && estadoAlumnoActual === 'egresado') {
    poblarSelectCoaches(document.getElementById('nuevo-ciclo-coach'), null);
    actualizarCampoCoachSegunPrograma('nuevo-ciclo-programa', 'campo-nuevo-ciclo-coach', 'aviso-nuevo-ciclo-begin-sin-coach');
    cicloBaseRenovacion = ciclo;
    prepararContinuidadNuevoCiclo();
    autocompletarMontoNuevoCiclo();
  }

  await renderHistorialCiclos(alumno.ciclosAnteriores);

  await cargarTestParaCiclo(currentCicloId, alumnoId, ciclo && ciclo.alumnoIds, nombreCompletoDe(alumno) || nombreCombinado);
  await cargarAcuerdoParaCiclo(currentCicloId);
  await cargarBitacoraParaCiclo(currentCicloId, estadoProceso === 'matricula_finalizada');

  const listoParaGenerarAcuerdo = datosGeneralesCompletos(alumno) && cicloCompleto(ciclo);
  renderAcciones(estadoProceso, role, listoParaGenerarAcuerdo, estadoAlumnoActual === 'pausado');

  // --- Bloqueo general: si Datos+Ciclo ya están completos, se bloquea todo
  //     y aparece "Editar" (alcance según rol). Si aún falta algo, queda
  //     editable para poder completarlo. ---
  const btnEditar = document.getElementById('btn-editar-datos-ciclo');
  const datosCicloCompletos = datosGeneralesCompletos(alumno) && cicloCompleto(ciclo);
  if (datosCicloCompletos) {
    aplicarBloqueoDatosCiclo(true, role);
    btnEditar.classList.remove('hidden');
  } else {
    aplicarBloqueoDatosCiclo(false, role);
    btnEditar.classList.add('hidden');
  }

  // La Fase de la Metodología forma parte del bloqueo general (botón
  // "Editar") — solo se fuerza deshabilitada si aún no corresponde
  // mostrarla (antes de "Proceso de Matrícula Finalizado"). El coach
  // queda afuera de esta restricción — para él, Fase siempre editable.
  if (estadoProceso !== 'matricula_finalizada' && role !== 'coach') {
    document.getElementById('ciclo-fase-metodologia').disabled = true;
  }

  // --- Bloqueos de mayor prioridad, exclusivos para el coach (pisan lo de arriba) ---
  const panelCandado = document.getElementById('panel-candado');
  if (role === 'coach' && (estadoProceso === 'enviado_firma' || estadoProceso === 'en_revision')) {
    aplicarBloqueoCamposFicha(true);
    btnEditar.classList.add('hidden');
    panelCandado.classList.add('hidden');
  } else if (ciclo && estadoProceso === 'matricula_finalizada') {
    bloqueoActual = !!ciclo.bloqueoCoach;
    if (role === 'coach') {
      setCandado(bloqueoActual);
    } else {
      panelCandado.classList.add('hidden');
    }
  } else {
    bloqueoActual = false;
    panelCandado.classList.add('hidden');
  }

  showView('view-ficha-alumno');
  guardarSub('ficha', { alumnoId, tab: 'datos' });
  marcarNavActivo('alumnos');
  document.getElementById('topbar-title').textContent = 'Ficha de Alumno';
}

/* ============================================================
   Listeners (se enganchan una sola vez al cargar el módulo)
   ============================================================ */

const btnCrearAlumno = document.getElementById('btn-crear-alumno');
if (btnCrearAlumno) {
  btnCrearAlumno.addEventListener('click', async () => {
    const errorEl = document.getElementById('nuevo-alumno-error');
    errorEl.classList.add('hidden');

    const nombre = document.getElementById('nuevo-alumno-nombre').value.trim();
    const apellido = document.getElementById('nuevo-alumno-apellido').value.trim();
    const telefonoNuevo = selectorTelefonoNuevo.obtenerNumero(); // "+56 987654321"
    const emailNuevo = document.getElementById('nuevo-alumno-email').value.trim();
    const paisNuevo = document.getElementById('nuevo-alumno-pais').value;
    const programa = document.getElementById('nuevo-alumno-programa').value;
    const esMembresia = programa === 'next' && document.getElementById('nuevo-alumno-membresia').checked;
    const esVitalicio = programa === 'open' && !!(document.getElementById('nuevo-alumno-vitalicio') || {}).checked;
    const coachId = sinCopilotoIndividual(programa) ? null : document.getElementById('nuevo-alumno-coach').value;
    const monto = document.getElementById('nuevo-alumno-monto').value.trim();
    const residencia = residenciaDePais(paisNuevo);
    const moneda = monedaPorResidencia(residencia); // Chile → CLP, extranjero → USD
    const fechaIngresoNuevo = document.getElementById('nuevo-alumno-fecha-ingreso').value || hoyISO();
    const fechaEgresoNuevo = (programa === 'next' && document.getElementById('nuevo-alumno-membresia').checked)
      ? null : calcularFechaEgreso(fechaIngresoNuevo, programa);
    const saldoNuevo = document.getElementById('nuevo-alumno-saldo').value;
    const descuento = esMembresia ? '0' : document.getElementById('nuevo-alumno-descuento').value.trim();
    const abono = esMembresia ? '0' : document.getElementById('nuevo-alumno-abono').value.trim();

    const faltantes = [];
    if (!nombre) faltantes.push('nombre');
    if (!apellido) faltantes.push('apellido');
    if (!telefonoNuevo) faltantes.push('teléfono');
    if (!emailNuevo) faltantes.push('correo');
    if (!paisNuevo) faltantes.push('país');
    if (!sinCopilotoIndividual(programa) && !coachId) faltantes.push('copiloto asignado');
    if (faltantes.length) {
      errorEl.textContent = `Completa: ${faltantes.join(', ')}.`;
      errorEl.classList.remove('hidden');
      return;
    }
    if (selectorTelefonoNuevo.digitosNacionales() < 6) {
      errorEl.textContent = 'El teléfono no parece válido (revisa el código de país y el número).';
      errorEl.classList.remove('hidden');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNuevo)) {
      errorEl.textContent = 'El correo no parece válido.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (!(parsearMonto(monto) > 0)) {
      errorEl.textContent = moneda === 'USD'
        ? 'Falta el monto del programa: indica el tipo de cambio (o defínelo en Configuración).'
        : 'Falta el monto del programa. Revisa los precios en Configuración.';
      errorEl.classList.remove('hidden');
      return;
    }

    btnCrearAlumno.disabled = true;
    btnCrearAlumno.textContent = 'Creando...';

    try {
      const cuotas = {};
      if (!esMembresia) {
        document.querySelectorAll('#tabla-cuotas-nuevo tbody tr').forEach(row => {
          const inputs = row.querySelectorAll('input');
          const fecha = inputs[0].value;
          const montoCuota = inputs[1].value.trim();
          if (fecha || montoCuota) {
            const cuotaId = push(ref(db)).key;
            cuotas[cuotaId] = { fecha, monto: montoCuota, estado: 'pendiente' };
          }
        });
      }

      const alumnoRef = push(ref(db, 'alumnos'));
      const alumnoId = alumnoRef.key;
      await set(alumnoRef, {
        nombre, apellido,
        rut: '', fechaNacimiento: '', genero: '', telefono: telefonoNuevo, email: emailNuevo, direccion: { pais: paisNuevo }, ocupacion: '', fotoUrl: '',
        residencia,
        coachId,
        cicloActualId: null,
        ciclosAnteriores: [],
        createdAt: Date.now()
      });

      // Membresía: el "monto" ingresado es el mensual, y las cuotas
      // parten vacías — cada pago del mes se va agregando desde la
      // ficha a medida que llega, no de antemano.
      await crearCiclo({
        alumnoId, coachId, programa,
        modalidadPago: esMembresia ? 'membresia' : null,
        acuerdoPago: esMembresia
          ? { montoMensual: monto, moneda, cuotas: {}, pdfUrl: '' }
          : { montoTotal: monto, moneda, descuento, abono, saldo: saldoNuevo || monto, cuotas, pdfUrl: '' },
        fechaIngreso: fechaIngresoNuevo,
        fechaEgreso: fechaEgresoNuevo,
        acuerdoCerrado: true, // un solo guardado: el copiloto ya lo ve
        vitalicio: esVitalicio
      });

      if (origenPreOnboardingId) {
        await set(ref(db, `agendamiento/recienCerrados/${origenPreOnboardingId}`), null).catch(() => {});
        origenPreOnboardingId = null;
      }

      ['nuevo-alumno-nombre', 'nuevo-alumno-apellido', 'nuevo-alumno-telefono', 'nuevo-alumno-email', 'nuevo-alumno-monto', 'nuevo-alumno-descuento', 'nuevo-alumno-abono']
        .forEach(id => { document.getElementById(id).value = ''; });
      document.getElementById('nuevo-alumno-programa').value = 'begin';
      document.getElementById('nuevo-alumno-membresia').checked = false;
      const chkVit = document.getElementById('nuevo-alumno-vitalicio'); if (chkVit) chkVit.checked = false;
      actualizarCampoMembresiaSegunPrograma();
      paisManualNuevoAlumno = false;
      selectorTelefonoNuevo.restablecer();
      document.getElementById('nuevo-alumno-pais').value = 'Chile';
      document.getElementById('nuevo-alumno-tipo-cambio').value = '';
      actualizarFormularioNuevoAlumno();
      poblarSelectCoaches(document.getElementById('nuevo-alumno-coach'), null);
      const tbodyCuotasNuevo = document.querySelector('#tabla-cuotas-nuevo tbody');
      tbodyCuotasNuevo.innerHTML = '<tr><td><input type="date"></td><td><input placeholder="$0"></td><td><button class="btn btn--danger">Quitar</button></td></tr>';
      tbodyCuotasNuevo.querySelector('.btn--danger').addEventListener('click', (ev) => ev.target.closest('tr').remove());
      recalcularTotalesNuevoAlumno();

      await cargarListasAlumnos();
      setNav('alumnos');
    } catch (err) {
      errorEl.textContent = 'Error al crear el alumno. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnCrearAlumno.disabled = false;
      btnCrearAlumno.textContent = 'Guardar Alumno';
    }
  });
}

const btnGuardarDatos = document.getElementById('btn-guardar-datos');
if (btnGuardarDatos) {
  btnGuardarDatos.addEventListener('click', async () => {
    if (!currentAlumnoId) return;
    const errorEl = document.getElementById('datos-error');
    errorEl.classList.add('hidden');

    const datosForm = {
      nombre: document.getElementById('datos-nombre').value.trim(),
      apellido: document.getElementById('datos-apellido').value.trim(),
      rut: document.getElementById('datos-rut').value.trim(),
      fechaNacimiento: document.getElementById('datos-fecha-nacimiento').value,
      genero: document.getElementById('datos-genero').value,
      telefono: getTelefono(),
      email: document.getElementById('datos-email').value.trim(),
      direccion: {
        calle: document.getElementById('datos-direccion-calle').value.trim(),
        numero: document.getElementById('datos-direccion-numero').value.trim(),
        departamento: document.getElementById('datos-direccion-depto').value.trim(),
        comuna: document.getElementById('datos-direccion-comuna').value.trim(),
        region: (() => { const el = document.getElementById('datos-direccion-region'); return el.value && el.options[el.selectedIndex] ? el.options[el.selectedIndex].text.trim() : ''; })(),
        pais: nombrePaisDesdeCodigo(document.getElementById('datos-direccion-pais').value)
      },
      ocupacion: document.getElementById('datos-ocupacion').value,
      ocupacionEspecialidad: document.getElementById('datos-ocupacion-especialidad').value.trim(),
      redesSociales: (() => {
        const redes = {};
        document.querySelectorAll('#tabla-redes-sociales-body tr').forEach((row, idx) => {
          const plataforma = row.querySelector('.red-social-plataforma').value;
          const usuario = row.querySelector('.red-social-usuario').value.trim();
          if (usuario) redes[`r${idx}_${Date.now()}`] = { plataforma, usuario };
        });
        return redes;
      })()
    };

    const faltantesDatos = validarDatosGenerales(datosForm);
    if (faltantesDatos.length > 0) {
      errorEl.textContent = 'Faltan datos por completar — revisa los campos marcados en rojo.';
      errorEl.classList.remove('hidden');
      marcarCamposFaltantes(faltantesDatos);
      return;
    }
    marcarCamposFaltantes([]);

    btnGuardarDatos.disabled = true;
    try {
      await update(ref(db, `alumnos/${currentAlumnoId}`), datosForm);
      if (currentCicloId) await iniciarOnboardingSiCorresponde(currentCicloId);
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } finally {
      btnGuardarDatos.disabled = false;
    }
  });
}

// Socias: para pasar a la Fase 2 las dos deben haber publicado TODOS sus hitos personales de la Fase 1.
// Devuelve una lista de textos con lo que falta ([] = todo al día o no hay socia).
async function faltantesFase1Socias(cicloId) {
  const idsSnap = await get(ref(db, `ciclos/${cicloId}/alumnoIds`));
  const raw = idsSnap.exists() ? idsSnap.val() : [];
  const ids = Array.isArray(raw) ? raw : Object.values(raw || {});
  if (ids.length < 2) return [];
  const [defSnap, hitosSnap] = await Promise.all([get(ref(db, 'configuracion/hitosDefinidos')), get(ref(db, 'hitos'))]);
  const defs = Object.entries(defSnap.exists() ? defSnap.val() : {}).filter(([, d]) => d.fase === 'fase1' && d.activo !== false);
  const hitos = Object.values(hitosSnap.exists() ? hitosSnap.val() : {}).filter(h => h && h.proyectoId === cicloId && h.fase === 'fase1' && h.estado !== 'oculto_denuncia');
  const faltantes = [];
  const todos = hitosSnap.exists() ? hitosSnap.val() : {};
  for (const id of ids) {
    // Un hito publicado y después borrado sigue contando: está bloqueado y no se puede publicar de nuevo.
    const bloqueos = await bloqueosDeAlumno(id);
    const faltan = defs.filter(([defId]) => !hitos.some(h => h.hitoDefId === defId && h.alumnoIdPublicador === id) && !(bloqueos[defId] && !todos[bloqueos[defId]]));
    if (!faltan.length) continue;
    const aSnap = await get(ref(db, `alumnos/${id}`));
    const nombre = aSnap.exists() ? `${aSnap.val().nombre || ''} ${aSnap.val().apellido || ''}`.trim() : id;
    faltantes.push(`${nombre}: ${faltan.map(([, d]) => d.titulo).join(', ')}`);
  }
  return faltantes;
}

const btnGuardarCiclo = document.getElementById('btn-guardar-ciclo');
if (btnGuardarCiclo) {
  btnGuardarCiclo.addEventListener('click', async () => {
    if (!currentCicloId) return;
    const errorElCiclo = document.getElementById('ciclo-error');
    errorElCiclo.classList.add('hidden');

    const datos = {
      facturacionActual: document.getElementById('ciclo-facturacion-actual').value.trim(),
      objetivoFacturacion: document.getElementById('ciclo-objetivo-facturacion').value.trim(),
      situacionPersonal: document.getElementById('ciclo-situacion-personal').value.trim(),
      objetivosPersonales: document.getElementById('ciclo-objetivos-personales').value.trim(),
      faseMetodologia: document.getElementById('ciclo-fase-metodologia').value,
      enGrupoWhatsapp: document.getElementById('ciclo-whatsapp-grupo').value === 'true'
    };

    const faltantesCiclo = validarCiclo(datos);
    if (faltantesCiclo.length > 0) {
      errorElCiclo.textContent = 'Faltan datos por completar — revisa los campos marcados en rojo.';
      errorElCiclo.classList.remove('hidden');
      marcarCamposFaltantes(faltantesCiclo);
      return;
    }
    marcarCamposFaltantes([]);

    btnGuardarCiclo.disabled = true;
    try {
      // Con socias, no se pasa de la Fase 1 hasta que ambas publiquen sus hitos personales.
      const faseNueva = parseInt((datos.faseMetodologia.match(/d/) || [0])[0], 10);
      if (faseNueva >= 2) {
        const faseActualSnap = await get(ref(db, `ciclos/${currentCicloId}/faseMetodologia`));
        const faseActual = parseInt(((faseActualSnap.exists() ? String(faseActualSnap.val()) : '').match(/d/) || [0])[0], 10);
        if (faseActual < 2) {
          const faltan = await faltantesFase1Socias(currentCicloId);
          if (faltan.length) {
            errorElCiclo.textContent = 'No se puede pasar a la Fase 2 todavía: ambas socias deben publicar todos sus hitos personales de la Fase 1. Falta — ' + faltan.join(' · ');
            errorElCiclo.classList.remove('hidden');
            btnGuardarCiclo.disabled = false;
            return;
          }
        }
      }
      if (getCurrentRole() === 'director') {
        const programaActualCiclo = document.getElementById('ciclo-programa').value;
        datos.coachId = sinCopilotoIndividual(programaActualCiclo) ? null : document.getElementById('ciclo-coach').value;
        const fechaIngresoManual = document.getElementById('ciclo-fecha-ingreso').value;
        const fechaEgresoManual = document.getElementById('ciclo-fecha-egreso').value;
        if (fechaIngresoManual) datos.fechaIngreso = fechaIngresoManual;
        if (fechaEgresoManual) datos.fechaEgreso = fechaEgresoManual;
      }
      await update(ref(db, `ciclos/${currentCicloId}`), datos);
      await iniciarOnboardingSiCorresponde(currentCicloId);
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } finally {
      btnGuardarCiclo.disabled = false;
    }
  });
}

const btnGenerarAcuerdo = document.getElementById('btn-generar-acuerdo');
if (btnGenerarAcuerdo) {
  btnGenerarAcuerdo.addEventListener('click', async () => {
    if (!currentCicloId) return;
    const cicloSnap = await get(ref(db, `ciclos/${currentCicloId}`));
    const cicloActual = cicloSnap.exists() ? cicloSnap.val() : {};
    // Para todos menos Membresía, la fecha de egreso tiene que estar
    // escrita a mano ANTES de generar el acuerdo — si no, el PDF
    // saldría con una fecha inventada, que es justo el bug que
    // arreglamos. Membresía no tiene fecha de egreso fija, así que no
    // aplica esta validación.
    if (cicloActual.modalidadPago !== 'membresia' && !cicloActual.fechaEgreso) {
      alert('Antes de generar el acuerdo, completa la Fecha de Egreso en la pestaña "Ciclo Actual".');
      return;
    }
    btnGenerarAcuerdo.disabled = true;
    btnGenerarAcuerdo.textContent = 'Generando PDF...';
    try {
      await generarPdfAcuerdo(currentAlumnoId, currentCicloId);
      await generarAcuerdoYEnviarRevision(currentCicloId);
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } catch (err) {
      console.error('Error al generar el PDF del acuerdo:', err);
      alert('No se pudo generar el PDF del acuerdo. Revisa la consola (F12) y mándale el error a Claude. Detalle: ' + (err && err.message ? err.message : err));
    } finally {
      btnGenerarAcuerdo.disabled = false;
      btnGenerarAcuerdo.textContent = 'Generar Acuerdo y Enviar a Revisión';
    }
  });
}

const btnEnviarRevision = document.getElementById('btn-enviar-a-revision');
if (btnEnviarRevision) {
  btnEnviarRevision.addEventListener('click', async () => {
    if (!currentCicloId) {
      alert('No se encontró el ciclo de este alumno. Recarga la página e intenta de nuevo.');
      return;
    }
    btnEnviarRevision.disabled = true;
    try {
      await marcarEnviadoParaFirma(currentCicloId);
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } catch (err) {
      console.error('Error al marcar como enviado a revisión:', err);
      alert('No se pudo actualizar el estado. Revisa la consola (F12) y avísale a Felipe con la captura.');
      btnEnviarRevision.disabled = false;
    }
  });
}

const btnFirmaProcesada = document.getElementById('btn-marcar-firma-procesada');
if (btnFirmaProcesada) {
  btnFirmaProcesada.addEventListener('click', async () => {
    if (!currentCicloId) return;
    const fecha = document.getElementById('input-fecha-firma').value;
    if (!fecha) { alert('Selecciona la fecha real de la firma.'); return; }
    btnFirmaProcesada.disabled = true;
    await marcarFirmaProcesada(currentCicloId, fecha);
    await abrirFicha(currentAlumnoId);
    await cargarListasAlumnos();
    btnFirmaProcesada.disabled = false;
  });
}

const btnToggleCandado = document.getElementById('btn-toggle-candado');
if (btnToggleCandado) {
  btnToggleCandado.addEventListener('click', async () => {
    if (!currentCicloId) return;
    bloqueoActual = !bloqueoActual;
    setCandado(bloqueoActual);
    await toggleCandado(currentCicloId, bloqueoActual);
  });
}

/* --- Autocompleta el Monto Total según el programa elegido.
       CLP: usa el precio base directo. USD: usa el tipo de cambio manual
       que ingresa el director (precioClp / tipoCambio). --- */
/* --- BEGIN no lleva coach individual (lo ve el Coach de Cabecera) —
       oculta el campo "Coach Asignado" cuando el programa elegido es
       Begin, en los 3 lugares donde se elige programa + coach. --- */
function actualizarCampoCoachSegunPrograma(selectProgramaId, campoCoachId, avisoId) {
  const selectPrograma = document.getElementById(selectProgramaId);
  const campoCoach = document.getElementById(campoCoachId);
  if (!selectPrograma || !campoCoach) return;
  const esBegin = sinCopilotoIndividual(selectPrograma.value);
  campoCoach.classList.toggle('hidden', esBegin);
  const aviso = avisoId ? document.getElementById(avisoId) : null;
  if (aviso) aviso.classList.toggle('hidden', !esBegin);
}

function actualizarCampoMembresiaSegunPrograma() {
  const selectPrograma = document.getElementById('nuevo-alumno-programa');
  const campoMembresia = document.getElementById('campo-nuevo-alumno-membresia');
  const checkboxMembresia = document.getElementById('nuevo-alumno-membresia');
  if (!selectPrograma || !campoMembresia) return;
  const esNext = selectPrograma.value === 'next';
  campoMembresia.classList.toggle('hidden', !esNext);
  const campoVitalicio = document.getElementById('campo-nuevo-alumno-vitalicio');
  if (campoVitalicio) {
    const esOpen = selectPrograma.value === 'open';
    campoVitalicio.classList.toggle('hidden', !esOpen);
    const chk = document.getElementById('nuevo-alumno-vitalicio');
    if (!esOpen && chk) chk.checked = false;
  }
  if (!esNext && checkboxMembresia) {
    checkboxMembresia.checked = false;
    actualizarFormularioPagoSegunMembresia();
  }
}

function actualizarFormularioPagoSegunMembresia() {
  const checkboxMembresia = document.getElementById('nuevo-alumno-membresia');
  const esMembresia = checkboxMembresia ? checkboxMembresia.checked : false;
  const labelMonto = document.getElementById('label-nuevo-alumno-monto');
  const bloquePagoNormal = document.getElementById('bloque-pago-normal');
  const avisoMembresia = document.getElementById('aviso-pago-membresia');
  if (labelMonto) labelMonto.textContent = esMembresia ? 'Monto Mensual' : 'Monto del Programa';
  if (bloquePagoNormal) bloquePagoNormal.classList.toggle('hidden', esMembresia);
  if (avisoMembresia) avisoMembresia.classList.toggle('hidden', !esMembresia);
}

const checkboxNuevoAlumnoMembresia = document.getElementById('nuevo-alumno-membresia');
if (checkboxNuevoAlumnoMembresia) checkboxNuevoAlumnoMembresia.addEventListener('change', actualizarFormularioPagoSegunMembresia);

async function autocompletarMontoNuevoAlumno() {
  const selectPrograma = document.getElementById('nuevo-alumno-programa');
  const selectMoneda = document.getElementById('nuevo-alumno-moneda');
  const inputMonto = document.getElementById('nuevo-alumno-monto');
  const inputTipoCambio = document.getElementById('nuevo-alumno-tipo-cambio');
  const campoTipoCambio = document.getElementById('campo-tipo-cambio');
  if (!selectPrograma || !selectMoneda || !inputMonto) return;

  await cargarPreciosProgramas(); // precios y tipo de cambio de Configuración
  const programa = PROGRAMAS[selectPrograma.value];
  if (!programa) return;
  // OPEN Vitalicio tiene precio propio (Configuración).
  const esVitalicio = selectPrograma.value === 'open' && !!(document.getElementById('nuevo-alumno-vitalicio') || {}).checked;
  const precioBase = esVitalicio ? VITALICIO.precioClp : programa.precioClp;

  if (!selectMoneda.value) { // todavía sin país
    if (campoTipoCambio) campoTipoCambio.classList.add('hidden');
    inputMonto.value = '';
  } else if (selectMoneda.value === 'CLP') {
    if (campoTipoCambio) campoTipoCambio.classList.add('hidden');
    inputMonto.value = precioBase.toLocaleString('es-CL');
  } else if (selectMoneda.value === 'USD') {
    if (campoTipoCambio) campoTipoCambio.classList.remove('hidden');
    if (inputTipoCambio && !inputTipoCambio.value && tipoCambioConfigurado() > 0) inputTipoCambio.value = tipoCambioConfigurado();
    const tipoCambio = parseFloat(inputTipoCambio ? inputTipoCambio.value : '');
    inputMonto.value = tipoCambio > 0 ? formatMonto(Math.round((precioBase / tipoCambio) * 100) / 100, 'USD') : '';
  }
  recalcularTotalesNuevoAlumno();
}

/* --- Totales automáticos del formulario: Monto Total a Pagar = programa − descuento;
       Saldo por Pagar = total − abono (y se avisa si las cuotas no lo cubren). --- */
function recalcularTotalesNuevoAlumno() {
  const moneda = document.getElementById('nuevo-alumno-moneda').value || 'CLP';
  const monto = parsearMonto(document.getElementById('nuevo-alumno-monto').value);
  const descuento = parsearMonto(document.getElementById('nuevo-alumno-descuento').value);
  const abono = parsearMonto(document.getElementById('nuevo-alumno-abono').value);
  const total = Math.max(monto - descuento, 0);
  const saldo = Math.max(total - abono, 0);
  document.getElementById('nuevo-alumno-total').value = monto ? formatMonto(total, moneda) : '';
  document.getElementById('nuevo-alumno-saldo').value = monto ? formatMonto(saldo, moneda) : '';

  const avisoEl = document.getElementById('nuevo-alumno-aviso-cuotas');
  let suma = 0, hayCuotas = false;
  document.querySelectorAll('#tabla-cuotas-nuevo tbody tr').forEach(fila => {
    const montoCuota = fila.querySelectorAll('input')[1].value.trim();
    if (montoCuota) { hayCuotas = true; suma += parsearMonto(montoCuota); }
  });
  if (!avisoEl) return;
  avisoEl.classList.toggle('hidden', !(monto && hayCuotas));
  if (monto && hayCuotas) {
    const diferencia = Math.round((saldo - suma) * 100) / 100;
    avisoEl.textContent = Math.abs(diferencia) < 0.5
      ? '✔ Las cuotas cubren el saldo.'
      : `Las cuotas suman ${formatMonto(suma, moneda)} y el saldo es ${formatMonto(saldo, moneda)} (${diferencia > 0 ? 'faltan' : 'sobran'} ${formatMonto(Math.abs(diferencia), moneda)}).`;
  }
}
const selectNuevoAlumnoPrograma = document.getElementById('nuevo-alumno-programa');
const selectNuevoAlumnoMoneda = document.getElementById('nuevo-alumno-moneda');
const inputNuevoAlumnoTipoCambio = document.getElementById('nuevo-alumno-tipo-cambio');
if (selectNuevoAlumnoPrograma) {
  selectNuevoAlumnoPrograma.addEventListener('change', autocompletarMontoNuevoAlumno);
  selectNuevoAlumnoPrograma.addEventListener('change', () => { actualizarFechasNuevoAlumno(); actualizarAvisoCopilotoNuevoAlumno(); });
  selectNuevoAlumnoPrograma.addEventListener('change', () => actualizarCampoCoachSegunPrograma('nuevo-alumno-programa', 'campo-nuevo-alumno-coach', 'aviso-nuevo-alumno-begin-sin-coach'));
  selectNuevoAlumnoPrograma.addEventListener('change', actualizarCampoMembresiaSegunPrograma);
}
if (selectNuevoAlumnoMoneda) selectNuevoAlumnoMoneda.addEventListener('change', autocompletarMontoNuevoAlumno);

// La moneda sigue al país: Chile → CLP, extranjero → USD (el campo de moneda va bloqueado).
let paisManualNuevoAlumno = false;

// Fechas automáticas: ingreso = hoy; egreso = ingreso + meses de acceso del programa (membresía: sin fecha fija).
function actualizarFechasNuevoAlumno() {
  const programa = document.getElementById('nuevo-alumno-programa').value;
  const esMembresia = programa === 'next' && document.getElementById('nuevo-alumno-membresia').checked;
  const ingreso = hoyISO();
  document.getElementById('nuevo-alumno-fecha-ingreso').value = ingreso;
  document.getElementById('nuevo-alumno-fecha-egreso').value = esMembresia ? '' : calcularFechaEgreso(ingreso, programa);
  const aviso = document.getElementById('aviso-nuevo-alumno-egreso');
  if (aviso) {
    const texto = esMembresia ? 'Membresía: no tiene fecha de egreso fija (se renueva mes a mes).'
      : (programa === 'exit' ? 'eXIT: 12 meses de acceso a la app. El acompañamiento de Maca y Felipe y las 8 sesiones son solo los primeros 6 meses.' : '');
    aviso.textContent = texto;
    aviso.classList.toggle('hidden', !texto);
  }
}

// El aviso de BEGIN/OPEN dice qué copiloto queda asignado (el de cabecera).
function actualizarAvisoCopilotoNuevoAlumno() {
  const aviso = document.getElementById('aviso-nuevo-alumno-begin-sin-coach');
  if (!aviso) return;
  aviso.textContent = copilotoCabeceraNombre
    ? `🚩 Copiloto asignado automáticamente: ${copilotoCabeceraNombre} (Copiloto de Cabecera de BEGIN y OPEN).`
    : '🚩 BEGIN y OPEN los ve el Copiloto de Cabecera, pero todavía no hay uno definido (se asigna en Copilotos).';
}

async function aplicarPaisNuevoAlumno() {
  const pais = document.getElementById('nuevo-alumno-pais');
  const moneda = document.getElementById('nuevo-alumno-moneda');
  if (!pais || !moneda) return;
  moneda.value = pais.value ? monedaPorResidencia(residenciaDePais(pais.value)) : '';
  await autocompletarMontoNuevoAlumno();
}

// Deja todo coherente con el programa, el país y las fechas elegidos.
function actualizarFormularioNuevoAlumno() {
  actualizarFechasNuevoAlumno();
  actualizarAvisoCopilotoNuevoAlumno();
  return aplicarPaisNuevoAlumno();
}

if (document.getElementById('nuevo-alumno-pais')) {
  poblarSelectPaisesPorNombre(document.getElementById('nuevo-alumno-pais'), 'Chile')
    .then(() => aplicarPaisNuevoAlumno())
    .catch(err => console.error('No se pudo cargar la lista de países:', err));
}
document.getElementById('nuevo-alumno-pais')?.addEventListener('change', (ev) => {
  paisManualNuevoAlumno = true;
  // Si aún no hay número, el código del teléfono sigue al país elegido.
  if (selectorTelefonoNuevo && selectorTelefonoNuevo.digitosNacionales() === 0) {
    const iso = codigoPaisDesdeNombre(ev.target.value);
    if (iso) selectorTelefonoNuevo.establecerIso(iso, { silencioso: true });
  }
  aplicarPaisNuevoAlumno();
});
// Teléfono con selector de código de país (Chile por defecto): mientras no se elija el País a mano,
// el País sigue al código del teléfono.
let selectorTelefonoNuevo = null;
function sincronizarPaisConTelefonoNuevoAlumno() {
  const paisSelect = document.getElementById('nuevo-alumno-pais');
  if (!paisSelect || !selectorTelefonoNuevo || paisManualNuevoAlumno) return;
  const nombre = nombrePaisDesdeCodigo(selectorTelefonoNuevo.obtenerIso());
  paisSelect.value = [...paisSelect.options].some(o => o.value === nombre) ? nombre : '';
  aplicarPaisNuevoAlumno();
}
const inputTelefonoNuevo = document.getElementById('nuevo-alumno-telefono');
if (inputTelefonoNuevo) {
  selectorTelefonoNuevo = montarSelectorTelefono(inputTelefonoNuevo, { onCambio: sincronizarPaisConTelefonoNuevoAlumno });
}
// Todos los demás campos de teléfono de la app (fichas, socio, copilotos, mentores, Mis Datos, soporte…).
activarSelectoresTelefono();
['nuevo-alumno-descuento', 'nuevo-alumno-abono'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', recalcularTotalesNuevoAlumno);
});
const tablaCuotasNuevo = document.getElementById('tabla-cuotas-nuevo');
if (tablaCuotasNuevo) {
  tablaCuotasNuevo.addEventListener('input', recalcularTotalesNuevoAlumno);
  new MutationObserver(recalcularTotalesNuevoAlumno).observe(tablaCuotasNuevo.querySelector('tbody'), { childList: true });
}
document.getElementById('nuevo-alumno-membresia')?.addEventListener('change', actualizarFechasNuevoAlumno);
document.getElementById('nuevo-alumno-vitalicio')?.addEventListener('change', autocompletarMontoNuevoAlumno);
// Al abrir el formulario se refrescan fechas, copiloto de cabecera y precios (por si cambiaron en Configuración).
document.getElementById('btn-nuevo-alumno')?.addEventListener('click', () => { actualizarFormularioNuevoAlumno(); });
if (inputNuevoAlumnoTipoCambio) inputNuevoAlumnoTipoCambio.addEventListener('input', autocompletarMontoNuevoAlumno);
autocompletarMontoNuevoAlumno(); // prefill inicial (Begin · CLP por defecto)
actualizarCampoCoachSegunPrograma('nuevo-alumno-programa', 'campo-nuevo-alumno-coach', 'aviso-nuevo-alumno-begin-sin-coach');
actualizarCampoMembresiaSegunPrograma();

const btnEliminarAlumno = document.getElementById('btn-eliminar-alumno');
if (btnEliminarAlumno) {
  btnEliminarAlumno.addEventListener('click', async () => {
    if (!currentAlumnoId) return;
    const nombre = document.getElementById('ficha-nombre-alumno').textContent;
    const confirmado = confirm(
      `⚠️ Vas a eliminar a "${nombre}" junto con su ciclo, acuerdo de pago y tests guardados. ` +
      `Esta acción NO se puede deshacer y se pierden todos esos datos. ¿Confirmas que quieres eliminarlo?`
    );
    if (!confirmado) return;

    btnEliminarAlumno.disabled = true;
    try {
      const cicloIdAEliminar = currentCicloId;
      await set(ref(db, `alumnos/${currentAlumnoId}`), null);
      if (cicloIdAEliminar) {
        await set(ref(db, `ciclos/${cicloIdAEliminar}`), null);
        await set(ref(db, `acuerdosPago/${cicloIdAEliminar}`), null);
      }
      await cargarListasAlumnos();
      setNav('alumnos');
    } finally {
      btnEliminarAlumno.disabled = false;
    }
  });
}

/* --- Congelar / reactivar (director y Sub-directora). El contrato da un congelamiento de hasta 3 meses
       y la fecha de término se corre por los días congelados. Datos en el ciclo: estadoAlumno 'pausado',
       congelamientoActualId y congelamientos/{id} = { desde, hasta, motivo, reactivadoEn, dias }. --- */
let cicloCongelarActual = null;

function sumarDiasFecha(fechaStr, dias) {
  const f = new Date(fechaStr + 'T00:00:00');
  f.setDate(f.getDate() + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
function sumarMesesFecha(fechaStr, meses) {
  const f = new Date(fechaStr + 'T00:00:00');
  f.setMonth(f.getMonth() + meses);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
function diasEntreFechas(desdeStr, hastaStr) {
  return Math.max(0, Math.round((new Date(hastaStr + 'T00:00:00') - new Date(desdeStr + 'T00:00:00')) / 86400000));
}

function actualizarPanelCongelar(ciclo, role) {
  cicloCongelarActual = ciclo || null;
  const panel = document.getElementById('panel-congelar');
  if (!panel) return;
  const estado = ciclo ? ciclo.estadoAlumno : null;
  // Se puede pausar en cualquier etapa: durante el onboarding (en_proceso_matricula) o ya como alumno activo.
  const visible = role === 'director' && ['activo', 'en_proceso_matricula', 'pausado'].includes(estado);
  panel.classList.toggle('hidden', !visible);
  if (!visible) return;

  const form = document.getElementById('congelar-form');
  const activo = document.getElementById('congelar-activo');
  const congelamientos = (ciclo && ciclo.congelamientos) || {};
  const lista = Object.values(congelamientos);

  if (estado === 'pausado') {
    form.classList.add('hidden');
    activo.classList.remove('hidden');
    const actual = congelamientos[ciclo.congelamientoActualId] || {};
    document.getElementById('congelar-resumen').textContent =
      `En pausa desde ${formatFecha(actual.desde)}${actual.hasta ? ` · retorno previsto ${formatFecha(actual.hasta)}` : ''}${actual.motivo ? ` · ${actual.motivo}` : ''}. El alumno no ve ningún contenido hasta que lo reactives.`;
    document.getElementById('congelar-reactivar-fecha').value = hoyISO();
    document.getElementById('congelar-error-activo').classList.add('hidden');
    return;
  }

  activo.classList.add('hidden');
  form.classList.remove('hidden');
  const hoy = hoyISO();
  document.getElementById('congelar-desde').value = hoy;
  document.getElementById('congelar-hasta').value = sumarMesesFecha(hoy, 3);
  document.getElementById('congelar-motivo').value = '';
  document.getElementById('congelar-error').classList.add('hidden');
  const hist = document.getElementById('congelar-historial');
  if (lista.length) {
    hist.textContent = 'Congelamientos anteriores: ' + lista.map(c => `${formatFecha(c.desde)} → ${c.reactivadoEn ? formatFecha(c.reactivadoEn) : '—'}${typeof c.dias === 'number' ? ` (${c.dias} días)` : ''}`).join(' · ') + '. El contrato da solo un congelamiento.';
    hist.classList.remove('hidden');
  } else {
    hist.classList.add('hidden');
  }
}

const btnCongelar = document.getElementById('btn-congelar');
if (btnCongelar) {
  btnCongelar.addEventListener('click', async () => {
    if (!currentCicloId || !cicloCongelarActual) return;
    const errorEl = document.getElementById('congelar-error');
    errorEl.classList.add('hidden');
    const desde = document.getElementById('congelar-desde').value;
    const hasta = document.getElementById('congelar-hasta').value;
    const motivo = document.getElementById('congelar-motivo').value.trim();
    let problema = '';
    if (!desde || !hasta) problema = 'Completa la fecha de inicio y la de retorno previsto.';
    else if (hasta <= desde) problema = 'El retorno debe ser posterior al inicio.';
    else if (hasta > sumarMesesFecha(desde, 3)) problema = 'El contrato permite un máximo de 3 meses de congelamiento.';
    if (problema) { errorEl.textContent = problema; errorEl.classList.remove('hidden'); return; }
    const previos = Object.keys(cicloCongelarActual.congelamientos || {}).length;
    const mensaje = previos
      ? 'Este alumno ya usó el congelamiento que da el contrato. ¿Congelarlo de todos modos? No verá ningún contenido hasta que lo reactives.'
      : '¿Congelar a este alumno? No verá ningún contenido hasta que lo reactives.';
    if (!confirm(mensaje)) return;
    btnCongelar.disabled = true;
    try {
      const id = String(Date.now());
      const datos = { desde, hasta, creadoEn: Date.now(), estadoAntes: cicloCongelarActual.estadoAlumno };
      if (motivo) datos.motivo = motivo;
      await update(ref(db, `ciclos/${currentCicloId}`), {
        estadoAlumno: 'pausado',
        congelamientoActualId: id,
        [`congelamientos/${id}`]: datos
      });
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } catch (err) {
      console.error('No se pudo congelar al alumno:', err);
      errorEl.textContent = 'No se pudo congelar. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnCongelar.disabled = false;
    }
  });
}

const btnReactivar = document.getElementById('btn-reactivar');
if (btnReactivar) {
  btnReactivar.addEventListener('click', async () => {
    if (!currentCicloId || !cicloCongelarActual) return;
    const errorEl = document.getElementById('congelar-error-activo');
    errorEl.classList.add('hidden');
    const actualId = cicloCongelarActual.congelamientoActualId;
    const actual = (cicloCongelarActual.congelamientos || {})[actualId];
    const fecha = document.getElementById('congelar-reactivar-fecha').value;
    if (!actual || !fecha) { errorEl.textContent = 'Indica la fecha de reactivación.'; errorEl.classList.remove('hidden'); return; }
    if (fecha < actual.desde) { errorEl.textContent = 'La reactivación no puede ser anterior al inicio del congelamiento.'; errorEl.classList.remove('hidden'); return; }
    const dias = diasEntreFechas(actual.desde, fecha);
    const corre = cicloCongelarActual.modalidadPago !== 'membresia' && cicloCongelarActual.fechaEgreso;
    const nuevoEgreso = corre ? sumarDiasFecha(cicloCongelarActual.fechaEgreso, dias) : null;
    // Si lo pausaron en pleno onboarding vuelve al proceso de matrícula; si ya era alumno activo, vuelve a activo.
    const volverAOnboarding = actual.estadoAntes === 'en_proceso_matricula' && cicloCongelarActual.estadoProceso !== 'matricula_finalizada';
    const estadoRestaurado = volverAOnboarding ? 'en_proceso_matricula' : 'activo';
    const mensaje = `¿Reactivar a este alumno? Estuvo ${dias} días congelado${corre ? ` y su fecha de término pasa de ${formatFecha(cicloCongelarActual.fechaEgreso)} a ${formatFecha(nuevoEgreso)}` : ''}. ${volverAOnboarding ? 'Vuelve a su proceso de matrícula, en la etapa donde quedó.' : 'Vuelve a ver todos los contenidos.'}`;
    if (!confirm(mensaje)) return;
    btnReactivar.disabled = true;
    try {
      const cambios = {
        estadoAlumno: estadoRestaurado,
        congelamientoActualId: null,
        [`congelamientos/${actualId}/reactivadoEn`]: fecha,
        [`congelamientos/${actualId}/dias`]: dias
      };
      if (corre) {
        cambios.fechaEgreso = nuevoEgreso;
        cambios[`congelamientos/${actualId}/fechaEgresoAnterior`] = cicloCongelarActual.fechaEgreso;
      }
      // Los días pausados no cuentan como "estancado" en la etapa del onboarding.
      if (volverAOnboarding && cicloCongelarActual.estadoProcesoDesde) {
        cambios.estadoProcesoDesde = cicloCongelarActual.estadoProcesoDesde + dias * 86400000;
      }
      await update(ref(db, `ciclos/${currentCicloId}`), cambios);
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } catch (err) {
      console.error('No se pudo reactivar al alumno:', err);
      errorEl.textContent = 'No se pudo reactivar. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnReactivar.disabled = false;
    }
  });
}

/* --- Bloqueado Por Pago: marca que el Director pone o quita a un alumno activo (solo informa en las listas) --- */
function actualizarPanelBloqueoPago(ciclo, role) {
  const panel = document.getElementById('panel-bloqueo-pago');
  if (!panel) return;
  const visible = role === 'director' && !!ciclo && ciclo.estadoAlumno === 'activo';
  panel.classList.toggle('hidden', !visible);
  if (!visible) return;
  const bloqueado = ciclo.bloqueadoPorPago === true;
  document.getElementById('bloqueo-pago-titulo').textContent = bloqueado ? 'Este alumno está marcado como «Bloqueado Por Pago»' : 'Marcar como «Bloqueado Por Pago»';
  document.getElementById('bloqueo-pago-texto').textContent = bloqueado
    ? 'Así lo ven en las listas el copiloto y los mentores. Cuando regularice su pago, quita la marca y vuelve a verse «Activo».'
    : 'Para cuando un alumno tiene pagos pendientes. Es solo una marca visible en las listas (no cambia lo que el alumno puede ver).';
  const btn = document.getElementById('btn-bloqueo-pago');
  btn.textContent = bloqueado ? 'Quitar bloqueo' : 'Marcar bloqueado';
  btn.className = 'btn ' + (bloqueado ? 'btn--primary' : 'btn--danger');
}

const btnBloqueoPago = document.getElementById('btn-bloqueo-pago');
if (btnBloqueoPago) {
  btnBloqueoPago.addEventListener('click', async () => {
    if (!currentCicloId) return;
    const snap = await get(ref(db, `ciclos/${currentCicloId}/bloqueadoPorPago`));
    const ahora = snap.val() === true;
    btnBloqueoPago.disabled = true;
    try {
      await update(ref(db, `ciclos/${currentCicloId}`), { bloqueadoPorPago: ahora ? null : true });
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } finally {
      btnBloqueoPago.disabled = false;
    }
  });
}

const btnMarcarEgresado = document.getElementById('btn-marcar-egresado');
if (btnMarcarEgresado) {
  btnMarcarEgresado.addEventListener('click', async () => {
    if (!currentCicloId) return;
    const confirmado = confirm('¿Marcar a este alumno como egresado? Vas a poder iniciarle un ciclo nuevo después sin perder nada del historial.');
    if (!confirmado) return;
    btnMarcarEgresado.disabled = true;
    try {
      await update(ref(db, `ciclos/${currentCicloId}`), { estadoAlumno: 'egresado' });
      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } finally {
      btnMarcarEgresado.disabled = false;
    }
  });
}

// Renovación: el ciclo que termina (para saber si sigue dentro de la semana de gracia).
let cicloBaseRenovacion = null;

function prepararContinuidadNuevoCiclo() {
  const chk = document.getElementById('nuevo-ciclo-continuidad');
  const aviso = document.getElementById('aviso-nuevo-ciclo-continuidad');
  if (!chk) return;
  const dentro = dentroDeContinuidad(cicloBaseRenovacion);
  chk.checked = dentro;
  if (aviso) {
    const egreso = cicloBaseRenovacion && cicloBaseRenovacion.fechaEgreso ? formatFecha(cicloBaseRenovacion.fechaEgreso) : '—';
    aviso.textContent = dentro
      ? 'Terminó el ' + egreso + ': sigue dentro de la continuidad (hasta 7 días después). Se aplica el 40% de descuento sobre el precio real.'
      : 'Terminó el ' + egreso + ': pasó la semana de gracia, así que corresponde el precio real. Puedes marcar la continuidad a mano si hay una excepción.';
  }
}

async function autocompletarMontoNuevoCiclo() {
  const selectPrograma = document.getElementById('nuevo-ciclo-programa');
  const selectMoneda = document.getElementById('nuevo-ciclo-moneda');
  const inputMonto = document.getElementById('nuevo-ciclo-monto');
  if (!selectPrograma || !selectMoneda || !inputMonto) return;
  await cargarPreciosProgramas();
  // La moneda sale del país del alumno: Chile → CLP, extranjero → USD.
  let residencia = 'chile';
  try {
    const alumnoSnap = currentAlumnoId ? await get(ref(db, `alumnos/${currentAlumnoId}`)) : null;
    if (alumnoSnap && alumnoSnap.exists()) residencia = residenciaDeAlumno(alumnoSnap.val());
  } catch (err) {
    console.error('No se pudo leer el país del alumno para elegir la moneda:', err);
  }
  selectMoneda.value = monedaPorResidencia(residencia);
  const programa = PROGRAMAS[selectPrograma.value];
  if (!programa) return;
  const chkContinuidad = document.getElementById('nuevo-ciclo-continuidad');
  const precioBase = chkContinuidad && chkContinuidad.checked ? precioContinuidadClp(selectPrograma.value) : programa.precioClp;
  if (selectMoneda.value === 'CLP') {
    inputMonto.value = precioBase.toLocaleString('es-CL');
  } else {
    const tipoCambio = tipoCambioConfigurado();
    inputMonto.value = tipoCambio > 0 ? (precioBase / tipoCambio).toFixed(2) : '';
  }
}
const selectNuevoCicloPrograma = document.getElementById('nuevo-ciclo-programa');
const selectNuevoCicloMoneda = document.getElementById('nuevo-ciclo-moneda');
if (selectNuevoCicloPrograma) {
  selectNuevoCicloPrograma.addEventListener('change', autocompletarMontoNuevoCiclo);
  selectNuevoCicloPrograma.addEventListener('change', () => actualizarCampoCoachSegunPrograma('nuevo-ciclo-programa', 'campo-nuevo-ciclo-coach', 'aviso-nuevo-ciclo-begin-sin-coach'));
}
if (selectNuevoCicloMoneda) selectNuevoCicloMoneda.addEventListener('change', autocompletarMontoNuevoCiclo);
document.getElementById('nuevo-ciclo-continuidad')?.addEventListener('change', autocompletarMontoNuevoCiclo);

const btnCrearNuevoCiclo = document.getElementById('btn-crear-nuevo-ciclo');
if (btnCrearNuevoCiclo) {
  btnCrearNuevoCiclo.addEventListener('click', async () => {
    if (!currentAlumnoId || !currentCicloId) return;
    const programa = document.getElementById('nuevo-ciclo-programa').value;
    const coachId = sinCopilotoIndividual(programa) ? null : document.getElementById('nuevo-ciclo-coach').value;
    const monto = document.getElementById('nuevo-ciclo-monto').value.trim();
    const moneda = document.getElementById('nuevo-ciclo-moneda').value;

    if (!sinCopilotoIndividual(programa) && !coachId) { alert('Selecciona un copiloto.'); return; }

    btnCrearNuevoCiclo.disabled = true;
    try {
      const cicloQueTermina = currentCicloId;
      const alumnoSnap = await get(ref(db, `alumnos/${currentAlumnoId}`));
      const ciclosAnteriores = (alumnoSnap.exists() && alumnoSnap.val().ciclosAnteriores) || [];
      if (!ciclosAnteriores.includes(cicloQueTermina)) ciclosAnteriores.push(cicloQueTermina);
      await update(ref(db, `alumnos/${currentAlumnoId}`), { ciclosAnteriores });

      await crearCiclo({
        alumnoId: currentAlumnoId, coachId, programa,
        acuerdoPago: { montoTotal: monto, moneda, descuento: '', abono: '', saldo: monto, cuotas: {}, pdfUrl: '' },
        renovacionContinuidad: !!(document.getElementById('nuevo-ciclo-continuidad') || {}).checked
      });

      await abrirFicha(currentAlumnoId);
      await cargarListasAlumnos();
    } finally {
      btnCrearNuevoCiclo.disabled = false;
    }
  });
}

/* --- Llamado desde auth.js apenas se confirma el rol tras el login --- */
export async function initAlumnosModule() {
  actualizarCampanaEquipo();   // campanita de mentores y copilotos (para otros roles la retira)
  if (getCurrentRole() === 'director') {
    await cargarCoaches();
    await cargarListasAlumnos();
  } else if (getCurrentRole() === 'coach') {
    await cargarMiEvaluacionCoach();
    await cargarListasAlumnos();
    await cargarSesionesBeginCoach();
  } else if (getCurrentRole() === 'mentor') {
    await cargarDashboardMentor();
    await cargarAlumnosMentor();
    await cargarPerfilMentor();
    await cargarMentoriasView();
    await cargarBoxMentor();
  }
}

document.addEventListener('rolCambiado', () => { initAlumnosModule(); });

// Tras un cambio de programa (cambio-programa.js) la ficha y las listas muestran el programa nuevo.
document.addEventListener('uneq:recargar-ficha', async () => {
  if (currentAlumnoId) await abrirFicha(currentAlumnoId);
  await cargarListasAlumnos();
});

// Refresca las tablas y la lista de coaches cada vez que se navega —
// evita que quede mostrando datos viejos si algo cambió mientras tanto
// (ej. un coach eliminado que se quedaba pegado en los desplegables).
document.querySelectorAll('.nav-item[data-nav]').forEach(item => {
  item.addEventListener('click', () => {
    if (item.dataset.nav === 'dashboard' || item.dataset.nav === 'alumnos' || item.dataset.nav === 'coaches') {
      cargarListasAlumnos();
      if (getCurrentRole() === 'director') cargarCoaches();
    }
  });
});

/* ============================================================
   Director — "Ver como Alumno (Demo)": 3 alumnos ficticios fijos
   (uno por programa), auto-creados la primera vez, marcados
   esDemo:true (nunca cuentan en listas/KPIs — ver cargarListasAlumnos
   y las secciones de coaches.js), y con "(BEGIN/NEXT/eXIT)" ya en el
   apellido para que el tag "(DEMO)" se vea solo, en todos lados
   donde se muestre su nombre (BOX, Preguntas en Vivo, etc.) sin tener
   que tocar cada pantalla una por una.
   ============================================================ */
const ETIQUETAS_DEMO = { open: 'OPEN', begin: 'BEGIN', next: 'NEXT', exit: 'eXIT' };
let estadoDirectorAntesDeDemo = null;

// Foto genérica del Alumno Demo (así su perfil no se ve vacío).
const FOTO_DEMO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B7CFA"/><stop offset="1" stop-color="#1B2A6B"/></linearGradient></defs><rect width="160" height="160" fill="url(#g)"/><circle cx="80" cy="62" r="28" fill="#F3F4F7"/><path d="M24 160c0-34 25-58 56-58s56 24 56 58z" fill="#F3F4F7"/></svg>'
);

// Test Brújula ficticio (mismas preguntas que test.js) para ver la pestaña completa.
function testBrujulaDemo() {
  const respuestas = {
    f1_1: 7, f1_2: 6, f1_3: 8, f1_4: 7,
    f2_1: 5, f2_2: 4, f2_3: 6, f2_4: 5, f2_5: 6,
    f3_1: 6, f3_2: 7, f3_3: 5, f3_4: 6, f3_5: 8,
    f4_1: 4, f4_2: 3, f4_3: 5, f4_4: 4, f4_5: 5,
    sab_perfeccionista: 8, sab_procrastinador: 5, sab_comparador: 6, sab_disperso: 4, sab_controlador: 7, sab_victima: 2,
    bv_rogar: 7, bv_dinero: 4, bv_expectativas: 6, bv_perseguir: 8, bv_aburrir: 3
  };
  const promedio = (prefijo) => {
    const v = Object.entries(respuestas).filter(([k]) => k.startsWith(prefijo)).map(([, n]) => n);
    return parseFloat((v.reduce((a, b) => a + b, 0) / v.length).toFixed(1));
  };
  return { respuestas, promedios: { fase1: promedio('f1_'), fase2: promedio('f2_'), fase3: promedio('f3_'), fase4: promedio('f4_') } };
}

async function completarDatosDemo(demoId) {
  const alumnoSnap = await get(ref(db, `alumnos/${demoId}`));
  if (alumnoSnap.exists() && !alumnoSnap.val().fotoUrl) {
    await set(ref(db, `alumnos/${demoId}/fotoUrl`), FOTO_DEMO);
  }
  const testsSnap = await get(ref(db, `ciclos/${demoId}/tests`));
  if (!testsSnap.exists()) {
    const t = testBrujulaDemo();
    await set(push(ref(db, `ciclos/${demoId}/tests`)), { ...t, alumnoId: demoId, completadoAt: Date.now() - 14 * 86400000 });
  }
}

async function asegurarAlumnoDemo(programa) {
  const demoId = `demo-${programa}`;
  const alumnoSnap = await get(ref(db, `alumnos/${demoId}`));
  if (alumnoSnap.exists()) {
    try { await completarDatosDemo(demoId); } catch (err) { console.warn('No se pudo completar el demo:', err); }
    return demoId;
  }

  if (rolRealDemo() === 'mentor') {
    alert('Este Alumno Demo todavía no existe. Pídele a la Dirección que lo active una vez con "Ver como Alumno" en su Dashboard.');
    return null;
  }
  const hoy = new Date().toISOString().slice(0, 10);
  await set(ref(db, `alumnos/${demoId}`), {
    nombre: 'Alumno Demo',
    apellido: `(${ETIQUETAS_DEMO[programa]} · DEMO)`,
    email: `demo-${programa}@uneq.local`,
    cicloActualId: demoId,
    esDemo: true,
    fotoUrl: FOTO_DEMO,
    createdAt: Date.now()
  });
  await set(ref(db, `ciclos/${demoId}`), {
    alumnoId: demoId,
    programa,
    coachId: null,
    estadoProceso: 'firma_procesada',
    estadoAlumno: 'activo',
    fechaIngreso: hoy,
    fechaEgreso: hoy,
    facturacionActual: '—',
    objetivoFacturacion: '—',
    situacionPersonal: '—',
    objetivosPersonales: '—',
    esDemo: true,
    createdAt: Date.now()
  });
  try { await completarDatosDemo(demoId); } catch (err) { console.warn('No se pudo completar el demo:', err); }
  return demoId;
}

let demoIdActual = null;   // id del Alumno Demo mientras se está en modo demo
// Mientras se está en el modo demo la pantalla funciona como «alumno» (getCurrentRole() devuelve 'alumno'): quien manda es el rol real.
const rolRealDemo = () => (estadoDirectorAntesDeDemo ? estadoDirectorAntesDeDemo.rol : getCurrentRole());

function mostrarBannerModoDemo(programa) {
  setProgramaDemo(programa);
  let banner = document.getElementById('banner-modo-demo');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'banner-modo-demo';
    banner.style.cssText = 'background:#E8A33D; color:#1B2333; padding:8px 20px; text-align:center; font-size:13px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:14px; flex-wrap:wrap;';
    const mainCol = document.querySelector('.main');
    if (mainCol) mainCol.prepend(banner);
  }
  // Reiniciar demo: solo Director y Sub-directora (el copiloto y el mentor no pueden recrear los alumnos demo).
  const puedeReiniciarDemo = !!(estadoDirectorAntesDeDemo && estadoDirectorAntesDeDemo.rol === 'director');
  banner.innerHTML = `👁️ Viendo como Alumno Demo (${ETIQUETAS_DEMO[programa]}) — esto no es un alumno real, nada de lo que hagas acá cuenta en el sistema ni lo ven los alumnos.
    <label style="display:flex; align-items:center; gap:6px;">Programa: <select id="select-programa-demo" style="font-size:12px; padding:2px 6px;">${Object.entries(ETIQUETAS_DEMO).map(([p, et]) => `<option value="${p}"${p === programa ? ' selected' : ''}>${et}</option>`).join('')}</select></label>
    <label style="display:flex; align-items:center; gap:6px;">Fase que simula: <select id="select-fase-demo" style="font-size:12px; padding:2px 6px;">${['Inicio (sin fase)', 'Fase 1', 'Fase 2', 'Fase 3', 'Fase 4', 'Final (egresado)'].map((x, i) => `<option value="${i}"${i === getFaseDemo() ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
    <label style="display:flex; align-items:center; gap:6px;" title="${programa === 'open' ? 'Simula que el Alumno Demo terminó su hito H1F4: abre la ficha «Mi comunidad de WhatsApp» y, al aprobarla, Encuentro.' : 'Simula que el Alumno Demo publicó su hito H2F4: abre Encuentro y la ficha de su SDV en el Laboratorio IA.'}"><input type="checkbox" id="chk-h2f4-demo"${getH2F4Demo(programa).activo ? ' checked' : ''}> Simular ${programa === 'open' ? 'H1F4' : 'H2F4'} publicado</label>
    <button type="button" id="btn-h2f4-texto" class="btn btn--ghost" style="font-size:11px; padding:3px 12px; background:#fff;">✏️ Texto del ${programa === 'open' ? 'H1F4' : 'H2F4'}</button>
    <div id="panel-h2f4-demo" style="display:none; flex-basis:100%; text-align:left; background:#fff7e6; border-radius:8px; padding:10px 12px; font-weight:400;">
      <div style="font-size:12px; margin-bottom:6px;">${programa === 'open' ? 'Este es el texto del hito H1F4 de prueba. De aquí la IA lee el nombre y la promesa de la comunidad.' : 'Este es el texto del hito H2F4 de prueba. De aquí la IA lee el nombre, la promesa, el contenido y la fecha de la SDV.'}</div>
      <textarea id="txt-h2f4-demo" rows="3" maxlength="1500" style="width:100%; box-sizing:border-box; font-size:12.5px;">${escaparHtml(getH2F4Demo(programa).texto)}</textarea>
      <div style="margin-top:6px; display:flex; gap:8px;"><button type="button" id="btn-h2f4-aplicar" class="btn btn--primary" style="font-size:11px; padding:3px 12px;">Aplicar</button><button type="button" id="btn-h2f4-cerrar" class="btn btn--ghost" style="font-size:11px; padding:3px 12px; background:#fff;">Cerrar</button></div>
    </div>
    ${programa === 'open' ? `
    <label style="display:flex; align-items:center; gap:6px;" title="Simula que el Alumno Demo terminó su hito H4F4: abre Venta en el Laboratorio IA (necesita la ficha «Mi comunidad de WhatsApp» aprobada)."><input type="checkbox" id="chk-h4f4-demo"${getH4F4Demo().activo ? ' checked' : ''}> Simular H4F4 publicado</label>
    <button type="button" id="btn-h4f4-texto" class="btn btn--ghost" style="font-size:11px; padding:3px 12px; background:#fff;">✏️ Texto del H4F4</button>
    <div id="panel-h4f4-demo" style="display:none; flex-basis:100%; text-align:left; background:#fff7e6; border-radius:8px; padding:10px 12px; font-weight:400;">
      <div style="font-size:12px; margin-bottom:6px;">Este es el texto del hito H4F4 de prueba. De aquí la IA lee lo que la persona ofrecerá a su comunidad.</div>
      <textarea id="txt-h4f4-demo" rows="3" maxlength="1500" style="width:100%; box-sizing:border-box; font-size:12.5px;">${escaparHtml(getH4F4Demo().texto)}</textarea>
      <div style="margin-top:6px; display:flex; gap:8px;"><button type="button" id="btn-h4f4-aplicar" class="btn btn--primary" style="font-size:11px; padding:3px 12px;">Aplicar</button><button type="button" id="btn-h4f4-cerrar" class="btn btn--ghost" style="font-size:11px; padding:3px 12px; background:#fff;">Cerrar</button></div>
    </div>` : ''}
    ${puedeReiniciarDemo ? '<button type="button" id="btn-reiniciar-demo" class="btn btn--ghost" title="Borra todo lo que el Alumno Demo hizo, en todas las secciones" style="font-size:11px; padding:3px 12px; background:#fff;">🗑️ Reiniciar demo</button>' : ''}
    <button type="button" id="btn-salir-modo-demo" class="btn btn--ghost" style="font-size:11px; padding:3px 12px; background:#fff;">🔙 Volver a mi vista</button>`;
  document.getElementById('btn-salir-modo-demo').addEventListener('click', salirModoDemo);
  const btnReiniciarDemo = document.getElementById('btn-reiniciar-demo');
  if (btnReiniciarDemo) btnReiniciarDemo.addEventListener('click', reiniciarAlumnoDemo);
  // Simular el H2F4: se activa o se edita su texto y se vuelve a cargar la sección abierta (el Laboratorio lee el valor al abrirse).
  const recargarSeccionDemo = () => {
    document.dispatchEvent(new CustomEvent('demo-fase-cambio'));
    const activo = document.querySelector('.nav-item[data-nav].is-active');
    if (activo) activo.click();
  };
  const panelH2F4 = document.getElementById('panel-h2f4-demo');
  document.getElementById('chk-h2f4-demo').addEventListener('change', ev => {
    setH2F4Demo({ activo: ev.target.checked, texto: document.getElementById('txt-h2f4-demo').value }, programa);
    recargarSeccionDemo();
  });
  document.getElementById('btn-h2f4-texto').addEventListener('click', () => { panelH2F4.style.display = panelH2F4.style.display === 'none' ? 'block' : 'none'; });
  document.getElementById('btn-h2f4-cerrar').addEventListener('click', () => { panelH2F4.style.display = 'none'; });
  document.getElementById('btn-h2f4-aplicar').addEventListener('click', () => {
    setH2F4Demo({ activo: document.getElementById('chk-h2f4-demo').checked, texto: document.getElementById('txt-h2f4-demo').value }, programa);
    panelH2F4.style.display = 'none';
    recargarSeccionDemo();
  });
  // Simular el H4F4 (solo OPEN): abre Venta.
  const chkH4 = document.getElementById('chk-h4f4-demo');
  if (chkH4) {
    const panelH4 = document.getElementById('panel-h4f4-demo');
    const guardarH4 = () => setH4F4Demo({ activo: chkH4.checked, texto: document.getElementById('txt-h4f4-demo').value });
    chkH4.addEventListener('change', () => { guardarH4(); recargarSeccionDemo(); });
    document.getElementById('btn-h4f4-texto').addEventListener('click', () => { panelH4.style.display = panelH4.style.display === 'none' ? 'block' : 'none'; });
    document.getElementById('btn-h4f4-cerrar').addEventListener('click', () => { panelH4.style.display = 'none'; });
    document.getElementById('btn-h4f4-aplicar').addEventListener('click', () => { guardarH4(); panelH4.style.display = 'none'; recargarSeccionDemo(); });
  }
  // Saltar de programa: se vuelve a entrar al demo con el Alumno Demo de ese programa (la fase simulada se conserva).
  document.getElementById('select-programa-demo').addEventListener('change', async ev => {
    const sel = ev.target;
    sel.disabled = true;
    try {
      // Mientras se está mapeado a un Alumno Demo las reglas no dejan leer los otros: se suelta el vínculo y se vuelve a entrar con el nuevo.
      const uid = auth.currentUser ? auth.currentUser.uid : null;
      const demoAnterior = demoIdActual;
      if (uid) await set(ref(db, `alumnoPorAuthUid/${uid}`), null);
      try {
        await verComoAlumnoDemo(sel.value);
      } catch (err) {
        if (uid && demoAnterior) { try { await set(ref(db, `alumnoPorAuthUid/${uid}`), demoAnterior); } catch (e) { /* queda sin vínculo: se verá al recargar */ } }
        throw err;
      }
      sel.disabled = false;
    } catch (err) { console.error('No se pudo cambiar de programa:', err); alert('No se pudo cambiar de programa. Intenta de nuevo.'); sel.disabled = false; }
  });
  document.getElementById('select-fase-demo').addEventListener('change', async ev => {
    setFaseDemo(ev.target.value);
    // El Dashboard solo se carga al entrar al modo demo (ir a él no lo recarga): se vuelve a pintar siempre,
    // así el astronauta y la frase de fase quedan al día aunque estés en otra sección.
    if (demoIdActual) { try { await cargarDashboardAlumno(demoIdActual); } catch (err) { console.warn('No se pudo actualizar el Dashboard:', err); } }
    // Vuelve a cargar la sección abierta para que se vea con la nueva fase (Mis Hitos, Contenidos, etc.).
    document.dispatchEvent(new CustomEvent('demo-fase-cambio'));
    const activo = document.querySelector('.nav-item[data-nav].is-active');
    if (activo) activo.click();
  });
}

function salirModoDemo() {
  borrarSub('demo');
  demoIdActual = null;
  const banner = document.getElementById('banner-modo-demo');
  if (banner) banner.remove();
  document.body.classList.remove('modo-demo');
  document.dispatchEvent(new CustomEvent('modo-demo-alumno', { detail: { activo: false } }));
  const uidActual = auth.currentUser ? auth.currentUser.uid : null;
  const restaurar = async () => {
    // CRÍTICO: hay que borrar este mapeo, no solo dejar de usarlo — las
    // reglas de alumnos/ciclos le dan acceso amplio al staff solo cuando
    // su uid NO tiene entrada en alumnoPorAuthUid. Si queda puesto, el
    // director pierde el acceso a los alumnos reales para siempre.
    if (uidActual) await set(ref(db, `alumnoPorAuthUid/${uidActual}`), null);
    if (estadoDirectorAntesDeDemo) {
      applyRole(estadoDirectorAntesDeDemo.rol, estadoDirectorAntesDeDemo.nombre, estadoDirectorAntesDeDemo.roles);
      estadoDirectorAntesDeDemo = null;
    }
    setNav('dashboard');
    document.dispatchEvent(new CustomEvent('rolCambiado'));
  };
  restaurar();
}

/* --- Reiniciar demo: borra TODO lo que generó el Alumno Demo (los 4 programas) y lo deja como recién creado ---
   Solo Director y Sub-directora. El barrido lo hace una función del servidor (reiniciar-demo.js): la web le deja una
   solicitud en mantenimiento/reiniciarDemo/{id} y espera el resultado. */
const TEXTO_CONFIRMAR_REINICIO_DEMO = [
  '¿Reiniciar el Alumno Demo?',
  '',
  'Se va a BORRAR todo lo que el Alumno Demo (OPEN, BEGIN, NEXT y eXIT) hizo en la app:',
  '• sus publicaciones, comentarios, respuestas y reacciones (Hitos y Comunidad)',
  '• sus preguntas al BOX y en las sesiones en vivo',
  '• su avance, valoraciones y comentarios en Contenidos',
  '• lo que generó en el Laboratorio IA y su ficha',
  '• sus notificaciones, puntos, test Brújula y datos de perfil',
  '• las fotos y archivos que subió',
  '',
  'Quedará como recién creado, para ver todo desde cero.',
  'No afecta a ningún alumno real.',
  'Esta acción NO se puede deshacer.'
].join('\n');

async function reiniciarAlumnoDemo() {
  const boton = document.getElementById('btn-reiniciar-demo');
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!boton || !uid || !confirm(TEXTO_CONFIRMAR_REINICIO_DEMO)) return;
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = '⏳ Reiniciando…';
  const refSolicitud = push(ref(db, 'mantenimiento/reiniciarDemo'));
  try {
    await set(refSolicitud, { uid, creadoEn: Date.now() });
    // La función del servidor responde en unos segundos (más si hay muchos archivos): se espera hasta ~3 minutos.
    let resultado = null;
    for (let i = 0; i < 90 && !resultado; i++) {
      await new Promise(resolver => setTimeout(resolver, 2000));
      const snap = await get(ref(db, `mantenimiento/reiniciarDemo/${refSolicitud.key}/resultado`));
      if (snap.exists()) resultado = snap.val();
    }
    if (!resultado) throw new Error('El servidor no respondió a tiempo.');
    if (resultado.error) throw new Error(resultado.error === 'sin-permiso' ? 'Tu cuenta no tiene permiso para reiniciar el demo.' : 'El servidor no pudo terminar el reinicio.');
    try { await set(refSolicitud, null); } catch (err) { /* la solicitud ya cumplió su función */ }

    // Mientras se está "como alumno", las reglas no dejan al staff escribir alumnos ni ciclos: se suelta el vínculo,
    // se vuelven a crear los 4 Alumnos Demo limpios (los mentores necesitan que existan) y al recargar se vuelve a entrar al demo.
    await set(ref(db, `alumnoPorAuthUid/${uid}`), null);
    for (const programa of Object.keys(ETIQUETAS_DEMO)) {
      try { await asegurarAlumnoDemo(programa); } catch (err) { console.warn('No se pudo recrear el demo', programa, err); }
    }
    // Preferencias que el navegador guardó para los alumnos demo (nivel y emojis del Laboratorio IA, etc.).
    try { Object.keys(localStorage).filter(k => k.includes('demo-')).forEach(k => localStorage.removeItem(k)); } catch (err) { /* sin almacenamiento */ }

    alert(`Listo: el Alumno Demo quedó en cero (${resultado.total} elementos borrados${resultado.archivos ? ` y ${resultado.archivos} archivos` : ''}). Se va a recargar la página.`);
    window.location.reload();
  } catch (err) {
    console.error('No se pudo reiniciar el Alumno Demo:', err);
    alert(`No se pudo reiniciar el Alumno Demo. ${err && err.message ? err.message : ''}\nRecarga la página e intenta de nuevo.`);
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

async function verComoAlumnoDemo(programa) {
  if (!['director', 'coach', 'mentor'].includes(rolRealDemo())) return;   // (al cambiar de programa ya se está en modo demo: se mira el rol real)
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;
  if (!estadoDirectorAntesDeDemo) {
    estadoDirectorAntesDeDemo = { rol: getCurrentRole(), nombre: getCurrentUserNombre(), roles: getCurrentRolesDisponibles() };
  }
  const demoId = await asegurarAlumnoDemo(programa);
  if (!demoId) { estadoDirectorAntesDeDemo = null; return; }
  // Sin esto, las reglas de seguridad rechazarían cualquier escritura
  // "como alumno" (preguntas al BOX, Preguntas en Vivo, etc.) — el
  // director sigue autenticado con su propia cuenta, así que esta
  // cuenta necesita, temporalmente, mapear también a este alumno.
  await update(ref(db, 'alumnoPorAuthUid'), { [uid]: demoId });
  document.body.classList.add('modo-demo'); // antes de applyRole: así el menú muestra lo del demo
  applyRole('alumno', `Alumno Demo (${ETIQUETAS_DEMO[programa]})`, ['alumno']);
  demoIdActual = demoId;
  mostrarBannerModoDemo(programa);
  document.dispatchEvent(new CustomEvent('modo-demo-alumno', { detail: { activo: true, alumnoId: demoId } }));
  await cargarDashboardAlumno(demoId);
  setNav('dashboard');
  guardarSub('demo', programa);
}

// Al recargar la página (F5) se vuelve al modo demo y a la ficha que estaban abiertos.
registrarRestauradores({
  demo: programa => verComoAlumnoDemo(programa),
  ficha: async ({ alumnoId, tab }) => {
    await abrirFicha(alumnoId);
    const t = tab && tab !== 'datos' ? document.querySelector(`.tab[data-tab="${tab}"]`) : null;
    if (t && !t.classList.contains('hidden')) t.click();
  }
});

// Botones "Ver como Alumno" (Dashboard de director, copiloto y mentor).
document.querySelectorAll('.btn-ver-demo').forEach(b => b.addEventListener('click', () => verComoAlumnoDemo(b.dataset.programa)));

/* ============================================================
   Agregar Socio/a — otra persona que comparte el mismo proyecto
   (mismo ciclo: programa, coach, fechas, bitácora). No crea acuerdo
   ni pago nuevo, solo su propia ficha + acceso individual, con el
   mismo mecanismo de "Crear Acceso" que ya existe para cualquier
   alumno.
   ============================================================ */
const btnAgregarSocioToggle = document.getElementById('btn-agregar-socio');
if (btnAgregarSocioToggle) {
  btnAgregarSocioToggle.addEventListener('click', () => {
    document.getElementById('panel-form-agregar-socio').classList.remove('hidden');
    document.getElementById('panel-form-agregar-socio').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

const btnCancelarAgregarSocio = document.getElementById('btn-cancelar-agregar-socio');
if (btnCancelarAgregarSocio) {
  btnCancelarAgregarSocio.addEventListener('click', () => {
    document.getElementById('panel-form-agregar-socio').classList.add('hidden');
    ['socio-nombre', 'socio-apellido', 'socio-email', 'socio-telefono'].forEach(id => { document.getElementById(id).value = ''; });
    document.getElementById('socio-error').classList.add('hidden');
  });
}

const btnGuardarSocio = document.getElementById('btn-guardar-socio');
if (btnGuardarSocio) {
  btnGuardarSocio.addEventListener('click', async () => {
    const errorEl = document.getElementById('socio-error');
    errorEl.classList.add('hidden');
    const nombre = document.getElementById('socio-nombre').value.trim();
    const apellido = document.getElementById('socio-apellido').value.trim();
    const email = document.getElementById('socio-email').value.trim();
    const telefono = document.getElementById('socio-telefono').value.trim();

    if (!nombre || !apellido) {
      errorEl.textContent = 'Completa al menos nombre y apellido.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (!currentCicloId) {
      errorEl.textContent = 'Este alumno todavía no tiene un ciclo asignado — no se puede agregar un socio/a todavía.';
      errorEl.classList.remove('hidden');
      return;
    }

    btnGuardarSocio.disabled = true;
    try {
      const alumnoOriginalSnap = await get(ref(db, `alumnos/${currentAlumnoId}`));
      const coachIdOriginal = alumnoOriginalSnap.exists() ? (alumnoOriginalSnap.val().coachId || null) : null;

      const nuevoRef = push(ref(db, 'alumnos'));
      await set(nuevoRef, {
        nombre, apellido, email, telefono,
        rut: '', fechaNacimiento: '', genero: '', direccion: '', ocupacion: '', fotoUrl: '',
        coachId: coachIdOriginal,
        cicloActualId: currentCicloId, // el mismo ciclo — comparten programa, coach, fechas y bitácora
        ciclosAnteriores: [],
        createdAt: Date.now()
      });

      // El ciclo guarda la lista de quiénes lo comparten — así, cada
      // alumno puede saber quién es su socio/a leyendo SU PROPIO ciclo
      // (que ya tiene permiso de leer), sin necesitar revisar toda la
      // colección de alumnos (a la que no tiene acceso).
      const cicloActualSnap = await get(ref(db, `ciclos/${currentCicloId}/alumnoIds`));
      const idsExistentes = cicloActualSnap.exists() ? cicloActualSnap.val() : [currentAlumnoId];
      const idsActualizados = [...new Set([...idsExistentes, nuevoRef.key])];
      await update(ref(db, `ciclos/${currentCicloId}`), { alumnoIds: idsActualizados });

      document.getElementById('panel-form-agregar-socio').classList.add('hidden');
      ['socio-nombre', 'socio-apellido', 'socio-email', 'socio-telefono'].forEach(id => { document.getElementById(id).value = ''; });

      await abrirFicha(nuevoRef.key);
      await cargarListasAlumnos();
    } catch (err) {
      console.error('Error al guardar socio/a:', err);
      errorEl.textContent = 'No se pudo guardar. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnGuardarSocio.disabled = false;
    }
  });
}

conectarCascadaDireccion();
