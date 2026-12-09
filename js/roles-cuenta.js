/* ============================================================
   roles-cuenta.js — qué roles tiene una cuenta del equipo y con cuál
   está entrando. Lo comparten la pantalla de ingreso única (auth.js)
   y las páginas de agendamiento (closer y director comercial), para
   que haya UN solo login y UN solo selector de rol.

   Los roles viven en dos lugares:
   · /usuarios/{uid}  → directorGeneral, director, directorEstrategico, gerenteFinanzas, subdirectora, coach, mentor,
                        asistenteFinanzas, contador, setter, colaborador (gestoraContenidos es antiguo: hoy es una función
                        del equipo estratégico)
   · /agendamiento/staff/{uid}.rol → closer, directorComercial
   Una misma cuenta puede tener varios; el rol con el que se está
   entrando se recuerda en esta pestaña (sessionStorage) hasta cerrar sesión.
   No depende de firebase-config: recibe la base de datos como parámetro.
   ============================================================ */

import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

export const NOMBRES_ROL = {
  directorGeneral: 'Director/a General', gerenteFinanzas: 'Gerente de Finanzas', asistenteFinanzas: 'Asistente de Finanzas',
  contador: 'Contador/a', setter: 'Setter',
  director: 'Director/a Académico', coach: 'Copiloto', mentor: 'Mentor/a', alumno: 'Alumno/a',
  directorComercial: 'Director/a Comercial', closer: 'Closer', subdirectora: 'Sub-directora',
  gestoraContenidos: 'Gestora de Contenidos', directorEstrategico: 'Director Estratégico',
  colaborador: 'Equipo Estratégico'
};

// Funciones que el Director Estratégico asigna a su equipo (una persona puede tener varias). Se guardan en
// equipoTareas/miembros/{correo}/roles; estar en el equipo es lo que abre el Laboratorio UNEQ (vista «Equipo Estratégico»).
export const FUNCIONES_EQUIPO = {
  gestoraContenidos: 'Gestora de Contenidos', editorVideo: 'Editor de video', diseno: 'Diseño',
  web: 'WEB', automatizaciones: 'Automatizaciones', trafficker: 'Trafficker',
  directoraComunicacional: 'Directora Comunicacional'   // aprueba (o pide correcciones de) las tareas de todo el equipo
};

// Qué roles puede asignar cada quien (las reglas de la base exigen lo mismo).
export const ASIGNA = {
  directorGeneral: ['gerenteFinanzas', 'director', 'directorComercial', 'directorEstrategico'],
  director: ['coach', 'mentor', 'subdirectora'],
  gerenteFinanzas: ['asistenteFinanzas', 'contador']
};

// Roles con un menú corto y propio (sin las secciones de la escuela).
export const MENU_POR_ROL = {
  directorGeneral: ['dashboard', 'mis-datos', 'equipo-trabajo', 'comunidad-uneq', 'seguimiento'],
  gerenteFinanzas: ['dashboard', 'mis-datos', 'equipo-trabajo'],
  asistenteFinanzas: ['dashboard', 'mis-datos'],
  contador: ['dashboard', 'mis-datos'],
  setter: ['dashboard', 'mis-datos']
};

// Roles que trabajan dentro de la sub app «Laboratorio UNEQ».
export const ROLES_LABORATORIO = ['directorEstrategico', 'colaborador'];

// Vistas del módulo de agendamiento: viven dentro de la misma app (app.somosuneq.com), con el mismo login.
// js/auth.js carga su pantalla desde agendamiento/vista-*.html.
export const ROLES_AGENDAMIENTO = ['directorComercial', 'closer'];
export const esRolAgendamiento = (rol) => ROLES_AGENDAMIENTO.includes(rol);

export const ROLES_APP = ['directorGeneral', 'director', 'subdirectora', 'coach', 'mentor', 'gestoraContenidos', 'directorEstrategico',
  'gerenteFinanzas', 'asistenteFinanzas', 'contador', 'setter', 'colaborador'];
// Orden en que se ofrece/elige el rol cuando la cuenta tiene varios.
export const PRIORIDAD_ROLES = ['directorGeneral', 'director', 'directorEstrategico', 'directorComercial', 'gerenteFinanzas', 'subdirectora',
  'coach', 'mentor', 'asistenteFinanzas', 'contador', 'setter', 'closer', 'colaborador'];

const CLAVE_ROL_ELEGIDO = 'uneqRolElegido';
export function leerRolElegido() { try { return sessionStorage.getItem(CLAVE_ROL_ELEGIDO); } catch (err) { return null; } }
export function guardarRolElegido(rol) { try { sessionStorage.setItem(CLAVE_ROL_ELEGIDO, rol); } catch (err) { /* sin sessionStorage: se vuelve a preguntar */ } }
export function olvidarRolElegido() { try { sessionStorage.removeItem(CLAVE_ROL_ELEGIDO); } catch (err) { /* nada */ } }

// ¿Este correo está en el equipo de trabajo de Estrategias? Con eso cualquier cuenta ve el menú Tareas.
export async function leerEsDelEquipoDeTareas(db, correo) {
  try {
    const clave = String(correo || '').trim().toLowerCase().replace(/\./g, ',');
    if (!clave || /[#$\[\]\/]/.test(clave)) return false;
    return (await get(ref(db, `equipoTareas/miembros/${clave}/activo`))).val() === true;
  } catch (err) {
    return false;
  }
}

// Roles de la app principal según el perfil (acepta el formato antiguo `rol` y el nuevo `roles`).
export function rolesDePerfil(perfil) {
  if (!perfil) return [];
  if (perfil.roles && typeof perfil.roles === 'object') return Object.keys(perfil.roles).filter(r => perfil.roles[r]);
  return perfil.rol ? [perfil.rol] : [];
}

// Closer y Director Comercial: si no hay registro, está inactivo o falla la lectura, la cuenta no los tiene.
export async function leerStaffAgendamiento(db, uid) {
  try {
    const snap = await get(ref(db, `agendamiento/staff/${uid}`));
    const datos = snap.exists() ? snap.val() : null;
    return (datos && datos.activo !== false && esRolAgendamiento(datos.rol)) ? datos : null;
  } catch (err) {
    console.error('No se pudo leer el rol de agendamiento:', err);
    return null;
  }
}

// Roles "reales" que la cuenta puede elegir, en orden de prioridad (sin la vista "Sub-directora" que
// el director tiene solo para revisar qué ve ella: esa sigue en el selector "Viendo como" de la app).
export function rolesElegibles(rolesApp, staff) {
  const todos = [...rolesApp, ...(staff ? [staff.rol] : [])];
  return PRIORIDAD_ROLES.filter(r => todos.includes(r));
}

// Cambia de rol: queda guardado el elegido y se recarga la app, que entra con ese rol.
export function irAVistaDeRol(rol) {
  guardarRolElegido(rol);
  if (window.location.pathname === '/') window.location.reload(); else window.location.href = '/';
}
