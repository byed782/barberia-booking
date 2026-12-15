import { Router } from 'express';
import { getNegocio } from '../controllers/public.controller.js';

const router = Router();

router.get('/negocio', getNegocio);

export default router;
