/* ============================================================
   test-ingreso.js — Página pública /test (test.html), sin inicio de sesión.
   Saboteadores Internos y Bloqueos de Venta (mismas preguntas del Test Brújula, test.js:
   si cambian allá, cambiarlas acá y en las funciones).
   Al pedir el resultado crea testIngreso/solicitudes/{id}; la función testIngresoSolicitud
   deja a la persona en la lista «Test de Ingreso» y escribe testIngreso/resultados/{id}.
   ============================================================ */
import { app } from './firebase-config.js';
import { getDatabase, ref, set, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const INVITACION = 'https://www.uneqacademy.com/sesionesenvivo';
const GUARDADO = 'uneq-test-ingreso';
const ESPERA_MAXIMA_MS = 150000;
// Anota la conexión (para permitir el test una sola vez); la base de datos no entrega la IP.
const AVISO_CONEXION = 'https://us-central1-onboarding-uneq.cloudfunctions.net/previewHito?testIngreso=';

const SECCIONES = [
  {
    titulo: 'Saboteadores Internos',
    nota: 'De 0 a 10, ¿qué tanto sientes que cada uno frena tus decisiones o acciones en tu negocio HOY?',
    preguntas: [
      ['sab_perfeccionista', 'Perfeccionista', 'El PERFECCIONISTA — miedo a fallar, retocar sin fin, no lanzar'],
      ['sab_procrastinador', 'Procrastinador', 'El PROCRASTINADOR — evadir lo importante, dejar para después'],
      ['sab_comparador', 'Comparador', 'El COMPARADOR — sentirse menos al ver a otros, "todos lo hacen mejor"'],
      ['sab_disperso', 'Disperso', 'El DISPERSO — "objeto brillante", saltar de idea en idea sin enfocar ni terminar'],
      ['sab_controlador', 'Controlador', 'El CONTROLADOR — necesidad de hacerlo todo tú, no delegar, no confiar'],
      ['sab_victima', 'Víctima', 'El VÍCTIMA — todo lo malo que me pasa es culpa de otros, no me hago responsable']
    ]
  },
  {
    titulo: 'Bloqueos de Venta',
    nota: 'De 0 a 10, ¿qué tanto sientes que cada uno frena tu expansión y crecimiento HOY?',
    preguntas: [
      ['bv_rogar', 'Miedo a "rogar"', 'No quiero rogar, parecer vende humo o insistente'],
      ['bv_dinero', 'Culpa por el dinero', 'Siento que les quito parte de su dinero importante para otras cosas al comprarme'],
      ['bv_expectativas', 'Miedo a no cumplir', 'Me da miedo no poder cumplir expectativas o entregar lo prometido'],
      ['bv_perseguir', 'Rechazo a "perseguir"', 'No quiero ni me gusta perseguir o convencer a las personas'],
      ['bv_aburrir', 'Miedo a aburrir', 'Mis clientes se aburrirán de mí si vendo todos los días']
    ]
  }
];

const db = getDatabase(app);
const raiz = document.getElementById('ti-app');

const estado = {
  paso: 0, // 0 bienvenida · 1 y 2 preguntas · 3 datos · 4 resultado
  respuestas: Object.fromEntries(SECCIONES.flatMap((s) => s.preguntas.map(([id]) => [id, 5]))),
  nombre: '', correo: '', id: '',
  analisis: null, error: '', usado: false, tarde: false
};
let dejarDeEscuchar = null;
let relojEspera = 0;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const color = (v) => (v <= 3 ? '#22c55e' : v <= 6 ? '#f5a524' : '#ff4d6d');
const primerNombre = () => estado.nombre.trim().split(/\s+/)[0] || '';

function idNuevo() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function guardar() {
  try {
    const { id, nombre, respuestas } = estado;
    localStorage.setItem(GUARDADO, JSON.stringify({ id, nombre, respuestas }));
  } catch { /* sin almacenamiento: solo se pierde al recargar */ }
}

function barras(seccion) {
  const mayor = Math.max(...seccion.preguntas.map(([id]) => estado.respuestas[id]));
  return seccion.preguntas.map(([id, corto]) => {
    const v = estado.respuestas[id];
    return `<div class="ti-barra${v === mayor && v > 0 ? ' ti-barra--top' : ''}">
      <span>${esc(corto)}</span>
      <span class="ti-barra__pista"><span style="display:block;width:${v * 10}%;background:${color(v)}"></span></span>
      <span class="ti-barra__valor">${v}</span>
    </div>`;
  }).join('');
}

function graficos() {
  return SECCIONES.map((s) => `<section class="ti-tarjeta" data-bloque>
    <h2>${s.titulo}</h2>
    <p class="ti-suave">0 = no me afecta · 10 = me bloquea constantemente</p>
    ${barras(s)}
  </section>`).join('');
}

/* ---------- Pantallas ---------- */
function bienvenida() {
  return `<section class="ti-tarjeta ti-centro">
    <div class="ti-sup">Test gratuito · 2 minutos</div>
    <h1>¿Qué te está frenando para vender?</h1>
    <p class="ti-suave">Descubre tus <strong>Saboteadores Internos</strong> y tus <strong>Bloqueos de Venta</strong>, mira tu gráfico y descarga tu análisis 2E personalizado.</p>
    <button class="ti-boton" data-accion="seguir">Comenzar el test</button>
  </section>`;
}

function preguntas() {
  const s = SECCIONES[estado.paso - 1];
  return `<div class="ti-avance"><span style="width:${estado.paso * 33}%"></span></div>
  <section class="ti-tarjeta">
    <h2>${s.titulo}</h2>
    <p class="ti-suave">${s.nota}</p>
    ${s.preguntas.map(([id, , texto]) => `<div class="ti-pregunta">
      <label for="${id}">${esc(texto)}</label>
      <div class="ti-deslizador">
        <input type="range" id="${id}" min="0" max="10" step="1" value="${estado.respuestas[id]}">
        <output for="${id}">${estado.respuestas[id]}</output>
      </div>
      <div class="ti-anclas"><span>No me afecta en absoluto</span><span>Me bloquea constantemente</span></div>
    </div>`).join('')}
  </section>
  <div class="ti-acciones">
    <button class="ti-boton ti-boton--linea" data-accion="volver">← Anterior</button>
    <button class="ti-boton" data-accion="seguir">Siguiente →</button>
  </div>`;
}

function datos() {
  return `<div class="ti-avance"><span style="width:100%"></span></div>
  <form class="ti-tarjeta ti-centro" id="ti-datos" novalidate>
    <h2>Tu resultado está listo</h2>
    <p class="ti-suave">Déjanos tus datos para verlo y recibir tu análisis 2E.</p>
    <label class="ti-campo">Nombre
      <input name="nombre" autocomplete="name" maxlength="80" required value="${esc(estado.nombre)}">
    </label>
    <label class="ti-campo">Correo
      <input name="correo" type="email" autocomplete="email" inputmode="email" maxlength="200" required value="${esc(estado.correo)}">
    </label>
    <label class="ti-casilla"><input type="checkbox" name="acepta" required>
      <span>Acepto que UNEQ guarde mis datos y mi conexión (el test se hace una sola vez) y me envíe correos con contenido e invitaciones. Puedo darme de baja cuando quiera.</span>
    </label>
    <p class="ti-error" id="ti-error" role="alert"></p>
    <button class="ti-boton" type="submit">Ver mi resultado</button>
    <p style="margin:12px 0 0"><button class="ti-boton ti-boton--linea" type="button" data-accion="volver">← Anterior</button></p>
  </form>`;
}

function resultado() {
  return `<div class="ti-centro">
    <h1>${esc(primerNombre())}, este es tu resultado</h1>
    <p class="ti-suave">Mientras más alta la barra, más te está frenando hoy.</p>
  </div>
  ${graficos()}
  <section class="ti-tarjeta ti-centro" id="ti-analisis">${bloqueAnalisis()}</section>
  <section class="ti-tarjeta ti-invitacion">
    <div class="ti-sup">El siguiente paso</div>
    <h2>Ya los viste. Ahora aprende a destrabarlos.</h2>
    <p>Te invitamos a nuestro próximo entrenamiento en vivo, para trabajar lo que hoy te está frenando.</p>
    <a class="ti-boton" href="${INVITACION}" target="_blank" rel="noopener">Quiero registrarme</a>
  </section>`;
}

function bloqueAnalisis() {
  if (estado.usado) return `<h2>Tu análisis 2E</h2><p class="ti-suave">${esc(estado.error)}</p>`;
  if (estado.error) {
    return `<h2>Tu análisis 2E</h2><p class="ti-error" role="alert">${esc(estado.error)}</p>
      <button class="ti-boton" data-accion="reintentar">Intentar de nuevo</button>`;
  }
  const listo = !!estado.analisis;
  return `<h2>Tu análisis 2E</h2>
    <p class="ti-suave">${listo ? 'Ya está listo. Descárgalo y léelo con calma.' : 'La IA lo está escribiendo para ti. Suele tardar menos de un minuto: no cierres esta página.'}</p>
    <button class="ti-boton" data-accion="descargar" ${listo ? '' : 'disabled'}>
      ${listo ? '⬇ Descarga aquí tu análisis 2E' : '<span class="ti-girando"></span>Preparando tu análisis…'}
    </button>`;
}

function pintar() {
  raiz.innerHTML = estado.paso === 0 ? bienvenida() : estado.paso <= 2 ? preguntas() : estado.paso === 3 ? datos() : resultado();
  window.scrollTo(0, 0);
}

function pintarAnalisis() {
  const caja = document.getElementById('ti-analisis');
  if (caja) caja.innerHTML = bloqueAnalisis();
}

/* ---------- Envío y espera del análisis ---------- */
function escuchar() {
  dejarDeEscuchar?.();
  clearTimeout(relojEspera);
  const fallar = (texto) => { Object.assign(estado, { error: texto, tarde: true }); pintarAnalisis(); };
  relojEspera = setTimeout(() => fallar('Está tardando más de lo normal. Inténtalo de nuevo.'), ESPERA_MAXIMA_MS);
  dejarDeEscuchar = onValue(ref(db, `testIngreso/resultados/${estado.id}`), (snap) => {
    const r = snap.val();
    if (!r) return;
    clearTimeout(relojEspera);
    estado.error = r.estado === 'listo' ? '' : (r.error || 'No pudimos generar tu análisis.');
    estado.usado = r.estado === 'usado';
    estado.tarde = false;
    estado.analisis = r.estado === 'listo' ? r.datos : null;
    pintarAnalisis();
  }, () => fallar('No pudimos conectar. Revisa tu internet e inténtalo de nuevo.'));
}

async function pedirAnalisis() {
  const id = idNuevo();
  await Promise.race([
    fetch(AVISO_CONEXION + id, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}),
    new Promise((ok) => setTimeout(ok, 12000))
  ]);
  const envio = set(ref(db, `testIngreso/solicitudes/${id}`), {
    nombre: estado.nombre, correo: estado.correo, acepta: true,
    respuestas: estado.respuestas, creadoEn: serverTimestamp()
  });
  // Sin conexión, set() no responde: se avisa en vez de dejar el botón pensando.
  await Promise.race([envio, new Promise((_, no) => setTimeout(() => no(new Error('sin conexión')), 20000))]);
  Object.assign(estado, { id, analisis: null, error: '', usado: false, tarde: false });
  guardar();
}

