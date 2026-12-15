import pool from '../config/db.js';
import { env } from '../config/env.js';
import { getStripe, aCentavos } from '../services/stripe.service.js';
import { liberarApartadosVencidos, reservarHorario } from '../services/reservas.service.js';
import {
  procesarCheckoutPagado,
  cancelarCheckoutPendiente,
  sincronizarCuentaBarbero
} from '../services/pagos.service.js';

// POST /api/pagos/checkout — aparta el horario y crea el pago con tarjeta en Stripe
export const crearCheckout = async (req, res, next) => {
  const stripe = getStripe();
  if (!stripe) {
    return res.status(503).json({ message: 'El pago con tarjeta no está disponible. Puedes reservar en efectivo.' });
  }

  const datos = req.valid.body;
  let reserva;
  const connection = await pool.getConnection();
  try {
    // El dinero se envía al barbero elegido: debe tener su cuenta de cobro activa
    const [barberos] = await connection.query(
      `SELECT b.stripe_account_id, b.stripe_cobros_activos, u.nombre, u.apellidos
       FROM barberos b INNER JOIN usuarios u ON u.id_usuario = b.id_usuario
       WHERE b.id_barbero = ? AND b.activo = 1`,
      [datos.id_barbero]
    );
    const barbero = barberos[0];
    if (!barbero) return res.status(404).json({ message: 'El barbero seleccionado no está disponible.' });
    if (!barbero.stripe_account_id || !barbero.stripe_cobros_activos) {
      return res.status(409).json({
        message: `${barbero.nombre} todavía no recibe pagos con tarjeta. Puedes reservar con él pagando en efectivo.`
      });
    }

    await connection.beginTransaction();
    await liberarApartadosVencidos(connection);
    reserva = await reservarHorario(connection, {
      ...datos,
      metodo_pago: 'linea',
      idCliente: req.user.id_usuario
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    connection.release();
    return next(error);
  }
  connection.release();

  try {
    const [[servicio]] = await pool.query('SELECT nombre FROM servicios WHERE id_servicio = ?', [datos.id_servicio]);
    const [[cliente]] = await pool.query('SELECT email FROM usuarios WHERE id_usuario = ?', [req.user.id_usuario]);
    const [[barbero]] = await pool.query(
      `SELECT u.nombre, u.apellidos FROM barberos b INNER JOIN usuarios u ON u.id_usuario = b.id_usuario
       WHERE b.id_barbero = ?`,
      [datos.id_barbero]
    );
    const hora = reserva.slot.hora_inicio.slice(0, 5);
    const panel = `${env.FRONTEND_URL}/cliente/dashboard.html`;

    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        locale: 'es',
        // Solo tarjeta: el cobro se confirma al momento (OXXO o SPEI tardan días)
        payment_method_types: ['card'],
        customer_email: cliente.email,
        client_reference_id: String(reserva.idCita),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'mxn',
              unit_amount: aCentavos(reserva.precio),
              product_data: {
                name: servicio.nombre,
                description: `${datos.fecha} a las ${hora} con ${barbero.nombre} ${barbero.apellidos}`
              }
            }
          }
        ],
        payment_intent_data: {
          transfer_group: `cita_${reserva.idCita}`,
          metadata: { id_cita: String(reserva.idCita), id_barbero: String(datos.id_barbero) }
        },
        metadata: { id_cita: String(reserva.idCita), id_pago: String(reserva.idPago) },
        // Mínimo que permite Stripe; el horario queda apartado mientras tanto
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
        success_url: `${panel}?pago=exito&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${panel}?pago=cancelado&session_id={CHECKOUT_SESSION_ID}`
      },
      { idempotencyKey: `checkout-pago-${reserva.idPago}` }
    );

    await pool.query('UPDATE pagos SET stripe_checkout_id = ? WHERE id_pago = ?', [session.id, reserva.idPago]);
    return res.status(201).json({ url: session.url, id_cita: reserva.idCita });
  } catch (error) {
    // Sin sesión de pago no tiene sentido apartar el horario
    await pool.query(
      `UPDATE citas c INNER JOIN pagos p ON p.id_cita = c.id_cita
       SET c.estado_cita = 'cancelada', p.estado_pago = 'cancelado'
       WHERE c.id_cita = ?`,
      [reserva.idCita]
    );
    return next(error);
  }
};

