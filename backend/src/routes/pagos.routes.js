import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { crearCheckout, estadoCheckout, cancelarCheckout } from '../controllers/pagos.controller.js';
import { verifyToken, requireRole } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.js';
import { checkoutSchema, sessionIdParamSchema } from '../validators/schemas.js';

const router = Router();

// Cada intento aparta un horario: se limita para que nadie bloquee la agenda a propósito
const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `usuario-${req.user?.id_usuario}`,
  message: { message: 'Demasiados intentos de pago. Espera unos minutos.' }
});

router.use(verifyToken, requireRole('cliente'));
router.post('/checkout', checkoutLimiter, validate(checkoutSchema), crearCheckout);
router.get('/checkout/:sessionId', validate(sessionIdParamSchema, 'params'), estadoCheckout);
router.post('/checkout/:sessionId/cancelar', validate(sessionIdParamSchema, 'params'), cancelarCheckout);

export default router;
