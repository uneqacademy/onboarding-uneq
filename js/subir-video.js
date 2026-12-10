/* ================================================================
   Subir un video a Vturb sin empezar de cero
   ================================================================
   - El archivo va por partes. Cada parte terminada se anota en este computador: si se corta
     internet, se duerme el equipo o se cierra la página, al elegir el MISMO archivo continúa.
   - El servidor reconoce el mismo archivo y reutiliza su video: no se crean duplicados.
   - Mientras sube, pide que la pantalla no se apague y avisa antes de cerrar la página.
   - No espera el procesamiento de Vturb: devuelve el reproductor apenas el archivo está arriba.
   ================================================================ */

const A_LA_VEZ = 4;
const INTENTOS_POR_PARTE = 12;
const SIN_AVANCE_MS = 90 * 1000;          // una conexión muerta (p. ej. tras dormir) se corta y se reintenta
const RENOVAR_MS = 45 * 60 * 1000;        // las direcciones de carga de Vturb vencen a la hora
const clavLocal = huella => `uneq.subida.${huella}`;

async function huellaDe(archivo) {
  const texto = new TextEncoder().encode(`${archivo.name}|${archivo.size}|${archivo.lastModified}`);
  const h = await crypto.subtle.digest('SHA-256', texto);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const leerLocal = h => { try { return JSON.parse(localStorage.getItem(clavLocal(h)) || 'null'); } catch (e) { return null; } };
const guardarLocal = (h, v) => { try { localStorage.setItem(clavLocal(h), JSON.stringify(v)); } catch (e) { /* sin espacio */ } };
const borrarLocal = h => { try { localStorage.removeItem(clavLocal(h)); } catch (e) { /* nada */ } };

const pausa = ms => new Promise(r => setTimeout(r, ms));
const sinInternet = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const volverInternet = () => new Promise(r => { if (!sinInternet()) return r(); window.addEventListener('online', () => r(), { once: true }); });

// Evita que el computador se duerma por inactividad mientras la pestaña está a la vista.
function mantenerDespierto() {
  let candado = null, activo = true;
  const pedir = async () => {
    try { if (activo && navigator.wakeLock && document.visibilityState === 'visible') candado = await navigator.wakeLock.request('screen'); }
    catch (e) { /* el navegador no lo permite */ }
  };
  const alVolver = () => { if (document.visibilityState === 'visible') pedir(); };
  const avisar = e => { e.preventDefault(); e.returnValue = ''; };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('beforeunload', avisar);
  pedir();
  return () => {
    activo = false;
    document.removeEventListener('visibilitychange', alVolver);
    window.removeEventListener('beforeunload', avisar);
    if (candado) candado.release().catch(() => {});
  };
}

function subirParte(url, trozo, alAvanzar) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let reloj = null;
    const vigilar = () => { clearTimeout(reloj); reloj = setTimeout(() => xhr.abort(), SIN_AVANCE_MS); };
    const fallo = (mensaje, estado) => { clearTimeout(reloj); const e = new Error(mensaje); e.estado = estado || 0; reject(e); };
    xhr.open('PUT', url);
    xhr.upload.onprogress = e => { vigilar(); if (e.lengthComputable) alAvanzar(e.loaded); };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return fallo('RECHAZADA', xhr.status);
      const etag = xhr.getResponseHeader('ETag');
      if (!etag) return fallo('SIN_ETAG');
      clearTimeout(reloj);
      resolve(etag);
    };
    xhr.onerror = () => fallo('SIN_RED');
    xhr.onabort = () => fallo('SIN_AVANCE');
    vigilar();
    xhr.send(trozo);
  });
}

