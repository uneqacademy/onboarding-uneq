/* ============================================================
   dashboard-director.js
   Dashboard del Director/a (y Sub-directora). El saludo y el chat ampliado también los usan
   los dashboards de Mentor y Copiloto (sus cajas de datos las llenan mentores.js y alumnos.js):
   - Saludo con el nombre de la sesión.
   - Caja de pregunta al Director IA: al enviar (o tocar una pregunta sugerida) la conversación se
     amplía y aparece "Volver al Dashboard". El chat en sí vive en asistente-uneq.js (mismos ids
     asistente-*-director); acá solo se pasa el texto a su caja y se alterna la vista.
   - 4 cajas de datos: cada una elige qué dato mostrar. Por defecto, activos de Open, Begin, Next y
     eXIT. La elección se recuerda por persona en este navegador. Los números los publica alumnos.js
     en window.uneqKpisDirector y avisa con el evento "uneq:kpis-director".
   La Sub-directora no ve los datos de dinero (Por cobrar / Atrasado).
   ============================================================ */

const CLAVE_GUARDADO = 'uneq.dashDirector.kpis.v1';
const POR_DEFECTO = ['open', 'begin', 'next', 'exit'];

const ICONOS = {
  alumnos: '<path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 10 11zM20 19v-1.2a3 3 0 0 0-2.2-2.9M15.8 4.8a3.2 3.2 0 0 1 0 6.1" />',
  firma: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5M9 13h6M9 17h4" />',
  dinero: '<path d="M12 3v18M16.5 7.5C16 6.2 14.3 5.5 12 5.5c-2.5 0-4 1-4 2.6 0 3.6 8.5 1.8 8.5 5.8 0 1.7-1.7 2.8-4.5 2.8-2.4 0-4.2-.8-4.7-2.3" />',
  alerta: '<path d="M12 8v5M12 16.5v.01M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />'
};

// pleno: solo Director/a pleno (dinero). tono: color de la caja.
const METRICAS = [
  { id: 'activos', etiqueta: 'Alumnos activos', icono: 'alumnos', pie: 'con acceso vigente' },
  { id: 'total', etiqueta: 'Alumnos totales (histórico)', icono: 'alumnos', pie: 'proyectos registrados' },
  { id: 'open', etiqueta: 'Activos · Open', icono: 'alumnos', programa: true },
  { id: 'begin', etiqueta: 'Activos · Begin', icono: 'alumnos', programa: true },
  { id: 'next', etiqueta: 'Activos · Next', icono: 'alumnos', programa: true },
  { id: 'exit', etiqueta: 'Activos · eXIT', icono: 'alumnos', programa: true },
  { id: 'pendFirma', etiqueta: 'Pendientes de firma', icono: 'firma', tono: 'warning', pie: 'acuerdos por firmar o revisar' },
  { id: 'porCobrar', etiqueta: 'Por cobrar', icono: 'dinero', pleno: true, texto: true, pie: 'saldo pendiente total' },
  { id: 'atrasado', etiqueta: 'Atrasado', icono: 'alerta', tono: 'danger', pleno: true, texto: true, pie: 'cuotas impagas' }
];

