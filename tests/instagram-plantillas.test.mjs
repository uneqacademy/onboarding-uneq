import test from 'node:test';
import assert from 'node:assert/strict';
import { separarTitulo, esClave } from '../js/instagram-plantillas.js';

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
