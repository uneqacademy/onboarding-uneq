/* ============================================================
   enlaces-auto.js — convierte en enlace clicable cualquier URL (http://, https:// o www.)
   que aparezca escrita en un texto de la app: descripciones de Contenidos, Comunidad UNEQ,
   hitos, BOX, chats, notas, etc. Funciona sobre lo que ya está en pantalla (observa los
   cambios), así que no hay que acordarse de usarlo en cada lugar nuevo.
   No toca: enlaces existentes, botones, campos de texto, zonas editables ni lo que lleve
   data-sin-enlaces. Solo crea nodos con la API del DOM (nunca innerHTML), sin riesgo de inyección.
   ============================================================ */

const OMITIR = 'a,button,textarea,input,select,option,script,style,noscript,iframe,svg,title,head,[contenteditable],[contenteditable="true"],[data-sin-enlaces]';
const RE_URL = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;

// Quita la puntuación que cierra la frase y no es parte de la dirección: "mira https://x.com/a)." → https://x.com/a
export function recortarUrl(url) {
  let u = url;
  for (;;) {
    const antes = u;
    u = u.replace(/[.,;:!?¡¿…»”’\]}]+$/, '');
    if (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1);
    if (u === antes) break;
  }
  return u;
}

function enlazarNodoTexto(nodo) {
  const texto = nodo.nodeValue;
  if (!texto || !(texto.includes('http') || texto.includes('www.'))) return;
  const padre = nodo.parentElement;
  if (!padre || padre.closest(OMITIR) || padre.isContentEditable) return;
  RE_URL.lastIndex = 0;
  let ultimo = 0, m, frag = null;
  while ((m = RE_URL.exec(texto))) {
    // "www." debe empezar una palabra (no ser parte de otra)
    if (m.index > 0 && /[\w@./-]/.test(texto[m.index - 1])) continue;
    const url = recortarUrl(m[0]);
    if (url.length < 8 || /^(https?:\/\/|www\.)$/i.test(url)) continue;
    if (!frag) frag = document.createDocumentFragment();
    if (m.index > ultimo) frag.appendChild(document.createTextNode(texto.slice(ultimo, m.index)));
    const a = document.createElement('a');
    a.href = /^www\./i.test(url) ? 'https://' + url : url;
    a.textContent = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'enlace-auto';
    a.addEventListener('click', ev => ev.stopPropagation());
    frag.appendChild(a);
    ultimo = m.index + url.length;
    RE_URL.lastIndex = ultimo;
  }
  if (!frag) return;
  if (ultimo < texto.length) frag.appendChild(document.createTextNode(texto.slice(ultimo)));
  nodo.replaceWith(frag);
}

function recorrer(raiz) {
  if (!raiz) return;
  if (raiz.nodeType === 3) { enlazarNodoTexto(raiz); return; }
  if (raiz.nodeType !== 1) return;
  if (raiz.closest && raiz.closest(OMITIR)) return;
  const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeValue && (n.nodeValue.includes('http') || n.nodeValue.includes('www.')))
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
  });
  const nodos = [];
  while (walker.nextNode()) nodos.push(walker.currentNode);
  nodos.forEach(enlazarNodoTexto);
}

const pendientes = new Set();
let programado = false;
function procesar() {
  programado = false;
  const lote = Array.from(pendientes);
  pendientes.clear();
  lote.forEach(n => { if (n.isConnected) recorrer(n); });
}
function encolar(nodo) {
  pendientes.add(nodo);
  if (!programado) { programado = true; setTimeout(procesar, 60); }
}

function iniciar() {
  if (!document.body || window.__enlacesAuto) return;
  window.__enlacesAuto = true;
  new MutationObserver(muts => {
    for (const mu of muts) {
      if (mu.type === 'characterData') encolar(mu.target);
      else mu.addedNodes.forEach(n => { if (n.nodeType === 1 || n.nodeType === 3) encolar(n); });
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  encolar(document.body);
}

if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
