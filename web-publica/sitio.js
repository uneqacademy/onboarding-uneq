/* ============================================================
   sitio.js — web.somosuneq.com: muestra la página publicada en /{dirección} (o un borrador con ?vista={clave})
   ============================================================
   No usa sesión ni el SDK de Firebase: lee solo ESA página (webPublicas/{dirección} o webVistas/{clave}); las reglas no
   dejan listar. El registro entra a Email Marketing como el de cualquier formulario web (emailMarketing/entradas). */

import { pintarPagina, enlaceSeguro, colorValido, FUENTES_CSS, TEMA_BASE } from './render.js';

const BASE = 'https://onboarding-uneq-default-rtdb.firebaseio.com';
const destino = document.getElementById('pagina');

const aviso = (texto) => {
  const p = document.createElement('p');
  p.className = 'aviso';
  p.textContent = texto;
  destino.replaceChildren(p);
};

const leer = async (ruta) => {
  const r = await fetch(`${BASE}/${ruta}.json`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

function medir(slug) {
  window.uneqPagina = slug;
  const s = document.createElement('script');
  s.src = '/gtm.js';
  document.head.appendChild(s);
}

async function iniciar() {
  const clave = new URLSearchParams(location.search).get('vista');
  const slug = location.pathname.replace(/^\/+|\/+$/g, '') || 'inicio';
  const esVista = !!clave && /^[a-f0-9]{32}$/.test(clave);
  if (!esVista && !/^[a-z0-9-]{1,60}$/.test(slug)) return aviso('Esta página no existe.');

  const dato = await leer(esVista ? `webVistas/${clave}` : `webPublicas/${slug}`);
  if (!dato || !dato.contenido) return aviso(esVista ? 'Esta vista previa ya no está disponible.' : 'Esta página no existe.');
  const pagina = JSON.parse(dato.contenido);

  document.title = pagina.titulo || 'UNEQ';
  // El fondo del documento es el de la página: así no asoma blanco al rebotar el desplazamiento ni en pantallas altas
  const fondo = pagina.tema && pagina.tema.fondo;
  document.documentElement.style.background = colorValido(fondo) ? fondo : TEMA_BASE.fondo;
  const fuentes = document.createElement('link');
  fuentes.rel = 'stylesheet';
  fuentes.href = FUENTES_CSS;
  document.head.appendChild(fuentes);

  pintarPagina(destino, pagina, {
    ejecutarVideos: true,
    enviar: async ({ nombre, correo, whatsapp, trampa, formulario }) => {
      const f = pagina.formulario || {};
      const gracias = () => {
        const siguiente = enlaceSeguro(f.destino);
        if (siguiente && !siguiente.startsWith('#')) { location.assign(siguiente); return; }
        const p = document.createElement('p');
        p.textContent = f.gracias || '¡Listo! Ya quedó tu registro.';
        formulario.replaceChildren(p);
      };
      if (esVista) throw new Error('Es una vista previa: aquí no se guardan registros.');
      if (trampa) return gracias();
      if (!/^[A-Za-z0-9_-]{10,80}$/.test(f.clave || '')) throw new Error('El registro no está disponible. Intenta más tarde.');
      const r = await fetch(`${BASE}/emailMarketing/entradas/${f.clave}.json`, {
        method: 'POST', body: JSON.stringify({ nombre, correo, whatsapp, pagina: slug })
      });
      if (!r.ok) throw new Error('No se pudo enviar. Intenta de nuevo.');
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: 'registro_web', pagina: slug });   // sin datos de la persona
      gracias();
    }
  });

  if (esVista) {
    const cinta = document.createElement('div');
    cinta.className = 'cinta';
    cinta.textContent = 'VISTA PREVIA · aún no está publicada';
    document.body.prepend(cinta);
  } else {
    medir(slug);
  }
  if (location.hash === '#formulario') document.getElementById('formulario')?.scrollIntoView();
}

iniciar().catch((err) => {
  console.error('No se pudo mostrar la página:', err);
  aviso('No pudimos cargar la página. Recarga en unos segundos.');
});
