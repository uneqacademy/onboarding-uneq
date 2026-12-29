/* ============================================================
   prompt-ia.js — «Copiar Prompt»: las instrucciones para crear un carrusel o una imagen estática
   en la IA de la persona (ChatGPT, Gemini, etc.), con los textos exactos y sus colores. Solo arma texto.
   ============================================================ */

const limpio = (t) => String(t || '').trim();

function colores(paleta) {
  const lista = (paleta || []).filter(Boolean);
  if (!lista.length) return '- No tengo colores definidos: elige una paleta sobria y elegante de máximo 3 colores y úsala igual en todo.';
  const usos = ['color principal (fondos y títulos)', 'color para destacar (palabras clave, botón y detalles)', 'color de apoyo (detalles secundarios)'];
  return lista.map((c, i) => `- ${c.toUpperCase()}: ${usos[i]}.`).join('\n')
    + '\n- Usa esos códigos exactos. Puedes sumar solo blanco y un tono casi negro para que el texto se lea bien.';
}

function fotos(conImagenes, unidad) {
  return conImagenes
    ? `- Voy a ADJUNTAR mis fotos junto con este mensaje. Úsalas ${unidad === 'lámina' ? 'repartidas en las láminas, en el orden en que las adjunto' : 'como imagen principal'}.
- No cambies mi rostro, mi cuerpo ni mis productos. No inventes personas. Recorta sin cortar caras.
- Pon el texto en zonas limpias o sobre una capa suave para que se lea; nunca encima de la cara.
- Si todavía no ves mis fotos adjuntas, pídemelas antes de diseñar.`
    : '- SIN fotos ni personas: usa fondos de color, formas simples y, si ayuda, íconos sencillos. El protagonista es el texto.';
}

/* Para qué sirve el contenido según su etapa: la IA lo usa para decidir jerarquía, tono visual y peso del llamado a la acción. */
const ETAPAS = {
  atraccion: {
    nombre: 'Atracción',
    objetivo: 'Que personas que todavía no me conocen se detengan, se identifiquen y me sigan. Todavía NO se vende nada.',
    diseno: 'Máximo contraste y curiosidad: el gancho es lo primero que se ve. Nada que parezca publicidad, precio ni oferta.'
  },
  conexion: {
    nombre: 'Conexión',
    objetivo: 'Construir vínculo y confianza: que me conozcan, sientan que los entiendo y lleguen hasta el final. Todavía NO se vende.',
    diseno: 'Cálido, cercano y humano: tonos amables, mucho aire y lectura tranquila. Nada agresivo ni de oferta.'
  },
  encuentro: {
    nombre: 'Encuentro',
    objetivo: 'Que la persona dé el paso de acercarse: comentar, escribir, registrarse o unirse, según lo que pida el llamado a la acción. Se da valor, sin cerrar una venta.',
    diseno: 'Tiene que sentirse como una invitación clara: el llamado a la acción destaca y se entiende qué hacer en un segundo.'
  },
  venta: {
    nombre: 'Venta',
    objetivo: 'Que la persona decida comprar: claridad sobre la propuesta, confianza y un llamado directo a la acción.',
    diseno: 'Ordenado y seguro: la propuesta se entiende de inmediato y el botón es muy visible. Sin urgencia, precios ni resultados que no estén en los textos.'
  }
};

function objetivo(pieza) {
  const e = ETAPAS[pieza.etapaGen];
  const pagado = pieza.pagada || !!pieza.anuncio;
  const lineas = [
    e ? `- Etapa: ${e.nombre}.` : '',
    pagado ? '- Tipo: ANUNCIO PAGADO para Meta Ads (Facebook e Instagram).' : '- Tipo: publicación orgánica de Instagram.',
    e ? `- Objetivo: ${e.objetivo}` : '',
    limpio(pieza.titulo) ? `- Idea central (no la escribas en la imagen): ${limpio(pieza.titulo)}` : '',
    e ? `- Cómo debe verse para lograrlo: ${e.diseno}` : '',
    pagado ? '- Como anuncio: debe detener el dedo en menos de un segundo, con un solo mensaje principal, poco texto a la vista y el llamado a la acción evidente. Respeta las políticas de publicidad de Meta: nada de «antes y después», promesas exageradas, botones o notificaciones falsas, ni frases que señalen atributos personales de quien mira.' : ''
  ].filter(Boolean);
  const texto = limpio(pagado ? pieza.anuncio : pieza.descripcion);
  if (texto) lineas.push(`- Contexto: este es el texto que acompañará a la imagen. Úsalo solo para entender el tono; NO lo escribas en la imagen:\n"""\n${texto}\n"""`);
  return `OBJETIVO DE ESTE CONTENIDO\n${lineas.join('\n')}`;
}

