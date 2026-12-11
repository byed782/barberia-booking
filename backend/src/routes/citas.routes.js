import { Router } from 'express';
import {
  getCatalogo,
  getDisponibilidad,
  crearCita,
  getMisCitas,
  cancelarCita
} from '../controllers/citas.controller.js';
import { verifyToken, requireRole } from '../middlewares/auth.middleware.js';

const router = Router();

router.get('/catalogo', verifyToken, getCatalogo);
router.get('/disponibilidad', verifyToken, getDisponibilidad);
router.get('/mis-citas', verifyToken, requireRole('cliente'), getMisCitas);
router.post('/', verifyToken, requireRole('cliente'), crearCita);
router.patch('/:id/cancelar', verifyToken, requireRole('cliente'), cancelarCita);

export default router;
