import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  register,
  verifyEmail,
  login,
  forgotPassword,
  resetPassword,
  getMe
} from '../controllers/auth.controller.js';
import { verifyToken } from '../middlewares/auth.middleware.js';

const router = Router();

// Máximo 5 intentos fallidos de login cada 15 minutos por IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { message: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Máximo 5 solicitudes cada 15 minutos para registro o recuperación de contraseña
const authActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { message: 'Has excedido el límite de solicitudes. Espera 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false
});

router.post('/register', authActionLimiter, register);
router.get('/verify-email/:token', verifyEmail);
router.post('/login', loginLimiter, login);
router.post('/forgot-password', authActionLimiter, forgotPassword);
router.post('/reset-password', authActionLimiter, resetPassword);
router.get('/me', verifyToken, getMe);

export default router;