function escaparHtml(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function esSubdirectora() { return document.body.classList.contains('es-subdirectora'); }

function metricasPermitidas() { return METRICAS.filter(m => !(m.pleno && esSubdirectora())); }

function leerGuardado(clave) {
  try {
    const arr = JSON.parse(localStorage.getItem(clave) || 'null');
    if (Array.isArray(arr) && arr.length === 4) return arr;
  } catch (_) { /* sin almacenamiento: se usa lo de siempre */ }
  return null;
}

function guardar(clave, elegidas) {
  try { localStorage.setItem(clave, JSON.stringify(elegidas)); } catch (_) { /* no es grave */ }
}

function elegidasValidas(clave) {
  const ids = new Set(metricasPermitidas().map(m => m.id));
  const guardadas = leerGuardado(clave);
  const base = (guardadas && guardadas.every(id => ids.has(id))) ? guardadas : POR_DEFECTO;
  return base.slice();
}

function datos() { return window.uneqKpisDirector || null; }

function valorDe(m, d) {
  if (!d) return { texto: '—', largo: false };
  const v = d[m.id];
  if (v === undefined || v === null || v === '') return { texto: '—', largo: false };
  const texto = String(v);
  return { texto, largo: m.texto === true || texto.length > 9 };
}

function pieDe(m, d) {
  if (!d) return '';
  if (m.programa) {
    const total = Number(d.activos) || 0;
    const n = Number(d[m.id]) || 0;
    return total > 0 ? `${Math.round((n / total) * 100)}% de los activos` : 'sin alumnos activos';
  }
  return m.pie || '';
}

function pintarCajas() {
  pintarCajasKpi(document.getElementById('dash-kpis'), datos(), CLAVE_GUARDADO);
}

// Las usa también el Dashboard del Director General (dashboard-general.js), con su propia elección guardada.
export function pintarCajasKpi(cont, d, clave) {
  if (!cont) return;
  const elegidas = elegidasValidas(clave);
  const permitidas = metricasPermitidas();

  cont.innerHTML = elegidas.map((id, i) => {
    const m = METRICAS.find(x => x.id === id) || METRICAS[0];
    const val = valorDe(m, d);
    const opciones = permitidas.map(o => `<option value="${o.id}"${o.id === m.id ? ' selected' : ''}>${escaparHtml(o.etiqueta)}</option>`).join('');
    return `<div class="dash-kpi${m.tono ? ` dash-kpi--${m.tono}` : ''}" data-pos="${i}">
      <label class="dash-kpi__selector"><select aria-label="Dato que muestra esta caja">${opciones}</select></label>
      <div class="dash-kpi__fila">
        <div class="dash-kpi__valor${val.largo ? ' dash-kpi__valor--largo' : ''}">${escaparHtml(val.texto)}</div>
        <span class="dash-kpi__icono"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[m.icono] || ICONOS.alumnos}</svg></span>
      </div>
      <div class="dash-kpi__pie">${escaparHtml(pieDe(m, d))}</div>
    </div>`;
  }).join('');

  cont.querySelectorAll('select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const pos = Number(sel.closest('.dash-kpi').dataset.pos);
      const nuevas = elegidasValidas(clave);
      nuevas[pos] = sel.value;
      guardar(clave, nuevas);
      pintarCajasKpi(cont, d, clave);
    });
  });
}

/* ---------- Saludo ---------- */
function actualizarSaludo() {
  const fuente = document.querySelector('#sidebar-user-info strong');
  if (!fuente) return;
  const primero = (fuente.textContent || '').trim().split(/\s+/)[0];
  if (!primero || primero === '—') return;
  ['', '-mentor', '-coach'].forEach((p) => {
    const el = document.getElementById(`dash-saludo-nombre${p}`);
    if (el) el.textContent = primero;
  });
}

