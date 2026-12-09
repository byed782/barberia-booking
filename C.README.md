# Sistema de Reservas y Gestión para Barbería

Aplicación web responsiva para agendar citas de barbería con validación de horarios de cierre, disponibilidad por barbero, pagos en línea o en efectivo y panel privado de ganancias.

## Arquitectura de Base de Datos

El modelo relacional está diseñado en MySQL e incluye gestión de roles (`cliente`, `barbero`, `admin`), verificación de correo electrónico, recuperación de contraseñas y control de pagos.

![Diagrama Entidad-Relación](database/diagrama-eer.png)

## Estructura del Proyecto

- `/database`: Script de creación (`schema.sql`) y diagrama EER.
- `/backend`: Lógica de negocio, API, autenticación y envío de correos.
- `/frontend`: Interfaz web responsiva (mobile-first).
