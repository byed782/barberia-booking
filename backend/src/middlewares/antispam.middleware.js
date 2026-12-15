import { env } from '../config/env.js';

// Tiempo mínimo entre que se carga el formulario y se envía. Una persona tarda más; un bot, no.
export const TIEMPO_MINIMO_MS = 3000;
const TIEMPO_MAXIMO_MS = 24 * 60 * 60 * 1000;

const verificarTurnstile = async (token, ip) => {
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip || '' }),
      signal: AbortSignal.timeout(5000)
    });
    const data = await res.json();
    return data.success === true;
  } catch {
    return false;
  }
};

/**
 * Protección antispam para formularios públicos (registro, recuperación de contraseña):
 * 1. Campo trampa "website": invisible para personas. Si llega con texto, se finge éxito y no se hace nada.
 * 2. Tiempo mínimo de llenado con "form_ts".
 * 3. Cloudflare Turnstile, solo si TURNSTILE_SECRET_KEY está configurada.
 * Se combina con el límite de peticiones por IP de las rutas.
 *
 * @param {object} respuestaFalsa - lo que se responde a un bot para que no sepa que fue detectado
 */
export const antispam =
  ({ respuestaFalsa = { status: 200, body: { message: 'Solicitud recibida.' } }, ahora = Date.now } = {}) =>
  async (req, res, next) => {
    const body = req.body || {};

    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return res.status(respuestaFalsa.status).json(respuestaFalsa.body);
    }

    const ts = Number(body.form_ts);
    const transcurrido = ahora() - ts;
    if (!Number.isFinite(ts) || transcurrido < TIEMPO_MINIMO_MS || transcurrido > TIEMPO_MAXIMO_MS) {
      return res.status(400).json({
        message: 'No pudimos validar el formulario. Recarga la página y vuelve a intentarlo.'
      });
    }

    if (env.TURNSTILE_SECRET_KEY) {
      const ok = await verificarTurnstile(body.turnstile_token, req.ip);
      if (!ok) {
        return res.status(400).json({ message: 'Completa la verificación de seguridad e inténtalo de nuevo.' });
      }
    }

    // Los campos de control no deben llegar al validador ni a la base de datos
    delete body.website;
    delete body.form_ts;
    delete body.turnstile_token;
    return next();
  };
