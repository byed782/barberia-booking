-- Migración 003: panel del barbero y pagos con tarjeta que llegan al barbero (Stripe Connect).
--   mysql -u root -p barberia_db < database/migrations/003_panel_barbero_y_pagos.sql

-- 1. Cuenta de cobro de cada barbero en Stripe (la CLABE la guarda Stripe, nunca esta base)
ALTER TABLE barberos
  ADD COLUMN stripe_account_id VARCHAR(255) NULL AFTER activo,
  ADD COLUMN stripe_datos_enviados TINYINT(1) NOT NULL DEFAULT 0 AFTER stripe_account_id,
  ADD COLUMN stripe_cobros_activos TINYINT(1) NOT NULL DEFAULT 0 AFTER stripe_datos_enviados,
  ADD COLUMN stripe_actualizado_en DATETIME NULL AFTER stripe_cobros_activos,
  ADD UNIQUE KEY uk_barbero_stripe (stripe_account_id);

-- 2. Nuevo estado: el cliente no se presentó
ALTER TABLE citas
  MODIFY estado_cita ENUM('pendiente','confirmada','completada','cancelada','no_asistio')
    COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pendiente';

-- 3. Desglose de cada pago para calcular lo que gana el barbero
ALTER TABLE pagos
  MODIFY estado_pago ENUM('pendiente','completado','reembolsado','cancelado')
    COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pendiente',
  ADD COLUMN comision_pasarela DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER monto,
  ADD COLUMN comision_local DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER comision_pasarela,
  ADD COLUMN monto_barbero DECIMAL(10,2) NULL AFTER comision_local,
  ADD COLUMN stripe_checkout_id VARCHAR(255) NULL AFTER referencia_pasarela,
  ADD COLUMN stripe_transfer_id VARCHAR(255) NULL AFTER stripe_checkout_id,
  ADD COLUMN estado_transferencia ENUM('no_aplica','pendiente','enviada','fallida','revertida')
    COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'no_aplica' AFTER stripe_transfer_id,
  ADD UNIQUE KEY uk_pago_checkout (stripe_checkout_id),
  ADD INDEX idx_pagos_estado_fecha (estado_pago, fecha_pago);

-- 4. Eventos de Stripe ya procesados (los webhooks pueden llegar repetidos)
CREATE TABLE stripe_eventos (
  id_evento VARCHAR(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  tipo VARCHAR(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  procesado_en TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_evento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Los pagos en línea "completados" de antes eran simulados (no hubo cobro real)
UPDATE pagos SET estado_pago = 'cancelado', monto_barbero = 0
WHERE metodo = 'linea' AND referencia_pasarela LIKE 'ONLINE-%';
