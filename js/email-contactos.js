/* Contactos de Email Marketing: campos propios y cómo se juntan los datos de alguien que ya existe.
   La lógica de fusionar es copia de la del servidor (repo de funciones, functions/email-contactos.js):
   si se cambia una, cambiar la otra. */

export const FIJOS = ["nombre", "apellido", "telefono"];   // viven en el contacto; los campos propios, en contacto.datos
export const CAMPOS_BASE = { pais: { nombre: "País", tipo: "texto" } };   // campo que siempre existe
export const conBase = (campos) => ({ ...CAMPOS_BASE, ...(campos || {}) });

const limpiar = (v, max = 500) => String(v === null || v === undefined ? "" : v).replace(/\u0000/g, "").trim().slice(0, max);

// Para saber si dos valores son «el mismo dato»: sin distinguir mayúsculas ni espacios; en teléfonos, solo los números.
export function normalizar(campo, v) {
  const t = limpiar(v).toLowerCase().replace(/\s+/g, " ");
  return campo === "telefono" ? (t.replace(/\D/g, "") || t) : t;
}

function huella(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

export const claveVersion = (campo, valor) => `${campo}__${huella(normalizar(campo, valor))}`;

export const valorDe = (contacto, campo) => {
  if (!contacto) return "";
  return (FIJOS.includes(campo) ? contacto[campo] : (contacto.datos || {})[campo]) || "";
};

/* Junta un registro nuevo con lo que ya había, sin pisar nunca un dato:
   campo vacío → se llena; mismo valor → nada; valor distinto → se guarda como otra versión (el primero sigue mandando).
   El estado no cambia: quien se dio de baja sigue de baja. */
export function fusionar(actual, valores, { correo, listaId, origen, en, registroId }) {
  const c = actual ? JSON.parse(JSON.stringify(actual)) : { correo, nombre: "", estado: "activo", permiso: origen, creadoEn: en };
  if (listaId) {
    // listasEn = cuándo entró a cada lista (0 = ya estaba y no se sabe). No cambia si se vuelve a inscribir.
    const estaba = !!(c.listas || {})[listaId];
    if (!estaba || (c.listasEn || {})[listaId] === undefined) {
      c.listasEn = { ...(c.listasEn || {}), [listaId]: estaba ? (c.porFormulario || {})[listaId] || 0 : en };
    }
    c.listas = { ...(c.listas || {}), [listaId]: true };
  }
  Object.entries(valores || {}).forEach(([campo, bruto]) => {
    const v = limpiar(bruto, campo === "nombre" || campo === "apellido" ? 80 : 500);
    if (!v) return;
    const principal = valorDe(c, campo);
    if (!principal) {
      if (FIJOS.includes(campo)) c[campo] = v;
      else c.datos = { ...(c.datos || {}), [campo]: v };
    } else if (normalizar(campo, principal) !== normalizar(campo, v)) {
      const id = claveVersion(campo, v);
      if (!(c.versiones || {})[id]) c.versiones = { ...(c.versiones || {}), [id]: { campo, valor: v, en, origen } };
    }
  });
  if (registroId && !(c.registros || {})[registroId]) c.registros = { ...(c.registros || {}), [registroId]: { en, origen } };
  return c;
}

export const TIPOS = { texto: 'Texto', numero: 'Número', fecha: 'Fecha', telefono: 'Teléfono', opciones: 'Lista de opciones' };

export const slug = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

const RESERVADOS = ['correo', 'nombre', 'telefono', 'apellido', 'ignorar'];

// Identificador de un campo nuevo; es lo que se escribe entre llaves en los correos.
export function idCampo(nombre, campos) {
  const base = slug(nombre) || 'campo';
  let id = base;
  for (let i = 2; RESERVADOS.includes(id) || (campos || {})[id]; i++) id = base + '_' + i;
  return id;
}

// Dónde parece que va un campo recibido de un formulario ("" = que lo decida la persona).
export function sugerir(nombre, ejemplo, campos) {
  const n = slug(nombre);
  if (/^(e_?mail|mail|correo(_electronico)?|e_?mail_address)$/.test(n) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(ejemplo || ''))) return 'correo';
  if (/^(nome|nombre|name|first_?name|nome_completo|nombre_completo|full_?name)$/.test(n)) return 'nombre';
  if (/^(sobrenome|apellidos?|last_?name)$/.test(n)) return 'apellido';
  if (/^(telefone|telefono|phone|celular|whats_?app|movil|fono)/.test(n)) return 'telefono';
  const propio = Object.entries(campos || {}).find(([id, c]) => id === n || slug(c.nombre) === n);
  return propio ? propio[0] : '';
}
