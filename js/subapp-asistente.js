/* ============================================================
   subapp-asistente.js — Foto del Asistente Estratégico (sub app «Laboratorio UNEQ»)
   ============================================================
   Se edita en la Configuración de la sub app y se ve en el chat del Dashboard. La imagen se recorta cuadrada y se achica
   en el navegador, y se guarda en estrategias/asistente/foto: la pueden leer y cambiar la Dirección y el Director
   Estratégico (las mismas reglas de «estrategias»). Quien no tiene ese permiso ve el ícono por defecto. */

import { db } from './firebase-config.js';
import { ref, get, set, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const RUTA = 'estrategias/asistente/foto';
const LADO = 320;                       // píxeles de la foto guardada
const PESO_MAXIMO = 10 * 1024 * 1024;   // del archivo que se elige
const ICONO = '✨';

const esFoto = (v) => typeof v === 'string' && v.startsWith('data:image/');

async function leerFoto() {
  try { const v = (await get(ref(db, RUTA))).val(); return esFoto(v) ? v : ''; } catch (err) { return ''; }
}

function ponerFoto(avatar, foto) {
  if (!avatar) return;
  if (!foto) { avatar.textContent = ICONO; return; }
  const img = document.createElement('img');
  img.src = foto;
  img.alt = '';
  avatar.replaceChildren(img);
}

// Recorta al centro en cuadrado y achica: queda liviana (unas decenas de KB).
async function achicar(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const corte = Math.min(img.naturalWidth, img.naturalHeight);
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = LADO;
    const c = lienzo.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, LADO, LADO);
    c.drawImage(img, (img.naturalWidth - corte) / 2, (img.naturalHeight - corte) / 2, corte, corte, 0, 0, LADO, LADO);
    return lienzo.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Dashboard: pone la foto guardada en el chat.
export async function mostrarFotoAsistente(avatar) {
  const foto = await leerFoto();
  if (foto) ponerFoto(avatar, foto);
}

export const htmlConfigAsistente = () => `
  <div class="panel mb-24 sub-foto">
    <div class="panel__header"><h3>Asistente Estratégico</h3></div>
    <div class="panel__body sub-foto__cuerpo">
      <div class="sub-foto__avatar" id="sub-foto-avatar" aria-label="Foto actual del asistente">${ICONO}</div>
      <div>
        <p class="text-soft">La foto que se ve en el chat del Dashboard. Se recorta cuadrada al centro.</p>
        <div class="sub-foto__acciones">
          <button type="button" class="btn btn--primary" id="sub-foto-cambiar">Cambiar foto</button>
          <button type="button" class="btn btn--ghost hidden" id="sub-foto-quitar">Quitar foto</button>
          <input type="file" id="sub-foto-archivo" accept="image/*" class="hidden">
        </div>
        <p class="text-soft" id="sub-foto-estado" aria-live="polite"></p>
      </div>
    </div>
  </div>`;

export async function conectarConfigAsistente(cont) {
  const q = (id) => cont.querySelector(`#${id}`);
  const avatar = q('sub-foto-avatar'), cambiar = q('sub-foto-cambiar'), quitar = q('sub-foto-quitar'), archivo = q('sub-foto-archivo'), estado = q('sub-foto-estado');
  if (!avatar) return;
  const mostrar = (foto) => { ponerFoto(avatar, foto); quitar.classList.toggle('hidden', !foto); };
  const guardar = async (tarea, listo, fallo) => {
    cambiar.disabled = quitar.disabled = true;
    estado.textContent = 'Guardando…';
    try { await tarea(); estado.textContent = listo; }
    catch (err) { console.error('Foto del Asistente Estratégico:', err); estado.textContent = fallo; }
    cambiar.disabled = quitar.disabled = false;
  };

  cambiar.addEventListener('click', () => archivo.click());
  archivo.addEventListener('change', () => {
    const f = archivo.files[0];
    archivo.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/') || f.size > PESO_MAXIMO) { estado.textContent = 'Elige una imagen (JPG o PNG) de hasta 10 MB.'; return; }
    guardar(async () => { const foto = await achicar(f); await set(ref(db, RUTA), foto); mostrar(foto); },
      'Foto guardada ✓', 'No se pudo guardar la foto. Prueba con una imagen JPG o PNG.');
  });
  quitar.addEventListener('click', () => {
    if (!confirm('¿Quitar la foto del Asistente Estratégico? Volverá el ícono por defecto.')) return;
    guardar(async () => { await remove(ref(db, RUTA)); mostrar(''); }, 'Foto quitada ✓', 'No se pudo quitar la foto. Intenta de nuevo.');
  });
  mostrar(await leerFoto());
}
