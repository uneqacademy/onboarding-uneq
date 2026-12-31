/* ============================================================
   instagram-calendario.js — pestaña «Calendario» del Laboratorio IA: las publicaciones programadas en Instagram
   ============================================================
   Vistas: Año, Mes, Semana y Día. Cada día muestra un cuadrito por publicación; al tocarla se abre y desde ahí se edita,
   se reprograma, se elimina, se publica ahora o se reintenta. Las publicaciones viven en instagramProgramadas/{uid}
   (solo lectura para la persona; los cambios los hace el servidor con las acciones programada*). Todo en hora de Chile.
   Por ahora solo para el Alumno Demo (se abrirá a los alumnos cuando esté probado). */

import { auth, db, storage } from './firebase-config.js';
import { ref, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml as esc } from './util-html.js';
import { getCurrentRole, esModoDemo } from './main.js';
import { tieneBaulYBio } from './demo.js';
import { llamarInstagram } from './instagram-api.js';
import { montarBaul } from './baul-historias.js';
import { enCuentaCompartida } from './instagram-carrusel.js';
import {
  MESES, DIAS_CORTOS, partesChile, claveDeMs, claveDia, sumarDias, sumarMeses, hoyChile, mismoDia,
  semanasDelMes, inicioSemana, horaCorta, fechaLarga, tituloDia, aInputLocal, deInputLocal
} from './zona-chile.js';

const ESTADOS = {
  programada: { texto: 'Programada', clase: 'prog' },
  publicando: { texto: 'Publicando…', clase: 'pub' },
  publicada: { texto: 'Publicada', clase: 'ok' },
  fallida: { texto: 'No se pudo publicar', clase: 'mal' }
};
const MAX_POR_CELDA = 3;
const nombreDe = (i) => i.titulo || (i.tipo === 'reel' ? 'Reel' : Number(i.laminas) === 1 ? 'Imagen' : 'Carrusel');

let pestana = 'crear';           // 'crear' | 'baul' | 'calendario'
let vista = 'mes';               // 'anio' | 'mes' | 'semana' | 'dia'
let foco = hoyChile();           // día de referencia de la vista
let items = [];                  // [{ id, estado, para, titulo, caption, laminas, permalink, error, ... }]
let escuchando = null;           // función para dejar de escuchar la base
let uidEscuchado = '';
let detalleAbierto = null;       // { fondo, id, pintar, ocupado, firma }: el detalle que está abierto, para refrescarlo si el servidor lo cambia
const firmaDe = (i) => JSON.stringify([i && i.estado, i && i.para, i && i.caption, i && i.error, i && i.permalink]);

const raizPestanas = () => document.getElementById('lab-tabs');
const raizCalendario = () => document.getElementById('lab-calendario');
// Pestañas: Alumno Demo y alumnos de OPEN. El Calendario (publicar en Instagram) sigue siendo solo del Demo.
const puedeVerlo = () => !!auth.currentUser && getCurrentRole() === 'alumno' && tieneBaulYBio() && !enCuentaCompartida();

/* ---------- Pestañas ---------- */

export function ocultarPestanasLab() {
  const t = raizPestanas(), c = raizCalendario();
  if (t) { t.classList.add('hidden'); t.innerHTML = ''; }
  if (c) { c.classList.add('hidden'); c.innerHTML = ''; }
  const baul = document.getElementById('lab-baul'); if (baul) { baul.classList.add('hidden'); baul.innerHTML = ''; }
  const contenido = document.getElementById('lab-contenido'); if (contenido) contenido.classList.remove('hidden');
  const ig = document.getElementById('lab-instagram'); if (ig && ig.innerHTML.trim()) ig.classList.remove('hidden');
  dejarDeEscuchar();
}

export function montarPestanasLab() {
  if (!puedeVerlo()) { ocultarPestanasLab(); return; }
  pestana = 'crear';
  pintarPestanas();
  mostrarPestana();
  if (esModoDemo()) escuchar(); else dejarDeEscuchar();
}

function dejarDeEscuchar() { if (escuchando) { escuchando(); escuchando = null; } uidEscuchado = ''; items = []; }

