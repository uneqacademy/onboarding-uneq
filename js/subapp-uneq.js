/* ============================================================
   subapp-uneq.js — Sub app "Laboratorio UNEQ" (marketing y tareas internas de UNEQ)
   ============================================================
   Espacio aparte de la escuela: solo UNEQ y su staff. Se entra con el botón «Accede al Laboratorio UNEQ» al final del menú;
   dentro, el menú de la izquierda cambia al de la sub app:
   - Dashboard: el chat del Asistente Estratégico (por ahora solo saluda; sus preguntas y fuentes se configurarán después).
   - Generación de Contenido: el Laboratorio UNEQ (laboratorio-uneq.js) y, debajo, el Editor de Video (editor-video.js).
   - Equipo: la pestaña «Equipo» de Estrategias (estrategias-equipo.js).
   - Checklist: Estrategias (biblioteca y seguimiento, estrategias.js) y, debajo, «Mis tareas» (tareas.js).
   - Email Marketing (se construirá con Amazon) y Configuración: todavía sin contenido.
   Cada módulo decide quién ve su entrada del menú; este archivo solo decide las que son propias de la sub app. */

import { escaparHtml } from './util-html.js';

export const SECCIONES_SUBAPP = ['sub-dashboard', 'laboratorio-uneq', 'editor-video', 'sub-equipo', 'sub-email', 'estrategias', 'tareas', 'sub-config'];

const esc = escaparHtml;
const PRONTO = '<span class="sub-pronto">En construcción</span>';
const vacio = (texto) => `<div class="sub-vacio">${texto}</div>`;
const tarjeta = (titulo, texto) => `<div class="panel sub-tarjeta"><div class="panel__header"><h3>${titulo}</h3></div><div class="panel__body">${vacio(texto)}</div></div>`;
const cabecera = (titulo, bajada) => `
  <div class="sub-cabecera">
    <div><div class="sub-cabecera__marca">Laboratorio UNEQ</div><h2>${titulo}</h2><p>${bajada}</p></div>
    ${PRONTO}
  </div>`;

/* ---------------- Asistente Estratégico (Dashboard) ---------------- */

const primerNombre = (nombre) => {
  const n = String(nombre || '').trim();
  return !n || n.includes('@') ? '' : n.split(/\s+/)[0];
};
const FLECHA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function htmlAsistente(nombre) {
  const quien = primerNombre(nombre);
  return `
    <div class="sub-asistente">
      <div class="dash-hero">
        <div class="dash-hero__avatar" aria-hidden="true">✨</div>
        <div class="sub-asistente__rol">Asistente Estratégico</div>
        <h1 class="dash-hero__titulo">Hola${quien ? ` ${esc(quien)}` : ''}, dime qué estrategia diseñaremos hoy</h1>
        <div class="sub-asistente__mensajes" id="sub-asistente-mensajes" aria-live="polite"></div>
        <form class="dash-composer" id="sub-asistente-form" autocomplete="off">
          <input type="text" id="sub-asistente-input" placeholder="Escribe la estrategia que quieres diseñar…" aria-label="Escribe al Asistente Estratégico" maxlength="2000">
          <button type="submit" class="dash-composer__enviar" aria-label="Enviar">${FLECHA}</button>
        </form>
      </div>
    </div>`;
}

// Todavía no hay IA detrás: se muestra lo escrito y un aviso. Nada se envía ni se guarda.
function conectarAsistente(cont) {
  const form = cont.querySelector('#sub-asistente-form');
  if (!form) return;
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const input = cont.querySelector('#sub-asistente-input');
    const texto = input.value.trim();
    if (!texto) return;
    const lista = cont.querySelector('#sub-asistente-mensajes');
    lista.insertAdjacentHTML('beforeend', `<div class="sub-msg sub-msg--yo">${esc(texto)}</div><div class="sub-msg sub-msg--ia">Todavía me están preparando. Cuando configuremos mis preguntas y mis fuentes, armaremos esta estrategia aquí.</div>`);
    input.value = '';
    lista.scrollTop = lista.scrollHeight;
  });
}

/* ---------------- Pantallas propias de la sub app ---------------- */

const PANTALLAS = {
  'sub-dashboard': { titulo: 'Dashboard', html: htmlAsistente, conectar: conectarAsistente },
  'sub-email': {
    titulo: 'Email Marketing',
    html: () => `
      ${cabecera('Email Marketing', 'Por construir.')}`
  },
  'sub-config': {
    titulo: 'Configuración',
    html: () => `
      ${cabecera('Configuración', 'Los ajustes propios del Laboratorio UNEQ.')}
      <div class="sub-grilla">
        ${tarjeta('Roles y permisos', 'Qué puede ver y hacer cada rol.')}
        ${tarjeta('Marca UNEQ', 'Voz, colores y materiales de la marca.')}
        ${tarjeta('Conexiones', 'Redes y herramientas conectadas.')}
        ${tarjeta('Avisos', 'Recordatorios de tareas y publicaciones.')}
      </div>`
  }
};

const TITULOS = { 'laboratorio-uneq': 'Generación de Contenido', 'editor-video': 'Editor de Video', 'sub-equipo': 'Equipo', estrategias: 'Checklist', tareas: 'Mis tareas' };
export const tituloSubapp = (seccion) => TITULOS[seccion] || (PANTALLAS[seccion] || {}).titulo || 'Laboratorio UNEQ';

export function pintarMaqueta(seccion, nombre) {
  const cont = document.getElementById('view-subapp');
  const p = PANTALLAS[seccion];
  if (!cont || !p) return;
  cont.innerHTML = p.html(nombre);
  if (p.conectar) p.conectar(cont);
}

/* ---------------- Entrar, salir y menú ---------------- */

// La sub app "se abre" sola según la sección: así también funciona al recargar la página.
export function aplicarModoSubapp(seccion) {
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
  const editor = item('editor-video');
  if (editor) editor.classList.toggle('sub-hijo', !!(item('laboratorio-uneq') && !item('laboratorio-uneq').classList.contains('hidden')));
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
  const ver = { 'sub-dashboard': direccion || accesoLab, 'laboratorio-uneq': accesoLab, 'sub-equipo': direccion, 'sub-email': direccion, 'sub-config': direccion };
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
