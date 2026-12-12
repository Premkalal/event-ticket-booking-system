# EventCraft — Event Ticket Booking System

A full-stack, test-driven **Event Ticket Booking System** built with **Node.js, TypeScript (strict), Express, PostgreSQL, Prisma ORM, React, Vite, and Tailwind CSS**.

Designed with **Extreme Programming (XP)** and **Software Craftsmanship** practices: Red-Green-Refactor TDD commit history, SOLID layered architecture, transactional concurrency safety against overselling, deterministic UTC time testing, and comprehensive unit, integration, and component test coverage.

---

## 1. Features & Architecture

### Core Capabilities
- **Authentication & RBAC**: JWT-based registration and login (`USER` / `ADMIN`), bcrypt hashing (`cost = 10`), constant-time credential verification, server-enforced `USER` role on signup, and rate-limited auth endpoints.
- **Event Discovery & Search**: Paginated upcoming events sorted by start date, live low-stock (`Only X left!`), `Sold Out`, and `Started` indicators, plus multi-criteria AND search (name, venue, category, date range, price range) synced with URL query parameters.
- **Atomic Ticket Booking**: Ordered server-side validation, single-transaction conditional seat decrement (`seats_available >= tickets`) preventing overselling under concurrent requests, price-snapshot preservation, and server-computed totals in integer minor units.
- **Booking Management & Cancellation**: User booking history (`newest first`) with owner-only cancellation before event start time and atomic conditional status transitions (`CONFIRMED -> CANCELLED`) preventing double seat restoration.
- **Admin Console**: Role-guarded event creation, editing (preserving booked-seat invariants), atomic seat capacity expansion (`add-seats`), and soft-deletion that cancels confirmed bookings in the same transaction.

### Layered Backend Architecture & SOLID Principles
```
HTTP Request
   │
   ▼
Routes (Express Router + Zod boundary / auth / rate-limit middleware)
   │
   ▼
Controllers (HTTP parsing & status codes only, wrapped by asyncHandler)
   │
   ▼
Services (Pure business rules, constructor-injected repositories & UTC Clock)
   │
   ▼
Repositories (Prisma ORM + parameterized SQL atomic updates/locks)
   │
   ▼
PostgreSQL (CHECK constraints, UUID PKs, foreign keys, indexes)
```

**SOLID Highlights**:
- **Single Responsibility (SRP)**: Controllers only map HTTP requests/responses; `AuthService`, `EventService`, and `BookingService` own business rules; repositories encapsulate SQL/Prisma persistence.
- **Dependency Inversion (DIP)**: Services depend on `IUserRepository`, `IEventRepository`, `IBookingRepository`, and `Clock` interfaces rather than concrete Prisma or system clock implementations, enabling fast unit tests with in-memory fakes and `FixedClock`.
- **Open/Closed (OCP)**: Centralized `AppError` hierarchy (`ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`) lets new domain errors serialize consistently via `errorHandler` without modifying middleware.

