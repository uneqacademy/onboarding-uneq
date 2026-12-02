/* ============================================================
   subapp-uneq.js — Sub app "Laboratorio UNEQ" (marketing y tareas internas de UNEQ)
   ============================================================
   Espacio aparte de la escuela: solo UNEQ y su staff. Se entra con el botón «Accede al Laboratorio UNEQ» al final del menú;
   dentro, el menú de la izquierda cambia al de la sub app. «Generación de Contenido» es el Laboratorio UNEQ que ya existía
   (laboratorio-uneq.js); las demás secciones son por ahora una MAQUETA sin datos (no leen ni escriben nada).
   Quién ve qué: la dirección (Director/a y Director Estratégico) ve todo; quien tiene acceso al Laboratorio UNEQ ve
   Dashboard, Generación de Contenido y Checklist. */

export const SECCIONES_SUBAPP = ['sub-dashboard', 'laboratorio-uneq', 'sub-equipo', 'sub-email', 'sub-checklist', 'sub-config'];

const PRONTO = '<span class="sub-pronto">En construcción</span>';
const vacio = (texto) => `<div class="sub-vacio">${texto}</div>`;
const tarjeta = (titulo, texto) => `<div class="panel sub-tarjeta"><div class="panel__header"><h3>${titulo}</h3></div><div class="panel__body">${vacio(texto)}</div></div>`;
const cabecera = (titulo, bajada) => `
  <div class="sub-cabecera">
    <div><div class="sub-cabecera__marca">Laboratorio UNEQ</div><h2>${titulo}</h2><p>${bajada}</p></div>
    ${PRONTO}
  </div>`;

const MAQUETAS = {
  'sub-dashboard': {
    titulo: 'Dashboard',
    html: () => `
      ${cabecera('Dashboard', 'El resumen del marketing y las tareas internas de UNEQ.')}
      <div class="sub-kpis">
        ${['Contenidos', 'Estrategias', 'Tareas pendientes', 'Email Marketing'].map(n => `<div class="kpi-card sub-kpi"><div class="kpi-card__label">${n}</div><div class="kpi-card__value">—</div></div>`).join('')}
      </div>
      <div class="sub-grilla">
        ${tarjeta('Esta semana', 'Aquí se verá lo que toca publicar y entregar.')}
        ${tarjeta('Actividad del equipo', 'Aquí se verán los últimos avances.')}
      </div>`
  },
  'sub-equipo': {
    titulo: 'Equipo',
    html: () => `
      ${cabecera('Equipo', 'Las personas de UNEQ que trabajan aquí, con su rol y sus funciones.')}
      <div class="panel sub-tarjeta">
        <div class="panel__header"><h3>Personas y roles</h3><button type="button" class="btn btn--primary" disabled>+ Agregar persona</button></div>
        <div class="panel__body">
          <div class="sub-tabla"><div class="sub-tabla__fila sub-tabla__fila--titulo"><span>Nombre</span><span>Rol</span><span>Accesos</span></div></div>
          ${vacio('Aún no hay personas en esta maqueta. El Director Estratégico asignará los roles desde aquí.')}
        </div>
      </div>`
  },
  'sub-email': {
    titulo: 'Email Marketing',
    html: () => `
      ${cabecera('Email Marketing', 'Los correos de la marca UNEQ para su propia audiencia.')}
      <div class="sub-grilla sub-grilla--tres">
        ${tarjeta('Campañas', 'Correos puntuales: borradores, programados y enviados.')}
        ${tarjeta('Secuencias', 'Series automáticas de correos.')}
        ${tarjeta('Audiencia', 'Listas y segmentos.')}
      </div>`
  },
  'sub-checklist': {
    titulo: 'Checklist',
    html: () => `
      ${cabecera('Checklist', 'Las tareas internas de UNEQ, de principio a fin.')}
      <div class="sub-tablero">
        ${['Por hacer', 'En curso', 'En revisión', 'Listo'].map(n => `<div class="sub-columna"><div class="sub-columna__titulo">${n}</div>${vacio('Sin tareas')}</div>`).join('')}
      </div>`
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

export const tituloSubapp = (seccion) => (seccion === 'laboratorio-uneq' ? 'Generación de Contenido' : (MAQUETAS[seccion] || {}).titulo || 'Laboratorio UNEQ');

export function pintarMaqueta(seccion) {
  const cont = document.getElementById('view-subapp');
  const m = MAQUETAS[seccion];
  if (cont && m) cont.innerHTML = m.html();
}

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

// La llama laboratorio-uneq.js cuando ya sabe el rol y si la persona tiene acceso al Laboratorio UNEQ.
export function configurarSubapp({ role, accesoLab }) {
  const direccion = role === 'director' || role === 'directorEstrategico';
  const entra = direccion || accesoLab;
  const ver = { 'sub-dashboard': entra, 'laboratorio-uneq': accesoLab, 'sub-equipo': direccion, 'sub-email': direccion, 'sub-checklist': entra, 'sub-config': direccion };
  Object.entries(ver).forEach(([s, si]) => { const el = item(s); if (el) el.classList.toggle('hidden', !si); });
  const boton = document.getElementById('btn-entrar-lab-uneq');
  if (boton) boton.classList.toggle('hidden', !entra);
  // La Gestora de Contenidos no tiene menú de escuela al que volver.
  const volver = document.getElementById('btn-salir-lab-uneq');
  if (volver) volver.classList.toggle('sub-sin-escuela', role === 'gestoraContenidos');
  if (!entra) aplicarModoSubapp('');
}

document.getElementById('btn-entrar-lab-uneq')?.addEventListener('click', () => item('sub-dashboard')?.click());
// Volver a la escuela: la primera sección visible de su menú.
document.getElementById('btn-salir-lab-uneq')?.addEventListener('click', () => {
  document.querySelector('#sidebar .nav-escuela .nav-item[data-nav]:not(.hidden)')?.click();
});
