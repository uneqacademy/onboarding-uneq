/* ============================================================
   auth.js
   Login/logout real con Firebase Auth. Lee el rol del usuario
   (director|coach) desde /usuarios/{uid} y llama a applyRole()
   de main.js para mostrar el app-shell correcto. Si no hay
   sesión, o el perfil no es válido, vuelve al login.
   ============================================================ */

import { auth, db, app } from './firebase-config.js';
import { solicitarRecuperacion } from './recuperar-clave.js';
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import { ref, get, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { applyRole, showLogin, restaurarEstadoGuardado, terminarRestauracion, marcarSubdirectora, mostrarPausaAlumno } from './main.js';
import { NOMBRES_ROL, esRolAgendamiento, ROLES_APP, PRIORIDAD_ROLES, leerRolElegido, guardarRolElegido, rolesDePerfil, leerStaffAgendamiento, rolesElegibles, leerEsDelEquipoDeTareas, ROLES_LABORATORIO } from './roles-cuenta.js';

// Un enlace a un hito (WhatsApp) manda sobre la sección recordada.
async function abrirDestinoInicial() {
  try {
    if (await abrirHitoDeEnlace()) terminarRestauracion();
    else await restaurarEstadoGuardado();
  } catch (err) {
    terminarRestauracion();
  }
}
import { initAlumnosModule } from './alumnos.js';
import { cargarDashboardAlumno, cargarBoxAlumno } from './alumno-portal.js';
import { abrirHitoDeEnlace } from './comunidad-uneq.js';
import './pre-onboarding.js';
import { iniciarNotificaciones } from './notificaciones.js';
import './ranking.js';
import './contenidos.js';
import './laboratorio-ia.js';
import './laboratorio-uneq.js';
import './editor-video.js';
import './laboratorio-ia-config.js';
import './laboratorio-ia-guia.js';
import './pagos-consolidado.js';
import './estrategias.js';
import './equipo-trabajo.js';
import './seguimiento-gtm.js';
import './ordenar-tablas.js';
import './navegacion-atras.js';
import './texto-largo.js';
import './enlaces-auto.js';
import './dashboard-general.js';
import './tareas.js';
import './soporte-chat.js';
import './hitos-nuevo-ciclo.js';
import { marcarEntradaDelDia } from './puntos-marcas.js';
import { esEntradaAlumnos, debeIrAlDominioAlumnos, personalizarLogin, redirigirDominioAntiguo, URL_ALUMNOS, DOMINIO_STAFF } from './dominios.js';

redirigirDominioAntiguo();
personalizarLogin();

const inputEmail = document.getElementById('login-email');
const inputPass = document.getElementById('login-pass');
const btnLogin = document.getElementById('btn-login');
const btnLogout = document.getElementById('btn-logout');
const loginError = document.getElementById('login-error');

function mostrarError(mensaje) {
  loginError.textContent = mensaje;
  loginError.classList.remove('hidden');
}

function limpiarError() {
  loginError.classList.add('hidden');
  loginError.textContent = '';
}

btnLogin.addEventListener('click', async () => {
  limpiarError();
  const email = inputEmail.value.trim();
  const pass = inputPass.value;

  if (!email || !pass) {
    mostrarError('Ingresa correo y contraseña.');
    return;
  }

  btnLogin.disabled = true;
  btnLogin.textContent = 'Ingresando...';

  try {
    await signInWithEmailAndPassword(auth, email, pass);
    // onAuthStateChanged se encarga de cargar el perfil y mostrar el app-shell
  } catch (err) {
    mostrarError(
      ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(err.code)
        ? 'Correo o contraseña incorrectos.'
        : 'No se pudo iniciar sesión. Intenta de nuevo.'
    );
  } finally {
    btnLogin.disabled = false;
    btnLogin.textContent = 'Ingresar';
  }
});

// Enter en cualquiera de los 2 campos dispara el mismo botón (funciona con
// mouse/touch Y teclado — PC y celular con teclado en pantalla).
[inputEmail, inputPass].forEach(input => {
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      btnLogin.click();
    }
  });
});

const btnLogoutPausa = document.getElementById('btn-logout-pausa');
if (btnLogoutPausa) btnLogoutPausa.addEventListener('click', () => signOut(auth));

