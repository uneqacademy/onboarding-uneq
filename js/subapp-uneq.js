/* ============================================================
   subapp-uneq.js — Sub app "Laboratorio UNEQ" (marketing y tareas internas de UNEQ)
   ============================================================
   Espacio aparte de la escuela: solo UNEQ y su staff. Se entra con el botón «Accede al Laboratorio UNEQ» al final del menú;
   dentro, el menú de la izquierda cambia al de la sub app:
   - Dashboard: el chat del Asistente Estratégico (subapp-asistente-chat.js).
   - Generación de Contenido: tres pestañas a un clic: «Crear contenido» e «Instrucciones» (fichas y equipo con acceso), ambas
     del Laboratorio UNEQ (laboratorio-uneq.js), y «Editor de Video IA» (editor-video.js).
   - Equipo: la pestaña «Equipo» de Estrategias (estrategias-equipo.js).
   - Checklist: Estrategias (biblioteca y seguimiento, estrategias.js) y, debajo, «Mis tareas» (tareas.js).
   - Configuración: las 4 etapas del funnel (subapp-funnel.js) y la foto del Asistente Estratégico (subapp-asistente.js).
   - Email Marketing: correos con IA, contactos y envío o programación por Amazon SES (email-marketing.js).
   Cada módulo decide quién ve su entrada del menú; este archivo solo decide las que son propias de la sub app. */

import { escaparHtml } from './util-html.js';
import { htmlConfigAsistente, conectarConfigAsistente } from './subapp-asistente.js';
import { htmlAsistente, conectarAsistente } from './subapp-asistente-chat.js';
import { htmlHistorial, conectarHistorial } from './subapp-historial.js';
import { cargarPanelInstagram } from './instagram-panel.js';
import { htmlCajasFunnel, conectarCajasFunnel } from './subapp-funnel.js';
import { htmlEmail, conectarEmail } from './email-marketing.js';

export const SECCIONES_SUBAPP = ['sub-dashboard', 'sub-historial', 'laboratorio-uneq', 'editor-video', 'sub-equipo', 'sub-email', 'estrategias', 'tareas', 'sub-config'];

const esc = escaparHtml;
const PRONTO = '<span class="sub-pronto">En construcción</span>';
const vacio = (texto) => `<div class="sub-vacio">${texto}</div>`;
const tarjeta = (titulo, texto) => `<div class="panel sub-tarjeta"><div class="panel__header"><h3>${titulo}</h3></div><div class="panel__body">${vacio(texto)}</div></div>`;
const cabecera = (titulo, bajada) => `
  <div class="sub-cabecera">
    <div><div class="sub-cabecera__marca">Laboratorio UNEQ</div><h2>${titulo}</h2><p>${bajada}</p></div>
    ${PRONTO}
  </div>`;

/* ---------------- Pantallas propias de la sub app ---------------- */

const PANTALLAS = {
  'sub-dashboard': { titulo: 'Dashboard', html: htmlAsistente, conectar: conectarAsistente },
  'sub-historial': { titulo: 'Historial', html: htmlHistorial, conectar: conectarHistorial },
  'sub-email': { titulo: 'Email Marketing', html: htmlEmail, conectar: conectarEmail },
  'sub-config': {
    titulo: 'Configuración',
    html: () => `
      ${cabecera('Configuración', 'Los ajustes propios del Laboratorio UNEQ.')}
      ${htmlCajasFunnel()}
      ${htmlConfigAsistente()}
      <div id="sub-config-instagram" class="hidden"></div>
      <div class="sub-grilla">
        ${tarjeta('Roles y permisos', 'Qué puede ver y hacer cada rol.')}
        ${tarjeta('Marca UNEQ', 'Voz, colores y materiales de la marca.')}
        ${tarjeta('Conexiones', 'Redes y herramientas conectadas.')}
        ${tarjeta('Avisos', 'Recordatorios de tareas y publicaciones.')}
      </div>`,
    conectar: (cont) => {
      conectarConfigAsistente(cont);
      cargarPanelInstagram({ cuenta: 'uneq', raizId: 'sub-config-instagram' });   // la cuenta compartida se conecta aquí
      conectarCajasFunnel(cont, () => pintarMaqueta('sub-config'));
    }
  }
};

const TITULOS = { 'laboratorio-uneq': 'Generación de Contenido', 'editor-video': 'Generación de Contenido', 'sub-equipo': 'Equipo', estrategias: 'Checklist', tareas: 'Mis tareas' };
export const tituloSubapp = (seccion) => TITULOS[seccion] || (PANTALLAS[seccion] || {}).titulo || 'Laboratorio UNEQ';

export function pintarMaqueta(seccion, nombre) {
  const cont = document.getElementById('view-subapp');
  const p = PANTALLAS[seccion];
  if (!cont || !p) return;
  cont.innerHTML = p.html(nombre);
  if (p.conectar) p.conectar(cont);
}

/* ---------------- Entrar, salir y menú ---------------- */

/* ---------------- Pestañas de Generación de Contenido ---------------- */

let seccionActual = '';
let pestanaContenido = 'crear';   // «crear» o «instrucciones» (el editor es su propia sección)

