import { SITE, esLocal } from './site-config.js';

export const API_BASE_URL = esLocal ? SITE.apiLocal : SITE.apiProduccion;

export const escapeHTML = (str) => {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};
