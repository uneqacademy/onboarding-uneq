/* ============================================================
   subapp-funnel-datos.js — Contenido de partida de la Configuración por etapa del funnel (sub app «Laboratorio UNEQ»)
   ============================================================
   Preguntas que definen la estrategia (las usará el Asistente Estratégico) y borrador de checklist por estrategia.
   Es solo el punto de partida: todo se edita en pantalla y lo guardado manda sobre esto. */

// Estrategias de partida. En Configuración se agregan, renombran y eliminan; lo guardado manda sobre esta lista.
// base: fecha desde la que se cuentan los plazos del checklist. venta: si además se usa para crear contenido de Venta.
const estrategia = (id, nombre, base, venta) => ({ id, nombre, base, venta, textoEncuentro: '', textoVenta: '' });
export const ESTRATEGIAS = [
  estrategia('sdv', 'SDV', 'fechaWebinar', true),
  estrategia('lzmto', 'LZMTO', 'fechaClases', true),
  estrategia('vpc', 'VPC', 'captacionOrganica', true),
  estrategia('comunidad', 'COMUNIDAD', 'hoy', false),
  estrategia('leadmagnet', 'Lead Magnet', 'captacionOrganica', false)
];
export const BASES = {
  fechaWebinar: 'el webinar', fechaClases: 'la primera clase', captacionOrganica: 'el inicio de la captación',
  captacionPagada: 'el inicio de la captación pagada', hoy: 'la confirmación de la estrategia'
};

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

const TODAS = ['sdv', 'lzmto', 'vpc', 'comunidad', 'leadmagnet'];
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
  captacionPagada: '¿Y cuándo parten los anuncios pagados?',
  formatoRecurso: '¿Qué formato tendrá el Lead Magnet?',
  nombreRecurso: '¿Cómo se va a llamar el Lead Magnet?',
  contenidoRecurso: '¿Qué va a recibir la persona con el Lead Magnet?'
};

const pregunta = (id, titulo, tipo, aplica, extra = {}) => ({ id, titulo, tipo, aplica, opciones: [], porClase: false, ia: false, bloqueada: false, nota: '', frase: FRASES[id] || '', ...extra });
const tarea = (texto, cargo, dias, copy) => ({ tarea: texto, cargo, dias, ...(copy ? { copy } : {}) });

/* ---------- Tareas de Copy (checklist con subpasos) ---------- */
// Cada tarea de Copy lleva una lista de entregables (grupos con ítems) que se arma al confirmar la estrategia, según las cantidades
// que el Director deja en Configuración. `seccion` es el lugar de la app donde se trabaja (el link directo de la tarea).
export const COPY_SDV = ['web', 'anuncios', 'api', 'grupo', 'correos'];
export const DISENO_SDV = ['dis_anuncios', 'dis_web', 'dis_organico', 'dis_otras'];
export const COPY_TAREAS = {
  web: { titulo: 'Copy Sitio WEB', dias: -26, seccion: 'web', recurso: 'Creación de WEB',
    indicaciones: 'Textos completos del sitio, página por página, listos para cargar en la pestaña WEB y construir con la plantilla elegida. Cuando la Directora Comunicacional lo apruebe, haz los ajustes que pida y recién ahí márcalo como completado.' },
  anuncios: { titulo: 'Copy Anuncios META Ads', dias: -26, seccion: 'laboratorio', recurso: 'Generación de Contenido',
    indicaciones: 'Cada ángulo de venta lleva: 3 copys para gráficas, 3 guiones de video, 5 captions, 5 títulos y 5 descripciones. Marca cada entregable a medida que lo termines.' },
  api: { titulo: 'Copy API (FunnelChat)', dias: -24, seccion: 'laboratorio', recurso: 'Generación de Contenido',
    indicaciones: 'Todos los flujos y mensajes deben quedar listos para montarse en FunnelChat. Revisa que cada flujo tenga sus mensajes completos y en orden.' },
  grupo: { titulo: 'Copy Grupo de WhatsApp', dias: -23, seccion: 'laboratorio', recurso: 'Generación de Contenido',
    indicaciones: 'Todos los mensajes que se enviarán cada día al grupo de la SDV, uno por día, hasta el día del webinar.' },
  correos: { titulo: 'Copy Correos Electrónicos', dias: -21, seccion: 'email', recurso: 'Email Marketing',
    indicaciones: 'El copy de cada correo que se enviará durante la estrategia: asunto, texto y llamado a la acción.' }
};
// Tareas de Diseño (misma mecánica que Copy: lista de entregables según las cantidades). Se apoyan en el copy aprobado.
Object.assign(COPY_TAREAS, {
  dis_anuncios: { titulo: 'Diseño gráficas Anuncios META Ads', dias: -22, seccion: 'laboratorio', recurso: 'Generación de Contenido',
    indicaciones: 'Una gráfica por cada copy para gráficas que escribió Copy, agrupadas por ángulo. Usa la identidad visual de UNEQ y el texto aprobado. Pega el link de la carpeta (Canva u otra) con todas las piezas.' },
  dis_web: { titulo: 'Diseño imágenes Sitio WEB', dias: -23, seccion: 'web', recurso: 'Creación de WEB',
    indicaciones: 'Imágenes de cada página del sitio, con las medidas que pide la plantilla elegida (portada, fondos, logo). Entrégalas listas para cargar en la pestaña WEB.' },
  dis_organico: { titulo: 'Diseño piezas de captación orgánica', dias: -20, seccion: 'laboratorio', recurso: 'Generación de Contenido',
    indicaciones: 'Carruseles e historias para la captación orgánica de la SDV, con los textos aprobados por Copy y la identidad visual de UNEQ.' },
  dis_otras: { titulo: 'Diseño de otras piezas (correos y grupo)', dias: -19, seccion: 'email', recurso: 'Email Marketing',
    indicaciones: 'Banner o imagen para los correos y portada del grupo de WhatsApp, según lo que lleve esta estrategia.' }
});
export const COPY_ENLACES = { web: 'Creación de WEB', laboratorio: 'Generación de Contenido', email: 'Email Marketing' };

