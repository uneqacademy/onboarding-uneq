/* ============================================================
   cambio-programa.js — upgrade y downgrade de programa (OPEN, BEGIN, NEXT, eXIT), solo Director,
   desde la pestaña "Acuerdo de Pago" de la ficha.

   Se conserva el MISMO ciclo (ahí cuelgan hitos, fase, tests y bitácora de la persona): lo que cambia
   es el contrato. Pasos:
   1. Se define el programa nuevo, fecha del cambio, monto, traspaso, abono y cuotas. Se genera el PDF.
      Todo queda en acuerdosPago/{ciclo}/cambioPendiente; el contrato vigente no se toca todavía.
   2. "Marcar enviado para firma" → se sube el acuerdo firmado (en revisión) → "Confirmar firma y activar".
   3. Al activar: el contrato anterior queda en acuerdosPago/{ciclo}/anulados (con sus pagos y PDF; sus
      cuotas pendientes dejan de cobrarse) y el nuevo pasa a ser el vigente. El plazo del programa nuevo
      se cuenta desde la fecha del cambio. ciclos/{ciclo}/historialProgramas guarda el programa anterior.
   Mientras está pendiente la persona sigue con su programa y acceso actuales.
   ============================================================ */

import { db, storage } from './firebase-config.js';
import { ref, get, update, push } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { parsearMonto, formatMonto, hoyISO, fechaCorta, resumenAcuerdo } from './util-pagos.js';
import { PROGRAMAS, programaLabel, calcularFechaEgreso, cargarPreciosProgramas, tipoCambioConfigurado, CONDICIONES_ACTUALES } from './ciclos.js';
import { generarPdfAcuerdo } from './pdf-acuerdo.js';
import { escaparHtml } from './util-html.js';

const SIN_COPILOTO = ['open', 'begin'];
const PASOS = { generado: 'Contrato generado', enviado_firma: 'Enviado para firma', en_revision: 'Firmado, en revisión', activado: 'Activado' };
const SIGUIENTE = {
  generado: 'Revisa el PDF, envíalo a firmar y pulsa «Marcar enviado para firma».',
  enviado_firma: 'Cuando esté firmado, pulsa «Subir acuerdo firmado».',
  en_revision: 'Revisa el firmado y pulsa «Confirmar firma y activar».'
};

function pasosHtml(estado) {
  const claves = Object.keys(PASOS);
  const actual = claves.indexOf(estado);
  return `<div style="display:flex; flex-wrap:wrap; gap:6px; margin:0 0 10px;">${claves.map((k, i) => `<span class="badge ${i < actual || i === 0 ? 'badge--pagada' : i === actual ? 'badge--activo' : ''}" style="${i > actual ? 'opacity:.55; border:1px solid var(--color-border);' : ''}">${i + 1}. ${PASOS[k]}${i === actual ? ' ●' : ''}</span>`).join('')}</div>`;
}

// Con un cambio pendiente, lo de abajo es el contrato ANTERIOR: se rotula y se quitan sus botones para no confundirlos.
function marcarContratoAnterior(pendiente) {
  const estado = document.getElementById('pago-estado-pdf');
  if (estado?.previousSibling) estado.previousSibling.textContent = pendiente ? 'Contrato vigente (el anterior al cambio): ' : 'Documento del acuerdo (borrador): ';
  if (!pendiente) return;
  document.getElementById('btn-regenerar-pdf-acuerdo')?.remove();
  document.getElementById('btn-subir-acuerdo-firmado')?.classList.add('hidden');
  document.getElementById('panel-upgrade-vitalicio')?.classList.add('hidden');
}

export function ocultarCambioArriba() {
  turno++;
  document.getElementById('ficha-cambio-programa')?.classList.add('hidden');
}
let turno = 0; // para descartar pintadas antiguas si la ficha cambia mientras se lee

const limpiar = (obj) => JSON.parse(JSON.stringify(obj));
const error = (texto, err) => { console.error(texto, err); alert(texto + ' Detalle: ' + (err && err.message ? err.message : err)); };

