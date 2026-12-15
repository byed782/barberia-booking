import test from 'node:test';
import assert from 'node:assert/strict';
import { antispam, TIEMPO_MINIMO_MS } from '../src/middlewares/antispam.middleware.js';
import { forzarHttps } from '../src/middlewares/https.middleware.js';
import { agruparHorario } from '../src/controllers/public.controller.js';

// Respuesta simulada de Express
const crearRes = () => {
  const res = { statusCode: 200, body: null, redirigidoA: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  res.redirect = (c, url) => ((res.statusCode = c), (res.redirigidoA = url), res);
  return res;
};

const ejecutar = async (mw, req) => {
  const res = crearRes();
  let siguio = false;
  await mw(req, res, () => (siguio = true));
  return { res, siguio };
};

const AHORA = 1_800_000_000_000;
const mwAntispam = antispam({ ahora: () => AHORA, respuestaFalsa: { status: 201, body: { message: 'ok' } } });

test('antispam: el campo trampa con texto finge éxito y no continúa', async () => {
  const { res, siguio } = await ejecutar(mwAntispam, {
    body: { website: 'http://spam', form_ts: AHORA - 10_000, email: 'a@b.com' }
  });
  assert.equal(siguio, false);
  assert.equal(res.statusCode, 201);
});

test('antispam: rechaza envíos demasiado rápidos o sin marca de tiempo', async () => {
  const rapido = await ejecutar(mwAntispam, { body: { form_ts: AHORA - (TIEMPO_MINIMO_MS - 1) } });
  assert.equal(rapido.siguio, false);
  assert.equal(rapido.res.statusCode, 400);

  const sinTs = await ejecutar(mwAntispam, { body: {} });
  assert.equal(sinTs.siguio, false);
});

test('antispam: deja pasar a una persona y limpia los campos de control', async () => {
  const req = { body: { website: '', form_ts: AHORA - 8_000, email: 'a@b.com' } };
  const { siguio } = await ejecutar(mwAntispam, req);
  assert.equal(siguio, true);
  assert.deepEqual(req.body, { email: 'a@b.com' });
});

test('https: redirige GET sin TLS y rechaza POST', async () => {
  const mw = forzarHttps(true);
  const base = { secure: false, path: '/api/citas', originalUrl: '/api/citas?x=1', get: () => 'api.ejemplo.mx' };

  const get = await ejecutar(mw, { ...base, method: 'GET' });
  assert.equal(get.res.statusCode, 301);
  assert.equal(get.res.redirigidoA, 'https://api.ejemplo.mx/api/citas?x=1');

  const post = await ejecutar(mw, { ...base, method: 'POST' });
  assert.equal(post.res.statusCode, 403);

  const seguro = await ejecutar(mw, { ...base, method: 'POST', secure: true });
  assert.equal(seguro.siguio, true);

  const desactivado = await ejecutar(forzarHttps(false), { ...base, method: 'GET' });
  assert.equal(desactivado.siguio, true);
});

test('horario público: une los horarios de los barberos por día', () => {
  const h = agruparHorario([
    { dia_semana: 6, hora_apertura: '10:00', hora_cierre: '18:00' },
    { dia_semana: 6, hora_apertura: '11:00', hora_cierre: '20:00' },
    { dia_semana: 1, hora_apertura: '10:00', hora_cierre: '20:00' }
  ]);
  assert.deepEqual(h[6], { apertura: '10:00', cierre: '20:00' });
  assert.deepEqual(h[1], { apertura: '10:00', cierre: '20:00' });
  assert.equal(h[0], undefined);
});
