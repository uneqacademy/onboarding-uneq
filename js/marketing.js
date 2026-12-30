/* ============================================================
   marketing.js — pestaña «Marketing» del Laboratorio UNEQ: el Asistente de Tráfico.
   ============================================================
   Se ve como el Director IA (mismas clases de dashboard-director.css): saludo con caja de pregunta y, al preguntar,
   la conversación se amplía. Cada pedido se deja en marketingSolicitudes/{uid}/{id} y la función marketingProcesar
   responde ahí. La llave de Meta nunca llega al navegador. La conversación la guarda el servidor en
   marketingHistorial/{uid}; aquí solo se lee. */

import { auth, db } from './firebase-config.js';
import { ref, push, set, get, onValue, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml } from './util-html.js';

const avion = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SUGERENCIAS = [
  ['¿Cómo vamos en los últimos 7 días, por etapa del funnel?', 'Resumen por etapa'],
  ['¿Qué campañas están activas y con qué presupuesto?', 'Campañas activas'],
  ['¿Qué anuncios están rindiendo mejor y cuáles peor este mes?', 'Mejores y peores anuncios'],
  ['¿Qué público tiene cada conjunto activo? Edad, países y ubicaciones.', 'Revisar públicos']
];

export const htmlMarketing = (nombre) => `
  <div class="dash-dir mkt">
    <div class="dash-inicio" data-mkt="inicio">
      <div class="dash-hero">
        <div class="dash-hero__avatar" aria-hidden="true">📣</div>
        <h1 class="dash-hero__titulo">Hola ${escaparHtml(String(nombre || '').split(' ')[0] || 'equipo')}, ¿qué revisamos?</h1>
        <p class="dash-hero__sub">Soy tu Asistente de Tráfico: pregúntame por tus campañas, públicos y resultados de Meta. <span class="dash-hero__nota">Por ahora solo leo, no cambio nada.</span></p>
        <p class="mkt-estado" data-mkt="estado">Comprobando la conexión con Meta…</p>
        <form class="dash-composer" data-mkt="form-inicio" autocomplete="off">
          <textarea data-mkt="pregunta-inicio" rows="1" placeholder="Pregunta por tus campañas…" aria-label="Pregúntale al Asistente de Tráfico" maxlength="2000"></textarea>
          <button type="submit" class="dash-composer__enviar" aria-label="Enviar pregunta">${avion}</button>
        </form>
        <div class="dash-chips">
          ${SUGERENCIAS.map(([p, t]) => `<button type="button" class="dash-chip" data-pregunta="${escaparHtml(p)}">${escaparHtml(t)}</button>`).join('')}
        </div>
        <button type="button" class="dash-link hidden" data-mkt="ver">Ver mi conversación anterior</button>
      </div>
    </div>

    <div class="dash-chat hidden" data-mkt="chat">
      <div class="dash-chat__barra">
        <button type="button" class="dash-volver" data-mkt="volver">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m15 6-6 6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Volver
        </button>
        <div class="dash-chat__quien">
          <div class="dash-chat__avatar" aria-hidden="true">📣</div>
          <div>
            <div class="dash-chat__nombre">Asistente de Tráfico</div>
            <div class="dash-chat__rol">Meta Ads de UNEQ</div>
          </div>
        </div>
        <button type="button" class="dash-link" data-mkt="borrar">Empezar de nuevo</button>
      </div>
      <div class="dash-chat__mensajes" data-mkt="mensajes" aria-live="polite"></div>
      <div class="dash-chat__pie">
        <div class="dash-composer dash-composer--chat">
          <textarea data-mkt="pregunta" rows="1" placeholder="Escríbele al Asistente de Tráfico…" aria-label="Escribe tu pregunta" maxlength="2000" enterkeyhint="send"></textarea>
          <button type="button" class="dash-composer__enviar" data-mkt="enviar" aria-label="Enviar pregunta">${avion}</button>
        </div>
        <p class="dash-chat__aviso">El asistente puede equivocarse. Revisa las cifras importantes en el Administrador de Anuncios.</p>
      </div>
    </div>
  </div>`;

