import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { env, isProduction } from './config/env.js';
import pool from './config/db.js';
import authRoutes from './routes/auth.routes.js';
import citasRoutes from './routes/citas.routes.js';
import publicRoutes from './routes/public.routes.js';
import barberoRoutes from './routes/barbero.routes.js';
import pagosRoutes from './routes/pagos.routes.js';
import { webhookStripe } from './controllers/pagos.controller.js';
import { forzarHttps } from './middlewares/https.middleware.js';
import { notFound, errorHandler } from './middlewares/error.middleware.js';

const app = express();

// Detrás de un proxy/balanceador (Render, Nginx, etc.) hay que indicarlo para ver la IP real
app.set('trust proxy', env.TRUST_PROXY);
app.disable('x-powered-by');

// HTTPS obligatorio en producción (FORCE_HTTPS)
app.use(forzarHttps(env.FORCE_HTTPS));

// Cabeceras de seguridad HTTP (incluye HSTS: el navegador recordará usar solo HTTPS)
app.use(
  helmet({
    strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true, preload: true }
  })
);

// Orígenes permitidos: FRONTEND_URL + CORS_ORIGINS (+ Live Server solo fuera de producción)
const allowedOrigins = new Set([
  env.FRONTEND_URL,
  ...env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
  ...(isProduction ? [] : ['http://127.0.0.1:5500', 'http://localhost:5500'])
]);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('CORS_NO_PERMITIDO'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Webhook de Stripe: necesita el cuerpo sin procesar para verificar la firma,
// por eso va antes de express.json() y fuera del límite general de peticiones.
app.post('/api/pagos/webhook', express.raw({ type: 'application/json', limit: '1mb' }), webhookStripe);

// Límite de payload para evitar saturación de memoria
app.use(express.json({ limit: '10kb' }));

// Límite general de la API (los endpoints de auth tienen límites más estrictos)
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Demasiadas solicitudes. Intenta más tarde.' }
  })
);

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'Barberia API', db: 'ok' });
  } catch {
    res.status(503).json({ status: 'degraded', service: 'Barberia API', db: 'error' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/citas', citasRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/barbero', barberoRoutes);
app.use('/api/pagos', pagosRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
