import Stripe from 'stripe';
import { env } from '../config/env.js';

// Cliente único de Stripe. Es null si no hay clave: entonces solo se acepta efectivo.
let cliente = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, appInfo: { name: 'barberia-booking' } })
  : null;

export const getStripe = () => cliente;
export const stripeActivo = () => cliente !== null;

/** Solo para pruebas: sustituye el cliente por uno simulado. */
export const __setStripeParaPruebas = (simulado) => {
  cliente = simulado;
};

/** Pesos (DECIMAL de MySQL, texto o número) a centavos enteros, sin errores de coma flotante. */
export const aCentavos = (monto) => Math.round(Number(monto) * 100);
export const aPesos = (centavos) => Math.round(centavos) / 100;
