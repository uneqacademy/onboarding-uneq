/* ============================================================
   zona-chile.js — fechas y horas en la hora de Chile (America/Santiago), sin importar la zona del dispositivo
   ============================================================
   Las publicaciones programadas se guardan en milisegundos (UTC) y se muestran siempre en hora de Chile.
   Funciones puras (se pueden probar en Node). Un "día" es {y, m (1-12), d}. */

const ZONA = 'America/Santiago';
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const dos = (n) => String(n).padStart(2, '0');

/* Año, mes, día, hora y minuto de un instante, en hora de Chile. */
export function partesChile(ms) {
  const p = {};
  fmt.formatToParts(new Date(ms)).forEach(x => { if (x.type !== 'literal') p[x.type] = Number(x.value); });
  return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, mi: p.minute };
}

/* Los milisegundos de una fecha y hora escritas en hora de Chile (considera el cambio de horario de verano). */
export function chileAMs(y, m, d, h = 0, mi = 0) {
  const base = Date.UTC(y, m - 1, d, h, mi);
  const desfase = (t) => { const p = partesChile(t); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - t; };
  let t = base - desfase(base);
  t = base - desfase(t);
  return t;
}

export const claveDia = (y, m, d) => `${y}-${dos(m)}-${dos(d)}`;
export const claveDeMs = (ms) => { const p = partesChile(ms); return claveDia(p.y, p.m, p.d); };

export function sumarDias(dia, n) {
  const t = new Date(Date.UTC(dia.y, dia.m - 1, dia.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
export function sumarMeses(dia, n) {
  const t = new Date(Date.UTC(dia.y, dia.m - 1 + n, 1));
  const ult = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: Math.min(dia.d, ult) };
}
/* 0 = lunes … 6 = domingo */
export const diaSemana = (dia) => (new Date(Date.UTC(dia.y, dia.m - 1, dia.d)).getUTCDay() + 6) % 7;
export const diasDelMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const inicioSemana = (dia) => sumarDias(dia, -diaSemana(dia));
export const hoyChile = (ahora = Date.now()) => { const p = partesChile(ahora); return { y: p.y, m: p.m, d: p.d }; };
export const mismoDia = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;

/* Semanas del mes (lunes a domingo) con los días que las completan: [[{y,m,d,delMes}] x 7] x 4-6 */
export function semanasDelMes(y, m) {
  const primero = { y, m, d: 1 };
  let dia = inicioSemana(primero);
  const semanas = [];
  do {
    const semana = [];
    for (let i = 0; i < 7; i++) { semana.push({ ...dia, delMes: dia.m === m }); dia = sumarDias(dia, 1); }
    semanas.push(semana);
  } while (dia.m === m || (dia.y === y && dia.m === m));
  return semanas;
}

/* Para el campo de fecha y hora del navegador: «2026-12-18T10:30» en hora de Chile. */
export function aInputLocal(ms) { const p = partesChile(ms); return `${claveDia(p.y, p.m, p.d)}T${dos(p.h)}:${dos(p.mi)}`; }
export function deInputLocal(texto) {
  const r = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(texto || ''));
  if (!r) return NaN;
  return chileAMs(Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5]));
}

export const horaCorta = (ms) => { const p = partesChile(ms); return `${dos(p.h)}:${dos(p.mi)}`; };
export function fechaLarga(ms) {
  const p = partesChile(ms);
  return `${DIAS_SEMANA[diaSemana(p)]} ${p.d} de ${MESES[p.m - 1]} de ${p.y}, ${dos(p.h)}:${dos(p.mi)}`;
}
export function tituloDia(dia) { return `${DIAS_SEMANA[diaSemana(dia)]} ${dia.d} de ${MESES[dia.m - 1]} de ${dia.y}`; }
