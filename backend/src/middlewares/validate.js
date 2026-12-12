// Valida body, query o params con un esquema Zod.
// El resultado queda en req.valid[origen]; no se reescribe req.query (es de solo lectura en Express 5).
export const validate =
  (schema, origen = 'body') =>
  (req, res, next) => {
    const resultado = schema.safeParse(req[origen]);

    if (!resultado.success) {
      const errores = resultado.error.issues.map((i) => ({
        campo: i.path.join('.'),
        mensaje: i.message
      }));
      return res.status(400).json({
        message: errores[0]?.mensaje || 'Datos inválidos.',
        errores
      });
    }

    req.valid = { ...(req.valid || {}), [origen]: resultado.data };
    next();
  };