function escuchar() {
  const u = auth.currentUser;
  if (!u) return;
  if (escuchando && uidEscuchado === u.uid) return;
  dejarDeEscuchar();
  uidEscuchado = u.uid;
  escuchando = onValue(ref(db, `instagramProgramadas/${u.uid}`), snap => {
    const v = snap.val() || {};
    items = Object.entries(v).filter(([, p]) => p && Number(p.para)).map(([id, p]) => ({ id, ...p, para: Number(p.para) })).sort((a, b) => a.para - b.para);
    pintarPestanas();
    if (pestana === 'calendario') pintarCalendario();
    if (detalleAbierto && detalleAbierto.fondo.isConnected && !detalleAbierto.ocupado()) {
      const nuevo = items.find(i => i.id === detalleAbierto.id);
      if (nuevo && firmaDe(nuevo) !== detalleAbierto.firma) { detalleAbierto.firma = firmaDe(nuevo); detalleAbierto.pintar(); }
    }
  }, err => console.error('Instagram: no se pudo leer el calendario:', err));
}

function cuentaFallidas() { return items.filter(i => i.estado === 'fallida').length; }

function pintarPestanas() {
  const t = raizPestanas();
  if (!t) return;
  const fallidas = cuentaFallidas();
  t.classList.remove('hidden');
  t.innerHTML = `
    <div class="lab-tabs" role="tablist">
      <button type="button" class="lab-tab ${pestana === 'crear' ? 'is-activa' : ''}" role="tab" aria-selected="${pestana === 'crear'}" data-pestana="crear">Crear contenidos</button>
      <button type="button" class="lab-tab ${pestana === 'baul' ? 'is-activa' : ''}" role="tab" aria-selected="${pestana === 'baul'}" data-pestana="baul">Baúl de Historias</button>
      ${!esModoDemo() ? '' : `<button type="button" class="lab-tab ${pestana === 'calendario' ? 'is-activa' : ''}" role="tab" aria-selected="${pestana === 'calendario'}" data-pestana="calendario">Calendario${fallidas ? ` <span class="lab-tab__alerta" title="Publicaciones que no se pudieron publicar">${fallidas}</span>` : ''}</button>`}
    </div>`;
  t.querySelectorAll('[data-pestana]').forEach(b => b.addEventListener('click', () => {
    pestana = b.dataset.pestana;
    pintarPestanas();
    mostrarPestana();
  }));
}

function mostrarPestana() {
  const contenido = document.getElementById('lab-contenido'), ig = document.getElementById('lab-instagram'), cal = raizCalendario();
  const enCalendario = pestana === 'calendario';
  if (contenido) contenido.classList.toggle('hidden', pestana !== 'crear');
  if (ig) ig.classList.toggle('hidden', pestana !== 'crear' || !ig.innerHTML.trim());
  const baul = document.getElementById('lab-baul');
  if (baul) {
    baul.classList.toggle('hidden', pestana !== 'baul');
    // Se carga al entrar; si ya está abierto se deja como está (no perder lo que se está escribiendo).
    if (pestana === 'baul' && !baul.innerHTML.trim()) montarBaul(baul);
  }
  if (cal) { cal.classList.toggle('hidden', !enCalendario); if (enCalendario) pintarCalendario(); else cal.innerHTML = ''; }
}

/* ---------- Calendario ---------- */

function porDia() {
  const mapa = new Map();
  items.forEach(i => { const k = claveDeMs(i.para); if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(i); });
  return mapa;
}

function tituloVista() {
  if (vista === 'anio') return String(foco.y);
  if (vista === 'mes') return `${MESES[foco.m - 1]} ${foco.y}`;
  if (vista === 'dia') return tituloDia(foco);
  const a = inicioSemana(foco), b = sumarDias(a, 6);
  return a.m === b.m ? `${a.d} – ${b.d} de ${MESES[a.m - 1]} de ${a.y}` : `${a.d} de ${MESES[a.m - 1]} – ${b.d} de ${MESES[b.m - 1]} de ${b.y}`;
}

function cuadrito(i) {
  const e = ESTADOS[i.estado] || ESTADOS.programada;
  return `<button type="button" class="cal-item cal-item--${e.clase}" data-abrir="${esc(i.id)}" title="${esc(e.texto)}: ${esc(nombreDe(i))}">
    <span class="cal-item__hora">${esc(horaCorta(i.para))}</span><span class="cal-item__t">${esc(nombreDe(i))}</span></button>`;
}

