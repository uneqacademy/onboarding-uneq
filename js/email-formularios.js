/* ============================================================
   email-formularios.js — Email Marketing: campos propios, ficha del contacto y formularios de la web
   ============================================================
   Un formulario (GreatPages) envía por Webhook «POST + JSON» directo a la base, a una dirección con la clave
   del formulario (emailMarketing/entradas/{clave}): las reglas solo dejan crear ahí. El servidor (emailEntrada)
   pasa cada registro a contactos según la asignación de campos; lo que no tiene destino queda en «pendientes».
   Las pantallas las monta email-marketing.js, que entrega sus ayudas en «h». */

import { db } from './firebase-config.js';
import { ref, set, update, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { FIJOS, TIPOS, CAMPOS_BASE, valorDe, claveVersion, slug, idCampo, sugerir } from './email-contactos.js';
import { ingresoDe, ultimaInscripcion } from './email-segmentos.js';

export function crearFormularios(h) {
  const { esc, campo, entrada, area, boton, panel, opcionesListas, nombreLista, lista, valor, decir } = h;
  let abierto = null;        // clave del formulario abierto
  let ficha = null;          // clave del contacto abierto
  const reiniciar = () => { abierto = null; ficha = null; };

  const fecha = (ms) => (ms ? new Date(ms).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const campos = () => lista(h.datos().campos).sort(([, a], [, b]) => (a.creadoEn || 0) - (b.creadoEn || 0));
  const enEspera = (token) => lista((h.datos().pendientes || {})[token]);
  const DE_SIEMPRE = { nombre: 'Nombre', apellido: 'Apellido', telefono: 'Teléfono' };
  const nombreCampo = (id) => DE_SIEMPRE[id] || h.datos().campos?.[id]?.nombre || id;

  /* ---------------- Campos propios ---------------- */

  const tipos = (elegido) => Object.entries(TIPOS).map(([k, n]) => `<option value="${k}"${k === elegido ? ' selected' : ''}>${n}</option>`).join('');

  function filasCampos() {
    return campos().map(([id, c]) => `<div class="em-campo" data-campo="${esc(id)}">
        <input type="text" data-c="nombre" value="${esc(c.nombre)}" maxlength="40" aria-label="Nombre del campo">
        <select data-c="tipo" aria-label="Tipo">${tipos(c.tipo)}</select>
        <input type="text" data-c="opciones" value="${esc(c.opciones || '')}" maxlength="300" placeholder="Opciones (solo en listas)" aria-label="Opciones">
        <small>{${esc(id)}}</small>
        <span>${boton('campo-guardar', 'Guardar', 'btn--ghost', `data-id="${esc(id)}"`)}${CAMPOS_BASE[id] ? '' : boton('campo-eliminar', 'Eliminar', 'btn--ghost', `data-id="${esc(id)}"`)}</span></div>`).join('');
  }

  function htmlCampos() {
    return panel('Campos de los contactos', `
      <p class="em-ayuda">Siempre existen Correo {correo}, Nombre {nombre}, Apellido {apellido} y Teléfono {telefono}. Lo que va entre llaves sirve para escribirlo en un correo.</p>
      <div class="em-linea">${entrada('em-campo-nombre', '', 'maxlength="40" placeholder="Campo nuevo: Instagram, Ciudad…"')}
        <select id="em-campo-tipo">${tipos('texto')}</select>
        ${entrada('em-campo-opciones', '', 'maxlength="300" placeholder="Opciones separadas por coma (solo en listas)"')}
        ${boton('campo-crear', 'Agregar campo', 'btn--primary')}</div>
      <div id="em-campos">${filasCampos()}</div>`);
  }

  // Solo se vuelve a dibujar la tabla de campos: no se pierde lo escrito en el resto de Ajustes.
  const repintarCampos = () => { const el = h.$('#em-campos'); if (el) el.innerHTML = filasCampos(); };

  const nombreRepetido = (nombre, salvo) => ['correo', 'nombre', 'apellido', 'telefono'].includes(slug(nombre)) || campos().some(([id, c]) => id !== salvo && slug(c.nombre) === slug(nombre));

  async function crearCampo(nombre, tipo = 'texto', opciones = '') {
    const existe = campos().find(([, c]) => slug(c.nombre) === slug(nombre));
    if (existe) return existe[0];
    const id = idCampo(nombre, h.datos().campos);
    const nuevo = { nombre: nombre.slice(0, 40), tipo, opciones: tipo === 'opciones' ? opciones : '', creadoEn: Date.now() };
    await set(ref(db, `emailMarketing/campos/${id}`), nuevo);
    h.datos().campos = { ...h.datos().campos, [id]: nuevo };
    return id;
  }

  /* ---------------- Ficha del contacto ---------------- */

  function control(id, c, v) {
    if (c.tipo === 'opciones') {
      const opciones = String(c.opciones || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (v && !opciones.includes(v)) opciones.push(v);
      return `<select data-dato="${esc(id)}"><option value=""></option>${opciones.map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    }
    const tipo = c.tipo === 'fecha' && (!v || /^\d{4}-\d{2}-\d{2}$/.test(v)) ? 'date' : c.tipo === 'telefono' ? 'tel' : 'text';
    return `<input data-dato="${esc(id)}" type="${tipo}" value="${esc(v)}" maxlength="500"${c.tipo === 'numero' ? ' inputmode="decimal"' : ''}>`;
  }

  function htmlListasDe(c) {
    const filas = Object.keys(c.listas || {}).filter(nombreLista).sort((a, b) => (ingresoDe(c, a) || 0) - (ingresoDe(c, b) || 0)).map((id) => {
      const ultima = ultimaInscripcion(c, id);
      const entro = ingresoDe(c, id) ? `Entró el ${fecha(ingresoDe(c, id))}` : 'Sin fecha de ingreso guardada';
      return `<div class="em-contacto"><span class="em-fila__texto"><strong>${esc(nombreLista(id))}</strong><small>${esc(entro)}${ultima ? esc(` · Última inscripción: ${fecha(ultima)}`) : ''}</small></span></div>`;
    }).join('');
    return filas || '<p class="em-ayuda">No está en ninguna lista.</p>';
  }

  function htmlFicha() {
    const c = (h.datos().contactos || {})[ficha];
    if (!c) { ficha = null; return ''; }
    const otras = (id) => lista(c.versiones).filter(([, v]) => v.campo === id).sort(([, a], [, b]) => b.en - a.en).map(([vid, v]) => `
      <div class="em-version"><span class="em-fila__texto"><strong>${esc(v.valor)}</strong><small>Otra versión · ${esc(fecha(v.en))} · ${esc(v.origen || '')}</small></span>
      ${boton('usar-version', 'Usar como principal', 'btn--ghost', `data-id="${esc(vid)}"`)}</div>`).join('');
    const fila = (id, etiqueta, html) => `<div class="em-dato">${campo(esc(etiqueta), html)}${otras(id)}</div>`;
    const registros = lista(c.registros).sort(([, a], [, b]) => b.en - a.en);
    return `<div class="em-acciones">${boton('ficha-volver', '← Volver')}${c.estado === 'activo' ? boton('baja', 'Dar de baja', 'btn--ghost', `data-id="${esc(ficha)}"`) : ''}</div>
      ${panel(esc(c.correo), `
        <p class="em-ayuda">${esc(h.estadoContacto(c))}${c.creadoEn ? ` · En la base desde el ${esc(fecha(c.creadoEn))}` : ''}</p>
        ${fila('nombre', 'Nombre', control('nombre', { tipo: 'texto' }, c.nombre || ''))}
        ${fila('apellido', 'Apellido', control('apellido', { tipo: 'texto' }, c.apellido || ''))}
        ${fila('telefono', 'Teléfono', control('telefono', { tipo: 'telefono' }, c.telefono || ''))}
        ${campos().map(([id, def]) => fila(id, def.nombre, control(id, def, valorDe(c, id)))).join('')}
        <div class="em-acciones">${boton('ficha-guardar', 'Guardar cambios', 'btn--primary')}</div>`)}
      ${panel('Listas', htmlListasDe(c))}
      ${panel('Registros', registros.length
        ? registros.map(([, r]) => `<div class="em-contacto"><span class="em-fila__texto"><strong>${esc(r.origen || '')}</strong><small>${esc(fecha(r.en))}</small></span></div>`).join('')
        : `<p class="em-ayuda">${esc(c.permiso || 'Sin registros desde formularios.')}</p>`)}`;
  }

  const ruta = (id) => (FIJOS.includes(id) ? id : `datos/${id}`);

  async function guardarFicha() {
    const c = h.datos().contactos[ficha];
    const cambios = {};
    h.caja().querySelectorAll('[data-dato]').forEach((s) => {
      const v = s.value.trim();
      if (v !== valorDe(c, s.dataset.dato)) cambios[ruta(s.dataset.dato)] = v || null;
    });
    h.limpiar();
    if (Object.keys(cambios).length) await update(ref(db, `emailMarketing/contactos/${ficha}`), cambios);
    h.pintar();
    decir('Ficha guardada.', 'ok');
  }

  async function usarVersion(b) {
    const c = h.datos().contactos[ficha];
    const v = c.versiones?.[b.dataset.id];
    if (!v) return;
    const antes = valorDe(c, v.campo);
    const cambios = { [ruta(v.campo)]: v.valor, [`versiones/${b.dataset.id}`]: null };
    if (antes) cambios[`versiones/${claveVersion(v.campo, antes)}`] = { campo: v.campo, valor: antes, en: Date.now(), origen: 'Era el principal' };
    h.limpiar();
    await update(ref(db, `emailMarketing/contactos/${ficha}`), cambios);
    h.pintar();
    decir(`${nombreCampo(v.campo)} principal actualizado. El anterior quedó guardado.`, 'ok');
  }

  /* ---------------- Formularios ---------------- */

  const direccion = (token) => `${String(db.app.options.databaseURL).replace(/\/$/, '')}/emailMarketing/entradas/${token}.json`;
  const MODELO = '{"nombre": "{{nombre}}", "email": "{{email}}", "telefono": "{{telefono}}"}';
  const claveNueva = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const chipDe = (f) => (!f.activo ? ['cancelado', 'Desactivado'] : !f.listo ? ['programado', 'Falta asignar campos'] : ['activo', 'Activo']);
  const chip = (f) => `<span class="em-chip em-chip--${chipDe(f)[0]}">${chipDe(f)[1]}</span>`;

  function resumen(token, f) {
    const e = (h.datos().formulariosEstado || {})[token] || {};
    const espera = enEspera(token).length;
    return [nombreLista(f.listaId), `Registros: ${e.recibidos || 0}`, e.ultimoEn ? `último: ${fecha(e.ultimoEn)}` : '', espera ? `en espera: ${espera}` : ''].filter(Boolean).join(' · ');
  }

  function htmlLista() {
    const forms = lista(h.datos().formularios).sort(([, a], [, b]) => (b.creadoEn || 0) - (a.creadoEn || 0));
    if (!lista(h.datos().listas).length) return '<p class="em-vacio">Primero crea una lista en la pestaña Listas.</p>';
    return `${panel('Conectar un formulario', `
        <div class="em-linea">${entrada('em-form-nombre', '', 'maxlength="80" placeholder="Nombre: Clase en vivo, Masterclass…"')}<select id="em-form-lista">${opcionesListas('', 'Lista donde entran…')}</select></div>
        <label class="em-casilla"><input type="checkbox" id="em-form-acepto"> El formulario avisa que la persona recibirá correos de UNEQ.</label>
        <div class="em-acciones">${boton('form-crear', 'Crear conexión', 'btn--primary')}</div>`)}
      ${forms.length ? forms.map(([t, f]) => `<div class="em-grupo"><button type="button" class="em-fila" data-act="form-abrir" data-id="${esc(t)}">
        <span class="em-fila__texto"><strong>${esc(f.nombre)}</strong><small>${esc(resumen(t, f))}</small></span>${chip(f)}</button></div>`).join('')
    : '<p class="em-vacio">Todavía no hay formularios conectados.</p>'}`;
  }

  function opcionesDestino(elegido) {
    const todas = [['', 'Elegir… (queda en espera)'], ['correo', 'Correo'], ['nombre', 'Nombre'], ['apellido', 'Apellido'], ['telefono', 'Teléfono'],
      ...campos().map(([id, c]) => [id, c.nombre]), ['__nuevo__', '+ Crear campo nuevo con este nombre'], ['ignorar', 'No guardar']];
    return todas.map(([v, n]) => `<option value="${esc(v)}"${v === elegido ? ' selected' : ''}>${esc(n)}</option>`).join('');
  }

  function htmlAsignacion(token, f) {
    const vistos = lista((h.datos().formulariosVistos || {})[token]);
    if (!vistos.length) return '<p class="em-vacio">Todavía no ha llegado ningún registro. Haz uno de prueba en tu página: los campos aparecerán aquí solos. Si se llaman igual que los de otra conexión, quedarán asignados sin que hagas nada.</p>';
    const usados = new Set(Object.values(f.mapa || {}));
    const filas = vistos.map(([k, v]) => {
      let elegido = (f.mapa || {})[k] || '';
      if (!elegido) {
        elegido = sugerir(v.nombre || k, v.ejemplo, h.datos().campos);
        if (elegido && usados.has(elegido)) elegido = '';
        if (elegido) usados.add(elegido);
      }
      return `<div class="em-mapa"><span class="em-fila__texto"><strong>${esc(v.nombre || k)}</strong><small>${esc(v.ejemplo || 'sin ejemplo')}</small></span>
        <span class="em-mapa__flecha">→</span><select data-mapa="${esc(k)}" data-nombre="${esc(v.nombre || k)}">${opcionesDestino(elegido)}</select></div>`;
    }).join('');
    return `<p class="em-ayuda">A la izquierda, lo que llegó del formulario; a la derecha, dónde se guarda. Revisa las sugerencias y guarda.</p>${filas}
      <div class="em-acciones">${boton('form-asignar', 'Guardar asignación', 'btn--primary')}</div>`;
  }

  function htmlDetalle() {
    const f = (h.datos().formularios || {})[abierto];
    if (!f) { abierto = null; return htmlLista(); }
    const espera = enEspera(abierto);
    const motivos = [...new Set(espera.map(([, p]) => p.motivo))].filter(Boolean).join(', ');
    const copiar = (id) => boton('copiar', 'Copiar', 'btn--ghost', `data-id="${id}"`);
    return `<div class="em-acciones">${boton('form-volver', '← Todos los formularios')}</div>
      <div class="em-estado">${chip(f)}<strong>${esc(f.nombre)}</strong><span>${esc(resumen(abierto, f))}</span></div>
      ${panel('1. Pega esto en GreatPages', `
        <p class="em-ayuda">En tu formulario: Configurar → Agregar integración → Webhook → <strong>POST + JSON</strong>. Guarda la integración y publica la página.</p>
        ${campo('Dirección (URL del Webhook)', `<div class="em-linea"><input id="em-url" type="text" readonly value="${esc(direccion(abierto))}">${copiar('em-url')}</div>`, 'Es privada: quien la tenga puede agregar registros. No la publiques.')}
        ${campo('Modelo de datos (si GreatPages lo pide)', `${area('em-modelo', MODELO, 3, 'readonly')}<div class="em-acciones">${copiar('em-modelo')}</div>`, 'Lo que va entre {{ }} debe ser la variable que GreatPages muestra para cada campo. Agrega una línea por cada campo extra.')}`)}
      ${panel('2. Asigna los campos', `${f.copiadoDe ? `<div class="em-aviso">Se copió la asignación de «${esc(f.copiadoDe)}» porque los campos se llaman igual. Revísala; si cambias algo, guarda.</div>` : ''}${htmlAsignacion(abierto, f)}
        ${espera.length ? `<div class="em-aviso">Registros en espera: ${espera.length} (${esc(motivos)}). No se pierden: pasan a contactos al guardar la asignación.</div>
          <div class="em-acciones">${boton('form-procesar', 'Procesar de nuevo')}${boton('form-descartar', 'Descartar los que esperan', 'btn--danger')}</div>` : ''}`)}
      ${panel('Opciones', `
        ${campo('Lista donde entran', `<select id="em-form-destino">${opcionesListas(f.listaId, 'Elige una lista…')}</select>`)}
        <div class="em-acciones">${boton('form-lista', 'Guardar lista')}${boton('form-activar', f.activo ? 'Desactivar' : 'Activar')}${boton('form-eliminar', 'Eliminar formulario', 'btn--danger')}</div>`)}`;
  }

  const procesar = async (token) => {
    decir('Procesando los registros…');
    await h.pedir('pedidos', { tipo: 'formulario', formId: token }, h.respuestaPedido);
  };

  const acciones = {
    async 'campo-crear'() {
      const nombre = valor('#em-campo-nombre');
      const tipo = valor('#em-campo-tipo');
      if (!slug(nombre)) return decir('Escribe el nombre del campo.', 'error');
      if (tipo === 'opciones' && !valor('#em-campo-opciones')) return decir('Escribe las opciones separadas por coma.', 'error');
      if (nombreRepetido(nombre)) return decir('Ese campo ya existe.', 'error');
      await crearCampo(nombre, tipo, valor('#em-campo-opciones'));
      h.$('#em-campo-nombre').value = '';
      h.$('#em-campo-opciones').value = '';
      repintarCampos();
      decir('Campo agregado.', 'ok');
    },
    async 'campo-guardar'(b) {
      const id = b.dataset.id;
      const fila = b.closest('[data-campo]');
      const v = (k) => fila.querySelector(`[data-c="${k}"]`).value.trim();
      const nombre = v('nombre');
      const tipo = v('tipo');
      if (!slug(nombre)) return decir('El campo necesita un nombre.', 'error');
      if (tipo === 'opciones' && !v('opciones')) return decir('Escribe las opciones separadas por coma.', 'error');
      if (nombreRepetido(nombre, id)) return decir('Ya hay otro campo con ese nombre.', 'error');
      const nuevo = { nombre, tipo, opciones: tipo === 'opciones' ? v('opciones') : '', creadoEn: h.datos().campos[id]?.creadoEn || 0 };
      await set(ref(db, `emailMarketing/campos/${id}`), nuevo);
      h.datos().campos[id] = nuevo;
      repintarCampos();
      decir('Campo guardado.', 'ok');
    },
    async 'campo-eliminar'(b) {
      if (!window.confirm(`¿Eliminar el campo «${nombreCampo(b.dataset.id)}»? Dejará de verse; lo ya guardado no se borra.`)) return;
      await remove(ref(db, `emailMarketing/campos/${b.dataset.id}`));
      delete h.datos().campos[b.dataset.id];
      repintarCampos();
    },
    'ficha-abrir'(b) { if (h.sePuedeSalir()) { ficha = b.dataset.id; h.pintar(); } },
    'ficha-volver'() { if (h.sePuedeSalir()) { ficha = null; h.pintar(); } },
    'ficha-guardar': guardarFicha,
    'usar-version': usarVersion,
    async 'form-crear'() {
      const nombre = valor('#em-form-nombre');
      const listaId = valor('#em-form-lista');
      if (!nombre || !listaId) return decir('Escribe el nombre y elige la lista.', 'error');
      if (!h.$('#em-form-acepto').checked) return decir('Confirma que el formulario avisa que recibirán correos.', 'error');
      const token = claveNueva();
      h.limpiar();
      await set(ref(db, `emailMarketing/formularios/${token}`), { nombre, listaId, activo: true, creadoEn: Date.now() });
      abierto = token;
      h.pintar();
      decir('Conexión creada. Ahora pégala en GreatPages.', 'ok');
    },
    'form-abrir'(b) { if (h.irA('formularios')) { abierto = b.dataset.id; h.pintar(); } },
    'form-volver'() { h.irA('formularios'); },
    async 'copiar'(b) {
      const s = h.$(`#${b.dataset.id}`);
      try { await navigator.clipboard.writeText(s.value); decir('Copiado.', 'ok'); } catch (err) { s.select(); decir('Selecciónalo y cópialo con Ctrl+C.'); }
    },
    async 'form-asignar'() {
      const elegidos = [...h.caja().querySelectorAll('[data-mapa]')].map((s) => ({ k: s.dataset.mapa, nombre: s.dataset.nombre, destino: s.value }));
      const usados = elegidos.map((e) => e.destino).filter((d) => d && d !== 'ignorar' && d !== '__nuevo__');
      if (!usados.includes('correo')) return decir('Indica cuál campo es el Correo: sin él no se puede crear el contacto.', 'error');
      const repetido = usados.find((d, i) => usados.indexOf(d) !== i);
      if (repetido) return decir(`Hay dos campos guardándose en «${repetido === 'correo' ? 'Correo' : nombreCampo(repetido)}». Deja solo uno.`, 'error');
      const token = abierto;
      const mapa = {};
      h.limpiar();
      for (const e of elegidos) {
        const destino = e.destino === '__nuevo__' ? await crearCampo(e.nombre) : e.destino;
        if (destino) mapa[e.k] = destino;
      }
      await update(ref(db, `emailMarketing/formularios/${token}`), { mapa, listo: true, copiadoDe: null });
      h.pintar();
      await procesar(token);
    },
    async 'form-procesar'() { await procesar(abierto); },
    async 'form-descartar'() {
      if (!window.confirm('¿Descartar los registros en espera? No se podrán recuperar.')) return;
      await remove(ref(db, `emailMarketing/pendientes/${abierto}`));
    },
    async 'form-lista'() {
      const listaId = valor('#em-form-destino');
      if (!listaId) return decir('Elige una lista.', 'error');
      h.limpiar();
      await update(ref(db, `emailMarketing/formularios/${abierto}`), { listaId });
      h.pintar();
      decir('Lista guardada.', 'ok');
    },
    async 'form-activar'() {
      await update(ref(db, `emailMarketing/formularios/${abierto}`), { activo: !h.datos().formularios[abierto].activo });
    },
    async 'form-eliminar'() {
      if (!window.confirm('¿Eliminar este formulario? Su dirección dejará de funcionar y se descartan los registros en espera. Los contactos ya creados se conservan.')) return;
      const token = abierto;
      h.irA('formularios');
      await remove(ref(db, `emailMarketing/formularios/${token}`));
      await Promise.all(['pendientes', 'formulariosVistos', 'formulariosEstado'].map((n) => remove(ref(db, `emailMarketing/${n}/${token}`))));
    }
  };

  return {
    acciones, reiniciar, htmlCampos, htmlFicha,
    hayFicha: () => !!(ficha && (h.datos().contactos || {})[ficha]),
    html: () => (abierto ? htmlDetalle() : htmlLista())
  };
}
