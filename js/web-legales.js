/* ============================================================
   web-legales.js — Textos tipo de las páginas legales de web.somosuneq.com
   ============================================================
   Se editan en Configuración → Páginas web (estrategias/configLegal) y se publican en webPublicas/{terminos|privacidad|
   cookies}. Marcas que se reemplazan al publicar: {empresa} {rut} {domicilio} {correo} {fecha}. «## » abre un apartado.
   Son una base: conviene que las revise un abogado. */

import { LEGALES, ESTILOS } from '../web-publica/render.js';

export const DATOS_EMPRESA = [
  { id: 'empresa', nombre: 'Razón social', inicial: 'Agencia UNEQ Ltda.' },
  { id: 'rut', nombre: 'RUT', inicial: '77.438.998-9' },
  { id: 'domicilio', nombre: 'Domicilio', inicial: 'Santiago de Chile' },
  { id: 'correo', nombre: 'Correo de contacto para consultas y datos personales', inicial: '' }
];

export const TEXTOS = {
  terminos: `Última actualización: {fecha}

Estos Términos y Condiciones regulan el uso de las páginas de web.somosuneq.com, de {empresa}, RUT {rut}, con domicilio en {domicilio} (en adelante, «UNEQ»). Al navegar o registrarte en ellas aceptas estas condiciones.

## Qué ofrecemos
En estas páginas informamos y permitimos inscribirse en contenidos, eventos, comunidades y programas de formación y mentoría de UNEQ. Cada programa pagado se rige además por sus propias condiciones, que se entregan antes de contratar.

## Registro
La persona que se registra declara que los datos entregados son verdaderos y propios, y que es mayor de 18 años.

## Resultados
La información y la formación que entregamos tienen fines educativos. No garantizamos ingresos, ventas ni resultados determinados: dependen del trabajo, la experiencia y las circunstancias de cada persona.

## Propiedad intelectual
Los textos, videos, imágenes, marcas, metodologías y materiales de estas páginas pertenecen a UNEQ o se usan con autorización. No se pueden copiar, grabar, distribuir ni vender sin permiso escrito.

## Enlaces a otros sitios
Estas páginas pueden enlazar a servicios de terceros (por ejemplo, redes sociales, WhatsApp o plataformas de video o pago), que tienen sus propias condiciones. UNEQ no responde por ellos.

## Disponibilidad y cambios
Podemos actualizar, suspender o retirar páginas, contenidos o estas condiciones. La versión vigente es la publicada aquí.

## Consumidores y ley aplicable
Estas condiciones se rigen por la ley chilena y no limitan los derechos que reconoce la Ley N° 19.496 sobre protección de los derechos de los consumidores. Para cualquier controversia son competentes los tribunales que correspondan según la ley.

## Contacto
{correo}`,

  privacidad: `Última actualización: {fecha}

{empresa}, RUT {rut}, con domicilio en {domicilio} («UNEQ»), es responsable de los datos personales que entregas en las páginas de web.somosuneq.com. Los tratamos conforme a la Ley N° 19.628 sobre protección de la vida privada y sus modificaciones, incluida la Ley N° 21.719.

## Qué datos recogemos
Los que escribes en los formularios (nombre, correo y número de WhatsApp), la página desde la que te registraste y datos de navegación como el tipo de dispositivo, las páginas visitadas y las cookies.

## Para qué los usamos
Para inscribirte en lo que pediste, enviarte la información del evento o contenido, escribirte por correo o WhatsApp sobre actividades, programas y ofertas de UNEQ, y medir y mejorar nuestras páginas y campañas.

## Base para tratarlos
Tu consentimiento al registrarte. Puedes retirarlo cuando quieras, sin que eso afecte lo hecho antes.

## Con quién se comparten
Con proveedores que nos prestan servicios (alojamiento, envío de correos y mensajes, medición y publicidad), solo para esos fines. Algunos pueden estar fuera de Chile. No vendemos tus datos.

## Cuánto tiempo los guardamos
Mientras mantengas tu consentimiento o sea necesario para los fines indicados y para cumplir obligaciones legales.

## Tus derechos
Puedes pedir acceso, rectificación, supresión, oposición, portabilidad y bloqueo de tus datos escribiendo a {correo}. También puedes darte de baja desde el enlace de cualquiera de nuestros correos. Si no respondemos, puedes reclamar ante la autoridad de protección de datos.

## Seguridad
Aplicamos medidas razonables para proteger tus datos. Ningún sistema es completamente infalible.

## Cambios
Si cambiamos esta política, publicaremos aquí la nueva versión.`,

  cookies: `Última actualización: {fecha}

Esta política explica el uso de cookies en las páginas de web.somosuneq.com, de {empresa}, RUT {rut}.

## Qué son
Son pequeños archivos que el navegador guarda al visitar una página, y que permiten recordar información sobre la visita.

## Para qué las usamos
Para que las páginas funcionen, para saber cuántas personas las visitan y cómo las usan, y para medir y mostrar publicidad de UNEQ.

## De terceros
Usamos herramientas como Google Tag Manager, que pueden activar servicios de medición y publicidad (por ejemplo, de Google o Meta). Cada uno aplica su propia política. También pueden guardar cookies los reproductores de video incluidos en una página.

## Cómo controlarlas
Puedes bloquearlas o borrarlas desde la configuración de tu navegador. Algunas funciones podrían dejar de funcionar bien.

## Contacto
{correo}`
};

// La página legal en el mismo formato que las demás, lista para webPublicas/{slug}.
export function paginaLegal(slug, texto, datos, fecha) {
  const nombre = LEGALES.find((l) => l.slug === slug).nombre;
  const valores = { ...datos, fecha };
  return {
    titulo: `${nombre} - UNEQ`,
    tema: { ...ESTILOS.laboratorio.tema, logo: false },
    secciones: [{ tipo: 'documento', titulo: nombre, texto: texto.replace(/\{(empresa|rut|domicilio|correo|fecha)\}/g, (m, c) => valores[c] || m) }]
  };
}
