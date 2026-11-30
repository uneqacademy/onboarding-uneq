/* ============================================================
   roles-cuenta.js — qué roles tiene una cuenta del equipo y con cuál
   está entrando. Lo comparten la pantalla de ingreso única (auth.js)
   y las páginas de agendamiento (closer y director comercial), para
   que haya UN solo login y UN solo selector de rol.

   Los roles viven en dos lugares:
   · /usuarios/{uid}  → director, subdirectora, coach, mentor, gestoraContenidos
   · /agendamiento/staff/{uid}.rol → closer, directorComercial
   Una misma cuenta puede tener varios; el rol con el que se está
   entrando se recuerda en esta pestaña (sessionStorage) hasta cerrar sesión.
   No depende de firebase-config: recibe la base de datos como parámetro.
   ============================================================ */

import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

export const NOMBRES_ROL = {
  director: 'Director/a Académico', coach: 'Copiloto', mentor: 'Mentor/a', alumno: 'Alumno/a',
  directorComercial: 'Director/a Comercial', closer: 'Closer', subdirectora: 'Sub-directora',
  gestoraContenidos: 'Gestora de Contenidos'
};

// Vistas que viven en el módulo de agendamiento (otra página, misma sesión). Rutas desde la raíz del sitio.
export const RUTAS_AGENDAMIENTO = {
  directorComercial: 'agendamiento/director-comercial.html',
  closer: 'agendamiento/closer.html'
};

export const ROLES_APP = ['director', 'subdirectora', 'coach', 'mentor', 'gestoraContenidos'];
// Orden en que se ofrece/elige el rol cuando la cuenta tiene varios.
export const PRIORIDAD_ROLES = ['director', 'subdirectora', 'coach', 'mentor', 'gestoraContenidos', 'directorComercial', 'closer'];

const CLAVE_ROL_ELEGIDO = 'uneqRolElegido';
export function leerRolElegido() { try { return sessionStorage.getItem(CLAVE_ROL_ELEGIDO); } catch (err) { return null; } }
export function guardarRolElegido(rol) { try { sessionStorage.setItem(CLAVE_ROL_ELEGIDO, rol); } catch (err) { /* sin sessionStorage: se vuelve a preguntar */ } }
export function olvidarRolElegido() { try { sessionStorage.removeItem(CLAVE_ROL_ELEGIDO); } catch (err) { /* nada */ } }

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
    return (datos && datos.activo !== false && RUTAS_AGENDAMIENTO[datos.rol]) ? datos : null;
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

// Lleva a la vista de un rol: las de agendamiento son otra página; el resto, la app principal.
// Siempre queda guardado el rol elegido para que la otra página lo respete.
export function irAVistaDeRol(rol) {
  guardarRolElegido(rol);
  const raiz = window.location.pathname.includes('/agendamiento/') ? '../' : '';
  window.location.href = raiz + (RUTAS_AGENDAMIENTO[rol] || 'index.html');
}
