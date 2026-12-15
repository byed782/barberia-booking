// Aviso de cookies + Google Analytics 4 con "Consent Mode".
// La analítica NO se carga hasta que el visitante la acepta. La elección se guarda 12 meses.
import { SITE } from './site-config.js';

const CLAVE = 'barberia_consent';
const VERSION = '2026-12';
const DOCE_MESES = 365 * 24 * 60 * 60 * 1000;

const leerConsentimiento = () => {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (!c || c.version !== VERSION || Date.now() - c.fecha > DOCE_MESES) return null;
    return c;
  } catch {
    return null;
  }
};

const guardarConsentimiento = (analitica) => {
  const c = { analitica, version: VERSION, fecha: Date.now() };
  localStorage.setItem(CLAVE, JSON.stringify(c));
  return c;
};

// ---------- Analítica ----------
window.dataLayer = window.dataLayer || [];
function gtag() {
  // gtag necesita recibir el objeto `arguments` original
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

let gaCargado = false;
const cargarAnalitica = () => {
  if (gaCargado || !SITE.ga4Id) return;
  gaCargado = true;
  gtag('consent', 'update', { analytics_storage: 'granted' });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(SITE.ga4Id)}`;
  document.head.appendChild(s);
  gtag('js', new Date());
  // Sin datos de publicidad y sin enviar la URL completa en páginas privadas
  gtag('config', SITE.ga4Id, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: window.location.origin + window.location.pathname
  });
};

gtag('consent', 'default', {
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied'
});

/** Registra un evento de analítica (no hace nada si no hay consentimiento). */
export const track = (evento, params = {}) => {
  if (gaCargado) gtag('event', evento, params);
};

// ---------- Aviso ----------
const raizRelativa = () => {
  // Las páginas de /cliente y /barbero están un nivel más abajo
  const profundidad = window.location.pathname.split('/').filter(Boolean).length;
  const enSubcarpeta = /\/(cliente|barbero)\//.test(window.location.pathname);
  return enSubcarpeta && profundidad > 1 ? '../' : './';
};

const mostrarAviso = () => {
  if (document.getElementById('cookieBanner')) return;
  const aviso = document.createElement('section');
  aviso.id = 'cookieBanner';
  aviso.className = 'cookie-banner';
  aviso.setAttribute('role', 'dialog');
  aviso.setAttribute('aria-live', 'polite');
  aviso.setAttribute('aria-label', 'Aviso de cookies');
  aviso.innerHTML = `
    <p>Usamos cookies necesarias para que el sitio funcione y, si lo permites, cookies de analítica para saber qué páginas se visitan.
    <a href="${raizRelativa()}cookies.html">Más información</a></p>
    <div class="cookie-actions">
      <button type="button" class="cookie-btn" data-consent="rechazar">Solo necesarias</button>
      <button type="button" class="cookie-btn cookie-btn-solid" data-consent="aceptar">Aceptar analítica</button>
    </div>`;
  document.body.appendChild(aviso);
  aviso.addEventListener('click', (e) => {
    const accion = e.target.closest('[data-consent]')?.dataset.consent;
    if (!accion) return;
    const c = guardarConsentimiento(accion === 'aceptar');
    if (c.analitica) cargarAnalitica();
    aviso.remove();
  });
};

const estilos = document.createElement('link');
estilos.rel = 'stylesheet';
estilos.href = `${raizRelativa()}css/consent.css`;
document.head.appendChild(estilos);

const inicial = leerConsentimiento();
if (inicial?.analitica) cargarAnalitica();
if (!inicial) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrarAviso);
  else mostrarAviso();
}

// Cualquier botón con data-open-cookies vuelve a mostrar el aviso
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-open-cookies]')) return;
  localStorage.removeItem(CLAVE);
  if (gaCargado) gtag('consent', 'update', { analytics_storage: 'denied' });
  mostrarAviso();
});
