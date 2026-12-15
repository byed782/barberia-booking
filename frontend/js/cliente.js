import { API_BASE_URL, escapeHTML } from './config.js';
import { protegerRuta } from './guard.js';
import { track } from './consent.js';

// Verifica el token y rol real en MySQL antes de mostrar la interfaz
const user = await protegerRuta(['cliente']);
if (!user) throw new Error('Acceso denegado');

const token = localStorage.getItem('barberia_token');
document.getElementById('userName').textContent = user.nombre;

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('barberia_token');
  localStorage.removeItem('barberia_user');
  window.location.href = '../login.html';
});

const authHeaders = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`
};

// Estado de la reserva actual
const state = {
  barberos: [],
  servicios: [],
  barbero: null,
  servicio: null,
  fecha: '',
  slot: null,
  metodo_pago: 'efectivo'
};

const alertBox = document.getElementById('bookingAlert');
const showAlert = (msg, type = 'error') => {
  alertBox.textContent = msg;
  alertBox.className = `alert show alert-${type}`;
  alertBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
const clearAlert = () => {
  alertBox.textContent = '';
  alertBox.className = 'alert';
};

// Navegación entre pestañas (Agendar / Mis Citas)
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.target).classList.add('active');

    if (btn.dataset.target === 'tabMisCitas') {
      cargarMisCitas();
    }
  });
});

// Configurar fecha mínima = hoy en hora local
const dateInput = document.getElementById('fechaInput');
const hoyLocal = new Date();
const yyyy = hoyLocal.getFullYear();
const mm = String(hoyLocal.getMonth() + 1).padStart(2, '0');
const dd = String(hoyLocal.getDate()).padStart(2, '0');
dateInput.min = `${yyyy}-${mm}-${dd}`;

// Actualizar tarjeta de resumen en tiempo real
const actualizarResumen = () => {
  document.getElementById('sumBarbero').textContent = state.barbero
    ? `${state.barbero.nombre} ${state.barbero.apellidos}`
    : 'Sin seleccionar';

  document.getElementById('sumServicio').textContent = state.servicio
    ? `${state.servicio.nombre} (${state.servicio.duracion_minutos} min)`
    : 'Sin seleccionar';

  document.getElementById('sumFecha').textContent = state.fecha || 'Sin seleccionar';
  document.getElementById('sumHora').textContent = state.slot ? state.slot.etiqueta : 'Sin seleccionar';
  document.getElementById('sumPago').textContent =
    state.metodo_pago === 'linea' ? 'Tarjeta (pago en línea)' : 'Efectivo en barbería';

  document.getElementById('sumTotal').textContent = state.servicio
    ? `$${Number(state.servicio.precio).toFixed(2)} MXN`
    : '$0.00 MXN';

  const listo = Boolean(state.barbero && state.servicio && state.fecha && state.slot);
  const boton = document.getElementById('confirmBookingBtn');
  boton.disabled = !listo;
  if (!boton.textContent.includes('...')) {
    boton.textContent = state.metodo_pago === 'linea' ? 'Ir a pagar' : 'Confirmar cita';
  }
};

// 1. Cargar Barberos y Servicios desde la API
const cargarCatalogo = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/citas/catalogo`, { headers: authHeaders });
    const data = await res.json();

    if (!res.ok) {
      showAlert(data.message || 'No se pudo cargar el catálogo.');
      return;
    }

    state.barberos = data.barberos;
    state.servicios = data.servicios;

    renderBarberos();
    renderServicios();
  } catch {
    showAlert('Error de conexión con el servidor.');
  }
};

