/* ============================================================
   prompt-ia.js — «Copiar Prompt»: las instrucciones para crear un carrusel o una imagen estática
   en la IA de la persona (ChatGPT, Gemini, etc.), con los textos exactos y sus colores. Solo arma texto.
   ============================================================ */

const limpio = (t) => String(t || '').trim();

function colores(paleta) {
  const lista = (paleta || []).filter(Boolean);
  if (!lista.length) return '- No tengo colores definidos: elige una paleta moderna y MUY contrastada (un color de fondo intenso, uno vibrante para destacar y blanco o casi negro para el texto) y úsala en todo.';
  const usos = ['color principal (fondos y bloques)', 'color para destacar (palabras clave y detalles)', 'color de apoyo (formas y detalles secundarios)'];
  return lista.map((c, i) => `- ${c.toUpperCase()}: ${usos[i]}.`).join('\n')
    + '\n- Usa esos códigos exactos como protagonistas. Puedes sumar blanco y un tono casi negro'
    + (lista.length < 3 ? ', y un solo color vibrante que contraste para destacar palabras.' : '.')
    + '\n- Juega con el contraste: alterna fondos claros y oscuros de la misma paleta.';
}

function fotos(conImagenes, unidad) {
  return conImagenes
    ? `- Voy a ADJUNTAR mis fotos junto con este mensaje. Úsalas ${unidad === 'lámina' ? 'repartidas en las láminas, en el orden en que las adjunto' : 'como imagen principal'}.
- No cambies mi rostro, mi cuerpo ni mis productos. No inventes personas. Recorta sin cortar caras.
- Pon el texto en zonas limpias o sobre una capa suave para que se lea; nunca encima de la cara.
- Si todavía no ves mis fotos adjuntas, pídemelas antes de diseñar.`
    : '- SIN fotos mías ni personas reales: crea tú los elementos visuales (objetos, ilustraciones, texturas y formas) que cuenten la idea.';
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
    diseno: 'Cálido, cercano y humano: escenas y objetos del día a día que hagan sentir «eso me pasa». Nada agresivo ni de oferta.'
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

/* «Sello visual»: cada persona tiene su propia mezcla de letra, tipo de imagen y detalle de firma (sale de su cuenta,
   así que siempre es la misma). La forma de ordenar cambia en cada copia, para que su perfil no se vea repetido. */
export const SELLO = {
  letra: [
    'Serif editorial grande y elegante, con palabras clave en cursiva.',
    'Sans muy gruesa y condensada, en tamaños enormes, con cambios fuertes de escala.',
    'Sans geométrica redondeada y amable, con palabras clave en bloques de color.',
    'Serif gruesa de aire retro, con bajadas en una sans limpia.',
    'Sans moderna y limpia, combinada con palabras escritas a mano como con plumón.',
    'Sans ancha y firme, combinada con una serif fina en cursiva para lo emocional.'
  ],
  imagen: [
    'Objetos reales fotografiados y recortados, con sombra natural y profundidad.',
    'Ilustración plana de autor, con formas simples y mucha personalidad.',
    'Objetos 3D bien iluminados, con volumen y texturas suaves.',
    'Dibujo a mano de trazo suelto, como un boceto con intención, con rellenos de color.',
    'Figuras modeladas tipo plastilina, táctiles y expresivas.',
    'Primeros planos fotográficos de objetos en escena, con luz marcada y textura.'
  ],
  firma: [
    'Círculos, subrayados y flechas dibujados a mano sobre las palabras importantes.',
    'Palabras pasadas con destacador y notas adhesivas.',
    'Recortes de papel rasgado y cinta adhesiva, con sombras reales.',
    'Líneas finas, numeración y pequeñas etiquetas, como de revista.',
    'Etiquetas y pegatinas redondeadas, ligeramente inclinadas.',
    'Marcos, arcos y grandes formas geométricas que enmarcan lo importante.'
  ]
};

export const ORDENES = [
  'Texto gigante que manda, con la imagen asomando desde un borde.',
  'Imagen protagonista a sangre, con el texto en una zona limpia.',
  'Columnas asimétricas, como una página de revista.',
  'Bloques de color apilados, cada idea en el suyo.',
  'Composición centrada, con la imagen abrazando el texto por delante y por detrás.',
  'Diagonales y elementos inclinados, con mucho movimiento.'
];
let turno = Math.floor(Math.random() * ORDENES.length);
const siguienteOrden = () => ORDENES[turno++ % ORDENES.length];

// Número estable a partir de un texto (FNV-1a).
function numero(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);  // mezcla final: sin esto los ejes salen parecidos entre sí
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function selloDe(id) {
  const semilla = String(id || 'sin-cuenta');
  return Object.fromEntries(Object.entries(SELLO).map(([eje, lista]) => [eje, lista[numero(`${eje}|${semilla}`) % lista.length]]));
}

// Lo que el Laboratorio sabe de la persona y sirve para diseñar. Sin precios, links, correos ni teléfonos.
function resumen(texto) {
  const t = limpio(texto)
    .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+/gi, '')
    .replace(/(US\$|\$|€)\s?\d[\d.,]*|\+?\d[\d\s().-]{6,}\d/g, '')
    .replace(/\s+/g, ' ').trim();
  return t.length > 320 ? `${t.slice(0, 320).replace(/\s+\S*$/, '')}…` : t;
}