### Database ER Diagram

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    EVENTS ||--o{ BOOKINGS : receives

    USERS {
        uuid id PK
        string name
        string email UK
        string password_hash
        enum role "USER | ADMIN"
        timestamptz created_at
    }

    EVENTS {
        uuid id PK
        string event_code UK
        string name
        string venue
        enum category "CONCERT | CONFERENCE | SPORTS | THEATRE | OTHER"
        timestamptz starts_at
        int ticket_price "Minor units (paise)"
        int total_seats "CHECK >= 1"
        int seats_available "CHECK 0..total_seats"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Nullable soft-delete"
    }

    BOOKINGS {
        uuid id PK
        uuid user_id FK
        uuid event_id FK
        int tickets "CHECK >= 1"
        int ticket_price_at_booking "Snapshot in minor units"
        int total_price "Server computed"
        timestamptz booked_at
        enum status "CONFIRMED | CANCELLED"
        timestamptz cancelled_at
    }
```

---

## 2. Tech Stack & Key Design Decisions

### Tech Stack
- **Backend**: Node.js 20+ (verified on v26.15.0), TypeScript (strict mode), Express 4, Prisma ORM, PostgreSQL 16, Zod, bcryptjs, jsonwebtoken, Helmet, CORS, express-rate-limit, Pino, Jest + Supertest, ESLint + Prettier.
- **Frontend**: React 19, Vite, TypeScript (strict), Tailwind CSS, React Router, Lucide Icons, Vitest + React Testing Library + MSW.

### Key Design Decisions & Trade-offs
1. **Money in Integer Minor Units (Paise)**: `ticketPrice`, `ticketPriceAtBooking`, and `totalPrice` are stored and transmitted as integers (`149900` = ₹1,499.00) to eliminate floating-point rounding drift. Formatted in the UI via `Intl.NumberFormat('en-IN')`.
2. **UTC Storage & Injectable `Clock`**: All timestamps are stored as `TIMESTAMPTZ(3)` in UTC and compared against an injectable `Clock` (`SystemClock` in runtime, `FixedClock` in tests), avoiding flaky `sleep()` calls when testing start-time cutoffs.
3. **Atomic Conditional Updates vs. Read-Then-Write**:
   - Booking uses `UPDATE events SET seats_available = seats_available - n WHERE id = $1 AND deleted_at IS NULL AND starts_at > $now AND seats_available >= n` inside a transaction, combined with PostgreSQL `CHECK (seats_available >= 0 AND seats_available <= total_seats)`. Under 20 parallel requests for 5 seats, PostgreSQL guarantees zero overselling.
   - Cancellation uses `UPDATE bookings SET status = 'CANCELLED' ... WHERE id = $1 AND user_id = $2 AND status = 'CONFIRMED' ...` inside a transaction before restoring seats (`LEAST(total_seats, seats_available + tickets)`), guaranteeing 10 parallel cancel requests restore seats only once.
4. **Literal Search via `STRPOS` instead of `ILIKE`**: Integration testing revealed Prisma's `contains` passes `%` and `_` through as PostgreSQL `ILIKE` wildcards. `searchUpcoming` uses parameterized `STRPOS(LOWER(col), LOWER($query)) > 0` so `%`, `_`, and quotes match literally with zero SQL injection risk.
5. **Soft Delete Cascading Cancellation**: `DELETE /api/events/:id` sets `deletedAt` and cancels all `CONFIRMED` bookings in the same transaction so user booking history accurately reflects cancellation without orphaned active bookings.
6. **`403 FORBIDDEN` vs. `404 NOT_FOUND` on Non-Owner Cancel**: Returning `403` for another user's valid booking ID explicitly enforces ownership in API responses and tests (`404` is returned for nonexistent IDs). In high-privacy systems where existence leakage is a concern, `404` can be preferred.
7. **`localStorage` JWT Storage Trade-off**: Used `localStorage` in the SPA for straightforward cross-origin Vite/Express dev ergonomics and reload persistence, paired with automatic 401 logout. In production, `httpOnly`, `Secure`, `SameSite` cookies with CSRF protection are preferable against XSS.
8. **Admin Booking Policy**: Admins are permitted to book tickets via `POST /api/events/:id/book` (useful for testing/demoing without switching accounts).

---

## 3. Prerequisites & Local Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- **PostgreSQL 16** (either via **Docker Desktop** using `docker-compose.yml` or a local PostgreSQL 16 installation)

### Step-by-Step Setup

1. **Start PostgreSQL (Docker Compose)**
   ```bash
   docker compose up -d
   ```
   *(If using a local PostgreSQL 16 instance instead of Docker, ensure databases `event_booking_dev` and `event_booking_test` exist on `localhost:5432` and update `TEST_DATABASE_URL` port in `backend/.env` if needed; Docker exposes dev on `5432` and test on `5433`.)*

2. **Configure Environment Files**
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
   If using `docker compose`, set `TEST_DATABASE_URL` in `backend/.env` to port `5433`:
   ```env
   TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/event_booking_test?schema=public
   ```

3. **Backend Setup, Migrate & Seed**
   ```bash
   cd backend
   npm install
   npx prisma generate
   npx prisma migrate deploy
   npm run seed
   ```
   Run the backend in dev mode (`http://localhost:4000`):
   ```bash
   npm run dev
   ```
   *(Or build and run production output: `npm run build && npm start`)*

4. **Frontend Setup**
   In a new terminal:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open **http://localhost:5173** in your browser.

### Demo Seeded Credentials (Local Development Only)
- **Admin**: `admin@eventcraft.local` / `Admin@12345` *(configured via `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`)*
- Regular users can register directly from `/register` (`USER` role is always enforced server-side).

---

## 4. API Reference Summary

Full request/response examples and error codes are documented in [docs/api.md](docs/api.md).

| Method | Endpoint | Auth / Role | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Liveness & PostgreSQL connectivity check |
| `POST` | `/api/auth/register` | Public (rate-limited) | Register `USER` account & receive JWT |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate & receive JWT |
| `POST` | `/api/events` | JWT + `ADMIN` | Create upcoming event |
| `GET` | `/api/events` | JWT | List paginated upcoming events (`includePast=true` for `ADMIN`) |
| `GET` | `/api/events/search` | JWT | Search upcoming events by name, venue, category, date, price |
| `GET` | `/api/events/:id` | JWT | Get event details by UUID |
| `PUT` | `/api/events/:id` | JWT + `ADMIN` | Update event details & seat capacity |
| `DELETE` | `/api/events/:id` | JWT + `ADMIN` | Soft-delete event & cancel confirmed bookings |
| `POST` | `/api/events/:id/add-seats` | JWT + `ADMIN` | Atomically add seats to upcoming event |
| `POST` | `/api/events/:id/book` | JWT | Atomically book tickets with server price snapshot |
| `GET` | `/api/bookings/me` | JWT | List authenticated user's bookings (newest first) |
| `POST` | `/api/bookings/:id/cancel` | JWT (Owner) | Cancel confirmed upcoming booking & restore seats |

---

## 5. Test Report & Coverage

Raw test outputs from real runs are saved in [docs/test-report/backend-test-report.txt](docs/test-report/backend-test-report.txt) and [docs/test-report/frontend-test-report.txt](docs/test-report/frontend-test-report.txt).

### Commands
```bash
# Backend tests + coverage (against real test PostgreSQL)
cd backend
npm run test:coverage
npm run lint

# Frontend component tests + coverage
cd frontend
npm run test:coverage
npm run lint
npm run build
```

### Observed Results (Real Runs)
- **Backend (Jest + Supertest against PostgreSQL 16)**:
  - **16 / 16 test suites passed**, **53 / 53 tests passed** (unit + integration + 20-request booking concurrency + 10-request double-cancel concurrency).
  - **Overall Coverage**: `96.9%` Statements (`469/484`), `75.55%` Branches (`102/135`), `100%` Functions (`101/101`), `96.88%` Lines (`467/482`).
  - **`src/services/`**: `100%` Statements, `91.66%` Branches, `100%` Functions, `100%` Lines (exceeds 90% threshold).
  - **`src/domain/`**: `100%` across all metrics.
  - **ESLint**: `0` errors, `0` warnings.
- **Frontend (Vitest + React Testing Library + MSW)**:
  - **6 / 6 test files passed**, **10 / 10 tests passed** (login validation & server errors, event card states, booking modal quantity limits, My Bookings cancel button visibility & confirmation, admin route guard, dashboard search & clear filters).
  - **ESLint**: `0` errors, `0` warnings; `vite build` succeeds cleanly.

---

## 6. Screenshots

All screenshots below were captured from the live running application (`http://localhost:5173` connected to `http://localhost:4000` and PostgreSQL 16):

| Login Page | Upcoming Events Dashboard |
|---|---|
| ![Login Page](docs/screenshots/login.png) | ![Events Dashboard](docs/screenshots/dashboard.png) |

| Search & Filter | Booking Modal (Quantity Stepper & Live Total) |
|---|---|
| ![Search Results](docs/screenshots/search.png) | ![Booking Modal](docs/screenshots/booking-modal.png) |

| My Bookings (Confirmed + Cancelled) | Admin Panel |
|---|---|
| ![My Bookings](docs/screenshots/my-bookings.png) | ![Admin Panel](docs/screenshots/admin-panel.png) |

| Mobile Responsive View (390×844) |
|---|
| ![Mobile View](docs/screenshots/mobile-view.png) |

---

## 7. My AI Usage

### Tools Used
- **Antigravity** (AI coding pair-programmer in the IDE)
- **Claude Opus, ChatGPT, Gemini Hydrogen**

### How AI Was Used
- **Scaffolding & Boilerplate**: Drafted Express router/controller wiring, Zod validation schemas, Prisma schema structure, Tailwind layout components, and Vitest/MSW test setups.
- **TDD Workflow Assistance**: After specifying each backend requirement and edge case, used Antigravity to follow strict Red-Green-Refactor cycles (generating failing tests first, verifying test failures, implementing minimal code, then refactoring repeated repository SQL projections/row locks).
- **Debugging & Verification**: Investigated test failures against live PostgreSQL (such as Prisma `contains` wildcard behavior and Node 26 `localStorage` in jsdom) and verified end-to-end flows in headless Chrome.

### What I Reviewed & Changed Manually
- Reviewed transactional SQL locking and conditional `UPDATE` predicates (`seats_available >= n`, `status = 'CONFIRMED'`, `starts_at > now`) to ensure race conditions cannot oversell seats or double-restore capacity.
- Verified commit messages, Red-Green-Refactor commit separation, `.env` secret exclusion, and all business-rule edge cases (rule evaluation order on booking, integer minor units, UTC `Clock` checks).
- Verified the running application directly in the browser and updated the AI tool attribution to reflect all tools consulted during the assessment.

### Reflection on AI Impact
- **How AI affected speed and workflow**: Pairing with AI accelerated repetitive boilerplate (Express routes, Zod schemas, Tailwind layouts, test fixtures) so effort stayed focused on transactional invariants, layering boundaries, and edge-case coverage under strict Red-Green-Refactor commits.
- **Mistakes caught during verification**:
  1. Integration tests against real PostgreSQL 16 caught that Prisma's `contains` filter passed `%` through as a SQL `ILIKE` wildcard; replaced it with parameterized `STRPOS(LOWER(col), LOWER($query)) > 0`.
  2. Live server startup caught that `tsconfig.json` (`rootDir: "."`) emitted `dist/src/server.js` instead of `dist/server.js` expected by `npm start`; added `tsconfig.build.json`.
  3. Vitest on Node 26 failed on `localStorage` until an in-memory `Storage` polyfill was wired in `frontend/tests/setupTests.ts`.
  4. Headless Chrome E2E verification caught a missing favicon `404` and stacked toasts overlapping the admin table, leading to an inline SVG favicon and a 2-toast cap.
- **What I learned**: How atomic conditional SQL updates and PostgreSQL `CHECK` constraints outperform read-then-write patterns under concurrency, why injectable `Clock` abstractions keep time-sensitive tests deterministic, and how strict test-first commits catch subtle runtime assumptions early.

---

## 8. `prompts/` Folder

In accordance with the assessment's AI transparency policy, the `prompts/` directory is reserved for the **complete, unedited AI chat history** from every session used to build this project. Do not summarize or alter exported logs; see [prompts/README.txt](prompts/README.txt) for instructions.

---

## 9. Known Limitations & Future Improvements
- **Authentication Transport**: JWT is currently stored in `localStorage` for simple SPA/API separation; moving to `httpOnly` refresh/access cookies with CSRF tokens would harden against XSS.
- **Idempotency Keys**: Client double-submit is prevented in UI state, and adding an optional server-side `Idempotency-Key` store on `POST /api/events/:id/book` would further protect against network retries.
- **Waitlist, Seat Maps & Payment Gateway**: Intentionally omitted to avoid scope creep; these can be layered behind `BookingService` and payment webhooks in future iterations.
- **CI/CD Pipeline**: Adding a GitHub Actions workflow running `docker compose` Postgres, migrations, Jest coverage, Vitest, and ESLint on every PR.
