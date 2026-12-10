/* ============================================================
   sesion-mentor.js
   «Subir sesión»: el mentor (o la copiloto de cabecera) sube a mano el
   video y el resumen (Word); la portada, el título, la fecha, la
   descripción y los niveles se llenan solos.
   Al aceptar, la función sesionMentorProcesar publica la sesión en el
   módulo de grabaciones de cada nivel que corresponde.
   La portada y el título de cada titular los define el Director Académico.
   El Director Académico y la Sub-directora pueden subirla a nombre de otro:
   solo ellos ven los selectores y pueden cambiar los niveles.
   ============================================================ */
import { db, auth, storage } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, set, update, push, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { subirVideoAVturb, videoSubidoDeSesion, duracionDeArchivo, recortar16x9 } from './contenidos.js';
import { programaLabel } from './ciclos.js';

const NIVELES = ['open', 'begin', 'next', 'exit'];
// Tipo de sesión: mentoría (mentorias/{uid}) o grupal de copiloto de cabecera (sesionesBegin/{uid}).
const TIPOS = {
  mentoria: { raiz: 'mentorias', carpeta: 'resumenes-mentorias', nombre: 'Mentoría con', titular: 'el mentor' },
  grupal: { raiz: 'sesionesBegin', carpeta: 'resumenes-sesiones-begin', nombre: 'Sesión grupal con', titular: 'la copiloto' }
};
// A quién iba la sesión (el servidor aplica la misma regla).
function nivelesDeSesion(tipo, m) {
  if (!m) return [];
  if (tipo === 'grupal') return m.audiencia === 'ambos' ? ['open', 'begin'] : m.audiencia === 'open' ? ['open'] : ['begin'];
  const exclusiva = m.exclusivaPrograma || (m.exclusivaBegin ? 'begin' : '');
  return NIVELES.includes(exclusiva) ? [exclusiva] : ['begin', 'next', 'exit'];
}
const TIPO_WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const urlSegura = u => /^https:\/\//.test(String(u || ''));
const fechaCorta = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? String(f).split('-').reverse().join('-') : '';

function pedirAlServidor(accion, datos) {
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return Promise.reject(new Error('Tu sesión se cerró. Vuelve a entrar.'));
  const nodo = push(ref(db, `sesionSolicitudes/${uid}`));
  const ruta = `sesionSolicitudes/${uid}/${nodo.key}`;
  return new Promise((resolve, reject) => {
    let cerrado = false, dejarDeEscuchar = () => {};
    const fin = (err, ok) => {
      if (cerrado) return;
      cerrado = true; clearTimeout(cierre); dejarDeEscuchar();
      if (err) reject(err); else resolve(ok);
    };
    const cierre = setTimeout(() => fin(new Error('El servidor tardó demasiado en responder. Intenta de nuevo.')), 300000);
    set(nodo, { accion, datos, creada: Date.now() }).then(() => {
      dejarDeEscuchar = onValue(ref(db, `${ruta}/respuesta`), s => {
        if (!s.exists()) return;
        const r = s.val();
        if (r.ok) fin(null, r.datos || {}); else fin(new Error(r.mensaje || 'No se pudo completar.'));
      }, err => fin(err));
    }).catch(err => fin(err));
  });
}

/* ---------- Dirección Académica: elegir el titular y la sesión ---------- */
export async function abrirSesionComoDireccion({ tipo = 'mentoria', mentorId = '', mentoriaId = '', alPublicar } = {}) {
  if (document.getElementById('sesion-modal')) return;
  let mentores = [], mentorias = [];
  try {
    const u = await get(ref(db, 'usuarios'));
    const activos = Object.entries(u.exists() ? u.val() : {}).filter(([, x]) => x.activo !== false);
    const nombreDe = x => x.nombre || x.email || 'Sin nombre';
    const porNombre = (a, b) => a[1].localeCompare(b[1], 'es');
    // El valor de cada opción es «tipo|uid».
    mentores = [
      ...activos.filter(([, x]) => (x.roles && x.roles.mentor) || x.rol === 'mentor').map(([id, x]) => [`mentoria|${id}`, nombreDe(x)]).sort(porNombre),
      ...activos.filter(([, x]) => ((x.roles && x.roles.coach) || x.rol === 'coach') && x.coachCabeceraBegin === true)
        .map(([id, x]) => [`grupal|${id}`, `${nombreDe(x)} (copiloto de cabecera)`]).sort(porNombre)
    ];
    if (mentorId) {
      const s = await get(ref(db, `${TIPOS[tipo].raiz}/${mentorId}`));
      mentorias = Object.entries(s.exists() ? s.val() : {})
        .filter(([, m]) => m.estado !== 'no_dictada')
        .sort((a, b) => (b[1].fecha || '').localeCompare(a[1].fecha || ''));
    }
  } catch (err) {
    console.error(err);
    alert('No se pudieron cargar los mentores. Intenta de nuevo.');
    return;
  }
  // Si no viene una mentoría elegida: la última ya realizada que aún no tiene sesión publicada.
  const hoy = new Date().toLocaleDateString('en-CA');
  const elegida = mentorias.find(([id]) => id === mentoriaId)
    || mentorias.find(([, m]) => !m.sesion && (m.fecha || '') <= hoy)
    || mentorias[0];
  await abrirSubirSesion({
    tipo, mentorId, mentoriaId: elegida ? elegida[0] : '', mentoria: elegida ? elegida[1] : null, alPublicar,
    direccion: { mentores, mentorias }
  });
}