/** Comprueba que la sesión de pago pertenece al cliente autenticado. */
const sesionDelCliente = async (sessionId, idCliente) => {
  const [rows] = await pool.query(
    `SELECT c.id_cita FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
     WHERE p.stripe_checkout_id = ? AND c.id_cliente = ?`,
    [sessionId, idCliente]
  );
  return rows[0] || null;
};

// GET /api/pagos/checkout/:sessionId — al volver de Stripe: confirma sin esperar al webhook
export const estadoCheckout = async (req, res, next) => {
  try {
    const { sessionId } = req.valid.params;
    if (!(await sesionDelCliente(sessionId, req.user.id_usuario))) {
      return res.status(404).json({ message: 'Pago no encontrado.' });
    }
    if (!getStripe()) return res.status(503).json({ message: 'El pago con tarjeta no está disponible.' });

    const resultado = await procesarCheckoutPagado(sessionId);
    const mensajes = {
      confirmado: 'Pago recibido. Tu cita está confirmada.',
      ya_procesado: 'Pago recibido. Tu cita está confirmada.',
      reembolsado: 'El horario se liberó antes de completar el pago. Te devolvimos el dinero; elige otro horario.',
      sin_pagar: 'El pago no se completó. Tu horario sigue apartado unos minutos por si quieres intentarlo de nuevo.'
    };
    return res.json({ estado: resultado.estado, message: mensajes[resultado.estado] || 'Estamos revisando tu pago.' });
  } catch (error) {
    return next(error);
  }
};

// POST /api/pagos/checkout/:sessionId/cancelar — el cliente volvió sin pagar: libera el horario
export const cancelarCheckout = async (req, res, next) => {
  try {
    const { sessionId } = req.valid.params;
    if (!(await sesionDelCliente(sessionId, req.user.id_usuario))) {
      return res.status(404).json({ message: 'Pago no encontrado.' });
    }
    const stripe = getStripe();
    if (stripe) {
      // Vence la sesión para que ya no se pueda pagar; si ya se pagó, Stripe lo rechaza
      try {
        await stripe.checkout.sessions.expire(sessionId);
      } catch {
        const resultado = await procesarCheckoutPagado(sessionId);
        if (resultado.estado !== 'sin_pagar') {
          return res.json({ message: 'Tu pago sí se completó. La cita quedó confirmada.' });
        }
      }
    }
    await cancelarCheckoutPendiente(sessionId);
    return res.json({ message: 'No se hizo ningún cobro y el horario quedó libre.' });
  } catch (error) {
    return next(error);
  }
};

const yaProcesado = async (idEvento) => {
  const [r] = await pool.query('SELECT 1 FROM stripe_eventos WHERE id_evento = ?', [idEvento]);
  return r.length > 0;
};

/** Verifica la firma con el secreto de la cuenta o el de cuentas conectadas. */
const construirEvento = (stripe, cuerpo, firma) => {
  const secretos = [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_CONNECT_WEBHOOK_SECRET].filter(Boolean);
  for (const secreto of secretos) {
    try {
      return stripe.webhooks.constructEvent(cuerpo, firma, secreto);
    } catch {
      // probar con el siguiente secreto
    }
  }
  return null;
};

// POST /api/pagos/webhook — avisos de Stripe (cuerpo sin procesar para verificar la firma)
export const webhookStripe = async (req, res) => {
  const stripe = getStripe();
  const firma = req.get('stripe-signature');
  if (!stripe || !firma) return res.status(400).send('Webhook no configurado.');

  const evento = construirEvento(stripe, req.body, firma);
  if (!evento) return res.status(400).send('Firma inválida.');

  try {
    if (await yaProcesado(evento.id)) return res.json({ recibido: true, repetido: true });

    const objeto = evento.data.object;
    switch (evento.type) {
      case 'checkout.session.completed':
        await procesarCheckoutPagado(objeto);
        break;
      case 'checkout.session.expired':
        await cancelarCheckoutPendiente(objeto.id);
        break;
      case 'account.updated':
        await sincronizarCuentaBarbero(objeto);
        break;
      default:
        break;
    }

    await pool.query('INSERT IGNORE INTO stripe_eventos (id_evento, tipo) VALUES (?, ?)', [evento.id, evento.type]);
    return res.json({ recibido: true });
  } catch (error) {
    // Un 500 hace que Stripe reintente el aviso más tarde
    console.error(`[webhook] Error procesando ${evento.type} ${evento.id}:`, error?.message);
    return res.status(500).json({ message: 'Error procesando el evento.' });
  }
};
