/* ============================================================
   subapp-productos.js — Fase 3: los productos de UNEQ, en orden de escalera de valor
   ============================================================
   estrategias/productosUneq/items: lista ordenada (el primero es la puerta de entrada). La IA la lee como la escalera de
   valor, y el punto A y B de cada producto le dicen a quién hablarle. Se ordenan arrastrando o con las flechas. */

import { db, app } from './firebase-config.js';
import { ref, get, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { escaparHtml } from './util-html.js';

const esc = escaparHtml;
const RUTA = 'estrategias/productosUneq';
const FORMATOS = ['Curso', 'Programa de Acompañamiento', 'Mentoría', 'Evento Online', 'Evento presencial'];
const MONEDAS = ['USD', 'CLP', 'EUR', 'MXN', 'COP', 'PEN', 'ARS'];
const MAX = 30;

export async function leerProductos() {
  return Object.values((await get(ref(db, `${RUTA}/items`))).val() || {}).filter(Boolean);
}

const nuevoId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const opciones = (lista, elegida) => lista.map((v) => `<option${v === elegida ? ' selected' : ''}>${esc(v)}</option>`).join('');

export function montarProductos(caja) {
  let productos = null;
  let cambios = false;
  let arrastrado = null;
  const abiertos = new Set();

  const marcar = () => { cambios = true; const e = caja.querySelector('#sp-estado'); if (e) e.textContent = 'Hay cambios sin guardar.'; };

  const texto = (i, campo, etiqueta, valor, max) => `<label class="fi-campo"><span>${etiqueta}</span><input type="text" maxlength="${max}" data-i="${i}" data-campo="${campo}" value="${esc(valor || '')}"></label>`;
  const largo = (i, campo, etiqueta, valor, max) => `<label class="fi-campo"><span>${etiqueta}</span><textarea rows="3" maxlength="${max}" data-i="${i}" data-campo="${campo}">${esc(valor || '')}</textarea></label>`;

  const htmlProducto = (p, i) => `
    <details class="fi-pregunta sp-producto" data-id="${esc(p.id)}"${abiertos.has(p.id) ? ' open' : ''}>
      <summary><span class="sp-asa" draggable="true" title="Arrastra para reordenar" aria-hidden="true">⠿</span><span class="fi-num">${i + 1}</span><span class="fi-titulo">${esc(p.nombre || 'Producto sin nombre')}</span><span class="fi-chips">${p.formato ? `<span class="fi-chip">${esc(p.formato)}</span>` : ''}</span></summary>
      <div class="fi-cuerpo">
        ${texto(i, 'nombre', 'Nombre del producto', p.nombre, 120)}
        <div class="sp-fila">
          ${texto(i, 'precio', 'Precio', p.precio, 30)}
          <label class="fi-campo"><span>Moneda</span><select data-i="${i}" data-campo="moneda">${opciones(MONEDAS, p.moneda || 'USD')}</select></label>
          <label class="fi-campo"><span>Formato</span><select data-i="${i}" data-campo="formato"><option value="">Elige…</option>${opciones(FORMATOS, p.formato)}</select></label>
          ${texto(i, 'duracion', 'Duración', p.duracion, 80)}
        </div>
        ${largo(i, 'puntoA', 'Punto A: cómo llega el cliente', p.puntoA, 1500)}
        ${largo(i, 'puntoB', 'Punto B: cómo sale', p.puntoB, 1500)}
        ${largo(i, 'incluye', 'Qué incluye (opcional)', p.incluye, 1500)}
        ${largo(i, 'paraquien', 'Para quién es y para quién no (opcional)', p.paraquien, 1000)}
        <div class="fi-acciones">
          <button type="button" class="btn btn--ghost" data-act="subir" data-i="${i}"${i === 0 ? ' disabled' : ''}>↑ Subir</button>
          <button type="button" class="btn btn--ghost" data-act="bajar" data-i="${i}"${i === productos.length - 1 ? ' disabled' : ''}>↓ Bajar</button>
          <button type="button" class="btn btn--ghost" data-act="quitar" data-i="${i}">Eliminar producto</button>
        </div>
      </div>
    </details>`;

  function pintar() {
    caja.innerHTML = `
      <p class="text-soft fi-ayuda">Escalera de valor: el número 1 es el primer peldaño (la puerta de entrada) y el último, el más alto. Arrástralos desde ⠿ para reordenarlos. La IA lee este orden y el punto A y B de cada uno.</p>
      ${productos.length ? productos.map(htmlProducto).join('') : '<p class="text-soft">Todavía no hay productos.</p>'}
      <div class="fi-barra">
        <button type="button" class="btn btn--ghost" data-act="agregar"${productos.length >= MAX ? ' disabled' : ''}>+ Agregar producto</button>
        <button type="button" class="btn btn--primary" data-act="guardar">Guardar productos</button>
        <span class="text-soft" id="sp-estado" aria-live="polite">${cambios ? 'Hay cambios sin guardar.' : ''}</span>
      </div>`;
    caja.querySelectorAll('.sp-producto').forEach((d) => d.addEventListener('toggle', () => { if (d.open) abiertos.add(d.dataset.id); else abiertos.delete(d.dataset.id); }));
  }

  const mover = (de, a) => {
    if (a < 0 || a >= productos.length || de === a) return;
    productos.splice(a, 0, productos.splice(de, 1)[0]);
    cambios = true;
    pintar();
  };

  async function guardar(boton) {
    const estado = caja.querySelector('#sp-estado');
    const sinNombre = productos.find((p) => !String(p.nombre || '').trim());
    if (sinNombre) { abiertos.add(sinNombre.id); pintar(); caja.querySelector('#sp-estado').textContent = 'Cada producto necesita un nombre.'; return; }
    const nombres = productos.map((p) => p.nombre.trim().toLowerCase());
    if (nombres.some((n, i) => nombres.indexOf(n) !== i)) { estado.textContent = 'Hay dos productos con el mismo nombre.'; return; }
    const enviado = productos.map((p) => ({ ...p, nombre: p.nombre.trim() }));
    const antes = JSON.stringify(productos);
    boton.disabled = true;
    estado.textContent = 'Guardando…';
    try {
      await set(ref(db, RUTA), { items: enviado, actualizadoEn: serverTimestamp() });
      cambios = JSON.stringify(productos) !== antes;
      pintar();
      if (!cambios) caja.querySelector('#sp-estado').textContent = 'Guardado ✓';
    } catch (err) {
      console.error('No se pudieron guardar los productos:', err);
      boton.disabled = false;
      estado.textContent = 'No se pudo guardar. Lo que escribiste sigue aquí.';
    }
  }

  const alEscribir = (ev) => {
    const { i, campo } = ev.target.dataset;
    if (!productos || i === undefined || !campo) return;
    productos[Number(i)][campo] = ev.target.value;
    marcar();
    if (campo === 'nombre') ev.target.closest('.sp-producto').querySelector('.fi-titulo').textContent = ev.target.value || 'Producto sin nombre';
  };
  caja.addEventListener('input', alEscribir);
  caja.addEventListener('change', alEscribir);

  caja.addEventListener('click', (ev) => {
    if (ev.target.closest('.sp-asa')) { ev.preventDefault(); return; }
    const b = ev.target.closest('[data-act]');
    if (!b || !productos) return;
    const i = Number(b.dataset.i);
    if (b.dataset.act === 'guardar') guardar(b);
    else if (b.dataset.act === 'subir') mover(i, i - 1);
    else if (b.dataset.act === 'bajar') mover(i, i + 1);
    else if (b.dataset.act === 'agregar') {
      const id = nuevoId();
      productos.push({ id, nombre: '', moneda: 'USD' });
      abiertos.add(id);
      cambios = true;
      pintar();
    } else if (b.dataset.act === 'quitar') {
      if (!confirm(`¿Eliminar «${productos[i].nombre || 'sin nombre'}» de la escalera? Se aplica cuando guardes.`)) return;
      productos.splice(i, 1);
      cambios = true;
      pintar();
    }
  });

  // Arrastrar (con el mouse; en el celular están las flechas).
  const fila = (ev) => ev.target.closest && ev.target.closest('.sp-producto');
  caja.addEventListener('dragstart', (ev) => {
    if (!ev.target.classList || !ev.target.classList.contains('sp-asa')) return;
    arrastrado = fila(ev).dataset.id;
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', arrastrado);
    ev.dataTransfer.setDragImage(fila(ev), 20, 20);
  });
  caja.addEventListener('dragover', (ev) => { if (arrastrado && fila(ev)) ev.preventDefault(); });
  caja.addEventListener('drop', (ev) => {
    const destino = fila(ev);
    if (!arrastrado || !destino) return;
    ev.preventDefault();
    const de = productos.findIndex((p) => p.id === arrastrado);
    const a = productos.findIndex((p) => p.id === destino.dataset.id);
    arrastrado = null;
    mover(de, a);
  });
  caja.addEventListener('dragend', () => { arrastrado = null; });

  caja.innerHTML = '<p class="text-soft">Cargando…</p>';
  // Si no se puede leer lo guardado no se muestra el editor, para no pisarlo.
  (async () => {
    try {
      let lista = await leerProductos();
      if (!lista.length) {   // lo que ya estaba escrito en la ficha «Mi Producto» pasa a ser el primer producto
        const r = await httpsCallable(getFunctions(app), 'laboratorioAbrir', { timeout: 120000 })({ uneq: true });
        const ficha = ((r.data && r.data.fichas) || {}).fase3;
        const por = {};
        Object.values((ficha && !ficha.escalera && ficha.items) || {}).forEach((i) => { if (i && i.respuesta) por[i.id] = i.respuesta; });
        if (por.nombre) {
          const precio = String(por.precio || '');
          lista = [{ id: nuevoId(), nombre: por.nombre.slice(0, 120), precio: precio.slice(0, 30), moneda: 'USD', puntoB: por.transformacion || '', incluye: por.entregable || '', paraquien: por.paraquien || '' }];
          abiertos.add(lista[0].id);
          cambios = true;
        }
      }
      productos = lista;
      pintar();
    } catch (err) {
      console.error('No se pudieron cargar los productos:', err);
      caja.innerHTML = '<p class="text-soft">No se pudieron cargar los productos. Revisa tu conexión y vuelve a abrir la fase.</p>';
    }
  })();

  return { hayCambios: () => cambios };
}