// Cantidades que define el Director (por estrategia). Valor de partida para SDV.
export const CANTIDADES_PARTIDA = {
  sdv: { angulos: 6, correos: 5, flujos: 3, mensajesFlujo: 5, diasGrupo: 0, carruseles: 3, historias: 5 }   // diasGrupo 0 = automático (desde la captación hasta el webinar)
};
export const CAMPOS_CANTIDAD = {
  angulos: { nombre: 'Ángulos de venta (Anuncios META)', min: 1, max: 20 },
  correos: { nombre: 'Correos electrónicos', min: 0, max: 60 },
  flujos: { nombre: 'Flujos de API', min: 0, max: 20 },
  mensajesFlujo: { nombre: 'Mensajes por flujo de API', min: 1, max: 30 },
  diasGrupo: { nombre: 'Días de mensajes en el grupo (0 = automático)', min: 0, max: 60 },
  carruseles: { nombre: 'Carruseles de captación orgánica (Diseño)', min: 0, max: 30 },
  historias: { nombre: 'Historias de captación orgánica (Diseño)', min: 0, max: 30 }
};
export const GRAFICAS_POR_ANGULO = 3;   // una gráfica por cada «copy para gráficas» de Copy
export const ENTREGABLES_ANGULO = ['3 copys para gráficas', '3 guiones de video', '5 captions', '5 títulos', '5 descripciones'];

const aFecha = (x) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(x || '')); return m ? Date.parse(m[1] + 'T12:00:00Z') : NaN; };
// Días de mensajes en el grupo: lo configurado o, en automático, desde que parte la captación hasta el webinar (entre 1 y 30; 7 si faltan fechas).
export function diasDelGrupo(cant, resp) {
  if (cant.diasGrupo > 0) return cant.diasGrupo;
  const ini = Math.min(...[aFecha(resp.captacionOrganica), aFecha(resp.captacionPagada)].filter((n) => !isNaN(n)));
  const fin = aFecha(resp.fechaWebinar);
  if (!isFinite(ini) || isNaN(fin) || fin < ini) return 7;
  return Math.max(1, Math.min(30, Math.round((fin - ini) / 86400000) + 1));
}

// Páginas que llevan copy según la modalidad elegida (null = no lleva páginas).
export function paginasPorModalidad(modalidad) {
  const m = String(modalidad || '');
  if (m.startsWith('Web de Registro')) return ['Página de Registro', 'Página de Bienvenida'];
  if (m.startsWith('Página Puente')) return ['Página Puente'];
  if (m.startsWith('Directo')) return null;
  return [];
}

