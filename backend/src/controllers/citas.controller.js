import pool from '../config/db.js';
import { env } from '../config/env.js';
import { ahoraEnNegocio } from '../utils/time.js';
import {
  calcularSlotsDisponibles,
  liberarApartadosVencidos,
  reservarHorario
} from '../services/reservas.service.js';
import { stripeActivo } from '../services/stripe.service.js';
import { reembolsarPagoEnLinea } from '../services/pagos.service.js';

// GET /api/citas/catalogo
export const getCatalogo = async (_req, res, next) => {
  try {
    const [barberos] = await pool.query(
      `SELECT b.id_barbero, b.especialidad, b.biografia, b.foto_url,
              u.nombre, u.apellidos, b.stripe_cobros_activos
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

    // Con tarjeta solo se puede pagar a barberos con su cuenta de cobro activa
    const tarjeta = stripeActivo();
    return res.json({
      barberos: barberos.map(({ stripe_cobros_activos: activos, ...b }) => ({
        ...b,
        acepta_tarjeta: tarjeta && Boolean(activos)
      })),
      servicios
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/citas/disponibilidad?id_barbero=1&id_servicio=1&fecha=2026-12-14
export const getDisponibilidad = async (req, res, next) => {
  try {
    await liberarApartadosVencidos(pool);
    const resultado = await calcularSlotsDisponibles(pool, req.valid.query);

    if (resultado.error) {
      return res.status(resultado.status).json({ message: resultado.error });
    }

    return res.json(resultado);
  } catch (error) {
    return next(error);
  }
};

// POST /api/citas — solo efectivo. El pago con tarjeta va por POST /api/pagos/checkout.
export const crearCita = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await liberarApartadosVencidos(connection);
    const { idCita } = await reservarHorario(connection, {
      ...req.valid.body,
      metodo_pago: 'efectivo',
      idCliente: req.user.id_usuario
    });
    await connection.commit();

    return res.status(201).json({
      message: 'Cita agendada. Pagas en efectivo en la barbería al terminar tu servicio.',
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
    const { id } = req.valid.params;

    const [rows] = await pool.query(
      `SELECT c.estado_cita, c.metodo_pago, c.fecha, c.hora_inicio, p.estado_pago
       FROM citas c LEFT JOIN pagos p ON p.id_cita = c.id_cita
       WHERE c.id_cita = ? AND c.id_cliente = ?`,
      [id, req.user.id_usuario]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }
    const cita = rows[0];

    if (!['pendiente', 'confirmada'].includes(cita.estado_cita)) {
      return res.status(400).json({ message: 'Esta cita ya no puede cancelarse.' });
    }

    // Cita pagada con tarjeta: se reembolsa solo si se cancela con la anticipación mínima
    if (cita.metodo_pago === 'linea' && cita.estado_pago === 'completado') {
      if (!puedeReembolsar(cita.fecha, cita.hora_inicio)) {
        return res.status(409).json({
          message: `Las citas pagadas con tarjeta se cancelan con al menos ${env.HORAS_CANCELACION_REEMBOLSO} horas de anticipación. Escríbenos por WhatsApp para ayudarte.`
        });
      }
      await reembolsarPagoEnLinea(id);
      return res.json({ message: 'Cita cancelada. El reembolso llegará a tu tarjeta en 5 a 10 días hábiles.' });
    }

    await pool.query(
      `UPDATE citas c LEFT JOIN pagos p ON p.id_cita = c.id_cita
       SET c.estado_cita = 'cancelada', p.estado_pago = 'cancelado'
       WHERE c.id_cita = ?`,
      [id]
    );

    return res.json({ message: 'Cita cancelada correctamente.' });
  } catch (error) {
    return next(error);
  }
};

/** ¿Faltan al menos HORAS_CANCELACION_REEMBOLSO horas para la cita (en hora del negocio)? */
export const puedeReembolsar = (fecha, horaInicio, ahora = ahoraEnNegocio()) => {
  const [h, m] = String(horaInicio).split(':').map(Number);
  const dias = (Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${ahora.fecha}T00:00:00Z`)) / 86_400_000;
  const minutosHastaCita = dias * 1440 + h * 60 + m - ahora.minutos;
  return minutosHastaCita >= env.HORAS_CANCELACION_REEMBOLSO * 60;
};
