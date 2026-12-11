import crypto from 'crypto';
import pool from '../config/db.js';

const timeToMinutes = (timeStr) => {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
};

const minutesToTime = (totalMinutes) => {
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  return `${hours}:${minutes}:00`;
};

const minutesToDisplay = (totalMinutes) => {
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
};

const calcularSlotsDisponibles = async (connection, { id_barbero, id_servicio, fecha }) => {
  // Validar formato YYYY-MM-DD y evitar fechas pasadas
  const [year, month, day] = fecha.split('-').map(Number);
  if (!year || !month || !day) {
    return { error: 'Formato de fecha inválido.', status: 400 };
  }

  const fechaSeleccionada = new Date(year, month - 1, day);
  const ahora = new Date();
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

  if (fechaSeleccionada < hoy) {
    return { disponibles: [], mensaje: 'No puedes agendar en fechas pasadas.' };
  }

  // 1. Obtener duración del servicio
  const [servicios] = await connection.query(
    'SELECT duracion_minutos, precio FROM servicios WHERE id_servicio = ? AND activo = 1',
    [id_servicio]
  );

  if (servicios.length === 0) {
    return { error: 'El servicio seleccionado no está disponible.', status: 404 };
  }

  const { duracion_minutos: duracion, precio } = servicios[0];

  // 2. Obtener horario laboral del barbero para ese día (0 = Domingo ... 6 = Sábado)
  const diaSemana = fechaSeleccionada.getDay();
  const [horarios] = await connection.query(
    `SELECT hora_apertura, hora_cierre
     FROM horarios_barbero
     WHERE id_barbero = ? AND dia_semana = ? AND activo = 1`,
    [id_barbero, diaSemana]
  );

  if (horarios.length === 0) {
    return { disponibles: [], mensaje: 'El barbero no labora este día.' };
  }

  const aperturaMin = timeToMinutes(horarios[0].hora_apertura);
  const cierreMin = timeToMinutes(horarios[0].hora_cierre);

  // 3. Obtener citas activas del barbero en esa fecha
  const [citasOcupadas] = await connection.query(
    `SELECT hora_inicio, hora_fin
     FROM citas
     WHERE id_barbero = ? AND fecha = ? AND estado_cita != 'cancelada'`,
    [id_barbero, fecha]
  );

  const rangosOcupados = citasOcupadas.map((cita) => ({
    inicio: timeToMinutes(cita.hora_inicio),
    fin: timeToMinutes(cita.hora_fin)
  }));

  const esHoy = fechaSeleccionada.getTime() === hoy.getTime();
  const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();

  // 4. Generar bloques cada 30 min validando cierre y empalmes
  const disponibles = [];
  const intervalo = 30;

  for (let inicio = aperturaMin; inicio + duracion <= cierreMin; inicio += intervalo) {
    const fin = inicio + duracion;

    if (esHoy && inicio <= minutosActuales) {
      continue;
    }

    const hayEmpalme = rangosOcupados.some(
      (ocupado) => inicio < ocupado.fin && fin > ocupado.inicio
    );

    if (!hayEmpalme) {
      disponibles.push({
        hora_inicio: minutesToTime(inicio),
        hora_fin: minutesToTime(fin),
        etiqueta: `${minutesToDisplay(inicio)} - ${minutesToDisplay(fin)}`
      });
    }
  }

  return {
    disponibles,
    duracion_minutos: duracion,
    precio,
    mensaje: disponibles.length === 0 ? 'No quedan horarios disponibles para este día.' : null
  };
};

// GET /api/citas/catalogo
export const getCatalogo = async (_req, res) => {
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
    console.error('Error en getCatalogo:', error);
    return res.status(500).json({ message: 'Error al cargar barberos y servicios.' });
  }
};

// GET /api/citas/disponibilidad?id_barbero=1&id_servicio=1&fecha=2026-12-14
export const getDisponibilidad = async (req, res) => {
  try {
    const { id_barbero, id_servicio, fecha } = req.query;

    if (!id_barbero || !id_servicio || !fecha) {
      return res.status(400).json({ message: 'Debes indicar barbero, servicio y fecha.' });
    }

    const resultado = await calcularSlotsDisponibles(pool, {
      id_barbero: Number(id_barbero),
      id_servicio: Number(id_servicio),
      fecha
    });

    if (resultado.error) {
      return res.status(resultado.status).json({ message: resultado.error });
    }

    return res.json(resultado);
  } catch (error) {
    console.error('Error en getDisponibilidad:', error);
    return res.status(500).json({ message: 'Error al consultar disponibilidad.' });
  }
};

// POST /api/citas
export const crearCita = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const idCliente = req.user.id_usuario;
    const { id_barbero, id_servicio, fecha, hora_inicio, metodo_pago, notas } = req.body;

    if (!id_barbero || !id_servicio || !fecha || !hora_inicio || !metodo_pago) {
      return res.status(400).json({ message: 'Completa todos los pasos para agendar tu cita.' });
    }

    if (!['efectivo', 'linea'].includes(metodo_pago)) {
      return res.status(400).json({ message: 'Método de pago no válido.' });
    }

    await connection.beginTransaction();

    // Revalidar disponibilidad dentro de la transacción para evitar doble reserva simultánea
    const validacion = await calcularSlotsDisponibles(connection, {
      id_barbero: Number(id_barbero),
      id_servicio: Number(id_servicio),
      fecha
    });

    if (validacion.error) {
      await connection.rollback();
      return res.status(validacion.status).json({ message: validacion.error });
    }

    const slotValido = validacion.disponibles.find((s) => s.hora_inicio === hora_inicio);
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
        Number(id_barbero),
        Number(id_servicio),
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
    await connection.rollback();
    console.error('Error en crearCita:', error);
    return res.status(500).json({ message: 'No se pudo registrar la cita.' });
  } finally {
    connection.release();
  }
};

// GET /api/citas/mis-citas
export const getMisCitas = async (req, res) => {
  try {
    const idCliente = req.user.id_usuario;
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
      [idCliente]
    );

    return res.json({ citas });
  } catch (error) {
    console.error('Error en getMisCitas:', error);
    return res.status(500).json({ message: 'Error al obtener tus citas.' });
  }
};

// PATCH /api/citas/:id/cancelar
export const cancelarCita = async (req, res) => {
  try {
    const idCliente = req.user.id_usuario;
    const { id } = req.params;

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
    console.error('Error en cancelarCita:', error);
    return res.status(500).json({ message: 'Error al cancelar la cita.' });
  }
};
