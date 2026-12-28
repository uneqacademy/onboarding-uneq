/* ============================================================
   instagram-disenos.js — el diseño guardado de cada carrusel
   ============================================================
   «Guardar» deja en este navegador (IndexedDB, porque lleva fotos) la plantilla, colores, textos con formato,
   fotos, logo, posiciones y las láminas ya dibujadas para la vista previa. Los textos además van a la base. */

const BASE = 'uneqDisenos', TABLA = 'disenos';

function abrir() {
  return new Promise((ok, mal) => {
    const p = indexedDB.open(BASE, 1);
    p.onupgradeneeded = () => p.result.createObjectStore(TABLA);
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}

async function operar(modo, accion) {
  const db = await abrir();
  try {
    return await new Promise((ok, mal) => {
      const t = db.transaction(TABLA, modo);
      const p = accion(t.objectStore(TABLA));
      t.oncomplete = () => ok(p.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  } finally { db.close(); }
}

export async function leerDiseno(clave) {
  if (!clave) return null;
  try { return (await operar('readonly', s => s.get(clave))) || null; }
  catch (err) { console.error('Instagram: no se pudo leer el diseño guardado:', err); return null; }
}

export const guardarDiseno = (clave, datos) => operar('readwrite', s => s.put(datos, clave));

// Los textos con los que se guardó el diseño: si la propuesta cambia (p. ej. la IA la ajusta), esos textos mandan.
export const firmaDe = (pieza) => JSON.stringify([pieza.laminas || [], pieza.descripcion || '']);