export async function pintarPanelCambio(cicloId, acuerdo, refrescar) {
  const cont = document.getElementById('panel-cambio-programa');
  if (!cont) return;
  const miTurno = ++turno;
  const snap = await get(ref(db, `ciclos/${cicloId}`));
  const ciclo = snap.exists() ? snap.val() : null;
  if (miTurno !== turno) return;
  const arriba = document.getElementById('ficha-cambio-programa');
  arriba?.classList.add('hidden');
  marcarContratoAnterior(!!(ciclo && ciclo.cambioPrograma && acuerdo && acuerdo.cambioPendiente));
  if (!ciclo || !acuerdo) { cont.classList.add('hidden'); cont.innerHTML = ''; return; }
  const moneda = acuerdo.moneda || 'CLP';
  const cambio = ciclo.cambioPrograma || null;
  const pendiente = acuerdo.cambioPendiente || null;
  const anulados = Object.values(acuerdo.anulados || {}).sort((a, b) => (b.anuladoEn || 0) - (a.anuladoEn || 0));
  const traspaso = parsearMonto(acuerdo.traspaso);

  const historial = anulados.length ? `
    <div style="margin-top:12px;">
      <strong style="font-size:13px;">Contratos anulados</strong>
      ${anulados.map(a => `<div style="font-size:12.5px; padding:6px 0; border-top:0.5px solid var(--border);">
        ${escaparHtml(programaLabel(a.programa))} · anulado el ${fechaCorta(new Intl.DateTimeFormat('en-CA').format(new Date(a.anuladoEn)))}
        · total ${formatMonto(a.total, a.moneda)} ${escaparHtml(a.moneda)} · pagado ${formatMonto(a.pagado, a.moneda)} · traspasado ${formatMonto(a.traspasado, a.moneda)}
        ${a.pdfFirmadoUrl ? ` · <a href="${escaparHtml(a.pdfFirmadoUrl)}" target="_blank" rel="noopener">PDF firmado ↗</a>` : ''}
        ${a.pdfUrl ? ` · <a href="${escaparHtml(a.pdfUrl)}" target="_blank" rel="noopener">PDF ↗</a>` : ''}
      </div>`).join('')}
    </div>` : '';
  const notaTraspaso = traspaso ? `<p style="margin:0 0 10px; font-size:13px;">Este acuerdo tiene <strong>${formatMonto(traspaso, moneda)} ${escaparHtml(moneda)}</strong> traspasados del contrato anterior (ya descontados del saldo)${parsearMonto(acuerdo.saldoFavor) ? ` · saldo a favor: <strong>${formatMonto(parsearMonto(acuerdo.saldoFavor), moneda)}</strong>` : ''}.</p>` : '';

  cont.classList.remove('hidden');

  if (cambio && pendiente) {
    const firmado = !!pendiente.pdfFirmadoUrl;
    // Los pasos van arriba de la ficha (como los de la matrícula); aquí queda solo el aviso y el historial.
    cont.innerHTML = `<p style="margin:0;"><strong>🔁 Cambio de programa en curso</strong> — sigue los pasos en el recuadro de arriba de la ficha.</p>${historial}`;
    const zona = arriba ? arriba.firstElementChild : cont;
    arriba?.classList.remove('hidden');
    zona.innerHTML = `
      <p style="margin:0 0 6px;"><strong>⏳ Cambio de ${escaparHtml(programaLabel(cambio.desde))} a ${escaparHtml(programaLabel(cambio.hasta))} pendiente</strong></p>
      ${pasosHtml(cambio.estado)}
      <p style="margin:0 0 6px; font-size:13px;"><strong>Siguiente paso:</strong> ${SIGUIENTE[cambio.estado] || ''}</p>
      <p style="margin:0 0 6px; font-size:13px;">Desde el ${fechaCorta(cambio.fechaCambio)} · total ${formatMonto(resumenAcuerdo(pendiente).total, moneda)} ${escaparHtml(moneda)} · traspaso ${formatMonto(parsearMonto(pendiente.traspaso), moneda)}</p>
      <p class="text-soft" style="margin:0 0 10px; font-size:13px;">La persona sigue en su programa actual hasta que confirmes la firma. El contrato nuevo: ${pendiente.pdfUrl ? `<a href="${escaparHtml(pendiente.pdfUrl)}" target="_blank" rel="noopener">Ver PDF ↗</a>` : 'sin PDF'}${firmado ? ` · <a href="${escaparHtml(pendiente.pdfFirmadoUrl)}" target="_blank" rel="noopener">Ver firmado ↗</a>` : ''}</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        ${cambio.estado === 'generado' ? '<button type="button" class="btn btn--accent" data-accion="enviado">Marcar enviado para firma</button>' : ''}
        ${cambio.estado !== 'generado' ? `<button type="button" class="btn ${firmado ? 'btn--ghost' : 'btn--accent'}" data-accion="subir">${firmado ? 'Reemplazar firmado' : 'Subir acuerdo firmado'}</button>` : ''}
        ${cambio.estado === 'en_revision' && firmado ? '<button type="button" class="btn btn--accent" data-accion="activar">Confirmar firma y activar</button>' : ''}
        <button type="button" class="btn btn--ghost" data-accion="pdf">🔄 Regenerar PDF</button>
        <button type="button" class="btn btn--ghost" data-accion="cancelar">Cancelar cambio</button>
      </div>
      <input type="file" accept=".pdf" class="hidden" data-archivo>`;
    const archivo = zona.querySelector('[data-archivo]');
    zona.querySelectorAll('[data-accion]').forEach(b => b.addEventListener('click', async () => {
      const accion = b.dataset.accion;
      try {
        if (accion === 'subir') { archivo.click(); return; }
        b.disabled = true;
        if (accion === 'enviado') await update(ref(db, `ciclos/${cicloId}/cambioPrograma`), { estado: 'enviado_firma' });
        if (accion === 'pdf') await generarPdfCambio(cicloId, ciclo, pendiente);
        if (accion === 'cancelar') {
          if (!confirm('¿Cancelar el cambio de programa? Se descarta el contrato nuevo; el vigente queda como está.')) { b.disabled = false; return; }
          await update(ref(db), { [`acuerdosPago/${cicloId}/cambioPendiente`]: null, [`ciclos/${cicloId}/cambioPrograma`]: null });
        }
        if (accion === 'activar' && !(await activar(cicloId))) { b.disabled = false; return; }
        await refrescar();
      } catch (err) { b.disabled = false; error('No se pudo completar el paso.', err); }
    }));
    archivo.addEventListener('change', async () => {
      const file = archivo.files[0];
      if (!file) return;
      try {
        const destino = storageRef(storage, `acuerdos-firmados/${cicloId}-cambio-${Date.now()}`);
        await uploadBytes(destino, file);
        const url = await getDownloadURL(destino);
        await update(ref(db), { [`acuerdosPago/${cicloId}/cambioPendiente/pdfFirmadoUrl`]: url, [`ciclos/${cicloId}/cambioPrograma/estado`]: 'en_revision' });
        await refrescar();
      } catch (err) { error('No se pudo subir el acuerdo firmado.', err); }
    });
    return;
  }

  const motivo = ciclo.upgradeVitalicio && ciclo.upgradeVitalicio.estado === 'pendiente_firma' ? 'Hay un paso a OPEN Vitalicio pendiente de firma.'
    : !['activo', 'egresado', 'en_proceso_matricula'].includes(ciclo.estadoAlumno) ? 'Disponible con la persona activa, egresada o en proceso de matrícula (si está congelada, reactívala primero).' : '';
  const sinMatricula = ciclo.estadoAlumno === 'en_proceso_matricula';
  cont.innerHTML = `
    <p style="margin:0 0 6px;"><strong>🔁 Cambiar de programa (upgrade / downgrade)</strong></p>
    ${notaTraspaso}
    <p class="text-soft" style="margin:0 0 10px; font-size:13px;">${motivo || (sinMatricula ? 'La matrícula aún no finaliza: el programa cambia de inmediato, el contrato actual queda como registro y la firma sigue con el nuevo.' : 'Se anula el contrato actual (queda como registro) y se genera uno nuevo que pasa por firma. Los hitos, la fase y todo lo que hizo en la app se mantienen.')}</p>
    ${motivo ? '' : '<button type="button" class="btn btn--ghost" data-abrir>Cambiar de programa</button>'}
    <div data-form></div>
    ${historial}`;
  cont.querySelector('[data-abrir]')?.addEventListener('click', (e) => {
    e.currentTarget.classList.add('hidden');
    pintarFormulario(cont.querySelector('[data-form]'), cicloId, ciclo, acuerdo, refrescar);
  });
}

