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
import { antispam } from '../middlewares/antispam.middleware.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema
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

// A un bot detectado se le responde igual que a un registro correcto para no darle pistas
const antispamRegistro = antispam({
  respuestaFalsa: {
    status: 201,
    body: { message: 'Cuenta creada. Revisa tu correo electrónico para verificarla antes de iniciar sesión.' }
  }
});
const antispamRecuperacion = antispam({
  respuestaFalsa: {
    status: 200,
    body: { message: 'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.' }
  }
});

router.post('/register', authActionLimiter, antispamRegistro, validate(registerSchema), register);
// Sin validate(): un token mal formado también debe redirigir al sitio, no mostrar JSON
router.get('/verify-email/:token', verifyEmail);
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post(
  '/forgot-password',
  authActionLimiter,
  antispamRecuperacion,
  validate(forgotPasswordSchema),
  forgotPassword
);
router.post('/reset-password', authActionLimiter, validate(resetPasswordSchema), resetPassword);
router.get('/me', verifyToken, getMe);

export default router;