function negocio(fichas) {
  const dato = (fase, id) => {
    const items = fichas && fichas[fase] && fichas[fase].aprobada ? Object.values(fichas[fase].items || {}) : [];
    const item = items.find(x => x && x.id === id);
    return resumen(item && item.respuesta);
  };
  const filas = [
    ['Lo que ofrezco', [dato('fase3', 'nombre'), dato('fase3', 'transformacion')].filter(Boolean).join(': ')],
    ['La esencia de mi negocio', dato('fase1', 'esencia')],
    ['Mi cliente soñado', dato('fase2', 'quien')],
    ['Lo que le duele', dato('fase2', 'dolores')],
    ['Lo que desea', dato('fase2', 'deseos')],
    ['Mi voz y estilo', dato('fase1', 'voz')]
  ].filter(([, t]) => t);
  if (!filas.length) return '';
  return `SOBRE MI NEGOCIO (solo para que diseñes con criterio: NO escribas nada de esto en la imagen)
${filas.map(([n, t]) => `- ${n}: ${t}`).join('\n')}
- Elige objetos, escenas, ambientes y metáforas del mundo de este cliente y de este rubro, y que la personalidad del diseño suene como mi voz.

`;
}

const estilo = (id) => {
  const s = selloDe(id);
  return `MI SELLO VISUAL (respétalo siempre: es lo que hace reconocibles mis publicaciones)
- Letra: ${s.letra}
- Tipo de imagen: ${s.imagen}
- Detalle de firma: ${s.firma}
- Orden para ESTA publicación: ${siguienteOrden()}

SÉ CREATIVO (esto es lo más importante)
- Quiero un diseño que parezca hecho por un estudio creativo para una cuenta grande, NO una plantilla básica.
- Prohibido: fondo liso de un solo color con el texto centrado y un ícono de línea pequeño.
- Inspírate en lo que hace que un carrusel se comparta y se guarde: gancho gigante, contraste fuerte, jerarquía clara, sorpresa visual y ganas de ver la siguiente.
- En cada texto destaca de 1 a 3 palabras o la frase más fuerte: con un color de contraste, más tamaño, destacador, círculo o flecha. Puedes cortar las líneas como más impacte, sin cambiar las palabras.

ELECCIÓN DE LAS IMÁGENES DE APOYO (sé muy riguroso, tan importante como el diseño)
- Antes de diseñar, identifica en cada texto la situación, emoción o idea concreta que transmite, y elige la imagen que la MUESTRE: una escena, acción u objeto del mundo de la persona a quien le habla.
- Piensa al menos 3 opciones y usa la más directa y reconocible.
- Prueba obligatoria: tapa el texto. ¿La imagen por sí sola hace pensar en ese mismo mensaje? Si serviría igual para otro tema, descártala.
- Prohibido el adorno genérico o de asociación lejana (plantas, tazas, ampolletas, cohetes, dianas, engranajes, apretones de manos…), salvo que el texto hable de eso.
- Ejemplo: para «la rutina te supera» se muestra la rutina encima (ropa acumulada, platos, reloj, lista interminable), no una taza con una planta.
- Si ninguna imagen calza de verdad, no la pongas: resuélvelo con tipografía, color y formas.

LEGIBILIDAD
- Se tiene que leer en un teléfono: texto secundario de al menos 36 px y nada importante tapado.
- No agregues logos inventados, marcas de agua ni palabras que yo no te haya dado. Si adjunto mi logo, ponlo pequeño en una esquina.`;
};

const CTA = `CONTRASTE DEL LLAMADO A LA ACCIÓN (obligatorio)
- El llamado a la acción tiene que ROMPER con el resto del diseño: que se vea primero, incluso mirando la imagen en miniatura.
- Ponlo en un botón o bloque sólido con el color que MÁS contraste con su fondo, reservado solo para él (no lo uses en otras palabras ni adornos). Si mis colores no contrastan lo suficiente, usa un color vibrante exclusivo para el llamado.
- Fondo claro detrás de un botón intenso, o fondo oscuro detrás de un botón muy luminoso. Nunca tonos parecidos.
- Deja aire alrededor y baja la intensidad de todo lo demás: ningún otro elemento puede competir con él.
- Antes de entregar, pregúntate: si entrecierro los ojos, ¿lo primero que veo es el llamado a la acción? Si no, súbele el contraste.`;

