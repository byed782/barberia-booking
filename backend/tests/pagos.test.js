import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularReparto } from '../src/services/pagos.service.js';
import { aCentavos, aPesos } from '../src/services/stripe.service.js';
import { rangoPeriodo } from '../src/utils/time.js';
import { puedeReembolsar } from '../src/controllers/citas.controller.js';
import { checkoutSchema, crearCitaSchema, gananciasQuerySchema } from '../src/validators/schemas.js';

test('reparto: sin comisión del local el barbero recibe el monto menos la comisión de Stripe', () => {
  const r = calcularReparto({ montoCentavos: 20000, comisionPasarelaCentavos: 1067, pctLocal: 0 });
  assert.deepEqual(r, { comisionLocal: 0, montoBarbero: 18933 });
});

test('reparto: con comisión del local y en efectivo (sin Stripe)', () => {
  assert.deepEqual(calcularReparto({ montoCentavos: 32000, pctLocal: 30 }), {
    comisionLocal: 9600,
    montoBarbero: 22400
  });
});

test('reparto: nunca deja al barbero en negativo', () => {
  assert.equal(calcularReparto({ montoCentavos: 1000, comisionPasarelaCentavos: 900, pctLocal: 50 }).montoBarbero, 0);
});

test('centavos: los DECIMAL de MySQL se convierten sin errores de coma flotante', () => {
  assert.equal(aCentavos('320.00'), 32000);
  assert.equal(aCentavos(0.1 + 0.2), 30);
  assert.equal(aPesos(18933), 189.33);
});

test('periodo: semana de lunes a domingo y mes completo', () => {
  assert.deepEqual(rangoPeriodo('2026-12-14', 'semana'), { desde: '2026-12-14', hasta: '2026-12-20' }); // lunes
  assert.deepEqual(rangoPeriodo('2026-12-20', 'semana'), { desde: '2026-12-14', hasta: '2026-12-20' }); // domingo
  assert.deepEqual(rangoPeriodo('2027-01-01', 'semana'), { desde: '2026-12-28', hasta: '2027-01-03' });
  assert.deepEqual(rangoPeriodo('2028-02-10', 'mes'), { desde: '2028-02-01', hasta: '2028-02-29' });
});

test('cancelación con reembolso solo con 2 horas de anticipación', () => {
  const ahora = { fecha: '2026-12-14', minutos: 10 * 60 }; // 10:00
  assert.equal(puedeReembolsar('2026-12-14', '12:00:00', ahora), true);
  assert.equal(puedeReembolsar('2026-12-14', '11:30:00', ahora), false);
  assert.equal(puedeReembolsar('2026-12-15', '09:00:00', ahora), true);
});

test('reservar en /citas solo acepta efectivo; la tarjeta va por checkout', () => {
  const base = { id_barbero: 1, id_servicio: 1, fecha: '2026-12-20', hora_inicio: '10:00:00' };
  assert.equal(crearCitaSchema.parse(base).metodo_pago, 'efectivo');
  assert.equal(crearCitaSchema.safeParse({ ...base, metodo_pago: 'linea' }).success, false);
  assert.equal(checkoutSchema.safeParse(base).success, true);
});

test('ganancias: periodo semana por defecto y fecha obligatoria', () => {
  assert.equal(gananciasQuerySchema.parse({ fecha: '2026-12-14' }).periodo, 'semana');
  assert.equal(gananciasQuerySchema.safeParse({ periodo: 'anio', fecha: '2026-12-14' }).success, false);
});
