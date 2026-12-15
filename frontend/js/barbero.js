import { API_BASE_URL, escapeHTML } from './config.js';
import { protegerRuta } from './guard.js';

// Consulta al servidor si el token es válido y si el rol es barbero o admin
const user = await protegerRuta(['barbero', 'admin']);
if (!user) throw new Error('Acceso denegado');

const token = localStorage.getItem('barberia_token');
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
const $ = (id) => document.getElementById(id);

$('userName').textContent = user.nombre;
$('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('barberia_token');
  localStorage.removeItem('barberia_user');
  window.location.href = '../login.html';
});

const alerta = $('panelAlert');
const avisar = (msg, tipo = 'error') => {
  alerta.textContent = msg;
  alerta.className = `alert show alert-${tipo}`;
};
const limpiarAviso = () => {
  alerta.textContent = '';
  alerta.className = 'alert';
};

const api = async (ruta, opciones = {}) => {
  const res = await fetch(`${API_BASE_URL}${ruta}`, { headers, ...opciones });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) window.location.replace('../login.html');
  if (!res.ok) throw new Error(data.message || 'No se pudo completar la acción.');
  return data;
};

const pesos = (n) =>
  `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// ---------- Fechas (en la zona del navegador; el servidor valida con la del negocio) ----------
const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const sumarDias = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const sumarMeses = (iso, n) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};
const fmt = (iso, opciones) =>
  new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', ...opciones }).format(new Date(`${iso}T00:00:00Z`));

// El administrador todavía no tiene un panel propio
if (user.rol === 'admin') {
  avisar('Este panel es para barberos. El panel de administración aún no está disponible.', 'error');
  throw new Error('Rol sin panel');
}

// ---------- Cuenta de cobro (obligatoria) ----------
let cobros = null;

const irAStripe = async (ruta, boton) => {
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Abriendo Stripe...';
  try {
    const { url } = await api(ruta, { method: 'POST' });
    window.location.href = url;
  } catch (e) {
    avisar(e.message);
    boton.disabled = false;
    boton.textContent = texto;
  }
};

$('altaBtn').addEventListener('click', (e) => irAStripe('/barbero/cobros/alta', e.currentTarget));
$('completarBtn').addEventListener('click', (e) => irAStripe('/barbero/cobros/alta', e.currentTarget));
$('panelStripeBtn').addEventListener('click', (e) => irAStripe('/barbero/cobros/panel', e.currentTarget));

const pintarCobros = () => {
  const aviso = $('avisoCobros');
  const { disponible, datosEnviados, cobrosActivos, pendientes, clabe } = cobros;

  // Sin Stripe configurado en el servidor no se puede exigir el alta
  const exigirAlta = disponible && !datosEnviados;
  $('altaCobros').hidden = !exigirAlta;
  $('panel').hidden = exigirAlta;

  aviso.hidden = true;
  if (!disponible) {
    aviso.hidden = false;
    aviso.textContent = 'Los pagos con tarjeta todavía no están activos en la barbería. Por ahora tus clientes pagan en efectivo.';
  } else if (datosEnviados && !cobrosActivos) {
    aviso.hidden = false;
    aviso.textContent = pendientes
      ? 'A tu cuenta de cobro le faltan datos. Mientras tanto tus clientes solo pueden pagarte en efectivo.'
      : 'Stripe está revisando tus datos (suele tardar menos de un día). Mientras tanto tus clientes solo pueden pagarte en efectivo.';
  }

  $('cEstado').textContent = !disponible
    ? 'Pagos con tarjeta no disponibles'
    : cobrosActivos
      ? 'Activa: ya recibes pagos con tarjeta'
      : datosEnviados
        ? pendientes
          ? 'Faltan datos'
          : 'En revisión'
        : 'Sin registrar';
  $('cClabe').textContent = clabe ? `•••• ${clabe}` : '—';
  $('completarBtn').hidden = !(disponible && datosEnviados && pendientes);
  $('panelStripeBtn').hidden = !(disponible && datosEnviados);
};

const cargarCobros = async () => {
  cobros = await api('/barbero/cobros');
  pintarCobros();
};

// ---------- Pestañas ----------
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === btn.dataset.target));
    limpiarAviso();
    if (btn.dataset.target === 'tabGanancias') cargarGanancias();
    if (btn.dataset.target === 'tabCobros') cargarCobros().catch((e) => avisar(e.message));
  });
});

// ---------- Agenda ----------
let diaAgenda = hoyISO();
const fechaInput = $('agendaFecha');

const ESTADOS = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  completada: 'Completada',
  cancelada: 'Cancelada',
  no_asistio: 'No asistió'
};

const etiquetaPago = (c) => {
  if (c.metodo_pago === 'linea') {
    return c.estado_pago === 'reembolsado'
      ? '<span class="etiqueta-pago tarjeta">Tarjeta, reembolsada</span>'
      : '<span class="etiqueta-pago tarjeta">Pagada con tarjeta</span>';
  }
  if (c.estado_pago === 'completado') return '<span class="etiqueta-pago efectivo">Cobrada en efectivo</span>';
  if (c.estado_cita === 'cancelada' || c.estado_cita === 'no_asistio') return '';
  return `<span class="etiqueta-pago por-cobrar">Cobrar ${pesos(c.monto)} en efectivo</span>`;
};

const pintarAgenda = ({ citas, hoy }) => {
  const titulo =
    diaAgenda === hoy ? 'Hoy' : diaAgenda === sumarDias(hoy, 1) ? 'Mañana' : diaAgenda === sumarDias(hoy, -1) ? 'Ayer' : null;
  $('agendaTitulo').textContent = titulo || fmt(diaAgenda, { weekday: 'long', day: 'numeric', month: 'long' });
  fechaInput.value = diaAgenda;

  const activas = citas.filter((c) => ['pendiente', 'confirmada'].includes(c.estado_cita));
  const porCobrar = activas.filter((c) => c.metodo_pago === 'efectivo').reduce((s, c) => s + Number(c.monto), 0);
  $('agendaResumen').innerHTML = citas.length
    ? `<strong>${activas.length}</strong> ${activas.length === 1 ? 'cita por atender' : 'citas por atender'}${
        porCobrar ? `, <strong>${pesos(porCobrar)}</strong> por cobrar en efectivo` : ''
      }`
    : '';

  const lista = $('agendaLista');
  if (!citas.length) {
    lista.innerHTML = '<li class="empty-hint">No tienes citas este día.</li>';
    return;
  }

  const puedeCerrar = diaAgenda <= hoy;
  lista.innerHTML = citas
    .map((c) => {
      const abierta = ['pendiente', 'confirmada'].includes(c.estado_cita);
      const cliente = `${c.cliente_nombre} ${c.cliente_apellidos}`;
      const acciones =
        abierta && puedeCerrar
          ? `<div class="cita-acciones">
              <button type="button" class="btn-accion principal" data-id="${Number(c.id_cita)}" data-accion="completar">
                ${c.metodo_pago === 'efectivo' ? `Completada, cobré ${pesos(c.monto)}` : 'Marcar completada'}
              </button>
              <button type="button" class="btn-accion" data-id="${Number(c.id_cita)}" data-accion="no_asistio">No vino</button>
            </div>`
          : '';
      return `<li class="cita ${abierta ? '' : 'cerrada'}">
        <div class="cita-hora">${escapeHTML(c.hora_inicio)}<small>hasta ${escapeHTML(c.hora_fin)}</small></div>
        <div>
          <div class="cita-cliente">${escapeHTML(cliente)}</div>
          <div class="cita-servicio">${escapeHTML(c.servicio)}, ${Number(c.duracion_minutos)} min</div>
          ${c.notas ? `<p class="cita-notas">${escapeHTML(c.notas)}</p>` : ''}
          <div class="cita-meta">
            ${etiquetaPago(c)}
            ${abierta ? '' : `<span class="badge badge-${escapeHTML(c.estado_cita)}">${escapeHTML(ESTADOS[c.estado_cita] || c.estado_cita)}</span>`}
            ${c.cliente_telefono ? `<a href="tel:${escapeHTML(c.cliente_telefono)}">Llamar</a>` : ''}
          </div>
          ${acciones}
        </div>
      </li>`;
    })
    .join('');
};

const cargarAgenda = async () => {
  $('agendaLista').innerHTML = '<li class="empty-hint">Cargando citas...</li>';
  try {
    pintarAgenda(await api(`/barbero/agenda?fecha=${diaAgenda}`));
  } catch (e) {
    $('agendaLista').innerHTML = `<li class="empty-hint">${escapeHTML(e.message)}</li>`;
  }
};

document.querySelectorAll('[data-dia]').forEach((b) =>
  b.addEventListener('click', () => {
    diaAgenda = sumarDias(diaAgenda, Number(b.dataset.dia));
    cargarAgenda();
  })
);
fechaInput.addEventListener('change', () => {
  if (!fechaInput.value) return;
  diaAgenda = fechaInput.value;
  cargarAgenda();
});

$('agendaLista').addEventListener('click', async (e) => {
  const boton = e.target.closest('[data-accion]');
  if (!boton) return;
  const { id, accion } = boton.dataset;
  if (accion === 'no_asistio' && !window.confirm('¿Marcar que el cliente no se presentó?')) return;
  boton.disabled = true;
  try {
    const { message } = await api(`/barbero/citas/${id}`, { method: 'PATCH', body: JSON.stringify({ accion }) });
    avisar(message, 'success');
    cargarAgenda();
  } catch (err) {
    avisar(err.message);
    boton.disabled = false;
  }
});

// ---------- Ganancias ----------
let periodo = 'semana';
let fechaPeriodo = hoyISO();

document.querySelectorAll('[data-periodo]').forEach((b) =>
  b.addEventListener('click', () => {
    periodo = b.dataset.periodo;
    fechaPeriodo = hoyISO();
    document.querySelectorAll('[data-periodo]').forEach((x) => {
      x.classList.toggle('activo', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    cargarGanancias();
  })
);
document.querySelectorAll('[data-mover]').forEach((b) =>
  b.addEventListener('click', () => {
    const n = Number(b.dataset.mover);
    fechaPeriodo = periodo === 'mes' ? sumarMeses(fechaPeriodo, n) : sumarDias(fechaPeriodo, 7 * n);
    cargarGanancias();
  })
);

const tituloPeriodo = ({ desde, hasta }) => {
  const hoy = hoyISO();
  if (periodo === 'mes') {
    const t = fmt(desde, { month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (hoy >= desde && hoy <= hasta) return 'Esta semana';
  if (sumarDias(hoy, -7) >= desde && sumarDias(hoy, -7) <= hasta) return 'Semana pasada';
  return `${fmt(desde, { day: 'numeric', month: 'short' })} al ${fmt(hasta, { day: 'numeric', month: 'short' })}`;
};

const cargarGanancias = async () => {
  try {
    const g = await api(`/barbero/ganancias?periodo=${periodo}&fecha=${fechaPeriodo}`);
    $('periodoTitulo').textContent = tituloPeriodo(g);
    $('gTotal').textContent = pesos(g.total);
    const servicios = g.efectivo.servicios + g.tarjeta.servicios;
    $('gServicios').textContent = `${servicios} ${servicios === 1 ? 'servicio' : 'servicios'} cobrados`;

    $('gEfectivo').textContent = pesos(g.efectivo.neto);
    $('gTarjeta').textContent = pesos(g.tarjeta.neto);
    const local = (m) => (m.comision_local ? `, comisión del local ${pesos(m.comision_local)}` : '');
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    $('gEfectivoDetalle').textContent = `${plural(g.efectivo.servicios, 'cobro', 'cobros')}${local(g.efectivo)}`;
    $('gTarjetaDetalle').textContent = g.tarjeta.servicios
      ? `${plural(g.tarjeta.servicios, 'pago', 'pagos')} por ${pesos(g.tarjeta.bruto)}, menos ${pesos(g.tarjeta.comision_pasarela)} de comisión de Stripe${local(g.tarjeta)}. Se deposita en tu CLABE.`
      : 'Se deposita en tu CLABE.';

    $('gPorCobrar').textContent = g.por_cobrar_efectivo.citas
      ? `Te faltan por cobrar ${pesos(g.por_cobrar_efectivo.monto)} en efectivo de ${g.por_cobrar_efectivo.citas} ${g.por_cobrar_efectivo.citas === 1 ? 'cita' : 'citas'} de este periodo.`
      : '';
    if (g.transferencias_fallidas) {
      avisar(`Hay ${g.transferencias_fallidas} pago(s) con tarjeta que no se pudieron depositar. Revisa tu cuenta de cobro o avisa a la barbería.`);
    }

    // Días del periodo: en semana se muestran los 7; en mes solo los días con ingresos
    const porFecha = Object.fromEntries(g.por_dia.map((d) => [d.fecha, d]));
    const fechas = [];
    if (periodo === 'semana') for (let i = 0; i < 7; i++) fechas.push(sumarDias(g.desde, i));
    else fechas.push(...g.por_dia.map((d) => d.fecha));
    const max = Math.max(1, ...g.por_dia.map((d) => d.efectivo + d.tarjeta));

    $('gDias').innerHTML = fechas.length
      ? fechas
          .map((f) => {
            const d = porFecha[f] || { efectivo: 0, tarjeta: 0 };
            const total = d.efectivo + d.tarjeta;
            const etiqueta = periodo === 'semana' ? fmt(f, { weekday: 'short', day: 'numeric' }) : fmt(f, { day: 'numeric', month: 'short' });
            return `<li class="dia">
              <span class="dia-nombre">${escapeHTML(etiqueta)}</span>
              <span class="barra" role="img" aria-label="Efectivo ${pesos(d.efectivo)}, tarjeta ${pesos(d.tarjeta)}">
                <span style="width:${(d.efectivo / max) * 100}%"></span><span style="width:${(d.tarjeta / max) * 100}%"></span>
              </span>
              <span class="dia-monto">${pesos(total)}</span>
            </li>`;
          })
          .join('')
      : '<li class="dias-vacio">Sin ingresos en este periodo.</li>';
  } catch (e) {
    avisar(e.message);
  }
};

// ---------- Inicio ----------
const params = new URLSearchParams(window.location.search);
const volvioDeStripe = params.get('cobros');
if (volvioDeStripe) window.history.replaceState({}, '', window.location.pathname);

try {
  await cargarCobros();
  if (volvioDeStripe === 'volver') {
    avisar(
      cobros.cobrosActivos
        ? 'Listo: tu cuenta de cobro está activa. Los pagos con tarjeta llegarán a tu CLABE.'
        : cobros.datosEnviados
          ? 'Recibimos tus datos. Stripe los está revisando.'
          : 'El registro no se terminó. Puedes continuarlo cuando quieras.',
      cobros.datosEnviados ? 'success' : 'error'
    );
  } else if (volvioDeStripe === 'reintentar') {
    avisar('El enlace de registro venció. Pulsa el botón para continuar donde te quedaste.');
  }
} catch (e) {
  avisar(e.message);
  $('panel').hidden = false;
}

const nota = $('altaNota');
if (nota) nota.textContent = 'Si ya empezaste el registro, el botón te lleva a donde te quedaste.';
cargarAgenda();