function htmlMes(mapa) {
  const hoy = hoyChile();
  const cab = DIAS_CORTOS.map(n => `<div class="cal-cab">${n}</div>`).join('');
  const celdas = semanasDelMes(foco.y, foco.m).flat().map(dia => {
    const lista = mapa.get(claveDia(dia.y, dia.m, dia.d)) || [];
    const visibles = lista.slice(0, MAX_POR_CELDA).map(cuadrito).join('');
    const mas = lista.length > MAX_POR_CELDA ? `<button type="button" class="cal-mas" data-dia="${claveDia(dia.y, dia.m, dia.d)}">+${lista.length - MAX_POR_CELDA} más</button>` : '';
    return `<div class="cal-celda ${dia.delMes ? '' : 'cal-celda--fuera'} ${mismoDia(dia, hoy) ? 'cal-celda--hoy' : ''}">
      <button type="button" class="cal-celda__num" data-dia="${claveDia(dia.y, dia.m, dia.d)}" aria-label="Ver el día ${dia.d}">${dia.d}</button>${visibles}${mas}</div>`;
  }).join('');
  return `<div class="cal-mes">${cab}${celdas}</div>`;
}

function htmlSemana(mapa) {
  const hoy = hoyChile();
  const ini = inicioSemana(foco);
  return `<div class="cal-semana">${Array.from({ length: 7 }, (_, n) => {
    const dia = sumarDias(ini, n);
    const lista = mapa.get(claveDia(dia.y, dia.m, dia.d)) || [];
    return `<div class="cal-col ${mismoDia(dia, hoy) ? 'cal-col--hoy' : ''}">
      <button type="button" class="cal-col__cab" data-dia="${claveDia(dia.y, dia.m, dia.d)}"><span>${DIAS_CORTOS[n]}</span><strong>${dia.d}</strong></button>
      ${lista.length ? lista.map(cuadrito).join('') : '<p class="cal-vacio">—</p>'}</div>`;
  }).join('')}</div>`;
}

function htmlDia(mapa) {
  const lista = mapa.get(claveDia(foco.y, foco.m, foco.d)) || [];
  if (!lista.length) return '<p class="cal-vacio-grande">No hay publicaciones este día. Programa una desde «Crear contenidos» con «Diseñar y publicar» (carruseles) o «Subir mi video» (Reels).</p>';
  return `<div class="cal-dia">${lista.map(i => {
    const e = ESTADOS[i.estado] || ESTADOS.programada;
    return `<button type="button" class="cal-dia__item cal-item--${e.clase}" data-abrir="${esc(i.id)}">
      <span class="cal-dia__hora">${esc(horaCorta(i.para))}</span>
      <span class="cal-dia__cuerpo"><strong>${esc(nombreDe(i))}</strong><small>${esc(String(i.caption || '').slice(0, 110))}</small></span>
      <span class="cal-estado cal-estado--${e.clase}">${esc(e.texto)}</span></button>`;
  }).join('')}</div>`;
}

function htmlAnio(mapa) {
  const hoy = hoyChile();
  return `<div class="cal-anio">${MESES.map((nombre, mi) => {
    const m = mi + 1;
    const dias = semanasDelMes(foco.y, m).flat().map(dia => {
      if (!dia.delMes) return '<span class="cal-mini__d cal-mini__d--fuera"></span>';
      const k = claveDia(dia.y, dia.m, dia.d);
      const n = (mapa.get(k) || []).length;
      return `<button type="button" class="cal-mini__d ${n ? 'cal-mini__d--con' : ''} ${mismoDia(dia, hoy) ? 'cal-mini__d--hoy' : ''}" data-dia="${k}" title="${n ? `${n} publicación${n === 1 ? '' : 'es'}` : ''}">${dia.d}</button>`;
    }).join('');
    const total = items.filter(i => { const p = partesChile(i.para); return p.y === foco.y && p.m === m; }).length;
    return `<div class="cal-mini"><button type="button" class="cal-mini__titulo" data-mes="${m}">${nombre}${total ? ` <span class="cal-mini__n">${total}</span>` : ''}</button>
      <div class="cal-mini__grilla">${DIAS_CORTOS.map(n => `<span class="cal-mini__s">${n[0]}</span>`).join('')}${dias}</div></div>`;
  }).join('')}</div>`;
}

