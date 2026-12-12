import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import {
  enviarCorreoVerificacion,
  enviarCorreoRecuperacion
} from '../services/email.service.js';

// 1. Registro de cliente con token de verificación
export const register = async (req, res) => {
  try {
    const { nombre, apellidos, email, telefono, password } = req.body;

    if (!nombre || !apellidos || !email || !password) {
      return res.status(400).json({ message: 'Todos los campos obligatorios deben completarse.' });
    }

    const [existing] = await pool.query('SELECT id_usuario FROM usuarios WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ message: 'Este correo electrónico ya está registrado.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const tokenVerificacion = crypto.randomBytes(32).toString('hex');

    await pool.query(
      `INSERT INTO usuarios (nombre, apellidos, email, telefono, password_hash, rol, email_verificado, token_verificacion)
       VALUES (?, ?, ?, ?, ?, 'cliente', 0, ?)`,
      [nombre, apellidos, email, telefono || null, passwordHash, tokenVerificacion]
    );

    await enviarCorreoVerificacion(email, nombre, tokenVerificacion);

    return res.status(201).json({
      message: 'Cuenta creada. Revisa tu correo electrónico para verificarla antes de iniciar sesión.'
    });
  } catch (error) {
    console.error('Error en register:', error);
    return res.status(500).json({ message: 'Error interno al registrar el usuario.' });
  }
};

// 2. Verificación de correo electrónico
export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;

    const [rows] = await pool.query(
      'SELECT id_usuario FROM usuarios WHERE token_verificacion = ?',
      [token]
    );

    if (rows.length === 0) {
      return res.status(400).json({ message: 'Token de verificación inválido o ya utilizado.' });
    }

    await pool.query(
      'UPDATE usuarios SET email_verificado = 1, token_verificacion = NULL WHERE id_usuario = ?',
      [rows[0].id_usuario]
    );

    return res.json({ message: 'Correo verificado correctamente. Ya puedes iniciar sesión.' });
  } catch (error) {
    console.error('Error en verifyEmail:', error);
    return res.status(500).json({ message: 'Error al verificar el correo.' });
  }
};

// 3. Inicio de sesión unificado (Cliente, Barbero o Admin)
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Ingresa correo electrónico y contraseña.' });
    }

    const [rows] = await pool.query(
      `SELECT id_usuario, nombre, apellidos, email, password_hash, rol, email_verificado
       FROM usuarios WHERE email = ?`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Credenciales incorrectas.' });
    }

    const usuario = rows[0];
    const passwordValida = await bcrypt.compare(password, usuario.password_hash);

    if (!passwordValida) {
      return res.status(401).json({ message: 'Credenciales incorrectas.' });
    }

    if (!usuario.email_verificado) {
      return res.status(403).json({
        message: 'Debes verificar tu correo electrónico antes de iniciar sesión.'
      });
    }

    // Si es barbero, obtenemos también su id_barbero para sus consultas privadas
    let idBarbero = null;
    if (usuario.rol === 'barbero') {
      const [barberoRows] = await pool.query(
        'SELECT id_barbero FROM barberos WHERE id_usuario = ?',
        [usuario.id_usuario]
      );
      idBarbero = barberoRows[0]?.id_barbero || null;
    }

    const payload = {
      id_usuario: usuario.id_usuario,
      rol: usuario.rol,
      id_barbero: idBarbero
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h'
    });

    return res.json({
      message: 'Inicio de sesión exitoso',
      token,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        apellidos: usuario.apellidos,
        email: usuario.email,
        rol: usuario.rol,
        id_barbero: idBarbero
      }
    });
  } catch (error) {
    console.error('Error en login:', error);
    return res.status(500).json({ message: 'Error interno al iniciar sesión.' });
  }
};

// 4. Solicitar recuperación de contraseña
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const [rows] = await pool.query(
      'SELECT id_usuario, nombre FROM usuarios WHERE email = ?',
      [email]
    );

    // Por seguridad, respondemos siempre 200 aunque el correo no exista
    if (rows.length === 0) {
      return res.json({
        message: 'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.'
      });
    }

    const tokenRecuperacion = crypto.randomBytes(32).toString('hex');
    const expiracion = new Date(Date.now() + 3600 * 1000); // 1 hora

    await pool.query(
      'UPDATE usuarios SET token_recuperacion = ?, expiracion_token = ? WHERE id_usuario = ?',
      [tokenRecuperacion, expiracion, rows[0].id_usuario]
    );

    await enviarCorreoRecuperacion(email, rows[0].nombre, tokenRecuperacion);

    return res.json({
      message: 'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.'
    });
  } catch (error) {
    console.error('Error en forgotPassword:', error);
    return res.status(500).json({ message: 'Error al procesar la solicitud.' });
  }
};

// 5. Guardar nueva contraseña con token válido
export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Token inválido o contraseña menor a 6 caracteres.' });
    }

    const [rows] = await pool.query(
      'SELECT id_usuario FROM usuarios WHERE token_recuperacion = ? AND expiracion_token > NOW()',
      [token]
    );

    if (rows.length === 0) {
      return res.status(400).json({ message: 'El enlace de recuperación es inválido o ha expirado.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await pool.query(
      `UPDATE usuarios
       SET password_hash = ?, token_recuperacion = NULL, expiracion_token = NULL
       WHERE id_usuario = ?`,
      [passwordHash, rows[0].id_usuario]
    );

    return res.json({ message: 'Contraseña actualizada correctamente.' });
  } catch (error) {
    console.error('Error en resetPassword:', error);
    return res.status(500).json({ message: 'Error al restablecer la contraseña.' });
  }
};

// 6. Verificar sesión activa y rol real en base de datos
export const getMe = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id_usuario, nombre, apellidos, email, rol, email_verificado FROM usuarios WHERE id_usuario = ?',
      [req.user.id_usuario]
    );

    if (rows.length === 0 || !rows[0].email_verificado) {
      return res.status(401).json({ message: 'Sesión inválida o cuenta no verificada.' });
    }

    const usuario = rows[0];
    let idBarbero = null;

    if (usuario.rol === 'barbero') {
      const [barberoRows] = await pool.query(
        'SELECT id_barbero FROM barberos WHERE id_usuario = ? AND activo = 1',
        [usuario.id_usuario]
      );
      idBarbero = barberoRows[0]?.id_barbero || null;
    }

    return res.json({
      usuario: {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        apellidos: usuario.apellidos,
        email: usuario.email,
        rol: usuario.rol,
        id_barbero: idBarbero
      }
    });
  } catch (error) {
    console.error('Error en getMe:', error);
    return res.status(500).json({ message: 'Error al validar la sesión.' });
  }
};
