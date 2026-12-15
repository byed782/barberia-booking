import { API_BASE_URL, escapeHTML } from './config.js';
import { track } from './consent.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const hora = (t) => String(t).slice(0, 5);
const precio = (n) => `$${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 })}`;

// Si ya hay sesión, la acción lleva directo al panel en vez del login
const sesion = (() => {
  try {
    return JSON.parse(localStorage.getItem('barberia_user') || 'null');
  } catch {
    return null;
  }
})();
if (sesion && localStorage.getItem('barberia_token')) {
  const destino = sesion.rol === 'cliente' ? '/cliente/dashboard.html' : '/barbero/dashboard.html';
  document.querySelectorAll('[data-cta]').forEach((a) => (a.href = destino));
  const enlace = document.querySelector('[data-enlace-sesion]');
  if (enlace) {
    enlace.textContent = 'Mi cuenta';
    enlace.href = destino;
  }
}

document.querySelectorAll('[data-anio]').forEach((el) => (el.textContent = new Date().getFullYear()));

// Analítica: clic en la acción principal y en WhatsApp
document.addEventListener('click', (e) => {
  const cta = e.target.closest('[data-cta]');
  if (cta) track('clic_reservar', { ubicacion: cta.dataset.cta });
  if (e.target.closest('[data-whatsapp]')) track('clic_whatsapp');
});

// Horario: resaltar el día de hoy y decir si está abierto ahora
const pintarEstadoHoy = (horario) => {
  const ahora = new Date();
  const dia = ahora.getDay();
  document.querySelectorAll('#tablaHorario tr').forEach((tr) => {
    tr.classList.toggle('hoy', Number(tr.dataset.dia) === dia);
  });
  const hoy = horario?.[dia];
  const estado = document.getElementById('estadoHoy');
  if (!estado) return;
  if (!hoy) {
    estado.textContent = `Hoy ${DIAS[dia].toLowerCase()} está cerrado. Puedes reservar para otro día.`;
    return;
  }
  const minutos = ahora.getHours() * 60 + ahora.getMinutes();
  const [ah, am] = hoy.apertura.split(':').map(Number);
  const [ch, cm] = hoy.cierre.split(':').map(Number);
  if (minutos >= ah * 60 + am && minutos < ch * 60 + cm) {
    estado.innerHTML = `<strong>Abierto ahora</strong>, hoy hasta las ${escapeHTML(hora(hoy.cierre))}`;
  } else {
    estado.textContent = `Hoy ${DIAS[dia].toLowerCase()} de ${hora(hoy.apertura)} a ${hora(hoy.cierre)}`;
  }
};

// Mismo horario que aparece en el HTML (lunes a sábado, 10:00 a 20:00)
const horarioEstatico = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((d) => [d, { apertura: '10:00', cierre: '20:00' }])
);
pintarEstadoHoy(horarioEstatico);

// Datos en vivo desde la API pública: si falla, se queda el contenido estático del HTML
const actualizarDesdeApi = async () => {
  try {
    const controlador = new AbortController();
    setTimeout(() => controlador.abort(), 4000);
    const res = await fetch(`${API_BASE_URL}/public/negocio`, { signal: controlador.signal });
    if (!res.ok) return;
    const { servicios, barberos, horario } = await res.json();

    if (servicios?.length) {
      document.getElementById('listaServicios').innerHTML = servicios
        .map(
          (s) => `<li>
            <div class="precio-fila"><h3>${escapeHTML(s.nombre)}</h3><span class="puntos" aria-hidden="true"></span><span class="monto">${precio(s.precio)}</span></div>
            <p class="precio-detalle">${escapeHTML(s.descripcion || '')} ${Number(s.duracion_minutos)} min.</p>
          </li>`
        )
        .join('');
    }

    if (barberos?.length) {
      document.getElementById('listaBarberos').innerHTML = barberos
        .map((b) => {
          const nombre = `${b.nombre} ${b.apellidos}`;
          const iniciales = `${b.nombre[0] || ''}${b.apellidos[0] || ''}`;
          const foto = b.foto_url
            ? `<img class="barbero-foto" src="${escapeHTML(b.foto_url)}" width="72" height="72" loading="lazy" decoding="async" alt="Foto de ${escapeHTML(nombre)}, barbero" />`
            : `<span class="barbero-foto" aria-hidden="true">${escapeHTML(iniciales)}</span>`;
          return `<li class="barbero">${foto}<div>
            <h3>${escapeHTML(nombre)}</h3>
            <p class="especialidad">${escapeHTML(b.especialidad || '')}</p>
            <p class="bio">${escapeHTML(b.biografia || '')}</p>
          </div></li>`;
        })
        .join('');
    }

    if (horario) {
      document.querySelectorAll('#tablaHorario tr').forEach((tr) => {
        const h = horario[tr.dataset.dia];
        tr.querySelector('td').textContent = h ? `${hora(h.apertura)} – ${hora(h.cierre)}` : 'Cerrado';
      });
      pintarEstadoHoy(horario);
    }
  } catch {
    // Sin conexión con la API: se mantiene la versión estática
  }
};

actualizarDesdeApi();
