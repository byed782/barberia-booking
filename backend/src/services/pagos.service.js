import pool from '../config/db.js';
import { env } from '../config/env.js';
import { getStripe, aCentavos, aPesos } from './stripe.service.js';
import { HttpError } from '../middlewares/error.middleware.js';

/**
 * Reparto de un pago (todo en centavos enteros).
 * El barbero recibe el monto menos la comisión de Stripe y menos la comisión del local (si la hay).
 */
export const calcularReparto = ({ montoCentavos, comisionPasarelaCentavos = 0, pctLocal = 0 }) => {
  const comisionLocal = Math.round((montoCentavos * pctLocal) / 100);
  const montoBarbero = Math.max(0, montoCentavos - comisionPasarelaCentavos - comisionLocal);
  return { comisionLocal, montoBarbero };
};

const requiereStripe = () => {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(503, 'El pago con tarjeta no está disponible en este momento.');
  return stripe;
};

/**
 * Envía al barbero su parte de un pago con tarjeta ya cobrado.
 * Idempotente: la clave de idempotencia evita transferir dos veces el mismo pago.
 */
export const enviarTransferencia = async (idPago) => {
  const stripe = requiereStripe();
  const [rows] = await pool.query(
    `SELECT p.id_pago, p.id_cita, p.monto_barbero, p.estado_transferencia, p.referencia_pasarela,
            b.stripe_account_id, b.id_barbero
     FROM pagos p
     INNER JOIN citas c ON c.id_cita = p.id_cita
     INNER JOIN barberos b ON b.id_barbero = c.id_barbero
     WHERE p.id_pago = ? AND p.estado_pago = 'completado'`,
    [idPago]
  );
  const pago = rows[0];
  if (!pago || !['pendiente', 'fallida'].includes(pago.estado_transferencia)) return;

  const monto = aCentavos(pago.monto_barbero);
  if (monto <= 0 || !pago.stripe_account_id) {
    await pool.query("UPDATE pagos SET estado_transferencia = 'fallida' WHERE id_pago = ?", [idPago]);
    console.error(`[pagos] Pago ${idPago}: el barbero no tiene cuenta de cobro; transferencia pendiente.`);
    return;
  }

  try {
    const pi = await stripe.paymentIntents.retrieve(pago.referencia_pasarela);
    const transfer = await stripe.transfers.create(
      {
        amount: monto,
        currency: 'mxn',
        destination: pago.stripe_account_id,
        // Liga la transferencia al cobro: se puede enviar aunque el dinero aún no esté disponible
        source_transaction: typeof pi.latest_charge === 'string' ? pi.latest_charge : pi.latest_charge?.id,
        transfer_group: `cita_${pago.id_cita}`,
        metadata: { id_cita: String(pago.id_cita), id_pago: String(idPago), id_barbero: String(pago.id_barbero) }
      },
      { idempotencyKey: `transferencia-pago-${idPago}` }
    );
    await pool.query(
      "UPDATE pagos SET stripe_transfer_id = ?, estado_transferencia = 'enviada' WHERE id_pago = ?",
      [transfer.id, idPago]
    );
  } catch (error) {
    await pool.query("UPDATE pagos SET estado_transferencia = 'fallida' WHERE id_pago = ?", [idPago]);
    console.error(`[pagos] Falló la transferencia del pago ${idPago}:`, error?.message);
  }
};

/**
 * Registra un Checkout pagado: confirma la cita, guarda la comisión real de Stripe
 * y transfiere al barbero. Se llama desde el webhook y al volver de Stripe (lo que llegue primero).
 * Idempotente: si el pago ya se procesó, no hace nada.
 */
