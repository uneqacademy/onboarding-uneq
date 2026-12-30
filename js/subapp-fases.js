/* ============================================================
   subapp-fases.js — Configuración de la sub app «Laboratorio UNEQ»: las 4 fases de la metodología
   ============================================================
   Aquí se escribe qué es UNEQ y qué vende (lo que la IA sabe de la marca); en las etapas del funnel se escribe cómo deben ser
   los contenidos. La Fase 3 es la lista de productos (subapp-productos.js). Las demás son la «ficha» de UNEQ (laboratorioIA/fichas/uneq/fase1–4), con preguntas propias que el Director
   Estratégico puede editar, agregar y quitar (las de los alumnos no cambian). La Fase 4 lleva además las estrategias. */

import { app } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { montarInformacion } from './subapp-funnel-info.js';
import { montarProductos } from './subapp-productos.js';

const esc = escaparHtml;

const FASES = [
  { n: 1, nombre: 'Activa tu mentalidad y consciencia emprendedora' },
  { n: 2, nombre: 'Conecta con tu cliente soñado' },
  { n: 3, nombre: 'Emociona con tu producto o servicio' },
  { n: 4, nombre: 'Acciona con estrategia y energía alineadas' }
];
const imagen = (n) => `assets/metodologia/fase-${n}.png`;

export const htmlCajasFases = () => `
  <h3 class="sub-funnel__titulo">Nuestra metodología: qué es UNEQ y qué vende</h3>
  <div class="sub-funnel sub-fases">
    ${FASES.map((f) => `
      <button type="button" class="sub-etapa sub-fase" data-fase="${f.n}">
        <img class="sub-fase__img" src="${imagen(f.n)}" alt="" loading="lazy">
        <span class="sub-etapa__nombre"><small>Fase ${f.n}</small>${f.nombre}</span>
        <span class="sub-etapa__abrir">Abrir →</span>
      </button>`).join('')}
  </div>`;

const titulo = (texto) => { const t = document.getElementById('topbar-title'); if (t) t.textContent = texto; };

const mensaje = (err, porDefecto) => {
  const m = err && err.message ? String(err.message) : '';
  return m && !/^internal$/i.test(m) ? m : porDefecto;
};

