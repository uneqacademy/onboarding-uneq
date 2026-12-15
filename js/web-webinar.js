/* ============================================================
   web-webinar.js — Plantilla incluida «Registro Webinar»: las preguntas para la Copy y cómo se arma la página
   ============================================================
   Sin pantalla ni base de datos: la Copy responde (web-ficha.js) y `armarPagina` devuelve los datos que dibuja
   web-publica/render.js. Regla: no se inventa nada. Lo que no se responde (testimonios, cifras, cupos) no aparece. */

export const NOMBRE_PLANTILLA = 'Registro Webinar';

const p = (id, texto, extra = {}) => ({ id, texto, tipo: 'texto', ...extra });
const largo = (id, texto, extra = {}) => p(id, texto, { tipo: 'largo', ...extra });
const lineas = (id, texto, extra = {}) => p(id, texto, { tipo: 'lineas', ayuda: 'Una idea por línea.', ...extra });

const pilar = (n, obligatorio) => [
  p(`pilar${n}Titulo`, `Pilar ${n}: ¿qué van a descubrir?`, { obligatorio }),
  lineas(`pilar${n}Puntos`, `Pilar ${n}: tres puntos concretos`)
];
const publico = (n, ejemplo) => [
  p(`publico${n}Titulo`, `Perfil ${n}: ¿quién es?`, { inicial: ejemplo }),
  lineas(`publico${n}Puntos`, `Perfil ${n}: ¿qué le pasa o qué va a lograr?`)
];
const testimonio = (n) => [
  p(`test${n}Nombre`, `Testimonio ${n}: nombre de la persona`),
  p(`test${n}Titular`, `Testimonio ${n}: su logro en una línea`, { ejemplo: 'Aumenté mis ventas en 30 días' }),
  largo(`test${n}Texto`, `Testimonio ${n}: lo que dijo, con sus palabras`),
  p(`test${n}Estrellas`, `Testimonio ${n}: estrellas que puso`, { tipo: 'opcion', opciones: ['', '5', '4'], ayuda: 'Déjalo vacío si no puso nota.' })
];
const faq = (n, pregunta) => [
  p(`faq${n}Pregunta`, `Pregunta frecuente ${n}`, { inicial: pregunta }),
  largo(`faq${n}Respuesta`, `Respuesta ${n}`)
];

