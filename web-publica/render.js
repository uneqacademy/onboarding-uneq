/* ============================================================
   render.js — Dibuja una página de «Creación de WEB»
   ============================================================
   Lo usan el sitio público (web.somosuneq.com) y la vista previa de la app: un solo dibujante para que se vean igual.
   Una página es DATOS, nunca HTML: {titulo, tema, formulario, secciones:[{tipo, …}]}. Todo texto entra con textContent y
   los enlaces, videos e imágenes se validan aquí, así nada escrito (por una persona o por la IA) se ejecuta.
   La función web-paginas-ia.js (repo de funciones) entrega esta misma forma. */

import { ponerTexto, quitarMarcas } from './formato.js';

export const TIPOS_SECCION = {
  portada: 'Portada', video: 'Video', formulario: 'Formulario de registro', lista: 'Puntos', texto: 'Texto', agenda: 'Calendario',
  clases: 'Clases', precio: 'Precio', preguntas: 'Preguntas frecuentes', llamado: 'Llamado a la acción', pie: 'Pie de página',
  barra: 'Barra superior', logos: 'Logos y prueba social', perfil: 'Quién lo dicta', testimonios: 'Testimonios',
  documento: 'Documento'   // solo las páginas legales
};

// Páginas legales: viven siempre en web.somosuneq.com y toda página las enlaza sola. Sus textos se editan en Configuración.
export const LEGALES = [
  { slug: 'terminos', nombre: 'Términos y Condiciones' },
  { slug: 'privacidad', nombre: 'Política de Privacidad' },
  { slug: 'cookies', nombre: 'Política de Cookies' }
];
// Una línea del pie que solo nombra esas páginas sobra: los enlaces de verdad se agregan solos.
const SOLO_LEGALES = /^\s*((t[eé]rminos( y condiciones)?|pol[ií]ticas? de (privacidad|cookies)|aviso legal)\s*([|·•,/–-]|\by\b)?\s*)+\.?\s*$/i;

export const TEMA_BASE = { estilo: 'plano', fondo: '#ffffff', texto: '#12203a', acento: '#184696', acento2: '#009fe3', acentoTexto: '#ffffff', tarjeta: '#f2f6fc', fuente: 'moderna', logo: false };

// Estilos listos. «laboratorio» replica la estética del Laboratorio de UNEQ (oscuro, brillos, rejilla, paneles).
export const ESTILOS = {
  laboratorio: { nombre: 'Laboratorio UNEQ (oscuro, con brillos)', tema: { estilo: 'laboratorio', fondo: '#050a1c', texto: '#e8eeff', acento: '#2f76ff', acento2: '#b52ad0', acentoTexto: '#ffffff', tarjeta: '#101b40', fuente: 'moderna', logo: true } },
  degradado: { nombre: 'Degradados de color UNEQ', tema: { estilo: 'degradado', fondo: '#f6f9ff', texto: '#0f2145', acento: '#184696', acento2: '#009fe3', acentoTexto: '#ffffff', tarjeta: '#ffffff', fuente: 'moderna', logo: true } },
  webinar: { nombre: 'Webinar (azul, naranja y amarillo)', tema: { estilo: 'webinar', fondo: '#ffffff', texto: '#12203a', acento: '#f97316', acento2: '#0b1f4d', acentoTexto: '#ffffff', tarjeta: '#f2f5fb', fuente: 'moderna', logo: true } },
  claro: { nombre: 'Limpio y claro', tema: { ...TEMA_BASE } }
};
// Lo que puede pedir un formulario de registro. El correo va siempre: es con lo que se guarda el contacto.
export const CAMPOS_FORMULARIO = [['nombre', 'Nombre'], ['apellido', 'Apellido'], ['correo', 'Correo'], ['whatsapp', 'WhatsApp']];
export function camposDe(seccion) {
  const elegidos = Array.isArray(seccion && seccion.campos) && seccion.campos.length ? seccion.campos : ['nombre', 'correo', 'whatsapp'];
  return CAMPOS_FORMULARIO.map(([id]) => id).filter((id) => id === 'correo' || elegidos.includes(id));
}

// Medidas recomendadas según dónde va cada imagen.
export const MEDIDAS = {
  logo: 'PNG sin fondo, 600 × 200 px',
  arriba: '1600 × 600 px (horizontal)',
  fondo: '1600 × 900 px (horizontal; se oscurece para que se lea el texto)',
  abajo: '1200 × 800 px',
  izquierda: '800 × 800 px (cuadrada o vertical)',
  derecha: '800 × 800 px (cuadrada o vertical)'
};
export const LOGO = 'https://app.somosuneq.com/assets/logos/isotipo-uneq.png';

const FUENTES = {
  moderna: { titulo: "'Sora', system-ui, sans-serif", texto: "'Inter', system-ui, sans-serif" },
  elegante: { titulo: "'Playfair Display', Georgia, serif", texto: "'Inter', system-ui, sans-serif" },
  fuerte: { titulo: "'Archivo Black', 'Sora', system-ui, sans-serif", texto: "'Nunito', system-ui, sans-serif" }
};
export const FUENTES_CSS = 'https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@400;500;600;700&family=Nunito:wght@400;700&family=Playfair+Display:wght@600;700&family=Sora:wght@600;700&display=swap';

export const PAISES = [['56', 'Chile'], ['54', 'Argentina'], ['591', 'Bolivia'], ['57', 'Colombia'], ['506', 'Costa Rica'], ['593', 'Ecuador'],
  ['503', 'El Salvador'], ['34', 'España'], ['1', 'EE. UU. y Canadá'], ['502', 'Guatemala'], ['504', 'Honduras'], ['52', 'México'],
  ['505', 'Nicaragua'], ['507', 'Panamá'], ['595', 'Paraguay'], ['51', 'Perú'], ['598', 'Uruguay'], ['58', 'Venezuela']];

const txt = (v) => (typeof v === 'string' ? v : '');
// Un elemento con texto que puede traer formato
const conFormato = (e, valor) => { ponerTexto(e, valor); return e; };
const lista = (v) => (Array.isArray(v) ? v : []);

export const colorValido = (v) => /^#[0-9a-f]{6}$/i.test(txt(v));

