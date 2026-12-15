import { protegerRuta } from './guard.js';

// Consulta al servidor si el token es válido y si el rol es barbero o admin
const user = await protegerRuta(['barbero', 'admin']);

if (user) {
  document.getElementById('welcomeTitle').textContent = `Hola, ${user.nombre}`;
  document.getElementById('roleBadge').textContent = `Sesión verificada como ${user.rol.toUpperCase()}`;
}

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('barberia_token');
  localStorage.removeItem('barberia_user');
  window.location.href = '../login.html';
});
