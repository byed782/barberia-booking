import nodemailer from 'nodemailer';

const hasSmtpConfig = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const transporter = hasSmtpConfig
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: true,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    })
  : null;

export const enviarCorreoVerificacion = async (email, nombre, token) => {
  const url = `http://localhost:${process.env.PORT || 4000}/api/auth/verify-email/${token}`;

  if (!transporter) {
    console.log(`\n[DEV EMAIL] Verificación para ${email}:\n👉 ${url}\n`);
    return;
  }

  await transporter.sendMail({
    from: `"Barbería Est. 2024" <${process.env.SMTP_USER}>`,
    to: email,
    subject: 'Verifica tu cuenta - Barbería',
    html: `
      <h2>Hola ${nombre}, bienvenido</h2>
      <p>Haz clic en el siguiente enlace para verificar tu correo y activar tu cuenta:</p>
      <a href="${url}">Verificar mi correo electrónico</a>
    `
  });
};

export const enviarCorreoRecuperacion = async (email, nombre, token) => {
  const url = `${process.env.FRONTEND_URL}/reset-password.html?token=${token}`;

  if (!transporter) {
    console.log(`\n[DEV EMAIL] Recuperación de contraseña para ${email}:\n👉 ${url}\n`);
    return;
  }

  await transporter.sendMail({
    from: `"Barbería Est. 2024" <${process.env.SMTP_USER}>`,
    to: email,
    subject: 'Restablecer contraseña - Barbería',
    html: `
      <h2>Hola ${nombre}</h2>
      <p>Recibimos una solicitud para cambiar tu contraseña. Este enlace expira en 1 hora:</p>
      <a href="${url}">Restablecer contraseña</a>
    `
  });
};
