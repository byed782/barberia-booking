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

  // Stripe (pagos con tarjeta que llegan a cada barbero con Stripe Connect).
  // Sin STRIPE_SECRET_KEY el pago con tarjeta se desactiva y solo se acepta efectivo.
  STRIPE_SECRET_KEY: z
    .string()
    .default('')
    .refine((v) => v === '' || /^(sk|rk)_(test|live)_/.test(v), 'STRIPE_SECRET_KEY no parece una clave de Stripe'),
  // Firma del webhook de la cuenta de la barbería (checkout.session.*)
  STRIPE_WEBHOOK_SECRET: z.string().default(''),
  // Firma del webhook de cuentas conectadas (account.updated). Puede ser la misma si usas `stripe listen`.
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().default(''),
  // Porcentaje del servicio que se queda el local (0 = el barbero recibe todo). Aplica a tarjeta y efectivo.
  COMISION_LOCAL_PCT: z.coerce.number().min(0).max(100).default(0),
  // Horas mínimas de anticipación para cancelar una cita pagada en línea con reembolso
  HORAS_CANCELACION_REEMBOLSO: z.coerce.number().min(0).max(72).default(2),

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

if (isProduction && env.STRIPE_SECRET_KEY.startsWith('sk_test_')) {
  console.warn('[aviso] Producción con clave de Stripe de PRUEBA: no se harán cobros reales.');
}
