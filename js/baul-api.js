/* Pedidos del Baúl de Historias y de la Bio de Instagram (laboratorioEstrategia, etapa «baul»). Por ahora solo Alumno Demo. */

import { app } from './firebase-config.js';
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { getFaseDemo } from './demo.js';

let llamar = null;

export async function baulApi(accion, datos) {
  llamar = llamar || httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 120000 });
  const r = await llamar({ etapa: 'baul', accion, faseDemo: getFaseDemo(), ...(datos || {}) });
  return r.data;
}

export const mensajeBaul = (err, porDefecto) => {
  const m = err && err.message ? String(err.message) : '';
  return m && !/^internal$/i.test(m) ? m : porDefecto;
};
