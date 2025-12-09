# Orders API

A production-ready RESTful API for managing **orders** with:

- **PostgreSQL** persistence and migrations via `schema.sql`
- **Multi-tenancy** via `X-Tenant-Id` header
- **Idempotent order creation** using `Idempotency-Key`
- **Optimistic locking** with HTTP `If-Match` and versioning
- **Outbox pattern** for order closed events
- **Keyset pagination** for listing orders
- **Jest + Supertest** integration tests
- **Docker + docker-compose** for local development

This project is implemented in **Node.js (Express)** using the `pg` library.

---

## Tech Stack

- **Language**: Node.js (JavaScript)
- **Framework**: Express
- **Database**: PostgreSQL 15
- **DB Access**: `pg` (connection pool)
- **Validation**: Joi
- **Testing**: Jest, Supertest
- **Containerization**: Docker, docker-compose

---

## Project Structure

```text
src/
  app.js                 # Express app wiring (middleware, routers)
  index.js               # Server bootstrap (listens on PORT)
  config.js              # Configuration (PORT, DATABASE_URL, dotenv)
  db.js                  # Postgres pool setup
  controllers/
    ordersController.js  # Business logic for order lifecycle
    authController.js    # /auth/register and /auth/login handlers
    tasksController.js   # /tasks CRUD handlers
  repositories/
    ordersRepo.js        # SQL queries for orders, outbox, idempotency
    usersRepo.js         # SQL queries for users (auth)
    tasksRepo.js         # SQL queries for tasks
  routes/
    orders.js            # /orders routes
    auth.js              # /auth routes
    tasks.js             # /tasks routes
  middlewares/
    tenant.js            # Reads and validates X-Tenant-Id header
    idempotency.js       # Idempotency-Key handling
    auth.js              # JWT Authorization: Bearer <token>
    errorHandler.js      # Centralized error handling
  service/
    orders.js            # (optional service helpers, not required by routes)
  utils/
    cursor.js            # Base64 cursor encode/decode for pagination

test/
  orders.int.test.js     # Integration tests for orders API
  # (auth/tasks tests can be added similarly)

schema.sql               # Database schema and indexes
Dockerfile
docker-compose.yml       # Local Postgres + API
package.json
README.md
```

---

## Database Schema

`schema.sql` creates the following tables in Postgres:

### `orders`

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `tenant_id TEXT NOT NULL`
- `status TEXT NOT NULL CHECK (status IN ('draft','confirmed','closed'))`
- `version INT NOT NULL DEFAULT 1`
- `total_cents INT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

Index:

- `orders_tenant_created_idx` on `(tenant_id, created_at DESC, id DESC)`

### `outbox`

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `event_type TEXT NOT NULL`
- `order_id UUID NOT NULL`
- `tenant_id TEXT NOT NULL`
- `payload JSONB NOT NULL`
- `published_at TIMESTAMPTZ NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

### `idempotency_keys`

- `tenant_id TEXT NOT NULL`
- `key TEXT NOT NULL`
- `response_json JSONB NOT NULL`
- `body_hash TEXT NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Primary key**: `(tenant_id, key)`

There is also a trigger `set_timestamp` that automatically updates `updated_at` on `orders` rows.

### `users`

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `email VARCHAR(255) UNIQUE NOT NULL`
- `password_hash VARCHAR(255) NOT NULL`
- `name VARCHAR(255) NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

### `tasks`

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `title VARCHAR(255) NOT NULL`
- `description TEXT NULL`
- `status VARCHAR(32) NOT NULL CHECK (status IN ('pending','in_progress','completed'))`
- `due_date TIMESTAMPTZ NULL`
- `priority VARCHAR(16) NULL CHECK (priority IN ('low','medium','high'))`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

Indexes:

- `tasks_user_status_idx` on `(user_id, status)`
- `tasks_user_due_idx` on `(user_id, due_date)`

---

## Running the Project

### 1. Prerequisites

- Docker & docker-compose
- Node.js (only needed if you want to run tests or run the API outside Docker)

### 2. Start Services with Docker

From the project root:

```bash
docker-compose up -d
```

This starts:

- **Postgres** at `localhost:5433` (host) → container `db:5432`
- **API** at `http://localhost:3000`

You can see status with:

```bash
docker-compose ps
```

### 3. Environment Variables

Configuration is loaded via `dotenv` in `src/config.js` for local runs, and via
`docker-compose.yml` for containers.

Key variables:

- `PORT` – HTTP port for the API (default 3000)
- `DATABASE_URL` – Postgres connection string
  - Local dev (host): `postgresql://postgres:postgres@localhost:5433/orders_db`
  - In Docker: `postgresql://postgres:postgres@db:5432/orders_db`
