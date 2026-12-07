import test from 'node:test';
import assert from 'node:assert';
import { revisarCorreo } from '../js/email-revision.js';

test('un correo normal no tiene observaciones', () => {
  const r = revisarCorreo({ asunto: 'Clase en vivo este jueves', bloques: [{ tipo: 'texto', texto: 'Hola' }, { tipo: 'boton', texto: 'Ir', enlace: 'https://x.cl' }], html: '<p>hola</p>' });
  assert.deepStrictEqual(r, { avisos: [], kb: 1 });
});
test('avisa de lo que suele terminar en spam', () => {
  const r = revisarCorreo({ asunto: 'GRATIS PARA TI HOY!!', html: 'x'.repeat(95 * 1024), bloques: [
    { tipo: 'imagen', imagen: 'https://x.cl/a.jpg', alt: '' }, { tipo: 'boton', texto: 'Ir', enlace: '' }, { tipo: 'texto', texto: 'https://bit.ly/abc' }] });
  assert.strictEqual(r.avisos.length, 8);
});
