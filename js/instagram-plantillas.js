/* ============================================================
   instagram-plantillas.js — plantillas de carrusel CON FOTOS (dibujadas con código, sin IA)
   ============================================================
   También escribe el texto con formato de las plantillas simples (Degradado, Claro y Oscuro), que no llevan foto.
   «Clara»: fondo blanco, texto de color y la persona a un lado. «Azul»: cielo estrellado, fotos con la esquina doblada.
   El texto de cada lámina viene del Laboratorio (según ángulo y etapa); aquí solo se decide cómo se ve.
   La primera línea del texto es el título; si viene en un solo párrafo, el título es la primera frase.
   Las fotos y el logo que sube la persona se quedan en su navegador: solo se sube la lámina ya dibujada. */

import { ANCHO, ALTO, FUENTES, PLANTILLAS, CAJA_SIMPLE, normalizarHex, acentoLegible, colorTextoSobre, dibujarFondo } from './instagram-lamina.js';

export const PLANTILLAS_FOTO = [
  { id: 'clara', nombre: 'Clara con fotos', texto: '#1c4190', fondo: '#ffffff' },
  { id: 'azul', nombre: 'Azul con estrellas', texto: '#ffffff', fondo: '#00509b' }
];
// Colores de una plantilla: los suyos de fábrica, los de la paleta de la persona y, encima, lo que ajuste en el editor.
export function coloresDePlantilla(id, paleta, manual) {
  const base = PLANTILLAS_FOTO.find(p => p.id === id) || PLANTILLAS_FOTO[0];
  const [principal, destacado, apoyo] = paleta || [];
  const m = manual || {};
  const fondo = m.fondo || (base.id === 'azul' && principal) || base.fondo;
  const auto = !principal ? base.texto : base.id === 'azul' ? colorTextoSobre(fondo).toLowerCase() : acentoLegible(principal, fondo);
  const texto = m.texto || auto;
  const legible = (c) => (c ? acentoLegible(c, fondo) : '');
  return { texto, fondo, destacado: legible(destacado), cuerpo: !m.texto && base.id === 'clara' ? legible(apoyo) : '', titulo: !m.texto && base.id === 'azul' ? legible(apoyo) : '' };
}

export const esSimple = (id) => PLANTILLAS.some(p => p.id === id);

export const AJUSTE_BASE = { tx: 0, ty: 0, escala: 1, fx: 0, fy: 0, zoom: 1 };

export function separarTitulo(texto) {
  const t = String(texto || '').trim();
  const salto = t.indexOf('\n');
  if (salto > 0) return { titulo: t.slice(0, salto).trim(), cuerpo: t.slice(salto + 1).trim() };
  const m = t.match(/^(.{2,90}?[.?!:…])\s+(.+)$/);
  return m ? { titulo: m[1], cuerpo: m[2] } : { titulo: t, cuerpo: '' };
}

// Las palabras escritas en MAYÚSCULAS dentro del cuerpo (la palabra clave a comentar) salen en negrita.
export const esClave = (palabra) => { const l = palabra.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, ''); return l.length >= 3 && l === l.toUpperCase(); };

const fuente = (tam, t) => `${t.cursiva ? 'italic ' : ''}${t.negrita ? 700 : 400} ${tam}px "${t.letra || 'Montserrat'}", system-ui, sans-serif`;

export function cargarLetraPlantillas() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all(['Montserrat', 'Sora', 'Inter'].flatMap(f => ['400', '700', 'italic 400', 'italic 700']
    .map(p => document.fonts.load(`${p} 40px "${f}"`, 'AÁñ¿0').catch(() => null))));
}

// Cómo se ve el texto de cada lámina si la persona no le cambia nada.
export function estiloTexto(plantilla, n, total) {
  if (plantilla !== 'azul') return { mayus: true, negritaCuerpo: false, cursivaCuerpo: false, cursivaTitulo: false };
  const portada = n === 0, cierre = total > 1 && n === total - 1, marco = tipoFoto(plantilla, n, total) === 'marco';
  return { mayus: !cierre && !marco, negritaCuerpo: true, cursivaCuerpo: !portada, cursivaTitulo: cierre || marco };
}

