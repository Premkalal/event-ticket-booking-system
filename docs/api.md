# EventCraft REST API Reference

Base URL: `http://localhost:4000/api`

All authenticated endpoints require `Authorization: Bearer <jwt>`.
All timestamps are **UTC ISO-8601** strings.
All monetary values (`ticketPrice`, `ticketPriceAtBooking`, `totalPrice`, `minPrice`, `maxPrice`) are **integer minor units** (paise for INR; e.g., `149900` = ₹1,499.00).

## Standard Error Format

```json
{
  "error": {
    "code": "SEATS_UNAVAILABLE",
    "message": "Only 3 seats left",
    "details": []
  }
}
```

| HTTP Status | Error Codes |
|---|---|
| `400` | `VALIDATION_ERROR`, `INVALID_JSON` |
| `401` | `UNAUTHORIZED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS` |
| `403` | `FORBIDDEN` |
| `404` | `NOT_FOUND`, `EVENT_NOT_FOUND`, `BOOKING_NOT_FOUND` |
| `409` | `DUPLICATE_EMAIL`, `DUPLICATE_EVENT_CODE`, `SEATS_UNAVAILABLE`, `SEATS_CONFLICT`, `EVENT_ALREADY_STARTED`, `ALREADY_CANCELLED`, `BOOKING_NOT_CANCELLABLE` |
| `429` | `RATE_LIMIT_EXCEEDED` |
| `500` | `INTERNAL_SERVER_ERROR` |

---

## Health

### `GET /api/health`
Public liveness and PostgreSQL connectivity check.

**Response `200`**
```json
{
  "status": "ok",
  "database": "connected"
}
```

---

## Authentication (`/api/auth`)

Rate-limited in non-test environments (`30` requests per 15 minutes per IP -> `429 RATE_LIMIT_EXCEEDED`).

### `POST /api/auth/register`
Creates a `USER` account (any `role` in request body is ignored).

**Request**
```json
{
  "name": "Priya Nair",
  "email": "priya@example.com",
  "password": "Password123"
}
```
Validation: `name` (2–100 chars), `email` (valid email, stored lowercase), `password` (>= 8 chars with at least 1 letter and 1 number).

**Response `201`**
```json
{
  "user": {
    "id": "uuid",
    "name": "Priya Nair",
    "email": "priya@example.com",
    "role": "USER",
    "createdAt": "2026-12-12T15:00:00.000Z"
  },
  "token": "<jwt>"
}
```

### `POST /api/auth/login`
Returns identical `401 INVALID_CREDENTIALS` (`"Invalid credentials"`) for both unknown emails and wrong passwords, using constant-time bcrypt comparison.

**Request**
```json
{
  "email": "priya@example.com",
  "password": "Password123"
}
```

**Response `200`**: Same shape as register (`user` + `token`).

---

## Events (`/api/events`) — JWT Required

### `POST /api/events` (`ADMIN` only)
Creates a new upcoming event (`startsAt` must be in the future; `eventCode` normalized uppercase/trimmed matching `^[A-Z0-9-]{3,20}$`).

**Request**
```json
{
  "eventCode": "INDIE-2027",
  "name": "Indie Horizon Live",
  "venue": "Phoenix Marketcity Amphitheatre, Pune",
  "category": "CONCERT",
  "startsAt": "2027-02-14T14:00:00.000Z",
  "ticketPrice": 149900,
  "totalSeats": 200
}
```

**Response `201`**
```json
{
  "event": {
    "id": "uuid",
    "eventCode": "INDIE-2027",
    "name": "Indie Horizon Live",
    "venue": "Phoenix Marketcity Amphitheatre, Pune",
    "category": "CONCERT",
    "startsAt": "2027-02-14T14:00:00.000Z",
    "ticketPrice": 149900,
    "totalSeats": 200,
    "seatsAvailable": 200,
    "soldOut": false,
    "started": false,
    "createdAt": "2026-12-12T15:00:00.000Z",
    "updatedAt": "2026-12-12T15:00:00.000Z"
  }
}
```

### `GET /api/events`
Lists upcoming non-deleted events sorted ascending by `startsAt`.
- Query params: `page` (default `1`), `pageSize` (default `12`, max `100`), `includePast` (`true`/`false`, honored only for `ADMIN`).

**Response `200`**
```json
{
  "events": [ ... ],
  "pagination": {
    "page": 1,
    "pageSize": 12,
    "total": 5,
    "totalPages": 1
  }
}
```

### `GET /api/events/search`
Searches **upcoming, non-deleted** events matching all provided filters (`AND`). Registered before `/:id`. Treats `%`, `_`, and quotes literally via `STRPOS`.
- Query params: `name`, `venue`, `category` (`CONCERT|CONFERENCE|SPORTS|THEATRE|OTHER`), `dateFrom`, `dateTo`, `minPrice`, `maxPrice`, `page`, `pageSize`.
- Validates `dateFrom <= dateTo` and `minPrice <= maxPrice` (`400` otherwise).

### `GET /api/events/:id`
Returns `200 { event }`, `400` for malformed UUID, or `404` for missing/soft-deleted event.

### `PUT /api/events/:id` (`ADMIN` only)
Partial or full update.
- Enforces `eventCode` uniqueness excluding self (`409 DUPLICATE_EVENT_CODE`).
- Rejects reducing `totalSeats` below booked seats (`409 SEATS_CONFLICT`) and adjusts `seatsAvailable` consistently.
- Rejects editing `startsAt` on already-started events (`409 EVENT_ALREADY_STARTED`).
- Price changes do not affect existing bookings.

### `DELETE /api/events/:id` (`ADMIN` only)
Soft-deletes the event (`deletedAt` set) and cancels all `CONFIRMED` bookings for it in the same transaction. Returns `404` if already deleted.

**Response `200`**
```json
{
  "message": "Event deleted",
  "cancelledBookingsCount": 2
}
```

### `POST /api/events/:id/add-seats` (`ADMIN` only)
Atomically increments `totalSeats` and `seatsAvailable` for an upcoming event.

**Request**: `{ "seats": 50 }` (integer `1..100000`).

---

## Bookings — JWT Required

### `POST /api/events/:id/book`
Reserves tickets atomically (`UPDATE events SET seats_available = seats_available - n WHERE ... AND seats_available >= n`). Both `USER` and `ADMIN` roles may book.

**Enforced rule order**:
1. Event exists & not deleted -> else `404`
2. Event has not started -> else `409 EVENT_ALREADY_STARTED`
3. `tickets` is a whole number >= 1 -> else `400 VALIDATION_ERROR`
4. `tickets <= seatsAvailable` -> else `409 SEATS_UNAVAILABLE`
5. Atomic decrement + booking creation with `ticketPriceAtBooking` snapshot & server-computed `totalPrice` -> `201 { booking }`

### `GET /api/bookings/me`
Lists the authenticated user's bookings newest-first, paginated (`page`, `pageSize`), with `cancellable` flag and event summary.

### `POST /api/bookings/:id/cancel`
Cancels an owner's `CONFIRMED` booking before event start (`UPDATE bookings SET status = 'CANCELLED' WHERE ... AND status = 'CONFIRMED'`), restoring seats atomically.
- Non-owner -> `403 FORBIDDEN`
- Missing booking -> `404 BOOKING_NOT_FOUND`
- Already cancelled -> `409 ALREADY_CANCELLED`
- Event started -> `409 EVENT_ALREADY_STARTED`
