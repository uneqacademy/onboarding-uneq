/* ============================================================
   email-dashboard.js — Email Marketing: pestaña Dashboard
   ============================================================
   Última campaña, cifras de contactos con un gráfico de variable a elección y cifras de correos del mes
   (con la tendencia frente al mes anterior). Todo se calcula con lo que ya está en la base (email-estadisticas.js). */

import { resumenContactos, serieContactos, tarjetasMes, ultimaCampana } from './email-estadisticas.js';
import { graficoBarras } from './email-graficos.js';

const VARIABLES = [['nuevos', 'Nuevos'], ['bajas', 'Bajas'], ['total', 'Total']];
const PERIODOS = [['dias', '30 días'], ['meses', '12 meses']];
const COLORES = { nuevos: '#009fe3', bajas: '#d9534f', total: '#184696' };

export function crearDashboard(h) {
  const { esc, panel, boton } = h;
  let variable = 'nuevos';
  let periodo = 'dias';

  const numero = (n) => Number(n || 0).toLocaleString('es-CL');
  const caja = (valor, nombre, sub = '') => `<div class="em-kpi"><strong>${valor}</strong><span>${nombre}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const fecha = (ms) => new Date(ms).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
  const fichas = (opciones, activa, act) => `<div class="em-segmentos">${opciones.map(([k, n]) => `<button type="button" class="${k === activa ? 'is-active' : ''}" data-act="${act}" data-id="${k}" aria-pressed="${k === activa}">${n}</button>`).join('')}</div>`;

  function htmlTendencia(t) {
    if (t.tendencia === null) return '<small class="em-tend"><span>sin dato del mes pasado</span></small>';
    const clase = t.tendencia > 0 ? 'sube' : t.tendencia < 0 ? 'baja' : 'igual';
    return `<small class="em-tend em-tend--${clase}">${t.tendencia > 0 ? '▲' : t.tendencia < 0 ? '▼' : '='} ${Math.abs(t.tendencia)} % <span>vs. mes pasado</span></small>`;
  }

  function htmlUltima() {
    const u = ultimaCampana(h.datos().correos, h.datos().metricas);
    if (!u) return panel('Última campaña', '<p class="em-vacio">Todavía no has enviado una campaña.</p>');
    const nombre = h.nombreLista(u.listaId);
    const cifras = u.medido
      ? `${caja(numero(u.aperturas), 'Abiertos')}${caja(numero(u.clics), 'Clics')}${caja(`${u.ctor} %`, 'CTOR')}`
      : '<p class="em-ayuda">Esta campaña se envió sin medición de aperturas y clics.</p>';
    return panel('Última campaña', `<div class="em-ultima"><strong>${esc(u.asunto)}</strong><span>${fecha(u.enviadoEn)}${nombre ? ` · ${esc(nombre)}` : ''}</span></div>
      <div class="em-kpis">${caja(numero(u.enviados), 'Enviados', u.fallidos ? `${numero(u.fallidos)} fallidos` : '')}${cifras}</div>
      <div class="em-acciones">${boton('abrir', 'Ver campaña', 'btn--ghost', `data-id="${esc(u.id)}"`)}</div>`);
  }

  function htmlGrafico() {
    const serie = serieContactos(h.datos().contactos, variable, periodo);
    const suma = serie.reduce((s, p) => s + p.valor, 0);
    const nombre = VARIABLES.find(([k]) => k === variable)[1];
    return `${graficoBarras(serie, { titulo: `${nombre} de contactos`, color: COLORES[variable] })}
      <p class="em-ayuda">${variable === 'total' ? `Contactos acumulados al final de cada ${periodo === 'dias' ? 'día' : 'mes'}.` : `${nombre}: ${numero(suma)} en ${periodo === 'dias' ? 'los últimos 30 días' : 'los últimos 12 meses'}.`}</p>`;
  }

  function htmlContactos() {
    const r = resumenContactos(h.datos().contactos);
    return panel('Contactos', `<div class="em-kpis">
        ${caja(numero(r.total), 'Total de contactos', `${numero(r.activos)} activos`)}${caja(numero(r.nuevosHoy), 'Nuevos hoy')}${caja(numero(r.nuevosMes), 'Nuevos en el mes')}
        ${caja(numero(r.nuevos30), 'Nuevos en 30 días')}${caja(numero(r.bajas30), 'Bajas en 30 días')}</div>
      ${fichas(VARIABLES, variable, 'dash-variable')}${fichas(PERIODOS, periodo, 'dash-periodo')}
      <div id="em-grafico">${htmlGrafico()}</div>`);
  }

  function htmlMes() {
    const nombres = { enviados: 'Enviados', aperturas: 'Abiertos', clics: 'Clics', ctor: 'CTOR' };
    const mes = new Date().toLocaleDateString('es-CL', { month: 'long' });
    return panel(`Correos de ${mes}`, `<div class="em-kpis em-kpis--4">${tarjetasMes(h.datos().correos, h.datos().metricas).map((t) => `<div class="em-kpi"><strong>${numero(t.valor)}${t.clave === 'ctor' ? ' %' : ''}</strong><span>${nombres[t.clave]}</span>${htmlTendencia(t)}</div>`).join('')}</div>
      <p class="em-ayuda">Aperturas y clics cuentan en el mes en que se envió cada campaña. Solo se miden los envíos con seguimiento activo.</p>`);
  }

  const repintarGrafico = () => { const el = h.$('#em-grafico'); if (el) el.innerHTML = htmlGrafico(); };
  const marcar = (act, id) => h.caja().querySelectorAll(`[data-act="${act}"]`).forEach((b) => { const si = b.dataset.id === id; b.classList.toggle('is-active', si); b.setAttribute('aria-pressed', String(si)); });

  return {
    html: () => `${htmlUltima()}${htmlContactos()}${htmlMes()}`,
    reiniciar() { variable = 'nuevos'; periodo = 'dias'; },
    acciones: {
      'dash-variable'(b) { variable = b.dataset.id; marcar('dash-variable', variable); repintarGrafico(); },
      'dash-periodo'(b) { periodo = b.dataset.id; marcar('dash-periodo', periodo); repintarGrafico(); }
    }
  };
}
