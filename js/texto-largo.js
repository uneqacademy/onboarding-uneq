/* ============================================================
   texto-largo.js — Cajas de texto que respetan lo que se escribe o se pega
   ============================================================
   Un <input> de una sola línea convierte los Enter de un texto pegado en espacios y el texto llega
   «todo junto». Todo lo que sea para escribir comentarios, respuestas o preguntas debe ser un
   <textarea data-autoaltura> (crece solo hasta un tope). Con data-enter-envia, Enter envía el formulario
   (Shift+Enter hace salto de línea); en pantallas táctiles Enter siempre hace salto de línea y se envía con el botón.
   Los comentarios y respuestas, que no son un <form>, usan enterEnvia(ev) en su propio manejador.
   Al MOSTRAR un texto escrito por alguien, el elemento lleva la clase .texto-alumno (o .texto-clamp), que
   conserva saltos de línea, párrafos y viñetas; linkificarSeguro() (util-html.js) repara los textos que ya se
   guardaron con los saltos convertidos en espacios. */

const MAX_ALTURA = 160;

export const esTactil = () => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
export const enterEnvia = (ev) => ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && !esTactil();

export function autoAjustar(ta) {
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight + 2, MAX_ALTURA) + 'px';
  ta.style.overflowY = ta.scrollHeight + 2 > MAX_ALTURA ? 'auto' : 'hidden';
}

document.addEventListener('input', (e) => {
  if (e.target.matches && e.target.matches('textarea[data-autoaltura]')) autoAjustar(e.target);
});

document.addEventListener('keydown', (e) => {
  const ta = e.target;
  if (!ta.matches || !ta.matches('textarea[data-enter-envia]') || !enterEnvia(e)) return;
  e.preventDefault();
  if (ta.form) ta.form.requestSubmit();
});
