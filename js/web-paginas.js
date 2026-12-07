/* ============================================================
   web-paginas.js — Tipos de página de «Creación de WEB» y sus borradores de descripción y Skills
   ============================================================
   Cada página pertenece a una estrategia del Director Estratégico (más las instrucciones generales, que valen para todas).
   Lo que se guarde en estrategias/configWeb/{id} manda sobre estos borradores. */

export const GENERAL = {
  id: 'general',
  nombre: 'Instrucciones generales (valen para todas las páginas)',
  descripcion: 'Páginas web de UNEQ, pensadas primero para el teléfono. Cada página tiene un solo objetivo y un solo botón principal.',
  skills: [
    'Escribe en español, tratando de tú, con un tono cercano, claro y seguro.',
    'Frases cortas y párrafos de una a tres líneas. Nada de tecnicismos sin explicar.',
    'El titular dice qué consigue la persona, no el nombre del evento.',
    'El botón principal usa un verbo y el beneficio («Quiero mi lugar») y se repite al final.',
    'Usa solo los datos entregados (fecha, hora, precio, enlaces). Si falta uno, déjalo marcado para completar.',
    'No inventes testimonios, cifras, cupos limitados ni cuentas regresivas.'
  ].join('\n')
};

const pagina = (id, nombre, descripcion, ...skills) => ({ id, nombre, descripcion, skills: skills.join('\n') });

export const ESTRATEGIAS_WEB = [
  {
    id: 'sdv', nombre: 'SDV · Sesión de Validación',
    nota: 'Con registro web se usan Registro y Bienvenida; con página puente, solo la Puente. Directo al grupo no lleva páginas.',
    paginas: [
      pagina('sdv_registro', 'Registro',
        'Página donde la persona se inscribe a la sesión en vivo gratuita. Pide nombre, correo y WhatsApp.',
        'Orden: titular con la promesa, fecha y hora, formulario, qué va a aprender (3 puntos), para quién es y quién la dicta.',
        'El formulario se ve sin bajar mucho en el teléfono.',
        'Deja claro que es en vivo y sin costo.'),
      pagina('sdv_bienvenida', 'Bienvenida',
        'Página que se ve después de registrarse. Confirma el lugar e invita a entrar al grupo de WhatsApp.',
        'Empieza confirmando que el registro quedó listo.',
        'Pide un solo paso siguiente: entrar al grupo, con un botón grande.',
        'Explica que en el grupo llegan el enlace de la sesión y los recordatorios. Repite fecha y hora.'),
      pagina('sdv_puente', 'Página Puente',
        'Página corta que presenta la sesión y lleva directo al grupo de WhatsApp, sin formulario.',
        'Muy breve: titular, fecha y hora, 3 beneficios y el botón para entrar al grupo.',
        'El botón se ve sin bajar la página.')
    ]
  },
  {
    id: 'lzmto', nombre: 'LZMTO · Lanzamiento',
    nota: 'Un lanzamiento usa todas estas páginas; la de Clase se repite según la cantidad de clases.',
    paginas: [
      pagina('lzmto_registro', 'Registro',
        'Inscripción a las clases gratuitas del lanzamiento. Pide nombre, correo y WhatsApp.',
        'Titular con la transformación que dejan las clases en conjunto.',
        'Muestra el calendario: cada clase con su fecha, hora y qué se verá.',
        'El formulario aparece arriba y el botón se repite al final.'),
      pagina('lzmto_bienvenida', 'Bienvenida',
        'Se ve después de registrarse: confirma el lugar e invita al grupo de WhatsApp.',
        'Confirma el registro y pide entrar al grupo como único paso siguiente.',
        'Repite el calendario de clases para que lo agende.'),
      pagina('lzmto_clase', 'Clase',
        'Página de una clase del lanzamiento, con su video y lo que se trabaja en ella.',
        'Arriba el video; debajo, el tema, un resumen en puntos y la tarea o acción de esa clase.',
        'Anuncia qué viene en la siguiente clase y cuándo.'),
      pagina('lzmto_consumo', 'Consumo (todas las clases)',
        'Página donde están todas las clases del lanzamiento para verlas.',
        'Las clases en orden, cada una con su número, título, video y una línea de lo que se aprende.',
        'Las que aún no se publican se muestran como «Disponible el…» con su fecha.'),
      pagina('lzmto_venta', 'Venta',
        'Página de venta de la oferta que se presenta en el lanzamiento.',
        'Orden: promesa, para quién es, el problema, qué incluye, cómo funciona, precio, preguntas frecuentes y botón de compra.',
        'El botón lleva al enlace de pago y se repite en varias secciones.',
        'Garantías, plazos y bonos solo si vienen en los datos.')
    ]
  },
  {
    id: 'vpc', nombre: 'VPC · Video Primera Conexión',
    nota: 'La persona se registra y en la Bienvenida ve el video.',
    paginas: [
      pagina('vpc_registro', 'Registro',
        'Inscripción para ver el Video de Primera Conexión. Pide nombre, correo y WhatsApp.',
        'Titular que despierte curiosidad por lo que muestra el video, sin exagerar.',
        'Muy corta: promesa, 3 puntos de lo que va a descubrir y el formulario.'),
      pagina('vpc_bienvenida', 'Bienvenida con el video',
        'Página que se ve después de registrarse y donde está el Video de Primera Conexión.',
        'Una línea de bienvenida y el video de inmediato, sin distracciones arriba.',
        'Debajo del video, un solo llamado a la acción con el siguiente paso.')
    ]
  },
  {
    id: 'comunidad', nombre: 'COMUNIDAD',
    nota: 'Estrategia de Encuentro: invita a la comunidad gratuita.',
    paginas: [
      pagina('comunidad_invitacion', 'Invitación a la comunidad',
        'Página que invita a unirse a la comunidad gratuita de WhatsApp.',
        'Titular con el para qué de la comunidad y su nombre.',
        'Qué recibe quien entra (3 a 5 puntos), para quién es y el botón para unirse.',
        'No menciones precios ni ventas.')
    ]
  }
];

export const TODAS_LAS_PAGINAS = [GENERAL, ...ESTRATEGIAS_WEB.flatMap((e) => e.paginas)];
