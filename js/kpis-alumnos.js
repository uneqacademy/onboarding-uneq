/* ============================================================
   kpis-alumnos.js — números de alumnos y ventas que comparten el Dashboard del Director Académico
   (alumnos.js) y el del Director General (dashboard-general.js). Solo calcula; no lee ni pinta.
   ============================================================ */
import { parsearMonto, resumenAcuerdo } from './util-pagos.js';

function montosPorMoneda(totales) {
  const partes = Object.entries(totales).filter(([, monto]) => monto > 0)
    .map(([moneda, monto]) => `${monto.toLocaleString('es-CL')} ${moneda}`);
  return partes.length ? partes.join(' · ') : '$0';
}

// Las métricas que se pueden elegir en las 4 cajas (dashboard-director.js).
export function calcularKpisAlumnos(alumnos, ciclos, acuerdos) {
  let activos = 0, open = 0, begin = 0, next = 0, exit = 0, pendientesFirma = 0, totalProyectos = 0;
  const porCobrar = {};
  const atrasado = {};
  const contados = new Set();

  Object.entries(alumnos).forEach(([alumnoId, alumno]) => {
    if (!alumno || alumno.esDemo) return;
    // "Socias" comparten ciclo: cuentan como 1 solo proyecto. Sin ciclo, cada quien por su cuenta.
    const clave = alumno.cicloActualId || alumnoId;
    if (contados.has(clave)) return;
    contados.add(clave);
    totalProyectos++;

    const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
    const acuerdo = alumno.cicloActualId ? acuerdos[alumno.cicloActualId] : null;
    if (!ciclo) return;

    if (ciclo.estadoAlumno === 'activo') {
      activos++;
      if (ciclo.programa === 'open') open++;
      else if (ciclo.programa === 'begin') begin++;
      else if (ciclo.programa === 'next') next++;
      else if (ciclo.programa === 'exit') exit++;
    }
    if (ciclo.estadoAlumno !== 'pausado' && (ciclo.estadoProceso === 'enviado_firma' || ciclo.estadoProceso === 'en_revision')) pendientesFirma++;

    if (acuerdo) {
      const moneda = acuerdo.moneda || 'CLP';
      const saldoBase = parsearMonto(acuerdo.montoTotal) - parsearMonto(acuerdo.descuento) - parsearMonto(acuerdo.abono) - parsearMonto(acuerdo.traspaso);
      const cuotas = acuerdo.cuotas ? Object.values(acuerdo.cuotas) : [];
      const suma = (estado) => cuotas.filter(c => c.estado === estado).reduce((s, c) => s + parsearMonto(c.monto), 0);
      const pendiente = Math.max(saldoBase - suma('pagada'), 0);
      const impago = suma('impaga');
      if (pendiente > 0) porCobrar[moneda] = (porCobrar[moneda] || 0) + pendiente;
      if (impago > 0) atrasado[moneda] = (atrasado[moneda] || 0) + impago;
    }
  });

  return {
    activos, total: totalProyectos, open, begin, next, exit, pendFirma: pendientesFirma,
    porCobrar: montosPorMoneda(porCobrar), atrasado: montosPorMoneda(atrasado)
  };
}

// Ventas: todos los acuerdos de pago registrados (incluidos ciclos anteriores), sin el Alumno Demo, separados por moneda.
export function calcularVentas(alumnos, ciclos, acuerdos) {
  const porMoneda = {};
  Object.entries(acuerdos).forEach(([cicloId, acuerdo]) => {
    const ciclo = ciclos[cicloId];
    if (!ciclo || !acuerdo) return;
    const ids = Array.isArray(ciclo.alumnoIds) && ciclo.alumnoIds.length ? ciclo.alumnoIds : [ciclo.alumnoId];
    if (!ids.some(id => alumnos[id] && !alumnos[id].esDemo)) return;
    // Contratos anulados (cambio de programa): solo cuenta como venta lo que no se traspasó al contrato nuevo.
    Object.values(acuerdo.anulados || {}).forEach((an) => {
      const b = porMoneda[an.moneda || 'CLP'] || (porMoneda[an.moneda || 'CLP'] = { acuerdos: 0, total: 0, pagado: 0, porCubrir: 0 });
      b.total += an.retenido || 0; b.pagado += an.retenido || 0;
    });
    const r = resumenAcuerdo(acuerdo);
    if (!r.monto && !r.cuotas.length) return;   // acuerdo aún sin definir
    const m = porMoneda[r.moneda] || (porMoneda[r.moneda] = { acuerdos: 0, total: 0, pagado: 0, porCubrir: 0 });
    m.acuerdos++; m.total += r.total; m.pagado += r.pagado; m.porCubrir += r.porCubrir;
  });
  return porMoneda;
}
