import pool from '../config/db.js';
import { env } from '../config/env.js';
import { ahoraEnNegocio, rangoPeriodo } from '../utils/time.js';
import { getStripe, aCentavos, aPesos } from '../services/stripe.service.js';
import { calcularReparto, sincronizarCuentaBarbero } from '../services/pagos.service.js';

const num = (v) => Number(v || 0);

/** Carga el perfil de barbero del usuario autenticado (el id no se toma del token, sino de la base). */
export const cargarBarbero = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT b.id_barbero, b.stripe_account_id, b.stripe_datos_enviados, b.stripe_cobros_activos,
              u.nombre, u.apellidos, u.email
       FROM barberos b INNER JOIN usuarios u ON u.id_usuario = b.id_usuario
       WHERE b.id_usuario = ? AND b.activo = 1`,
      [req.user.id_usuario]
    );
    if (rows.length === 0) return res.status(403).json({ message: 'Tu perfil de barbero no está activo.' });
    req.barbero = rows[0];
    return next();
  } catch (error) {
    return next(error);
  }
};

// GET /api/barbero/agenda?fecha=YYYY-MM-DD — citas del barbero en un día
export const getAgenda = async (req, res, next) => {
  try {
    const { fecha } = req.valid.query;
    const [citas] = await pool.query(
      `SELECT c.id_cita, c.fecha, TIME_FORMAT(c.hora_inicio, '%H:%i') AS hora_inicio,
              TIME_FORMAT(c.hora_fin, '%H:%i') AS hora_fin, c.estado_cita, c.metodo_pago, c.notas,
              s.nombre AS servicio, s.duracion_minutos,
              u.nombre AS cliente_nombre, u.apellidos AS cliente_apellidos, u.telefono AS cliente_telefono,
              p.monto, p.estado_pago, p.monto_barbero
       FROM citas c
       INNER JOIN servicios s ON s.id_servicio = c.id_servicio
       INNER JOIN usuarios u ON u.id_usuario = c.id_cliente
       LEFT JOIN pagos p ON p.id_cita = c.id_cita
       WHERE c.id_barbero = ? AND c.fecha = ?
         -- Un pago con tarjeta sin terminar no es una cita todavía
         AND NOT (c.metodo_pago = 'linea' AND c.estado_cita = 'pendiente')
       ORDER BY c.hora_inicio ASC`,
      [req.barbero.id_barbero, fecha]
    );
    return res.json({ fecha, hoy: ahoraEnNegocio().fecha, citas });
  } catch (error) {
    return next(error);
  }
};

// PATCH /api/barbero/citas/:id — marcar como completada (y cobrada en efectivo) o "no asistió"
export const actualizarCita = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.valid.params;
    const { accion } = req.valid.body;

    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT c.id_cita, c.fecha, c.estado_cita, c.metodo_pago, p.id_pago, p.monto, p.estado_pago
       FROM citas c LEFT JOIN pagos p ON p.id_cita = c.id_cita
       WHERE c.id_cita = ? AND c.id_barbero = ? FOR UPDATE`,
      [id, req.barbero.id_barbero]
    );
    const cita = rows[0];
    if (!cita) {
      await connection.rollback();
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }
    if (!['pendiente', 'confirmada'].includes(cita.estado_cita)) {
      await connection.rollback();
      return res.status(409).json({ message: 'Esta cita ya fue cerrada.' });
    }
    if (cita.fecha > ahoraEnNegocio().fecha) {
      await connection.rollback();
      return res.status(409).json({ message: 'Solo puedes cerrar citas de hoy o de días anteriores.' });
    }

    if (accion === 'no_asistio') {
      await connection.query("UPDATE citas SET estado_cita = 'no_asistio' WHERE id_cita = ?", [id]);
      if (cita.metodo_pago === 'efectivo') {
        await connection.query("UPDATE pagos SET estado_pago = 'cancelado' WHERE id_pago = ?", [cita.id_pago]);
      }
      await connection.commit();
      return res.json({ message: 'Cita marcada como "no asistió".' });
    }

    if (cita.metodo_pago === 'linea' && cita.estado_pago !== 'completado') {
      await connection.rollback();
      return res.status(409).json({ message: 'El pago con tarjeta de esta cita no se completó.' });
    }

    if (cita.metodo_pago === 'efectivo') {
      // En efectivo no hay comisión de pasarela; solo la del local (si está configurada)
      const { comisionLocal, montoBarbero } = calcularReparto({
        montoCentavos: aCentavos(cita.monto),
        pctLocal: env.COMISION_LOCAL_PCT
      });
      await connection.query(
        `UPDATE pagos SET estado_pago = 'completado', fecha_pago = UTC_TIMESTAMP(),
                comision_pasarela = 0, comision_local = ?, monto_barbero = ?
         WHERE id_pago = ?`,
        [aPesos(comisionLocal), aPesos(montoBarbero), cita.id_pago]
      );
    }
    await connection.query("UPDATE citas SET estado_cita = 'completada' WHERE id_cita = ?", [id]);
    await connection.commit();

    return res.json({
      message:
        cita.metodo_pago === 'efectivo'
          ? 'Cita completada y cobro en efectivo registrado.'
          : 'Cita completada. Ya estaba pagada con tarjeta.'
    });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    connection.release();
  }
};

