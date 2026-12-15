import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registerSchema,
  loginSchema,
  crearCitaSchema,
  disponibilidadQuerySchema,
  resetPasswordSchema
} from '../src/validators/schemas.js';

const registroValido = {
  nombre: 'Ana',
  apellidos: 'López',
  email: '  ANA@Correo.com ',
  telefono: '3312345678',
  password: 'claveSegura123',
  acepta_privacidad: true
};

test('registro normaliza el correo a minúsculas', () => {
  const r = registerSchema.parse(registroValido);
  assert.equal(r.email, 'ana@correo.com');
});

test('registro rechaza contraseñas débiles o demasiado largas', () => {
  assert.equal(registerSchema.safeParse({ ...registroValido, password: 'corta1' }).success, false);
  assert.equal(registerSchema.safeParse({ ...registroValido, password: 'soloLetrasSinNumero' }).success, false);
  assert.equal(registerSchema.safeParse({ ...registroValido, password: 'a1'.repeat(40) }).success, false);
});

test('registro exige aceptar el aviso de privacidad', () => {
  assert.equal(registerSchema.safeParse({ ...registroValido, acepta_privacidad: false }).success, false);
  const { acepta_privacidad: _omitido, ...sinAceptar } = registroValido;
  assert.equal(registerSchema.safeParse(sinAceptar).success, false);
});

test('login exige correo válido y contraseña', () => {
  assert.equal(loginSchema.safeParse({ email: 'no-es-correo', password: 'x' }).success, false);
  assert.equal(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success, false);
});

test('crearCita valida tipos, fecha real, hora y método de pago', () => {
  const ok = {
    id_barbero: '1',
    id_servicio: 2,
    fecha: '2026-12-14',
    hora_inicio: '10:30:00',
    metodo_pago: 'efectivo'
  };
  const r = crearCitaSchema.parse(ok);
  assert.equal(r.id_barbero, 1);

  assert.equal(crearCitaSchema.safeParse({ ...ok, fecha: '2026-02-30' }).success, false);
  assert.equal(crearCitaSchema.safeParse({ ...ok, hora_inicio: '25:00:00' }).success, false);
  assert.equal(crearCitaSchema.safeParse({ ...ok, metodo_pago: 'bitcoin' }).success, false);
  assert.equal(crearCitaSchema.safeParse({ ...ok, id_barbero: '1 OR 1=1' }).success, false);
  assert.equal(crearCitaSchema.safeParse({ ...ok, notas: 'x'.repeat(300) }).success, false);
});

test('disponibilidad exige ids enteros positivos', () => {
  assert.equal(
    disponibilidadQuerySchema.safeParse({ id_barbero: '-1', id_servicio: '1', fecha: '2026-12-14' }).success,
    false
  );
});

test('reset de contraseña exige token hex de 64 caracteres', () => {
  assert.equal(
    resetPasswordSchema.safeParse({ token: 'abc', newPassword: 'claveSegura123' }).success,
    false
  );
  assert.equal(
    resetPasswordSchema.safeParse({ token: 'a'.repeat(64), newPassword: 'claveSegura123' }).success,
    true
  );
});
