import { env } from './src/config/env.js';
import app from './src/app.js';

const server = app.listen(env.PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

const apagar = (senal) => {
  console.log(`${senal} recibido, cerrando servidor...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