const TEXTOS = `REGLA DE LOS TEXTOS (la más importante: manda sobre cualquier indicación de diseño)
- Escribe los textos EXACTAMENTE como están entre las marcas <<< >>>: mismas palabras, en el mismo orden, con las mismas mayúsculas y minúsculas, tildes, signos y emojis. No los traduzcas, resumas, completes ni corrijas. No escribas las marcas.
- Cada frase aparece UNA sola vez. Para destacar algo o ponerlo en un botón, usa esas mismas palabras en ese lugar: nunca las copies y además las dejes en el párrafo, ni las repitas abajo como firma o pie.
- Ejemplo: si el texto es «Si quieres más calma, sigue mi cuenta.», arriba va «Si quieres más calma,» y en el botón «sigue mi cuenta.». Nada más.
- No agregues ninguna palabra tuya: ni títulos, etiquetas, carteles ni letras dentro de los dibujos (libros, pantallas, papeles van sin texto). Lo único extra permitido es el número de lámina, si se pide.
- Antes de entregar, lee todo lo que se ve escrito en la imagen y compáralo palabra por palabra con mis textos. Si falta, sobra, cambia o se repite algo, corrígelo y vuelve a generar la imagen.`;

export function promptCarrusel(pieza, { paleta = [], conImagenes = false, perfil = {} } = {}) {
  const laminas = (pieza.laminas || []).map(limpio);
  const n = laminas.length;
  return `Actúa como director creativo de carruseles virales de Instagram. Diseña las imágenes finales de un carrusel de ${n} láminas, moderno, atrevido y con mucha personalidad.

${objetivo(pieza)}

${BASE}
- Entrega ${n} imágenes SEPARADAS (una por lámina), no una sola imagen con todas juntas. Numéralas 01, 02, 03… en ese orden.

${negocio(perfil.fichas)}COLORES
${colores(paleta)}

IMÁGENES
${fotos(conImagenes, 'lámina')}

${estilo(perfil.id)}

RITMO DEL CARRUSEL
- Se nota que es una misma serie (colores y letra), pero cada lámina cambia de composición: no repitas la misma distribución dos veces seguidas.
- Haz que algún elemento continúe de una lámina a la siguiente, para invitar a deslizar.
- Lámina 1 (portada): tiene que frenar el dedo. La palabra o idea más fuerte, gigante (mínimo 130 px), con el elemento visual más potente.
- De la lámina 1 a la ${n - 1}: una señal de deslizar (flecha) creativa y la numeración.
- Lámina ${n} (cierre): es el llamado a la acción y debe verse muy distinto a las láminas anteriores (cambia el fondo por completo): enorme, con flechas o elementos que apunten a él. Si pide comentar, escribir o responder una palabra, ESA palabra es lo más grande de la lámina (sin escribirla dos veces).

${CTA}

TEXTOS
${TEXTOS}

${laminas.map((t, i) => `Lámina ${i + 1}:\n<<<\n${t}\n>>>`).join('\n\n')}

Genera las ${n} láminas una por una, en orden. Antes de entregar cada una, revisa que el texto esté completo y sin errores.`;
}

export function promptImagen(pieza, { paleta = [], conImagenes = false, perfil = {} } = {}) {
  const partes = [['Título (lo más grande)', pieza.titular], ['Texto de apoyo', pieza.apoyo], ['Dato secundario', pieza.sesion], ['Botón o llamado a la acción (dentro de un botón destacado)', pieza.boton]]
    .filter(([, t]) => limpio(t));
  return `Actúa como director creativo de piezas virales de Instagram. Diseña UNA imagen estática final${pieza.pagada || pieza.anuncio ? ' para un anuncio' : ''}, moderna, atrevida y con mucha personalidad.

${objetivo(pieza)}

${BASE}

${negocio(perfil.fichas)}COLORES
${colores(paleta)}

IMÁGENES
${fotos(conImagenes, 'imagen')}

${estilo(perfil.id)}

COMPOSICIÓN
- El título tiene que frenar el dedo: es lo más grande (mínimo 110 px), con su palabra clave destacada.
- Orden de lectura: título, texto de apoyo y llamado a la acción.
- El llamado a la acción va muy destacado, más que cualquier otro elemento después del título.
${limpio(pieza.boton) ? `\n${CTA.replace('que se vea primero, incluso mirando la imagen en miniatura', 'que salte a la vista junto con el título, incluso en miniatura').replace('¿lo primero que veo es el llamado a la acción?', '¿el llamado a la acción salta a la vista?')}\n` : ''}${limpio(pieza.ideaVisual) ? `\nIDEA VISUAL (orientación, no la escribas en la imagen; si no cumple la elección rigurosa de imágenes, propón una mejor)\n${limpio(pieza.ideaVisual)}${conImagenes ? '' : ' (adáptala sin usar fotos ni personas)'}\n` : ''}
TEXTOS
${TEXTOS}

${partes.map(([nombre, t]) => `${nombre}:\n<<<\n${limpio(t)}\n>>>`).join('\n\n')}

Antes de entregar, revisa que el texto esté completo y sin errores.`;
}
