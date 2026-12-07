/* ============================================================
   email-revision.js — Email Marketing: avisos antes de enviar (lógica pura)
   ============================================================
   No garantiza que un correo no caiga en spam: señala lo que suele empeorarlo. */

const ACORTADORES = /https?:\/\/(bit\.ly|tinyurl\.com|goo\.gl|t\.co|ow\.ly|cutt\.ly|is\.gd|rebrand\.ly)\//i;
const GANCHOS = /\b(gratis|gana dinero|100\s?% seguro|urgente|oferta imperdible|haz clic aqu[ií]|premio|ganaste)\b/i;

export function revisarCorreo({ asunto, bloques, html }) {
  const avisos = [];
  const b = bloques || [];
  const a = String(asunto || "");
  const letras = a.replace(/[^a-záéíóúñ]/gi, "");
  if (letras.length > 8 && letras === letras.toUpperCase()) avisos.push("El asunto está todo en mayúsculas.");
  if (/[!¡]{2,}|[?¿]{3,}|\${2,}|!.*!.*!/.test(a)) avisos.push("El asunto tiene muchos signos de exclamación o de dinero.");
  if (GANCHOS.test(a)) avisos.push("El asunto usa palabras que los filtros asocian con publicidad agresiva.");
  if (a.length > 70) avisos.push("El asunto es largo: en el teléfono se cortará (ideal: menos de 50 letras).");

  const conImagen = b.filter((x) => x.imagen && (x.tipo === "imagen" || (x.tipo === "encabezado" && x.modo === "imagen")));
  const letrasTexto = b.filter((x) => x.tipo === "texto").map((x) => String(x.texto || "")).join(" ").trim().length;
  if (conImagen.some((x) => !String(x.alt || "").trim())) avisos.push("Hay imágenes sin descripción: escríbela para cuando no carguen.");
  if (conImagen.length && letrasTexto < conImagen.length * 200) avisos.push("Hay mucha imagen y poco texto. Agrega texto escrito (no dentro de la imagen).");

  const botones = b.filter((x) => x.tipo === "boton");
  if (botones.some((x) => String(x.texto || "").trim() && !String(x.enlace || "").trim())) avisos.push("Hay un botón sin enlace: no se enviará.");
  if (botones.length > 3) avisos.push("Hay muchos botones. Con uno o dos se entiende mejor.");

  const todo = b.map((x) => `${x.texto || ""} ${x.enlace || ""}`).join(" ");
  if (ACORTADORES.test(todo)) avisos.push("Usa el enlace completo: los acortadores (bit.ly y similares) suelen caer en spam.");

  const peso = new TextEncoder().encode(String(html || "")).length;
  if (peso > 90 * 1024) avisos.push("El correo pesa demasiado: Gmail lo corta sobre 100 KB.");
  return { avisos, kb: Math.max(1, Math.round(peso / 1024)) };
}