const BASE = `MEDIDAS Y FORMATO
- Tamaño exacto: 1080 × 1350 píxeles (vertical, 4:5, para Instagram). JPG o PNG.
- Deja un margen libre de al menos 90 píxeles en todos los bordes.`;

const ESTILO = `ESTILO
- Diseño limpio, moderno y profesional, con mucho espacio libre.
- Letra sin adornos y muy legible en un teléfono. Título grande (mínimo 70 px) y texto secundario de al menos 36 px.
- Alto contraste entre el texto y el fondo.
- No agregues logos inventados, marcas de agua ni textos que yo no te haya dado. Si adjunto mi logo, ponlo pequeño en una esquina.`;

const TEXTOS = 'Copia los textos EXACTAMENTE como están entre las marcas <<< >>>: mismas palabras, tildes, signos y emojis. No los traduzcas, resumas ni corrijas. No escribas las marcas en la imagen.';

export function promptCarrusel(pieza, { paleta = [], conImagenes = false } = {}) {
  const laminas = (pieza.laminas || []).map(limpio);
  const n = laminas.length;
  return `Actúa como un diseñador experto en carruseles de Instagram. Crea las imágenes finales de un carrusel de ${n} láminas.

${objetivo(pieza)}

${BASE}
- Entrega ${n} imágenes SEPARADAS (una por lámina), no una sola imagen con todas juntas. Numéralas 01, 02, 03… en ese orden.

COLORES
${colores(paleta)}

IMÁGENES
${fotos(conImagenes, 'lámina')}

${ESTILO}
- Todas las láminas deben verse como una misma serie: mismos colores, letra y posiciones.
- La lámina 1 es la portada: debe detener el dedo, con el texto muy grande. En las láminas 1 a ${n - 1} pon una señal discreta para deslizar (→). La lámina ${n} es el cierre y su llamado a la acción debe destacar.

TEXTOS
${TEXTOS}

${laminas.map((t, i) => `Lámina ${i + 1}:\n<<<\n${t}\n>>>`).join('\n\n')}

Genera las ${n} láminas una por una, en orden. Antes de entregar cada una, revisa que el texto esté completo y sin errores.`;
}

export function promptImagen(pieza, { paleta = [], conImagenes = false } = {}) {
  const partes = [['Título (lo más grande)', pieza.titular], ['Texto de apoyo', pieza.apoyo], ['Dato secundario', pieza.sesion], ['Botón o llamado a la acción (dentro de un botón destacado)', pieza.boton]]
    .filter(([, t]) => limpio(t));
  return `Actúa como un diseñador experto en publicaciones de Instagram. Crea UNA imagen estática final${pieza.pagada || pieza.anuncio ? ' para un anuncio' : ''}.

${objetivo(pieza)}

${BASE}

COLORES
${colores(paleta)}

IMÁGENES
${fotos(conImagenes, 'imagen')}

${ESTILO}
- Orden de lectura: título, texto de apoyo y llamado a la acción.
${limpio(pieza.ideaVisual) ? `\nIDEA VISUAL (orientación, no la escribas en la imagen)\n${limpio(pieza.ideaVisual)}${conImagenes ? '' : ' (adáptala sin usar fotos ni personas)'}\n` : ''}
TEXTOS
${TEXTOS}

${partes.map(([nombre, t]) => `${nombre}:\n<<<\n${limpio(t)}\n>>>`).join('\n\n')}

Antes de entregar, revisa que el texto esté completo y sin errores.`;
}
