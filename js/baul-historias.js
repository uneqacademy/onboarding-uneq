/* ============================================================
   baul-historias.js — pestaña «Baúl de Historias» y el selector de historia al crear contenidos
   ============================================================
   Historias personales y privadas: el servidor las guarda y solo se las entrega a su dueño. */

import { escaparHtml as esc } from './util-html.js';
import { baulApi, mensajeBaul } from './baul-api.js';

const fecha = (ms) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));

export async function montarBaul(el) {
  if (!el) return;
  let historias = [], editando = null, aviso = '';   // editando: null | '' (nueva) | id
  el.innerHTML = '<div class="lab-cargando"><span class="lab-spinner"></span> Abriendo tu Baúl…</div>';

  const formulario = (h) => `
    <form class="baul-form" data-form>
      <label>Título<input type="text" name="titulo" maxlength="120" required placeholder="Ej.: El día que decidí partir" value="${esc(h ? h.titulo : '')}"></label>
      <label>Tu historia<textarea name="texto" rows="10" maxlength="5000" required placeholder="Cuéntala como se la contarías a alguien de confianza: qué pasó, qué sentiste, qué aprendiste.">${esc(h ? h.texto : '')}</textarea></label>
      <div class="baul-acciones"><button type="submit" class="btn btn--primary">Guardar historia</button><button type="button" class="btn btn--ghost" data-cancelar>Cancelar</button></div>
    </form>`;

  const entrada = (h) => (editando === h.id ? formulario(h) : `
    <article class="baul-entrada">
      <div class="baul-entrada__fecha">${esc(fecha(h.creadoEn))}</div>
      <h4>${esc(h.titulo)}</h4>
      <p>${esc(h.texto)}</p>
      <div class="baul-acciones"><button type="button" class="btn btn--ghost" data-editar="${esc(h.id)}">Editar</button><button type="button" class="btn btn--ghost" data-borrar="${esc(h.id)}">Borrar</button></div>
    </article>`);

  function pintar() {
    el.innerHTML = `
      <div class="baul">
        <div class="baul-cabeza">
          <h3>Baúl de Historias</h3>
          <p>Guarda aquí las experiencias que respaldan lo que enseñas. 🔒 Es privado: solo tú las ves en la app. El Laboratorio las usa para crear tus contenidos.</p>
          ${editando === null ? '<button type="button" class="btn btn--primary" data-nueva>+ Nueva historia</button>' : ''}
        </div>
        ${aviso ? `<p class="lab-error">${esc(aviso)}</p>` : ''}
        ${editando === '' ? formulario(null) : ''}
        ${historias.map(entrada).join('')}
        ${!historias.length && editando === null ? '<p class="baul-vacio">Todavía no tienes historias. Empieza por la que te hizo dedicarte a lo que haces.</p>' : ''}
      </div>`;
    const ir = (v) => { editando = v; aviso = ''; pintar(); };
    el.querySelector('[data-nueva]')?.addEventListener('click', () => ir(''));
    el.querySelector('[data-cancelar]')?.addEventListener('click', () => ir(null));
    el.querySelectorAll('[data-editar]').forEach(b => b.addEventListener('click', () => ir(b.dataset.editar)));
    el.querySelectorAll('[data-borrar]').forEach(b => b.addEventListener('click', () => borrar(b.dataset.borrar, b)));
    el.querySelector('[data-form]')?.addEventListener('submit', guardar);
  }

  async function guardar(ev) {
    ev.preventDefault();
    const form = ev.currentTarget, boton = form.querySelector('[type="submit"]');
    boton.disabled = true; boton.textContent = 'Guardando…';
    try {
      const r = await baulApi('guardar', { id: editando || '', titulo: form.titulo.value, texto: form.texto.value });
      historias = editando ? historias.map(h => (h.id === editando ? r.historia : h)) : [r.historia, ...historias];
      editando = null; aviso = ''; pintar();
      document.dispatchEvent(new CustomEvent('lab:baul'));
    } catch (err) {   // sin repintar: así no se pierde lo escrito
      boton.disabled = false; boton.textContent = 'Guardar historia';
      let p = form.querySelector('.lab-error');
      if (!p) { p = document.createElement('p'); p.className = 'lab-error'; form.appendChild(p); }
      p.textContent = mensajeBaul(err, 'No se pudo guardar. Intenta de nuevo.');
    }
  }

  async function borrar(id, boton) {
    if (!confirm('¿Borrar esta historia? No se puede recuperar.')) return;
    boton.disabled = true;
    try { await baulApi('borrar', { id }); historias = historias.filter(h => h.id !== id); aviso = ''; document.dispatchEvent(new CustomEvent('lab:baul')); }
    catch (err) { aviso = mensajeBaul(err, 'No se pudo borrar. Intenta de nuevo.'); }
    pintar();
  }

  try { historias = (await baulApi('listar')).historias || []; }
  catch (err) { el.innerHTML = `<p class="lab-error">${esc(mensajeBaul(err, 'No se pudo abrir tu Baúl. Intenta de nuevo.'))}</p>`; return; }
  pintar();
}

/* Antes de crear un contenido tipo Historia. Devuelve el id elegido, '' si decide el Laboratorio, o null si cancela.
   Sin historias (o si no se pueden leer) no pregunta nada. */
export async function elegirHistoria() {
  let historias = [];
  try { historias = (await baulApi('listar')).historias || []; } catch (err) { console.error('Baúl:', err); }
  if (!historias.length) return '';
  return new Promise((resolver) => {
    const fondo = document.createElement('div');
    fondo.className = 'baul-modal';
    fondo.innerHTML = `
      <div class="baul-modal__caja" role="dialog" aria-modal="true" aria-label="Elegir historia">
        <h4>¿Qué historia quieres contar?</h4>
        <button type="button" class="baul-opcion baul-opcion--auto" data-id="">✨ Que el Laboratorio decida</button>
        <div class="baul-modal__lista">${historias.map(h => `<button type="button" class="baul-opcion" data-id="${esc(h.id)}"><strong>${esc(h.titulo)}</strong><span>${esc(h.texto.slice(0, 90))}${h.texto.length > 90 ? '…' : ''}</span></button>`).join('')}</div>
        <button type="button" class="btn btn--ghost" data-salir>Cancelar</button>
      </div>`;
    const cerrar = (v) => { fondo.remove(); resolver(v); };
    fondo.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => cerrar(b.dataset.id)));
    fondo.querySelector('[data-salir]').addEventListener('click', () => cerrar(null));
    fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(null); });
    document.body.appendChild(fondo);
  });
}
