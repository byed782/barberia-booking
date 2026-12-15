USE barberia_db;

-- 1. Usuarios iniciales (1 Admin y 2 Barberos ya verificados)
-- Nota: password_hash corresponde a una cadena de prueba que reemplazaremos al activar el login real
INSERT INTO usuarios (nombre, apellidos, email, telefono, password_hash, rol, email_verificado) VALUES
('Admin', 'Barbería', 'admin@barberia.com', '3310000001', '$2b$10$ejemploHashAdmin12345678901234567890123456', 'admin', 1),
('Carlos', 'Mendoza', 'carlos@barberia.com', '3310000002', '$2b$10$ejemploHashBarbero123456789012345678901234', 'barbero', 1),
('Diego', 'Rojas', 'diego@barberia.com', '3310000003', '$2b$10$ejemploHashBarbero123456789012345678901234', 'barbero', 1);

-- 2. Perfiles de Barberos (vinculados a los id_usuario 2 y 3)
INSERT INTO barberos (id_usuario, especialidad, biografia, activo) VALUES
(2, 'Fade, Taper y Diseño', 'Especialista en degradados limpios y cortes modernos.', 1),
(3, 'Corte Clásico y Barba', 'Experto en tijera, perfilado de barba y ritual de toalla caliente.', 1);

-- 3. Catálogo de Servicios (duracion_minutos es clave para validar hora de cierre)
INSERT INTO servicios (nombre, descripcion, duracion_minutos, precio, activo) VALUES
('Corte Clásico / Fade', 'Corte a máquina o tijera con lavado y peinado.', 40, 200.00, 1),
('Corte + Barba', 'Servicio completo de corte y perfilado de barba con vapor.', 60, 320.00, 1),
('Arreglo de Barba', 'Perfilado, rebaje y aplicación de bálsamo hidratante.', 25, 150.00, 1),
('Corte Escolar / Niño', 'Corte para menores de 12 años.', 30, 160.00, 1);

-- 4. Horarios laborales (1 = Lunes ... 6 = Sábado; Domingo sin registro = cerrado)
-- Horario para Barbero 1 (Carlos): Lunes a Viernes 10:00 a 20:00, Sábado 10:00 a 18:00
INSERT INTO horarios_barbero (id_barbero, dia_semana, hora_apertura, hora_cierre, activo) VALUES
(1, 1, '10:00:00', '20:00:00', 1),
(1, 2, '10:00:00', '20:00:00', 1),
(1, 3, '10:00:00', '20:00:00', 1),
(1, 4, '10:00:00', '20:00:00', 1),
(1, 5, '10:00:00', '20:00:00', 1),
(1, 6, '10:00:00', '18:00:00', 1);

-- Horario para Barbero 2 (Diego): Martes a Sábado 11:00 a 20:00
INSERT INTO horarios_barbero (id_barbero, dia_semana, hora_apertura, hora_cierre, activo) VALUES
(2, 2, '11:00:00', '20:00:00', 1),
(2, 3, '11:00:00', '20:00:00', 1),
(2, 4, '11:00:00', '20:00:00', 1),
(2, 5, '11:00:00', '20:00:00', 1),
(2, 6, '11:00:00', '20:00:00', 1);
