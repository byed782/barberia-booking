import { isProduction } from '../config/env.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const notFound = (_req, res) => {
  res.status(404).json({ message: 'Recurso no encontrado.' });
};

// Nunca expone detalles internos al cliente
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ message: 'La solicitud es demasiado grande.' });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'JSON inválido.' });
  }

  // Errores de Stripe: el detalle va al log, al usuario un mensaje claro
  if (typeof err?.type === 'string' && err.type.startsWith('Stripe')) {
    console.error(`[stripe] ${req.method} ${req.originalUrl}: ${err.type} ${err.code || ''} ${err.message}`);
    if (err.type === 'StripeCardError') return res.status(402).json({ message: err.message });
    return res.status(502).json({
      message: 'No pudimos conectar con el procesador de pagos. Intenta de nuevo en unos minutos.'
    });
  }

  if (err?.message === 'CORS_NO_PERMITIDO') {
    return res.status(403).json({ message: 'Origen no autorizado.' });
  }

  console.error(`[error] ${req.method} ${req.originalUrl}`, isProduction ? err?.message : err);
  return res.status(500).json({ message: 'Error interno del servidor.' });
};
