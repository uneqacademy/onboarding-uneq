import test from 'node:test';
import assert from 'node:assert/strict';
import { separarTitulo, esClave, tipoFoto } from '../js/instagram-plantillas.js';

test('el título es la primera línea o la primera frase', () => {
  assert.deepEqual(separarTitulo('Tu tiempo es limitado\nPero tu aporte no'), { titulo: 'Tu tiempo es limitado', cuerpo: 'Pero tu aporte no' });
  assert.deepEqual(separarTitulo('¿Quieres saber cómo? Comenta ESCALAR.'), { titulo: '¿Quieres saber cómo?', cuerpo: 'Comenta ESCALAR.' });
  assert.deepEqual(separarTitulo('Solo una frase'), { titulo: 'Solo una frase', cuerpo: '' });
});

test('la palabra clave en mayúsculas se destaca', () => {
  assert.ok(esClave('ESCALAR,'));
  assert.ok(!esClave('Comenta'));
  assert.ok(!esClave('tú'));
});

test('cada lámina sabe qué foto pide', () => {
  assert.equal(tipoFoto('clara', 0, 7), 'persona');
  assert.equal(tipoFoto('clara', 1, 7), 'imagen');
  assert.equal(tipoFoto('clara', 6, 7), null);
  assert.equal(tipoFoto('azul', 0, 6), 'fondo');
  assert.equal(tipoFoto('azul', 4, 6), 'emocion');
  assert.equal(tipoFoto('azul', 5, 6), 'centro');
});
