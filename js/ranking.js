/* ============================================================
   ranking.js — sección "Ranking" (alumnos y director): podio del
   mes con los 3 primeros lugares, el lugar del propio alumno y el
   premio del mes. Los puntos y el podio los escribe la función
   actualizarRankingProgramado; aquí solo se leen.
   ============================================================ */

import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getCurrentRole, setNav } from './main.js';
import { programaLabel } from './ciclos.js';
import { distintivoVitalicio, esVitalicioDe } from './etiqueta-programa.js';
import { tablaPuntos, CONTENIDOS_ABIERTO_A_ALUMNOS } from './gamificacion-puntos.js';

const ZONA = 'America/Santiago';
const MEDALLAS = { 1: '🥇', 2: '🥈', 3: '🥉' };
const NOMBRES_MEDALLA = { 1: 'Oro', 2: 'Plata', 3: 'Bronce' };
const FOTO_VACIA = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#E4E7EC"/><circle cx="40" cy="31" r="14" fill="#9CA0A8"/><path d="M12 76c3-18 16-26 28-26s25 8 28 26z" fill="#9CA0A8"/></svg>'
);

// "2026-10" del mes en curso (hora de Chile) y su nombre: "Octubre 2026".
function mesActual() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
}
export function nombreDeMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const nombre = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(a, m - 1, 15)));
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${a}`;
}

function etiquetaPrograma(programa, vitalicio) {
  if (!['open', 'begin', 'next', 'exit'].includes(programa)) return '';
  const vit = esVitalicioDe(programa, vitalicio === true);
  return `<span class="hito-etiqueta-programa" title="${escaparHtml(programaLabel(programa))}${vit ? ' · Vitalicio' : ''}"><img src="assets/logos/wordmark-${programa}.png" alt="${escaparHtml(programaLabel(programa))}">${vit ? distintivoVitalicio() : ''}</span>`;
}

// Lugares 1 a 3: medalla, etiqueta del programa, foto, nombre y puntos. Lugares 4 a 6: fila más delgada.
function filaLugar(p, esYo) {
  const clasesYo = esYo ? ' rk-fila--yo' : '';
  const puntos = `<div class="rk-puntos"><strong>${p.puntos}</strong><span>pts</span></div>`;
  // Socias: compiten como un solo equipo y salen las dos fotos.
  const fotos = Array.isArray(p.fotos) && p.fotos.length > 1 ? p.fotos : null;
  const foto = fotos
    ? `<span class="rk-fotos" style="display:flex; flex-shrink:0;">${fotos.map((f, i) => `<img class="rk-foto" style="${i ? 'margin-left:-14px;' : ''}" src="${escaparHtml(f || FOTO_VACIA)}" alt="">`).join('')}</span>`
    : `<img class="rk-foto" src="${escaparHtml(p.fotoUrl || FOTO_VACIA)}" alt="">`;
  if (p.lugar <= 3) {
    return `
    <div class="rk-fila rk-fila--top${clasesYo}">
      <div class="rk-medalla">
        <img src="assets/ranking/cohete-puesto-${p.lugar}.png" alt="${p.lugar}° lugar, cohete número ${p.lugar}">
        ${etiquetaPrograma(p.programa, p.vitalicio)}
      </div>
      ${foto}
      <div class="rk-nombre">${escaparHtml(p.nombre)}</div>
      ${puntos}
    </div>`;
  }
  return `
    <div class="rk-fila rk-fila--resto${clasesYo}">
      <span class="rk-numero">${p.lugar}°</span>
      ${foto}
      <div class="rk-nombre">${escaparHtml(p.nombre)}</div>
      ${puntos}
    </div>`;
}

const esDelEquipo = (p, alumnoId) => !!alumnoId && (p.alumnoId === alumnoId || (Array.isArray(p.alumnoIds) && p.alumnoIds.includes(alumnoId)));

function listaLugares(lugares, alumnoId) {
  const top = lugares.filter(p => p.lugar <= 3);
  const resto = lugares.filter(p => p.lugar > 3);
  return `
    <div class="rk-lista">
      ${top.map(p => filaLugar(p, esDelEquipo(p, alumnoId))).join('')}
      <img class="rk-astro rk-astro--estrella" src="assets/ranking/astronauta-estrella.png" alt="">
    </div>
    ${resto.length ? `<div class="rk-lista rk-lista--resto">
      ${resto.map(p => filaLugar(p, esDelEquipo(p, alumnoId))).join('')}
      <img class="rk-astro rk-astro--cohete" src="assets/ranking/astronauta-cohete.png" alt="">
    </div>` : ''}`;
}

function tarjetaMiLugar(pos) {
  if (!pos || !pos.puntos) {
    return `<div class="panel ranking-mi-lugar mb-16"><div class="panel__body">
      <p class="ranking-mi-lugar__titulo">Tu lugar</p>
      <p class="text-soft" style="margin:4px 0 0;">Todavía no tienes puntos este mes. Publica, comenta y entra a la app para sumar.</p>
    </div></div>`;
  }
  const falta = pos.faltanParaPodio > 0
    ? `Te faltan <strong>${pos.faltanParaPodio} pts</strong> para entrar al podio.`
    : '¡Estás en el podio!';
  return `<div class="panel ranking-mi-lugar mb-16"><div class="panel__body">
    <p class="ranking-mi-lugar__titulo">Tu lugar</p>
    <div class="ranking-mi-lugar__fila">
      <span class="ranking-mi-lugar__lugar">${pos.lugar}°</span>
      <span>de ${pos.participantes} alumnos<br><strong>${pos.puntos} pts</strong> este mes</span>
    </div>
    <p style="margin:8px 0 0; font-size:13px;">${falta}</p>
  </div></div>`;
}

function htmlPremio(premio) {
  if (!premio || (!premio.texto && !premio.fotoUrl)) return '';
  return `<div class="panel ranking-premio mb-16"><div class="panel__body">
    ${premio.fotoUrl
      ? `<img class="ranking-premio__foto" src="${escaparHtml(premio.fotoUrl)}" alt="Premio del mes">`
      : '<img class="ranking-premio__regalo" src="assets/ranking/regalo.png" alt="">'}
    <div>
      <p class="ranking-mi-lugar__titulo">Premio del mes · 1.er lugar</p>
      <p style="margin:4px 0 0; white-space:pre-wrap;">${escaparHtml(premio.texto || '')}</p>
      <p style="margin:10px 0 0; font-weight:600;">🎉 2.º y 3.er lugar: ¡premio sorpresa!</p>
    </div>
  </div></div>`;
}

function htmlComoSumar(tabla) {
  const filas = tabla.filter(a => a.puntos > 0).map(a =>
    `<li>${escaparHtml(a.etiqueta)}: <strong>${a.puntos} pts</strong>${a.tope > 0 && a.clave !== 'entrada' ? ` <span class="text-soft">(hasta ${a.tope} por día)</span>` : ''}</li>`
  ).join('');
  return `<details class="panel ranking-como mb-16"><summary class="panel__body" style="cursor:pointer; font-weight:600;">¿Cómo se suman puntos?</summary>
    <ul class="panel__body" style="margin:0; padding-top:0; padding-left:34px; font-size:13px; line-height:1.7;">${filas}</ul>
    <p class="panel__body text-soft" style="margin:0; padding-top:0; font-size:12.5px;">Si entraste con una socia, compiten juntas como un solo equipo: los comentarios y el avance en las clases de cada una valen la mitad, y lo demás cuenta una vez para las dos.</p></details>`;
}

// Foto de los ganadores del mes anterior (la sube la dirección en Configuración).
let ganadoresActuales = null;

// Mes anterior al día de hoy (hora de Chile), p. ej. "Noviembre" si hoy es diciembre.
export function nombreMesAnterior() {
  const [a, m] = mesActual().split('-').map(Number);
  const nombre = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(a, m - 2, 15)));
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)}`;
}

