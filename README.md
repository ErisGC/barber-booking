# Barber Booking

Sistema de reservas en línea para barbería con pagos con depósito parcial,
gestión de recibos en PDF, QR codes y notificaciones por email.

## Características

- **Reservas online** con selección de servicio, fecha y horario disponible
- **Pago con depósito parcial** (50% o 100%) via Stripe Checkout
- **Webhooks Stripe** para confirmar reservas automáticamente al recibir el pago
- **Recibos en PDF** generados client-side con `jspdf`
- **QR codes** en los recibos para check-in rápido en la barbería
- **Emails de confirmación** y recordatorios via SMTP
- **Panel administrativo** con autenticación JWT separada para gestionar
  servicios, horarios, anuncios y reservas
- **Auth0** para login de clientes
- **Horarios configurables** por día de la semana
- **Sistema de booking intents** que reserva el slot durante el proceso de
  pago para evitar conflictos

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19, Vite, React Router 7, Tailwind CSS |
| Auth (cliente) | Auth0 |
| PDF + QR | `jspdf`, `react-qr-code` |
| Backend | Express 5, Node.js |
| ORM / BD | Prisma + PostgreSQL |
| Pagos | Stripe (Checkout + Webhooks) |
| Emails | Nodemailer (SMTP) |
| Auth (admin) | JWT firmado |

## Modelos de datos

- `User` — clientes y admins
- `Service` — servicios del catálogo (corte, barba, etc.) con precio y duración
- `WorkingHour` — horarios laborales por día de la semana
- `Booking` — reservas confirmadas
- `BookingIntent` — reservas en proceso de pago (reservan el slot temporalmente)
- `Receipt` — recibos con referencia única y monto pagado / pendiente
- `Announcement` — anuncios visibles para los clientes

## Cómo correrlo localmente

### Backend

```bash
cd server
cp .env.example .env   # rellena con tus valores
npm install
npx prisma migrate dev
npm run start          # o `node index.js`
```

Variables de entorno requeridas (ver `server/.env.example` si está disponible):

```
DATABASE_URL           # postgresql://user:pass@localhost:5432/barber
STRIPE_SECRET_KEY      # sk_test_...
STRIPE_WEBHOOK_SECRET  # whsec_... (solo si usas webhooks locales con stripe CLI)
ADMIN_PASSWORD         # contraseña del admin
ADMIN_JWT_SECRET       # secreto para firmar JWTs de admin
FRONTEND_URL           # http://localhost:5173 en dev
SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM   # opcionales (sin SMTP los emails se loguean a consola)
BOOKING_INTENT_TTL_MINUTES   # default 30
```

### Frontend

```bash
cd client
npm install
npm run dev
```

Abrir `http://localhost:5173`.

### Stripe webhooks en local (opcional)

```bash
stripe listen --forward-to localhost:3001/api/stripe/webhook
```

El comando muestra un `whsec_...` que va en `STRIPE_WEBHOOK_SECRET`.

## Decisiones de diseño relevantes

- **Booking intents**: separamos la intención de reserva (slot apartado
  pero no confirmado) de la reserva ya pagada. Si el cliente abandona el
  Stripe Checkout, el slot se libera tras `BOOKING_INTENT_TTL_MINUTES`.
- **Depósito parcial**: el cliente paga 50% o 100% del servicio al
  reservar; el restante se cobra en la barbería. Esto reduce abandono
  por fricción inicial.
- **Webhooks como fuente de verdad**: el frontend nunca marca una reserva
  como pagada — siempre se espera el webhook `checkout.session.completed`
  de Stripe.
- **JWT separado para admin**: el panel admin tiene su propio flujo de
  auth (contraseña + JWT corto) para no depender de Auth0 para tareas
  internas.

## Estructura del repo

```
barber-booking/
├── client/         # React + Vite
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   └── App.jsx
│   └── package.json
└── server/         # Express + Prisma
    ├── prisma/schema.prisma
    ├── index.js
    └── package.json
```
