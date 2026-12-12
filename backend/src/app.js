import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/auth.routes.js';
import citasRoutes from './routes/citas.routes.js';

const app = express();

// Cabeceras de seguridad HTTP
app.use(helmet());

// Permitir peticiones solo desde los orígenes autorizados del frontend
const allowedOrigins = [
  'http://127.0.0.1:5500',
  'http://localhost:5500',
  process.env.FRONTEND_URL
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origen no autorizado por política CORS'));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Límite de payload para evitar saturación de memoria
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Barberia API' });
});

app.use('/api/auth', authRoutes);
app.use('/api/citas', citasRoutes);

export default app;
