import { env } from '../config/env.js';

const partes = (fecha, timeZone) => {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short'
  });
  return Object.fromEntries(fmt.formatToParts(fecha).map((p) => [p.type, p.value]));
};

const DIAS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/**
 * "Ahora" visto desde la zona horaria del negocio, sin depender de la zona del servidor.
 * Devuelve la fecha (YYYY-MM-DD) y los minutos transcurridos del día.
 */
export const ahoraEnNegocio = (ahora = new Date(), timeZone = env.BUSINESS_TIMEZONE) => {
  const p = partes(ahora, timeZone);
  return {
    fecha: `${p.year}-${p.month}-${p.day}`,
    minutos: Number(p.hour) * 60 + Number(p.minute)
  };
};

/** Día de la semana (0 = domingo ... 6 = sábado) de una fecha YYYY-MM-DD, independiente de zonas. */
export const diaSemanaDe = (fechaISO) => {
  const [y, m, d] = fechaISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** Suma días a una fecha YYYY-MM-DD. */
export const sumarDias = (fechaISO, dias) => {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
};

export const esFechaValida = (fechaISO) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return false;
  const [y, m, d] = fechaISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

export { DIAS };

/** Rango (inclusive) de la semana lunes-domingo o del mes que contiene la fecha. */
export const rangoPeriodo = (fechaISO, periodo) => {
  if (periodo === 'mes') {
    const [y, m] = fechaISO.split('-').map(Number);
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const mm = String(m).padStart(2, '0');
    return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-${String(ultimo).padStart(2, '0')}` };
  }
  const dia = diaSemanaDe(fechaISO); // 0 = domingo
  const desde = sumarDias(fechaISO, dia === 0 ? -6 : 1 - dia);
  return { desde, hasta: sumarDias(desde, 6) };
};
