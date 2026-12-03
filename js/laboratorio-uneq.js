/* ============================================================
   laboratorio-uneq.js — "Laboratorio UNEQ"
   ============================================================
   Es el MISMO Laboratorio de los alumnos (laboratorio-ia.js en modo UNEQ), pero para el contenido de la marca UNEQ
   (@somosuneq): mismas fichas, mismas instrucciones por fase, misma estética y misma publicación en Instagram. Cambia solo:
   todas las fases están siempre abiertas, los formatos y las cantidades se eligen libremente, las fichas las completa solo la
   Directora Académica y todo el equipo trabaja sobre la misma cuenta de Instagram.

   Este archivo se ocupa de quién ve la sub app: el Director Estratégico y el equipo que él agrega (Laboratorio UNEQ › Equipo),
   que entra con la vista «Equipo Estratégico» (rol colaborador).
   ============================================================ */

import { auth } from './firebase-config.js';
import { cargarLaboratorioUneq as abrirLaboratorioUneq } from './laboratorio-ia.js';
import { configurarSubapp } from './subapp-uneq.js';
import { ROLES_LABORATORIO } from './roles-cuenta.js';

let acceso = false;          // ¿está en una vista con Laboratorio UNEQ?

/* ---------------- Quién ve la sección (menú) ---------------- */

window.addEventListener('uneq:rol-aplicado', (e) => {
  const { role, roles } = e.detail || {};
  acceso = ROLES_LABORATORIO.includes(role);
  configurarSubapp({ role, roles: roles || [] });   // menú de la sub app y botón «Accede al Laboratorio UNEQ»
  // El equipo entra directo a Generación de Contenido (el clic carga la pantalla).
  if (role === 'colaborador') setTimeout(() => {
    const nav = document.querySelector('.nav-item[data-nav="laboratorio-uneq"]');
    if (nav && nav.classList.contains('is-active')) nav.click();
  }, 0);
});

/* ---------------- Entrada ---------------- */

async function entrar() {
  if (!acceso || !auth.currentUser) {
    const el = document.getElementById('lab-contenido');
    if (el) el.innerHTML = '<p class="text-soft">No tienes acceso al Laboratorio UNEQ.</p>';
    return;
  }
  const abierto = abrirLaboratorioUneq();   // el mismo Laboratorio de los alumnos, en modo UNEQ
  await abierto;
}

document.querySelectorAll('.nav-item[data-nav="laboratorio-uneq"]').forEach(item => {
  item.addEventListener('click', entrar);
});
