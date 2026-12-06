/* ============================================================
   email-graficos.js — Email Marketing: gráfico de barras en SVG (sin librerías)
   ============================================================ */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// serie: [{ etiqueta, valor }]. Se dibuja a lo ancho; la altura es fija.
export function graficoBarras(serie, { titulo = 'Gráfico', color = '#009fe3' } = {}) {
  const n = serie.length || 1;
  const max = Math.max(1, ...serie.map((p) => p.valor));
  const W = 320; const H = 150; const base = 122; const alto = 96;
  const ancho = W / n;
  const cada = n > 14 ? 5 : n > 8 ? 2 : 1;                      // etiquetas del eje: no todas si son muchas
  const barras = serie.map((p, i) => {
    const h = p.valor ? Math.max(3, (p.valor / max) * alto) : 0;
    const x = i * ancho + ancho * 0.18;
    const w = ancho * 0.64;
    const valor = n <= 14 && p.valor ? `<text x="${x + w / 2}" y="${base - h - 4}" text-anchor="middle" class="em-graf__valor">${p.valor}</text>` : '';
    const eje = (n - 1 - i) % cada === 0 ? `<text x="${x + w / 2}" y="${base + 14}" text-anchor="middle" class="em-graf__eje">${esc(p.etiqueta)}</text>` : '';
    return `<g><title>${esc(p.etiqueta)}: ${p.valor}</title><rect x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${color}"/>${valor}${eje}</g>`;
  }).join('');
  return `<svg class="em-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}" preserveAspectRatio="xMidYMid meet">
    <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="em-graf__base"/>
    <text x="0" y="12" class="em-graf__eje">máx. ${max}</text>${barras}</svg>`;
}