function abrirGanadores() {
  const modal = document.getElementById('modal-ganadores');
  const img = document.getElementById('img-ganadores');
  const msg = document.getElementById('msg-ganadores');
  if (!modal) return;
  const url = ganadoresActuales && ganadoresActuales.fotoUrl;
  img.classList.toggle('hidden', !url);
  if (url) img.src = url;
  msg.classList.toggle('hidden', !!url);
  msg.textContent = `Pronto publicaremos a los ganadores de ${nombreMesAnterior()}.`;
  modal.classList.remove('hidden');
}
function cerrarGanadores() { document.getElementById('modal-ganadores')?.classList.add('hidden'); }
document.getElementById('btn-ver-ganadores')?.addEventListener('click', abrirGanadores);
document.getElementById('btn-cerrar-ganadores')?.addEventListener('click', cerrarGanadores);
document.getElementById('modal-ganadores')?.addEventListener('click', (ev) => { if (ev.target.id === 'modal-ganadores') cerrarGanadores(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrarGanadores(); });

export async function cargarRanking() {
  const titulo = document.getElementById('ranking-titulo');
  const cont = document.getElementById('ranking-contenido');
  const miLugarEl = document.getElementById('ranking-mi-lugar');
  if (!titulo || !cont) return;
  if (miLugarEl) miLugarEl.innerHTML = '';
  const mes = mesActual();
  titulo.textContent = nombreDeMes(mes);
  const premioEl = document.getElementById('ranking-premio');
  if (premioEl) premioEl.innerHTML = '';
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';

  const uid = auth.currentUser ? auth.currentUser.uid : null;
  try {
    const mapa = uid && getCurrentRole() === 'alumno' ? await get(ref(db, `alumnoPorAuthUid/${uid}`)) : null;
    const alumnoId = mapa && mapa.exists() ? mapa.val() : null;
    const [podioSnap, posSnap, cfgSnap] = await Promise.all([
      get(ref(db, `ranking/podio/${mes}`)),
      alumnoId ? get(ref(db, `ranking/posiciones/${alumnoId}`)) : Promise.resolve(null),
      get(ref(db, 'configuracion/gamificacion'))
    ]);
    const cfg = cfgSnap.exists() ? cfgSnap.val() : {};
    const lugares = podioSnap.exists() ? Object.values(podioSnap.val().lugares || {}) : [];
    const pos = posSnap && posSnap.exists() && posSnap.val().mes === mes ? posSnap.val() : null;

    // "Tu lugar" va junto al título (solo alumnos); después el premio y los lugares 1 a 6.
    if (miLugarEl) miLugarEl.innerHTML = alumnoId ? tarjetaMiLugar(pos) : '';
    ganadoresActuales = cfg.ganadores || null;
    if (premioEl) premioEl.innerHTML = htmlPremio(cfg.premio);
    let html = lugares.length
      ? listaLugares(lugares, alumnoId)
      : '<div class="panel mb-16"><div class="panel__body"><p class="text-soft" style="margin:0;">Aún nadie tiene puntos este mes. ¡Sé el primero en el podio!</p></div></div>';
    html += htmlComoSumar(tablaPuntos(cfg.puntos).filter(a => !a.deContenidos || CONTENIDOS_ABIERTO_A_ALUMNOS));
    if (podioSnap.exists() && podioSnap.val().actualizadoEn) {
      html += `<p class="text-soft" style="font-size:11.5px;">Se actualiza cada pocos minutos. Última actualización: ${new Date(podioSnap.val().actualizadoEn).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>`;
    }
    cont.innerHTML = html;
  } catch (err) {
    console.error('No se pudo cargar el ranking:', err);
    cont.innerHTML = '<p class="text-soft">No se pudo cargar el ranking. Intenta de nuevo.</p>';
  }
}

// Desde la campanita: abre la sección y la carga.
export function irARanking() {
  setNav('ranking');
  cargarRanking();
}

document.querySelectorAll('.nav-item[data-nav="ranking"]').forEach(item => {
  item.addEventListener('click', cargarRanking);
});
