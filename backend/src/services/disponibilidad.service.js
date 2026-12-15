// Lógica pura de disponibilidad (sin base de datos ni reloj): fácil de probar.

export const timeToMinutes = (timeStr) => {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
};

const pad = (n) => String(n).padStart(2, '0');

export const minutesToTime = (total) => `${pad(Math.floor(total / 60))}:${pad(total % 60)}:00`;

export const minutesToDisplay = (total) => `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;

/**
 * Genera los bloques disponibles de un día.
 * @param {object} p
 * @param {number} p.duracion        Duración del servicio en minutos
 * @param {number} p.aperturaMin     Apertura en minutos desde medianoche
 * @param {number} p.cierreMin       Cierre en minutos desde medianoche
 * @param {{inicio:number, fin:number}[]} p.ocupados  Rangos ya reservados
 * @param {boolean} p.esHoy          Si la fecha consultada es hoy (en la zona del negocio)
 * @param {number} p.minutosActuales Minutos transcurridos hoy (solo importa si esHoy)
 * @param {number} [p.intervalo=30]  Separación entre inicios posibles
 */
export const generarSlots = ({
  duracion,
  aperturaMin,
  cierreMin,
  ocupados,
  esHoy,
  minutosActuales,
  intervalo = 30
}) => {
  const slots = [];

  for (let inicio = aperturaMin; inicio + duracion <= cierreMin; inicio += intervalo) {
    const fin = inicio + duracion;

    if (esHoy && inicio <= minutosActuales) continue;

    const hayEmpalme = ocupados.some((o) => inicio < o.fin && fin > o.inicio);
    if (hayEmpalme) continue;

    slots.push({
      hora_inicio: minutesToTime(inicio),
      hora_fin: minutesToTime(fin),
      etiqueta: `${minutesToDisplay(inicio)} - ${minutesToDisplay(fin)}`
    });
  }

  return slots;
};
