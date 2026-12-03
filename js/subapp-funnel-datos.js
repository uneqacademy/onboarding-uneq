/* ============================================================
   subapp-funnel-datos.js — Contenido de partida de la Configuración por etapa del funnel (sub app «Laboratorio UNEQ»)
   ============================================================
   Preguntas que definen la estrategia (las usará el Asistente Estratégico) y borrador de checklist por estrategia.
   Es solo el punto de partida: todo se edita en pantalla y lo guardado manda sobre esto. */

export const ESTRATEGIAS = [
  { id: 'sdv', nombre: 'SDV', fechaBase: 'el webinar' },
  { id: 'lzmto', nombre: 'LZMTO', fechaBase: 'la primera clase' },
  { id: 'vpc', nombre: 'VPC', fechaBase: 'el inicio de la captación' },
  { id: 'comunidad', nombre: 'COMUNIDAD', fechaBase: 'la confirmación de la estrategia' }
];

export const TIPOS_RESPUESTA = {
  opcion: 'Elegir una opción',
  texto: 'Texto abierto',
  numero: 'Cantidad',
  fecha: 'Fecha',
  fechahora: 'Fecha y hora'
};

export const CARGOS = [
  'Director de Estrategia y Marketing', 'Directora de Ventas y Comunicaciones', 'Directora de Operaciones', 'Copywriter y Voz de Marca',
  'Diseño e Identidad Visual', 'WebMaster', 'Gestora de Contenidos en RRSS', 'Automatizaciones', 'Publicidad y Marketing'
];

const TODAS = ['sdv', 'lzmto', 'vpc', 'comunidad'];
// Cómo lo pregunta el asistente en el chat. Admite {estrategia} y {clase}. Se puede editar en Configuración.
export const FRASES = {
  producto: 'Perfecto, vamos con un {estrategia}. ¿Cuál será el producto de venta final?',
  promesa: '¿Qué promesa le vamos a hacer a nuestra audiencia? Si quieres, la armamos juntos.',
  cantidadClases: '¿Cuántas clases tendrá el lanzamiento?',
  nombreClases: '¿Cómo se llamará la clase {clase}?',
  contenidoClases: 'Cuéntame qué vamos a enseñar en la clase {clase}.',
  nombreSesion: '¿Cómo se va a llamar la sesión?',
  contenidoSesion: '¿Qué contenido vamos a ver en la sesión?',
  modalidad: '¿Cómo van a entrar las personas? Elige la modalidad.',
  fechaClases: '¿Qué día y a qué hora será la clase {clase}?',
  fechaWebinar: '¿Qué día y a qué hora será el webinar?',
  captacionOrganica: '¿Desde qué día empezamos a captar de forma orgánica?',
  captacionPagada: '¿Y cuándo parten los anuncios pagados?'
};

const pregunta = (id, titulo, tipo, aplica, extra = {}) => ({ id, titulo, tipo, aplica, opciones: [], porClase: false, ia: false, bloqueada: false, nota: '', frase: FRASES[id] || '', ...extra });
const tarea = (texto, cargo, dias) => ({ tarea: texto, cargo, dias });

const [ESTRATEGIA, VENTAS, OPERACIONES, COPY, DISENO, WEB, REDES, AUTOMATIZA, PAUTA] = CARGOS;

