/* Plantilla UNEQ de los correos de marketing (vista previa). El envío usa la copia del repo de funciones
   (functions/email-plantilla.js): si se cambia una, cambiar la otra. */
const escapar = (v) => String(v === null || v === undefined ? "" : v)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const urlSegura = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");

// Lo que escribió la persona en un formulario no puede meter enlaces ni formato en el correo.
const dato = (v) => String(v || "").replace(/(https?:\/\/|www\.)\S*/gi, "").replace(/\*\*/g, "").trim();

// {nombre} = primer nombre; {campo} = ese campo del contacto. Sin dato, se quita junto con el espacio
// anterior («Hola {nombre},» → «Hola,»). Lo que no es un campo se deja tal cual.
export function personalizar(texto, nombre, campos) {
  const valores = { ...(campos || {}), nombre: dato(nombre).split(/\s+/)[0] || "" };
  return String(texto || "").replace(/( ?)\{([a-z0-9_]+)\}/g, (todo, espacio, id) => {
    if (!Object.prototype.hasOwnProperty.call(valores, id)) return todo;
    const v = id === "correo" ? String(valores[id] || "") : dato(valores[id]);
    return v ? espacio + v : "";
  });
}

const formato = (t) => escapar(t)
  .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
  .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, "<a href=\"$1\" style=\"color:#1d609c;\">$1</a>");

const parrafos = (t) => String(t || "").trim().split(/\n{2,}/).filter(Boolean)
  .map((p) => `<p style="margin:0 0 16px;">${formato(p).replace(/\n/g, "<br>")}</p>`).join("");

export function renderCorreo({ correo, config, nombre, campos, enlaceBaja }) {
  const c = correo || {};
  const cfg = config || {};
  const asunto = personalizar(c.asunto, nombre, campos).trim();
  const titulo = personalizar(c.titulo, nombre, campos).trim();
  const cuerpo = personalizar(c.cuerpo, nombre, campos).trim();
  const vista = personalizar(c.vistaPrevia, nombre, campos).trim();
  const boton = urlSegura(c.botonUrl) && String(c.botonTexto || "").trim();
  const identificacion = String(cfg.identificacion || "").trim();
  const motivo = "Recibes este correo porque estás en la lista de contactos de UNEQ.";
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:0;background:#eef3fa;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapar(vista)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fa;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="background:#07296b;padding:22px 28px;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:2px;">UNEQ</td></tr>
<tr><td style="padding:28px;color:#1c2740;font-size:16px;line-height:1.6;">
${titulo ? `<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;color:#184696;">${escapar(titulo)}</h1>` : ""}
${parrafos(cuerpo)}
${boton ? `<p style="margin:24px 0 8px;text-align:center;"><a href="${escapar(urlSegura(c.botonUrl))}" style="display:inline-block;background:#184696;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:10px;">${escapar(c.botonTexto.trim())}</a></p>` : ""}
</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #dae4f0;color:#6b7a99;font-size:12px;line-height:1.6;text-align:center;">
${motivo}<br>${identificacion ? `${escapar(identificacion).replace(/\n/g, "<br>")}<br>` : ""}<a ses:no-track href="${enlaceBaja}" style="color:#6b7a99;">Darme de baja</a>
</td></tr></table></td></tr></table></body></html>`;
  const texto = [titulo, cuerpo.replace(/\*\*/g, ""), boton ? `${c.botonTexto.trim()}: ${urlSegura(c.botonUrl)}` : "",
    `—\n${motivo}${identificacion ? `\n${identificacion}` : ""}\nDarme de baja: ${enlaceBaja}`].filter(Boolean).join("\n\n");
  return { asunto, html, texto };
}