async function pintarFormulario(zona, cicloId, ciclo, acuerdo, refrescar) {
  await cargarPreciosProgramas(true);
  const usuarios = (await get(ref(db, 'usuarios'))).val() || {};
  const coaches = Object.entries(usuarios).filter(([, u]) => (u.roles && typeof u.roles === 'object') ? u.roles.coach === true : u.rol === 'coach');
  const moneda = acuerdo.moneda || 'CLP';
  const actual = resumenAcuerdo(acuerdo);
  const destinos = Object.keys(PROGRAMAS).filter(k => k !== ciclo.programa);

  zona.innerHTML = `
    <div class="field-grid mb-16" style="margin-top:10px;">
      <div class="field"><label>Programa nuevo</label><select data-f="programa">${destinos.map(k => `<option value="${k}">${programaLabel(k)}</option>`).join('')}</select></div>
      <div class="field" data-campo-coach><label>Copiloto asignado</label><select data-f="coach"><option value="">Selecciona…</option>${coaches.map(([id, u]) => `<option value="${escaparHtml(id)}"${id === ciclo.coachId ? ' selected' : ''}>${escaparHtml(u.nombre || u.email)}</option>`).join('')}</select></div>
      <div class="field"><label>Fecha del cambio (desde aquí corre el plazo)</label><input type="date" data-f="fecha" value="${hoyISO()}"></div>
      <div class="field"><label>Monto total (${escaparHtml(moneda)})</label><input data-f="monto"></div>
      <div class="field"><label>Descuento</label><input data-f="descuento" placeholder="0"></div>
      <div class="field"><label>Traspasado del contrato anterior (pagado: ${formatMonto(actual.pagado, moneda)})</label><input data-f="traspaso" placeholder="0"></div>
      <div class="field"><label>Abono nuevo</label><input data-f="abono" placeholder="0"></div>
      <div class="field"><label>Fecha del abono</label><input type="date" data-f="fechaAbono" value="${hoyISO()}"></div>
    </div>
    <p style="margin:0 0 6px; font-size:13px;">Cuotas del contrato nuevo</p>
    <div data-cuotas></div>
    <button type="button" class="btn btn--ghost" data-mas>+ Agregar cuota</button>
    <p style="margin:10px 0; font-size:13px;" data-saldo></p>
    <button type="button" class="btn btn--primary" data-generar>Generar contrato nuevo</button>`;

  const f = (n) => zona.querySelector(`[data-f="${n}"]`);
  const num = (n) => parsearMonto(f(n).value.trim());
  const precio = () => {
    const clp = PROGRAMAS[f('programa').value].precioClp;
    const tc = tipoCambioConfigurado();
    f('monto').value = moneda === 'CLP' ? formatMonto(clp, moneda) : (tc > 0 ? formatMonto(Math.round((clp / tc) * 100) / 100, moneda) : '');
  };
  const cuotas = () => Array.from(zona.querySelectorAll('[data-cuota]')).map(d => ({ fecha: d.querySelector('input[type=date]').value, monto: d.querySelector('input:not([type=date])').value.trim() })).filter(c => c.fecha || c.monto);
  const saldo = () => {
    const total = num('monto') - num('descuento');
    const resto = Math.round((total - num('traspaso') - num('abono')) * 100) / 100;
    const enCuotas = cuotas().reduce((s, c) => s + parsearMonto(c.monto), 0);
    const m = (v) => `${formatMonto(v, moneda)} ${escaparHtml(moneda)}`;
    const linea = (nombre, valor) => `<span style="display:flex; justify-content:space-between; gap:12px; max-width:360px;"><span>${nombre}</span><strong>${valor}</strong></span>`;
    zona.querySelector('[data-saldo]').innerHTML =
      linea('Pagado en el contrato actual', m(actual.pagado)) + linea('Se traspasa', m(num('traspaso'))) + linea('No se traspasa', m(Math.max(actual.pagado - num('traspaso'), 0)))
      + linea('Total nuevo (con descuento)', m(total)) + linea('Abono nuevo', m(num('abono')))
      + (resto >= 0 ? linea('Resta por pagar', m(resto)) + linea('Repartido en cuotas', m(enCuotas)) : linea('Saldo a favor (la app no devuelve)', m(-resto)));
  };
  const coach = () => zona.querySelector('[data-campo-coach]').classList.toggle('hidden', SIN_COPILOTO.includes(f('programa').value));

  f('programa').addEventListener('change', () => { precio(); coach(); saldo(); });
  zona.addEventListener('input', saldo);
  zona.querySelector('[data-mas]').addEventListener('click', () => {
    const d = document.createElement('div');
    d.dataset.cuota = '1';
    d.style.cssText = 'display:flex; gap:8px; margin-bottom:6px;';
    d.innerHTML = '<input type="date"><input placeholder="Monto"><button type="button" class="btn btn--danger">Quitar</button>';
    d.querySelector('button').addEventListener('click', () => { d.remove(); saldo(); });
    zona.querySelector('[data-cuotas]').appendChild(d);
  });
  precio(); coach(); saldo();

  zona.querySelector('[data-generar]').addEventListener('click', async (e) => {
    const hasta = f('programa').value;
    const coachId = SIN_COPILOTO.includes(hasta) ? null : f('coach').value;
    if (!f('fecha').value) { alert('Falta la fecha del cambio.'); return; }
    if (!SIN_COPILOTO.includes(hasta) && !coachId) { alert('Selecciona un copiloto.'); return; }
    if (!(num('monto') > 0)) { alert('Falta el monto del programa nuevo.'); return; }
    if (num('traspaso') > actual.pagado + 0.001) { alert(`No puedes traspasar más de lo pagado (${formatMonto(actual.pagado, moneda)} ${moneda}).`); return; }
    const nuevasCuotas = {};
    cuotas().forEach(c => { nuevasCuotas[push(ref(db)).key] = { fecha: c.fecha, monto: c.monto, estado: 'pendiente', fechaPago: null }; });
    const resto = num('monto') - num('descuento') - num('traspaso') - num('abono');
    const enCuotas = Object.values(nuevasCuotas).reduce((s, c) => s + parsearMonto(c.monto), 0);
    if (resto > 0 && Math.abs(resto - enCuotas) > 0.5 && !confirm(`Las cuotas suman ${formatMonto(enCuotas, moneda)} y el saldo es ${formatMonto(resto, moneda)}. ¿Generar igual?`)) return;

    const pendiente = {
      montoTotal: f('monto').value.trim(), moneda, descuento: f('descuento').value.trim(),
      abono: f('abono').value.trim(), fechaAbono: f('fechaAbono').value || null,
      traspaso: f('traspaso').value.trim(), saldoFavor: resto < 0 ? formatMonto(-resto, moneda) : '',
      cuotas: nuevasCuotas, pdfUrl: ''
    };
    const sinMatricula = ciclo.estadoAlumno === 'en_proceso_matricula';
    const cambio = { estado: 'generado', desde: ciclo.programa, hasta, coachId, fechaCambio: f('fecha').value, iniciadoEn: Date.now() };
    if (sinMatricula && !confirm(`¿Pasar de ${programaLabel(cambio.desde)} a ${programaLabel(hasta)} ahora?\n\nSe traspasan ${formatMonto(num('traspaso'), moneda)} ${moneda} de ${formatMonto(actual.pagado, moneda)} pagados. El contrato actual queda como registro.`)) return;
    const boton = e.currentTarget;
    boton.disabled = true; boton.textContent = 'Generando contrato…';
    try {
      if (sinMatricula) { await aplicarSinMatricula(cicloId, limpiar(pendiente), cambio); return; }
      await update(ref(db), { [`acuerdosPago/${cicloId}/cambioPendiente`]: limpiar(pendiente), [`ciclos/${cicloId}/cambioPrograma`]: cambio });
      try { await generarPdfCambio(cicloId, { ...ciclo, cambioPrograma: cambio }, pendiente); }
      catch (err) { error('El cambio quedó iniciado, pero no se generó el PDF. Usa «Regenerar PDF».', err); }
      await refrescar();
    } catch (err) {
      boton.disabled = false; boton.textContent = 'Generar contrato nuevo';
      error('No se pudo iniciar el cambio de programa.', err);
    }
  });
}

