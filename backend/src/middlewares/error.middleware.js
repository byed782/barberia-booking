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

  if (err?.message === 'CORS_NO_PERMITIDO') {
    return res.status(403).json({ message: 'Origen no autorizado.' });
  }

  console.error(`[error] ${req.method} ${req.originalUrl}`, isProduction ? err?.message : err);
  return res.status(500).json({ message: 'Error interno del servidor.' });
};