// Solo direcciones web, correo, teléfono, otra página del sitio o un ancla.
export function enlaceSeguro(v) {
  const e = txt(v).trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(e)) return e;
  if (/^#[a-z0-9-]*$/i.test(e) || /^\/[a-z0-9-]*$/i.test(e)) return e;
  if (/^([a-z0-9-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(e)) return `https://${e}`;   // «instagram.com/…» sin https
  return '';
}
export const imagenSegura = (v) => (/^https:\/\/[^\s"'<>]+$/i.test(txt(v).trim()) ? txt(v).trim() : '');

// Enlace o código pegado → qué video es. Del código de VTurb solo se toman sus direcciones: el resto se descarta.
export function leerVideo(v) {
  const e = txt(v).trim();
  if (!e) return null;
  let m = e.match(/https:\/\/scripts\.converteai\.net\/[\w-]+\/(?:ab-test|players)\/([\w-]+)\/(?:v4\/)?player\.js/i);
  if (m) {
    const id = (e.match(/<vturb-smartplayer[^>]*\bid=["']([\w-]+)["']/i) || [])[1] || (e.match(/\bid=["']((?:vid|ab)[-_][\w-]+)["']/i) || [])[1] || `vid-${m[1]}`;
    return { tipo: 'vturb', script: m[0], id };
  }
  m = e.match(/https:\/\/scripts\.converteai\.net\/[\w-]+\/(?:ab-test|players)\/[\w-]+\/(?:v4\/)?embed\.html/i);
  if (m) return { tipo: 'marco', src: m[0] };
  m = e.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return { tipo: 'marco', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` };
  m = e.match(/vimeo\.com\/(?:video\/)?(\d{6,})/i);
  if (m) return { tipo: 'marco', src: `https://player.vimeo.com/video/${m[1]}` };
  return null;
}

export const tieneFormulario = (pagina) => lista(pagina && pagina.secciones).some((s) => s && s.tipo === 'formulario');

export function estilos(tema) {
  const t = { ...TEMA_BASE, ...(tema || {}) };
  const color = (c) => (colorValido(t[c]) ? t[c] : TEMA_BASE[c]);
  const f = FUENTES[t.fuente] || FUENTES.moderna;
  return `
.wp { --acento2:${color('acento2')}; --fondo:${color('fondo')}; --texto:${color('texto')}; --acento:${color('acento')}; --acento-texto:${color('acentoTexto')}; --tarjeta:${color('tarjeta')};
  container-type:inline-size; min-height:100%; display:flex; flex-direction:column; justify-content:center; background:var(--fondo); color:var(--texto); font-family:${f.texto}; font-size:17px; line-height:1.6; text-align:center; overflow-wrap:break-word; }
.wp *, .wp *::before, .wp *::after { box-sizing:border-box; }
.wp h1, .wp h2, .wp h3 { font-family:${f.titulo}; line-height:1.18; margin:0; text-wrap:balance; white-space:pre-line; }
.wp-grande, .wp font[size="5"] { font-size:1.3em; }
.wp-chico, .wp font[size="2"] { font-size:.8em; }
.wp h1 { font-size:clamp(30px, 7.4cqw, 54px); }
.wp h2 { font-size:clamp(23px, 5cqw, 34px); }
.wp h3 { font-size:18px; }
.wp p { margin:0; white-space:pre-line; }
.wp-sec { padding:48px 20px; }
.wp-sec--suave { background:var(--tarjeta); }
.wp-sec--acento { background:var(--acento); color:var(--acento-texto); }
.wp-caja { max-width:860px; margin:0 auto; display:flex; flex-direction:column; align-items:center; gap:18px; }
.wp-sobre { font-weight:700; letter-spacing:.08em; text-transform:uppercase; font-size:13px; opacity:.85; }
.wp-bajada { font-size:clamp(17px, 3.4cqw, 20px); max-width:680px; }
.wp-boton { display:inline-block; border:0; border-radius:999px; padding:16px 34px; background:var(--acento); color:var(--acento-texto); font:700 17px/1.3 ${f.texto}; text-decoration:none; cursor:pointer; box-shadow:0 8px 22px rgba(0,0,0,.18); }
.wp-sec--acento .wp-boton { background:var(--acento-texto); color:var(--acento); }
.wp-boton:disabled { opacity:.6; cursor:default; }
.wp-img { max-width:100%; border-radius:16px; display:block; }
.wp-video { width:100%; max-width:800px; }
.wp-video iframe { width:100%; aspect-ratio:16/9; border:0; border-radius:14px; display:block; }
.wp-video vturb-smartplayer { display:block; margin:0 auto; width:100%; }
.wp-hueco { aspect-ratio:16/9; border:2px dashed currentColor; border-radius:14px; display:flex; align-items:center; justify-content:center; padding:20px; opacity:.65; }
.wp-grilla { width:100%; display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:14px; }
.wp-tarjeta { background:var(--tarjeta); color:var(--texto); border-radius:16px; padding:22px; display:flex; flex-direction:column; gap:8px; text-align:left; }
.wp-sec--suave .wp-tarjeta { background:var(--fondo); }
.wp-filas { width:100%; max-width:680px; display:flex; flex-direction:column; gap:12px; text-align:left; }
.wp-fila { display:flex; gap:14px; align-items:flex-start; }
.wp-marca { flex:none; width:30px; height:30px; border-radius:50%; background:var(--acento); color:var(--acento-texto); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:14px; }
.wp-sec--acento .wp-marca { background:var(--acento-texto); color:var(--acento); }
.wp-cuando { font-weight:700; color:var(--acento); }
.wp details { width:100%; max-width:720px; background:var(--tarjeta); color:var(--texto); border-radius:14px; padding:16px 20px; text-align:left; }
.wp-sec--suave details { background:var(--fondo); }
.wp summary { cursor:pointer; font-weight:700; }
.wp details p { margin-top:10px; }
.wp-precio { font-family:${f.titulo}; font-size:clamp(34px, 8cqw, 54px); line-height:1.1; }
.wp form { width:100%; max-width:440px; display:flex; flex-direction:column; gap:12px; background:var(--tarjeta); color:var(--texto); padding:24px; border-radius:18px; box-shadow:0 10px 30px rgba(0,0,0,.12); }
.wp-sec--suave form { background:var(--fondo); }
.wp input, .wp select { width:100%; min-width:0; padding:14px; border:1px solid #c5d0e0; border-radius:10px; background:#fff; color:#12203a; font:16px ${f.texto}; }
.wp-tel { display:grid; grid-template-columns:130px minmax(0, 1fr); gap:8px; }
.wp-trampa { position:absolute !important; left:-9999px; width:1px; height:1px; opacity:0; }
.wp-nota { font-size:13px; opacity:.75; }
.wp-error { color:#c0273a; font-weight:700; font-size:14px; }
.wp-pie { padding:28px 20px; font-size:13px; opacity:.75; }
.wp-logo { width:84px; height:84px; object-fit:contain; }
.wp-icono { font-size:30px; line-height:1; }
.wp-nota a { color:inherit; }
.wp-logo--propio { width:auto; max-width:min(260px, 80%); }
.wp .wp-portada > .wp-caja.wp-con-foto { max-width:940px; padding:56px 24px; border-radius:24px; background-size:cover; background-position:center; color:#fff; }
.wp .wp-con-foto h1 { color:#fff; }
.wp-hueco--imagen { width:100%; max-width:680px; padding:34px 16px; border:2px dashed currentColor; border-radius:14px; opacity:.7; font-size:14px; }
.wp-columna { display:flex; flex-direction:column; align-items:center; gap:18px; min-width:0; }
@container (min-width: 700px) {
  .wp .wp-caja.wp-lado { display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.2fr); align-items:center; gap:36px; max-width:940px; }
  .wp .wp-caja.wp-lado--derecha { grid-template-columns:minmax(0, 1.2fr) minmax(0, 1fr); }
  .wp-lado--derecha > .wp-columna { order:-1; }
  .wp-lado .wp-columna { align-items:flex-start; text-align:left; }
}
.wp-legales { display:flex; flex-wrap:wrap; justify-content:center; gap:6px 20px; padding:0 20px 26px; font-size:12.5px; }
.wp-legales a { color:inherit; opacity:.75; text-decoration:underline; text-underline-offset:3px; }
.wp .wp-documento .wp-caja { max-width:760px; align-items:stretch; text-align:left; }
.wp-documento h1 { font-size:clamp(26px, 5cqw, 38px); }
.wp-documento h3 { margin-top:10px; }

/* ---------- Degradados ---------- */
.wp--degradado, .wp--laboratorio { position:relative; isolation:isolate; overflow:clip; }
.wp--degradado { background:
  radial-gradient(620px 380px at 0% 0%, color-mix(in srgb, var(--acento2) 28%, transparent), transparent 70%),
  radial-gradient(560px 420px at 100% 22%, color-mix(in srgb, var(--acento) 24%, transparent), transparent 70%),
  radial-gradient(700px 460px at 40% 100%, color-mix(in srgb, var(--acento2) 18%, transparent), transparent 70%), var(--fondo); }
.wp--degradado .wp-sec--suave { background:color-mix(in srgb, var(--tarjeta) 55%, transparent); }
.wp--degradado .wp-sec--acento { background:linear-gradient(135deg, var(--acento), var(--acento2)); }
.wp--degradado .wp-boton { background:linear-gradient(135deg, var(--acento), var(--acento2)); box-shadow:0 12px 30px color-mix(in srgb, var(--acento) 38%, transparent); }
.wp--degradado .wp-sec--acento .wp-boton { background:var(--acento-texto); color:var(--acento); }
.wp--degradado :is(.wp-tarjeta, form, details) { box-shadow:0 14px 34px rgba(15,33,69,.12); }
.wp--degradado .wp-tarjeta { border-top:4px solid var(--acento2); }

/* ---------- Laboratorio UNEQ ---------- */
.wp--laboratorio { --luz:#22d3ee; --rosa:#ff4fa3; --borde:rgba(120,160,255,.24); background:
  radial-gradient(700px 420px at 8% 0%, color-mix(in srgb, var(--acento) 34%, transparent), transparent 70%),
  radial-gradient(640px 420px at 100% 12%, color-mix(in srgb, var(--acento2) 30%, transparent), transparent 70%),
  radial-gradient(760px 460px at 50% 100%, rgba(255,79,163,.16), transparent 70%), var(--fondo); }
.wp--laboratorio::before { content:''; position:absolute; inset:0; z-index:-1; pointer-events:none;
  background-image:linear-gradient(rgba(120,160,255,.09) 1px, transparent 1px), linear-gradient(90deg, rgba(120,160,255,.09) 1px, transparent 1px);
  background-size:36px 36px; -webkit-mask-image:linear-gradient(180deg, #000, rgba(0,0,0,.25) 70%, transparent); mask-image:linear-gradient(180deg, #000, rgba(0,0,0,.25) 70%, transparent); }
.wp--laboratorio h1, .wp--laboratorio h2, .wp--laboratorio h3 { color:#fff; }
.wp--laboratorio h1 { text-shadow:0 0 28px color-mix(in srgb, var(--acento) 80%, transparent); }
.wp--laboratorio h2::after { content:''; display:block; width:72px; height:3px; margin:14px auto 0; border-radius:3px; background:linear-gradient(90deg, var(--luz), var(--acento2), var(--rosa)); box-shadow:0 0 14px var(--luz); }
.wp--laboratorio .wp-sec--suave { background:rgba(13,22,52,.55); border-top:1px solid var(--borde); border-bottom:1px solid var(--borde); }
.wp--laboratorio .wp-sec--acento { background:linear-gradient(135deg, #071a4d, color-mix(in srgb, var(--acento) 62%, #071a4d) 55%, color-mix(in srgb, var(--acento2) 60%, #1a0530)); color:#fff; }
.wp--laboratorio .wp-portada { padding-top:28px; padding-bottom:28px; background:none; border:0; }
.wp--laboratorio .wp-portada > .wp-caja { position:relative; overflow:hidden; max-width:940px; padding:48px 26px; border-radius:26px; border:1px solid rgba(160,190,255,.35);
  background:radial-gradient(480px 240px at 100% 0%, rgba(34,211,238,.28), transparent 70%), radial-gradient(440px 260px at 0% 110%, rgba(255,79,163,.26), transparent 70%),
    linear-gradient(135deg, #071a4d 0%, color-mix(in srgb, var(--acento) 55%, #071a4d) 55%, color-mix(in srgb, var(--acento2) 55%, #14032b) 100%);
  box-shadow:0 0 50px color-mix(in srgb, var(--acento) 42%, transparent), inset 0 1px 0 rgba(255,255,255,.14); }
.wp--laboratorio .wp-portada > .wp-caja::before { content:''; position:absolute; left:0; right:0; top:0; height:3px; background:linear-gradient(90deg, transparent, var(--luz), var(--acento2), var(--rosa), transparent); background-size:200% 100%; animation:wp-barrido 5s linear infinite; }
.wp--laboratorio .wp-portada > .wp-caja::after { content:''; position:absolute; right:-70px; top:-70px; width:200px; height:200px; border-radius:50%; border:1px solid rgba(34,211,238,.35);
  box-shadow:0 0 0 28px rgba(34,211,238,.05), 0 0 0 58px rgba(181,42,208,.05), 0 0 50px rgba(34,211,238,.35); pointer-events:none; }
.wp--laboratorio .wp-sobre { padding:6px 16px; border-radius:999px; border:1px solid rgba(34,211,238,.55); color:var(--luz); background:rgba(5,10,28,.45); box-shadow:0 0 18px rgba(34,211,238,.3); opacity:1; }
.wp--laboratorio .wp-logo { filter:drop-shadow(0 0 18px rgba(34,211,238,.55)); }
.wp--laboratorio .wp-boton { background:linear-gradient(135deg, var(--acento), var(--acento2)); border:1px solid rgba(255,255,255,.28); box-shadow:0 0 28px color-mix(in srgb, var(--acento) 65%, transparent); }
.wp--laboratorio :is(.wp-tarjeta, form, details), .wp--laboratorio .wp-sec--suave :is(.wp-tarjeta, form, details) { background:color-mix(in srgb, var(--tarjeta) 82%, transparent); color:var(--texto); border:1px solid var(--borde); box-shadow:0 14px 34px rgba(2,6,20,.5), inset 0 1px 0 rgba(255,255,255,.06); }
.wp--laboratorio .wp-tarjeta { position:relative; overflow:hidden; }
.wp--laboratorio .wp-tarjeta::before { content:''; position:absolute; left:0; right:0; top:0; height:3px; background:linear-gradient(90deg, var(--luz), var(--acento2), var(--rosa)); }
.wp--laboratorio .wp-marca { background:linear-gradient(135deg, var(--luz), var(--acento2)); color:#fff; box-shadow:0 0 14px rgba(34,211,238,.55); }
.wp--laboratorio .wp-cuando { color:var(--luz); }
.wp--laboratorio .wp-precio { color:var(--luz); text-shadow:0 0 26px rgba(34,211,238,.6); }
.wp--laboratorio .wp-video :is(iframe, .wp-hueco) { border:1px solid rgba(34,211,238,.4); box-shadow:0 0 40px color-mix(in srgb, var(--acento) 45%, transparent); }
@keyframes wp-barrido { to { background-position:-200% 0; } }

/* ---------- Barra superior, portada con formulario, logos, perfil y testimonios ---------- */
.wp-barra { position:sticky; top:0; z-index:5; padding:10px 16px; background:var(--tarjeta); box-shadow:0 4px 14px rgba(0,0,0,.14); }
.wp-barra .wp-caja { max-width:1140px; flex-direction:row; flex-wrap:wrap; justify-content:space-between; gap:8px 18px; }
.wp-barra .wp-logo { width:auto; height:36px; max-width:150px; }
.wp-barra p { font-size:13px; font-weight:700; }
.wp-aviso-vivo { padding:6px 14px; border-radius:999px; background:#d92d20; color:#fff; font-size:12px; font-weight:800; text-transform:uppercase; }
.wp-reloj { display:flex; gap:6px; font-variant-numeric:tabular-nums; }
.wp-reloj span { display:flex; flex-direction:column; align-items:center; min-width:42px; padding:4px 6px; border-radius:8px; background:var(--texto); color:var(--fondo); font-weight:800; font-size:17px; line-height:1.15; }
.wp-reloj small { font-size:8.5px; font-weight:600; text-transform:uppercase; opacity:.75; }
.wp .wp-portada > .wp-caja.wp-hero { display:grid; grid-template-columns:minmax(0, 1fr); gap:24px; max-width:1140px; }
.wp-hero .wp-img { justify-self:center; max-height:460px; object-fit:contain; }
.wp-heroform { display:flex; flex-direction:column; gap:12px; width:100%; max-width:440px; justify-self:center; padding:24px 20px; border-radius:18px; background:var(--tarjeta); color:var(--texto); box-shadow:0 16px 40px rgba(0,0,0,.28); }
.wp .wp-heroform h2 { font-size:22px; color:inherit; }
.wp .wp-heroform h2::after { display:none; }
.wp .wp-heroform form, .wp .wp-sec .wp-heroform form { background:none; color:inherit; border:0; box-shadow:none; padding:0; max-width:none; }
.wp-heroform .wp-boton { width:100%; min-height:54px; padding:15px 12px; font-size:16px; }
@container (min-width: 940px) {
  .wp .wp-portada > .wp-caja.wp-hero { grid-template-columns:minmax(0, 1.2fr) minmax(0, 1fr); align-items:center; }
  .wp .wp-portada > .wp-caja.wp-hero--foto { grid-template-columns:minmax(0, 1.15fr) minmax(0, .85fr) minmax(0, 1fr); }
  .wp-hero > .wp-columna { align-items:flex-start; text-align:left; }
  .wp .wp-hero h1 { font-size:38px; }
}
.wp .wp-linea form { max-width:900px; flex-direction:row; flex-wrap:wrap; justify-content:center; background:none; color:inherit; box-shadow:none; border:0; padding:0; }
.wp .wp-linea form input { flex:1 1 200px; width:auto; }
.wp .wp-linea form .wp-tel { flex:1 1 280px; }
.wp .wp-linea form .wp-nota, .wp .wp-linea form .wp-error { flex:1 0 100%; }
.wp-logos { display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:18px 34px; width:100%; }
.wp-logos img { height:36px; max-width:130px; object-fit:contain; }
.wp-logos .wp-hueco { aspect-ratio:auto; min-width:110px; padding:8px 12px; font-size:12px; }
.wp-estrellas { color:#f5a623; letter-spacing:2px; font-size:18px; line-height:1; }
.wp-checks { list-style:none; margin:4px 0 0; padding:0; display:flex; flex-direction:column; gap:6px; font-size:15px; }
.wp-checks li { position:relative; padding-left:24px; }
.wp-checks li::before { content:'✓'; position:absolute; left:0; color:var(--acento); font-weight:800; }
.wp-avatar { width:96px; height:96px; border-radius:50%; object-fit:cover; align-self:center; }
.wp-hueco.wp-avatar { aspect-ratio:auto; padding:6px; font-size:11px; text-align:center; }
.wp-perfil .wp-img, .wp-perfil .wp-hueco--imagen { width:100%; max-width:300px; aspect-ratio:1; border-radius:50%; object-fit:cover; }
.wp-insignias { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; }
.wp-insignias span { padding:6px 14px; border-radius:999px; background:var(--tarjeta); color:var(--texto); border:1px solid var(--acento); font-size:13px; font-weight:700; }
.wp-lado .wp-insignias { justify-content:flex-start; }
.wp-carrusel { display:flex; gap:14px; width:100%; overflow-x:auto; scroll-snap-type:x mandatory; padding-bottom:10px; }
.wp-carrusel > .wp-tarjeta { flex:0 0 min(320px, 86%); scroll-snap-align:center; }
.wp-carrusel > .wp-tarjeta:first-child { margin-left:auto; }
.wp-carrusel > .wp-tarjeta:last-child { margin-right:auto; }
.wp-quien { display:flex; align-items:center; gap:10px; }
.wp-quien .wp-avatar { width:56px; height:56px; }
@container (max-width: 600px) {
  .wp-barra { padding:7px 8px; }
  .wp-barra .wp-caja { gap:5px 6px; }
  .wp-barra .wp-logo { height:26px; max-width:80px; }
  .wp-aviso-vivo { order:1; padding:4px 8px; font-size:9.5px; }
  .wp-reloj { order:2; gap:4px; }
  .wp-reloj span { min-width:30px; padding:2px 3px; font-size:13px; }
  .wp-reloj small { font-size:7px; }
  .wp .wp-barra p { order:3; flex:1 0 100%; font-size:11px; }
  .wp-hero .wp-img { max-height:300px; }
  .wp-perfil .wp-img, .wp-perfil .wp-hueco--imagen { max-width:200px; }
  .wp-avatar { width:64px; height:64px; }
}

/* ---------- Fondo o letra propios ---------- */
.wp .wp-con-letra :is(h1, h2, h3) { color:inherit; text-shadow:none; }
.wp .wp-heroform.wp-con-letra h2 { color:inherit; }
.wp--laboratorio .wp-portada.wp-con-fondo > .wp-caja { background:none; border-color:transparent; box-shadow:none; }

/* ---------- Webinar ---------- */
.wp--webinar .wp-portada, .wp--webinar .wp-barra, .wp--webinar .wp-pie { background:var(--acento2); color:#fff; }
.wp--webinar .wp-pie { opacity:1; }
.wp--webinar .wp-barra { border-bottom:1px solid rgba(255,255,255,.14); }
.wp--webinar .wp-reloj span { background:rgba(255,255,255,.14); color:#fff; }
.wp--webinar .wp-sec--acento { background:linear-gradient(120deg, var(--acento2), color-mix(in srgb, var(--acento) 70%, var(--acento2))); color:#fff; }
.wp--webinar .wp-sec--acento .wp-boton { background:var(--acento); color:var(--acento-texto); }
.wp--webinar .wp-boton { border-radius:12px; }
.wp--webinar .wp-legales { margin:0; padding-top:4px; background:var(--acento2); color:#fff; }
.wp--webinar .wp-tarjeta { box-shadow:0 10px 28px rgba(11,31,77,.1); }
.wp--laboratorio .wp-barra { background:rgba(5,10,28,.92); border-bottom:1px solid var(--borde); }
@media (prefers-reduced-motion: reduce) { .wp--laboratorio .wp-portada > .wp-caja::before { animation:none; } }
`;
}

// Letras claras sobre un fondo oscuro y al revés
export function letraSobre(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 < 140 ? '#ffffff' : '#12203a';
}

// Fondo y color de letra propios de una sección (mandan sobre el estilo de la página)
function vestir(elemento, s) {
  const color = colorValido(s.colorFondo) ? s.colorFondo : '';
  const foto = imagenSegura(s.imagenFondo);
  const letra = colorValido(s.colorTexto) ? s.colorTexto : foto ? '#ffffff' : color ? letraSobre(color) : '';
  if (color || foto) {
    elemento.classList.add('wp-con-fondo');
    elemento.style.background = color || '#050a1c';
    if (foto) {
      elemento.style.backgroundImage = `linear-gradient(rgba(5,10,28,.6), rgba(5,10,28,.6)), url("${foto}")`;
      elemento.style.backgroundSize = 'cover';
      elemento.style.backgroundPosition = 'center';
    }
  }
  if (letra) {
    elemento.classList.add('wp-con-letra');
    elemento.style.color = letra;
  }
}

function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/* `opciones.editar`: cada texto queda marcado con su ruta (data-ruta) y se ve aunque esté vacío en los campos principales.
   `opciones.ejecutarVideos`: carga el reproductor de VTurb (solo en web.somosuneq.com, nunca dentro de la app).
   `opciones.enviar(datos)`: qué hacer con el formulario de registro. */
export function pintarPagina(destino, pagina, opciones = {}) {
  const { editar = false } = opciones;
  const estilo = ((pagina && pagina.tema) || {}).estilo;
  const raiz = crear('div', ['laboratorio', 'degradado', 'webinar'].includes(estilo) ? `wp wp--${estilo}` : 'wp');

  // Un texto de la página. Sin texto no se dibuja.
  const t = (padre, etiqueta, clase, valor, ruta) => {
    if (!txt(valor)) return null;
    const e = conFormato(crear(etiqueta, clase), valor);
    if (editar) e.dataset.ruta = ruta;
    padre.appendChild(e);
    return e;
  };
  const boton = (padre, s, ruta, destinoPorDefecto) => {
    if (!txt(s.boton)) return;
    const a = t(padre, 'a', 'wp-boton', s.boton, `${ruta}.boton`);
    const href = enlaceSeguro(s.enlace) || destinoPorDefecto;
    if (href && !editar) {
      a.href = href;
      if (/^https?:/i.test(href)) a.rel = 'noopener';
    }
  };
  // En el editor, cada imagen (o su hueco) sabe qué dato cambia al hacer clic
  const marcarFoto = (e, ruta) => {
    if (editar) { e.dataset.foto = ruta; e.title = 'Clic para cambiar la imagen'; }
    return e;
  };
  const imagen = (padre, s, ruta) => {
    const src = imagenSegura(s.imagen);
    if (!src) {
      // En el editor se ve el hueco que la plantilla reserva
      if (editar && s.pideImagen) padre.appendChild(marcarFoto(crear('div', 'wp-hueco wp-hueco--imagen', `🖼️ Imagen${s.imagenModo === 'fondo' ? ' de fondo' : ''} · ${MEDIDAS[s.imagenModo] || MEDIDAS.abajo}`), `${ruta}.imagen`));
      return;
    }
    const img = crear('img', 'wp-img');
    img.src = src;
    img.alt = txt(s.imagenTexto);
    img.loading = 'lazy';
    padre.appendChild(marcarFoto(img, `${ruta}.imagen`));
  };
  const video = (padre, valor, siFalta) => {
    const v = leerVideo(valor);
    const caja = crear('div', 'wp-video');
    if (v && v.tipo === 'marco') {
      const marco = crear('iframe');
      marco.src = v.src;
      marco.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
      marco.allowFullscreen = true;
      marco.title = 'Video';
      caja.appendChild(marco);
    } else if (v && v.tipo === 'vturb' && opciones.ejecutarVideos) {
      const reproductor = document.createElement('vturb-smartplayer');
      reproductor.id = v.id;
      caja.appendChild(reproductor);
      const s = document.createElement('script');
      s.src = v.script;
      s.async = true;
      caja.appendChild(s);
    } else if (v) {
      caja.appendChild(crear('div', 'wp-hueco', '▶ Video de VTurb (se ve con «Ver en el navegador»)'));
    } else if (editar) {
      caja.appendChild(crear('div', 'wp-hueco', siFalta || '▶ Falta el video: pégalo en ⚙ Ajustes de esta sección'));
    } else return;
    padre.appendChild(caja);
  };

  const hayFormulario = tieneFormulario(pagina);
  // Foto de un elemento (avatar, testimonio): en el editor se ve el hueco si la sección la pide
  const fotoItem = (padre, s, x, ruta) => {
    const src = imagenSegura(x.imagen);
    if (src) {
      const img = crear('img', 'wp-avatar');
      img.src = src;
      img.alt = txt(x.nombre) || quitarMarcas(txt(x.titulo));
      img.loading = 'lazy';
      padre.appendChild(marcarFoto(img, ruta));
    } else if (editar && s.pideImagen) padre.appendChild(marcarFoto(crear('div', 'wp-hueco wp-avatar', '🖼️ Foto'), ruta));
  };
  const puntos = (padre, valor, ruta) => {
    const filas = txt(valor).split('\n').filter((l) => l.trim());
    if (!filas.length) return;
    // En el editor es un solo texto, para poder cambiarlo de una vez
    if (editar) return t(padre, 'p', '', valor, ruta);
    const ul = crear('ul', 'wp-checks');
    filas.forEach((l) => ul.appendChild(conFormato(crear('li'), l)));
    padre.appendChild(ul);
  };
  const estrellas = (padre, n) => {
    const cuantas = Math.min(5, Math.round(Number(n) || 0));
    if (cuantas > 0) {
      const e = crear('div', 'wp-estrellas', '★'.repeat(cuantas));
      e.setAttribute('aria-label', `${cuantas} de 5 estrellas`);
      padre.appendChild(e);
    }
  };
  // Cuenta regresiva a la fecha real del evento; al llegar la hora desaparece (nunca se reinicia)
  const reloj = (padre, termina) => {
    const fin = Date.parse(txt(termina));
    if (!(fin > Date.now())) {
      if (editar) padre.appendChild(crear('div', 'wp-hueco', '⏱ Cuenta regresiva: pon la fecha en ⚙'));
      return;
    }
    const caja = crear('div', 'wp-reloj');
    caja.setAttribute('role', 'timer');
    const partes = ['días', 'horas', 'min', 'seg'].map((nombre) => {
      const bloque = crear('span');
      const numero = crear('b');
      bloque.append(numero, crear('small', '', nombre));
      caja.appendChild(bloque);
      return numero;
    });
    const pintar = () => {
      let queda = Math.max(0, Math.floor((fin - Date.now()) / 1000));
      if (!queda) return false;
      [86400, 3600, 60, 1].forEach((tramo, i) => {
        partes[i].textContent = String(Math.floor(queda / tramo)).padStart(2, '0');
        queda %= tramo;
      });
      return true;
    };
    pintar();
    padre.appendChild(caja);
    const cada = setInterval(() => {
      if (!caja.isConnected) return clearInterval(cada);
      if (!pintar()) { clearInterval(cada); caja.remove(); }
    }, 1000);
  };

  lista(pagina && pagina.secciones).forEach((s, i) => {
    if (!s || !TIPOS_SECCION[s.tipo]) return;
    const ruta = `secciones.${i}`;
    const sec = crear('section', `wp-sec wp-sec--${s.fondo === 'suave' || s.fondo === 'acento' ? s.fondo : 'normal'}`);
    sec.dataset.seccion = String(i);
    if (s.tipo === 'formulario' && !raiz.querySelector('#formulario')) sec.id = 'formulario';
    if (s.tipo === 'formulario' && s.estilo === 'linea') sec.classList.add('wp-linea');
    if (s.tipo === 'barra') sec.className = 'wp-barra';
    if (s.tipo === 'perfil') sec.classList.add('wp-perfil');
    if (s.tipo === 'pie') sec.className = 'wp-pie';
    const caja = crear('div', 'wp-caja');
    sec.appendChild(caja);

    if (s.tipo === 'barra') {
      const tema = (pagina && pagina.tema) || {};
      const logo = crear('img', 'wp-logo');
      logo.src = imagenSegura(tema.logoUrl) || LOGO;
      logo.alt = tema.logoUrl ? '' : 'UNEQ';
      caja.appendChild(marcarFoto(logo, 'tema.logoUrl'));
      t(caja, 'p', '', s.fecha, `${ruta}.fecha`);
      t(caja, 'span', 'wp-aviso-vivo', s.aviso, `${ruta}.aviso`);
      reloj(caja, s.termina);
    } else if (s.tipo === 'portada') {
      sec.classList.add('wp-portada');
      const tema = (pagina && pagina.tema) || {};
      const propio = imagenSegura(tema.logoUrl);
      if ((propio || tema.logo) && !lista(pagina.secciones).some((x) => x && x.tipo === 'barra')) {
        const logo = crear('img', 'wp-logo');
        if (propio) logo.classList.add('wp-logo--propio');
        logo.src = propio || LOGO;
        logo.alt = propio ? '' : 'UNEQ';
        caja.appendChild(marcarFoto(logo, 'tema.logoUrl'));
      }
      const fondo = s.imagenModo === 'fondo' ? imagenSegura(s.imagen) : '';
      if (fondo) {
        caja.classList.add('wp-con-foto');
        caja.style.backgroundImage = `linear-gradient(rgba(5,10,28,.66), rgba(5,10,28,.66)), url("${fondo}")`;
      }
      if (s.imagenModo === 'arriba') imagen(caja, s, ruta);
      t(caja, 'p', 'wp-sobre', s.sobretitulo, `${ruta}.sobretitulo`);
      t(caja, 'h1', '', s.titulo, `${ruta}.titulo`);
      t(caja, 'p', 'wp-bajada', s.texto, `${ruta}.texto`);
      if (!fondo && s.imagenModo !== 'arriba') imagen(caja, s, ruta);
      boton(caja, s, ruta, hayFormulario ? '#formulario' : '');
    } else if (s.tipo === 'pie') {
      const lineas = txt(s.texto).split('\n').filter((l) => !SOLO_LEGALES.test(quitarMarcas(l))).join('\n').trim();
      t(caja, 'p', '', lineas, `${ruta}.texto`);
    } else if (s.tipo === 'documento') {
      sec.classList.add('wp-documento');
      t(caja, 'h1', '', s.titulo, `${ruta}.titulo`);
      // «## Título» abre un apartado
      txt(s.texto).split(/^## +/m).forEach((parte, n) => {
        const corte = parte.indexOf('\n');
        if (n) caja.appendChild(crear('h3', '', corte < 0 ? parte : parte.slice(0, corte)));
        const cuerpo = (n ? (corte < 0 ? '' : parte.slice(corte)) : parte).trim();
        if (cuerpo) caja.appendChild(crear('p', '', cuerpo));
      });
    } else {
      t(caja, 'h2', '', s.titulo, `${ruta}.titulo`);
      if (s.tipo === 'precio') t(caja, 'div', 'wp-precio', s.precio, `${ruta}.precio`);
      if (s.tipo === 'video') video(caja, s.video);
      t(caja, 'p', 'wp-bajada', s.texto, `${ruta}.texto`);
    }

    const items = lista(s.items);
    const item = (j) => `${ruta}.items.${j}`;
    if (!['portada', 'pie', 'formulario', 'documento', 'barra', 'logos', 'testimonios'].includes(s.tipo) && !s.avatares) imagen(caja, s, ruta);
    if (s.tipo === 'lista' && s.estilo !== 'puntos' && s.estilo !== 'pasos') {
      const g = crear('div', 'wp-grilla');
      items.forEach((x, j) => {
        const c = crear('div', 'wp-tarjeta');
        fotoItem(c, s, x, `${item(j)}.imagen`);
        t(c, 'span', 'wp-icono', x.icono, `${item(j)}.icono`);
        t(c, 'h3', '', x.titulo, `${item(j)}.titulo`);
        t(c, 'p', '', x.texto, `${item(j)}.texto`);
        puntos(c, x.puntos, `${item(j)}.puntos`);
        g.appendChild(c);
      });
      caja.appendChild(g);
    } else if (s.tipo === 'lista' || s.tipo === 'precio' || s.tipo === 'agenda') {
      const g = crear('div', 'wp-filas');
      items.forEach((x, j) => {
        const f = crear('div', 'wp-fila');
        f.appendChild(crear('span', 'wp-marca', s.estilo === 'pasos' || s.tipo === 'agenda' ? String(j + 1) : '✓'));
        const c = crear('div');
        t(c, 'p', 'wp-cuando', x.cuando, `${item(j)}.cuando`);
        t(c, 'h3', '', x.titulo, `${item(j)}.titulo`);
        t(c, 'p', '', x.texto, `${item(j)}.texto`);
        f.appendChild(c);
        g.appendChild(f);
      });
      if (items.length) caja.appendChild(g);
    } else if (s.tipo === 'clases') {
      items.forEach((x, j) => {
        const c = crear('div', 'wp-caja');
        t(c, 'p', 'wp-cuando', x.cuando, `${item(j)}.cuando`);
        t(c, 'h3', '', x.titulo, `${item(j)}.titulo`);
        video(c, x.video, '▶ Clase sin video: pégalo en ⚙ Ajustes (sin video se muestra solo el texto)');
        t(c, 'p', '', x.texto, `${item(j)}.texto`);
        caja.appendChild(c);
      });
    } else if (s.tipo === 'logos') {
      const g = crear('div', 'wp-logos');
      items.forEach((x, j) => {
        const src = imagenSegura(x.imagen);
        if (src) {
          const img = crear('img');
          img.src = src;
          img.alt = quitarMarcas(txt(x.titulo));
          img.loading = 'lazy';
          g.appendChild(marcarFoto(img, `${item(j)}.imagen`));
        } else if (editar) g.appendChild(marcarFoto(crear('div', 'wp-hueco', `🖼️ ${quitarMarcas(txt(x.titulo)) || 'Logo'}`), `${item(j)}.imagen`));
      });
      if (g.children.length) caja.appendChild(g);
    } else if (s.tipo === 'perfil') {
      const filas = txt(s.insignias).split('\n').filter((l) => l.trim());
      if (editar) t(caja, 'p', 'wp-sobre', s.insignias, `${ruta}.insignias`);
      else if (filas.length) {
        const g = crear('div', 'wp-insignias');
        filas.forEach((l) => g.appendChild(conFormato(crear('span'), l)));
        caja.insertBefore(g, caja.querySelector(':scope > .wp-bajada'));
      }
    } else if (s.tipo === 'testimonios') {
      const g = crear('div', 'wp-carrusel');
      items.forEach((x, j) => {
        const c = crear('div', 'wp-tarjeta');
        const quien = crear('div', 'wp-quien');
        fotoItem(quien, s, x, `${item(j)}.imagen`);
        t(quien, 'p', 'wp-cuando', x.nombre, `${item(j)}.nombre`);
        c.appendChild(quien);
        estrellas(c, x.estrellas);
        t(c, 'h3', '', x.titulo, `${item(j)}.titulo`);
        t(c, 'p', '', x.texto, `${item(j)}.texto`);
        g.appendChild(c);
      });
      if (items.length) caja.appendChild(g);
    } else if (s.tipo === 'preguntas') {
      items.forEach((x, j) => {
        const d = crear('details');
        if (editar) d.open = true;
        t(d, 'summary', '', x.titulo, `${item(j)}.titulo`);
        t(d, 'p', '', x.texto, `${item(j)}.texto`);
        caja.appendChild(d);
      });
    }

    if (s.tipo === 'formulario') caja.appendChild(formulario(s, ruta, t, opciones));
    if (s.tipo === 'precio' || s.tipo === 'llamado' || s.tipo === 'video') boton(caja, s, ruta, hayFormulario ? '#formulario' : '');
    // Imagen al lado del texto: la imagen en una columna y todo lo demás en la otra
    const lado = s.tipo === 'perfil' && s.imagenModo !== 'derecha' ? 'izquierda' : s.imagenModo;
    const foto = s.tipo !== 'portada' && (lado === 'izquierda' || lado === 'derecha') && caja.querySelector(':scope > .wp-img, :scope > .wp-hueco--imagen');
    if (foto) {
      const columna = crear('div', 'wp-columna');
      columna.append(...[...caja.children].filter((e) => e !== foto));
      caja.classList.add('wp-lado', `wp-lado--${lado}`);
      caja.append(foto, columna);
    }
    // Formulario «dentro de la portada»: pasa a ser una columna de la portada, al lado del titular
    const hero = s.tipo === 'formulario' && s.lugar === 'portada' && raiz.querySelector('.wp-portada > .wp-caja');
    if (hero) {
      if (!hero.classList.contains('wp-hero')) {
        const textos = crear('div', 'wp-columna');
        const fotoPortada = hero.querySelector(':scope > .wp-img, :scope > .wp-hueco--imagen');
        textos.append(...[...hero.children].filter((e) => e !== fotoPortada));
        hero.classList.add('wp-hero');
        hero.append(textos);
        if (fotoPortada) { hero.append(fotoPortada); hero.classList.add('wp-hero--foto'); }
      }
      const columna = crear('div', 'wp-heroform');
      columna.dataset.seccion = String(i);
      if (sec.id) columna.id = sec.id;
      columna.append(...caja.children);
      vestir(columna, s);
      hero.appendChild(columna);
      return;
    }
    // Sin nada que mostrar (p. ej. testimonios sin llenar), la sección no se publica
    if (!editar && ['logos', 'testimonios'].includes(s.tipo) && !caja.querySelector('.wp-logos, .wp-carrusel, .wp-bajada')) return;
    vestir(sec, s);
    raiz.appendChild(sec);
  });

  const legales = crear('nav', 'wp-legales');
  legales.setAttribute('aria-label', 'Información legal');
  LEGALES.forEach((l) => legales.appendChild(enlaceLegal(l, editar)));
  raiz.appendChild(legales);

  const hoja = document.createElement('style');
  hoja.textContent = estilos(pagina && pagina.tema);
  destino.replaceChildren(hoja, raiz);
  return raiz;
}

function enlaceLegal(l, editar) {
  const a = crear('a', '', l.nombre);
  if (!editar) {
    a.href = `/${l.slug}`;
    a.target = '_blank';   // en otra pestaña: no se pierde lo que la persona estaba llenando
    a.rel = 'noopener';
  }
  return a;
}

function formulario(s, ruta, t, opciones) {
  const f = crear('form');
  f.noValidate = false;
  const campo = (nombre, tipo, texto, auto) => {
    const c = crear('input');
    c.name = nombre;
    c.type = tipo;
    c.placeholder = texto;
    c.setAttribute('aria-label', texto);
    c.autocomplete = auto;
    c.required = true;
    c.maxLength = 120;
    return c;
  };
  const pide = camposDe(s);
  if (pide.includes('nombre')) f.appendChild(campo('nombre', 'text', 'Tu nombre', 'given-name'));
  if (pide.includes('apellido')) f.appendChild(campo('apellido', 'text', 'Tu apellido', 'family-name'));
  f.appendChild(campo('correo', 'email', 'Tu correo', 'email'));
  let pais = null;
  let numero = null;
  if (pide.includes('whatsapp')) {
    const tel = crear('div', 'wp-tel');
    pais = crear('select');
    pais.name = 'pais';
    pais.setAttribute('aria-label', 'Código de país');
    PAISES.forEach(([codigo, nombre]) => {
      const o = crear('option', '', `+${codigo} ${nombre}`);
      o.value = codigo;
      pais.appendChild(o);
    });
    numero = campo('whatsapp', 'tel', 'Tu WhatsApp', 'tel-national');
    numero.maxLength = 20;
    tel.append(pais, numero);
    f.appendChild(tel);
  }
  const trampa = crear('input', 'wp-trampa');   // los robots lo llenan; las personas no lo ven
  trampa.name = 'empresa';
  trampa.tabIndex = -1;
  trampa.autocomplete = 'off';
  trampa.setAttribute('aria-hidden', 'true');
  f.appendChild(trampa);
  // En el editor es un <span>: dentro de un <button> no se puede escribir.
  const enviar = conFormato(crear(opciones.editar ? 'span' : 'button', 'wp-boton'), txt(s.boton) || 'Quiero mi lugar');
  if (!opciones.editar) enviar.type = 'submit';
  if (opciones.editar) enviar.dataset.ruta = `${ruta}.boton`;
  f.appendChild(enviar);
  t(f, 'p', 'wp-nota', txt(s.nota) || `Al registrarte aceptas recibir correos${pide.includes('whatsapp') ? ' y mensajes' : ''} de UNEQ. Puedes salir cuando quieras.`, `${ruta}.nota`);
  const consentimiento = crear('p', 'wp-nota', 'Revisa nuestra ');
  consentimiento.append(enlaceLegal(LEGALES[1], opciones.editar), '.');
  f.appendChild(consentimiento);
  const error = crear('p', 'wp-error');
  error.setAttribute('role', 'alert');
  f.appendChild(error);

  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (opciones.editar || !opciones.enviar) return;
    error.textContent = '';
    enviar.disabled = true;
    try {
      const datos = {};
      pide.filter((id) => id !== 'whatsapp').forEach((id) => { datos[id] = f.elements[id].value.trim(); });
      if (numero) {
        const digitos = numero.value.replace(/\D/g, '');
        if (digitos.length < 6) throw new Error('Revisa tu número de WhatsApp.');
        datos.whatsapp = `+${pais.value} ${digitos}`;
      }
      await opciones.enviar({ datos, trampa: trampa.value, formulario: f });
    } catch (err) {
      error.textContent = err.message || 'No se pudo enviar. Intenta de nuevo.';
      enviar.disabled = false;
    }
  });
  return f;
}