btnLogout.addEventListener('click', async () => {
  // Resguardo: si esta cuenta es de staff (director/coach/mentor) pero
  // por cualquier motivo quedó con un mapeo de alumno pegado (ej. modo
  // demo cerrado sin usar "Salir Modo Demo"), se limpia ANTES de cerrar
  // sesión — así nunca queda una cuenta de staff bloqueada la próxima
  // vez que entre.
  try {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (uid) {
      const [esStaffSnap, mapeoSnap] = await Promise.all([
        get(ref(db, `usuarios/${uid}`)),
        get(ref(db, `alumnoPorAuthUid/${uid}`))
      ]);
      if (esStaffSnap.exists() && mapeoSnap.exists()) {
        await set(ref(db, `alumnoPorAuthUid/${uid}`), null);
      }
    }
  } catch (err) {
    console.error('No se pudo limpiar el mapeo de alumno al cerrar sesión:', err);
  }
  signOut(auth);
});

const linkOlvidePassword = document.getElementById('link-olvide-password');
if (linkOlvidePassword) {
  linkOlvidePassword.addEventListener('click', async (ev) => {
    ev.preventDefault();
    limpiarError();
    const email = inputEmail.value.trim();
    if (!email) {
      mostrarError('Escribe tu correo arriba y luego haz clic en "¿Olvidaste tu contraseña?".');
      return;
    }
    try {
      await solicitarRecuperacion(app, email);
      alert(`Si ${email} tiene una cuenta, le llegará un correo con un enlace para elegir una nueva contraseña. Revisa también la carpeta de spam.`);
    } catch (err) {
      mostrarError('No se pudo enviar el correo. Verifica que esté bien escrito.');
    }
  });
}

/* --- Cambiar contraseña dentro de la sesión (los 4 roles) ---
       Vive en 2 lugares con IDs distintos: "Mis Datos" (director/
       coach/mentor) y "Mi Ficha Alumno" (alumno) — misma lógica. */
