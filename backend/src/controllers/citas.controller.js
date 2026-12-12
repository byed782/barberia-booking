import crypto from 'crypto';
import pool from '../config/db.js';
import { env } from '../config/env.js';
import { ahoraEnNegocio, diaSemanaDe, sumarDias } from '../utils/time.js';
import { generarSlots, timeToMinutes } from '../services/disponibilidad.service.js';

/**
 * Calcula los horarios libres. Recibe una conexión (o el pool) para poder
 * ejecutarse dentro de la transacción de crearCita.
 */
const calcularSlotsDisponibles = async (connection, { id_barbero, id_servicio, fecha }) => {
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

// GET /api/citas/catalogo
export const getCatalogo = async (_req, res, next) => {
  try {
    const [barberos] = await pool.query(
      `SELECT b.id_barbero, b.especialidad, b.biografia, b.foto_url,
              u.nombre, u.apellidos
       FROM barberos b
       INNER JOIN usuarios u ON b.id_usuario = u.id_usuario
       WHERE b.activo = 1
       ORDER BY u.nombre ASC`
    );

    const [servicios] = await pool.query(
      `SELECT id_servicio, nombre, descripcion, duracion_minutos, precio
       FROM servicios
       WHERE activo = 1
       ORDER BY precio ASC`
    );

    return res.json({ barberos, servicios });
  } catch (error) {
    return next(error);
  }
};

// GET /api/citas/disponibilidad?id_barbero=1&id_servicio=1&fecha=2026-12-14
export const getDisponibilidad = async (req, res, next) => {
  try {
    const resultado = await calcularSlotsDisponibles(pool, req.valid.query);

    if (resultado.error) {
      return res.status(resultado.status).json({ message: resultado.error });
    }

    return res.json(resultado);
  } catch (error) {
    return next(error);
  }
};

// POST /api/citas
export const crearCita = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const idCliente = req.user.id_usuario;
    const { id_barbero, id_servicio, fecha, hora_inicio, metodo_pago, notas } = req.valid.body;

    await connection.beginTransaction();

    // Bloquea la fila del barbero: las reservas del mismo barbero se atienden una por una,
    // así dos clientes no pueden tomar el mismo horario al mismo tiempo.
    // Debe ser la primera lectura de la transacción para que las siguientes vean datos ya confirmados.
    const [bloqueo] = await connection.query(
      'SELECT id_barbero FROM barberos WHERE id_barbero = ? AND activo = 1 FOR UPDATE',
      [id_barbero]
    );
    if (bloqueo.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'El barbero seleccionado no está disponible.' });
    }

    const validacion = await calcularSlotsDisponibles(connection, {
      id_barbero,
      id_servicio,
      fecha
    });

    if (validacion.error) {
      await connection.rollback();
      return res.status(validacion.status).json({ message: validacion.error });
    }

    const slotValido = (validacion.disponibles || []).find((s) => s.hora_inicio === hora_inicio);
    if (!slotValido) {
      await connection.rollback();
      return res.status(409).json({
        message: 'El horario seleccionado ya no está disponible o excede la hora de cierre.'
      });
    }

    const estadoCita = metodo_pago === 'linea' ? 'confirmada' : 'pendiente';

    const [citaResult] = await connection.query(
      `INSERT INTO citas (id_cliente, id_barbero, id_servicio, fecha, hora_inicio, hora_fin, metodo_pago, estado_cita, notas)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idCliente,
        id_barbero,
        id_servicio,
        fecha,
        slotValido.hora_inicio,
        slotValido.hora_fin,
        metodo_pago,
        estadoCita,
        notas || null
      ]
    );

    const idCita = citaResult.insertId;
    const estadoPago = metodo_pago === 'linea' ? 'completado' : 'pendiente';
    const referencia =
      metodo_pago === 'linea' ? `ONLINE-${crypto.randomBytes(4).toString('hex').toUpperCase()}` : null;
    const fechaPago = metodo_pago === 'linea' ? new Date() : null;

    await connection.query(
      `INSERT INTO pagos (id_cita, monto, metodo, estado_pago, referencia_pasarela, fecha_pago)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [idCita, validacion.precio, metodo_pago, estadoPago, referencia, fechaPago]
    );

    await connection.commit();

    return res.status(201).json({
      message:
        metodo_pago === 'linea'
          ? 'Pago procesado y cita confirmada exitosamente.'
          : 'Cita agendada. Recuerda realizar tu pago en efectivo en la barbería.',
      id_cita: idCita
    });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    connection.release();
  }
};

// GET /api/citas/mis-citas
export const getMisCitas = async (req, res, next) => {
  try {
    const [citas] = await pool.query(
      `SELECT c.id_cita, c.fecha, c.hora_inicio, c.hora_fin, c.metodo_pago, c.estado_cita, c.notas,
              s.nombre AS servicio_nombre, s.duracion_minutos,
              u.nombre AS barbero_nombre, u.apellidos AS barbero_apellidos,
              p.monto, p.estado_pago, p.referencia_pasarela
       FROM citas c
       INNER JOIN servicios s ON c.id_servicio = s.id_servicio
       INNER JOIN barberos b ON c.id_barbero = b.id_barbero
       INNER JOIN usuarios u ON b.id_usuario = u.id_usuario
       LEFT JOIN pagos p ON c.id_cita = p.id_cita
       WHERE c.id_cliente = ?
       ORDER BY c.fecha DESC, c.hora_inicio DESC`,
      [req.user.id_usuario]
    );

    return res.json({ citas });
  } catch (error) {
    return next(error);
  }
};

// PATCH /api/citas/:id/cancelar
export const cancelarCita = async (req, res, next) => {
  try {
    const idCliente = req.user.id_usuario;
    const { id } = req.valid.params;

    const [rows] = await pool.query(
      'SELECT estado_cita FROM citas WHERE id_cita = ? AND id_cliente = ?',
      [id, idCliente]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }

    if (['completada', 'cancelada'].includes(rows[0].estado_cita)) {
      return res.status(400).json({ message: 'Esta cita ya no puede cancelarse.' });
    }

    await pool.query("UPDATE citas SET estado_cita = 'cancelada' WHERE id_cita = ?", [id]);

    return res.json({ message: 'Cita cancelada correctamente.' });
  } catch (error) {
    return next(error);
  }
};
