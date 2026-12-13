# TICKORA

TICKORA is a full-stack event ticket booking platform with separate customer and administrator experiences.

## Features

- Premium responsive customer website
- Event discovery, filtering and pagination
- Dynamic ticket quantity and price calculation
- Registration and JWT login
- Transactional ticket booking and cancellation
- Separate administrator dashboard
- Event and inventory management
- Booking management and analytics
- MongoDB/Mongoose data models

## Technology

**Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Lucide React
**Backend:** Node.js, Express, TypeScript, MongoDB, Mongoose, JWT, bcrypt
**Testing:** Vitest, Supertest

## Local setup

1. Install dependencies:
   ```powershell
   npm install
   npm install --prefix frontend
   npm install --prefix backend
   ```
2. Copy `backend/.env.example` to `backend/.env`.
3. Set `MONGODB_URI` to a MongoDB Atlas URI or local MongoDB instance.
4. Use a MongoDB replica set for real transactions. MongoDB Atlas supports transactions.
5. Start both applications:
   ```powershell
   npm run dev
   ```
6. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env` to your own admin login. Use a unique, strong password; do not commit the real `.env` file.
7. Seed sample events and create the administrator:
   ```powershell
   npm run seed
   npm run admin:setup --prefix backend
   ```

The admin credentials are the values configured in `backend/.env`; there is no shared default admin password. Find Below the admin Credentials
Username: balu02054@gmail.com
Password: admin@123

## URLs

- Customer: `http://localhost:5173`
- Admin: `http://localhost:5173/admin/login`
- API: `http://localhost:5000`

## API overview

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/events` | User |
| GET | `/api/events/:id` | User |
| GET | `/api/events/search` | User |
| POST | `/api/events` | Admin |
| PUT | `/api/events/:id` | Admin |
| DELETE | `/api/events/:id` | Admin |
| POST | `/api/events/:id/add-seats` | Admin |
| POST | `/api/events/:id/book` | User |
| GET | `/api/bookings/me` | User |
| POST | `/api/bookings/:id/cancel` | User |
| GET | `/api/admin/dashboard` | Admin |
| GET | `/api/admin/bookings` | Admin |

## MongoDB models

- `User`: name, unique email, hashed password, role
- `Event`: code, details, date/time, price, capacity, inventory and status
- `Booking`: user/event references, ticket snapshot, price snapshot, status and reference

Bookings use MongoDB transactions and atomic seat decrements. Cancellations restore inventory exactly once and reject expired or duplicate cancellations.

## Testing

```powershell
npm test
npm run build
```

## Deployment

- Deploy `frontend/` to Vercel with the project root set to `frontend/`.
- `frontend/vercel.json` configures the SPA fallback so direct links and hard refreshes on routes such as `/register` load correctly.
- In Vercel project settings, add `VITE_API_URL` with the public Render backend origin (for example, `https://your-service.onrender.com`, without a trailing slash), then redeploy the frontend.
- Deploy `backend/` to Render as a Node web service using `npm install` as the build command and `npm start` as the start command.
- Use MongoDB Atlas with a secure production JWT secret.
- Configure `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL` (the exact Vercel site origin), `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Render.
- Never commit credentials.

## AI usage

The TICKORA implementation was developed with assistance from Copilot SDK in VS Code. Architecture, API implementation, UI generation and validation were iteratively reviewed and compiled.