function pedir(accion, datos, esperaMs = 310000) {
  const u = auth.currentUser;
  if (!u) return Promise.reject(new Error('Tu sesión se cerró. Vuelve a entrar.'));
  const nodo = push(ref(db, `marketingSolicitudes/${u.uid}`));
  return new Promise((resolve, reject) => {
    let cerrado = false, dejarDeEscuchar = () => {};
    const cierre = setTimeout(() => fin(new Error('El asistente tardó demasiado. Intenta de nuevo.')), esperaMs);
    function fin(err, respuesta) {
      if (cerrado) return;
      cerrado = true; clearTimeout(cierre); dejarDeEscuchar();
      remove(nodo).catch(() => {});
      if (err) reject(err); else resolve(respuesta);
    }
    set(nodo, { accion, datos: datos || {}, creada: Date.now() }).then(() => {
      dejarDeEscuchar = onValue(ref(db, `marketingSolicitudes/${u.uid}/${nodo.key}/respuesta`), snap => {
        const r = snap.val();
        if (!r) return;
        if (r.ok) fin(null, r.datos || {}); else fin(new Error(r.mensaje || 'No se pudo completar.'));
      }, err => fin(err));
      if (cerrado) dejarDeEscuchar();
    }).catch(() => fin(new Error('No se pudo enviar el pedido. Recarga la página e intenta de nuevo.')));
  });
}

// La pregunta en curso sobrevive a cambiar de pestaña: al volver se sigue mostrando.
let enCurso = null;

const burbuja = (texto, mia) => `<div class="mkt-fila${mia ? ' mkt-fila--mia' : ''}"><p class="mkt-burbuja">${escaparHtml(texto)}</p></div>`;
const limpiar = (t) => String(t || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');

export function conectarMarketing(cont) {
  const el = (n) => cont.querySelector(`[data-mkt="${n}"]`);
  const mensajes = el('mensajes'), entrada = el('pregunta'), entradaInicio = el('pregunta-inicio');
  const uid = auth.currentUser && auth.currentUser.uid;
  let guardados = [];

  const bajar = () => { mensajes.scrollTop = mensajes.scrollHeight; };
  const mostrarChat = (si) => {
    el('chat').classList.toggle('hidden', !si);
    el('inicio').classList.toggle('hidden', si);
    if (si) { bajar(); entrada.focus(); }
  };
  function pintar(error) {
    mensajes.innerHTML = guardados.map(m => burbuja(m.rol === 'usuario' ? m.texto : limpiar(m.texto), m.rol === 'usuario')).join('')
      + (enCurso ? burbuja(enCurso.mensaje, true) + burbuja('Revisando tu cuenta de Meta…', false) : '')
      + (error ? burbuja(error, false) : '');
    el('ver').classList.toggle('hidden', !guardados.length && !enCurso);
    entrada.disabled = !!enCurso;
    el('enviar').disabled = !!enCurso;
    bajar();
  }

  async function cargar() {
    if (!uid) return;
    try {
      const snap = await get(ref(db, `marketingHistorial/${uid}`));
      guardados = Object.values(snap.val() || {}).sort((a, b) => a.createdAt - b.createdAt).slice(-60);
    } catch (err) { console.error('No se pudo leer la conversación:', err); }
    pintar();
  }

  async function esperar() {
    const actual = enCurso;
    try {
      await actual.promesa;
      if (enCurso === actual) enCurso = null;
      await cargar();
    } catch (err) {
      if (enCurso === actual) enCurso = null;
      pintar(err.message);
      if (!entrada.value) entrada.value = actual.mensaje;
    }
  }

  function preguntar(texto) {
    const mensaje = String(texto || '').trim();
    if (!mensaje || enCurso) return;
    entrada.value = ''; entradaInicio.value = '';
    enCurso = { mensaje, promesa: pedir('preguntar', { mensaje }) };
    mostrarChat(true);
    pintar();
    esperar();
  }

  el('form-inicio').addEventListener('submit', (ev) => { ev.preventDefault(); preguntar(entradaInicio.value); });
  el('enviar').addEventListener('click', () => preguntar(entrada.value));
  [entrada, entradaInicio].forEach((caja) => caja.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    preguntar(caja.value);
  }));
  cont.querySelectorAll('[data-pregunta]').forEach(b => b.addEventListener('click', () => preguntar(b.dataset.pregunta)));
  el('ver').addEventListener('click', () => mostrarChat(true));
  el('volver').addEventListener('click', () => mostrarChat(false));
  el('borrar').addEventListener('click', async () => {
    if (enCurso || !confirm('¿Borrar toda la conversación con el Asistente de Tráfico? No se puede recuperar.')) return;
    try {
      await pedir('borrar', {}, 60000);
      guardados = [];
      pintar();
      mostrarChat(false);
    } catch (err) { alert(err.message); }
  });

  cargar();
  if (enCurso) { mostrarChat(true); pintar(); esperar(); }

  pedir('estado', {}, 60000).then(r => {
    const c = r.cuenta;
    el('estado').textContent = r.conectada ? `🟢 Conectado a ${c.nombre} · ${c.moneda}` : `🔴 Sin conexión: ${r.motivo}`;
  }).catch(err => { el('estado').textContent = `🔴 Sin conexión: ${err.message}`; });
}