- `JWT_SECRET` – secret used to sign JWTs for the auth module

See `.env` for a sample local configuration.

### 3. Run Database Schema (if needed)

If the container DB is new, run the schema against it. From the host:

```bash
export DATABASE_URL=postgresql://postgres:postgres@localhost:5433/orders_db
npm run migrate
```

This executes `schema.sql` on the configured database.

### 4. Running the API Locally (optional)

If you want to run the API with Node on your host instead of inside Docker:

1. Make sure **no other service** is listening on port `3000` (the dockerized API or another process).
2. Set `DATABASE_URL` to point at Postgres (e.g. the Docker DB on `5433`).

```bash
export DATABASE_URL=postgresql://postgres:postgres@localhost:5433/orders_db
npm install
npm start
```

The API will be available at `http://localhost:3000`.

> When using docker-compose, you typically **do not** need to run `npm start` on the host because the API already runs inside the `api` container.

---

## API Usage

Base URL: `http://localhost:3000`

All endpoints are **tenant-scoped** and require:

- Header: `X-Tenant-Id: <tenant-id>`

### Error Model

Non-2xx responses follow:

```json
{
  "code": "error_code",
  "message": "Human readable message"
}
```

Typical codes: `invalid_request`, `not_found`, `conflict`, `internal_error`.

---

## Endpoints

### 1. Create Order (Idempotent)

**POST** `/orders`

Headers:

- `X-Tenant-Id: tenant-1`
- `Content-Type: application/json`
- `Idempotency-Key: <unique-key>` (required)

Body:

- Currently, the API creates a **draft** order; the body is not used. You can send `{}`.

**Response `201 Created`:**

```json
{
  "id": "156ed506-3072-4d05-8650-33ec0dde25eb",
  "tenantId": "tenant-1",
  "status": "draft",
  "version": 1,
  "createdAt": "2025-12-08T12:16:31.275Z",
  "totalCents": null
}
```

If the same `Idempotency-Key` is sent again with the same body within the defined window, the cached response is returned.

### 2. Confirm Order (Optimistic Locking)

**PATCH** `/orders/:id/confirm`

Headers:

- `X-Tenant-Id: tenant-1`
- `Content-Type: application/json`
- `If-Match: "<version>"` (required; note the quotes around the number)

Body:

```json
{
  "totalCents": 1500
}
```

Behavior:

- Loads the order row with a `SELECT ... FOR UPDATE`.
- Verifies `version` matches the `If-Match` header.
- Ensures status is `draft`.
- Updates status to `confirmed`, sets `total_cents`, and increments `version`.

**Response `200 OK`:**

```json
{
  "id": "...",
  "status": "confirmed",
  "version": 2,
  "totalCents": 1500
}
```

**Error cases:**

- `400 invalid_request` – missing `If-Match`, invalid version, or invalid state (not in `draft`).
- `404 not_found` – order not found for this tenant.
- `409 conflict` – stale version (optimistic lock failure).

### 3. Close Order (Outbox Pattern)

**POST** `/orders/:id/close`

Headers:

- `X-Tenant-Id: tenant-1`

Behavior:

- Locks the order row.
- Ensures status is `confirmed`.
- Sets status to `closed`, increments `version`.
- Inserts an event into the `outbox` table with type `orders.closed`.

**Response `200 OK`:**

```json
{
  "id": "...",
  "status": "closed",
  "version": 3
}
```

**Error cases:**

- `400 invalid_request` – order not in `confirmed` state.
- `404 not_found` – order not found for this tenant.

### 4. List Orders (Keyset Pagination)

**GET** `/orders`

Headers:

- `X-Tenant-Id: tenant-1`

Query parameters:

- `limit` – optional, max number of items to return (default 10, max 100).
- `cursor` – optional, opaque cursor from previous response for keyset pagination.

**Response `200 OK`:**

```json
{
  "items": [
    {
      "id": "...",
      "tenantId": "tenant-1",
      "status": "closed",
      "version": 3,
      "totalCents": 1500,
      "createdAt": "..."
    }
  ],
  "nextCursor": null
}
```

- If more rows are available than `limit`, `nextCursor` is a Base64-encoded value representing `(created_at, id)` of the last item.
- Clients pass `cursor=<nextCursor>` on the next request to continue the listing.

**Error cases:**

- `400 invalid_request` – invalid `limit` or malformed `cursor`.
---

## Task Management API (Users + Tasks + JWT)

In addition to the Orders API, this project exposes a simple **Task Management
API** with users, JWT authentication, and per-user task CRUD.

### Authentication

#### POST `/auth/register`

Registers a new user.

Headers:

- `Content-Type: application/json`

Body:

```json
{
  "email": "user@example.com",
  "password": "secure123",
  "name": "John Doe"
}
```

Response `201 Created`:

```json
{
  "id": "...",
  "email": "user@example.com",
  "name": "John Doe",
  "createdAt": "2025-12-08T14:21:57.245Z"
}
```

#### POST `/auth/login`

Exchanges credentials for a JWT.

Headers:

- `Content-Type: application/json`

Body:

```json
{
  "email": "user@example.com",
  "password": "secure123"
}
```

Response `200 OK`:

```json
{
  "token": "<jwt_token>",
  "user": {
    "id": "...",
    "email": "user@example.com",
    "name": "John Doe"
  }
}
```

The token is a Bearer JWT to be used with all `/tasks` endpoints.

### Tasks (JWT Protected)

All task endpoints require:

- Header: `Authorization: Bearer <jwt_token>`

#### POST `/tasks` – Create Task

Headers:

- `Authorization: Bearer <jwt>`
- `Content-Type: application/json`

Body:

```json
{
  "title": "Complete project",
  "description": "Finish the task management API",
  "status": "pending",
  "dueDate": "2025-12-31T23:59:59Z",
  "priority": "high"
}
```

Response `201 Created` – full task object with `id`, timestamps, etc.

#### GET `/tasks` – List Tasks

Headers:

- `Authorization: Bearer <jwt>`

Query params (optional):

- `status`: `pending | in_progress | completed`
- `priority`: `low | medium | high`

Response `200 OK`:

```json
{
  "items": [
    {
      "id": "...",
      "title": "Complete project",
      "description": "Finish the task management API",
      "status": "pending",
      "dueDate": "2025-12-31T23:59:59Z",
      "priority": "high",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ],
  "total": 1
}
```

Tasks are always filtered by the authenticated user (`user_id` from the JWT).

#### GET `/tasks/{id}` – Get Task by ID

Headers:

- `Authorization: Bearer <jwt>`

Response `200 OK` – task object.

If the task does not exist or belongs to a different user:

- `404 { "code": "not_found", "message": "task not found" }`

#### PATCH `/tasks/{id}` – Update Task

Headers:

- `Authorization: Bearer <jwt>`
- `Content-Type: application/json`

Body: any subset of valid fields, e.g.:

```json
{
  "title": "Updated title",
  "status": "in_progress"
}
```

Response `200 OK` – updated task.

Errors:

- `400 invalid_request` – invalid status/priority or empty body.
- `404 not_found` – task not found or not owned by user.

#### DELETE `/tasks/{id}` – Delete Task

Headers:

- `Authorization: Bearer <jwt>`

Response:

- `204 No Content` on success.
- `404 not_found` if task not found or not owned by user.

---

## Example cURL Sequence

### 1. Create a Draft Order

```bash
curl -X POST http://localhost:3000/orders \
  -H 'X-Tenant-Id: tenant-1' \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: create-order-1' \
  -d '{}'
```

### 2. Confirm the Order

```bash
curl -X PATCH http://localhost:3000/orders/<orderId>/confirm \
  -H 'X-Tenant-Id: tenant-1' \
  -H 'Content-Type: application/json' \
  -H 'If-Match: "1"' \
  -d '{"totalCents":1500}'
```

Replace `<orderId>` with the `id` from the create response and `"1"` with the returned `version`.

### 3. Close the Order

```bash
curl -X POST http://localhost:3000/orders/<orderId>/close \
  -H 'X-Tenant-Id: tenant-1'
```

### 4. List Orders

```bash
curl -X GET 'http://localhost:3000/orders?limit=10' \
  -H 'X-Tenant-Id: tenant-1'
```

---

## Testing

Install dev dependencies (already in `package.json`):

```bash
npm install
```

The integration tests expect a PostgreSQL instance reachable at the same
`DATABASE_URL` used by the app. With the provided `docker-compose.yml`,
Postgres is exposed on **localhost:5433**:

```bash
export DATABASE_URL=postgresql://postgres:postgres@localhost:5433/orders_db
npm test
```

`orders.int.test.js` exercises the main order flows:

- Creating a draft order (idempotent create)
- Confirming an order with optimistic locking
- Closing an order and writing to the outbox
- Listing orders with pagination
- Error cases (missing headers, invalid state transitions, stale versions, etc.)

---

## Notes & Future Improvements

- Add structured logging and correlation IDs for better observability.
- Add health check endpoint (e.g. `GET /health`) for readiness/liveness.
- Extend the domain (e.g. order lines, payments) or integrate with message brokers consuming from the `outbox` table.
- Add OpenAPI/Swagger documentation for easier client integration.
