import test from 'node:test';
import assert from 'node:assert/strict';
import { ahoraEnNegocio, diaSemanaDe, sumarDias, esFechaValida } from '../src/utils/time.js';

test('ahoraEnNegocio usa la zona horaria del negocio, no la del servidor', () => {
  // 2026-12-13 03:30 UTC = 2026-12-12 21:30 en Ciudad de México (UTC-6, sin horario de verano)
  const r = ahoraEnNegocio(new Date('2026-12-13T03:30:00Z'), 'America/Mexico_City');
  assert.equal(r.fecha, '2026-12-12');
  assert.equal(r.minutos, 21 * 60 + 30);
});

test('diaSemanaDe no depende de la zona horaria', () => {
  assert.equal(diaSemanaDe('2026-12-12'), 6); // sábado
  assert.equal(diaSemanaDe('2026-12-13'), 0); // domingo
});

test('sumarDias cruza meses y años', () => {
  assert.equal(sumarDias('2026-12-30', 3), '2027-01-02');
});

test('esFechaValida rechaza fechas imposibles', () => {
  assert.equal(esFechaValida('2026-02-30'), false);
  assert.equal(esFechaValida('2026-13-01'), false);
  assert.equal(esFechaValida('a-b-c'), false);
  assert.equal(esFechaValida('2026-12-12'), true);
});
