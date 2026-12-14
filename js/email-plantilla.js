/* Plantilla UNEQ de los correos de marketing (vista previa). El envío usa la copia del repo de funciones
   (functions/email-plantilla.js): si se cambia una, cambiar la otra.

   El correo es una pila de bloques (correo.bloques): encabezado, texto, boton, imagen y separador. Un correo
   sin bloques (los antiguos y los que escribe la IA) se arma con sus campos titulo, cuerpo y botón.
   Sale como HTML con tablas y estilos en línea, que es lo que mejor abren Gmail y Outlook, más su versión en texto. */
const escapar = (v) => String(v === null || v === undefined ? "" : v)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const urlSegura = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");

// Lo que escribió la persona en un formulario no puede meter enlaces ni formato en el correo.
const dato = (v) => String(v || "").replace(/(https?:\/\/|www\.)\S*/gi, "").replace(/\*\*/g, "").trim();

// {nombre} = primer nombre; {campo} = ese campo del contacto. Sin dato, se quita junto con el espacio
// anterior («Hola {nombre},» → «Hola,»). Lo que no es un campo se deja tal cual.
export function personalizar(texto, nombre, campos) {
  const valores = { ...(campos || {}), nombre: dato(nombre).split(/\s+/)[0] || "" };
  return String(texto || "").replace(/( ?)\{([A-Za-z0-9_]+)\}/g, (todo, espacio, escrito) => {
    const id = escrito.toLowerCase();   // {Nombre} vale igual que {nombre}
    if (!Object.prototype.hasOwnProperty.call(valores, id)) return todo;
    const v = id === "correo" ? String(valores[id] || "") : dato(valores[id]);
    return v ? espacio + v : "";
  });
}

export const ENCABEZADO = { tipo: "encabezado", modo: "color", texto: "UNEQ", fondo: "#07296b", color: "#ffffff", alineacion: "izquierda", imagen: "", alt: "", enlace: "" };

// Los bloques del correo; si no tiene, se arman con titulo, cuerpo y botón (y el encabezado predeterminado).
export function bloquesDe(correo, config) {
  const c = correo || {};
  const propios = Object.values(c.bloques || {}).filter(Boolean);
  if (propios.length) return propios;
  const bloques = [{ ...ENCABEZADO, ...((config || {}).encabezado || {}), tipo: "encabezado" }];
  if (String(c.titulo || "").trim()) bloques.push({ tipo: "texto", texto: c.titulo, tamano: "titulo", color: "#184696", alineacion: "izquierda" });
  if (String(c.cuerpo || "").trim()) bloques.push({ tipo: "texto", texto: c.cuerpo, tamano: "normal", color: "#1c2740", alineacion: "izquierda" });
  if (String(c.botonTexto || "").trim() && urlSegura(c.botonUrl)) {
    bloques.push({ tipo: "boton", texto: c.botonTexto, enlace: c.botonUrl, fondo: "#184696", color: "#ffffff", tamano: "mediano", completo: false, alineacion: "centro", borde: "suave" });
  }
  return bloques;
}

