/* ============================================================
   subapp-funnel.js — Configuración de la sub app «Laboratorio UNEQ»: las 4 etapas del funnel
   ============================================================
   Una caja por etapa, con el mismo color que usa el Laboratorio. Al abrirla se muestra su página (con «Volver») con el
   campo principal (objetivos y características de la etapa: estrategias/guiaEtapa/{etapa}, que la IA lee al crear) y las
   Skills (cómo se escriben y generan los contenidos). La información de la marca y las estrategias están en las fases de la
   metodología (subapp-fases.js). */

import { db } from './firebase-config.js';
import { ref, get, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { montarSkills } from './subapp-skills-video.js';
import { montarSkillsActivos } from './subapp-skills-activos.js';
import { montarSkillsContenidos } from './subapp-skills-contenidos.js';
import { montarInformacion } from './subapp-funnel-info.js';

const ETAPAS = [
  { id: 'atraccion', nombre: 'Atracción' },
  { id: 'conexion', nombre: 'Conexión' },
  { id: 'encuentro', nombre: 'Encuentro' },
  { id: 'venta', nombre: 'Venta' }
];

// Lo que se edita aparte de las etapas.
const APARTE = [
  { id: 'angulos', nombre: '💡 Ángulos comunicacionales', texto: 'La instrucción general: desde qué enfoques hablamos en todas las etapas.' },
  { id: 'videos', nombre: '🎬 Edición de videos', texto: 'Plantillas y música para editar los videos de cada etapa.' },
  { id: 'checklist', nombre: '✅ Checklist por estrategia', texto: 'Tareas, plazos y cantidades de cada estrategia.' }
];

export const htmlCajasFunnel = () => `
  <div class="sub-aparte">
    ${APARTE.map((a) => `<button type="button" class="sub-etapa sub-angulos" data-aparte="${a.id}">
      <span class="sub-etapa__nombre">${a.nombre}</span>
      <span>${a.texto}</span>
      <span class="sub-etapa__abrir">Abrir →</span>
    </button>`).join('')}
  </div>
  <h3 class="sub-funnel__titulo">Etapas del funnel: cómo se escriben los contenidos</h3>
  <div class="sub-funnel">
    ${ETAPAS.map((e, i) => `
      <button type="button" class="sub-etapa" data-etapa="${e.id}">
        <span class="sub-etapa__num" aria-hidden="true">${i + 1}</span>
        <span class="sub-etapa__nombre">${e.nombre}</span>
        <span class="sub-etapa__abrir">Abrir →</span>
      </button>`).join('')}
  </div>`;

const htmlPagina = (e) => `
  <div class="sub-pagina">
    <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
    <h2 class="sub-pagina__titulo">${e.nombre}</h2>
    <div class="panel sf-ficha fi-cuerpo" data-panel-etapa="guia"><p class="text-soft">Cargando…</p></div>
    <h3 class="sub-funnel__titulo">Skills: cómo escribir y generar los contenidos</h3>
    <div data-panel-etapa="skills"><div></div><div></div></div>
  </div>`;

const titulo = (texto) => { const t = document.getElementById('topbar-title'); if (t) t.textContent = texto; };

// El campo principal de la etapa. Si no se puede leer lo guardado no se muestra, para no pisarlo. Devuelve { hayCambios() }.
function montarGuia(caja, { ruta, titulo: etiqueta, ayuda }) {
  let cambios = false;
  (async () => {
    let texto = '';
    try { texto = ((await get(ref(db, `${ruta}/texto`))).val()) || ''; }
    catch (err) {
      console.error('No se pudo leer la descripción de la etapa:', err);
      caja.innerHTML = '<p class="text-soft">No se pudo cargar la descripción de la etapa. Revisa tu conexión y vuelve a abrirla.</p>';
      return;
    }
    caja.innerHTML = `
      <label class="fi-campo"><span>${etiqueta}</span>
        <small class="text-soft">${ayuda}</small>
        <textarea rows="12" maxlength="8000"></textarea></label>
      <div class="fi-acciones"><button type="button" class="btn btn--primary">Guardar</button><span class="text-soft" aria-live="polite"></span></div>`;
    const campo = caja.querySelector('textarea');
    const boton = caja.querySelector('button');
    const aviso = caja.querySelector('.fi-acciones span');
    campo.value = texto;
    campo.addEventListener('input', () => { cambios = true; aviso.textContent = 'Hay cambios sin guardar.'; });
    boton.addEventListener('click', async () => {
      const enviado = campo.value;
      boton.disabled = true;
      aviso.textContent = 'Guardando…';
      try {
        await set(ref(db, ruta), { texto: enviado.trim(), actualizadoEn: serverTimestamp() });
        cambios = campo.value !== enviado;
        aviso.textContent = cambios ? 'Hay cambios sin guardar.' : 'Guardado ✓';
      } catch (err) {
        console.error('No se pudo guardar la descripción de la etapa:', err);
        aviso.textContent = 'No se pudo guardar. Lo que escribiste sigue aquí.';
      }
      boton.disabled = false;
    });
  })();
  return { hayCambios: () => cambios };
}

// Página de una de las cajas de aparte. `montar` llena el cuerpo y puede devolver { hayCambios() }.
function abrirAparte(cont, volver, a, montar) {
  cont.innerHTML = `
    <div class="sub-pagina">
      <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
      <h2 class="sub-pagina__titulo">${a.nombre}</h2>
      <div></div>
    </div>`;
  titulo('Configuración');
  window.scrollTo(0, 0);
  const estado = montar(cont.querySelector('.sub-pagina > div'));
  cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
    if (estado && estado.hayCambios() && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
    volver();
    cont.querySelector(`[data-aparte="${a.id}"]`)?.focus();
  });
}