// La ficha de la fase: respuestas y, plegado, el editor de sus preguntas. Devuelve { hayCambios() }.
function montarFicha(caja, n) {
  const seccion = `fase${n}`;
  const funciones = getFunctions(app);
  const llamar = (nombre, datos) => httpsCallable(funciones, nombre, { timeout: 120000 })(datos);
  let ficha = null;        // preguntas de la fase: { titulo, descripcion, items }
  let aprobada = false;
  let respuestas = {};
  let preguntas = [];      // borrador del editor de preguntas
  let cambios = { respuestas: false, preguntas: false };

  const fija = (p) => p.tipo === 'fecha' || p.tipo === 'hora';   // de ellas salen las fechas de los mensajes

  const htmlCampo = (p) => {
    const id = `sf-${seccion}-${esc(p.id)}`;
    const valor = esc(respuestas[p.id] || '');
    const entrada = p.tipo === 'url' ? `<input type="url" id="${id}" data-r="${esc(p.id)}" maxlength="500" placeholder="https://…" value="${valor}">`
      : fija(p) ? `<input type="${p.tipo === 'fecha' ? 'date' : 'time'}" id="${id}" data-r="${esc(p.id)}" value="${valor}">`
      : `<textarea id="${id}" data-r="${esc(p.id)}" rows="4" maxlength="2500">${valor}</textarea>`;
    return `<div class="fi-campo"><label for="${id}"><span>${esc(p.pregunta)}${p.opcional ? ' (opcional)' : ''}</span></label>${p.ayuda ? `<small class="text-soft">${esc(p.ayuda)}</small>` : ''}${entrada}</div>`;
  };

  const htmlPregunta = (p, i) => `
    <div class="sf-pregunta">
      <label class="fi-campo"><span>Pregunta ${i + 1}</span><input type="text" maxlength="300" data-p="${i}" data-campo="pregunta" value="${esc(p.pregunta)}"></label>
      <label class="fi-campo"><span>Ayuda (opcional)</span><input type="text" maxlength="300" data-p="${i}" data-campo="ayuda" value="${esc(p.ayuda || '')}"></label>
      <div class="sf-pregunta__pie">
        <label class="fi-casilla"><input type="checkbox" data-p="${i}" data-campo="opcional"${p.opcional ? ' checked' : ''}> Respuesta opcional</label>
        ${fija(p) ? '<span class="text-soft">No se puede quitar: de ella salen las fechas de los mensajes.</span>' : `<button type="button" class="btn btn--ghost" data-act="quitar" data-p="${i}"${preguntas.length < 2 ? ' disabled' : ''}>Eliminar</button>`}
      </div>
    </div>`;

  function pintar() {
    const abierto = caja.querySelector('.sf-editor')?.open;
    caja.innerHTML = `
      <div class="panel sf-ficha fi-cuerpo">
        <div class="sf-cabecera">
          <div><h3>${esc(ficha.titulo)}</h3>${ficha.descripcion ? `<p class="text-soft">${esc(ficha.descripcion)}</p>` : ''}</div>
          <span class="sf-estado${aprobada ? ' sf-estado--ok' : ''}">${aprobada ? 'Completa ✓' : 'Pendiente'}</span>
        </div>
        ${ficha.items.map(htmlCampo).join('')}
        <div class="fi-acciones"><button type="button" class="btn btn--primary" data-act="guardar">Guardar información</button><span class="text-soft" data-aviso="respuestas" aria-live="polite"></span></div>
      </div>
      <details class="fi-pregunta sf-editor"${abierto ? ' open' : ''}>
        <summary><span class="fi-titulo">✏️ Editar las preguntas de esta fase</span></summary>
        <div class="fi-cuerpo">
          ${preguntas.map(htmlPregunta).join('')}
          <div class="fi-acciones">
            <button type="button" class="btn btn--ghost" data-act="agregar">+ Agregar pregunta</button>
            <button type="button" class="btn btn--primary" data-act="guardar-preguntas">Guardar preguntas</button>
            <span class="text-soft" data-aviso="preguntas" aria-live="polite">${cambios.preguntas ? 'Hay cambios sin guardar.' : ''}</span>
          </div>
        </div>
      </details>`;
  }

  const avisar = (cual, texto) => { const e = caja.querySelector(`[data-aviso="${cual}"]`); if (e) e.textContent = texto; };

  function alEscribir(ev) {
    const el = ev.target;
    if (el.dataset.r !== undefined) {
      respuestas[el.dataset.r] = el.value;
      cambios.respuestas = true;
      avisar('respuestas', 'Hay cambios sin guardar.');
    } else if (el.dataset.p !== undefined) {
      preguntas[Number(el.dataset.p)][el.dataset.campo] = el.type === 'checkbox' ? el.checked : el.value;
      cambios.preguntas = true;
      avisar('preguntas', 'Hay cambios sin guardar.');
    }
  }

  async function guardarRespuestas(boton) {
    const falta = ficha.items.find((p) => !p.opcional && !String(respuestas[p.id] || '').trim());
    if (falta) { avisar('respuestas', `Falta responder: «${falta.pregunta}»`); return; }
    boton.disabled = true;
    avisar('respuestas', 'Guardando…');
    try {
      await llamar('laboratorioGuardarFicha', { uneq: true, seccion, respuestas });
      aprobada = true; cambios.respuestas = false;
      pintar();
      avisar('respuestas', 'Guardado ✓');
    } catch (err) {
      boton.disabled = false;
      avisar('respuestas', mensaje(err, 'No se pudo guardar. Lo que escribiste sigue aquí.'));
    }
  }

  async function guardarPreguntas(boton) {
    if (preguntas.some((p) => !p.pregunta.trim())) { avisar('preguntas', 'Hay una pregunta sin texto.'); return; }
    boton.disabled = true;
    avisar('preguntas', 'Guardando…');
    try {
      const r = await llamar('laboratorioEstrategia', { uneq: true, etapa: 'uneq', accion: 'preguntasGuardar', seccion, items: preguntas });
      ficha = { ...ficha, items: r.data.items };
      preguntas = r.data.items.map((p) => ({ ...p }));
      cambios.preguntas = false;
      pintar();
      avisar('preguntas', 'Preguntas guardadas ✓');
    } catch (err) {
      boton.disabled = false;
      avisar('preguntas', mensaje(err, 'No se pudieron guardar las preguntas.'));
    }
  }

  function alPulsar(ev) {
    const b = ev.target.closest('[data-act]');
    if (!b || !ficha) return;
    const { act, p } = b.dataset;
    if (act === 'guardar') { guardarRespuestas(b); return; }
    if (act === 'guardar-preguntas') { guardarPreguntas(b); return; }
    if (act === 'agregar') preguntas.push({ id: `u${Date.now().toString(36)}`, pregunta: '', ayuda: '', opcional: true });
    else if (act === 'quitar') {
      if (!confirm(`¿Eliminar la pregunta «${preguntas[Number(p)].pregunta || 'sin texto'}» y su respuesta? Se aplica cuando guardes las preguntas.`)) return;
      preguntas.splice(Number(p), 1);
    }
    cambios.preguntas = true;
    pintar();
  }

  caja.innerHTML = '<p class="text-soft">Cargando…</p>';
  caja.addEventListener('input', (ev) => { if (ficha && ev.target.type !== 'checkbox') alEscribir(ev); });
  caja.addEventListener('change', (ev) => { if (ficha && ev.target.type === 'checkbox') alEscribir(ev); });
  caja.addEventListener('click', alPulsar);

  (async () => {
    try {
      const r = await llamar('laboratorioAbrir', { uneq: true });
      ficha = r.data.preguntas[seccion];
      const guardada = (r.data.fichas || {})[seccion];
      aprobada = !!(guardada && guardada.aprobada);
      Object.values((guardada && guardada.items) || {}).forEach((i) => { if (i) respuestas[i.id] = i.respuesta; });
      preguntas = ficha.items.map((p) => ({ ...p }));
      pintar();
    } catch (err) {
      console.error('No se pudo abrir la ficha de la fase:', err);
      caja.innerHTML = `<p class="text-soft">${esc(mensaje(err, 'No se pudo cargar esta fase. Revisa tu conexión y vuelve a abrirla.'))}</p>`;
    }
  })();

  return { hayCambios: () => cambios.respuestas || cambios.preguntas };
}