const colorDe = (v, otro) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : otro);
const ALINEAR = { izquierda: "left", centro: "center", derecha: "right" };
const alinear = (v, otro = "left") => ALINEAR[v] || otro;
const imagenDe = (u) => (/^https:\/\//i.test(urlSegura(u)) ? urlSegura(u) : "");
const TEXTOS = {
  titulo: "font-size:24px;line-height:1.3;font-weight:bold;",
  subtitulo: "font-size:19px;line-height:1.4;font-weight:bold;",
  normal: "font-size:16px;line-height:1.6;",
  pequeno: "font-size:13px;line-height:1.6;"
};
const BOTONES = { pequeno: ["10px 18px", 14], mediano: ["14px 28px", 16], grande: ["18px 40px", 19] };
const BORDES = { recto: 0, suave: 10, pildora: 40 };

const ENLACE = /\[([^\]\n]+)\]\((https?:\/\/[^\s()"'<>]+)\)/g;
const marcar = (t) => escapar(t).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
const enlace = (url, texto) => `<a href="${escapar(url)}" style="color:#1d609c;">${texto}</a>`;

// Negritas (**así**), enlaces [con texto](https://…) y direcciones sueltas.
function formato(t) {
  const partes = String(t).split(ENLACE);          // [suelto, texto, url, suelto, …]
  let salida = "";
  for (let i = 0; i < partes.length; i += 3) {
    salida += marcar(partes[i]).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, "<a href=\"$1\" style=\"color:#1d609c;\">$1</a>");
    if (i + 2 < partes.length) salida += enlace(partes[i + 2], marcar(partes[i + 1]));
  }
  return salida;
}

const parrafos = (t, margen) => String(t || "").trim().split(/\n{2,}/).filter(Boolean)
  .map((p) => `<p style="margin:0 0 ${margen}px;">${formato(p).replace(/\n/g, "<br>")}</p>`).join("");

const sinMarcas = (t) => String(t || "").replace(ENLACE, "$1: $2").replace(/\*\*/g, "");

const imagen = (url, alt, ancho, destino) => {
  const img = `<img src="${escapar(url)}" alt="${escapar(alt || "")}" width="${Math.round(ancho)}" style="display:block;width:100%;max-width:${Math.round(ancho)}px;height:auto;border:0;margin:0 auto;">`;
  return destino ? `<a href="${escapar(destino)}">${img}</a>` : img;
};

// Cada bloque: su HTML (una fila de la tabla) y su versión en texto.
function pintar(b, p) {
  const fila = (contenido, estilo) => `<tr><td style="${estilo}">${contenido}</td></tr>`;
  if (b.tipo === "encabezado") {
    const url = b.modo === "imagen" ? imagenDe(b.imagen) : "";
    if (url) return { html: fila(imagen(url, b.alt, 600, urlSegura(b.enlace)), "padding:0;font-size:0;line-height:0;"), texto: String(b.alt || "") };
    const texto = p(b.texto).trim();
    if (b.modo === "imagen" || !texto) return null;
    return { html: fila(escapar(texto), `background:${colorDe(b.fondo, "#07296b")};padding:22px 28px;color:${colorDe(b.color, "#ffffff")};font-size:20px;font-weight:bold;letter-spacing:2px;text-align:${alinear(b.alineacion)};`), texto };
  }
  if (b.tipo === "texto") {
    const texto = p(b.texto).trim();
    if (!texto) return null;
    const estilo = TEXTOS[b.tamano] || TEXTOS.normal;
    return { html: fila(parrafos(texto, 14), `padding:7px 28px 0;color:${colorDe(b.color, "#1c2740")};text-align:${alinear(b.alineacion)};${estilo}`), texto: sinMarcas(texto) };
  }
  if (b.tipo === "boton") {
    const texto = p(b.texto).trim();
    const url = urlSegura(b.enlace);
    if (!texto || !url) return null;
    const [relleno, letra] = BOTONES[b.tamano] || BOTONES.mediano;
    const radio = BORDES[b.borde] === undefined ? BORDES.suave : BORDES[b.borde];
    const fondo = colorDe(b.fondo, "#184696");
    const al = alinear(b.alineacion, "center");
    const margen = al === "center" ? "margin:0 auto;" : al === "right" ? "margin-left:auto;" : "";
    const tabla = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${b.completo ? " width=\"100%\"" : ""} style="${margen}"><tr><td align="center" bgcolor="${fondo}" style="background:${fondo};border-radius:${radio}px;"><a href="${escapar(url)}" style="display:${b.completo ? "block" : "inline-block"};padding:${relleno};color:${colorDe(b.color, "#ffffff")};font-size:${letra}px;font-weight:bold;text-decoration:none;border-radius:${radio}px;">${escapar(texto)}</a></td></tr></table>`;
    return { html: fila(tabla, `padding:12px 28px;text-align:${al};`), texto: `${texto}: ${url}` };
  }
  if (b.tipo === "imagen") {
    const url = imagenDe(b.imagen);
    if (!url) return null;
    const ancho = 544 * ([50, 75, 100].includes(Number(b.ancho)) ? Number(b.ancho) : 100) / 100;
    const destino = urlSegura(b.enlace);
    return { html: fila(imagen(url, b.alt, ancho, destino), "padding:10px 28px;"), texto: [b.alt, destino].filter(Boolean).join(": ") };
  }
  if (b.tipo === "separador") {
    const alto = Math.max(8, Math.min(60, Number(b.alto) || 20));
    const linea = b.estilo !== "espacio";
    return { html: fila(linea ? "<div style=\"border-top:1px solid #dae4f0;font-size:0;line-height:0;\">&nbsp;</div>" : "&nbsp;", `padding:${linea ? `${alto / 2}px 28px` : "0 28px"};font-size:0;line-height:0;${linea ? "" : `height:${alto}px;`}`), texto: "" };
  }
  return null;
}

export function renderCorreo({ correo, config, nombre, campos, enlaceBaja }) {
  const c = correo || {};
  const cfg = config || {};
  const p = (t) => personalizar(t, nombre, campos);
  const asunto = p(c.asunto).trim();
  const vista = p(c.vistaPrevia).trim();
  const identificacion = String(cfg.identificacion || "").trim();
  const motivo = "Recibes este correo porque estás en la lista de contactos de UNEQ.";
  const piezas = bloquesDe(c, cfg).map((b) => ({ b, r: pintar(b, p) })).filter((x) => x.r);
  const vacia = (alto) => `<tr><td style="height:${alto}px;font-size:0;line-height:0;">&nbsp;</td></tr>`;
  // Aire antes del primer contenido y antes del pie.
  const filas = piezas.map((x, i) => {
    const primero = x.b.tipo !== "encabezado" && (i === 0 || piezas[i - 1].b.tipo === "encabezado");
    return `${primero ? vacia(20) : ""}${x.r.html}`;
  }).join("\n");
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:0;background:#eef3fa;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapar(vista)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fa;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
${filas}
${vacia(20)}
<tr><td style="padding:18px 28px 24px;border-top:1px solid #dae4f0;color:#6b7a99;font-size:12px;line-height:1.6;text-align:center;">
${motivo}<br>${identificacion ? `${escapar(identificacion).replace(/\n/g, "<br>")}<br>` : ""}<a ses:no-track href="${enlaceBaja}" style="color:#6b7a99;">Darme de baja</a>
</td></tr></table></td></tr></table></body></html>`;
  const texto = [...piezas.map((x) => x.r.texto), `—\n${motivo}${identificacion ? `\n${identificacion}` : ""}\nDarme de baja: ${enlaceBaja}`].filter(Boolean).join("\n\n");
  return { asunto, html, texto };
}
