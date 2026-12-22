# MediCare Connect Server

Express API for MediCare Connect. It handles authentication, users, doctors, appointments, payments, reviews, prescriptions, and admin analytics.

## Features

- JWT authentication stored in an HTTP-only cookie
- Role-based API protection for patient, doctor, and admin routes
- MongoDB native driver collections
- Stripe payment intent endpoint
- Admin management routes for users, doctors, appointments, payments, and analytics
- Recharts-ready analytics data for the admin dashboard

## Tech Stack

- Node.js
- Express
- MongoDB native driver
- JSON Web Tokens
- bcryptjs
- cookie-parser
- Stripe
- CORS

## Environment Variables

Create or update `.env`:

```env
PORT=5000
MONGODB_URI=your_mongodb_uri_here
JWT_SECRET=your_jwt_secret_here
STRIPE_SECRET_KEY=your_stripe_secret_key_here
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret_here
BETTER_AUTH_SECRET=your_better_auth_secret_here
GOOGLE_CLIENT_ID=your_google_client_id_here
GOOGLE_CLIENT_SECRET=your_google_client_secret_here
CLIENT_URL=http://localhost:3000
```

## Run Locally

```bash
npm install
npm run dev
```

The API runs at `http://localhost:5000`.

## Main Routes

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/doctors`
- `GET /api/appointments`
- `GET /api/payments`
- `GET /api/reviews`
- `GET /api/prescriptions`
- `GET /api/admin/analytics`

## Notes

The client lives in `../medicare-connect-client`. Start both projects locally to test the full booking, payment, prescription, and admin workflows.
# MediCare Connect API

Express and MongoDB backend for the Doctor Appointment Management System.

## Local setup

```bash
npm install
copy .env.example .env
npm run dev
```

Set `MONGODB_URI` (or `AUTH_DB_URI`), `JWT_SECRET`, and `CLIENT_URL` in `.env`.
Never commit `.env` or production secrets.

Health check: `GET http://localhost:5000/api/health`