async function enviarDatos(form) {
  const aviso = form.querySelector('#ti-error');
  const boton = form.querySelector('[type="submit"]');
  estado.nombre = form.nombre.value.trim();
  estado.correo = form.correo.value.trim().toLowerCase();
  aviso.textContent = !estado.nombre ? 'Escribe tu nombre.'
    : !/^[^\s@#$[\]/,<>]+@[^\s@#$[\]/,<>]+\.[^\s@#$[\]/,<>]+$/.test(estado.correo) ? 'Revisa tu correo.'
      : !form.acepta.checked ? 'Marca la casilla para continuar.' : '';
  if (aviso.textContent) return;
  boton.disabled = true;
  boton.textContent = 'Un momento…';
  try {
    await pedirAnalisis();
  } catch (err) {
    console.error(err);
    aviso.textContent = 'No pudimos enviar tus respuestas. Revisa tu internet e inténtalo de nuevo.';
    boton.disabled = false;
    boton.textContent = 'Ver mi resultado';
    return;
  }
  estado.paso = 4;
  pintar();
  escuchar();
}

/* ---------- PDF ---------- */
const parrafos = (t) => String(t || '').split(/\n\s*\n/).filter((p) => p.trim()).map((p) => `<p>${esc(p.trim())}</p>`).join('');
const lista = (items) => `<ul>${(Array.isArray(items) ? items : []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

function informe() {
  const d = estado.analisis;
  const s = d.saboteador || {};
  const b = d.bloqueos || {};
  const caja = document.createElement('div');
  caja.className = 'ti-informe';
  caja.innerHTML = `
    <section class="ti-tarjeta" data-bloque>
      <div class="ti-sup">Análisis 2E · Saboteadores y Bloqueos de Venta</div>
      <h1>${esc(estado.nombre)}</h1>
      <p>${esc(d.saludo)}</p>
    </section>
    ${graficos()}
    <section class="ti-tarjeta" data-bloque>
      <div class="ti-sup">Tu principal saboteador: ${esc(s.principal)}</div>
      <h2>${esc(s.titulo)}</h2>
      ${parrafos(s.texto)}
      <h3>Cómo se nota en tu día a día</h3>${lista(s.senales)}
      <h3>El costo de no gestionarlo</h3><p>${esc(s.costo)}</p>
    </section>
    <section class="ti-tarjeta" data-bloque>
      <div class="ti-sup">Tu mayor bloqueo de venta: ${esc(b.principal)}</div>
      <h2>${esc(b.titulo)}</h2>
      ${parrafos(b.texto)}
      <h3>Creencias que hoy pesan</h3>${lista(b.creencias)}
      <h3>La conexión</h3><p>${esc(b.conexion)}</p>
    </section>
    <section class="ti-tarjeta" data-bloque>
      <div class="ti-sup">Lo que puedes empezar hoy</div>
      ${(d.pasos || []).map((p, i) => `<div class="ti-paso"><h3>${i + 1}. ${esc(p.titulo)}</h3><p>${esc(p.detalle)}</p></div>`).join('')}
    </section>
    <section class="ti-tarjeta ti-invitacion" data-bloque data-enlace>
      <h2>${esc(d.mensajeFinal)}</h2>
      <p>Regístrate en nuestro próximo entrenamiento:</p>
      <p><strong>${esc(INVITACION.replace('https://', ''))}</strong></p>
    </section>`;
  return caja;
}

async function descargarPdf() {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('https://esm.sh/html2canvas@1.4.1'),
    import('https://esm.sh/jspdf@4.2.1')
  ]);
  const caja = informe();
  document.body.appendChild(caja);
  try {
    await document.fonts.ready;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const margen = 10;
    const ancho = 210 - margen * 2;
    const altoUtil = 297 - margen * 2;
    const fondo = () => { doc.setFillColor(7, 9, 20); doc.rect(0, 0, 210, 297, 'F'); };
    fondo();
    let y = margen;
    // Cada tarjeta va entera en una página (si una fuera más alta que la hoja, se achica).
    for (const bloque of caja.querySelectorAll('[data-bloque]')) {
      const lienzo = await html2canvas(bloque, { backgroundColor: '#070914', scale: 2 });
      let w = ancho;
      let h = (lienzo.height * w) / lienzo.width;
      if (h > altoUtil) { w *= altoUtil / h; h = altoUtil; }
      if (y + h > 297 - margen) { doc.addPage(); fondo(); y = margen; }
      const x = (210 - w) / 2;
      doc.addImage(lienzo.toDataURL('image/jpeg', 0.92), 'JPEG', x, y, w, h);
      if (bloque.hasAttribute('data-enlace')) doc.link(x, y, w, h, { url: INVITACION });
      y += h + 5;
    }
    doc.save(`analisis-2e-${primerNombre().normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'uneq'}.pdf`);
  } finally {
    caja.remove();
  }
}

/* ---------- Eventos ---------- */
raiz.addEventListener('input', (ev) => {
  if (ev.target.type !== 'range') return;
  estado.respuestas[ev.target.id] = Number(ev.target.value);
  ev.target.nextElementSibling.value = ev.target.value;
});

raiz.addEventListener('submit', (ev) => {
  ev.preventDefault();
  enviarDatos(ev.target);
});

raiz.addEventListener('click', async (ev) => {
  const boton = ev.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;
  if (accion === 'seguir') { estado.paso += 1; pintar(); }
  if (accion === 'volver') { estado.paso -= 1; pintar(); }
  if (accion === 'reintentar') {
    // Si solo está tardando, se sigue esperando el mismo pedido (no se gasta otro).
    if (estado.tarde) {
      Object.assign(estado, { error: '', tarde: false });
      pintarAnalisis();
      escuchar();
      return;
    }
    // Tras recargar la página no se conserva el correo: se vuelven a pedir los datos.
    if (!estado.correo) { estado.paso = 3; pintar(); return; }
    boton.disabled = true;
    try {
      await pedirAnalisis();
      pintarAnalisis();
      escuchar();
    } catch (err) {
      console.error(err);
      boton.disabled = false;
    }
  }
  if (accion === 'descargar') {
    boton.disabled = true;
    boton.textContent = 'Creando tu PDF…';
    try {
      await descargarPdf();
    } catch (err) {
      console.error(err);
      alert('No se pudo crear el PDF. Inténtalo de nuevo.');
    }
    pintarAnalisis();
  }
});

// Quien ya hizo el test en este equipo vuelve a ver su resultado (no se genera otro).
try {
  const previo = JSON.parse(localStorage.getItem(GUARDADO));
  if (previo?.id) {
    Object.assign(estado, { id: previo.id, nombre: previo.nombre, paso: 4 });
    Object.assign(estado.respuestas, previo.respuestas);
  }
} catch { /* se empieza de cero */ }
pintar();
if (estado.paso === 4) escuchar();