// Las plantillas de video van por etapa: una pestaña para cada una (se carga al abrirla y no se pierde lo escrito).
function montarVideos(caja) {
  caja.innerHTML = `
    <div class="sub-pestanas" role="tablist" aria-label="Etapa">${ETAPAS.map((e) => `<button type="button" class="sub-pestana" role="tab" data-video="${e.id}">${e.nombre}</button>`).join('')}</div>
    ${ETAPAS.map((e) => `<div data-panel-video="${e.id}" hidden></div>`).join('')}`;
  const cargadas = new Set();
  const ver = (id) => {
    caja.querySelectorAll('[data-video]').forEach((t) => { const sel = t.dataset.video === id; t.classList.toggle('activa', sel); t.setAttribute('aria-selected', String(sel)); });
    caja.querySelectorAll('[data-panel-video]').forEach((p) => { p.hidden = p.dataset.panelVideo !== id; });
    if (!cargadas.has(id)) { cargadas.add(id); montarSkills(caja.querySelector(`[data-panel-video="${id}"]`), id); }
  };
  caja.querySelectorAll('[data-video]').forEach((t) => t.addEventListener('click', () => ver(t.dataset.video)));
  ver(ETAPAS[0].id);
}

const MONTAR = {
  angulos: (caja) => {
    caja.className = 'panel sf-ficha fi-cuerpo';
    return montarGuia(caja, {
      ruta: 'estrategias/anguloUneq', titulo: 'Instrucción general de los ángulos',
      ayuda: 'Qué es un ángulo para UNEQ, cómo se construye, qué debe tocar (dolor, deseo, creencia u objeción) y qué evitar. La IA la combina con los objetivos de cada etapa.'
    });
  },
  videos: montarVideos,
  checklist: (caja) => montarInformacion(caja, 'encuentro', 'checklist')
};

// `volver` vuelve a pintar la Configuración.
export function conectarCajasFunnel(cont, volver) {
  const regresar = () => { volver(); titulo('Configuración'); };
  cont.querySelectorAll('[data-aparte]').forEach((b) => b.addEventListener('click', () => {
    const a = APARTE.find((x) => x.id === b.dataset.aparte);
    abrirAparte(cont, regresar, a, MONTAR[a.id]);
  }));
  cont.querySelectorAll('.sub-etapa[data-etapa]').forEach((caja) => caja.addEventListener('click', () => {
    const e = ETAPAS.find((x) => x.id === caja.dataset.etapa);
    cont.innerHTML = htmlPagina(e);
    titulo(`Configuración · ${e.nombre}`);
    window.scrollTo(0, 0);
    const guia = montarGuia(cont.querySelector('[data-panel-etapa="guia"]'), {
      ruta: `estrategias/guiaEtapa/${e.id}`, titulo: `Objetivos y características de ${e.nombre}`,
      ayuda: 'Para qué existe esta etapa, a quién le hablas, qué buscas que sienta y haga, y todos los detalles generales. La IA lo lee al crear cada contenido de la etapa.'
    });
    const skills = cont.querySelector('[data-panel-etapa="skills"]');
    const contenidos = montarSkillsContenidos(skills.children[0], e.id);
    // Atracción y Conexión usan su propio flujo de ángulos: los «ángulos y copys» solo existen en Encuentro y Venta.
    if (e.id === 'encuentro' || e.id === 'venta') montarSkillsActivos(skills.children[1], e.id);
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      if ((guia.hayCambios() || contenidos.hayCambios()) && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
      volver();
      titulo('Configuración');
      cont.querySelector(`.sub-etapa[data-etapa="${e.id}"]`)?.focus();
    });
  }));
}
