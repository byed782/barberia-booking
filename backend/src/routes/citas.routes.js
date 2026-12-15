import { Router } from 'express';
import {
  getCatalogo,
  getDisponibilidad,
  crearCita,
  getMisCitas,
  cancelarCita
} from '../controllers/citas.controller.js';
import { verifyToken, requireRole } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.js';
import {
  disponibilidadQuerySchema,
  crearCitaSchema,
  idParamSchema
} from '../validators/schemas.js';

const router = Router();

router.get('/catalogo', verifyToken, getCatalogo);
router.get(
  '/disponibilidad',
  verifyToken,
  validate(disponibilidadQuerySchema, 'query'),
  getDisponibilidad
);
router.get('/mis-citas', verifyToken, requireRole('cliente'), getMisCitas);
router.post('/', verifyToken, requireRole('cliente'), validate(crearCitaSchema), crearCita);
router.patch(
  '/:id/cancelar',
  verifyToken,
  requireRole('cliente'),
  validate(idParamSchema, 'params'),
  cancelarCita
);

export default router;
