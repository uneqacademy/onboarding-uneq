/* ============================================================
   dashboard-general.js — dashboard de los roles con menú propio (Director General, Finanzas y Setter).
   · Director General: saludo, Asistente IA (maqueta), las mismas 4 cajas elegibles del Director Académico,
     ventas totales desde los acuerdos de pago, y campañas activas y gasto en marketing (maquetas).
   · Finanzas y Setter: maqueta sin datos.
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { escaparHtml as esc } from './util-html.js';
import { MENU_POR_ROL } from './roles-cuenta.js';
import { getCurrentRole, getCurrentUserNombre } from './main.js';
import { pintarCajasKpi } from './dashboard-director.js';
import { calcularKpisAlumnos, calcularVentas } from './kpis-alumnos.js';
import { formatMonto } from './util-pagos.js';
import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const CLAVE_CAJAS = 'uneq.dashGeneral.kpis.v1';
const FINANZAS = [['Finanzas UNEQ', 'Conexión con la app de finanzas pendiente.']];
const MAQUETAS = {
  gerenteFinanzas: FINANZAS, asistenteFinanzas: FINANZAS, contador: FINANZAS,
  setter: [['Leads y agenda', 'Tu espacio de trabajo está en preparación.']]
};

const caja = () => document.getElementById('view-dashboard-general');
const maqueta = ([titulo, texto]) => `<div class="dg-caja"><strong>${esc(titulo)}</strong><div class="dg-valor">—</div><p>${esc(texto)}</p></div>`;

function htmlGeneral() {
  const nombre = String(getCurrentUserNombre() || '').trim().split(/\s+/)[0] || 'equipo';
  return `
    <div class="dash-hero">
      <div class="dash-hero__avatar" aria-hidden="true">✨</div>
      <h1 class="dash-hero__titulo">Hola ${esc(nombre)}</h1>
      <p class="dash-hero__sub">Tu Asistente IA podrá leer toda la app y prepararte informes de cualquier área. Todavía no está conectado.</p>
      <div class="dash-composer"><input type="text" disabled placeholder="Asistente IA: muy pronto" aria-label="Asistente IA (todavía no disponible)"></div>
    </div>
    <div class="dash-kpis" id="dg-kpis" aria-label="Datos principales"></div>
    <div class="dg-grilla dg-grilla--abajo">
      <div class="dg-caja dg-caja--datos"><strong>Ventas totales</strong><div id="dg-ventas"><div class="dg-valor">—</div><p>Cargando…</p></div></div>
      ${maqueta(['Campañas activas', 'Aún sin conexión con la publicidad.'])}
      ${maqueta(['Gasto en marketing', 'Aún sin conexión con la publicidad.'])}
    </div>`;
}

function htmlVentas(porMoneda) {
  const monedas = Object.keys(porMoneda).sort();
  if (!monedas.length) return '<div class="dg-valor">—</div><p>Todavía no hay acuerdos de pago registrados.</p>';
  return `${monedas.map((mon) => {
    const m = porMoneda[mon];
    return `<div class="dg-ventas">
      <div class="dg-valor">${esc(formatMonto(m.total, mon))} ${esc(mon)}</div>
      <dl><div><dt style="display:inline">Cobrado:</dt><dd>${esc(formatMonto(m.pagado, mon))}</dd></div>
        <div><dt style="display:inline">Por cobrar:</dt><dd>${esc(formatMonto(m.porCubrir, mon))}</dd></div>
        <div><dt style="display:inline">Acuerdos:</dt><dd>${m.acuerdos}</dd></div></dl>
    </div>`;
  }).join('')}<p>Todos los acuerdos de pago registrados en la app, con descuentos aplicados.</p>`;
}

async function cargarDatos() {
  const cont = caja();
  try {
    const [a, c, p] = await Promise.all(['alumnos', 'ciclos', 'acuerdosPago'].map(async (r) => (await get(ref(db, r))).val() || {}));
    if (getCurrentRole() !== 'directorGeneral') return;
    pintarCajasKpi(cont.querySelector('#dg-kpis'), calcularKpisAlumnos(a, c, p), CLAVE_CAJAS);
    cont.querySelector('#dg-ventas').innerHTML = htmlVentas(calcularVentas(a, c, p));
  } catch (err) {
    console.error('Dashboard del Director General:', err);
    const v = cont.querySelector('#dg-ventas');
    if (v) v.innerHTML = '<div class="dg-valor">—</div><p>No se pudieron cargar los datos. Vuelve a entrar al Dashboard.</p>';
  }
}

function abrirGeneral() {
  const cont = caja();
  if (!cont.querySelector('#dg-kpis')) {
    cont.innerHTML = htmlGeneral();
    pintarCajasKpi(cont.querySelector('#dg-kpis'), null, CLAVE_CAJAS);
  }
  if (auth.currentUser) cargarDatos();
}

window.addEventListener('uneq:rol-aplicado', (e) => {
  const role = e.detail && e.detail.role;
  const cont = caja();
  if (!cont) return;
  cont.classList.toggle('dash-dir', role === 'directorGeneral');
  cont.innerHTML = '';
  if (role === 'directorGeneral') abrirGeneral();
  else if (MENU_POR_ROL[role]) {
    cont.innerHTML = `<p class="text-soft mb-16">Esta vista está en construcción: las cajas todavía no tienen datos.</p>
      <div class="dg-grilla">${(MAQUETAS[role] || []).map(maqueta).join('')}</div>`;
  }
});

document.querySelector('.nav-item[data-nav="dashboard"]')?.addEventListener('click', () => { if (getCurrentRole() === 'directorGeneral') abrirGeneral(); });
