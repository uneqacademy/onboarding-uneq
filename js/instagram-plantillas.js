/* ============================================================
   instagram-plantillas.js — plantillas de carrusel CON FOTOS (dibujadas con código, sin IA)
   ============================================================
   «Clara»: fondo blanco, texto de color y la persona a un lado. «Azul»: cielo estrellado, fotos con la esquina doblada.
   El texto de cada lámina viene del Laboratorio (según ángulo y etapa); aquí solo se decide cómo se ve.
   La primera línea del texto es el título; si viene en un solo párrafo, el título es la primera frase.
   Las fotos y el logo que sube la persona se quedan en su navegador: solo se sube la lámina ya dibujada. */

import { ANCHO, ALTO, normalizarHex } from './instagram-lamina.js';

export const PLANTILLAS_FOTO = [
  { id: 'clara', nombre: 'Clara con fotos', texto: '#1c4190', fondo: '#ffffff' },
  { id: 'azul', nombre: 'Azul con estrellas', texto: '#ffffff', fondo: '#00509b' }
];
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

const fuente = (tam, peso, cursiva) => `${cursiva ? 'italic ' : ''}${peso} ${tam}px "Montserrat", system-ui, sans-serif`;

export function cargarLetraPlantillas() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all(['400', '700', 'italic 700'].map(p => document.fonts.load(`${p} 40px "Montserrat"`, 'AÁñ¿0').catch(() => null)));
}

function lineas(ctx, texto, ancho, tam, peso, cursiva, claves) {
  const salida = [];
  texto.split(/\r?\n/).forEach(parrafo => {
    let linea = [], largo = 0;
    parrafo.split(/\s+/).filter(Boolean).forEach(palabra => {
      const p = claves && esClave(palabra) ? 700 : peso;
      ctx.font = fuente(tam, p, cursiva);
      const w = ctx.measureText(palabra).width, esp = ctx.measureText(' ').width;
      if (linea.length && largo + esp + w > ancho) { salida.push({ linea, largo }); linea = []; largo = 0; }
      largo += (linea.length ? esp : 0) + w;
      linea.push({ palabra, peso: p, w, esp });
    });
    salida.push({ linea, largo });
  });
  return salida;
}

// Título + cuerpo dentro de una caja: achica la letra hasta que todo quepa. Devuelve el rectángulo ocupado.
function escribir(ctx, { titulo, cuerpo }, caja, o, color) {
  const a = o.ajuste;
  let k = 1, t, c, alto, tt, tc;
  for (; ; k -= 0.04) {
    tt = o.titulo * k; tc = o.cuerpo * k;
    t = titulo ? lineas(ctx, o.mayus ? titulo.toUpperCase() : titulo, caja.w, tt * a.escala, 700, o.cursivaTitulo, false) : [];
    c = cuerpo ? lineas(ctx, cuerpo, caja.w, tc * a.escala, o.peso, o.cursiva, true) : [];
    alto = t.length * tt * a.escala * 1.17 + c.length * tc * a.escala * 1.2 + (t.length && c.length ? tc : 0);
    if (alto <= caja.h || k < 0.5) break;
  }
  tt *= a.escala; tc *= a.escala;
  const x0 = caja.x + a.tx;
  let y = caja.y + (caja.h - alto) / 2 + a.ty;
  const arriba = y;
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const pintar = (bloque, tam, inter, cursiva) => bloque.forEach(({ linea, largo }) => {
    let x = o.centro ? x0 + (caja.w - largo) / 2 : x0;
    linea.forEach(p => { ctx.font = fuente(tam, p.peso, cursiva); ctx.fillText(p.palabra, x, y + tam * inter / 2); x += p.w + p.esp; });
    y += tam * inter;
  });
  pintar(t, tt, 1.17, o.cursivaTitulo);
  if (t.length && c.length) y += tc / (a.escala || 1);
  pintar(c, tc, 1.2, o.cursiva);
  return { x: x0, y: arriba, w: caja.w, h: y - arriba };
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

function ponerLogo(ctx, logo, x, y, w, h, centrado) {
  const e = Math.min(w / logo.width, h / logo.height);
  ctx.drawImage(logo, centrado ? x + (w - logo.width * e) / 2 : x, y + (h - logo.height * e) / 2, logo.width * e, logo.height * e);
}

/* Dibuja una lámina (1080x1350). foto = { img, recortada } o null. Devuelve la caja del texto (para arrastrarlo). */
export function dibujarPlantilla(ctx, { plantilla, texto, n, total, colores, foto, logo, ajuste }) {
  const base = PLANTILLAS_FOTO.find(p => p.id === plantilla) || PLANTILLAS_FOTO[0];
  const color = normalizarHex(colores && colores.texto, base.texto);
  const fondo = normalizarHex(colores && colores.fondo, base.fondo);
  const a = { ...AJUSTE_BASE, ...(ajuste || {}) };
  const partes = separarTitulo(texto);
  const portada = n === 0, cierre = total > 1 && n === total - 1;
  let caja, o;

  if (base.id === 'clara') {
    ctx.fillStyle = fondo; ctx.fillRect(0, 0, ANCHO, ALTO);
    if (foto && foto.recortada) recorte(ctx, foto.img, 790, 620, 1210, a);
    else if (foto) fundida(ctx, c => cubrir(c, foto.img, 500, 0, 580, ALTO, a), false, 500, 700);
    caja = foto ? { x: 110, y: 170, w: 480, h: 900 } : { x: 130, y: 190, w: 820, h: 860 };
    o = { titulo: foto ? 63 : 72, cuerpo: foto ? 49 : 52, peso: 400, mayus: true, centro: !foto, ajuste: a };
  } else {
    cielo(ctx, fondo);
    o = { titulo: portada ? 82 : 74, cuerpo: 54, peso: 700, mayus: !cierre, centro: true, ajuste: a, cursiva: !portada, cursivaTitulo: cierre };
    if (!foto) caja = { x: 110, y: 200, w: 860, h: 950 };
    else if (portada || cierre || n === total - 2) {
      if (foto.recortada) recorte(ctx, foto.img, 540, 800, 730, a);
      else fundida(ctx, c => cubrir(c, foto.img, 0, 620, ANCHO, ALTO - 620, a), true, 640, 860);
      caja = { x: 110, y: 90, w: 860, h: 610 };
    } else {
      fotoConEsquina(ctx, foto.img, a);
      caja = { x: 150, y: 880, w: 780, h: 390 };
      o = { ...o, titulo: 50, cuerpo: 48, mayus: false, cursivaTitulo: true };
    }
  }
  const rect = escribir(ctx, partes, caja, o, color);
  if (logo) {
    if (base.id === 'azul') { if (cierre) ponerLogo(ctx, logo, 830, 1170, 200, 90, true); }
    else if (foto) ponerLogo(ctx, logo, 115, 1150, 260, 100, false);
    else ponerLogo(ctx, logo, 400, 1150, 280, 100, true);
  }
  return rect;
}
