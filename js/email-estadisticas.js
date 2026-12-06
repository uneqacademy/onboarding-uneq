/* ============================================================
   email-estadisticas.js — Email Marketing: cifras del Dashboard y de Contactos (lógica pura, sin pantalla)
   ============================================================
   Todo se calcula en el navegador con lo que ya está en emailMarketing/ (contactos, correos, metricas).
   Un contacto «dado de baja» cuenta en el mes de su fecha de baja (el campo estadoEn de cada contacto, que escribe el servidor
   o el botón de dar de baja). Los correos cuentan en el mes en que se enviaron; sus aperturas y clics, también. */

const DIA = 86400000;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const filas = (x) => Object.values(x || {}).filter(Boolean);
const entero = (n) => Math.round(Number(n) || 0);
const inicioDia = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const inicioMes = (ms, desplazo = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + desplazo, 1).getTime(); };
export const etiquetaMes = (ms) => `${MESES[new Date(ms).getMonth()]} ${String(new Date(ms).getFullYear()).slice(2)}`;

// Cuándo se dio de baja un contacto (0 si no está dado de baja).
const bajaEn = (c) => (c.estado === 'baja' ? c.estadoEn || 0 : 0);

export function resumenContactos(contactos, ahora = Date.now()) {
  const todos = filas(contactos);
  const hoy = inicioDia(ahora);
  const mes = inicioMes(ahora);
  const hace30 = ahora - 30 * DIA;
  return {
    total: todos.length,
    activos: todos.filter((c) => c.estado === 'activo').length,
    nuevosHoy: todos.filter((c) => (c.creadoEn || 0) >= hoy).length,
    nuevosMes: todos.filter((c) => (c.creadoEn || 0) >= mes).length,
    nuevos30: todos.filter((c) => (c.creadoEn || 0) >= hace30).length,
    bajas30: todos.filter((c) => bajaEn(c) >= hace30).length
  };
}

const VARIABLES = {
  nuevos: (c, a, z) => (c.creadoEn || 0) >= a && (c.creadoEn || 0) < z,
  bajas: (c, a, z) => bajaEn(c) >= a && bajaEn(c) < z
};

// Serie para un gráfico de barras. variable: nuevos | bajas | total. periodo: dias (últimos 30) | meses (últimos 12).
export function serieContactos(contactos, variable, periodo, ahora = Date.now()) {
  const todos = filas(contactos);
  const tramos = [];
  if (periodo === 'meses') for (let i = 11; i >= 0; i--) tramos.push([inicioMes(ahora, -i), inicioMes(ahora, -i + 1), etiquetaMes(inicioMes(ahora, -i))]);
  else for (let i = 29; i >= 0; i--) { const a = inicioDia(ahora) - i * DIA; tramos.push([a, a + DIA, `${new Date(a).getDate()}`]); }
  return tramos.map(([a, z, etiqueta]) => ({
    etiqueta,
    valor: variable === 'total' ? todos.filter((c) => (c.creadoEn || 0) < z).length : todos.filter((c) => VARIABLES[variable](c, a, z)).length
  }));
}

const delMes = (correos, desde, hasta) => Object.entries(correos || {}).filter(([, c]) => c && c.resultado && (c.enviadoEn || 0) >= desde && (c.enviadoEn || 0) < hasta);

// Correos enviados, aperturas, clics y CTOR de un mes (por defecto, el actual).
export function correosMes(correos, metricas, ahora = Date.now(), desplazo = 0) {
  const t = { enviados: 0, aperturas: 0, clics: 0, campanas: 0 };
  delMes(correos, inicioMes(ahora, desplazo), inicioMes(ahora, desplazo + 1)).forEach(([id, c]) => {
    const m = (metricas || {})[id] || {};
    t.campanas++;
    t.enviados += c.resultado.enviados || 0;
    if (c.seguimiento) { t.aperturas += m.aperturas || 0; t.clics += m.clics || 0; }
  });
  t.ctor = t.aperturas ? entero((t.clics / t.aperturas) * 100) : 0;
  return t;
}

// Cambio porcentual entero respecto del mes anterior; null si el anterior era 0 (no se puede comparar).
export const tendencia = (actual, anterior) => (anterior ? entero(((actual - anterior) / anterior) * 100) : null);

export function tarjetasMes(correos, metricas, ahora = Date.now()) {
  const a = correosMes(correos, metricas, ahora);
  const p = correosMes(correos, metricas, ahora, -1);
  return ['enviados', 'aperturas', 'clics', 'ctor'].map((k) => ({ clave: k, valor: a[k], anterior: p[k], tendencia: tendencia(a[k], p[k]) }));
}

// La campaña enviada más reciente.
export function ultimaCampana(correos, metricas) {
  const e = Object.entries(correos || {}).filter(([, c]) => c && c.resultado && c.enviadoEn).sort(([, a], [, b]) => b.enviadoEn - a.enviadoEn)[0];
  if (!e) return null;
  const [id, c] = e;
  const m = (metricas || {})[id] || {};
  const medido = !!c.seguimiento;
  return { id, asunto: c.asunto || 'Sin asunto', enviadoEn: c.enviadoEn, listaId: c.listaId, enviados: c.resultado.enviados || 0, fallidos: c.resultado.fallidos || 0, medido,
    aperturas: medido ? m.aperturas || 0 : null, clics: medido ? m.clics || 0 : null, ctor: medido && m.aperturas ? entero(((m.clics || 0) / m.aperturas) * 100) : 0 };
}

const media = (lista) => (lista.length ? lista.reduce((s, x) => s + x, 0) / lista.length : 0);

// Promedios de la vista «Todos»: apertura y clic por campaña (medidas), suscritos y desuscritos por mes.
export function promedios(correos, metricas, contactos, ahora = Date.now()) {
  const medidas = Object.entries(correos || {}).filter(([, c]) => c && c.resultado && c.seguimiento && c.resultado.enviados > 0);
  const apertura = medidas.map(([id, c]) => (((metricas || {})[id] || {}).aperturas || 0) / c.resultado.enviados * 100);
  const clic = medidas.map(([id, c]) => (((metricas || {})[id] || {}).clics || 0) / c.resultado.enviados * 100);
  const todos = filas(contactos);
  const primero = Math.min(...todos.map((c) => c.creadoEn || ahora), ahora);
  const d1 = new Date(primero); const d2 = new Date(ahora);
  const meses = Math.max(1, (d2.getFullYear() - d1.getFullYear()) * 12 + d2.getMonth() - d1.getMonth() + 1);
  return {
    campanas: medidas.length,
    apertura: Math.round(media(apertura) * 10) / 10,
    clic: Math.round(media(clic) * 10) / 10,
    meses,
    suscritosMes: Math.round((todos.length / meses) * 10) / 10,
    desuscritosMes: Math.round((todos.filter((c) => bajaEn(c) > 0).length / meses) * 10) / 10
  };
}

// Cuántas campañas abrió / clicó cada lista (sumando lo que dejó el servidor en cada contacto) y sus cifras generales.
export function cifrasLista(contactos, listaId) {
  const gente = filas(contactos).filter((c) => c.listas && c.listas[listaId]);
  return {
    contactos: gente.length,
    activos: gente.filter((c) => c.estado === 'activo').length,
    abiertos: gente.filter((c) => c.actividad && c.actividad.aperturas > 0).length,
    clickeados: gente.filter((c) => c.actividad && c.actividad.clics > 0).length
  };
}
