/* ============================================================
   email-segmentos.js — Email Marketing: filtros y segmentos de contactos (lógica pura, sin pantalla)
   ============================================================
   Una condición es { c: 'y' | 'o', campo, op, valor }. «c» une la condición con la anterior (en la primera no cuenta).
   «Y» liga más fuerte que «O»: a y b o c  =  (a y b) o c.
   Campos: correo, nombre, apellido, telefono, dominio (servidor de correo), estado, lista, origen, alta,
   abiertas, clics, campana (acciones sobre una campaña) y los campos propios (prefijo «campo:»).
   Los datos de campañas (quién recibió, abrió o hizo clic) se pasan en «ctx», ya leídos de la base. */

export const OPERADORES = {
  es: ['es igual', 'es igual a'],
  texto: [['es', 'es igual a'], ['no_es', 'no es igual a'], ['contiene', 'contiene'], ['no_contiene', 'no contiene'], ['empieza', 'empieza con'], ['termina', 'termina con'], ['vacio', 'está vacío'], ['no_vacio', 'no está vacío']],
  numero: [['es', 'es igual a'], ['no_es', 'no es igual a'], ['mayor', 'es mayor que'], ['mayor_igual', 'es mayor o igual que'], ['menor', 'es menor que'], ['menor_igual', 'es menor o igual que'], ['vacio', 'está vacío'], ['no_vacio', 'no está vacío']],
  fecha: [['es', 'es el día'], ['antes', 'es antes de'], ['despues', 'es después de'], ['ultimos', 'en los últimos (días)'], ['vacio', 'está vacío'], ['no_vacio', 'no está vacío']],
  opcion: [['es', 'es'], ['no_es', 'no es']],
  campana: [['abrio', 'abrió'], ['no_abrio', 'no abrió'], ['clic', 'hizo clic en'], ['no_clic', 'no hizo clic en'], ['recibio', 'recibió'], ['no_recibio', 'no recibió']]
};

const SIN_VALOR = new Set(['vacio', 'no_vacio']);
export const sinValor = (op) => SIN_VALOR.has(op);

// Cuándo entró a una lista (null = no está o no se sabe). Los antiguos de formulario usan la fecha de su inscripción.
export function ingresoDe(c, listaId) {
  if (!c.listas || !c.listas[listaId]) return null;
  const en = (c.listasEn || {})[listaId];
  return (en === undefined ? (c.porFormulario || {})[listaId] : en) || null;
}
// Si volvió a inscribirse en la misma lista, cuándo fue la última vez.
export function ultimaInscripcion(c, listaId) {
  const ultima = (c.porFormulario || {})[listaId];
  if (!ultima || !c.listas || !c.listas[listaId]) return null;
  const primera = ingresoDe(c, listaId);
  return !primera || ultima - primera > 60000 ? ultima : null;
}

