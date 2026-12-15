import { API_BASE_URL } from './config.js';
import { SITE } from './site-config.js';
import { track } from './consent.js';

// Antispam: momento en que se cargó el formulario (el servidor rechaza envíos en menos de 3 s)
const formCargadoEn = Date.now();
const antispam = (form) => ({
  website: form.querySelector('input[name="website"]')?.value || '',
  form_ts: formCargadoEn,
  turnstile_token: form.querySelector('input[name="cf-turnstile-response"]')?.value || undefined
});

// Cloudflare Turnstile opcional: solo se carga si hay clave configurada
const turnstileBox = document.getElementById('turnstileBox');
if (SITE.turnstileSiteKey && turnstileBox) {
  turnstileBox.className = 'cf-turnstile turnstile-box';
  turnstileBox.dataset.sitekey = SITE.turnstileSiteKey;
  turnstileBox.dataset.theme = 'dark';
  turnstileBox.dataset.language = 'es';
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
  s.async = true;
  s.defer = true;
  document.head.appendChild(s);
}

const showAlert = (element, message, type = 'error') => {
  if (!element) return;
  element.textContent = message;
  element.className = `alert show alert-${type}`;
};

const clearAlert = (element) => {
  if (!element) return;
  element.textContent = '';
  element.className = 'alert';
};

// Alternar visibilidad de contraseña (icono de ojo)
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = btn.parentElement.querySelector('input');
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';

    btn.innerHTML = isHidden
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;
  });
});

// 1. Formulario de Inicio de Sesión
const loginForm = document.getElementById('loginForm');
if (loginForm) {
  const alertBox = document.getElementById('loginAlert');
  const submitBtn = document.getElementById('loginBtn');

  // Resultado del enlace de verificación que llega por correo
  const verificado = new URLSearchParams(window.location.search).get('verificado');
  if (verificado === '1') {
    showAlert(alertBox, 'Correo verificado. Ya puedes iniciar sesión.', 'success');
    track('sign_up_verificado');
  } else if (verificado === 'error') {
    showAlert(alertBox, 'El enlace de verificación no es válido o ya se usó. Si ya verificaste tu correo, inicia sesión.', 'error');
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    submitBtn.disabled = true;
    const originalHTML = submitBtn.innerHTML;
    submitBtn.textContent = 'Verificando...';

    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (!response.ok) {
        showAlert(alertBox, data.message || 'No se pudo iniciar sesión.', 'error');
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
        return;
      }

      // Guardar sesión en localStorage
      localStorage.setItem('barberia_token', data.token);
      localStorage.setItem('barberia_user', JSON.stringify(data.usuario));
      track('login', { method: 'email' });

      // Redirección automática según el rol en la base de datos
      if (data.usuario.rol === 'barbero' || data.usuario.rol === 'admin') {
        window.location.href = '/barbero/dashboard.html';
      } else {
        window.location.href = '/cliente/dashboard.html';
      }
    } catch {
      showAlert(alertBox, 'Error de conexión con el servidor. Verifica que el backend esté encendido.', 'error');
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;
    }
  });
}

// 2. Modal de Recuperar Contraseña
const forgotModal = document.getElementById('forgotModal');
const openForgotBtn = document.getElementById('openForgotModal');
const closeForgotBtn = document.getElementById('closeForgotModal');
const forgotForm = document.getElementById('forgotForm');

if (forgotModal && openForgotBtn && closeForgotBtn && forgotForm) {
  const forgotAlert = document.getElementById('forgotAlert');
  const forgotBtn = document.getElementById('forgotBtn');

  openForgotBtn.addEventListener('click', () => {
    clearAlert(forgotAlert);
    forgotModal.classList.add('open');
  });

  closeForgotBtn.addEventListener('click', () => {
    forgotModal.classList.remove('open');
  });

  forgotModal.addEventListener('click', (e) => {
    if (e.target === forgotModal) forgotModal.classList.remove('open');
  });

  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(forgotAlert);

    const email = document.getElementById('forgotEmail').value.trim();
    forgotBtn.disabled = true;
    forgotBtn.textContent = 'Enviando...';

    try {
      const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, ...antispam(forgotForm) })
      });

      const data = await response.json();
      showAlert(forgotAlert, data.message, response.ok ? 'success' : 'error');
      if (response.ok) forgotForm.reset();
    } catch {
      showAlert(forgotAlert, 'Error de conexión con el servidor.', 'error');
    } finally {
      forgotBtn.disabled = false;
      forgotBtn.textContent = 'Enviar enlace';
    }
  });
}

// 3. Formulario de Registro
const registerForm = document.getElementById('registerForm');
if (registerForm) {
  const alertBox = document.getElementById('registerAlert');
  const submitBtn = document.getElementById('registerBtn');

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const payload = {
      nombre: document.getElementById('nombre').value.trim(),
      apellidos: document.getElementById('apellidos').value.trim(),
      telefono: document.getElementById('telefono').value.trim(),
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value,
      acepta_privacidad: document.getElementById('aceptaPrivacidad').checked,
      ...antispam(registerForm)
    };

    if (!payload.acepta_privacidad) {
      showAlert(alertBox, 'Para crear tu cuenta debes aceptar el aviso de privacidad.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creando cuenta...';

    try {
      const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        showAlert(alertBox, data.message || 'Error al crear la cuenta.', 'error');
      } else {
        showAlert(alertBox, data.message, 'success');
        registerForm.reset();
        track('sign_up', { method: 'email' });
      }
    } catch {
      showAlert(alertBox, 'Error de conexión con el servidor.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Crear cuenta';
      // El token de Turnstile es de un solo uso
      window.turnstile?.reset();
    }
  });
}

// 4. Formulario de Restablecer Contraseña (desde enlace de correo)
const resetForm = document.getElementById('resetForm');
if (resetForm) {
  const alertBox = document.getElementById('resetAlert');
  const submitBtn = document.getElementById('resetBtn');
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');

  if (!token) {
    showAlert(alertBox, 'Enlace inválido: falta el token de seguridad.', 'error');
    submitBtn.disabled = true;
  }

  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    if (newPassword !== confirmPassword) {
      showAlert(alertBox, 'Las contraseñas no coinciden.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Actualizando...';

    try {
      const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword })
      });

      const data = await response.json();

      if (!response.ok) {
        showAlert(alertBox, data.message || 'No se pudo restablecer la contraseña.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Guardar nueva contraseña';
      } else {
        showAlert(alertBox, `${data.message} Te llevamos a iniciar sesión...`, 'success');
        setTimeout(() => {
          window.location.href = '/login.html';
        }, 2000);
      }
    } catch {
      showAlert(alertBox, 'Error de conexión con el servidor.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Guardar nueva contraseña';
    }
  });
}
