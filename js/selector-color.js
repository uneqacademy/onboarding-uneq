/* ============================================================
   selector-color.js — ventana para elegir color, con el código # adentro
   ============================================================
   Reemplaza la ventana del navegador de los <input type="color"> (que no se puede cambiar): afuera se ve solo
   el color; al tocarlo se abre esta, con el cuadro de colores, el tono y la casilla del código.
   Avisa igual que el original: «input» mientras se elige y «change» al cerrar. */

// Lee un código de color pegado o escrito: con o sin #, de 6 cifras (o 3). Devuelve '' si no sirve.
export function codigoAHex(texto, corto = true) {
  const m = String(texto || '').trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m || (!corto && m[1].length === 3)) return '';
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

// Tono (0-360), intensidad y luz (0-1).
export function hexAHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

export function hsvAHex({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

/* Todo <input type="color"> dentro de `raiz` abre esta ventana. */
export function conectarSelector(raiz) {
  raiz.addEventListener('click', (e) => {
    const input = e.target.closest && e.target.closest('input[type=color]');
    if (!input) return;
    e.preventDefault();
    abrir(input);
  });
}

function abrir(input) {
  if (document.querySelector('.selcolor')) return;
  const inicial = input.value;
  let hsv = hexAHsv(inicial), actual = inicial;

  const fondo = document.createElement('div');
  fondo.className = 'selcolor';
  fondo.innerHTML = `
    <div class="selcolor__caja" role="dialog" aria-modal="true" aria-label="Elegir color">
      <div class="selcolor__cuadro" data-cuadro><span data-punto></span></div>
      <input type="range" class="selcolor__tono" min="0" max="359" step="1" aria-label="Tono" data-tono>
      <label class="selcolor__codigo"><span class="selcolor__muestra" data-muestra></span>
        <input type="text" data-codigo maxlength="9" spellcheck="false" autocomplete="off" placeholder="#000000" aria-label="Código del color"></label>
      <p class="selcolor__nota" data-nota>Puedes pegar tu código #.</p>
      <div class="selcolor__botones">
        <button type="button" data-cancelar>Cancelar</button>
        <button type="button" class="selcolor__listo" data-listo>Listo</button>
      </div>
    </div>`;
  document.body.appendChild(fondo);
  const $ = (s) => fondo.querySelector(s);
  const cuadro = $('[data-cuadro]'), codigo = $('[data-codigo]'), tono = $('[data-tono]');

  const pintar = () => {
    cuadro.style.backgroundColor = `hsl(${hsv.h} 100% 50%)`;
    $('[data-punto]').style.left = `${hsv.s * 100}%`;
    $('[data-punto]').style.top = `${(1 - hsv.v) * 100}%`;
    tono.value = Math.round(hsv.h);
    $('[data-muestra]').style.background = actual;
    if (document.activeElement !== codigo) codigo.value = actual.toUpperCase();
  };
  const elegir = (hex) => {
    actual = hex;
    input.value = hex;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    $('[data-nota]').textContent = 'Puedes pegar tu código #.';
    pintar();
  };

  const tocar = (e) => {
    const r = cuadro.getBoundingClientRect();
    hsv.s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    hsv.v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    elegir(hsvAHex(hsv));
  };
  cuadro.addEventListener('pointerdown', (e) => { codigo.blur(); cuadro.setPointerCapture(e.pointerId); tocar(e); });
  cuadro.addEventListener('pointermove', (e) => { if (cuadro.hasPointerCapture(e.pointerId)) tocar(e); });
  tono.addEventListener('input', () => { hsv.h = Number(tono.value); elegir(hsvAHex(hsv)); });
  codigo.addEventListener('input', () => {
    const c = codigoAHex(codigo.value, false);
    if (c) { hsv = hexAHsv(c); elegir(c); }
  });

  const cerrar = () => {
    document.removeEventListener('keydown', tecla, true);
    fondo.remove();
    if (input.value !== inicial) input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const listo = () => {
    const c = codigoAHex(codigo.value);
    if (!c) { $('[data-nota]').textContent = 'Ese código no sirve. Debe ser como #1C4190.'; return; }
    if (c !== actual) elegir(c);
    cerrar();
  };
  const cancelar = () => { if (actual !== inicial) elegir(inicial); cerrar(); };
  const tecla = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); cancelar(); }
    else if (e.key === 'Enter' && e.target === codigo) { e.preventDefault(); listo(); }
  };
  document.addEventListener('keydown', tecla, true);
  $('[data-listo]').addEventListener('click', listo);
  $('[data-cancelar]').addEventListener('click', cancelar);
  fondo.addEventListener('pointerdown', (e) => { if (e.target === fondo) listo(); });   // tocar afuera también guarda
  pintar();
}