export const PASOS = [
  { id: 'evento', titulo: 'El evento', preguntas: [
    p('nombre', '¿Cómo se llama el webinar o sesión?', { obligatorio: true }),
    p('fechaHora', '¿Qué día y a qué hora es?', { tipo: 'fechahora', obligatorio: true, ayuda: 'En la hora de tu computador. De aquí sale la cuenta regresiva.' }),
    p('fechaTexto', '¿Cómo quieres que se lea la fecha?', { ejemplo: 'Jueves 19 de octubre · 19:00 (hora de Chile)', ayuda: 'Si la dejas vacía la escribimos sola.' }),
    p('aviso', 'Aviso destacado arriba', { inicial: '¡En vivo y 100% gratuito!' })
  ] },
  { id: 'titular', titulo: 'El titular (gancho)', preguntas: [
    p('resultado', 'Cómo… ¿qué resultado desea lograr la persona?', { obligatorio: true, ejemplo: 'vender tu primer programa' }),
    p('tiempo', '¿En cuánto tiempo?', { ejemplo: '30 días', ayuda: 'Solo si es una promesa real. Puede quedar vacío.' }),
    p('dolor', '¿Sin qué? (su principal punto de dolor)', { ejemplo: 'perseguir clientes' }),
    largo('bajada', 'Una frase que explique el titular', { obligatorio: true })
  ] },
  { id: 'registro', titulo: 'El formulario de registro', preguntas: [
    p('formTitulo', 'Título del formulario', { inicial: 'Reserva tu acceso gratuito' }),
    p('formBoton', 'Texto del botón', { inicial: '¡Sí, quiero registrarme gratis! →' }),
    p('campos', '¿Qué datos se piden?', { tipo: 'opcion', opciones: ['Nombre y correo', 'Nombre, correo y WhatsApp'], inicial: 'Nombre y correo' }),
    p('urgencia', 'Frase de cupos o urgencia', { ayuda: 'Solo si es verdad (cupos reales). Si la dejas vacía no aparece.' })
  ] },
  { id: 'prueba', titulo: 'Prueba social', preguntas: [
    p('pruebaTexto', 'Cifra o frase de respaldo', { ejemplo: '+1.200 personas ya participaron', ayuda: 'Solo cifras reales. Puede quedar vacío.' }),
    lineas('logos', '¿Qué logos se muestran? (medios, marcas, aliados)', { ayuda: 'Uno por línea. Las imágenes las sube Diseño.' })
  ] },
  { id: 'aprender', titulo: 'Lo que van a aprender (3 pilares)', preguntas: [
    p('pilaresTitulo', 'Título de la sección', { inicial: '¿Qué vas a descubrir en este entrenamiento gratuito?' }),
    ...pilar(1, true), ...pilar(2, true), ...pilar(3, true)
  ] },
  { id: 'publico', titulo: '¿Para quién es?', preguntas: [
    p('publicoTitulo', 'Título de la sección', { inicial: '¿Para quién es este webinar?' }),
    ...publico(1, 'Emprendedores y dueños de negocio'), ...publico(2, 'Creadores de contenido'), ...publico(3, 'Consultores y profesionales')
  ] },
  { id: 'anfitrion', titulo: 'Quién lo dicta', preguntas: [
    p('expertoNombre', 'Nombre de quien dicta', { obligatorio: true }),
    lineas('expertoInsignias', 'Credenciales cortas', { ayuda: 'Una por línea. Solo datos reales.' }),
    largo('expertoBio', 'Su historia en pocas líneas')
  ] },
  { id: 'testimonios', titulo: 'Testimonios', nota: 'Solo testimonios reales y con permiso. Si no hay, déjalo vacío: la sección no aparece.', preguntas: [...testimonio(1), ...testimonio(2), ...testimonio(3)] },
  { id: 'cierre', titulo: 'Segundo llamado (antes del final)', preguntas: [
    p('cierreTitulo', 'Pregunta de cierre', { inicial: '¿Vas a dejar pasar esta oportunidad?' }),
    p('cierreBoton', 'Texto del botón', { inicial: 'Reservar mi lugar gratis ahora' }),
    p('cierreUrgencia', 'Frase de urgencia', { ayuda: 'Solo si es verdad.' })
  ] },
  { id: 'preguntas', titulo: 'Preguntas frecuentes', nota: 'La pregunta sin respuesta no aparece.', preguntas: [
    ...faq(1, '¿Es realmente gratis?'), ...faq(2, '¿Queda grabado?'), ...faq(3, '¿Cuánto dura?'), ...faq(4, '')
  ] },
  { id: 'pie', titulo: 'Pie de página', preguntas: [
    largo('pie', 'Aviso legal (disclaimer) y derechos', { inicial: `© ${new Date().getFullYear()} UNEQ. Los resultados dependen del trabajo y contexto de cada persona.`, ayuda: 'Los enlaces de Términos, Privacidad y Cookies se agregan solos.' })
  ] }
];

export const TODAS = PASOS.flatMap((s) => s.preguntas);

const limpio = (v) => String(v === undefined || v === null ? '' : v).trim();
// Las marcas de formato se escriben con corchetes: se quitan de lo que se mete dentro de una.
const sinCorchetes = (v) => limpio(v).replace(/[[\]]/g, '');
const renglones = (v) => limpio(v).split('\n').map((x) => x.replace(/^\s*[-•✓·*]\s*/, '').trim()).filter(Boolean);

export const faltan = (r) => TODAS.filter((q) => q.obligatorio && !limpio((r || {})[q.id]));