// Arma los grupos de entregables de una tarea de Copy. Devuelve null si la tarea no aplica (p. ej. modalidad sin web).
export function gruposDeCopy(tipo, cant, resp) {
  const n = (x) => Math.max(0, Number(x) || 0);
  const lista = (cuantos, f) => Array.from({ length: cuantos }, (_, i) => f(i + 1));
  if (tipo === 'web') {
    const pags = paginasPorModalidad(resp.modalidad);
    if (pags === null) return null;
    return [{ t: 'Páginas del sitio', items: pags.length ? pags.map((p) => 'Textos de la ' + p.charAt(0).toLowerCase() + p.slice(1)) : ['Textos de todas las páginas de la plantilla'] }];
  }
  if (tipo === 'dis_anuncios') return lista(n(cant.angulos), (i) => ({ t: 'Ángulo ' + i, items: lista(GRAFICAS_POR_ANGULO, (g) => 'Gráfica ' + g) }));
  if (tipo === 'dis_web') {
    const pags = paginasPorModalidad(resp.modalidad);
    if (pags === null) return null;
    return [{ t: 'Imágenes del sitio', items: pags.length ? pags.map((p) => 'Imágenes de la ' + p.charAt(0).toLowerCase() + p.slice(1)) : ['Imágenes de todas las páginas de la plantilla'] }];
  }
  if (tipo === 'dis_organico') {
    const g = [];
    if (n(cant.carruseles)) g.push({ t: 'Carruseles', items: lista(n(cant.carruseles), (i) => 'Carrusel ' + i) });
    if (n(cant.historias)) g.push({ t: 'Historias', items: lista(n(cant.historias), (i) => 'Historia ' + i) });
    return g.length ? g : null;
  }
  if (tipo === 'dis_otras') {
    const items = [];
    if (n(cant.correos)) items.push('Banner o imagen de los correos');
    if (String(resp.modalidad || '').includes('Grupo')) items.push('Portada del grupo de WhatsApp');
    return items.length ? [{ t: 'Otras piezas', items }] : null;
  }
  if (tipo === 'anuncios') return lista(n(cant.angulos), (i) => ({ t: 'Ángulo ' + i, items: ENTREGABLES_ANGULO.slice() }));
  if (tipo === 'api') return lista(n(cant.flujos), (i) => ({ t: 'Flujo ' + i, items: lista(n(cant.mensajesFlujo), (j) => 'Mensaje ' + j) }));
  if (tipo === 'grupo') return [{ t: 'Mensajes diarios', items: lista(diasDelGrupo(cant, resp), (d) => 'Día ' + d) }];
  if (tipo === 'correos') return n(cant.correos) ? [{ t: 'Correos', items: lista(n(cant.correos), (i) => 'Correo ' + i) }] : null;
  return null;
}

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
    pregunta('formatoRecurso', 'Formato del Lead Magnet', 'opcion', ['leadmagnet'], { opciones: ['Guía en PDF', 'Video', 'Checklist', 'Plantilla', 'Mini clase', 'Otro'] }),
    pregunta('nombreRecurso', 'Definición del Nombre del Lead Magnet', 'texto', ['leadmagnet'], { ia: true }),
    pregunta('contenidoRecurso', 'Descripción del Lead Magnet', 'texto', ['leadmagnet'], { ia: true }),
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
    pregunta('captacionOrganica', 'Fecha de Inicio de Captación Orgánica', 'fecha', ['sdv', 'lzmto', 'vpc', 'leadmagnet']),
    pregunta('captacionPagada', 'Fecha de Inicio de Captación Pagada', 'fecha', ['sdv', 'lzmto', 'vpc', 'leadmagnet'])
  ],
  checklist: {
    sdv: [
      tarea('Aprobar la promesa, el nombre y el contenido de la sesión', ESTRATEGIA, -30),
      ...COPY_SDV.map((c) => tarea(COPY_TAREAS[c].titulo, COPY, COPY_TAREAS[c].dias, c)),
      ...DISENO_SDV.map((c) => tarea(COPY_TAREAS[c].titulo, DISENO, COPY_TAREAS[c].dias, c)),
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
    ],
    leadmagnet: [
      tarea('Aprobar la promesa, el nombre y el contenido del Lead Magnet', ESTRATEGIA, -14),
      tarea('Escribir el Lead Magnet y los textos de las páginas, correos y mensajes', COPY, -11),
      tarea('Diseñar el Lead Magnet y las piezas gráficas', DISENO, -7),
      tarea('Crear las páginas según la modalidad elegida', WEB, -5),
      tarea('Configurar la entrega automática del Lead Magnet y las automatizaciones', AUTOMATIZA, -4),
      tarea('Probar el recorrido completo: registro y entrega', OPERACIONES, -2),
      tarea('Crear y programar el contenido de captación orgánica', REDES, -1),
      tarea('Montar las campañas de captación pagada', PAUTA, -1),
      tarea('Hacer el seguimiento comercial a los registrados', VENTAS, 3)
    ]
  }
};

// Etapas sin preguntas definidas todavía quedan vacías.
ENCUENTRO.cantidades = CANTIDADES_PARTIDA;
ENCUENTRO.estrategias = ESTRATEGIAS;
export const PARTIDA = { encuentro: ENCUENTRO };
