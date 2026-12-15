import { env } from '../config/env.js';
import { ahoraEnNegocio, diaSemanaDe, sumarDias } from '../utils/time.js';
import { generarSlots, timeToMinutes } from './disponibilidad.service.js';
import { HttpError } from '../middlewares/error.middleware.js';

// Una cita con pago en línea aparta el horario mientras el cliente paga.
// Stripe vence la sesión de pago a los 30 min; 35 min deja margen para que llegue el aviso.
export const MINUTOS_APARTADO_PAGO = 35;

/**
 * Calcula los horarios libres. Recibe una conexión (o el pool) para poder
 * ejecutarse dentro de la transacción de crearCita.
 */
export const calcularSlotsDisponibles = async (connection, { id_barbero, id_servicio, fecha }) => {
  const ahora = ahoraEnNegocio();

  if (fecha < ahora.fecha) {
    return { disponibles: [], mensaje: 'No puedes agendar en fechas pasadas.' };
  }

  if (fecha > sumarDias(ahora.fecha, env.MAX_DIAS_ANTICIPACION)) {
    return {
      disponibles: [],
      mensaje: `Solo puedes agendar con hasta ${env.MAX_DIAS_ANTICIPACION} días de anticipación.`
    };
  }

  const [barberos] = await connection.query(
    'SELECT id_barbero FROM barberos WHERE id_barbero = ? AND activo = 1',
    [id_barbero]
  );
  if (barberos.length === 0) {
    return { error: 'El barbero seleccionado no está disponible.', status: 404 };
  }

  const [servicios] = await connection.query(
    'SELECT duracion_minutos, precio FROM servicios WHERE id_servicio = ? AND activo = 1',
    [id_servicio]
  );
  if (servicios.length === 0) {
    return { error: 'El servicio seleccionado no está disponible.', status: 404 };
  }
  const { duracion_minutos: duracion, precio } = servicios[0];

  // Día de la semana calculado sobre la fecha del calendario (0 = domingo ... 6 = sábado)
  const diaSemana = diaSemanaDe(fecha);
  const [horarios] = await connection.query(
    `SELECT hora_apertura, hora_cierre
     FROM horarios_barbero
     WHERE id_barbero = ? AND dia_semana = ? AND activo = 1`,
    [id_barbero, diaSemana]
  );
  if (horarios.length === 0) {
    return { disponibles: [], mensaje: 'El barbero no labora este día.' };
  }

  const [citasOcupadas] = await connection.query(
    `SELECT hora_inicio, hora_fin
     FROM citas
     WHERE id_barbero = ? AND fecha = ? AND estado_cita != 'cancelada'`,
    [id_barbero, fecha]
  );

  const disponibles = generarSlots({
    duracion,
    aperturaMin: timeToMinutes(horarios[0].hora_apertura),
    cierreMin: timeToMinutes(horarios[0].hora_cierre),
    ocupados: citasOcupadas.map((c) => ({
      inicio: timeToMinutes(c.hora_inicio),
      fin: timeToMinutes(c.hora_fin)
    })),
    esHoy: fecha === ahora.fecha,
    minutosActuales: ahora.minutos
  });

  return {
    disponibles,
    duracion_minutos: duracion,
    precio,
    mensaje: disponibles.length === 0 ? 'No quedan horarios disponibles para este día.' : null
  };
};

/**
 * Libera horarios apartados por pagos en línea que nunca se completaron.
 * Se ejecuta antes de calcular disponibilidad, así no depende de que llegue el webhook.
 */
export const liberarApartadosVencidos = async (connection) => {
  await connection.query(
    `UPDATE citas c INNER JOIN pagos p ON p.id_cita = c.id_cita
     SET c.estado_cita = 'cancelada', p.estado_pago = 'cancelado'
     WHERE c.metodo_pago = 'linea' AND c.estado_cita = 'pendiente' AND p.estado_pago = 'pendiente'
       AND c.creado_en < (NOW() - INTERVAL ? MINUTE)`,
    [MINUTOS_APARTADO_PAGO]
  );
};

/**
 * Reserva un horario dentro de una transacción ya abierta en `connection`.
 * Bloquea la fila del barbero para que dos clientes no tomen el mismo horario a la vez.
 * Lanza HttpError si el barbero, el servicio o el horario no están disponibles.
 * @returns {{ idCita: number, idPago: number, precio: string }}
 */
export const reservarHorario = async (
  connection,
  { idCliente, id_barbero, id_servicio, fecha, hora_inicio, metodo_pago, notas }
) => {
  // Debe ser la primera lectura de la transacción para que las siguientes vean datos ya confirmados
  const [bloqueo] = await connection.query(
    'SELECT id_barbero FROM barberos WHERE id_barbero = ? AND activo = 1 FOR UPDATE',
    [id_barbero]
  );
  if (bloqueo.length === 0) throw new HttpError(404, 'El barbero seleccionado no está disponible.');

  const validacion = await calcularSlotsDisponibles(connection, { id_barbero, id_servicio, fecha });
  if (validacion.error) throw new HttpError(validacion.status, validacion.error);

  const slot = (validacion.disponibles || []).find((s) => s.hora_inicio === hora_inicio);
  if (!slot) {
    throw new HttpError(409, 'El horario seleccionado ya no está disponible o excede la hora de cierre.');
  }

  const [cita] = await connection.query(
    `INSERT INTO citas (id_cliente, id_barbero, id_servicio, fecha, hora_inicio, hora_fin, metodo_pago, estado_cita, notas)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pendiente', ?)`,
    [idCliente, id_barbero, id_servicio, fecha, slot.hora_inicio, slot.hora_fin, metodo_pago, notas || null]
  );

  const [pago] = await connection.query(
    `INSERT INTO pagos (id_cita, monto, metodo, estado_pago, estado_transferencia)
     VALUES (?, ?, ?, 'pendiente', ?)`,
    [cita.insertId, validacion.precio, metodo_pago, metodo_pago === 'linea' ? 'pendiente' : 'no_aplica']
  );

  return { idCita: cita.insertId, idPago: pago.insertId, precio: validacion.precio, slot };
};