// pedir(accion, datos) habla con el servidor. Devuelve { videoId, vturb, procesando, aviso, reutilizado }
// o null si se cerró la ventana (vivo() === false): lo avanzado queda guardado.
export async function subirArchivoReanudable(archivo, nombre, { pedir, msg, vivo = () => true, clave = null, espera = pausa }) {
  msg('Preparando la subida…');
  const huella = await huellaDe(archivo);
  const soltar = mantenerDespierto();
  const insistir = async (hacer, veces = 6) => {
    for (let intento = 1; ; intento++) {
      try { return await hacer(); }
      catch (err) {
        if (sinInternet()) { msg('Sin internet. Continúa solo cuando vuelva la conexión…'); await volverInternet(); intento--; continue; }
        if (intento >= veces) throw err;
        await espera(Math.min(30000, 3000 * intento));
      }
    }
  };
  try {
    const iniciar = () => insistir(() => pedir('iniciarSubida', { nombre, tipo: archivo.type || 'video/mp4', tamano: archivo.size, huella, clave }));
    const ini = await iniciar();
    if (ini.yaSubido) {
      borrarLocal(huella);
      return { videoId: ini.videoId, vturb: ini.vturb, procesando: !!ini.procesando, aviso: '', reutilizado: true };
    }

    const guardado = leerLocal(huella);
    const etags = guardado && guardado.videoId === ini.videoId && guardado.tamanoParte === ini.tamanoParte ? guardado.etags || {} : {};
    const urls = {};
    const anotarUrls = partes => partes.forEach(p => { urls[p.numero] = p.url; });
    anotarUrls(ini.partes);
    let firmadas = Date.now(), renovando = null;
    const renovar = () => renovando || (renovando = (async () => {
      const nueva = await iniciar();
      if (nueva.videoId !== ini.videoId) throw new Error('La subida anterior venció. Elige el archivo otra vez.');
      if (nueva.partes) anotarUrls(nueva.partes);
      firmadas = Date.now();
    })().finally(() => { renovando = null; }));

    const trozoDe = n => archivo.slice((n - 1) * ini.tamanoParte, n * ini.tamanoParte);
    const cargado = {};
    Object.keys(etags).forEach(n => { cargado[n] = trozoDe(Number(n)).size; });
    const porciento = () => Math.min(99, Math.round(Object.values(cargado).reduce((a, b) => a + b, 0) / archivo.size * 100));
    const avance = () => msg(`Subiendo el video… ${porciento()} %`);
    if (Object.keys(etags).length) msg(`Continuando donde quedó (${porciento()} % ya estaba arriba)…`);

    const cola = ini.partes.map(p => p.numero).filter(n => !etags[n]);
    let abortar = false;
    const trabajador = async () => {
      while (cola.length && !abortar) {
        const n = cola.shift();
        for (let intento = 1; !etags[n]; intento++) {
          if (abortar || !vivo()) { abortar = true; return; }
          try {
            if (Date.now() - firmadas > RENOVAR_MS) await renovar();
            etags[n] = await subirParte(urls[n], trozoDe(n), c => { cargado[n] = c; avance(); });
            cargado[n] = trozoDe(n).size;
            guardarLocal(huella, { videoId: ini.videoId, tamanoParte: ini.tamanoParte, etags });
          } catch (e) {
            cargado[n] = 0;
            if (e.message === 'SIN_ETAG') { abortar = true; throw new Error('El navegador no pudo leer la confirmación de Vturb (permiso de seguridad CORS). Avísale a Claude.'); }
            if (sinInternet()) { msg('Sin internet. La subida continúa sola cuando vuelva la conexión…'); await volverInternet(); intento--; continue; }
            if (e.estado === 403) await renovar().catch(() => {});
            if (intento >= INTENTOS_POR_PARTE) { abortar = true; throw new Error('No se pudo seguir subiendo. Lo avanzado quedó guardado: elige el mismo archivo para continuar.'); }
            await espera(Math.min(60000, 2000 * 2 ** (intento - 1)));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, cola.length) }, trabajador));
    if (abortar || !vivo()) return null;

    msg('Confirmando la subida…');
    const partes = ini.partes.map(p => ({ numero: p.numero, etag: etags[p.numero] }));
    const conf = await insistir(() => pedir('confirmarSubida', { videoId: ini.videoId, huella, partes }));
    borrarLocal(huella);
    const aviso = conf.configuracion && conf.configuracion.sinModelo ? 'Aún no eliges un video modelo: queda con la configuración básica de Vturb.' : '';
    return { videoId: ini.videoId, vturb: conf.vturb, procesando: !!conf.procesando, aviso };
  } finally {
    soltar();
  }
}