/* ---------- Chat ampliado ---------- */
// El mismo inicio + chat ampliado sirve para Director, Mentor y Copiloto (los ids del Director van sin sufijo).
function iniciarChat(rol) {
  const p = rol === 'director' ? '' : `-${rol}`;
  const inicio = document.getElementById(`dash-inicio${p}`);
  const chat = document.getElementById(`dash-chat${p}`);
  const heroForm = document.getElementById(`dash-hero-form${p}`);
  const heroInput = document.getElementById(`dash-hero-input${p}`);
  const chatInput = document.getElementById(`asistente-chat-input-${rol}`);
  const chatEnviar = document.getElementById(`asistente-chat-enviar-${rol}`);
  const mensajes = document.getElementById(`asistente-chat-mensajes-${rol}`);
  const verConv = document.getElementById(`dash-ver-conversacion${p}`);
  if (!inicio || !chat || !heroForm || !chatInput || !chatEnviar) return;

  let hayHistorial = false;
  let fondoBloqueado = false; // solo quien bloqueó el desplazamiento de fondo lo libera
  const esMovil = () => window.matchMedia('(max-width: 900px)').matches;

  // La caja de escribir crece con el texto pero con un tope de alto (después se desplaza por dentro).
  function ajustarCaja() {
    const alFinal = !mensajes || (mensajes.scrollHeight - mensajes.scrollTop - mensajes.clientHeight) < 60;
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
    if (alFinal && mensajes) mensajes.scrollTop = mensajes.scrollHeight; // lo último sigue a la vista al crecer la caja
  }
  chatInput.addEventListener('input', ajustarCaja);
  chatEnviar.addEventListener('click', () => setTimeout(ajustarCaja, 0));

  // Siempre se ve lo último escrito: al abrir y al llegar mensajes, la lista baja al final.
  function irAlFinal() {
    if (!mensajes) return;
    const bajar = () => { mensajes.scrollTop = mensajes.scrollHeight; };
    bajar();
    requestAnimationFrame(() => { bajar(); requestAnimationFrame(bajar); });
    setTimeout(bajar, 150);
  }

  // En el celular el chat ocupa toda la pantalla visible (aunque esté el teclado) y la página de fondo no se mueve,
  // así "Volver al Dashboard" y la caja de escribir quedan siempre a la vista.
  function ajustarVisor() {
    const abierto = !chat.classList.contains('hidden');
    if (abierto && esMovil()) {
      const vv = window.visualViewport;
      chat.style.top = (vv ? vv.offsetTop : 0) + 'px';
      chat.style.height = (vv ? vv.height : window.innerHeight) + 'px';
      document.body.style.overflow = 'hidden';
      fondoBloqueado = true;
    } else {
      chat.style.top = '';
      chat.style.height = '';
      if (fondoBloqueado) { document.body.style.overflow = ''; fondoBloqueado = false; }
    }
  }
  window.visualViewport?.addEventListener('resize', () => { ajustarVisor(); if (!chat.classList.contains('hidden')) irAlFinal(); });
  window.visualViewport?.addEventListener('scroll', ajustarVisor);
  window.addEventListener('resize', ajustarVisor);

  function mostrarChat() {
    inicio.classList.add('hidden');
    chat.classList.remove('hidden');
    ajustarVisor();
    ajustarCaja();
    irAlFinal();
    if (!esMovil()) setTimeout(() => chatInput.focus(), 50);
  }
  function mostrarInicio() {
    chat.classList.add('hidden');
    inicio.classList.remove('hidden');
    ajustarVisor();
    window.scrollTo(0, 0);
    pintarCajas();
  }
  function preguntar(texto) {
    const t = String(texto || '').trim();
    if (!t) return;
    mostrarChat();
    chatInput.value = t;
    chatEnviar.click();
  }

  heroForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = heroInput.value;
    heroInput.value = '';
    heroInput.style.height = '';
    preguntar(t);
  });
  document.getElementById(`dash-chips${p}`)?.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.dash-chip');
    if (chip) preguntar(chip.dataset.pregunta);
  });
  document.getElementById(`dash-volver${p}`)?.addEventListener('click', mostrarInicio);
  verConv?.addEventListener('click', mostrarChat);

  // asistente-uneq.js avisa cuántos mensajes hay guardados.
  window.addEventListener('uneq:asistente-historial', (ev) => {
    if (!ev.detail || ev.detail.sufijo !== rol) return;
    hayHistorial = ev.detail.cantidad > 0;
    if (!chat.classList.contains('hidden')) irAlFinal();
    verConv?.classList.toggle('hidden', !hayHistorial || !chat.classList.contains('hidden'));
    // Si borró toda la conversación estando en el chat, vuelve al inicio.
    if (!hayHistorial && !chat.classList.contains('hidden') && !chatEnviar.disabled) mostrarInicio();
  });

  // Al volver al inicio, el enlace "Ver mi conversación anterior" reaparece si hay historial.
  new MutationObserver(() => {
    verConv?.classList.toggle('hidden', !hayHistorial || !chat.classList.contains('hidden'));
  }).observe(chat, { attributes: true, attributeFilter: ['class'] });

  // Salir del Dashboard y volver siempre deja el inicio a la vista.
  window.addEventListener('uneq:rol-aplicado', () => { if (!chat.classList.contains('hidden')) mostrarInicio(); });
}

/* ---------- Arranque ---------- */
window.addEventListener('uneq:kpis-director', pintarCajas);
window.addEventListener('uneq:rol-aplicado', () => { pintarCajas(); actualizarSaludo(); });

const infoSesion = document.getElementById('sidebar-user-info');
if (infoSesion) new MutationObserver(actualizarSaludo).observe(infoSesion, { childList: true, subtree: true, characterData: true });

['director', 'mentor', 'coach'].forEach(iniciarChat);

// Cajas que abren otra sección: también con el teclado.
document.querySelectorAll('.dash-kpi--acceso').forEach((caja) => {
  caja.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    caja.click();
  });
});
pintarCajas();
actualizarSaludo();
