import test from 'node:test';
import assert from 'node:assert';
import { resumenContactos, serieContactos, correosMes, tendencia, tarjetasMes, ultimaCampana, promedios, cifrasLista } from '../js/email-estadisticas.js';

const ahora = new Date(2026, 11, 6, 15).getTime();   // 6-dic-2026
const dia = (d, m = 11) => new Date(2026, m, d, 10).getTime();
const contactos = {
  a: { estado: 'activo', creadoEn: dia(6), listas: { l1: true }, actividad: { aperturas: 2, clics: 1 } },
  b: { estado: 'activo', creadoEn: dia(2), listas: { l1: true }, actividad: { aperturas: 1, clics: 0 } },
  c: { estado: 'baja', creadoEn: dia(20, 10), estadoEn: dia(3), listas: { l1: true } },
  d: { estado: 'activo', creadoEn: dia(1, 9), listas: {} },
  e: { estado: 'baja', creadoEn: dia(1, 8) }       // baja sin fecha: no cuenta en 30 días
};
const correos = {
  c1: { resultado: { enviados: 100 }, enviadoEn: dia(4), seguimiento: true, listaId: 'l1', asunto: 'Dic' },
  c2: { resultado: { enviados: 50 }, enviadoEn: dia(20, 10), seguimiento: true, asunto: 'Nov' },
  c3: { resultado: { enviados: 40 }, enviadoEn: dia(10, 10), asunto: 'Nov sin medir' },
  c4: { estado: 'borrador', asunto: 'x' }
};
const metricas = { c1: { aperturas: 40, clics: 10 }, c2: { aperturas: 10, clics: 5 } };

test('resumen de contactos', () => {
  assert.deepStrictEqual(resumenContactos(contactos, ahora), { total: 5, activos: 3, nuevosHoy: 1, nuevosMes: 2, nuevos30: 3, bajas30: 1 });
});
test('series para el gráfico', () => {
  const dias = serieContactos(contactos, 'nuevos', 'dias', ahora);
  assert.strictEqual(dias.length, 30);
  assert.strictEqual(dias[29].valor, 1);
  assert.strictEqual(dias.reduce((s, x) => s + x.valor, 0), 3);
  const meses = serieContactos(contactos, 'total', 'meses', ahora);
  assert.strictEqual(meses.length, 12);
  assert.strictEqual(meses[11].valor, 5);
  assert.strictEqual(meses[10].valor, 3);
  assert.strictEqual(serieContactos(contactos, 'bajas', 'meses', ahora)[11].valor, 1);
});
test('correos del mes y tendencia', () => {
  assert.deepStrictEqual(correosMes(correos, metricas, ahora), { enviados: 100, aperturas: 40, clics: 10, campanas: 1, ctor: 25 });
  const ant = correosMes(correos, metricas, ahora, -1);
  assert.deepStrictEqual([ant.enviados, ant.aperturas, ant.clics, ant.ctor], [90, 10, 5, 50]);
  assert.strictEqual(tendencia(100, 90), 11);
  assert.strictEqual(tendencia(5, 0), null);
  assert.deepStrictEqual(tarjetasMes(correos, metricas, ahora).map((t) => t.tendencia), [11, 300, 100, -50]);
});
test('última campaña, promedios y cifras de una lista', () => {
  const u = ultimaCampana(correos, metricas);
  assert.deepStrictEqual([u.id, u.enviados, u.aperturas, u.clics, u.ctor], ['c1', 100, 40, 10, 25]);
  assert.strictEqual(ultimaCampana({ x: { asunto: 'a' } }, {}), null);
  const p = promedios(correos, metricas, contactos, ahora);
  assert.strictEqual(p.campanas, 2);
  assert.strictEqual(p.apertura, 30);   // (40% + 20%) / 2
  assert.strictEqual(p.clic, 10);       // (10% + 10%) / 2
  assert.strictEqual(p.meses, 4);
  assert.strictEqual(p.suscritosMes, 1.3);
  assert.strictEqual(p.desuscritosMes, 0.3);
  assert.deepStrictEqual(cifrasLista(contactos, 'l1'), { contactos: 3, activos: 2, abiertos: 2, clickeados: 1 });
});