function pintarCalendario() {
  const cont = raizCalendario();
  if (!cont || pestana !== 'calendario') return;
  const mapa = porDia();
  const fallidas = cuentaFallidas();
  const cuerpo = vista === 'mes' ? htmlMes(mapa) : vista === 'semana' ? htmlSemana(mapa) : vista === 'dia' ? htmlDia(mapa) : htmlAnio(mapa);
  cont.innerHTML = `
    <div class="cal">
      <div class="cal-barra">
        <div class="cal-nav">
          <button type="button" class="btn btn--ghost" data-nav="-1" aria-label="Anterior">‹</button>
          <button type="button" class="btn btn--ghost" data-nav="hoy">Hoy</button>
          <button type="button" class="btn btn--ghost" data-nav="1" aria-label="Siguiente">›</button>
        </div>
        <h3 class="cal-titulo">${esc(tituloVista())}</h3>
        <div class="cal-vistas" role="group" aria-label="Vista">
          ${[['anio', 'Año'], ['mes', 'Mes'], ['semana', 'Semana'], ['dia', 'Día']].map(([k, n]) => `<button type="button" class="cal-vista ${vista === k ? 'is-activa' : ''}" data-vista="${k}">${n}</button>`).join('')}
        </div>
      </div>
      ${fallidas ? `<p class="cal-alerta">⚠️ Tienes ${fallidas} publicación${fallidas === 1 ? '' : 'es'} que no se pudo publicar. Ábrela para ver el motivo y reintentar.</p>` : ''}
      ${items.length ? '' : '<p class="cal-aviso">Aún no tienes publicaciones programadas. Cuando programes un carrusel («Diseñar y publicar») o un Reel («Subir mi video») desde «Crear contenidos», lo verás aquí.</p>'}
      ${cuerpo}
      <div class="cal-leyenda"><span class="cal-estado cal-estado--prog">Programada</span><span class="cal-estado cal-estado--ok">Publicada</span><span class="cal-estado cal-estado--mal">No se pudo publicar</span><span class="text-soft">Hora de Chile</span></div>
    </div>`;
  conectarCalendario(cont);
}

function mover(n) {
  if (vista === 'mes') foco = sumarMeses(foco, n);
  else if (vista === 'semana') foco = sumarDias(foco, 7 * n);
  else if (vista === 'dia') foco = sumarDias(foco, n);
  else foco = sumarMeses(foco, 12 * n);
}

function conectarCalendario(cont) {
  cont.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { if (b.dataset.nav === 'hoy') foco = hoyChile(); else mover(Number(b.dataset.nav)); pintarCalendario(); }));
  cont.querySelectorAll('[data-vista]').forEach(b => b.addEventListener('click', () => { vista = b.dataset.vista; pintarCalendario(); }));
  cont.querySelectorAll('[data-dia]').forEach(b => b.addEventListener('click', () => {
    const [y, m, d] = b.dataset.dia.split('-').map(Number);
    foco = { y, m, d }; vista = 'dia'; pintarCalendario();
  }));
  cont.querySelectorAll('[data-mes]').forEach(b => b.addEventListener('click', () => { foco = { y: foco.y, m: Number(b.dataset.mes), d: 1 }; vista = 'mes'; pintarCalendario(); }));
  cont.querySelectorAll('[data-abrir]').forEach(b => b.addEventListener('click', ev => { ev.stopPropagation(); abrirDetalle(b.dataset.abrir); }));
}

/* ---------- Detalle de una publicación ---------- */

