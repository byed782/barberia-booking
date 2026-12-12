import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  register,
  verifyEmail,
  login,
  forgotPassword,
  resetPassword,
  getMe
} from '../controllers/auth.controller.js';
import { verifyToken } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  tokenParamSchema
} from '../validators/schemas.js';

const router = Router();

// Máximo 5 intentos FALLIDOS de login cada 15 minutos por IP (los exitosos no cuentan)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: { message: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Máximo 5 solicitudes cada 15 minutos para registro o recuperación de contraseña
const authActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { message: 'Has excedido el límite de solicitudes. Espera 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false
});

router.post('/register', authActionLimiter, validate(registerSchema), register);
router.get('/verify-email/:token', validate(tokenParamSchema, 'params'), verifyEmail);
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/forgot-password', authActionLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', authActionLimiter, validate(resetPasswordSchema), resetPassword);
router.get('/me', verifyToken, getMe);

export default router;
