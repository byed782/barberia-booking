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
    state.metodo_pago === 'linea' ? 'En línea (Tarjeta)' : 'Efectivo en barbería';

  document.getElementById('sumTotal').textContent = state.servicio
    ? `$${Number(state.servicio.precio).toFixed(2)} MXN`
    : '$0.00 MXN';

  const listo = Boolean(state.barbero && state.servicio && state.fecha && state.slot);
  document.getElementById('confirmBookingBtn').disabled = !listo;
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
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-barbero-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = Number(card.dataset.barberoId);
      state.barbero = state.barberos.find((b) => b.id_barbero === id);
      state.slot = null;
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
document.querySelectorAll('[data-payment]').forEach((card) => {
  card.addEventListener('click', () => {
    document.querySelectorAll('[data-payment]').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    state.metodo_pago = card.dataset.payment;
    actualizarResumen();
  });
});

// 4. Confirmación de cita y validación de tarjeta
const confirmBtn = document.getElementById('confirmBookingBtn');
const paymentModal = document.getElementById('paymentModal');
const onlinePayForm = document.getElementById('onlinePayForm');
const payModalAlert = document.getElementById('payModalAlert');

const cardHolderInput = document.getElementById('cardHolder');
const cardNumberInput = document.getElementById('cardNumber');
const cardExpiryInput = document.getElementById('cardExpiry');
const cardCvvInput = document.getElementById('cardCvv');

const showModalAlert = (msg) => {
  payModalAlert.textContent = msg;
  payModalAlert.className = 'alert show alert-error';
};

const clearModalAlert = () => {
  payModalAlert.textContent = '';
  payModalAlert.className = 'alert';
};

cardNumberInput.addEventListener('input', () => {
  const digits = cardNumberInput.value.replace(/\D/g, '').slice(0, 16);
  cardNumberInput.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
});

cardExpiryInput.addEventListener('input', (e) => {
  const digits = cardExpiryInput.value.replace(/\D/g, '').slice(0, 4);
  if (digits.length > 2) {
    cardExpiryInput.value = `${digits.slice(0, 2)}/${digits.slice(2)}`;
  } else if (digits.length === 2 && e.inputType !== 'deleteContentBackward') {
    cardExpiryInput.value = `${digits}/`;
  } else {
    cardExpiryInput.value = digits;
  }
});

cardCvvInput.addEventListener('input', () => {
  cardCvvInput.value = cardCvvInput.value.replace(/\D/g, '').slice(0, 3);
});

confirmBtn.addEventListener('click', () => {
  clearAlert();
  if (state.metodo_pago === 'linea') {
    clearModalAlert();
    onlinePayForm.reset();
    document.getElementById('modalPayAmount').textContent = `$${Number(state.servicio.precio).toFixed(2)} MXN`;
    paymentModal.classList.add('open');
  } else {
    enviarReserva();
  }
});

document.getElementById('closePaymentModal').addEventListener('click', () => {
  clearModalAlert();
  paymentModal.classList.remove('open');
});

onlinePayForm.addEventListener('submit', (e) => {
  e.preventDefault();
  clearModalAlert();

  const titular = cardHolderInput.value.trim();
  const numeroLimpio = cardNumberInput.value.replace(/\D/g, '');
  const expiracion = cardExpiryInput.value.trim();
  const cvv = cardCvvInput.value.trim();

  if (titular.length < 3) {
    showModalAlert('Ingresa el nombre completo del titular de la tarjeta.');
    return;
  }

  if (numeroLimpio.length !== 16) {
    showModalAlert(`El número de tarjeta debe tener exactamente 16 dígitos (ingresaste ${numeroLimpio.length}).`);
    return;
  }

  const matchExp = expiracion.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
  if (!matchExp) {
    showModalAlert('Ingresa una fecha de expiración válida en formato MM/AA (mes entre 01 y 12).');
    return;
  }

  const mesExp = Number(matchExp[1]);
  const anioExp = 2000 + Number(matchExp[2]);
  const ahora = new Date();
  const mesActual = ahora.getMonth() + 1;
  const anioActual = ahora.getFullYear();

  if (anioExp < anioActual || (anioExp === anioActual && mesExp < mesActual)) {
    showModalAlert('La tarjeta ingresada está vencida.');
    return;
  }

  if (cvv.length !== 3) {
    showModalAlert('El código CVV debe tener exactamente 3 dígitos.');
    return;
  }

  paymentModal.classList.remove('open');
  onlinePayForm.reset();
  enviarReserva();
});

const enviarReserva = async () => {
  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Agendando...';

  try {
    const payload = {
      id_barbero: state.barbero.id_barbero,
      id_servicio: state.servicio.id_servicio,
      fecha: state.fecha,
      hora_inicio: state.slot.hora_inicio,
      metodo_pago: state.metodo_pago,
      notas: document.getElementById('notasInput').value.trim()
    };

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
    confirmBtn.textContent = 'Confirmar cita';
    actualizarResumen();
  }
};

// 5. Cargar y cancelar citas del cliente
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
        const puedeCancelar = ['pendiente', 'confirmada'].includes(c.estado_cita);

        return `
          <div class="appointment-item">
            <div>
              <div class="option-title">${escapeHTML(c.servicio_nombre)} con ${escapeHTML(c.barbero_nombre)} ${escapeHTML(c.barbero_apellidos)}</div>
              <div class="option-subtitle" style="margin-top: 0.25rem;">
                Fecha: <strong>${fechaLimpia}</strong> · Horario: <strong>${horaTexto}</strong>
              </div>
              <div class="option-subtitle" style="margin-top: 0.2rem;">
                Total: $${Number(c.monto).toFixed(2)} MXN · Pago: ${
                  c.metodo_pago === 'linea' ? `En línea (${escapeHTML(c.estado_pago)})` : 'Efectivo en barbería'
                }
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.75rem;">
              <span class="badge badge-${escapeHTML(c.estado_cita)}">${escapeHTML(c.estado_cita)}</span>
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
        const resCancel = await fetch(`${API_BASE_URL}/citas/${id}/cancelar`, {
          method: 'PATCH',
          headers: authHeaders
        });
        if (resCancel.ok) {
          cargarMisCitas();
        }
      });
    });
  } catch {
    listEl.innerHTML = '<p class="empty-hint">Error al cargar tus citas.</p>';
  }
};

cargarCatalogo();
actualizarResumen();
