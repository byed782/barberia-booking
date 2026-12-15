import dotenv from 'dotenv';
import { z } from 'zod';

// Único lugar donde se carga .env. El resto del código importa `env` de este módulo.
dotenv.config({ quiet: true });

const PLACEHOLDERS = ['cambia_esta_clave', 'tu_password', 'changeme', 'secret'];

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  // URL pública del frontend (enlaces de correo y CORS) y de la API
  FRONTEND_URL: z.url().default('http://localhost:5500'),
  API_PUBLIC_URL: z.url().default('http://localhost:4000'),
  // Orígenes extra permitidos por CORS, separados por coma
  CORS_ORIGINS: z.string().default(''),
  // Número de proxies de confianza delante de la API (0 = ninguno)
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),

  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_EXPIRES_IN: z.string().default('8h'),

  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),

  // Seguridad del sitio
  // Redirige/rechaza peticiones sin HTTPS. Por defecto activo solo en producción.
  FORCE_HTTPS: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  // Cloudflare Turnstile (opcional). Si se define, los formularios públicos exigen el desafío.
  TURNSTILE_SECRET_KEY: z.string().default(''),
  // Versión vigente del aviso de privacidad (se guarda con cada registro)
  PRIVACY_VERSION: z.string().min(1).max(20).default('2026-12'),

  // Reglas de negocio
  BUSINESS_TIMEZONE: z.string().default('America/Mexico_City'),
  MAX_DIAS_ANTICIPACION: z.coerce.number().int().min(1).max(365).default(60)
});

// En pruebas se permiten valores de relleno para no depender de un .env real
const source =
  process.env.NODE_ENV === 'test'
    ? {
        DB_NAME: 'test',
        DB_USER: 'test',
        JWT_SECRET: 'x'.repeat(40),
        ...process.env
      }
    : process.env;

const parsed = schema.safeParse(source);

if (!parsed.success) {
  const detalles = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`)
    .join('\n');
  console.error(`\nConfiguración de entorno inválida. Revisa tu archivo .env:\n${detalles}\n`);
  process.exit(1);
}

export const env = parsed.data;
env.FORCE_HTTPS ??= env.NODE_ENV === 'production';

if (env.NODE_ENV === 'production') {
  const secret = env.JWT_SECRET.toLowerCase();
  if (PLACEHOLDERS.some((p) => secret.includes(p)) || env.DB_USER === 'root') {
    console.error(
      '\nConfiguración insegura para producción: JWT_SECRET de ejemplo o DB_USER=root.\n'
    );
    process.exit(1);
  }
}

export const isProduction = env.NODE_ENV === 'production';