function configurarCambiarPassword(sufijo) {
  const btnGuardarPassword = document.getElementById(`btn-guardar-password${sufijo}`);
  if (!btnGuardarPassword) return;

  btnGuardarPassword.addEventListener('click', async () => {
    const errorEl = document.getElementById(`cambiar-password-error${sufijo}`);
    errorEl.classList.add('hidden');
    const actual = document.getElementById(`password-actual${sufijo}`).value;
    const nueva = document.getElementById(`password-nueva${sufijo}`).value;
    const confirmar = document.getElementById(`password-confirmar${sufijo}`).value;

    if (!actual || !nueva || !confirmar) {
      errorEl.textContent = 'Completa los 3 campos.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (nueva !== confirmar) {
      errorEl.textContent = 'La nueva contraseña no coincide con la confirmación.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (nueva.length < 6) {
      errorEl.textContent = 'La nueva contraseña debe tener al menos 6 caracteres.';
      errorEl.classList.remove('hidden');
      return;
    }

    btnGuardarPassword.disabled = true;
    try {
      const user = auth.currentUser;
      const credencial = EmailAuthProvider.credential(user.email, actual);
      await reauthenticateWithCredential(user, credencial);
      await updatePassword(user, nueva);

      document.getElementById(`password-actual${sufijo}`).value = '';
      document.getElementById(`password-nueva${sufijo}`).value = '';
      document.getElementById(`password-confirmar${sufijo}`).value = '';
      alert('Contraseña actualizada correctamente.');
    } catch (err) {
      errorEl.textContent = (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential')
        ? 'La contraseña actual no es correcta.'
        : 'No se pudo cambiar la contraseña. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnGuardarPassword.disabled = false;
    }
  });
}

configurarCambiarPassword('');
configurarCambiarPassword('-alumno');

// Closer y Director Comercial: sus pantallas (agendamiento/vista-*.html) se cargan dentro de esta misma página.
// Usan su propia hoja de estilos, igual que cuando eran páginas aparte, así que se apagan las de la app principal
// (cambiar de rol recarga la app, por eso no hace falta volver a encenderlas).
async function abrirVistaAgendamiento(rol) {
  const nombre = rol === 'closer' ? 'closer' : 'director-comercial';
  const resp = await fetch('/agendamiento/vista-' + nombre + '.html', { cache: 'no-cache' });
  if (!resp.ok) throw new Error('No se pudo cargar la vista de ' + nombre);
  const html = await resp.text();
  document.querySelectorAll('link[rel="stylesheet"]').forEach(l => {
    const href = l.getAttribute('href') || '';
    if (!href.includes('fonts.googleapis.com')) l.disabled = true;
  });
  ['/agendamiento/css/agendamiento.css?v=11', '/css/telefono-pais.css?v=1'].forEach(href => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  });
  document.getElementById('view-splash').classList.add('hidden');
  document.getElementById('view-login').classList.add('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  const cont = document.getElementById('view-agendamiento');
  cont.innerHTML = html;
  cont.classList.remove('hidden');
  await import('../agendamiento/js/' + nombre + '.js');
}

// Pantalla "¿Cómo quieres entrar?": solo aparece si la cuenta tiene más de un rol y todavía no eligió
// en esta pestaña. La elección se recuerda hasta cerrar sesión (js/roles-cuenta.js).
function mostrarElegirRol(roles, nombre) {
  document.getElementById('view-splash').classList.add('hidden');
  document.getElementById('view-login').classList.add('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  const vista = document.getElementById('view-elegir-rol');
  document.getElementById('elegir-rol-saludo').textContent = nombre ? 'Hola, ' + nombre : 'Hola';
  const lista = document.getElementById('elegir-rol-lista');
  lista.innerHTML = '';
  roles.forEach(r => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn--primary';
    b.textContent = NOMBRES_ROL[r] || r;
    b.addEventListener('click', () => { guardarRolElegido(r); window.location.reload(); });
    lista.appendChild(b);
  });
  vista.classList.remove('hidden');
}
const btnSalirElegir = document.getElementById('btn-salir-elegir-rol');
if (btnSalirElegir) btnSalirElegir.addEventListener('click', () => signOut(auth));

// Etiquetas de rol (equipo / alumno / direccion) que pone el servidor en la sesión (functions/claims-perfil.js).
// Las reglas de Storage las exigen. Si la sesión todavía no las trae (cuenta recién etiquetada), se renueva el acceso una vez.
async function asegurarEtiquetasDeRol(user) {
  try {
    const resultado = await user.getIdTokenResult();
    if (!resultado.claims.equipo && !resultado.claims.alumno) await user.getIdToken(true);
  } catch (err) {
    console.error('No se pudo renovar la sesión para las etiquetas de rol:', err);
  }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    showLogin();
    return;
  }
  await asegurarEtiquetasDeRol(user);

  try {
    const [snap, staff] = await Promise.all([
      get(ref(db, `usuarios/${user.uid}`)),
      leerStaffAgendamiento(db, user.uid)
    ]);

    if (!snap.exists() && !staff) {
      const mapaSnap = await get(ref(db, `alumnoPorAuthUid/${user.uid}`));
      if (mapaSnap.exists()) {
        const alumnoId = mapaSnap.val();
        const alumnoSnap = await get(ref(db, `alumnos/${alumnoId}`));
        if (!alumnoSnap.exists()) {
          mostrarError('No se encontró tu ficha. Contacta a tu copiloto.');
          await signOut(auth);
          return;
        }
        // Un alumno que entró por la puerta del equipo (app.) pasa a la suya (alumnos.), con su enlace de hito si traía uno.
        if (debeIrAlDominioAlumnos()) {
          const destino = URL_ALUMNOS + '?aviso=alumno' + window.location.hash;
          await signOut(auth);
          window.location.replace(destino);
          return;
        }
        const datosAlumno = alumnoSnap.val();
        // Programa congelado: no ve ningún contenido hasta que lo reactiven.
        try {
          const cicloSnap = datosAlumno.cicloActualId ? await get(ref(db, `ciclos/${datosAlumno.cicloActualId}`)) : null;
          const cicloAlumno = cicloSnap && cicloSnap.exists() ? cicloSnap.val() : null;
          if (cicloAlumno && cicloAlumno.estadoAlumno === 'pausado') {
            const pausa = (cicloAlumno.congelamientos && cicloAlumno.congelamientoActualId && cicloAlumno.congelamientos[cicloAlumno.congelamientoActualId]) || {};
            limpiarError();
            inputEmail.value = '';
            inputPass.value = '';
            mostrarPausaAlumno({ desde: pausa.desde, hasta: pausa.hasta });
            return;
          }
        } catch (err) {
          console.error('No se pudo revisar si el programa está en pausa:', err);
        }
        limpiarError();
        inputEmail.value = '';
        inputPass.value = '';
        applyRole('alumno', `${datosAlumno.nombre || ''} ${datosAlumno.apellido || ''}`.trim() || user.email, ['alumno']);
        await cargarDashboardAlumno(alumnoId);
        await cargarBoxAlumno();
        iniciarNotificaciones();
        marcarEntradaDelDia();
        await abrirDestinoInicial();
        return;
      }

      mostrarError('Esta cuenta no tiene un perfil asignado. Contacta al director/a.');
      await signOut(auth);
      return;
    }

    // La puerta de alumnos no es para el equipo.
    if (esEntradaAlumnos()) {
      mostrarError('Esta es la entrada de alumnos. El equipo UNEQ ingresa en ' + DOMINIO_STAFF + '.');
      await signOut(auth);
      return;
    }

    const perfil = snap.exists() ? snap.val() : null;

    if (perfil && perfil.activo === false) {
      mostrarError('Esta cuenta está desactivada. Contacta al director/a.');
      await signOut(auth);
      return;
    }

    const rolesApp = rolesDePerfil(perfil);

    if (!rolesApp.every(r => ROLES_APP.includes(r)) || (perfil && !rolesApp.length && !staff)) {
      mostrarError('Esta cuenta no tiene un rol válido asignado.');
      await signOut(auth);
      return;
    }

    // Equipo del Director Estratégico: quien está en él (con cualquier cuenta del equipo) puede entrar además como
    // «Equipo Estratégico». La dirección estratégica no lo necesita: su vista ya incluye todo.
    if ((perfil || staff) && !rolesApp.includes('directorEstrategico')) {
      const enEquipo = await leerEsDelEquipoDeTareas(db, user.email);
      const i = rolesApp.indexOf('colaborador');
      if (enEquipo && i === -1) rolesApp.push('colaborador');
      if (!enEquipo && i !== -1 && rolesApp.length > 1) rolesApp.splice(i, 1);
    }
    // El Director General siempre puede entrar al Laboratorio UNEQ como su dirección.
    if (rolesApp.includes('directorGeneral') && !rolesApp.includes('directorEstrategico')) rolesApp.push('directorEstrategico');

    // Sub-directora: en pantalla es "director" con restricciones (ver main.js). Si la cuenta es además
    // director pleno, manda el director.
    const esSub = rolesApp.includes('subdirectora') && !rolesApp.includes('director');
    marcarSubdirectora(esSub);
    // El Director siempre puede "Ver como" Sub-directora (selector "Viendo como") para revisar qué ve ella.
    const roles = [...rolesApp, ...(rolesApp.includes('director') && !rolesApp.includes('subdirectora') ? ['subdirectora'] : []), ...(staff ? [staff.rol] : [])];
    // Más de un rol: se elige con cuál entrar (una vez por pestaña); con uno solo, entra directo.
    const elegibles = rolesElegibles(rolesApp, staff);
    let rolElegido = leerRolElegido();
    if (rolElegido === 'subdirectora' && !elegibles.includes('subdirectora')) rolElegido = 'director';
    if (!rolElegido || !elegibles.includes(rolElegido)) {
      if (elegibles.length > 1) {
        mostrarElegirRol(elegibles, (perfil && perfil.nombre) || (staff && staff.nombre) || '');
        return;
      }
      rolElegido = PRIORIDAD_ROLES.find(r => roles.includes(r));
    }
    const rolActivo = rolElegido === 'subdirectora' ? 'director' : rolElegido; // en pantalla la Sub-directora es "director" con restricciones
    const nombre = (perfil && perfil.nombre) || (staff && staff.nombre) || user.email;

    // Cuenta cuya vista inicial es de agendamiento: esa vista vive en agendamiento/
    // (la sesión de Firebase es la misma, no vuelve a pedir contraseña).
    if (esRolAgendamiento(rolActivo)) {
      limpiarError();
      inputEmail.value = '';
      inputPass.value = '';
      await abrirVistaAgendamiento(rolActivo);
      return;
    }

    // Segunda capa de resguardo: si esta cuenta de staff quedó con un
    // mapeo de alumno pegado de alguna sesión anterior (ej. el
    // navegador se cerró de golpe estando en modo demo, sin pasar por
    // "Cerrar sesión"), se limpia acá también, al iniciar sesión.
    try {
      const mapeoResidualSnap = await get(ref(db, `alumnoPorAuthUid/${user.uid}`));
      if (mapeoResidualSnap.exists()) {
        await set(ref(db, `alumnoPorAuthUid/${user.uid}`), null);
      }
    } catch (err) {
      console.error('No se pudo limpiar un mapeo de alumno residual:', err);
    }

    limpiarError();
    inputEmail.value = '';
    inputPass.value = '';
    applyRole(rolActivo, nombre, roles);
    await initAlumnosModule();
    // El Director Estratégico solo tiene Estrategias: no se le abren enlaces ni secciones recordadas.
    if (ROLES_LABORATORIO.includes(rolActivo)) terminarRestauracion();
    else await abrirDestinoInicial();
  } catch (err) {
    mostrarError('Error al cargar tu perfil. Intenta de nuevo.');
    await signOut(auth);
  }
});