function htmlTitular(direccion, titular, mentorId, mentoriaId) {
  const opcion = (valor, texto, actual) => `<option value="${escaparHtml(valor)}" ${valor === actual ? 'selected' : ''}>${escaparHtml(texto)}</option>`;
  return `<div class="field mb-16"><label>Titular de la sesión</label>
      <select id="ses-titular">${opcion('', 'Elige quién la dictó…', mentorId ? titular : '')}${direccion.mentores.map(([id, n]) => opcion(id, n, titular)).join('')}</select></div>
    ${direccion.mentorias.length ? `<div class="field mb-16"><label>Mentoría que se sube</label>
      <select id="ses-mentoria">${direccion.mentorias.map(([id, m]) => opcion(id, [fechaCorta(m.fecha), m.hora, m.sesion ? '(ya publicada)' : ''].filter(Boolean).join(' '), mentoriaId)).join('')}</select></div>`
    : mentorId ? '<p class="text-soft" style="font-size:13px;">No tiene sesiones agendadas.</p>' : ''}`;
}

/* ---------- Ventana «Subir sesión» ---------- */
export async function abrirSubirSesion({ tipo = 'mentoria', mentorId, mentoriaId, mentoria, alPublicar, direccion = null }) {
  const t = TIPOS[tipo];
  const yo = auth.currentUser ? auth.currentUser.uid : null;
  if (!yo || document.getElementById('sesion-modal')) return;
  const uid = direccion ? mentorId : yo;   // titular de la sesión
  let cfg = {}, nombre = '';
  if (uid) try {
    const [c, n] = await Promise.all([get(ref(db, `sesionesMentor/${uid}`)), get(ref(db, `usuarios/${uid}/nombre`))]);
    cfg = c.exists() ? c.val() : {};
    nombre = n.exists() ? n.val() : '';
  } catch (err) { console.warn('No se pudo leer la portada del mentor:', err); }

  const publicada = (mentoria && mentoria.sesion) || null;
  const lista = !!(uid && mentoria);   // falta elegir titular o mentoría
  const titulo = [cfg.titulo || `${t.nombre} ${nombre || t.titular}`, fechaCorta(mentoria && mentoria.fecha)].filter(Boolean).join(' · ');
  // Los niveles salen de a quién iba la sesión; solo Dirección los cambia (y se respeta lo que haya fijado).
  const propios = nivelesDeSesion(tipo, mentoria);
  const usarPublicados = publicada && publicada.niveles && (direccion || publicada.nivelesManual);
  const marcado = n => usarPublicados ? !!publicada.niveles[n] : propios.includes(n);

  const ov = document.createElement('div');
  ov.className = 'modal-overlay is-visible';
  ov.id = 'sesion-modal';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:560px;">
      <div class="modal-card__header"><h3 style="margin:0;">${publicada ? 'Editar sesión' : 'Subir sesión'}</h3>
        <button type="button" class="btn btn--ghost" data-cerrar style="padding:8px 14px; line-height:1;">✕</button></div>
      <div class="modal-card__body">
        ${direccion ? htmlTitular(direccion, uid ? `${tipo}|${uid}` : '', uid, mentoriaId) : ''}
        <div class="${lista ? '' : 'hidden'}">
        <div class="field mb-16"><label>Portada</label>
          <div class="ct-portada-prev">${urlSegura(cfg.portadaUrl) ? `<img src="${escaparHtml(cfg.portadaUrl)}" alt="">` : `<span>Sin portada: ${direccion ? (tipo === 'grupal' ? 'cárgala en Copilotos > Sesiones BEGIN' : 'cárgala en Mentores > Portada y título') : 'pídesela al Director Académico'}</span>`}</div></div>
        <div class="field mb-16"><label>Título</label><input value="${escaparHtml(titulo)}" readonly></div>
        <div class="field mb-16"><label>Fecha</label><input value="${escaparHtml(fechaCorta(mentoria && mentoria.fecha))}" readonly></div>
        <div class="field mb-16"><label>1. Video de la sesión</label>
          <button type="button" class="btn btn--ghost" id="ses-video-btn" style="font-size:12.5px;">⬆ ${publicada ? 'Cambiar el video…' : 'Elegir video…'}</button>
          <input type="file" id="ses-video" accept="video/*" class="hidden">
          <p id="ses-video-msg" class="text-soft" style="font-size:12.5px; margin:6px 0 0;">${publicada ? '✓ Ya tiene video.' : 'Si se corta o se duerme el computador, continúa donde quedó.'}</p></div>
        <div class="field mb-16"><label>2. Resumen de la sesión (Word .docx)</label>
          <button type="button" class="btn btn--ghost" id="ses-word-btn" style="font-size:12.5px;">📝 ${mentoria && mentoria.resumenUrl ? 'Cambiar el Word…' : 'Elegir Word…'}</button>
          <input type="file" id="ses-word" accept=".docx" class="hidden">
          <p id="ses-word-msg" class="text-soft" style="font-size:12.5px; margin:6px 0 0;">${mentoria && mentoria.resumenUrl ? '✓ Ya tiene resumen.' : 'Los alumnos lo descargarán en PDF.'}</p></div>
        <div class="field mb-16"><label>Descripción (se escribe sola desde el Word)</label>
          <textarea id="ses-desc" maxlength="2000" style="min-height:150px;">${escaparHtml(publicada ? publicada.descripcion || '' : '')}</textarea></div>
        <div class="field mb-16"><label>Niveles donde se verá</label>
          <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:13.5px;">${NIVELES.map(n => `<label style="display:flex; gap:6px; align-items:center;"><input type="checkbox" class="ses-nivel" value="${n}" ${marcado(n) ? 'checked' : ''} ${direccion ? '' : 'disabled'}> ${escaparHtml(programaLabel(n))}</label>`).join('')}</div>
          <p class="text-soft" style="font-size:12px; margin:6px 0 0;">${direccion ? 'Vienen marcados según a quién iba la sesión; puedes cambiarlos.' : 'Se asignan solos según a quién iba la sesión.'}</p></div>
        <p id="ses-error" class="hidden" style="color:#C0392B; margin:0; font-size:13px;"></p>
        <div style="display:flex; gap:8px; margin-top:16px;"><button type="button" class="btn btn--primary" id="ses-aceptar">Aceptar y publicar</button>
          <button type="button" class="btn btn--ghost" data-cerrar>Cancelar</button></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const $ = sel => ov.querySelector(sel);
  let video = null, segundos = 0, procesando = false, resumenUrl = (mentoria && mentoria.resumenUrl) || '';
  const claveSubida = `${tipo}-${mentoriaId}`;
  const ocupado = { video: false, word: false, publicando: false };
  const refrescar = () => {
    $('#ses-aceptar').disabled = ocupado.video || ocupado.word || ocupado.publicando;
    $('#ses-video-btn').disabled = ocupado.video || ocupado.publicando;
    $('#ses-word-btn').disabled = ocupado.word || ocupado.publicando;
    // Con el video o el Word ya en curso no se cambia de titular (quedaron a su nombre).
    ov.querySelectorAll('#ses-titular, #ses-mentoria').forEach(x => { x.disabled = ocupado.video || ocupado.word || ocupado.publicando || !!video; });
  };
  const mensaje = (sel, texto, esError) => { const p = $(sel); p.textContent = texto; p.style.color = esError ? '#C0392B' : ''; };
  const error = texto => { const p = $('#ses-error'); p.textContent = texto; p.classList.toggle('hidden', !texto); };

  ov.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => {
    if (ocupado.video && !confirm('El video todavía se está subiendo. Si cierras, lo avanzado queda guardado: al elegir el mismo archivo continúa. ¿Cerrar?')) return;
    ov.remove();
  }));

  // Al cambiar el titular o la mentoría, la ventana se vuelve a llenar sola.
  const cambiar = (nuevoTipo, nuevoMentor, nuevaMentoria) => { ov.remove(); abrirSesionComoDireccion({ tipo: nuevoTipo, mentorId: nuevoMentor, mentoriaId: nuevaMentoria, alPublicar }); };
  if ($('#ses-titular')) $('#ses-titular').addEventListener('change', e => { const [nuevoTipo, id] = e.target.value.split('|'); cambiar(nuevoTipo || 'mentoria', id || '', ''); });
  if ($('#ses-mentoria')) $('#ses-mentoria').addEventListener('change', e => cambiar(tipo, uid, e.target.value));

  async function describir() {
    ocupado.word = true; refrescar();
    mensaje('#ses-word-msg', 'La IA está leyendo el resumen y escribiendo la descripción…');
    try {
      const r = await pedirAlServidor('resumir', { tipo, mentorId: uid, mentoriaId });
      $('#ses-desc').value = r.descripcion || '';
      mensaje('#ses-word-msg', '✓ Resumen listo. Revisa la descripción.');
    } catch (err) {
      console.error(err);
      mensaje('#ses-word-msg', `${err.message} También puedes escribir la descripción a mano.`, true);
    }
    ocupado.word = false; refrescar();
  }

  $('#ses-video-btn').addEventListener('click', () => $('#ses-video').click());
  $('#ses-video').addEventListener('change', async () => {
    const f = $('#ses-video').files[0];
    $('#ses-video').value = '';
    if (!f) return;
    if (!/^video\//.test(f.type)) return mensaje('#ses-video-msg', 'Ese archivo no es un video.', true);
    ocupado.video = true; video = null; refrescar(); error('');
    const seg = duracionDeArchivo(f);
    try {
      const r = await subirVideoAVturb(f, titulo, t => mensaje('#ses-video-msg', t), () => ov.isConnected, { clave: claveSubida });
      if (!r) return;
      video = r.vturb; procesando = r.procesando; segundos = await seg;
      mensaje('#ses-video-msg', `✓ ${r.reutilizado ? 'Ese video ya estaba en Vturb (no se duplicó).' : 'Video subido.'} ${procesando ? 'Ya puedes publicar: no hace falta esperar a que Vturb lo procese.' : 'Ya puedes publicar.'}`);
    } catch (err) {
      console.error(err);
      mensaje('#ses-video-msg', err.message || 'No se pudo subir el video. Intenta de nuevo.', true);
    }
    ocupado.video = false; refrescar();
  });

  $('#ses-word-btn').addEventListener('click', () => $('#ses-word').click());
  $('#ses-word').addEventListener('change', async () => {
    const f = $('#ses-word').files[0];
    $('#ses-word').value = '';
    if (!f) return;
    if (!/\.docx$/i.test(f.name)) return mensaje('#ses-word-msg', 'Debe ser un Word .docx.', true);
    if (f.size >= 25 * 1024 * 1024) return mensaje('#ses-word-msg', 'El Word pesa más de 25 MB.', true);
    ocupado.word = true; refrescar(); error('');
    mensaje('#ses-word-msg', 'Subiendo el resumen…');
    try {
      const destino = storageRef(storage, `${t.carpeta}/${uid}/${mentoriaId}`);
      await uploadBytes(destino, f, { contentType: TIPO_WORD, contentDisposition: 'attachment; filename="Resumen de la sesion.docx"' });
      resumenUrl = await getDownloadURL(destino);
      await update(ref(db, `${t.raiz}/${uid}/${mentoriaId}`), { resumenUrl });
    } catch (err) {
      console.error(err);
      ocupado.word = false; refrescar();
      return mensaje('#ses-word-msg', 'No se pudo subir el resumen. Intenta de nuevo.', true);
    }
    await describir();
  });

  $('#ses-aceptar').addEventListener('click', async () => {
    const niveles = [...ov.querySelectorAll('.ses-nivel:checked')].map(x => x.value);
    const descripcion = $('#ses-desc').value.trim();
    if (!video && !(publicada && publicada.vturb)) return error('Falta subir el video.');
    if (!resumenUrl) return error('Falta subir el resumen (Word).');
    if (!descripcion) return error('Falta la descripción.');
    if (!niveles.length) return error('Marca en qué niveles se verá la sesión.');
    ocupado.publicando = true; refrescar(); error('');
    $('#ses-aceptar').textContent = 'Publicando…';
    try {
      const datos = { tipo, mentorId: uid, mentoriaId, niveles, descripcion };
      if (video) { datos.vturb = video; datos.duracionSeg = segundos || 0; datos.procesando = procesando; }
      const r = await pedirAlServidor('publicar', datos);
      ov.remove();
      alert((r && r.aviso) || `Sesión publicada en las grabaciones de ${((r && r.niveles) || niveles).map(programaLabel).join(', ')}.`);
      if (alPublicar) await alPublicar();
    } catch (err) {
      console.error(err);
      ocupado.publicando = false; refrescar();
      $('#ses-aceptar').textContent = 'Aceptar y publicar';
      error(err.message || 'No se pudo publicar. Intenta de nuevo.');
    }
  });

  // Si el video de esta sesión ya se había subido (se cerró o se durmió el computador), se usa: no se vuelve a subir.
  if (lista && !publicada) {
    videoSubidoDeSesion(claveSubida).then(s => {
      if (!s.vturb || video || ocupado.video || !ov.isConnected) return;
      video = s.vturb; procesando = !!s.procesando;
      mensaje('#ses-video-msg', '✓ El video de esta sesión ya está subido: se usará. Elige un archivo solo si quieres otro.');
    }).catch(err => console.warn('No se pudo revisar si ya había video:', err));
  }

  // Ya había un Word subido y la sesión aún no se publica: la descripción se escribe al abrir.
  if (lista && resumenUrl && !publicada) await describir();
}

