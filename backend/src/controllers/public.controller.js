import pool from '../config/db.js';

/**
 * Agrupa los horarios de todos los barberos activos en el horario del local:
 * por cada día, la apertura más temprana y el cierre más tardío.
 * @returns {Record<number, {apertura: string, cierre: string}>} 0 = domingo ... 6 = sábado
 */
export const agruparHorario = (filas) => {
  const horario = {};
  for (const { dia_semana: dia, hora_apertura: a, hora_cierre: c } of filas) {
    const actual = horario[dia];
    horario[dia] = {
      apertura: !actual || a < actual.apertura ? a : actual.apertura,
      cierre: !actual || c > actual.cierre ? c : actual.cierre
    };
  }
  return horario;
};

// GET /api/public/negocio — datos que se muestran en la portada (sin autenticación)
export const getNegocio = async (_req, res, next) => {
  try {
    const [[servicios], [barberos], [horarios]] = await Promise.all([
      pool.query(
        `SELECT nombre, descripcion, duracion_minutos, precio
         FROM servicios WHERE activo = 1 ORDER BY precio ASC`
      ),
      pool.query(
        `SELECT u.nombre, u.apellidos, b.especialidad, b.biografia, b.foto_url
         FROM barberos b INNER JOIN usuarios u ON u.id_usuario = b.id_usuario
         WHERE b.activo = 1 ORDER BY u.nombre ASC`
      ),
      pool.query(
        `SELECT h.dia_semana, TIME_FORMAT(h.hora_apertura, '%H:%i') AS hora_apertura,
                TIME_FORMAT(h.hora_cierre, '%H:%i') AS hora_cierre
         FROM horarios_barbero h INNER JOIN barberos b ON b.id_barbero = h.id_barbero
         WHERE h.activo = 1 AND b.activo = 1`
      )
    ]);

    // Contenido público que cambia poco: caché de 5 minutos en navegador y CDN
    res.set('Cache-Control', 'public, max-age=300');
    return res.json({ servicios, barberos, horario: agruparHorario(horarios) });
  } catch (error) {
    return next(error);
  }
};
