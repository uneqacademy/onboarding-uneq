/* Texto de un carrusel escrito como «Lámina 1: …», «Lámina 2: …» ⇄ láminas para dibujarlas.
   Lo que vaya antes de la primera lámina se conserva como encabezado; «Texto de la publicación:» es el pie del post. */

const LAMINA = /^\s*(?:[*#>-]+\s*)?l[áa]mina\s*\d+\s*(?:\([^)]*\))?\s*(?:\*\*)?\s*[:.–—-]\s*(?:\*\*\s*)?/i;
const PIE = /^\s*(?:texto de la publicaci[óo]n|caption|descripci[óo]n)\s*:\s*/i;

export function leerCarrusel(texto) {
  const encabezado = [], laminas = [], pie = [];
  let destino = encabezado;
  String(texto || '').split(/\r?\n/).forEach((linea) => {
    if (LAMINA.test(linea)) { destino = [linea.replace(LAMINA, '')]; laminas.push(destino); return; }
    if (laminas.length && PIE.test(linea)) { pie.push(linea.replace(PIE, '')); destino = pie; return; }
    destino.push(linea);
  });
  const unir = (lineas) => lineas.join('\n').trim();
  return { encabezado: unir(encabezado), laminas: laminas.map(unir).filter(Boolean), descripcion: unir(pie) };
}

export function escribirCarrusel({ encabezado, laminas, descripcion }) {
  return [
    encabezado,
    (laminas || []).map((t, n) => `Lámina ${n + 1}: ${t}`).join('\n'),
    descripcion ? `Texto de la publicación: ${descripcion}` : ''
  ].filter(Boolean).join('\n\n');
}