// Pinta la página de una fase dentro de Configuración. `volver` vuelve a pintar la Configuración.
export function abrirFase(cont, n, volver) {
  const fase = FASES.find((f) => f.n === n);
  const conEstrategias = n === 4;
  cont.innerHTML = `
    <div class="sub-pagina">
      <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
      <h2 class="sub-pagina__titulo">Fase ${fase.n} · ${fase.nombre}</h2>
      ${conEstrategias ? `<div class="sub-pestanas" role="tablist" aria-label="Fase 4">
        <button type="button" class="sub-pestana is-active" role="tab" aria-selected="true" data-tab-fase="ficha">📝 Información</button>
        <button type="button" class="sub-pestana" role="tab" aria-selected="false" data-tab-fase="estrategias">🎯 Estrategias</button>
      </div>` : ''}
      <div data-panel-fase="ficha"></div>
      <div data-panel-fase="estrategias" class="hidden"></div>
    </div>`;
  titulo(`Configuración · Fase ${fase.n}`);
  window.scrollTo(0, 0);
  // La Fase 3 es la lista de productos (escalera de valor); las demás, preguntas y respuestas.
  const ficha = (n === 3 ? montarProductos : montarFicha)(cont.querySelector('[data-panel-fase="ficha"]'), n);
  let estrategias = null;
  cont.querySelectorAll('[data-tab-fase]').forEach((tab) => tab.addEventListener('click', () => {
    cont.querySelectorAll('[data-tab-fase]').forEach((t) => { t.classList.toggle('is-active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
    cont.querySelectorAll('[data-panel-fase]').forEach((p) => p.classList.toggle('hidden', p.dataset.panelFase !== tab.dataset.tabFase));
    // Las estrategias de Encuentro y Venta se siguen guardando donde siempre (estrategias/configFunnel/encuentro).
    if (tab.dataset.tabFase === 'estrategias' && !estrategias) estrategias = montarInformacion(cont.querySelector('[data-panel-fase="estrategias"]'), 'encuentro');
  }));
  cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
    if ((ficha.hayCambios() || (estrategias && estrategias.hayCambios())) && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
    volver();
    titulo('Configuración');
    cont.querySelector(`.sub-fase[data-fase="${n}"]`)?.focus();
  });
}

export function conectarCajasFases(cont, volver) {
  cont.querySelectorAll('.sub-fase').forEach((caja) => caja.addEventListener('click', () => abrirFase(cont, Number(caja.dataset.fase), volver)));
}