const renderBarberos = () => {
  const container = document.getElementById('barberosGrid');
  if (!state.barberos.length) {
    container.innerHTML = '<p class="empty-hint">No hay barberos activos disponibles en este momento.</p>';
    return;
  }

  container.innerHTML = state.barberos
    .map((b) => {
      const iniciales = escapeHTML(`${b.nombre[0]}${b.apellidos[0]}`.toUpperCase());
      const isSelected = state.barbero?.id_barbero === b.id_barbero;
      return `
        <button type="button" class="option-card ${isSelected ? 'selected' : ''}" data-barbero-id="${b.id_barbero}">
          <div class="barber-top">
            <div class="barber-avatar">${iniciales}</div>
            <div>
              <div class="option-title">${escapeHTML(b.nombre)} ${escapeHTML(b.apellidos)}</div>
              <div class="option-subtitle">${escapeHTML(b.especialidad || 'Barbero profesional')}</div>
            </div>
          </div>
          <div class="option-subtitle">${escapeHTML(b.biografia || '')}</div>
          <div class="pay-tag">${b.acepta_tarjeta ? 'Efectivo o tarjeta' : 'Solo efectivo por ahora'}</div>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-barbero-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = Number(card.dataset.barberoId);
      state.barbero = state.barberos.find((b) => b.id_barbero === id);
      state.slot = null;
      ajustarMetodosPago();
      renderBarberos();
      consultarDisponibilidad();
      actualizarResumen();
    });
  });
};

const renderServicios = () => {
  const container = document.getElementById('serviciosGrid');
  if (!state.servicios.length) {
    container.innerHTML = '<p class="empty-hint">No hay servicios activos disponibles en este momento.</p>';
    return;
  }

  container.innerHTML = state.servicios
    .map((s) => {
      const isSelected = state.servicio?.id_servicio === s.id_servicio;
      return `
        <button type="button" class="option-card ${isSelected ? 'selected' : ''}" data-servicio-id="${s.id_servicio}">
          <div class="option-title">${escapeHTML(s.nombre)}</div>
          <div class="option-subtitle">${escapeHTML(s.descripcion || '')}</div>
          <div class="service-meta">
            <span>${Number(s.duracion_minutos)} min</span>
            <span class="service-price">$${Number(s.precio).toFixed(2)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-servicio-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = Number(card.dataset.servicioId);
      state.servicio = state.servicios.find((s) => s.id_servicio === id);
      state.slot = null;
      renderServicios();
      consultarDisponibilidad();
      actualizarResumen();
    });
  });
};

// 2. Consultar horarios disponibles dinámicamente
dateInput.addEventListener('change', (e) => {
  state.fecha = e.target.value;
  state.slot = null;
  consultarDisponibilidad();
  actualizarResumen();
});

const consultarDisponibilidad = async () => {
  const slotsContainer = document.getElementById('slotsContainer');

  if (!state.barbero || !state.servicio || !state.fecha) {
    slotsContainer.innerHTML =
      '<p class="empty-hint">Selecciona barbero, servicio y fecha para ver los horarios disponibles.</p>';
    return;
  }

  slotsContainer.innerHTML = '<p class="empty-hint">Calculando disponibilidad...</p>';

  try {
    const query = new URLSearchParams({
      id_barbero: state.barbero.id_barbero,
      id_servicio: state.servicio.id_servicio,
      fecha: state.fecha
    });

    const res = await fetch(`${API_BASE_URL}/citas/disponibilidad?${query}`, {
      headers: authHeaders
    });
    const data = await res.json();

    if (!res.ok) {
      slotsContainer.innerHTML = `<p class="empty-hint">${escapeHTML(data.message)}</p>`;
      return;
    }

    if (!data.disponibles || data.disponibles.length === 0) {
      slotsContainer.innerHTML = `<p class="empty-hint">${escapeHTML(data.mensaje || 'Sin horarios disponibles.')}</p>`;
      return;
    }

    slotsContainer.innerHTML = `
      <div class="slots-grid">
        ${data.disponibles
          .map(
            (slot) => `
          <button type="button" class="slot-btn ${
            state.slot?.hora_inicio === slot.hora_inicio ? 'selected' : ''
          }" data-inicio="${escapeHTML(slot.hora_inicio)}">
            ${escapeHTML(slot.etiqueta)}
          </button>
        `
          )
          .join('')}
      </div>
    `;

    slotsContainer.querySelectorAll('.slot-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.slot = data.disponibles.find((s) => s.hora_inicio === btn.dataset.inicio);
        slotsContainer.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        actualizarResumen();
      });
    });
  } catch {
    slotsContainer.innerHTML = '<p class="empty-hint">Error al consultar los horarios.</p>';
  }
};