export const procesarCheckoutPagado = async (sessionOrId) => {
  const stripe = requiereStripe();
  const session =
    typeof sessionOrId === 'string' ? await stripe.checkout.sessions.retrieve(sessionOrId) : sessionOrId;

  if (session.payment_status !== 'paid') return { estado: 'sin_pagar' };

  const pi = await stripe.paymentIntents.retrieve(session.payment_intent, {
    expand: ['latest_charge.balance_transaction']
  });
  const comisionStripe = pi.latest_charge?.balance_transaction?.fee ?? 0;

  const connection = await pool.getConnection();
  let idPago;
  let reembolsar = false;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT p.id_pago, p.monto, p.estado_pago, c.id_cita, c.estado_cita
       FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
       WHERE p.stripe_checkout_id = ? FOR UPDATE`,
      [session.id]
    );
    const pago = rows[0];
    if (!pago) {
      await connection.rollback();
      console.error(`[pagos] Checkout ${session.id} sin pago asociado.`);
      return { estado: 'desconocido' };
    }
    if (pago.estado_pago === 'completado' || pago.estado_pago === 'reembolsado') {
      await connection.rollback();
      return { estado: 'ya_procesado', id_cita: pago.id_cita };
    }

    const montoCentavos = aCentavos(pago.monto);
    const { comisionLocal, montoBarbero } = calcularReparto({
      montoCentavos,
      comisionPasarelaCentavos: comisionStripe,
      pctLocal: env.COMISION_LOCAL_PCT
    });

    await connection.query(
      `UPDATE pagos
       SET estado_pago = 'completado', fecha_pago = UTC_TIMESTAMP(), referencia_pasarela = ?,
           comision_pasarela = ?, comision_local = ?, monto_barbero = ?, estado_transferencia = 'pendiente'
       WHERE id_pago = ?`,
      [pi.id, aPesos(comisionStripe), aPesos(comisionLocal), aPesos(montoBarbero), pago.id_pago]
    );

    // Si el horario se liberó mientras el cliente pagaba, se le devuelve el dinero
    reembolsar = pago.estado_cita === 'cancelada';
    if (!reembolsar) {
      await connection.query("UPDATE citas SET estado_cita = 'confirmada' WHERE id_cita = ?", [pago.id_cita]);
    }
    await connection.commit();
    idPago = pago.id_pago;

    if (reembolsar) {
      await reembolsarPagoEnLinea(pago.id_cita, { sinTransferencia: true });
      return { estado: 'reembolsado', id_cita: pago.id_cita };
    }
    await enviarTransferencia(idPago);
    return { estado: 'confirmado', id_cita: pago.id_cita };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
};

/** El cliente no pagó a tiempo o abandonó el pago: se libera el horario. */
export const cancelarCheckoutPendiente = async (sessionId) => {
  const [r] = await pool.query(
    `UPDATE pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
     SET p.estado_pago = 'cancelado', p.estado_transferencia = 'no_aplica', c.estado_cita = 'cancelada'
     WHERE p.stripe_checkout_id = ? AND p.estado_pago = 'pendiente'`,
    [sessionId]
  );
  return r.affectedRows > 0;
};

/**
 * Cancela una cita pagada con tarjeta: recupera la transferencia del barbero y reembolsa al cliente.
 * La comisión de Stripe del cobro original no se devuelve: la absorbe el local.
 */
export const reembolsarPagoEnLinea = async (idCita, { sinTransferencia = false } = {}) => {
  const stripe = requiereStripe();
  const [rows] = await pool.query(
    `SELECT id_pago, referencia_pasarela, stripe_transfer_id, estado_transferencia, estado_pago
     FROM pagos WHERE id_cita = ? AND metodo = 'linea'`,
    [idCita]
  );
  const pago = rows[0];
  if (!pago || pago.estado_pago !== 'completado') {
    throw new HttpError(409, 'Esta cita no tiene un pago con tarjeta para reembolsar.');
  }

  if (!sinTransferencia && pago.stripe_transfer_id && pago.estado_transferencia === 'enviada') {
    await stripe.transfers.createReversal(pago.stripe_transfer_id, {}, {
      idempotencyKey: `reversa-pago-${pago.id_pago}`
    });
  }
  await stripe.refunds.create(
    { payment_intent: pago.referencia_pasarela, metadata: { id_cita: String(idCita) } },
    { idempotencyKey: `reembolso-pago-${pago.id_pago}` }
  );

  await pool.query(
    `UPDATE pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
     SET p.estado_pago = 'reembolsado', p.monto_barbero = 0,
         p.estado_transferencia = IF(p.stripe_transfer_id IS NULL, 'no_aplica', 'revertida'),
         c.estado_cita = 'cancelada'
     WHERE p.id_pago = ?`,
    [pago.id_pago]
  );
};

/** Copia en la base el estado de la cuenta de cobro de Stripe de un barbero. */
export const sincronizarCuentaBarbero = async (cuenta) => {
  const activos = cuenta.capabilities?.transfers === 'active' && cuenta.payouts_enabled === true;
  await pool.query(
    `UPDATE barberos
     SET stripe_datos_enviados = ?, stripe_cobros_activos = ?, stripe_actualizado_en = UTC_TIMESTAMP()
     WHERE stripe_account_id = ?`,
    [cuenta.details_submitted ? 1 : 0, activos ? 1 : 0, cuenta.id]
  );
  return { datosEnviados: Boolean(cuenta.details_submitted), cobrosActivos: activos };
};
