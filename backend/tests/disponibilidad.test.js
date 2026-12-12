import test from 'node:test';
import assert from 'node:assert/strict';
import { generarSlots, timeToMinutes, minutesToTime } from '../src/services/disponibilidad.service.js';

const base = {
  duracion: 40,
  aperturaMin: timeToMinutes('10:00:00'),
  cierreMin: timeToMinutes('20:00:00'),
  ocupados: [],
  esHoy: false,
  minutosActuales: 0
};

test('genera bloques cada 30 min y respeta la hora de cierre', () => {
  const slots = generarSlots(base);
  assert.equal(slots[0].hora_inicio, '10:00:00');
  // El último bloque debe terminar a más tardar a las 20:00
  const ultimo = slots.at(-1);
  assert.ok(timeToMinutes(ultimo.hora_fin) <= 20 * 60);
  // 19:30 + 40 min excede el cierre y no debe ofrecerse
  assert.ok(!slots.some((s) => s.hora_inicio === '19:30:00'));
});

test('excluye bloques que se empalman con citas existentes', () => {
  const slots = generarSlots({
    ...base,
    ocupados: [{ inicio: timeToMinutes('11:00:00'), fin: timeToMinutes('11:40:00') }]
  });
  const inicios = slots.map((s) => s.hora_inicio);
  assert.ok(!inicios.includes('10:30:00')); // 10:30-11:10 choca
  assert.ok(!inicios.includes('11:00:00'));
  assert.ok(!inicios.includes('11:30:00')); // 11:30-12:10 choca
  assert.ok(inicios.includes('10:00:00')); // 10:00-10:40 termina antes
  assert.ok(inicios.includes('12:00:00'));
});

test('una cita que termina justo cuando empieza otra no es empalme', () => {
  const slots = generarSlots({
    ...base,
    duracion: 30,
    ocupados: [{ inicio: timeToMinutes('10:00:00'), fin: timeToMinutes('10:30:00') }]
  });
  assert.equal(slots[0].hora_inicio, '10:30:00');
});

test('hoy no ofrece horarios que ya pasaron', () => {
  const slots = generarSlots({ ...base, esHoy: true, minutosActuales: 12 * 60 + 10 });
  assert.equal(slots[0].hora_inicio, '12:30:00');
});

test('sin espacio suficiente devuelve lista vacía', () => {
  const slots = generarSlots({ ...base, duracion: 120, aperturaMin: 600, cierreMin: 660 });
  assert.deepEqual(slots, []);
});

test('minutesToTime formatea HH:MM:00', () => {
  assert.equal(minutesToTime(605), '10:05:00');
});