/* ---------- Director Académico: portada y título de las sesiones de un mentor ---------- */
export async function pintarPortadaSesiones(mentorUid, contenedor) {
  const snap = await get(ref(db, `sesionesMentor/${mentorUid}`));
  const cfg = snap.exists() ? snap.val() : {};
  contenedor.innerHTML = `
    <div style="max-width:420px;">
      <div class="field mb-16"><label>Título de sus sesiones</label><input class="ses-cfg-titulo" maxlength="120" placeholder="Ej: Mentoría de Ventas" value="${escaparHtml(cfg.titulo || '')}"></div>
      <div class="field mb-16"><label>Foto de portada (horizontal 16:9)</label>
        <div class="ct-portada-prev">${urlSegura(cfg.portadaUrl) ? `<img src="${escaparHtml(cfg.portadaUrl)}" alt="">` : '<span>Sin portada</span>'}</div>
        <button type="button" class="btn btn--ghost ses-cfg-elegir" style="font-size:12px; margin-top:6px;">Elegir imagen</button>
        <input type="file" class="ses-cfg-file hidden" accept="image/*"></div>
      <button type="button" class="btn btn--primary ses-cfg-guardar" style="font-size:12px; padding:5px 12px;">Guardar</button>
      <span class="ses-cfg-msg text-soft" style="font-size:12px; margin-left:8px;"></span>
    </div>`;
  const $ = sel => contenedor.querySelector(sel);
  let imagen = null;
  $('.ses-cfg-elegir').addEventListener('click', () => $('.ses-cfg-file').click());
  $('.ses-cfg-file').addEventListener('change', async () => {
    const f = $('.ses-cfg-file').files[0];
    $('.ses-cfg-file').value = '';
    if (!f) return;
    try {
      imagen = await recortar16x9(f);
      const im = document.createElement('img');
      im.src = URL.createObjectURL(imagen);
      $('.ct-portada-prev').replaceChildren(im);
      $('.ses-cfg-msg').textContent = 'Falta guardar.';
    } catch (err) { $('.ses-cfg-msg').textContent = 'No se pudo leer esa imagen.'; }
  });
  $('.ses-cfg-guardar').addEventListener('click', async () => {
    const boton = $('.ses-cfg-guardar');
    boton.disabled = true;
    $('.ses-cfg-msg').textContent = 'Guardando…';
    try {
      const campos = { titulo: $('.ses-cfg-titulo').value.trim(), actualizadoEn: Date.now() };
      if (imagen) {
        // La portada anterior no se borra: las sesiones ya publicadas la siguen usando.
        const ruta = `contenidos-portadas/mentores/${mentorUid}_${Date.now()}.jpg`;
        const destino = storageRef(storage, ruta);
        await uploadBytes(destino, imagen, { contentType: 'image/jpeg' });
        campos.portadaUrl = await getDownloadURL(destino);
        campos.portadaRuta = ruta;
      }
      await update(ref(db, `sesionesMentor/${mentorUid}`), campos);
      imagen = null;
      $('.ses-cfg-msg').textContent = '✓ Guardado.';
    } catch (err) {
      console.error(err);
      $('.ses-cfg-msg').textContent = 'No se pudo guardar. Intenta de nuevo.';
    }
    boton.disabled = false;
  });
}
