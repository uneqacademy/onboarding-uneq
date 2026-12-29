/* ============================================================
   bloqueo-pago.js — estado «Bloqueado Por Pago» (automático).
   Los copilotos y mentores NO ven los pagos: por eso el estado se calcula
   SOLO con la sesión del Director Académico (el único que lee acuerdosPago)
   y se deja escrito en el ciclo (`ciclos/{id}/bloqueadoPorPago: true`, o sin el
   campo). Las listas de los demás roles solo leen esa marca, nunca las cuotas.
   Regla: alumno activo con una cuota sin pagar que lleva DIAS_PARA_BLOQUEO_PAGO
   días (o más) vencida. Se recalcula al abrir las listas del Director y cada vez
   que el Director registra o cambia un pago.
   ============================================================ */

import { db } from './firebase-config.js';
import { ref, get, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { diasDeAtraso, DIAS_PARA_BLOQUEO_PAGO } from './util-pagos.js';

const debeBloquear = (ciclo, acuerdo) =>
  !!ciclo && ciclo.estadoAlumno === 'activo' && diasDeAtraso(acuerdo) >= DIAS_PARA_BLOQUEO_PAGO;

// Con todos los ciclos y acuerdos ya leídos: escribe solo lo que cambió y deja `ciclos` al día en memoria.
export async function sincronizarBloqueosPago(ciclos, acuerdos) {
  const cambios = {};
  Object.entries(ciclos || {}).forEach(([cicloId, ciclo]) => {
    if (!ciclo || ciclo.estadoAlumno !== 'activo') return; // en pausa, egresado, etc.: no se toca
    const debe = debeBloquear(ciclo, (acuerdos || {})[cicloId]);
    if ((ciclo.bloqueadoPorPago === true) === debe) return;
    cambios[`ciclos/${cicloId}/bloqueadoPorPago`] = debe ? true : null;
    ciclo.bloqueadoPorPago = debe ? true : null;
  });
  if (Object.keys(cambios).length) {
    try { await update(ref(db), cambios); } catch (err) { console.warn('No se pudo actualizar «Bloqueado Por Pago»:', err); }
  }
}

// Después de registrar o editar un pago de un ciclo.
export async function sincronizarBloqueoDeCiclo(cicloId) {
  if (!cicloId) return;
  try {
    const [cicloSnap, acuerdoSnap] = await Promise.all([get(ref(db, `ciclos/${cicloId}`)), get(ref(db, `acuerdosPago/${cicloId}`))]);
    if (!cicloSnap.exists()) return;
    const ciclo = cicloSnap.val();
    if (ciclo.estadoAlumno !== 'activo') return;
    const debe = debeBloquear(ciclo, acuerdoSnap.val());
    if ((ciclo.bloqueadoPorPago === true) !== debe) await update(ref(db, `ciclos/${cicloId}`), { bloqueadoPorPago: debe ? true : null });
  } catch (err) { console.warn('No se pudo actualizar «Bloqueado Por Pago»:', err); }
}
