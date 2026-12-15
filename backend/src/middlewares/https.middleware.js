// Fuerza HTTPS. Requiere TRUST_PROXY > 0 cuando la API está detrás de un proxy (Render, Railway, Nginx),
// para que req.secure lea la cabecera X-Forwarded-Proto.
export const forzarHttps = (activo) => (req, res, next) => {
  if (!activo || req.secure || req.path === '/api/health') return next();

  // GET/HEAD se pueden redirigir; en POST/PATCH la redirección perdería el cuerpo
  if (req.method === 'GET' || req.method === 'HEAD') {
    return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  }
  return res.status(403).json({ message: 'Usa una conexión segura (HTTPS).' });
};
