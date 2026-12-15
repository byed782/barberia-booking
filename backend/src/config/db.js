import mysql from 'mysql2/promise';
import { env, isProduction } from './env.js';

const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // Fechas (DATE) como texto 'YYYY-MM-DD' para evitar corrimientos por zona horaria
  dateStrings: ['DATE'],
  // Los instantes (fecha_pago, etc.) se guardan siempre en UTC
  timezone: 'Z',
  // Solo para desarrollo con MySQL 8+ sin SSL
  allowPublicKeyRetrieval: !isProduction
});

export default pool;