// GET /api/barbero/ganancias?periodo=semana|mes&fecha=YYYY-MM-DD
export const getGanancias = async (req, res, next) => {
  try {
    const { periodo, fecha } = req.valid.query;
    const { desde, hasta } = rangoPeriodo(fecha, periodo);
    const params = [req.barbero.id_barbero, desde, hasta];

    const [totales] = await pool.query(
      `SELECT p.metodo, COUNT(*) AS servicios, SUM(p.monto) AS bruto,
              SUM(p.comision_pasarela) AS comision_pasarela, SUM(p.comision_local) AS comision_local,
              SUM(p.monto_barbero) AS neto
       FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
       WHERE c.id_barbero = ? AND c.fecha BETWEEN ? AND ? AND p.estado_pago = 'completado'
       GROUP BY p.metodo`,
      params
    );
    const [porDia] = await pool.query(
      `SELECT c.fecha, p.metodo, SUM(p.monto_barbero) AS neto
       FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
       WHERE c.id_barbero = ? AND c.fecha BETWEEN ? AND ? AND p.estado_pago = 'completado'
       GROUP BY c.fecha, p.metodo ORDER BY c.fecha`,
      params
    );
    const [[porCobrar]] = await pool.query(
      `SELECT COUNT(*) AS citas, COALESCE(SUM(p.monto), 0) AS monto
       FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
       WHERE c.id_barbero = ? AND c.fecha BETWEEN ? AND ? AND p.metodo = 'efectivo'
         AND p.estado_pago = 'pendiente' AND c.estado_cita IN ('pendiente', 'confirmada')`,
      params
    );
    const [[transferencias]] = await pool.query(
      `SELECT COUNT(*) AS fallidas
       FROM pagos p INNER JOIN citas c ON c.id_cita = p.id_cita
       WHERE c.id_barbero = ? AND p.estado_transferencia = 'fallida'`,
      [req.barbero.id_barbero]
    );

    const vacio = { servicios: 0, bruto: 0, comision_pasarela: 0, comision_local: 0, neto: 0 };
    const resumen = { efectivo: { ...vacio }, tarjeta: { ...vacio } };
    for (const t of totales) {
      resumen[t.metodo === 'linea' ? 'tarjeta' : 'efectivo'] = {
        servicios: num(t.servicios),
        bruto: num(t.bruto),
        comision_pasarela: num(t.comision_pasarela),
        comision_local: num(t.comision_local),
        neto: num(t.neto)
      };
    }

    const dias = {};
    for (const d of porDia) {
      dias[d.fecha] ??= { fecha: d.fecha, efectivo: 0, tarjeta: 0 };
      dias[d.fecha][d.metodo === 'linea' ? 'tarjeta' : 'efectivo'] = num(d.neto);
    }

    return res.json({
      periodo,
      desde,
      hasta,
      comision_local_pct: env.COMISION_LOCAL_PCT,
      efectivo: resumen.efectivo,
      tarjeta: resumen.tarjeta,
      total: aPesos(aCentavos(resumen.efectivo.neto) + aCentavos(resumen.tarjeta.neto)),
      por_dia: Object.values(dias),
      por_cobrar_efectivo: { citas: num(porCobrar.citas), monto: num(porCobrar.monto) },
      transferencias_fallidas: num(transferencias.fallidas)
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/barbero/cobros — estado de la cuenta donde el barbero recibe los pagos con tarjeta
export const getEstadoCobros = async (req, res, next) => {
  try {
    const stripe = getStripe();
    if (!stripe) return res.json({ disponible: false, cuenta: false, datosEnviados: false, cobrosActivos: false });

    const { stripe_account_id: cuentaId } = req.barbero;
    if (!cuentaId) return res.json({ disponible: true, cuenta: false, datosEnviados: false, cobrosActivos: false });

    const cuenta = await stripe.accounts.retrieve(cuentaId);
    const estado = await sincronizarCuentaBarbero(cuenta);
    return res.json({
      disponible: true,
      cuenta: true,
      ...estado,
      pendientes: cuenta.requirements?.currently_due?.length || 0,
      // Últimos 4 dígitos de la CLABE registrada, para que el barbero la reconozca
      clabe: cuenta.external_accounts?.data?.[0]?.last4 || null
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/barbero/cobros/alta — crea la cuenta (si no existe) y devuelve el enlace al alta de Stripe
export const crearEnlaceAlta = async (req, res, next) => {
  try {
    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ message: 'Los pagos con tarjeta aún no están configurados en el sistema.' });

    const b = req.barbero;
    let cuentaId = b.stripe_account_id;
    if (!cuentaId) {
      const cuenta = await stripe.accounts.create(
        {
          country: 'MX',
          email: b.email,
          business_type: 'individual',
          // Panel Express de Stripe; la barbería cubre comisiones y riesgos de la plataforma
          controller: {
            stripe_dashboard: { type: 'express' },
            fees: { payer: 'application' },
            losses: { payments: 'application' }
          },
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
          business_profile: { mcc: '7230', product_description: 'Servicios de barbería' },
          individual: { first_name: b.nombre, last_name: b.apellidos, email: b.email },
          metadata: { id_barbero: String(b.id_barbero) }
        },
        { idempotencyKey: `cuenta-barbero-${b.id_barbero}` }
      );
      cuentaId = cuenta.id;
      await pool.query('UPDATE barberos SET stripe_account_id = ? WHERE id_barbero = ?', [cuentaId, b.id_barbero]);
    }

    const panel = `${env.FRONTEND_URL}/barbero/dashboard.html`;
    const enlace = await stripe.accountLinks.create({
      account: cuentaId,
      type: 'account_onboarding',
      refresh_url: `${panel}?cobros=reintentar`,
      return_url: `${panel}?cobros=volver`
    });
    return res.json({ url: enlace.url });
  } catch (error) {
    return next(error);
  }
};

// POST /api/barbero/cobros/panel — enlace al panel de Stripe (depósitos y cambio de CLABE)
export const crearEnlacePanelStripe = async (req, res, next) => {
  try {
    const stripe = getStripe();
    if (!stripe || !req.barbero.stripe_account_id || !req.barbero.stripe_datos_enviados) {
      return res.status(409).json({ message: 'Primero completa el alta de tu cuenta de cobro.' });
    }
    const enlace = await stripe.accounts.createLoginLink(req.barbero.stripe_account_id);
    return res.json({ url: enlace.url });
  } catch (error) {
    return next(error);
  }
};