// Qué foto pide cada lámina (null = lámina de solo texto).
export function tipoFoto(plantilla, n, total) {
  if (esSimple(plantilla)) return null;
  const cierre = total > 1 && n === total - 1;
  if (plantilla === 'azul') return cierre ? 'centro' : n === 0 ? 'fondo' : n === total - 2 ? 'emocion' : 'marco';
  if (cierre) return null;
  return n === 1 ? 'imagen' : n === 0 || n % 2 === 1 ? 'persona' : null;
}

// Párrafos a partir del texto plano, con el estilo de la plantilla.
export function parrafosDe(texto, plantilla, n, total) {
  const { titulo, cuerpo } = separarTitulo(texto);
  const e = estiloTexto(plantilla, n, total);
  const palabras = (l) => l.split(/(\s+)/).map(t => ({ t, negrita: e.negritaCuerpo || esClave(t), cursiva: e.cursivaCuerpo }));
  return [{ tramos: [{ t: titulo, negrita: true, cursiva: e.cursivaTitulo, mayus: e.mayus }] },
    ...cuerpo.split(/\r?\n/).filter(Boolean).map(l => ({ tramos: palabras(l) }))];
}

// En las plantillas simples todo el texto es igual: un párrafo por línea, con la letra de la marca.
export function parrafosSimples(texto, letra) {
  const lineasTexto = String(texto || '').split(/\r?\n/).filter(l => l.trim());
  return (lineasTexto.length ? lineasTexto : ['']).map(l => ({ tramos: [{ t: l, negrita: true, letra }] }));
}

// Parte los tramos de un párrafo en palabras (una palabra puede tener letras con distinto formato).
function palabrasDe(tramos) {
  const palabras = [];
  let abierta = false;
  tramos.forEach(tr => tr.t.split(/([ \t\n\r]+)/).forEach(pedazo => {
    if (!pedazo) return;
    if (/^[ \t\n\r]+$/.test(pedazo)) { abierta = false; return; }
    if (!abierta) { palabras.push([]); abierta = true; }
    palabras[palabras.length - 1].push({ ...tr, t: tr.mayus ? pedazo.toUpperCase() : pedazo });
  }));
  return palabras;
}

function lineas(ctx, parrafo, ancho, base) {
  const salida = [];
  let linea = [], largo = 0, alto = 0;
  const cerrar = () => { salida.push({ linea, largo, alto: alto || base }); linea = []; largo = 0; alto = 0; };
  palabrasDe(parrafo.tramos).forEach(segs => {
    let w = 0, h = 0;
    segs.forEach(g => { g.px = base * (g.tam || 1); ctx.font = fuente(g.px, g); g.w = ctx.measureText(g.t).width; w += g.w; h = Math.max(h, g.px); });
    ctx.font = fuente(segs[0].px, segs[0]);
    const esp = ctx.measureText(' ').width;
    if (linea.length && largo + esp + w > ancho) cerrar();
    largo += (linea.length ? esp : 0) + w;
    alto = Math.max(alto, h);
    linea.push({ segs, w, esp });
  });
  cerrar();
  return salida;
}

// Título + cuerpo dentro de una caja: achica la letra hasta que todo quepa. Devuelve el rectángulo ocupado.
function escribir(ctx, parrafos, caja, o, color, tonos = {}) {
  const a = o.ajuste;
  let k = 1, bloques, alto;
  for (; ; k -= 0.04) {
    bloques = parrafos.map((p, i) => ({ alinear: p.alinear || (o.centro ? 'center' : 'left'), inter: i ? 1.2 : 1.17, lineas: lineas(ctx, p, caja.w, (i ? o.cuerpo : o.titulo) * k * a.escala) }));
    alto = bloques.reduce((t, b) => t + b.lineas.reduce((x, l) => x + l.alto * b.inter, 0), 0) + (bloques.length > 1 && !o.seguido ? o.cuerpo * k : 0);
    if (alto <= caja.h || k < 0.5) break;
  }
  const x0 = caja.x + a.tx;
  let y = caja.y + (caja.h - alto) / 2 + a.ty;
  const arriba = y;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const palabras = [];   // dónde quedó cada palabra, para poder tocarla en la lámina
  bloques.forEach((b, i) => {
    if (i === 1 && !o.seguido) y += o.cuerpo * k;
    b.lineas.forEach(({ linea, largo, alto: h }) => {
      let x = b.alinear === 'center' ? x0 + (caja.w - largo) / 2 : b.alinear === 'right' ? x0 + caja.w - largo : x0;
      const medio = y + h * b.inter / 2;
      linea.forEach((p, j) => {
        const siguiente = linea[j + 1];
        palabras.push({ x, y, w: p.w, h: h * b.inter });
        p.segs.forEach((g, s) => {
          const extra = s === p.segs.length - 1 && siguiente ? p.esp : 0;
          if (g.resalte) { ctx.fillStyle = g.resalte; ctx.fillRect(x, medio - g.px * 0.58, g.w + (siguiente && siguiente.segs[0].resalte ? extra : 0), g.px * 1.16); }
          ctx.fillStyle = g.color || (i && tonos.destacado && esClave(g.t) && tonos.destacado) || (i ? tonos.cuerpo : tonos.titulo) || color; ctx.font = fuente(g.px, g); ctx.fillText(g.t, x, medio);
          if (g.subrayado) ctx.fillRect(x, medio + g.px * 0.44, g.w + (siguiente && siguiente.segs[0].subrayado ? extra : 0), Math.max(2, g.px * 0.07));
          x += g.w;
        });
        x += p.esp;
      });
      y += h * b.inter;
    });
  });
  return { x: x0, y: arriba, w: caja.w, h: y - arriba, palabras };
}

