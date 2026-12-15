// Datos públicos del negocio usados por el JavaScript del sitio.
// IMPORTANTE: los mismos datos aparecen en el HTML (metas, datos estructurados, páginas legales)
// para que Google los lea sin ejecutar JavaScript. Si cambias algo aquí, búscalo también en los .html
// (ver la lista "Datos por reemplazar" del README).
export const SITE = {
  nombre: 'Barbería Est. 2024',
  url: 'https://www.tu-dominio.mx',
  // Número en formato internacional sin "+" ni espacios (52 = México)
  whatsapp: '523310000001',
  mensajeWhatsapp: 'Hola, quiero información para agendar un corte.',

  // API: en local usa el backend de desarrollo; en producción, el subdominio de la API
  apiLocal: 'http://localhost:4000/api',
  apiProduccion: 'https://api.tu-dominio.mx/api',

  // Google Analytics 4 (ID de medición "G-XXXXXXXXXX"). Vacío = analítica desactivada.
  // Solo se carga si el visitante acepta las cookies de analítica.
  ga4Id: '',

  // Cloudflare Turnstile (antispam visible opcional). Vacío = solo honeypot + tiempo mínimo + límite por IP.
  turnstileSiteKey: ''
};

export const esLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
