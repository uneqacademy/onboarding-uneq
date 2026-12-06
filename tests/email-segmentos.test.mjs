import test from 'node:test';
import assert from 'node:assert';
import { coincide, camposFiltro, tipoDeFiltros, operadoresDe, describir, limpiarCondiciones, campanasUsadas } from '../js/email-segmentos.js';

const campos = { pais: { nombre: 'País', tipo: 'texto' }, edad: { nombre: 'Edad', tipo: 'numero' }, nac: { nombre: 'Nacimiento', tipo: 'fecha' }, nivel: { nombre: 'Nivel', tipo: 'opciones', opciones: ['A', 'B'] } };
const filtros = camposFiltro(campos, { activo: 'Activo', baja: 'Baja' }, { l1: { nombre: 'Clase' } }, { c1: { asunto: 'Hola', estado: 'enviado' }, c2: { asunto: 'Borrador', estado: 'borrador' } });
const tipo = tipoDeFiltros(filtros);
const ana = { correo: 'Ana@Gmail.com', nombre: 'Ana', apellido: 'Pérez', estado: 'activo', listas: { l1: true }, creadoEn: new Date(2026, 10, 10).getTime(), permiso: 'Formulario: Clase', datos: { pais: 'Chile', edad: '30', nac: '1990-05-02', nivel: 'A' }, actividad: { aperturas: 3, clics: 1 } };
const beto = { correo: 'beto@x.cl', nombre: 'Beto', estado: 'baja', listas: {}, creadoEn: new Date(2026, 9, 1).getTime(), datos: { pais: 'Perú' } };
const ctx = { envios: { c1: { 'ana@gmail,com': true, 'beto@x,cl': true } }, seguimiento: { c1: { 'ana@gmail,com': { a: 1, c: 2 } } }, ahora: new Date(2026, 11, 6).getTime() };
const ver = (c, clave, conds) => coincide(c, clave, conds, ctx, tipo);
const A = 'ana@gmail,com';
const B = 'beto@x,cl';

test('sin condiciones entran todos', () => assert.ok(ver(ana, A, [])));
test('texto: es, contiene, empieza, termina, vacío y sin tildes', () => {
  assert.ok(ver(ana, A, [{ campo: 'apellido', op: 'es', valor: 'perez' }]));
  assert.ok(ver(ana, A, [{ campo: 'correo', op: 'contiene', valor: 'GMAIL' }]));
  assert.ok(ver(ana, A, [{ campo: 'nombre', op: 'empieza', valor: 'an' }]));
  assert.ok(ver(ana, A, [{ campo: 'nombre', op: 'termina', valor: 'na' }]));
  assert.ok(ver(beto, B, [{ campo: 'apellido', op: 'vacio' }]));
  assert.ok(ver(ana, A, [{ campo: 'apellido', op: 'no_vacio' }]));
  assert.ok(!ver(ana, A, [{ campo: 'nombre', op: 'no_contiene', valor: 'an' }]));
});
test('servidor de correo y campos propios', () => {
  assert.ok(ver(ana, A, [{ campo: 'dominio', op: 'es', valor: 'gmail.com' }]));
  assert.ok(!ver(beto, B, [{ campo: 'dominio', op: 'es', valor: 'gmail.com' }]));
  assert.ok(ver(ana, A, [{ campo: 'campo:pais', op: 'es', valor: 'Chile' }]));
  assert.ok(ver(ana, A, [{ campo: 'campo:nivel', op: 'es', valor: 'A' }]));
});
test('números', () => {
  assert.ok(ver(ana, A, [{ campo: 'campo:edad', op: 'mayor_igual', valor: '30' }]));
  assert.ok(!ver(ana, A, [{ campo: 'campo:edad', op: 'menor', valor: '30' }]));
  assert.ok(ver(ana, A, [{ campo: 'abiertas', op: 'mayor', valor: '2' }]));
  assert.ok(ver(beto, B, [{ campo: 'clics', op: 'es', valor: '0' }]));
});
test('fechas', () => {
  assert.ok(ver(ana, A, [{ campo: 'alta', op: 'ultimos', valor: '30' }]));
  assert.ok(!ver(beto, B, [{ campo: 'alta', op: 'ultimos', valor: '30' }]));
  assert.ok(ver(ana, A, [{ campo: 'campo:nac', op: 'antes', valor: '2000-01-01' }]));
  assert.ok(ver(ana, A, [{ campo: 'campo:nac', op: 'es', valor: '1990-05-02' }]));
  assert.ok(ver(ana, A, [{ campo: 'alta', op: 'despues', valor: '2026-11-01' }]));
});
test('estado y lista', () => {
  assert.ok(ver(ana, A, [{ campo: 'estado', op: 'es', valor: 'activo' }]));
  assert.ok(ver(beto, B, [{ campo: 'estado', op: 'no_es', valor: 'activo' }]));
  assert.ok(ver(ana, A, [{ campo: 'lista', op: 'es', valor: 'l1' }]));
  assert.ok(ver(beto, B, [{ campo: 'lista', op: 'no_es', valor: 'l1' }]));
});
test('acciones en una campaña', () => {
  assert.ok(ver(ana, A, [{ campo: 'campana', op: 'abrio', valor: 'c1' }]));
  assert.ok(ver(ana, A, [{ campo: 'campana', op: 'clic', valor: 'c1' }]));
  assert.ok(ver(beto, B, [{ campo: 'campana', op: 'recibio', valor: 'c1' }]));
  assert.ok(ver(beto, B, [{ campo: 'campana', op: 'no_abrio', valor: 'c1' }]));
  assert.ok(!ver(beto, B, [{ campo: 'campana', op: 'abrio', valor: 'c1' }]));
  assert.ok(ver(beto, B, [{ campo: 'campana', op: 'no_recibio', valor: 'c9' }]));
});
test('«y» liga más fuerte que «o»', () => {
  const conds = [{ campo: 'estado', op: 'es', valor: 'baja' }, { c: 'y', campo: 'dominio', op: 'es', valor: 'gmail.com' }, { c: 'o', campo: 'nombre', op: 'es', valor: 'Ana' }];
  assert.ok(ver(ana, A, conds));      // (baja y gmail) o Ana → Ana
  assert.ok(!ver(beto, B, conds));    // baja pero no gmail, y no es Ana
  const solo = [{ campo: 'estado', op: 'es', valor: 'baja' }, { c: 'o', campo: 'estado', op: 'es', valor: 'activo' }];
  assert.ok(ver(ana, A, solo) && ver(beto, B, solo));
});
test('operadores, descripción y limpieza', () => {
  assert.ok(operadoresDe('texto').length >= 8 && operadoresDe('lista')[0][1] === 'está en');
  assert.strictEqual(describir([{ campo: 'lista', op: 'es', valor: 'l1' }, { c: 'o', campo: 'campana', op: 'abrio', valor: 'c1' }], filtros, { l1: { nombre: 'Clase' } }, { c1: { asunto: 'Hola' } }), 'Lista está en «Clase» o Contacto abrió «Hola»');
  assert.deepStrictEqual(limpiarCondiciones([{ c: 'x', campo: 'nombre', op: 'vacio', valor: 'zz' }, { campo: '', op: 'es' }]), [{ c: 'y', campo: 'nombre', op: 'vacio', valor: '' }]);
  assert.deepStrictEqual(campanasUsadas([{ campo: 'campana', valor: 'c1' }, { campo: 'campana', valor: 'c1' }, { campo: 'nombre' }]), ['c1']);
  assert.ok(!filtros.find((f) => f.id === 'campana').opciones.some(([id]) => id === 'c2'));
});
