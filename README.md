# Sistema de Reservas y Gestión para Barbería

Aplicación web responsiva para agendar citas de barbería con validación de horarios de cierre, disponibilidad por barbero, pagos en línea o en efectivo y panel privado de ganancias.

## Arquitectura de Base de Datos

El modelo relacional está diseñado en MySQL e incluye gestión de roles (`cliente`, `barbero`, `admin`), verificación de correo electrónico, recuperación de contraseñas y control de pagos.

![Diagrama Entidad-Relación](database/diagrama.eer.png)

## Estructura del Proyecto

- `/database`: Script de creación (`schema.sql`), datos de ejemplo (`seed.sql`) y diagrama EER.
- `/backend`: API (Node.js + Express), autenticación, reglas de negocio y envío de correos.
- `/frontend`: Sitio público y paneles (mobile-first). Se publica tal cual, sin compilación.
  - `index.html`: portada pública (servicios, barberos, horario, ubicación) con una sola acción: **Reservar cita**.
  - `login.html`, `register.html`, `reset-password.html`: cuenta del cliente.
  - `aviso-legal.html`, `privacidad.html`, `cookies.html`, `404.html`.
  - `robots.txt`, `sitemap.xml`, `site.webmanifest`, `favicon.ico`, `assets/icons/`.
  - `vercel.json` (Vercel) y `.htaccess` (Apache): HTTPS obligatorio, cabeceras de seguridad y caché.
- `/database/migrations`: cambios incrementales para bases ya creadas.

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
5. Sirve la carpeta `frontend/` como raíz en `http://localhost:5500` (las rutas son absolutas, `/css/...`):
   ```bash
   python3 -m http.server 5500 --directory frontend
   ```

Si tu base ya existía antes del 14/12/2026, aplica las migraciones en orden:
```bash
mysql -u root -p barberia_db < database/migrations/002_privacidad_y_sitio_publico.sql
mysql -u root -p barberia_db < database/migrations/003_panel_barbero_y_pagos.sql
```

## Pruebas

```bash
cd backend && npm test
```

## Antes de publicar: datos por reemplazar

Los textos de ejemplo están en el HTML para que Google los lea sin ejecutar JavaScript. Busca y reemplaza en `frontend/`:

| Buscar | Reemplazar por | Dónde |
| --- | --- | --- |
| `https://www.tu-dominio.mx` | Tu dominio real | metas, datos estructurados, `sitemap.xml`, `robots.txt`, `js/site-config.js` |
| `api.tu-dominio.mx` | Dominio de la API | `js/site-config.js`, `vercel.json` (CSP) |
| `523310000001` / `33 1000 0001` | Teléfono y WhatsApp reales | `index.html`, `js/site-config.js`, `aviso-legal.html` |
| `Av. Ejemplo 123, Col. Centro`, `44100`, coordenadas `20.6767,-103.3475` | Dirección y ubicación reales | `index.html`, páginas legales |
| `[RAZÓN SOCIAL O NOMBRE DEL TITULAR]`, `[RFC]` | Datos fiscales del negocio | `aviso-legal.html`, `privacidad.html` |
| `privacidad@` / `contacto@tu-dominio.mx` | Correos reales | páginas legales |

Revisa también las reglas de cancelación y retraso en `aviso-legal.html` (2 horas / 15 minutos son una propuesta) y pide a un abogado que revise los textos legales.

### Analítica (Google Analytics 4)
Pon tu ID de medición en `frontend/js/site-config.js` (`ga4Id: 'G-XXXXXXXXXX'`). Solo se carga si el visitante acepta las cookies de analítica. Eventos que se registran: `clic_reservar`, `clic_whatsapp`, `sign_up`, `sign_up_verificado`, `login` y `reserva_confirmada` (con importe en MXN, sin datos personales). Marca `reserva_confirmada` como conversión clave en GA4.

### Antispam
Registro y recuperación de contraseña tienen campo trampa, tiempo mínimo de llenado (3 s) y límite de 5 intentos cada 15 min por IP. Para añadir Cloudflare Turnstile, pon la clave pública en `site-config.js` (`turnstileSiteKey`) y la secreta en `TURNSTILE_SECRET_KEY` del backend.

### HTTPS
- Frontend: Vercel lo fuerza por defecto; en Apache lo hace `.htaccess`. Ambos envían HSTS.
- API: con `NODE_ENV=production` redirige a HTTPS (o rechaza escrituras sin TLS). Detrás de un proxy pon `TRUST_PROXY=1`.

### Ficha de Google (Perfil de Empresa)
Se crea desde https://business.google.com con la cuenta del negocio (requiere verificación por Google, no se puede hacer desde el código). Usa **exactamente** el mismo nombre, dirección y teléfono que en `index.html`, añade el enlace a la portada y como enlace de reservas `https://www.tu-dominio.mx/login.html`. Después, en Google Search Console, envía `https://www.tu-dominio.mx/sitemap.xml`.

## Panel del barbero y pagos con tarjeta

Cada barbero entra con su correo y contraseña a `/barbero/dashboard.html` y solo ve lo suyo:
- **Agenda** por día: clientes, servicio, notas, teléfono y forma de pago. Marca cada cita como completada (en efectivo registra el cobro) o "no vino".
- **Ganancias** por semana o por mes, separadas en efectivo y tarjeta, con la comisión de Stripe desglosada, lo que falta por cobrar y un desglose por día.
- **Cuenta de cobro**: estado, últimos dígitos de la CLABE y enlace al panel de Stripe para ver depósitos.

### Cómo llega el dinero al barbero
- Se usa **Stripe Connect**: cada barbero tiene su propia cuenta conectada (tipo Express). Al entrar por primera vez el panel le **obliga** a registrarla en la página de Stripe (INE, RFC y CLABE).
- En México Stripe deposita por **CLABE**, no al número de tarjeta: el barbero registra la CLABE de 18 dígitos de la cuenta de su tarjeta de débito. La barbería nunca ve esos datos.
- El cliente paga en Stripe Checkout. Al confirmarse el pago, el sistema transfiere al **barbero de esa cita** el monto menos la comisión real de Stripe (y menos `COMISION_LOCAL_PCT`, que por defecto es 0).
- Mientras un barbero no tenga su cuenta activa, con él solo se puede reservar en efectivo.
- Si el cliente cancela con al menos 2 horas de anticipación, se le reembolsa y se recupera la transferencia del barbero. La comisión de Stripe de ese cobro no se devuelve.

### Ponerlo en marcha (modo prueba)
1. En tu cuenta de Stripe (país México) activa **Connect** y copia la clave secreta de prueba en `STRIPE_SECRET_KEY` de `backend/.env`.
2. Avisos de Stripe en local con la CLI:
   ```bash
   stripe listen --forward-to localhost:4000/api/pagos/webhook --forward-connect-to localhost:4000/api/pagos/webhook
   ```
   Copia el `whsec_...` que imprime en `STRIPE_WEBHOOK_SECRET` (y en `STRIPE_CONNECT_WEBHOOK_SECRET`). Aunque no lo hagas, el pago se confirma al volver de Stripe.
3. En producción crea dos destinos de webhook a `https://api.tu-dominio.mx/api/pagos/webhook`: uno de tu cuenta (`checkout.session.completed`, `checkout.session.expired`) y otro de cuentas conectadas (`account.updated`).
4. Tarjeta de prueba: `4242 4242 4242 4242`, cualquier fecha futura y CVC.