export function fechaLegible(fechaHora) {
  const d = new Date(limpio(fechaHora));
  if (isNaN(d)) return '';
  const dia = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(d).replace(',', '');
  const hora = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} · ${hora} (hora de Chile)`;
}

// Lo que ya se sabe de la estrategia confirmada en el Asistente Estratégico (estrategias/activas/{id}).
export function desdeEstrategia(estrategia) {
  const r = {};
  Object.values((estrategia && estrategia.respuestas) || {}).forEach((x) => { if (x && x.clave) r[x.clave] = x.valor; });
  const primera = (...claves) => limpio(claves.map((c) => r[c]).find(Boolean));
  const salida = {
    nombre: primera('nombreSesion', 'nombreRecurso', 'nombreClases__1'),
    fechaHora: primera('fechaWebinar', 'fechaClases__1').slice(0, 16),
    bajada: primera('promesa'),
    pilar1Titulo: '',
    campos: 'Nombre, correo y WhatsApp'
  };
  return Object.fromEntries(Object.entries(salida).filter(([, v]) => v));
}

export const respuestasIniciales = (estrategia) => ({
  ...Object.fromEntries(TODAS.filter((q) => q.inicial).map((q) => [q.id, q.inicial])),
  ...(estrategia ? desdeEstrategia(estrategia) : {})
});

// Devuelve los datos de la página. Los huecos de imagen quedan marcados para que Diseño los llene.
export function armarPagina(respuestas) {
  const r = respuestas || {};
  const v = (id) => limpio(r[id]);
  const campos = v('campos') === 'Nombre, correo y WhatsApp' ? ['nombre', 'correo', 'whatsapp'] : ['nombre', 'correo'];
  const resaltado = (t) => `[c=#ffd23f]${sinCorchetes(t)}[/c]`;
  const titular = ['Cómo', resaltado(v('resultado') || '[completar resultado]'),
    v('tiempo') ? `en solo ${resaltado(v('tiempo'))}` : '', v('dolor') ? `sin ${resaltado(v('dolor'))}` : ''].filter(Boolean).join(' ');
  const fecha = v('fechaTexto') || fechaLegible(v('fechaHora'));
  const momento = new Date(v('fechaHora'));

  const tarjetas = (prefijo) => [1, 2, 3].map((n) => ({ titulo: v(`${prefijo}${n}Titulo`), puntos: renglones(r[`${prefijo}${n}Puntos`]).join('\n') }))
    .filter((x) => x.titulo || x.puntos);

  const testimonios = [1, 2, 3].map((n) => ({ nombre: v(`test${n}Nombre`), titulo: v(`test${n}Titular`), texto: v(`test${n}Texto`), estrellas: v(`test${n}Estrellas`) }))
    .filter((x) => x.nombre && x.texto);

  const preguntas = [1, 2, 3, 4].map((n) => ({ titulo: v(`faq${n}Pregunta`), texto: v(`faq${n}Respuesta`) })).filter((x) => x.titulo && x.texto);

  const logos = renglones(r.logos);

  const secciones = [
    { tipo: 'barra', fecha, aviso: v('aviso'), ...(isNaN(momento) ? {} : { termina: momento.toISOString() }) },
    { tipo: 'portada', sobretitulo: v('nombre'), titulo: titular, texto: v('bajada'), pideImagen: true, imagenModo: 'abajo' },
    { tipo: 'formulario', lugar: 'portada', titulo: v('formTitulo'), boton: v('formBoton'), nota: [v('urgencia'), 'Respetamos tu privacidad: no enviamos spam.'].filter(Boolean).join('\n'), campos },
    ...(v('pruebaTexto') || logos.length ? [{ tipo: 'logos', fondo: 'suave', texto: v('pruebaTexto'), items: logos.map((titulo) => ({ titulo })), pideImagen: true }] : []),
    { tipo: 'lista', estilo: 'tarjetas', titulo: v('pilaresTitulo'), items: tarjetas('pilar').map((x, i) => ({ icono: ['🎯', '🚀', '💡'][i], ...x })) },
    { tipo: 'lista', estilo: 'tarjetas', fondo: 'suave', titulo: v('publicoTitulo'), pideImagen: true, avatares: true, items: tarjetas('publico') },
    { tipo: 'perfil', titulo: v('expertoNombre') ? `Sobre ${v('expertoNombre')}` : '', insignias: renglones(r.expertoInsignias).join('\n'), texto: v('expertoBio'), pideImagen: true },
    ...(testimonios.length ? [{ tipo: 'testimonios', fondo: 'suave', titulo: 'Testimonios y casos de éxito', pideImagen: true, items: testimonios }] : []),
    { tipo: 'formulario', estilo: 'linea', fondo: 'acento', titulo: v('cierreTitulo'), boton: v('cierreBoton'), nota: v('cierreUrgencia'), campos },
    ...(preguntas.length ? [{ tipo: 'preguntas', titulo: 'Preguntas frecuentes', items: preguntas }] : []),
    { tipo: 'pie', texto: v('pie') }
  ];
  return {
    titulo: v('nombre').slice(0, 90) || NOMBRE_PLANTILLA,
    tema: { estilo: 'webinar', fondo: '#ffffff', texto: '#12203a', acento: '#f97316', acento2: '#0b1f4d', acentoTexto: '#ffffff', tarjeta: '#f2f5fb', fuente: 'moderna', logo: true },
    secciones
  };
}
