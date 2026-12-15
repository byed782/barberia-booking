-- Migración 002: consentimiento del aviso de privacidad y limpieza de índices.
-- Aplicar sobre una base creada con schema.sql anterior al 14/12/2026:
--   mysql -u root -p barberia_db < database/migrations/002_privacidad_y_sitio_publico.sql

-- 1. Evidencia de que cada usuario aceptó el aviso de privacidad (fecha y versión del texto)
ALTER TABLE usuarios
  ADD COLUMN acepto_privacidad_en DATETIME NULL AFTER token_recuperacion,
  ADD COLUMN version_privacidad VARCHAR(20) NULL AFTER acepto_privacidad_en;

-- 2. idx_email duplicaba el índice UNIQUE `email`: cada INSERT/UPDATE mantenía dos índices iguales
ALTER TABLE usuarios DROP INDEX idx_email;

-- 3. La portada pública lista servicios y barberos activos ordenados: índices para esas consultas
ALTER TABLE servicios ADD INDEX idx_servicios_activo_precio (activo, precio);
ALTER TABLE horarios_barbero ADD INDEX idx_horario_activo (activo, dia_semana);
