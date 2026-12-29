/* ============================================================
   gasto-ia.js — Laboratorio IA > Gasto de la IA (solo Director Académico)
   Cuánto cuesta la IA del Laboratorio, por persona y en total, con filtro de fechas.
   El servidor lo anota día a día; cada mes queda cerrado solo y el siguiente parte de cero.
   ============================================================ */
import { app } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";

const pedir = httpsCallable(getFunctions(app), 'laboratorioConfigDirector', { timeout: 30000 });
const esc = escaparHtml;
const cuerpo = () => document.getElementById('gasto-ia-cuerpo');

const RANGOS = [
  ['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', 'Últimos 7 días'], ['14', 'Últimos 14 días'], ['30', 'Últimos 30 días'],
  ['semana', 'Esta semana'], ['semanaPasada', 'Semana pasada'], ['mes', 'Este mes'], ['mesPasado', 'Mes pasado'],
  ['anio', 'Este año'], ['anioPasado', 'Año pasado'], ['todo', 'Máximo'], ['propio', 'Personalizado']
];

// Los días se cuentan en hora de Chile, igual que en el servidor.
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const aFecha = (d) => new Date(d + 'T12:00:00Z');
const aDia = (f) => f.toISOString().slice(0, 10);
const sumar = (d, n) => { const f = aFecha(d); f.setUTCDate(f.getUTCDate() + n); return aDia(f); };

export function fechasDe(rango, hoy) {
  const [a, m] = hoy.split('-').map(Number);
  const lunes = sumar(hoy, -((aFecha(hoy).getUTCDay() + 6) % 7));
  if (rango === 'hoy') return [hoy, hoy];
  if (rango === 'ayer') return [sumar(hoy, -1), sumar(hoy, -1)];
  if (rango === '7' || rango === '14' || rango === '30') return [sumar(hoy, 1 - Number(rango)), hoy];
  if (rango === 'semana') return [lunes, hoy];
  if (rango === 'semanaPasada') return [sumar(lunes, -7), sumar(lunes, -1)];
  if (rango === 'mesPasado') return [aDia(new Date(Date.UTC(a, m - 2, 1))), aDia(new Date(Date.UTC(a, m - 1, 0)))];
  if (rango === 'anio') return [a + '-01-01', hoy];
  if (rango === 'anioPasado') return [(a - 1) + '-01-01', (a - 1) + '-12-31'];
  if (rango === 'todo') return ['2000-01-01', hoy];
  return [hoy.slice(0, 8) + '01', hoy];   // este mes
}