// Campos que se pueden filtrar. «campos» son los campos propios (id → {nombre, tipo, opciones}).
export function camposFiltro(campos, estados, listas, correos) {
  const fijos = [
    { id: 'correo', nombre: 'Correo', tipo: 'texto' },
    { id: 'nombre', nombre: 'Nombre', tipo: 'texto' },
    { id: 'apellido', nombre: 'Apellido', tipo: 'texto' },
    { id: 'telefono', nombre: 'Teléfono', tipo: 'texto' },
    { id: 'dominio', nombre: 'Servidor de correo (ej.: gmail.com)', tipo: 'texto' },
    { id: 'estado', nombre: 'Estado', tipo: 'opcion', opciones: Object.entries(estados).map(([v, n]) => [v, n]) },
    { id: 'lista', nombre: 'Lista', tipo: 'lista', opciones: Object.entries(listas || {}).map(([id, l]) => [id, l.nombre]) },
    { id: 'origen', nombre: 'De dónde viene', tipo: 'texto' },
    { id: 'alta', nombre: 'Fecha de alta', tipo: 'fecha' },
    { id: 'abiertas', nombre: 'Campañas que abrió', tipo: 'numero' },
    { id: 'clics', nombre: 'Campañas con clic', tipo: 'numero' },
    { id: 'campana', nombre: 'Acción en una campaña', tipo: 'campana', opciones: Object.entries(correos || {}).filter(([, c]) => c && c.estado === 'enviado').map(([id, c]) => [id, c.asunto || 'Sin asunto']) }
  ];
  const propios = Object.entries(campos || {}).map(([id, c]) => {
    const tipo = c.tipo === 'numero' ? 'numero' : c.tipo === 'fecha' ? 'fecha' : c.tipo === 'opciones' ? 'opcion' : 'texto';
    return { id: `campo:${id}`, nombre: c.nombre || id, tipo, opciones: tipo === 'opcion' ? String(c.opciones || '').split(',').map((o) => o.trim()).filter(Boolean).map((o) => [o, o]) : undefined };
  });
  const ingresos = Object.entries(listas || {}).map(([id, l]) => ({ id: `ingreso:${id}`, nombre: `Fecha en que entró a «${l.nombre}»`, tipo: 'fecha' }));
  return [...fijos, ...ingresos, ...propios];
}

// Operadores que ofrece cada tipo de campo.
export function operadoresDe(tipo) {
  if (tipo === 'lista') return OPERADORES.opcion.map(([k, n]) => [k, k === 'es' ? 'está en' : 'no está en']);
  return OPERADORES[tipo] || OPERADORES.texto;
}

const sinTildes = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const aNumero = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const DIA = 86400000;

function aFecha(v) {
  if (typeof v === 'number') return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const d = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(String(v || ''));
  if (d) return new Date(Number(d[3]), Number(d[2]) - 1, Number(d[1])).getTime();
  return null;
}
const inicioDia = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

// El valor del contacto para un campo (texto, número o fecha en ms); null si no tiene.
export function valorCampo(c, clave, campo, ctx = {}) {
  const dato = (id) => { const v = (c.datos || {})[id]; return v === undefined || v === '' ? null : v; };
  if (campo.startsWith('campo:')) return dato(campo.slice(6));
  if (campo.startsWith('ingreso:')) return ingresoDe(c, campo.slice(8));
  switch (campo) {
    case 'correo': return c.correo || null;
    case 'nombre': case 'apellido': case 'telefono': return c[campo] || null;
    case 'dominio': return String(c.correo || '').split('@')[1] || null;
    case 'estado': return c.estado || null;
    case 'origen': return c.permiso || null;
    case 'alta': return c.creadoEn || null;
    case 'abiertas': return (c.actividad && c.actividad.aperturas) || 0;
    case 'clics': return (c.actividad && c.actividad.clics) || 0;
    default: return null;
  }
}

function cumple(c, clave, cond, ctx, tipoDe) {
  const { campo, op } = cond;
  const valor = cond.valor == null ? '' : String(cond.valor);
  if (campo === 'campana') {
    const id = valor;
    const recibio = !!((ctx.envios || {})[id] || {})[clave];
    const seg = ((ctx.seguimiento || {})[id] || {})[clave] || {};
    const hecho = { abrio: !!seg.a, clic: !!seg.c, recibio };
    const base = op.replace(/^no_/, '');
    return op.startsWith('no_') ? !hecho[base] : !!hecho[base];
  }
  if (campo === 'lista') {
    const dentro = !!(c.listas && c.listas[valor]);
    return op === 'no_es' ? !dentro : dentro;
  }
  const real = valorCampo(c, clave, campo, ctx);
  const vacio = real === null || real === undefined || real === '';
  if (op === 'vacio') return vacio;
  if (op === 'no_vacio') return !vacio;
  const tipo = tipoDe(campo);
  if (tipo === 'numero') {
    const a = aNumero(real); const b = aNumero(valor);
    if (a === null || b === null) return op === 'no_es';
    return { es: a === b, no_es: a !== b, mayor: a > b, mayor_igual: a >= b, menor: a < b, menor_igual: a <= b }[op] || false;
  }
  if (tipo === 'fecha') {
    const a = aFecha(real);
    if (a === null) return false;
    if (op === 'ultimos') { const n = aNumero(valor); return n !== null && a >= (ctx.ahora || Date.now()) - n * DIA && a <= (ctx.ahora || Date.now()); }
    const b = aFecha(valor);
    if (b === null) return false;
    if (op === 'es') return inicioDia(a) === inicioDia(b);
    if (op === 'antes') return inicioDia(a) < inicioDia(b);
    if (op === 'despues') return inicioDia(a) > inicioDia(b);
    return false;
  }
  const a = sinTildes(real); const b = sinTildes(valor);
  switch (op) {
    case 'es': return a === b;
    case 'no_es': return a !== b;
    case 'contiene': return b !== '' && a.includes(b);
    case 'no_contiene': return !a.includes(b);
    case 'empieza': return a.startsWith(b);
    case 'termina': return a.endsWith(b);
    default: return false;
  }
}

