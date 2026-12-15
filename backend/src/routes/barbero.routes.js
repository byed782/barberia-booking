import { Router } from 'express';
import {
  cargarBarbero,
  getAgenda,
  actualizarCita,
  getGanancias,
  getEstadoCobros,
  crearEnlaceAlta,
  crearEnlacePanelStripe
} from '../controllers/barbero.controller.js';
import { verifyToken, requireRole } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.js';
import {
  agendaQuerySchema,
  accionCitaSchema,
  gananciasQuerySchema,
  idParamSchema
} from '../validators/schemas.js';

// Panel privado: cada barbero solo ve y modifica lo suyo (cargarBarbero toma su id de la base)
const router = Router();
router.use(verifyToken, requireRole('barbero'), cargarBarbero);

router.get('/agenda', validate(agendaQuerySchema, 'query'), getAgenda);
router.patch('/citas/:id', validate(idParamSchema, 'params'), validate(accionCitaSchema), actualizarCita);
router.get('/ganancias', validate(gananciasQuerySchema, 'query'), getGanancias);
router.get('/cobros', getEstadoCobros);
router.post('/cobros/alta', crearEnlaceAlta);
router.post('/cobros/panel', crearEnlacePanelStripe);

export default router;