const ENCUENTRO = {
  preguntas: [
    pregunta('estrategia', 'Selección de Estrategia', 'opcion', TODAS, { opciones: ESTRATEGIAS.map((e) => e.nombre), bloqueada: true, nota: 'Es la primera pregunta: según la respuesta se hacen las demás.' }),
    pregunta('producto', 'Selección de Producto de Venta Final', 'opcion', ['sdv', 'lzmto', 'vpc'], { opciones: ['Efecto 2E', 'Emprende Consciente', 'Maratón Digital', 'Membresía ONE', 'Sinergia on Stage', 'Sinergia', 'OPEN', 'BEGIN', 'Next', 'eXIT'] }),
    pregunta('promesa', 'Definición de Promesa', 'texto', TODAS, { ia: true }),
    pregunta('cantidadClases', 'Selección de Cantidad de Clases', 'numero', ['lzmto']),
    pregunta('nombreClases', 'Definición del Nombre de las Clases', 'texto', ['lzmto'], { ia: true, porClase: true }),
    pregunta('contenidoClases', 'Descripción del contenido de cada clase', 'texto', ['lzmto'], { ia: true, porClase: true }),
    pregunta('nombreSesion', 'Definición del Nombre de la Sesión', 'texto', ['sdv'], { ia: true }),
    pregunta('contenidoSesion', 'Descripción del contenido', 'texto', ['sdv'], { ia: true }),
    pregunta('modalidad', 'Selección de Modalidad', 'opcion', TODAS, {
      bloqueada: true,
      opciones: [
        'Web de Registro → Grupo de WhatsApp + API',
        'Web de Registro → API → Grupo de WhatsApp',
        'Web de Registro → Grupo de WhatsApp',
        'Directo API',
        'Directo Grupo',
        'Página Puente → Grupo de WhatsApp',
        'Página Puente → API → Grupo de WhatsApp'
      ],
      nota: 'En la página de registro se pide Nombre, Correo y WhatsApp. En «Web de Registro → Grupo de WhatsApp + API» la persona recibe un mensaje por API y además es invitada al grupo en la página de bienvenida, luego de registrarse.'
    }),
    pregunta('fechaClases', 'Fecha y hora de cada Clase', 'fechahora', ['lzmto'], { porClase: true, nota: 'La primera clase es la fecha principal del lanzamiento.' }),
    pregunta('fechaWebinar', 'Fecha y hora del Webinar', 'fechahora', ['sdv']),
    pregunta('captacionOrganica', 'Fecha de Inicio de Captación Orgánica', 'fecha', ['sdv', 'lzmto', 'vpc']),
    pregunta('captacionPagada', 'Fecha de Inicio de Captación Pagada', 'fecha', ['sdv', 'lzmto', 'vpc'])
  ],
  checklist: {
    sdv: [
      tarea('Aprobar la promesa, el nombre y el contenido de la sesión', ESTRATEGIA, -30),
      tarea('Escribir los textos de la página de registro, la página de bienvenida y los mensajes', COPY, -25),
      tarea('Diseñar las piezas gráficas (anuncios, carruseles e historias)', DISENO, -22),
      tarea('Crear la página de registro (Nombre, Correo, WhatsApp) y la de bienvenida', WEB, -21),
      tarea('Configurar la API, el grupo de WhatsApp y las automatizaciones', AUTOMATIZA, -20),
      tarea('Probar el recorrido completo: registro, mensaje y grupo', OPERACIONES, -18),
      tarea('Crear y programar el contenido de captación orgánica', REDES, -17),
      tarea('Montar las campañas de captación pagada', PAUTA, -15),
      tarea('Preparar la presentación y la oferta del webinar', ESTRATEGIA, -5),
      tarea('Programar los recordatorios del webinar', AUTOMATIZA, -2),
      tarea('Coordinar el webinar en vivo', OPERACIONES, 0),
      tarea('Hacer el seguimiento comercial a los interesados', VENTAS, 1)
    ],
    lzmto: [
      tarea('Aprobar la promesa y el nombre y contenido de cada clase', ESTRATEGIA, -35),
      tarea('Escribir los textos de las páginas, correos y mensajes del lanzamiento', COPY, -30),
      tarea('Diseñar la identidad y las piezas gráficas del lanzamiento', DISENO, -27),
      tarea('Crear la página de registro, la de bienvenida y las de cada clase', WEB, -25),
      tarea('Configurar la API, el grupo de WhatsApp y las automatizaciones', AUTOMATIZA, -23),
      tarea('Probar el recorrido completo antes de abrir la captación', OPERACIONES, -21),
      tarea('Crear y programar el contenido de captación orgánica', REDES, -20),
      tarea('Montar las campañas de captación pagada', PAUTA, -18),
      tarea('Preparar el material de cada clase', ESTRATEGIA, -7),
      tarea('Programar los recordatorios de cada clase', AUTOMATIZA, -2),
      tarea('Coordinar las clases en vivo', OPERACIONES, 0),
      tarea('Hacer el seguimiento comercial y el cierre', VENTAS, 3)
    ],
    vpc: [
      tarea('Aprobar la promesa y el guion del VPC', ESTRATEGIA, -20),
      tarea('Escribir los textos de las páginas, correos y mensajes', COPY, -16),
      tarea('Editar el video y diseñar las piezas gráficas', DISENO, -12),
      tarea('Crear las páginas según la modalidad elegida', WEB, -10),
      tarea('Configurar la API, el grupo de WhatsApp y las automatizaciones', AUTOMATIZA, -8),
      tarea('Probar el recorrido completo', OPERACIONES, -4),
      tarea('Crear y programar el contenido de captación orgánica', REDES, -3),
      tarea('Montar las campañas de captación pagada', PAUTA, -2),
      tarea('Hacer el seguimiento comercial a los interesados', VENTAS, 2)
    ],
    comunidad: [
      tarea('Aprobar la promesa de la comunidad', ESTRATEGIA, 2),
      tarea('Escribir los mensajes de bienvenida y las invitaciones', COPY, 5),
      tarea('Diseñar las piezas gráficas de la comunidad', DISENO, 7),
      tarea('Crear la página de entrada según la modalidad elegida', WEB, 9),
      tarea('Crear el grupo y configurar las automatizaciones', AUTOMATIZA, 10),
      tarea('Crear y programar el contenido de invitación', REDES, 12),
      tarea('Definir el calendario de actividad del grupo', OPERACIONES, 14)
    ]
  }
};

// Etapas sin preguntas definidas todavía quedan vacías.
export const PARTIDA = { encuentro: ENCUENTRO };
