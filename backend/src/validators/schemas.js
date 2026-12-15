import { z } from 'zod';
import { esFechaValida } from '../utils/time.js';

// Mensajes de validación de Zod en español
z.config(z.locales.es());

const texto = (max) => z.string().trim().min(1).max(max);

// Primero se limpia (espacios y mayúsculas) y después se valida el formato
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Correo electrónico inválido.').max(150, 'Correo demasiado largo.'));

// bcrypt solo usa los primeros 72 bytes: se rechazan contraseñas más largas en vez de truncarlas en silencio
export const passwordSchema = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres.')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'La contraseña es demasiado larga (máximo 72 bytes).')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Incluye al menos una letra y un número.');

const idSchema = z.coerce.number().int().positive();

const fechaSchema = z.string().refine(esFechaValida, 'Fecha inválida (usa AAAA-MM-DD).');

export const registerSchema = z.object({
  nombre: texto(100),
  apellidos: texto(100),
  email: emailSchema,
  telefono: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{7,20}$/, 'Teléfono inválido.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  password: passwordSchema,
  acepta_privacidad: z.literal(true, 'Debes aceptar el aviso de privacidad para crear tu cuenta.')
});

// En login no se aplica la política de contraseña: solo se exige que exista
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200)
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Token inválido.'),
  newPassword: passwordSchema
});

export const tokenParamSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Token inválido.')
});

export const disponibilidadQuerySchema = z.object({
  id_barbero: idSchema,
  id_servicio: idSchema,
  fecha: fechaSchema
});

export const crearCitaSchema = z.object({
  id_barbero: idSchema,
  id_servicio: idSchema,
  fecha: fechaSchema,
  hora_inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:00$/, 'Hora inválida.'),
  // La tarjeta va por POST /api/pagos/checkout; aquí solo se reserva en efectivo
  metodo_pago: z
    .literal('efectivo', 'Para pagar con tarjeta usa la opción de pago en línea.')
    .default('efectivo'),
  notas: z
    .string()
    .trim()
    .max(255)
    .optional()
    .transform((v) => (v ? v : undefined))
});

export const idParamSchema = z.object({ id: idSchema });

// Pago con tarjeta: mismos datos de la cita, sin método (siempre es en línea)
export const checkoutSchema = crearCitaSchema.omit({ metodo_pago: true });

export const sessionIdParamSchema = z.object({
  sessionId: z.string().regex(/^cs_(test|live)_[A-Za-z0-9]{10,200}$/, 'Sesión de pago inválida.')
});

export const agendaQuerySchema = z.object({ fecha: fechaSchema });

export const accionCitaSchema = z.object({
  accion: z.enum(['completar', 'no_asistio'])
});

export const gananciasQuerySchema = z.object({
  periodo: z.enum(['semana', 'mes']).default('semana'),
  fecha: fechaSchema
});
