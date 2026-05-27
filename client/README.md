# Barber Booking — Client

Frontend del sistema de reservas. React 19 + Vite + Tailwind, con login
Auth0 para clientes y un panel separado con JWT para administradores.

## Tech

- React 19, Vite, React Router 7
- Tailwind CSS
- Auth0 (`@auth0/auth0-react`) para clientes
- `jspdf` + `react-qr-code` para recibos descargables
- `react-day-picker` para selección de fechas

## Setup

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. El backend debe estar corriendo en
`http://localhost:3001` (config en `vite.config.js` o variables de entorno).

## Build de producción

```bash
npm run build
npm run preview     # vista previa local del build
```

Más detalles (incluido el setup completo del backend) en el [README raíz](../README.md).
