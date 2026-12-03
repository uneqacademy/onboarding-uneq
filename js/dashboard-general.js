/* ============================================================
   dashboard-general.js — dashboard de los roles con menú propio (Director General, Finanzas y Setter).
   Por ahora es una maqueta sin datos: cada caja se conectará más adelante.
   ============================================================ */
import { escaparHtml } from './util-html.js';
import { MENU_POR_ROL } from './roles-cuenta.js';

const FINANZAS = [['Finanzas UNEQ', 'Conexión con la app de finanzas pendiente.']];
const CAJAS = {
  directorGeneral: [
    ['Asistente IA', 'Podrá leer toda la app y preparar informes por área.'],
    ['Alumnos activos', 'Por programa.'],
    ['Campañas activas', 'Aún sin conexión con la publicidad.'],
    ['Ventas totales', 'Se calcularán desde los acuerdos de pago.'],
    ['Gasto en marketing', 'Aún sin conexión con la publicidad.']
  ],
  gerenteFinanzas: FINANZAS, asistenteFinanzas: FINANZAS, contador: FINANZAS,
  setter: [['Leads y agenda', 'Tu espacio de trabajo está en preparación.']]
};

window.addEventListener('uneq:rol-aplicado', (e) => {
  const role = e.detail && e.detail.role;
  const cont = document.getElementById('view-dashboard-general');
  if (!cont) return;
  cont.innerHTML = !MENU_POR_ROL[role] ? '' : `
    <p class="text-soft mb-16">Esta vista está en construcción: las cajas todavía no tienen datos.</p>
    <div class="dg-grilla">${(CAJAS[role] || []).map(([t, d]) => `<div class="dg-caja"><strong>${escaparHtml(t)}</strong><div class="dg-valor">—</div><p>${escaparHtml(d)}</p></div>`).join('')}</div>`;
});
