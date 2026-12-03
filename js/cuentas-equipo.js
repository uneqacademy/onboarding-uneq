/* ============================================================
   cuentas-equipo.js — dar y quitar roles a una cuenta del equipo según su correo. Lo usan «Equipo de Trabajo»
   (equipo-trabajo.js) y los Setters del Director Comercial. Un mismo correo es UNA sola cuenta con varios roles:
   al entrar, la persona elige con cuál. Quién puede dar cada rol lo imponen las reglas de la base.
   No depende de firebase-config: recibe la app y la base como parámetro.
   ============================================================ */
import { ref, get, set, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

const normal = (correo) => String(correo || '').trim().toLowerCase();
export const correoOk = (correo) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(correo || '').trim());

function generarPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const azar = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(azar, n => chars[n % chars.length]).join('');
}

export function rolesDe(u) {
  if (!u) return [];
  if (u.roles && typeof u.roles === 'object') return Object.keys(u.roles).filter(r => u.roles[r]);
  return u.rol ? [u.rol] : [];
}

const error = (mensaje) => Object.assign(new Error(mensaje), { paraMostrar: true });

export async function leerCuentas(db) {
  const usuarios = (await get(ref(db, 'usuarios'))).val() || {};
  let staff = {};
  try { staff = (await get(ref(db, 'agendamiento/staff'))).val() || {}; } catch (err) { /* este rol no lee la agenda */ }
  return { usuarios, staff };
}

/* `completo`: quien asigna puede reescribir la cuenta (Director General y Director Académico). Si no, solo agrega sus roles.
   Devuelve { nueva, password?, nombre }. */
export async function asignarRoles({ app, db, nombre, email, roles, completo }) {
  const { usuarios, staff } = await leerCuentas(db);
  const nuevos = Object.fromEntries(roles.map(r => [r, true]));
  const existente = Object.entries(usuarios).find(([, u]) => u && normal(u.email) === normal(email));
  if (existente) {
    const [uid, u] = existente;
    if (completo) {
      const previos = Object.fromEntries(rolesDe(u).map(r => [r, true]));
      await update(ref(db, `usuarios/${uid}`), { roles: { ...previos, ...nuevos }, rol: null, activo: true });
    } else {
      if (u.activo === false) throw error('Esa cuenta está desactivada. Pídele al Director General que la reactive.');
      if (!u.roles && u.rol) throw error('Esa cuenta es antigua. Pídele al Director General que le agregue el rol.');
      await update(ref(db), Object.fromEntries(roles.map(r => [`usuarios/${uid}/roles/${r}`, true])));
    }
    return { nueva: false, nombre: u.nombre || nombre };
  }
  // Cuenta que hoy solo es de agendamiento (Closer o Director Comercial): se usa la misma.
  const deAgenda = Object.entries(staff).find(([, s]) => s && normal(s.correo || s.email) === normal(email));
  if (deAgenda) {
    const [uid, s] = deAgenda;
    await set(ref(db, `usuarios/${uid}`), { nombre: s.nombre || nombre, email, roles: nuevos, activo: true });
    return { nueva: false, nombre: s.nombre || nombre };
  }
  const password = generarPassword();
  let secundaria = null;
  try {
    secundaria = initializeApp(app.options, 'crear-cuenta-' + Date.now());
    const authSec = getAuth(secundaria);
    const cred = await createUserWithEmailAndPassword(authSec, email, password);
    await signOut(authSec);
    await set(ref(db, `usuarios/${cred.user.uid}`), { nombre, email, roles: nuevos, activo: true });
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') throw error('Ese correo ya tiene una cuenta que no es del equipo (por ejemplo, de alumno). Usa otro correo.');
    throw err;
  } finally { if (secundaria) await deleteApp(secundaria); }
  return { nueva: true, password, nombre };
}

/* Quita un rol de usuarios/{uid}. Si no le queda ningún rol (ni uno de agendamiento), la cuenta queda desactivada. */
export async function quitarRol({ db, uid, usuario, rol, staff }) {
  const otros = rolesDe(usuario).filter(r => r !== rol);
  const enAgenda = !!(staff && staff[uid] && staff[uid].activo !== false);
  const cambios = { [`usuarios/${uid}/roles/${rol}`]: null };
  if (!otros.length && !enAgenda) cambios[`usuarios/${uid}/activo`] = false;
  await update(ref(db), cambios);
}