// ¿El contacto cumple todas las condiciones? «Y» liga más fuerte que «O».
export function coincide(c, clave, condiciones, ctx = {}, tipoDe = () => 'texto') {
  const validas = (condiciones || []).filter((x) => x && x.campo && x.op);
  if (!validas.length) return true;
  let grupoOk = null;
  let alguno = false;
  validas.forEach((cond, i) => {
    const r = cumple(c, clave, cond, ctx, tipoDe);
    if (i === 0 || cond.c !== 'o') grupoOk = grupoOk === null ? r : grupoOk && r;
    else { alguno = alguno || grupoOk; grupoOk = r; }
  });
  return alguno || !!grupoOk;
}

// Ids de campañas que algún filtro necesita (para leer solo esos datos).
export const campanasUsadas = (condiciones) => [...new Set((condiciones || []).filter((x) => x && x.campo === 'campana' && x.valor).map((x) => x.valor))];

// Texto corto de lo que hace el filtro, para mostrarlo en la caja del segmento.
export function describir(condiciones, filtros, listas, correos) {
  const nombres = Object.fromEntries(filtros.map((f) => [f.id, f]));
  return (condiciones || []).filter((x) => x && x.campo && x.op).map((x, i) => {
    const f = nombres[x.campo] || { nombre: x.campo, tipo: 'texto' };
    const op = (operadoresDe(f.tipo).find(([k]) => k === x.op) || [x.op, x.op])[1];
    let v = x.valor;
    if (f.tipo === 'lista') v = ((listas || {})[x.valor] || {}).nombre || x.valor;
    else if (f.tipo === 'campana') v = ((correos || {})[x.valor] || {}).asunto || x.valor;
    else if (f.tipo === 'opcion') v = ((f.opciones || []).find(([k]) => k === x.valor) || [0, x.valor])[1];
    const texto = `${f.tipo === 'campana' ? 'Contacto' : f.nombre} ${op}${sinValor(x.op) ? '' : ` «${v}»`}`;
    return i ? `${x.c === 'o' ? 'o' : 'y'} ${texto}` : texto;
  }).join(' ');
}

// Deja una lista de condiciones lista para guardar (sin campos extraños, máximo 20).
export function limpiarCondiciones(condiciones) {
  return (condiciones || []).filter((x) => x && x.campo && x.op).slice(0, 20).map((x) => ({
    c: x.c === 'o' ? 'o' : 'y', campo: String(x.campo).slice(0, 60), op: String(x.op).slice(0, 20), valor: sinValor(x.op) ? '' : String(x.valor == null ? '' : x.valor).slice(0, 200)
  }));
}

// Función «tipo de un campo» para coincide(), a partir de la lista de camposFiltro().
export const tipoDeFiltros = (filtros) => { const m = Object.fromEntries(filtros.map((f) => [f.id, f.tipo])); return (id) => m[id] || (String(id).startsWith('ingreso:') ? 'fecha' : 'texto'); };
