// Plantilla «Registro Webinar»: node --test tests/web-webinar.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { armarPagina, faltan, respuestasIniciales } from '../js/web-webinar.js';

test('trae de la estrategia lo que ya está definido', () => {
  const r = respuestasIniciales({ respuestas: [{ clave: 'nombreSesion', valor: 'Clase' }, { clave: 'fechaWebinar', valor: '2027-01-21T19:00' }, { clave: 'promesa', valor: 'Promesa' }] });
  assert.deepStrictEqual([r.nombre, r.fechaHora, r.bajada], ['Clase', '2027-01-21T19:00', 'Promesa']);
});

test('lo que no se responde no se inventa', () => {
  const p = armarPagina(respuestasIniciales());
  const tipos = p.secciones.map((s) => s.tipo);
  assert.ok(!tipos.includes('testimonios') && !tipos.includes('logos') && !tipos.includes('preguntas'));
  assert.ok(!('termina' in p.secciones[0]));
  assert.ok(faltan(respuestasIniciales()).length > 0);
});

test('un testimonio necesita nombre y texto; una pregunta, respuesta', () => {
  const p = armarPagina({ test1Nombre: 'Ana', test2Nombre: 'Eva', test2Texto: 'Bien', faq1Pregunta: '¿Gratis?', faq2Pregunta: '¿Dura?', faq2Respuesta: '1 hora' });
  assert.deepStrictEqual(p.secciones.find((s) => s.tipo === 'testimonios').items.map((x) => x.nombre), ['Eva']);
  assert.deepStrictEqual(p.secciones.find((s) => s.tipo === 'preguntas').items.map((x) => x.titulo), ['¿Dura?']);
});
