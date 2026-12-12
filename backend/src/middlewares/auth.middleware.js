import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token de acceso no proporcionado.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    // Se fija el algoritmo para impedir tokens firmados con otro esquema
    req.user = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    return res.status(401).json({ message: 'Token inválido o expirado.' });
  }
};

export const requireRole = (...rolesPermitidos) => (req, res, next) => {
  if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
    return res.status(403).json({ message: 'No tienes permisos para acceder a este recurso.' });
  }
  next();
};
