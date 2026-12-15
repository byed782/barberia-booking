import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import { env } from '../config/env.js';
import {
  enviarCorreoVerificacion,
  enviarCorreoRecuperacion
} from '../services/email.service.js';
import { tokenParamSchema } from '../validators/schemas.js';

const BCRYPT_COST = 12;
// Hash de relleno: se compara aunque el correo no exista para no revelar usuarios por tiempo de respuesta
const DUMMY_HASH = bcrypt.hashSync('relleno-para-igualar-tiempos', BCRYPT_COST);

// 1. Registro de cliente con token de verificación
export const register = async (req, res, next) => {
  try {
    const { nombre, apellidos, email, telefono, password } = req.valid.body;

    const [existing] = await pool.query('SELECT id_usuario FROM usuarios WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ message: 'Este correo electrónico ya está registrado.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const tokenVerificacion = crypto.randomBytes(32).toString('hex');

    await pool.query(
      `INSERT INTO usuarios (nombre, apellidos, email, telefono, password_hash, rol, email_verificado,
                             token_verificacion, acepto_privacidad_en, version_privacidad)
       VALUES (?, ?, ?, ?, ?, 'cliente', 0, ?, NOW(), ?)`,
      [nombre, apellidos, email, telefono || null, passwordHash, tokenVerificacion, env.PRIVACY_VERSION]
    );

    await enviarCorreoVerificacion(email, nombre, tokenVerificacion);

    return res.status(201).json({
      message: 'Cuenta creada. Revisa tu correo electrónico para verificarla antes de iniciar sesión.'
    });
  } catch (error) {
    return next(error);
  }
};

// 2. Verificación de correo electrónico
// El enlace llega por correo y se abre en el navegador: en vez de mostrar JSON,
// se redirige al login del sitio con el resultado.
export const verifyEmail = async (req, res, next) => {
  try {
    const parsed = tokenParamSchema.safeParse(req.params);
    const redirigir = (estado) =>
      res.redirect(303, `${env.FRONTEND_URL}/login.html?verificado=${estado}`);
    if (!parsed.success) return redirigir('error');

    const [result] = await pool.query(
      'UPDATE usuarios SET email_verificado = 1, token_verificacion = NULL WHERE token_verificacion = ?',
      [parsed.data.token]
    );

    return redirigir(result.affectedRows > 0 ? '1' : 'error');
  } catch (error) {
    return next(error);
  }
};

// 3. Inicio de sesión unificado (Cliente, Barbero o Admin)
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.valid.body;

    const [rows] = await pool.query(
      `SELECT id_usuario, nombre, apellidos, email, password_hash, rol, email_verificado
       FROM usuarios WHERE email = ?`,
      [email]
    );

    if (rows.length === 0) {
      await bcrypt.compare(password, DUMMY_HASH);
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

    const token = jwt.sign(payload, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN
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
    return next(error);
  }
};

// 4. Solicitar recuperación de contraseña
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.valid.body;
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
    return next(error);
  }
};

// 5. Guardar nueva contraseña con token válido
export const resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.valid.body;

    const [rows] = await pool.query(
      'SELECT id_usuario FROM usuarios WHERE token_recuperacion = ? AND expiracion_token > NOW()',
      [token]
    );

    if (rows.length === 0) {
      return res.status(400).json({ message: 'El enlace de recuperación es inválido o ha expirado.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);

    await pool.query(
      `UPDATE usuarios
       SET password_hash = ?, token_recuperacion = NULL, expiracion_token = NULL
       WHERE id_usuario = ?`,
      [passwordHash, rows[0].id_usuario]
    );

    return res.json({ message: 'Contraseña actualizada correctamente.' });
  } catch (error) {
    return next(error);
  }
};

// 6. Verificar sesión activa y rol real en base de datos
export const getMe = async (req, res, next) => {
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
    return next(error);
  }
};