// Fotos de ejemplo (dibujadas): muestran dónde va cada foto y de qué tipo. NUNCA se descargan ni se publican.
const ejemplos = {};
export function fotoEjemplo(tipo) {
  if (ejemplos[tipo]) return ejemplos[tipo];
  const medidas = { persona: [620, 1100], centro: [800, 720], imagen: [580, 1350], fondo: [1080, 730], emocion: [1080, 730], marco: [707, 709] };
  const [w, h] = medidas[tipo];
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = cv.getContext('2d');
  const silueta = (x, abajo, e) => {
    c.fillStyle = '#aab2c2';
    c.beginPath(); c.arc(x, abajo - 560 * e, 105 * e, 0, 7); c.fill();
    c.beginPath(); c.moveTo(x - 230 * e, abajo); c.quadraticCurveTo(x - 240 * e, abajo - 430 * e, x, abajo - 440 * e);
    c.quadraticCurveTo(x + 240 * e, abajo - 430 * e, x + 230 * e, abajo); c.fill();
  };
  const paisaje = (x, y) => {
    c.fillStyle = '#9aa3b5';
    c.beginPath(); c.arc(x + 70, y - 80, 38, 0, 7); c.fill();
    c.beginPath(); c.moveTo(x - 150, y + 60); c.lineTo(x - 40, y - 70); c.lineTo(x + 25, y + 5); c.lineTo(x + 70, y - 35); c.lineTo(x + 150, y + 60); c.fill();
  };
  const letrero = (x, y, textos) => {
    c.font = 'bold 34px "Montserrat", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const ancho = Math.max(...textos.map(t => c.measureText(t).width)) + 48;
    c.fillStyle = 'rgba(255,255,255,.94)'; c.fillRect(x - ancho / 2, y - 14 - textos.length * 22, ancho, textos.length * 44 + 28);
    c.fillStyle = '#2f3852'; textos.forEach((t, i) => c.fillText(t, x, y + (i - (textos.length - 1) / 2) * 44));
  };
  if (tipo === 'persona') { silueta(w / 2, h, 1.35); letrero(w / 2, h - 300, ['TU FOTO', 'sin fondo (PNG)']); }
  else if (tipo === 'centro') { silueta(w / 2 - 140, h, 1); silueta(w / 2 + 140, h, 1); letrero(w / 2, h - 180, ['TÚ (o tu equipo)', 'sin fondo (PNG)']); }
  else {
    c.fillStyle = '#d5d9e2'; c.fillRect(0, 0, w, h);
    const x = tipo === 'imagen' ? 340 : w / 2, y = tipo === 'imagen' ? 640 : h / 2 + (tipo === 'marco' ? -40 : 30);
    paisaje(x, y);
    letrero(x, y + 160, { imagen: ['IMAGEN DE', 'tu idea'], fondo: ['FOTO DE TU TRABAJO'], emocion: ['FOTO QUE TRANSMITA', 'la emoción'], marco: ['FOTO DE APOYO', 'manos, escritorio…'] }[tipo]);
  }
  ejemplos[tipo] = { img: cv, recortada: tipo === 'persona' || tipo === 'centro' };
  return ejemplos[tipo];
}