function datosCicloNuevo(cambio) {
  return {
    programa: cambio.hasta, coachId: cambio.coachId || null, fechaIngreso: cambio.fechaCambio,
    fechaEgreso: calcularFechaEgreso(cambio.fechaCambio, cambio.hasta), condiciones: CONDICIONES_ACTUALES,
    modalidadPago: null, vitalicio: false, upgradeVitalicio: null, renovacionContinuidad: false
  };
}

async function generarPdfCambio(cicloId, ciclo, pendiente) {
  const cambio = ciclo.cambioPrograma;
  await generarPdfAcuerdo(ciclo.alumnoId, cicloId, { ciclo: datosCicloNuevo(cambio), acuerdo: pendiente, desde: cambio.desde });
}

async function activar(cicloId) {
  const [cs, as] = await Promise.all([get(ref(db, `ciclos/${cicloId}`)), get(ref(db, `acuerdosPago/${cicloId}`))]);
  const ciclo = cs.val(); const acuerdo = as.val();
  const cambio = ciclo && ciclo.cambioPrograma;
  const nuevo = acuerdo && acuerdo.cambioPendiente;
  if (!cambio || !nuevo || !nuevo.pdfFirmadoUrl) { alert('Falta el acuerdo firmado.'); return false; }
  const antes = resumenAcuerdo(acuerdo);
  const traspasado = parsearMonto(nuevo.traspaso);
  if (traspasado > antes.pagado + 0.001) { alert('Lo traspasado supera lo pagado en el contrato vigente. Cancela el cambio y vuelve a hacerlo.'); return false; }
  if (!confirm(`¿Confirmar la firma y pasar de ${programaLabel(cambio.desde)} a ${programaLabel(cambio.hasta)}?\n\nEl contrato anterior queda anulado (con sus cuotas pendientes) y guardado como registro.`)) return false;

  const cambios = armarCambios(cicloId, ciclo, acuerdo, nuevo, cambio);
  Object.assign(cambios, {
    [`ciclos/${cicloId}/estadoProceso`]: 'matricula_finalizada',
    [`ciclos/${cicloId}/estadoAlumno`]: 'activo',
    [`ciclos/${cicloId}/bloqueoCoach`]: true
  });
  await update(ref(db), cambios);
  document.dispatchEvent(new CustomEvent('uneq:recargar-ficha'));
  return true;
}

