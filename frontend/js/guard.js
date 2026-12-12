import { API_BASE_URL } from './config.js';

export const protegerRuta = async (rolesPermitidos = []) => {
  const token = localStorage.getItem('barberia_token');

  if (!token) {
    window.location.replace('../index.html');
    return null;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!res.ok) {
      localStorage.removeItem('barberia_token');
      localStorage.removeItem('barberia_user');
      window.location.replace('../index.html');
      return null;
    }

    const { usuario } = await res.json();

    // Sincronizar datos reales desde el servidor (anula cualquier edición manual en DevTools)
    localStorage.setItem('barberia_user', JSON.stringify(usuario));

    // Si el rol real no tiene permiso para esta URL, redirigir a su panel correspondiente
    if (rolesPermitidos.length > 0 && !rolesPermitidos.includes(usuario.rol)) {
      if (usuario.rol === 'barbero' || usuario.rol === 'admin') {
        window.location.replace('../barbero/dashboard.html');
      } else {
        window.location.replace('../cliente/dashboard.html');
      }
      return null;
    }

    // Mostrar la interfaz solo después de confirmar autorización
    document.body.style.visibility = 'visible';
    return usuario;
  } catch {
    window.location.replace('../index.html');
    return null;
  }
};