// Foto que llena un rectángulo (recorta lo que sobra); el zoom y el desplazamiento los pone la persona.
function cubrir(ctx, img, x, y, w, h, a) {
  const e = Math.max(w / img.width, h / img.height) * a.zoom;
  const iw = img.width * e, ih = img.height * e;
  ctx.drawImage(img, x + (w - iw) / 2 + a.fx, y + (h - ih) / 2 + a.fy, iw, ih);
}
// Foto sin fondo (persona recortada): apoyada abajo.
function recorte(ctx, img, centroX, anchoMax, altoMax, a) {
  const e = Math.min(anchoMax / img.width, altoMax / img.height) * a.zoom;
  const w = img.width * e, h = img.height * e;
  ctx.drawImage(img, centroX - w / 2 + a.fx, ALTO - h + a.fy, w, h);
}
// Foto con un borde que se desvanece: (desde → hasta) en horizontal o vertical.
function fundida(ctx, pintar, vertical, desde, hasta) {
  const capa = Object.assign(document.createElement('canvas'), { width: ANCHO, height: ALTO });
  const c = capa.getContext('2d');
  pintar(c);
  c.globalCompositeOperation = 'destination-in';
  const g = vertical ? c.createLinearGradient(0, desde, 0, hasta) : c.createLinearGradient(desde, 0, hasta, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
  c.fillStyle = g; c.fillRect(0, 0, ANCHO, ALTO);
  ctx.drawImage(capa, 0, 0);
}

function cielo(ctx, color) {
  let s = 7; const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = color; ctx.fillRect(0, 0, ANCHO, ALTO);
  for (let i = 0; i < 70; i++) {
    const x = azar() * ANCHO, y = azar() * ALTO, r = 90 + azar() * 230;
    const tono = azar() > 0.5 ? '0,10,50' : '120,190,255';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${tono},.13)`); g.addColorStop(1, `rgba(${tono},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 520; i++) {
    ctx.fillStyle = `rgba(200,230,255,${0.12 + azar() * 0.45})`;
    ctx.beginPath(); ctx.arc(azar() * ANCHO, azar() * ALTO, azar() * azar() * 2.6 + 0.4, 0, 7); ctx.fill();
  }
}

function fotoConEsquina(ctx, img, a) {
  ctx.save();
  ctx.beginPath(); ctx.moveTo(185, 112); ctx.lineTo(892, 112); ctx.lineTo(892, 590);
  ctx.quadraticCurveTo(875, 665, 800, 712); ctx.quadraticCurveTo(720, 790, 600, 821); ctx.lineTo(185, 821); ctx.closePath();
  ctx.shadowColor = 'rgba(0,15,50,.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14; ctx.fillStyle = '#dfe3ea'; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.clip();
  cubrir(ctx, img, 185, 112, 707, 709, a);
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.moveTo(893, 586); ctx.quadraticCurveTo(872, 668, 747, 640);
  ctx.quadraticCurveTo(765, 745, 600, 821); ctx.quadraticCurveTo(720, 790, 800, 712); ctx.quadraticCurveTo(875, 665, 893, 586);
  const g = ctx.createLinearGradient(747, 640, 830, 720); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b9bfc8');
  ctx.fillStyle = g; ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 14; ctx.fill();
  ctx.restore();
}

// Dibuja el logo (o el recuadro «TU LOGO») y devuelve dónde quedó, para poder arrastrarlo.
function ponerLogo(ctx, logo, [x, y, w, h], centrado, ajuste) {
  const a = { x: 0, y: 0, z: 1, ...(ajuste || {}) };
  const e = logo ? Math.min(w / logo.width, h / logo.height) : 1;
  const lw = (logo ? logo.width * e : 220) * a.z, lh = (logo ? logo.height * e : 90) * a.z;
  const lx = (centrado ? x + (w - lw) / 2 : x) + a.x, ly = y + (h - lh) / 2 + a.y;
  if (logo) ctx.drawImage(logo, lx, ly, lw, lh);
  else {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(lx, ly, lw, lh);
    ctx.setLineDash([12, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#7b849a'; ctx.strokeRect(lx, ly, lw, lh);
    ctx.fillStyle = '#2f3852'; ctx.font = `bold ${30 * a.z}px "Montserrat", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TU LOGO', lx + lw / 2, ly + lh / 2);
    ctx.restore();
  }
  return { x: lx, y: ly, w: lw, h: lh };
}

/* Dibuja una lámina (1080x1350).
   foto: { img, recortada } = subida por la persona · null = sin foto · undefined = todavía no sube (con «ejemplo» se
   muestra la de muestra). Devuelve las cajas del texto y del logo, para poder arrastrarlos. */
export function dibujarPlantilla(ctx, { plantilla, texto, parrafos, n, total, colores, foto, logo, logoAjuste, ejemplo, ajuste, marca }) {
  if (esSimple(plantilla)) {
    const p = dibujarFondo(ctx, { n, total, marca, plantilla });
    const tam = n === 0 ? 100 : total > 1 && n === total - 1 ? 78 : 66;
    const escritoSimple = parrafos && parrafos.length ? parrafos : parrafosSimples(texto, FUENTES[marca && marca.fuente] || FUENTES.sora);
    const rectSimple = escribir(ctx, escritoSimple, CAJA_SIMPLE, { titulo: tam, cuerpo: tam, seguido: true, ajuste: { ...AJUSTE_BASE, ...(ajuste || {}) } }, p.texto);
    const logoSimple = logo ? ponerLogo(ctx, logo, [400, 1150, 280, 100], true, logoAjuste) : null;
    return { texto: rectSimple, logo: logoSimple, palabras: rectSimple.palabras };
  }
  const base = PLANTILLAS_FOTO.find(p => p.id === plantilla) || PLANTILLAS_FOTO[0];
  const color = normalizarHex(colores && colores.texto, base.texto);
  const fondo = normalizarHex(colores && colores.fondo, base.fondo);
  const a = { ...AJUSTE_BASE, ...(ajuste || {}) };
  const escrito = parrafos && parrafos.length ? parrafos : parrafosDe(texto, base.id, n, total);
  const portada = n === 0, cierre = total > 1 && n === total - 1;
  const tipo = tipoFoto(base.id, n, total);
  if (foto === undefined) foto = ejemplo && tipo ? fotoEjemplo(tipo) : null;
  let caja, o;

  if (base.id === 'clara') {
    ctx.fillStyle = fondo; ctx.fillRect(0, 0, ANCHO, ALTO);
    if (foto && foto.recortada) recorte(ctx, foto.img, 790, 620, 1210, a);
    else if (foto) fundida(ctx, c => cubrir(c, foto.img, 500, 0, 580, ALTO, a), false, 500, 700);
    caja = foto ? { x: 110, y: 170, w: 480, h: 900 } : { x: 130, y: 190, w: 820, h: 860 };
    o = { titulo: foto ? 63 : 72, cuerpo: foto ? 49 : 52, centro: !foto, ajuste: a };
  } else {
    cielo(ctx, fondo);
    o = { titulo: portada ? 82 : 74, cuerpo: 54, centro: true, ajuste: a };
    if (!foto) caja = { x: 110, y: 200, w: 860, h: 950 };
    else if (portada || cierre || n === total - 2) {
      if (foto.recortada) recorte(ctx, foto.img, 540, 800, 730, a);
      else fundida(ctx, c => cubrir(c, foto.img, 0, 620, ANCHO, ALTO - 620, a), true, 640, 860);
      caja = { x: 110, y: 90, w: 860, h: 610 };
    } else {
      fotoConEsquina(ctx, foto.img, a);
      caja = { x: 150, y: 880, w: 780, h: 390 };
      o = { ...o, titulo: 50, cuerpo: 48 };
    }
  }
  const rect = escribir(ctx, escrito, caja, o, color, colores || {});
  let cajaLogo = null;
  if (logo || ejemplo) {
    if (base.id === 'azul') { if (cierre) cajaLogo = ponerLogo(ctx, logo, [830, 1170, 200, 90], true, logoAjuste); }
    else if (foto) cajaLogo = ponerLogo(ctx, logo, [115, 1150, 260, 100], false, logoAjuste);
    else cajaLogo = ponerLogo(ctx, logo, [400, 1150, 280, 100], true, logoAjuste);
  }
  return { texto: rect, logo: cajaLogo, palabras: rect.palabras };
}
