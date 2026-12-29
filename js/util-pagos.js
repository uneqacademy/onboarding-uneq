/* ============================================================
   util-pagos.js — cálculos de pagos compartidos por la ficha del
   alumno (pagos.js) y la sección "Pagos" del director
   (pagos-consolidado.js). Una sola fuente de verdad:
   acuerdosPago/{cicloId} = { montoTotal, moneda, descuento, abono, fechaAbono,
   cuotas: { id: { fecha (vencimiento), monto, estado, fechaPago } } }
   ============================================================ */

// Forma de pago (solo para dejarla registrada; no cambia ningún cálculo). Se guarda el texto tal cual.
export const METODOS_PAGO = ['Hotmart', 'Mercado Pago', 'Transbank', 'Transferencia', 'Global66', 'Payoneer', 'Binance'];

// <option>s del selector de forma de pago, con el valor actual marcado (si hubiera uno antiguo fuera de la lista, se conserva).
export function opcionesMetodoPago(actual) {
  const lista = actual && !METODOS_PAGO.includes(actual) ? [...METODOS_PAGO, actual] : METODOS_PAGO;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return '<option value="">— Sin registrar —</option>' + lista.map(m => `<option value="${esc(m)}"${m === actual ? ' selected' : ''}>${esc(m)}</option>`).join('');
}

// Los montos se guardan como texto ("1.500.000" o "1500000"; en USD puede venir "1.250,50").
export function parsearMonto(valor) {
  if (typeof valor === 'number') return valor;
  if (!valor) return 0;
  return parseFloat(valor.toString().replace(/\./g, '').replace(',', '.')) || 0;
}

export function formatMonto(numero, moneda) {
  return (numero || 0).toLocaleString('es-CL', { maximumFractionDigits: moneda === 'USD' ? 2 : 0 });
}

export function hoyISO() {
  return new Intl.DateTimeFormat('en-CA').format(new Date()); // "2026-10-29", hora local
}

export function fechaCorta(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}-${m}-${a}`;
}

// Igual que el aviso de atraso de la ficha y del alumno: vencida = fecha de hoy o anterior y no pagada.
export function cuotaVencida(cuota) {
  if (!cuota || !cuota.fecha || cuota.estado === 'pagada') return false;
  return cuota.fecha <= hoyISO();
}

// Días de atraso desde que una cuota sin pagar llegó a su vencimiento. «Bloqueado Por Pago» aparece solo
// cuando la cuota pendiente más atrasada lleva esta cantidad de días (o más) sin pagarse.
export const DIAS_PARA_BLOQUEO_PAGO = 15;

// Días de atraso de la cuota sin pagar más antigua del acuerdo (0 si no hay ninguna vencida).
export function diasDeAtraso(acuerdo, hoy = hoyISO()) {
  const dia = 86400000;
  const hoyMs = Date.parse(hoy + 'T00:00:00Z');
  let max = 0;
  Object.values((acuerdo && acuerdo.cuotas) || {}).forEach((c) => {
    if (!c || c.estado === 'pagada' || !c.fecha) return;
    const d = Math.floor((hoyMs - Date.parse(c.fecha + 'T00:00:00Z')) / dia);
    if (d > max) max = d;
  });
  return max;
}

// Todo lo que la matriz y la ficha necesitan saber de un acuerdo.
export function resumenAcuerdo(acuerdo) {
  const a = acuerdo || {};
  const moneda = a.moneda || 'CLP';
  const monto = parsearMonto(a.montoTotal);
  const descuento = parsearMonto(a.descuento);
  const total = Math.max(monto - descuento, 0);
  const abono = parsearMonto(a.abono);
  const cuotas = Object.entries(a.cuotas || {}).sort((x, y) => (x[1].fecha || '').localeCompare(y[1].fecha || ''));
  const pagadoCuotas = cuotas.filter(([, c]) => c.estado === 'pagada').reduce((s, [, c]) => s + parsearMonto(c.monto), 0);
  const traspaso = parsearMonto(a.traspaso); // lo traspasado desde un contrato anulado (cambio de programa)
  const pagado = abono + traspaso + pagadoCuotas; // el abono y el traspaso cuentan como pagado
  const atrasadoMonto = cuotas.filter(([, c]) => cuotaVencida(c) || c.estado === 'impaga')
    .reduce((s, [, c]) => s + parsearMonto(c.monto), 0);
  return {
    moneda, monto, descuento, total, abono, traspaso, fechaAbono: a.fechaAbono || '', metodoAbono: a.metodoAbono || '',
    cuotas, pagado, porCubrir: Math.max(total - pagado, 0), atrasadoMonto,
    atrasado: cuotas.some(([, c]) => cuotaVencida(c) || c.estado === 'impaga')
  };
}
