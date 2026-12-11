import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes.js';
import citasRoutes from './routes/citas.routes.js';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Barberia API' });
});

app.use('/api/auth', authRoutes);
app.use('/api/citas', citasRoutes);

export default app;