function pintarPestanas() {
  const barra = document.getElementById('sub-pestanas-contenido');
  if (!barra) return;
  const puede = (s) => !!item(s) && !item(s).classList.contains('hidden');
  const conLab = puede('laboratorio-uneq');
  const enContenido = conLab && (seccionActual === 'laboratorio-uneq' || seccionActual === 'editor-video');
  barra.classList.toggle('hidden', !enContenido);
  const activa = seccionActual === 'editor-video' ? 'editor' : pestanaContenido;
  barra.querySelectorAll('[data-tab-contenido]').forEach((b) => {
    const si = b.dataset.tabContenido === activa;
    b.classList.toggle('is-active', si);
    b.setAttribute('aria-selected', String(si));
  });
  barra.querySelector('[data-tab-contenido="editor"]')?.classList.toggle('hidden', !puede('editor-video'));
  const vista = document.getElementById('view-laboratorio-ia');
  if (vista) {
    vista.classList.toggle('luneq-crear', seccionActual === 'laboratorio-uneq' && pestanaContenido === 'crear');
    vista.classList.toggle('luneq-instrucciones', seccionActual === 'laboratorio-uneq' && pestanaContenido === 'instrucciones');
  }
  if (enContenido && seccionActual === 'editor-video') item('laboratorio-uneq').classList.add('is-active');
}

function elegirPestana(nombre) {
  if (nombre === 'editor') { item('editor-video')?.click(); return; }
  if (seccionActual !== 'laboratorio-uneq') item('laboratorio-uneq')?.click();   // el clic del menú vuelve a «crear»
  pestanaContenido = nombre;
  pintarPestanas();
}

document.querySelectorAll('[data-tab-contenido]').forEach((b) => b.addEventListener('click', () => elegirPestana(b.dataset.tabContenido)));
window.addEventListener('uneq:ver-instrucciones', () => elegirPestana('instrucciones'));

// La sub app "se abre" sola según la sección: así también funciona al recargar la página.
export function aplicarModoSubapp(seccion) {
  if (seccion !== seccionActual) pestanaContenido = 'crear';
  seccionActual = seccion;
  pintarPestanas();
  const dentro = SECCIONES_SUBAPP.includes(seccion);
  document.body.classList.toggle('modo-subapp', dentro);
  const nombre = document.querySelector('#sidebar .brand__name');
  const bajada = document.querySelector('#sidebar .brand__sub');
  if (nombre) nombre.textContent = dentro ? 'Laboratorio UNEQ' : 'Universo UNEQ';
  if (bajada) bajada.textContent = dentro ? 'Marketing interno' : 'Onboarding';
}

const item = (seccion) => document.querySelector(`#sidebar .nav-item[data-nav="${seccion}"]`);
const menu = document.querySelector('#sidebar .nav-subapp');
const visibles = () => (menu ? [...menu.querySelectorAll('.nav-item:not(.hidden)')] : []);

// Los menús de Editor de Video y Mis tareas se muestran más tarde (cada módulo consulta su permiso): el botón de entrada
// y las etiquetas se ajustan cada vez que cambia el menú.
function ajustarMenu() {
  const boton = document.getElementById('btn-entrar-lab-uneq');
  if (boton) boton.classList.toggle('hidden', !visibles().length);
  // Sin Checklist (no es de la dirección), «Mis tareas» ocupa su lugar.
  const tareas = item('tareas');
  const conChecklist = item('estrategias') && !item('estrategias').classList.contains('hidden');
  if (tareas) {
    const texto = conChecklist ? 'Mis tareas' : 'Checklist';
    if (tareas.textContent !== texto) tareas.textContent = texto;
    tareas.classList.toggle('sub-hijo', !!conChecklist);
  }
  // El editor vive en las pestañas de Generación de Contenido; en el menú solo aparece para quien no tiene el Laboratorio.
  const editor = item('editor-video');
  if (editor) {
    editor.classList.toggle('sub-en-pestana', !!(item('laboratorio-uneq') && !item('laboratorio-uneq').classList.contains('hidden')));
    editor.classList.remove('sub-hijo');
  }
  pintarPestanas();
}
let ajustando = false;
if (menu) {
  new MutationObserver(() => {
    if (ajustando) return;
    ajustando = true;
    queueMicrotask(() => { ajustarMenu(); queueMicrotask(() => { ajustando = false; }); });
  }).observe(menu, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

// La llama laboratorio-uneq.js cuando ya sabe el rol y si la persona tiene acceso al Laboratorio UNEQ.
export function configurarSubapp({ role, accesoLab }) {
  const direccion = role === 'director' || role === 'directorEstrategico';
  const ver = { 'sub-dashboard': direccion || accesoLab, 'sub-historial': direccion, 'laboratorio-uneq': accesoLab, 'sub-equipo': direccion, 'sub-email': direccion, 'sub-config': direccion };
  if (direccion) ver.estrategias = true;
  Object.entries(ver).forEach(([s, si]) => { const el = item(s); if (el) el.classList.toggle('hidden', !si); });
  // Estos roles trabajan solo en la sub app: no tienen menú de escuela al que volver.
  const volver = document.getElementById('btn-salir-lab-uneq');
  if (volver) volver.classList.toggle('sub-sin-escuela', ['gestoraContenidos', 'directorEstrategico', 'colaborador'].includes(role));
  ajustarMenu();
}

document.getElementById('btn-entrar-lab-uneq')?.addEventListener('click', () => visibles()[0]?.click());
// Volver a la escuela: la primera sección visible de su menú.
document.getElementById('btn-salir-lab-uneq')?.addEventListener('click', () => {
  document.querySelector('#sidebar .nav-escuela .nav-item[data-nav]:not(.hidden)')?.click();
});