// Todo lo que cambia al pasar al contrato nuevo (el anterior queda en "anulados"); el estado de la matrícula lo pone quien llama.
function armarCambios(cicloId, ciclo, acuerdo, nuevo, cambio) {
  const antes = resumenAcuerdo(acuerdo);
  const traspasado = parsearMonto(nuevo.traspaso);
  const clave = push(ref(db, `acuerdosPago/${cicloId}/anulados`)).key;
  const datos = datosCicloNuevo(cambio);
  const cambios = {
    [`acuerdosPago/${cicloId}/anulados/${clave}`]: limpiar({
      programa: cambio.desde, fechaIngreso: ciclo.fechaIngreso || null, fechaEgreso: ciclo.fechaEgreso || null, anuladoEn: Date.now(),
      moneda: antes.moneda, total: antes.total, pagado: antes.pagado, traspasado, retenido: antes.pagado - traspasado,
      montoTotal: acuerdo.montoTotal || '', montoMensual: acuerdo.montoMensual || null, descuento: acuerdo.descuento || '', abono: acuerdo.abono || '',
      fechaAbono: acuerdo.fechaAbono || null, metodoAbono: acuerdo.metodoAbono || null, traspaso: acuerdo.traspaso || null, cuotas: acuerdo.cuotas || null,
      pdfUrl: acuerdo.pdfUrl || null, pdfFirmadoUrl: acuerdo.pdfFirmadoUrl || null
    }),
    [`acuerdosPago/${cicloId}/cambioPendiente`]: null,
    [`acuerdosPago/${cicloId}/acuerdoAnterior`]: null,
    [`acuerdosPago/${cicloId}/montoMensual`]: null,
    [`ciclos/${cicloId}/cambioPrograma`]: null,
    [`ciclos/${cicloId}/historialProgramas/${clave}`]: { programa: cambio.desde, fechaIngreso: ciclo.fechaIngreso || null, hasta: cambio.fechaCambio },
    [`ciclos/${cicloId}/estadoProcesoDesde`]: Date.now(),
    [`ciclos/${cicloId}/acuerdoCerrado`]: true
  };
  ['montoTotal', 'descuento', 'abono', 'fechaAbono', 'metodoAbono', 'traspaso', 'saldoFavor', 'cuotas', 'pdfUrl', 'pdfFirmadoUrl'].forEach(k => {
    cambios[`acuerdosPago/${cicloId}/${k}`] = nuevo[k] || null;
  });
  Object.entries(datos).forEach(([k, v]) => { cambios[`ciclos/${cicloId}/${k}`] = v; });
  const ids = Array.isArray(ciclo.alumnoIds) && ciclo.alumnoIds.length ? ciclo.alumnoIds : [ciclo.alumnoId];
  ids.forEach(id => { cambios[`alumnos/${id}/coachId`] = datos.coachId; });
  return cambios;
}