const dinero = (v) => (v > 0 && v < 0.01 ? 'menos de US$0,01' : 'US$' + (v || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const fechaCorta = (d) => d.split('-').reverse().join('-');
const nombreMes = (m) => { const t = aFecha(m + '-15').toLocaleDateString('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' }); return t.charAt(0).toUpperCase() + t.slice(1); };

let rango = 'mes';
let propias = null;
let turno = 0;

function filtros() {
  const [desde, hasta] = propias || fechasDe(rango === 'propio' ? 'mes' : rango, hoyChile());
  return `<div style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end; margin-bottom:14px;">
    <div class="field" style="margin:0;"><label>Fechas</label><select id="gasto-rango">${RANGOS.map(([k, n]) => `<option value="${k}" ${rango === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    ${rango === 'propio' ? `<div class="field" style="margin:0;"><label>Desde</label><input type="date" id="gasto-desde" value="${desde}"></div>
    <div class="field" style="margin:0;"><label>Hasta</label><input type="date" id="gasto-hasta" value="${hasta}"></div>` : ''}
    <button type="button" class="btn btn--ghost" id="gasto-actualizar">Actualizar</button>
  </div>`;
}

function conectar() {
  const el = cuerpo();
  el.querySelector('#gasto-rango').addEventListener('change', (ev) => { rango = ev.target.value; if (rango !== 'propio') propias = null; cargar(); });
  el.querySelector('#gasto-actualizar').addEventListener('click', () => {
    const d = el.querySelector('#gasto-desde'), h = el.querySelector('#gasto-hasta');
    if (d && h && d.value && h.value) propias = d.value <= h.value ? [d.value, h.value] : [h.value, d.value];
    cargar();
  });
}

function pintar(r) {
  const tabla = (cabeza, filas) => `<div style="overflow-x:auto;"><table class="table" style="width:100%;"><thead><tr>${cabeza}</tr></thead><tbody>${filas}</tbody></table></div>`;
  cuerpo().innerHTML = filtros() + `
    <div style="padding:16px; border:1px solid rgba(0,0,0,0.12); border-radius:12px; margin-bottom:14px;">
      <div class="text-soft" style="font-size:12.5px;">Gasto total · ${fechaCorta(r.desde === '2000-01-01' ? (r.primerDia || r.hasta) : r.desde)} al ${fechaCorta(r.hasta)}</div>
      <div style="font-size:30px; font-weight:700;">${dinero(r.total.usd)}</div>
      <div class="text-soft" style="font-size:12.5px;">${r.total.usos} usos de la IA · ${r.personas.length} personas</div>
      ${r.total.estimado > 0 ? `<div class="text-soft" style="font-size:12.5px;">De este total, ${dinero(r.total.estimado)} es estimado (antes del ${fechaCorta(r.contadoDesde)}).</div>` : ''}
    </div>
    ${r.personas.length ? tabla('<th style="text-align:left;">Persona</th><th style="text-align:left;">Programa</th><th style="text-align:left;">Usos</th><th style="text-align:left;">Gasto</th>', r.personas.map(p => `<tr><td>${esc(p.nombre)}</td><td>${esc(String(p.programa || '').toUpperCase())}</td><td>${p.usos}</td><td>${dinero(p.usd)}</td></tr>`).join('')) : '<p class="text-soft">No hay gasto anotado en estas fechas.</p>'}
    <h4 style="margin:18px 0 6px;">Cierre por mes</h4>
    ${r.meses.length ? tabla('<th style="text-align:left;">Mes</th><th style="text-align:left;">Gasto total</th>', r.meses.map(m => `<tr><td>${esc(nombreMes(m.mes))}${m.mes === hoyChile().slice(0, 7) ? ' (en curso)' : ''}</td><td>${dinero(m.usd)}</td></tr>`).join('')) : '<p class="text-soft">Todavía no hay meses anotados.</p>'}
    <p class="text-soft" style="font-size:12px; margin-top:10px;">${r.contadoDesde ? 'Se mide desde el ' + fechaCorta(r.contadoDesde) + '; lo anterior se estima según las veces que cada persona usó la IA. ' : ''}Es una estimación en dólares con el precio público de Google y solo incluye el Laboratorio IA; la factura de Google puede variar un poco.</p>`;
  conectar();
}

async function cargar() {
  const el = cuerpo();
  if (!el) return;
  const mio = ++turno;
  const [desde, hasta] = propias || fechasDe(rango === 'propio' ? 'mes' : rango, hoyChile());
  el.innerHTML = filtros() + '<p class="text-soft">Cargando…</p>';
  conectar();
  try {
    const { data } = await pedir({ gasto: { desde, hasta } });
    if (mio === turno) pintar(data.gasto);
  } catch (err) {
    console.error('Gasto de la IA:', err);
    if (mio !== turno) return;
    el.innerHTML = filtros() + '<p class="text-soft">No se pudo cargar el gasto. Toca «Actualizar» para intentar otra vez.</p>';
    conectar();
  }
}

// El Laboratorio IA crea el cuadro; se carga recién cuando el Director lo abre.
export function conectarGastoIA(cuadro) {
  if (cuadro) cuadro.addEventListener('toggle', () => { if (cuadro.open) cargar(); });
}
