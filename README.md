# NovaCart

A complete full-stack e-commerce web application — premium light-theme storefront, DB-persisted cart, transactional checkout with simulated payments, customer order dashboard, and a separate admin back office with live statistics.

Built for **Thiranex Full Stack Development Internship — Task 3**.

---

## Table of contents

- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
- [Demo credentials](#demo-credentials)
- [Features](#features)
- [REST API](#rest-api)
- [Testing](#testing)
- [Quality gates](#quality-gates)
- [Security measures](#security-measures)
- [Documentation set](#documentation-set)
- [Deployment](#deployment)
- [Requirement checklist](#requirement-checklist)
- [Known limitations](#known-limitations)

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router v7 · lucide-react · react-hook-form + zod |
| Backend | Node.js · Express 5 · TypeScript (REST API) |
| Database | PostgreSQL 17 · Prisma ORM 6 (migrations + seed) |
| Auth | JWT (7-day) in **httpOnly cookie** · bcryptjs · RBAC (USER / ADMIN) · CSRF header · rate limiting |
| Testing | Vitest + Supertest (backend integration) · Vitest + Testing Library (frontend unit) · Playwright (e2e) |
| Tooling | ESLint 9 (flat config) · Prettier · Git / GitHub |

## Repository layout

```
novacart/
├── frontend/            React SPA (src: components, pages, layouts, context, services, …)
├── backend/             Express API (src: routes, middleware, lib; prisma: schema, migrations, seed)
├── docs/                API contract, endpoint reference, diagrams, report, Postman collection,
│                        requirement checklist, viva Q&A, demo script
├── screenshots/         Desktop & mobile screenshots
├── docker-compose.yml   Optional local PostgreSQL (alternative to an existing install)
├── package.json         Root scripts (dev, build, lint, test, db:migrate, db:seed, …)
└── .env.example         Environment template (no secrets committed)
```

## Quick start

**Prerequisites:** Node.js ≥ 20, npm ≥ 10, PostgreSQL ≥ 15 (or Docker).

```bash
# 1. Clone and install
git clone <repo-url> novacart && cd novacart
npm install && npm --prefix backend install && npm --prefix frontend install

# 2. Database — pick ONE option:
#    a) Docker (from repo root):
docker compose up -d
#    b) Existing local PostgreSQL: create a database and user, then point DATABASE_URL at it.

# 3. Configure the environment
cp backend/.env.example backend/.env        # Windows: Copy-Item backend\.env.example backend\.env
#    edit backend/.env → set DATABASE_URL, JWT_SECRET, CORS_ORIGINS

# 4. Create schema + seed demo data (35 products, demo customer, dev-only admin, sample orders)
npm run db:migrate
npm run db:seed

# 5. Run both apps (API :4000, UI :5173)
npm run dev
```

Open **http://localhost:5173** — the Vite dev server proxies `/api` to the API, so cookies work same-origin.

## Demo credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| Customer (demo) | `demo@novacart.dev` | `demo12345` | 4 sample orders (delivered / shipped / placed / cancelled) + cart |
| Admin (**dev-only**) | `admin@novacart.dev` | `admin12345` | Seeded **only when `NODE_ENV ≠ production`** |

Register a fresh customer any time from the UI.

## Features

**Storefront**
- Catalog with **search** (name/description), **category filter**, **min/max price filter**, **sort** (newest / price ↑ / price ↓), and **pagination** — all reflected in the URL.
- Product detail: image gallery, specifications table, stock badge, quantity stepper, related products.
- Home: hero, shop-by-category, featured products, new arrivals, free-shipping banner (₹999 threshold).

**Cart & checkout**
- Cart persisted in the database for signed-in users; guests get a localStorage cart that **merges into the server cart on login**.
- Stock-limited quantities with clear `"Only N left in stock"` errors.
- Checkout: address form with field-level validation, **Cash on Delivery** or **Demo Payment (simulated — no real charge, no card data ever collected)**, idempotency key so retries never duplicate an order.
- Server-side pricing: subtotal, shipping (free ≥ ₹999, else ₹79), total — always computed from DB prices.
- Order reference `NC-<yymmdd>-<6 hex>`.

**Customer dashboard**
- Profile editing (name / phone), order history with status filter + pagination, order detail with **status timeline** (Placed → Confirmed → Processing → Shipped → Delivered, or Cancelled), **cancel** while the order is Placed/Confirmed (stock restored).

**Admin dashboard** (separate protected area)
- Stat cards **computed live from the database**: products, customers, orders, pending, delivered, revenue (Σ delivered orders) — plus recent orders and low-stock alerts (≤ 10 units).
- Product CRUD (create / edit / **archive** — never a hard delete), category CRUD (blocked with 409 while active products reference the category).
- Order management: search by reference/customer, status filter, validated status transitions, notes, full history timeline, stock restored on cancel.
- Customer management: search, order count, lifetime spend, per-customer detail with their orders.

**UX**
- Original premium light theme (off-white `#FAFAF8`, charcoal `#171717`, blue `#2563EB` accent) — no purple gradients, no emoji icons, no fake reviews or placeholder content.
- Skeleton loaders, empty states, error states with retry, toasts, confirmation dialogs, visible focus rings, `prefers-reduced-motion` support, fully responsive desktop → mobile.

## REST API

Base URL (dev): `http://localhost:4000/api` — full reference in [`docs/api.md`](docs/api.md), machine-readable contract in [`docs/api-contract.md`](docs/api-contract.md), importable collection in [`docs/postman-collection.json`](docs/postman-collection.json).

| Group | Endpoints |
|---|---|
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `PATCH /auth/profile` |
| Products | `GET /products` · `GET /products/:id` · `POST /products` · `PATCH /products/:id` · `DELETE /products/:id` (admin) |
| Categories | `GET /categories` · `POST /categories` · `PATCH /categories/:id` · `DELETE /categories/:id` (admin) |
| Cart | `GET /cart` · `POST /cart/items` · `PATCH /cart/items/:id` · `DELETE /cart/items/:id` |
| Orders | `POST /orders` · `GET /orders/my-orders` · `GET /orders/:id` · `PATCH /orders/:id/cancel` |
| Admin | `GET /admin/dashboard` · `GET /admin/orders` · `GET /admin/orders/:id` · `PATCH /admin/orders/:id/status` · `GET /admin/users` · `GET /admin/users/:id` · `GET /admin/products` |
| Health | `GET /health` |

Conventions: `{ success, data }` envelopes, `{ success: false, error: { message, details? } }` errors, `page/limit` pagination with `total/totalPages`, zod validation with field-level `details[]`.

## Testing

```bash
npm --prefix backend test            # Vitest + Supertest integration suite
npm --prefix frontend test           # Vitest + Testing Library unit tests
cd frontend && npx playwright test   # Playwright e2e smoke (Chromium)
```

- **Backend: 37/37 integration tests passing** (Vitest + Supertest) ? auth/RBAC/CSRF, catalog search/filter/sort/pagination, cart ownership and stock limits, checkout (server-side pricing, stock decrement, idempotency, cancellation with stock restore), concurrency (two buyers, one last unit), and admin stats/transitions/customers. Dashboard numbers are re-computed directly against the DB in tests.
- **Frontend: 18/18 unit tests passing** (Vitest + Testing Library) ? currency/INR formatting, shipping rule, quantity stepper, password input.
- **Playwright:** e2e smoke executed against the running app (Chrome channel) and desktop + mobile screenshots captured in `screenshots/`. A rate-limit issue exposed during e2e (limiter applied to `/auth/me`) was fixed by scoping the limiter to login/register only.
- Tests run against a **separate database** (`novacart_test`), recreated and re-seeded before every run (`backend/src/test/globalSetup.ts`).

## Quality gates

```bash
npm run lint         # ESLint (flat config) across backend + frontend
npm run typecheck    # tsc --noEmit for both apps
npm run build        # production builds for both apps
```

All gates are green — see [Known limitations](#known-limitations) for anything outstanding.

## Security measures

- **Server-side price calculation** — client payloads never contain trusted prices; totals recomputed from the DB inside the checkout transaction.
- **Negative-stock prevention** — conditional `UPDATE … SET stock = stock - qty WHERE stock >= qty` inside a transaction; on `count = 0` the whole checkout rolls back with a clear 409.
- **Cross-user protection** — cart items are scoped to their owner; another user's order returns **404** (existence is not leaked); admin routes require the `ADMIN` role.
- **Auth** — JWT in an httpOnly, SameSite=Lax cookie (`Secure` in production); bcrypt (10 rounds); generic login errors (no user enumeration); auth endpoints rate-limited to 10 req/15 min/IP, global 500 req/15 min/IP.
- **CSRF** — cookie-authenticated mutations require `X-Requested-With: XMLHttpRequest`, which cross-site forms cannot set; bearer-token requests (Postman/tests) are exempt.
- **Headers & CORS** — helmet security headers, restricted CORS allow-list with credentials, `x-powered-by` disabled, JSON body size capped.
- **No secrets in Git** — `.env` ignored, only `.env.example` committed; the admin account is seeded only in development; simulated payments are clearly labeled and **no real card data is ever accepted**.

## Documentation set

| Document | Purpose |
|---|---|
| [`docs/api-contract.md`](docs/api-contract.md) | Authoritative API contract (source of truth) |
| [`docs/api.md`](docs/api.md) | Full REST endpoint reference |
| [`docs/postman-collection.json`](docs/postman-collection.json) | Importable Postman collection |
| [`docs/architecture.md`](docs/architecture.md) | Architecture, **ER diagram**, checkout workflow sequence diagram |
| [`docs/report.md`](docs/report.md) | Short project report |
| [`docs/requirement-checklist.md`](docs/requirement-checklist.md) | Requirement-by-requirement compliance list |
| [`docs/viva-qa.md`](docs/viva-qa.md) | Viva Q&A (25 questions) |
| [`docs/demo-script.md`](docs/demo-script.md) | 2-minute demo script |
| [`screenshots/`](screenshots/) | Desktop & mobile screenshots |

## Deployment

**Status: configured, not yet verified live** (no live URL is claimed until deployed and tested end-to-end).

A Render Blueprint is included (`render.yaml`) for: **novacart-api** (Node web service) + **novacart-db** (PostgreSQL) + **novacart-web** (static site with `/api/*` rewrite).

### Step-by-step (requires your Render account ? do this yourself)

1. Sign in to [render.com](https://render.com) with your GitHub account (the one that owns `anusuya-06/novacart`).
2. In Render, click **New + ? Blueprint** and select the `anusuya-06/novacart` repo. Render will read `render.yaml`.
3. Review the services it proposes (API web service, static site, Postgres). Confirm/create.
4. Set the environment variables that are marked `sync: false`:
   - `CORS_ORIGINS` = your frontend origin (e.g. `https://novacart-web.onrender.com`)
   - Confirm `COOKIE_SECURE=true`, `NODE_ENV=production`, and a strong `JWT_SECRET` (Render can generate it).
5. Deploy. The API build runs `prisma migrate deploy` + `npm run db:seed` (the admin user is **not** created in production).
6. Update the static site's rewrite destination in `render.yaml` (or Render dashboard) so `/api/*` points to your actual API URL, then redeploy the static site.
7. Verify end-to-end: register/login, browse, add to cart, place a demo order, confirm it appears in My Orders. Only then record the live URL here.

> **Note:** Do not share your Render password/API key in chat. The repo contains no secrets.

## Requirement checklist

A detailed requirement-by-requirement list with implementation pointers lives in [`docs/requirement-checklist.md`](docs/requirement-checklist.md).

## Known limitations

- **Deployment:** not yet verified live — instructions above are ready, but no live URL is claimed until it has been tested end-to-end.
- **Payments:** intentionally simulated (COD + labeled demo payment). No real payment gateway, by assignment rules.
- **Email:** order confirmations are shown in-app only; no transactional email is sent.
- **Local database:** the development environment uses a standalone PostgreSQL 17 instance on port **5433** (databases `novacart` / `novacart_test`); `docker-compose.yml` provides the same setup via Docker on machines that prefer it.
- **Tutorial video** referenced in the assignment (`youtu.be/kIOTtRf9Drk`) was not accessible at build time; the implementation follows the written brief directly.

---

MIT © Anusuya Devi