// Matrícula sin finalizar: no hay contrato firmado que esperar, así que el programa cambia de inmediato y la firma
// sigue sus pasos de siempre con el contrato nuevo.
async function aplicarSinMatricula(cicloId, pendiente, cambio) {
  const [cs, as] = await Promise.all([get(ref(db, `ciclos/${cicloId}`)), get(ref(db, `acuerdosPago/${cicloId}`))]);
  const ciclo = cs.val(); const acuerdo = as.val() || {};
  const contratoGenerado = ['enviado_firma', 'en_revision'].includes(ciclo.estadoProceso);
  const cambios = armarCambios(cicloId, ciclo, acuerdo, pendiente, cambio);
  if (contratoGenerado) Object.assign(cambios, { [`ciclos/${cicloId}/estadoProceso`]: 'enviado_firma', [`ciclos/${cicloId}/estadoProcesoDesde`]: Date.now() });
  else delete cambios[`ciclos/${cicloId}/estadoProcesoDesde`];
  await update(ref(db), cambios);
  if (contratoGenerado) {
    try { await generarPdfAcuerdo(ciclo.alumnoId, cicloId); }
    catch (err) { error('El programa cambió, pero no se generó el PDF. Usa «Regenerar PDF».', err); }
  }
  document.dispatchEvent(new CustomEvent('uneq:recargar-ficha'));
}