// 3. Selección de método de pago
// El pago con tarjeta llega directo al barbero elegido: solo se ofrece si tiene su cuenta de cobro activa
const ajustarMetodosPago = () => {
  const tarjeta = document.querySelector('[data-payment="linea"]');
  const texto = document.getElementById('pagoLineaTexto');
  const disponible = !state.barbero || state.barbero.acepta_tarjeta;
  tarjeta.disabled = !disponible;
  tarjeta.setAttribute('aria-disabled', String(!disponible));
  texto.textContent = disponible
    ? 'Pago seguro en la página de Stripe. Tu cita queda confirmada al instante.'
    : `${state.barbero.nombre} todavía no recibe pagos con tarjeta. Puedes pagarle en efectivo.`;
  if (!disponible && state.metodo_pago === 'linea') {
    document.querySelector('[data-payment="efectivo"]').click();
  }
};

document.querySelectorAll('[data-payment]').forEach((card) => {
  card.addEventListener('click', () => {
    if (card.disabled) return;
    document.querySelectorAll('[data-payment]').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    state.metodo_pago = card.dataset.payment;
    actualizarResumen();
  });
});

// 4. Confirmación: efectivo se reserva aquí; tarjeta se paga en Stripe Checkout
const confirmBtn = document.getElementById('confirmBookingBtn');

confirmBtn.addEventListener('click', () => {
  clearAlert();
  if (state.metodo_pago === 'linea') irAPagar();
  else enviarReserva();
});

const datosReserva = () => ({
  id_barbero: state.barbero.id_barbero,
  id_servicio: state.servicio.id_servicio,
  fecha: state.fecha,
  hora_inicio: state.slot.hora_inicio,
  notas: document.getElementById('notasInput').value.trim()
});

const irAPagar = async () => {
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Abriendo pago seguro...';
  try {
    const res = await fetch(`${API_BASE_URL}/pagos/checkout`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(datosReserva())
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
      showAlert(data.message || 'No se pudo iniciar el pago.', 'error');
      consultarDisponibilidad();
      return;
    }
    // Para registrar la conversión al volver
    sessionStorage.setItem(
      'barberia_pago',
      JSON.stringify({ servicio: state.servicio.nombre, value: Number(state.servicio.precio) })
    );
    window.location.href = data.url;
  } catch {
    showAlert('Error de red al iniciar el pago.', 'error');
  } finally {
    confirmBtn.textContent = '';
    actualizarResumen();
  }
};

