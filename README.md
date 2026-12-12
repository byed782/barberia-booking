# Sistema de Reservas y Gestión para Barbería

Aplicación web responsiva para agendar citas de barbería con validación de horarios de cierre, disponibilidad por barbero, pagos en línea o en efectivo y panel privado de ganancias.

## Arquitectura de Base de Datos

El modelo relacional está diseñado en MySQL e incluye gestión de roles (`cliente`, `barbero`, `admin`), verificación de correo electrónico, recuperación de contraseñas y control de pagos.

![Diagrama Entidad-Relación](database/diagrama.eer.png)

## Estructura del Proyecto

- `/database`: Script de creación (`schema.sql`), datos de ejemplo (`seed.sql`) y diagrama EER.
- `/backend`: API (Node.js + Express), autenticación, reglas de negocio y envío de correos.
- `/frontend`: Interfaz web responsiva (mobile-first).

## Puesta en marcha (desarrollo)

1. Crea la base de datos y carga los datos de ejemplo:
   ```bash
   mysql -u root -p < database/schema.sql
   mysql -u root -p < database/seed.sql
   ```
2. Crea un usuario de MySQL con privilegios mínimos para la app (no uses `root`).
3. Configura el entorno: copia `.env.example` a `backend/.env` y rellena los valores.
   El servidor **no arranca** si falta algún valor obligatorio o si `JWT_SECRET` tiene menos de 32 caracteres.
4. Instala dependencias y arranca la API:
   ```bash
   cd backend
   npm install
   SEED_PASSWORD='UnaClaveSegura123' npm run seed:usuarios   # contraseña real para admin, Carlos y Diego
   npm run dev
   ```
5. Sirve la carpeta `frontend/` en `http://localhost:5500` (por ejemplo con Live Server).

## Pruebas

```bash
cd backend && npm test
```
