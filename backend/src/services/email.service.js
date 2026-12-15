import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const hasSmtpConfig = Boolean(env.SMTP_USER && env.SMTP_PASS);

const transporter = hasSmtpConfig
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
    })
  : null;

// Los datos del usuario se escapan antes de insertarlos en el HTML del correo
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const enviarCorreoVerificacion = async (email, nombre, token) => {
  const url = `${env.API_PUBLIC_URL}/api/auth/verify-email/${token}`;

  if (!transporter) {
    console.log(`\n[DEV EMAIL] Verificación para ${email}:\n👉 ${url}\n`);
    return;
  }

  await transporter.sendMail({
    from: `"Barbería Est. 2024" <${env.SMTP_USER}>`,
    to: email,
    subject: 'Verifica tu cuenta - Barbería',
    html: `
      <h2>Hola ${esc(nombre)}, bienvenido</h2>
      <p>Haz clic en el siguiente enlace para verificar tu correo y activar tu cuenta:</p>
      <a href="${esc(url)}">Verificar mi correo electrónico</a>
    `
  });
};

export const enviarCorreoRecuperacion = async (email, nombre, token) => {
  const url = `${env.FRONTEND_URL}/reset-password.html?token=${token}`;

  if (!transporter) {
    console.log(`\n[DEV EMAIL] Recuperación de contraseña para ${email}:\n👉 ${url}\n`);
    return;
  }

  await transporter.sendMail({
    from: `"Barbería Est. 2024" <${env.SMTP_USER}>`,
    to: email,
    subject: 'Restablecer contraseña - Barbería',
    html: `
      <h2>Hola ${esc(nombre)}</h2>
      <p>Recibimos una solicitud para cambiar tu contraseña. Este enlace expira en 1 hora:</p>
      <a href="${esc(url)}">Restablecer contraseña</a>
    `
  });
};