const enviarReserva = async () => {
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Agendando...';

  try {
    const payload = { ...datosReserva(), metodo_pago: 'efectivo' };

    const res = await fetch(`${API_BASE_URL}/citas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok) {
      showAlert(data.message || 'No se pudo completar la cita.', 'error');
      consultarDisponibilidad();
    } else {
      showAlert(data.message, 'success');
      // Conversión principal del sitio (sin datos personales)
      track('reserva_confirmada', {
        servicio: state.servicio.nombre,
        metodo_pago: payload.metodo_pago,
        value: Number(state.servicio.precio),
        currency: 'MXN'
      });
      state.slot = null;
      document.getElementById('notasInput').value = '';
      consultarDisponibilidad();
    }
  } catch {
    showAlert('Error de red al confirmar la cita.', 'error');
  } finally {
    confirmBtn.textContent = '';
    actualizarResumen();
  }
};

// 5. Cargar y cancelar citas del cliente
const ESTADOS = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  completada: 'Completada',
  cancelada: 'Cancelada',
  no_asistio: 'No asistió'
};
const ESTADOS_PAGO = {
  pendiente: 'en proceso',
  completado: 'pagado',
  reembolsado: 'reembolsado',
  cancelado: 'sin cobro'
};
const misCitasAlert = document.getElementById('misCitasAlert');
const mostrarEnMisCitas = (msg, type) => {
  misCitasAlert.textContent = msg;
  misCitasAlert.className = `alert show alert-${type}`;
};
const cargarMisCitas = async () => {
  const listEl = document.getElementById('misCitasList');
  listEl.innerHTML = '<p class="empty-hint">Cargando tus citas...</p>';

  try {
    const res = await fetch(`${API_BASE_URL}/citas/mis-citas`, { headers: authHeaders });
    const data = await res.json();

    if (!res.ok || !data.citas.length) {
      listEl.innerHTML = '<p class="empty-hint">Aún no tienes citas registradas.</p>';
      return;
    }

    listEl.innerHTML = data.citas
      .map((c) => {
        const fechaLimpia = escapeHTML(c.fecha.split('T')[0]);
        const horaTexto = escapeHTML(`${c.hora_inicio.slice(0, 5)} - ${c.hora_fin.slice(0, 5)}`);
        const pagoEnProceso = c.metodo_pago === 'linea' && c.estado_pago === 'pendiente';
        const puedeCancelar = ['pendiente', 'confirmada'].includes(c.estado_cita) && !pagoEnProceso;
        const estado = ESTADOS[c.estado_cita] || c.estado_cita;
        const pago =
          c.metodo_pago === 'linea'
            ? `Tarjeta (${ESTADOS_PAGO[c.estado_pago] || c.estado_pago})`
            : 'Efectivo en barbería';

        return `
          <div class="appointment-item">
            <div>
              <div class="option-title">${escapeHTML(c.servicio_nombre)} con ${escapeHTML(c.barbero_nombre)} ${escapeHTML(c.barbero_apellidos)}</div>
              <div class="option-subtitle" style="margin-top: 0.25rem;">
                Fecha: <strong>${fechaLimpia}</strong>, de <strong>${horaTexto}</strong>
              </div>
              <div class="option-subtitle" style="margin-top: 0.2rem;">
                Total: $${Number(c.monto).toFixed(2)} MXN. Pago: ${escapeHTML(pago)}
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.75rem;">
              <span class="badge badge-${escapeHTML(c.estado_cita)}">${escapeHTML(estado)}</span>
              ${
                puedeCancelar
                  ? `<button type="button" class="btn-outline-sm" data-cancel-id="${Number(c.id_cita)}">Cancelar</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-cancel-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.cancelId;
        if (!window.confirm('¿Cancelar esta cita?')) return;
        btn.disabled = true;
        const resCancel = await fetch(`${API_BASE_URL}/citas/${id}/cancelar`, {
          method: 'PATCH',
          headers: authHeaders
        });
        const data = await resCancel.json().catch(() => ({}));
        mostrarEnMisCitas(data.message || 'No se pudo cancelar la cita.', resCancel.ok ? 'success' : 'error');
        cargarMisCitas();
      });
    });
  } catch {
    listEl.innerHTML = '<p class="empty-hint">Error al cargar tus citas.</p>';
  }
};

// 6. Regreso desde Stripe Checkout
const abrirMisCitas = () => document.querySelector('[data-target="tabMisCitas"]').click();

const procesarRegresoDePago = async () => {
  const params = new URLSearchParams(window.location.search);
  const resultado = params.get('pago');
  const sessionId = params.get('session_id');
  if (!resultado || !sessionId) return;
  // Quita los parámetros para que recargar la página no repita la acción
  window.history.replaceState({}, '', window.location.pathname);

  abrirMisCitas();
  try {
    if (resultado === 'exito') {
      const res = await fetch(`${API_BASE_URL}/pagos/checkout/${encodeURIComponent(sessionId)}`, { headers: authHeaders });
      const data = await res.json();
      const confirmado = ['confirmado', 'ya_procesado'].includes(data.estado);
      mostrarEnMisCitas(data.message || 'Estamos revisando tu pago.', confirmado ? 'success' : 'error');
      const conversion = JSON.parse(sessionStorage.getItem('barberia_pago') || 'null');
      if (confirmado && conversion) {
        track('reserva_confirmada', { ...conversion, metodo_pago: 'linea', currency: 'MXN' });
      }
      sessionStorage.removeItem('barberia_pago');
    } else {
      const res = await fetch(`${API_BASE_URL}/pagos/checkout/${encodeURIComponent(sessionId)}/cancelar`, {
        method: 'POST',
        headers: authHeaders
      });
      const data = await res.json();
      mostrarEnMisCitas(data.message || 'El pago se canceló.', 'success');
    }
  } catch {
    mostrarEnMisCitas('No pudimos comprobar tu pago. Revisa tus citas en unos minutos.', 'error');
  }
  cargarMisCitas();
};

cargarCatalogo();
actualizarResumen();
procesarRegresoDePago();