async function abrirDetalle(id) {
  const inicial = items.find(i => i.id === id);
  if (!inicial) return;
  const u = auth.currentUser;
  const fondo = document.createElement('div');
  fondo.className = 'cal-modal';
  document.body.appendChild(fondo);   // fuera del Laboratorio: así queda por encima de todo (luces, menús) y no se confunde con el fondo
  let ocupado = false;
  let editando = false;     // por defecto los datos están fijos; «Editar» los habilita
  let borrador = null;      // lo escrito, para no perderlo si un guardado falla
  const actual = () => items.find(i => i.id === id) || inicial;

  const cerrar = () => { if (ocupado) return; fondo.remove(); };

  function pintar() {
    const i = actual();
    const e = ESTADOS[i.estado] || ESTADOS.programada;
    const editable = i.estado === 'programada' || i.estado === 'fallida';
    const modoEditar = editable && editando;
    const textoCaption = borrador ? borrador.caption : (i.caption || '');
    const valorCuando = borrador ? borrador.cuando : aInputLocal(i.estado === 'fallida' && modoEditar ? Math.max(i.para, Date.now() + 10 * 60000) : i.para);
    fondo.innerHTML = `
      <div class="cal-modal__caja" role="dialog" aria-modal="true" aria-label="Publicación programada">
        <div class="cal-modal__cab"><strong>${esc(nombreDe(i))}</strong><button type="button" class="cal-modal__x" data-cerrar aria-label="Cerrar">×</button></div>
        <div class="cal-modal__cuerpo">
          <p><span class="cal-estado cal-estado--${e.clase}">${esc(e.texto)}</span> <span class="text-soft">${esc(fechaLarga(i.para))} · @${esc(i.username || '')}</span></p>
          ${i.estado === 'fallida' ? `<p class="cal-error">No se pudo publicar: ${esc(i.error || 'Instagram no respondió.')}</p>` : ''}
          ${i.estado === 'publicando' ? '<p class="text-soft">Se está publicando en este momento. Vuelve a abrirla en un minuto.</p>' : ''}
          ${i.estado === 'publicada' ? `<p>Publicada el ${esc(fechaLarga(i.publicadaEn || i.para))}.${i.permalink ? ` <a href="${esc(i.permalink)}" target="_blank" rel="noopener">Verla en Instagram</a>` : ''}</p>` : ''}
          ${editable ? `<div class="cal-laminas" data-laminas><span class="text-soft">Cargando…</span></div>` : ''}
          <label class="cal-modal__etq">Texto de la publicación
            <textarea data-caption rows="6" maxlength="2200" ${modoEditar ? '' : 'disabled'}>${esc(textoCaption)}</textarea></label>
          ${editable ? `<label class="cal-modal__etq">${i.estado === 'fallida' && modoEditar ? 'Nueva fecha y hora (hora de Chile)' : 'Fecha y hora (hora de Chile)'}
            <input type="datetime-local" data-cuando value="${esc(valorCuando)}" ${modoEditar ? '' : 'disabled'}></label>` : ''}
          <p class="cal-modal__estado" data-estado></p>
          <div class="cal-modal__acciones" data-acciones>
            ${modoEditar ? `<button type="button" class="btn btn--primary" data-guardar>${i.estado === 'fallida' ? 'Reprogramar' : 'Guardar cambios'}</button>
              <button type="button" class="btn btn--ghost" data-cancelar-edicion>Cancelar</button>` : ''}
            ${editable && !modoEditar ? `<button type="button" class="btn btn--ghost" data-editar>Editar</button>
              <button type="button" class="btn btn--ghost" data-ahora>${i.estado === 'fallida' ? 'Reintentar ahora' : 'Publicar ahora'}</button>` : ''}
            ${i.estado !== 'publicando' && !modoEditar ? `<button type="button" class="btn btn--ghost cal-peligro" data-eliminar>${i.estado === 'publicada' ? 'Quitar del calendario' : 'Eliminar'}</button>` : ''}
          </div>
          <div class="cal-modal__confirmar hidden" data-confirmar><p data-confirmar-texto></p>
            <div class="cal-modal__acciones"><button type="button" class="btn btn--ghost" data-no>Volver</button><button type="button" class="btn btn--primary" data-si>Sí, continuar</button></div></div>
        </div>
      </div>`;
    conectar(i, editable, modoEditar);
    if (editable) cargarLaminas(i);
  }

  async function cargarLaminas(i) {
    const cont = fondo.querySelector('[data-laminas]');
    if (i.tipo === 'reel') {
      try {
        const url = await getDownloadURL(storageRef(storage, `instagram-programadas/${u.uid}/${i.id}/video.mp4`));
        if (cont.isConnected) cont.innerHTML = `<video src="${esc(url)}" controls playsinline preload="metadata"></video>`;
      } catch (err) {
        if (cont.isConnected) cont.innerHTML = `<span class="text-soft">${i.videoBorrado ? 'El video ya se borró.' : 'No se pudo mostrar el video.'}</span>`;
      }
      return;
    }
    try {
      const urls = await Promise.all(Array.from({ length: Number(i.laminas) || 0 }, (_, n) => getDownloadURL(storageRef(storage, `instagram-programadas/${u.uid}/${i.id}/${String(n + 1).padStart(2, '0')}.jpg`))));
      if (cont.isConnected) cont.innerHTML = urls.map((url, n) => `<img src="${esc(url)}" alt="Lámina ${n + 1}" loading="lazy">`).join('');
    } catch (err) {
      if (cont.isConnected) cont.innerHTML = '<span class="text-soft">No se pudieron mostrar las láminas.</span>';
    }
  }

  function conectar(i, editable, modoEditar) {
    const $ = (s) => fondo.querySelector(s);
    const mostrar = (texto, error) => { const el = $('[data-estado]'); el.textContent = texto || ''; el.className = 'cal-modal__estado' + (error ? ' cal-modal__estado--error' : ''); };
    $('[data-cerrar]').addEventListener('click', cerrar);
    let accionPendiente = null;
    const pedirConfirmacion = (texto, fn) => {
      $('[data-confirmar-texto]').textContent = texto; accionPendiente = fn;
      $('[data-acciones]').classList.add('hidden'); $('[data-confirmar]').classList.remove('hidden');
    };
    $('[data-no]').addEventListener('click', () => { $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden'); });
    $('[data-si]').addEventListener('click', () => { if (accionPendiente) accionPendiente(); });

    async function ejecutar(accion, datos, textoEspera, espera, okTexto, cerrarAlTerminar) {
      if (ocupado) return;
      ocupado = true;
      fondo.querySelectorAll('button, textarea, input').forEach(el => { el.disabled = true; });
      mostrar(textoEspera);
      try {
        await llamarInstagram(accion, { id: i.id, ...datos }, espera);
        ocupado = false;
        editando = false; borrador = null;
        if (cerrarAlTerminar) { fondo.remove(); return; }
        pintar();
        const m = fondo.querySelector('[data-estado]'); if (m && okTexto) m.textContent = okTexto;
      } catch (err) {
        ocupado = false;
        pintar();
        const m = fondo.querySelector('[data-estado]'); if (m) { m.textContent = (err && err.message) || 'No se pudo completar la acción.'; m.className = 'cal-modal__estado cal-modal__estado--error'; }
      }
    }

    if (editable && !modoEditar) {
      $('[data-editar]').addEventListener('click', () => { editando = true; borrador = null; pintar(); });
      $('[data-ahora]').addEventListener('click', () => {
        pedirConfirmacion(`Se publicará ahora en @${i.username || 'tu cuenta'} con el texto que ves. ¿Continuar?`, () => {
          $('[data-confirmar]').classList.add('hidden'); $('[data-acciones]').classList.remove('hidden');
          ejecutar('programadaPublicar', {}, 'Publicando en Instagram… puede tardar un minuto.', 280000, '¡Publicada!', false);
        });
      });
    }
    if (modoEditar) {
      const cuandoEl = $('[data-cuando]');
      const abrirCalendario = () => { try { if (cuandoEl.showPicker) cuandoEl.showPicker(); } catch (e) { /* si el navegador no deja, se escribe a mano */ } };
      cuandoEl.addEventListener('click', abrirCalendario);
      $('[data-cancelar-edicion]').addEventListener('click', () => { editando = false; borrador = null; pintar(); });
      const leerCambios = () => {
        const para = deInputLocal($('[data-cuando]').value);
        const cambios = { caption: $('[data-caption]').value };
        if (Number.isFinite(para) && (Math.abs(para - i.para) >= 60000 || i.estado === 'fallida')) cambios.para = para;
        return cambios;
      };
      $('[data-guardar]').addEventListener('click', () => {
        const cambios = leerCambios();
        borrador = { caption: cambios.caption, cuando: $('[data-cuando]').value };
        if (i.estado === 'fallida' && cambios.para === undefined) { mostrar('Elige una nueva fecha y hora para reprogramarla.', true); return; }
        ejecutar('programadaEditar', cambios, 'Guardando…', 60000, i.estado === 'fallida' ? 'Reprogramada.' : 'Cambios guardados.', false);
      });
    }
    const el = $('[data-eliminar]');
    if (el) el.addEventListener('click', () => pedirConfirmacion(i.estado === 'publicada'
      ? 'Se quita del calendario. La publicación seguirá en tu Instagram. ¿Continuar?'
      : `Se elimina esta publicación programada y no se publicará${i.tipo === 'reel' ? '; el video se borra de la nube' : ''}. ¿Continuar?`,
      () => { $('[data-confirmar]').classList.add('hidden'); ejecutar('programadaEliminar', {}, 'Eliminando…', 60000, '', true); }));
  }

  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });
  detalleAbierto = { fondo, id, pintar, ocupado: () => ocupado || editando, firma: firmaDe(inicial) };
  pintar();
}

