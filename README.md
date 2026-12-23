# NovaCart

A complete full-stack e-commerce web application — premium light-theme storefront, DB-persisted cart, transactional checkout with simulated payments, customer order dashboard, and a separate admin back office with live statistics.

Built for **Thiranex Full Stack Development Internship — Task 3**. The backend is **PHP 8.3 + MySQL (PDO)** serving the same `/api` contract as the original Express/Prisma version, so the React frontend works unchanged.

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
| Backend | **PHP 8.3** · plain PHP front controller (no framework, **no Composer**) · PDO MySQL with prepared statements |
| Database | **MySQL 8+** (InnoDB, utf8mb4) · plain SQL schema + idempotent PHP seed |
| Auth | JWT (HS256, 7-day) in **httpOnly cookie** (+ `Authorization: Bearer`) · bcrypt (`password_hash`) · RBAC (USER / ADMIN) · CSRF header · MySQL-backed rate limiting |
| Testing | PHP + curl HTTP integration suite (backend) · Vitest + Testing Library (frontend unit) · Playwright (e2e) |
| Tooling | ESLint 9 (flat config) · Prettier · Docker · Git / GitHub |

> **History note:** the original backend for this task was Node.js + Express + Prisma + PostgreSQL. It was rebuilt in PHP 8.3 + MySQL at the user's request while keeping the exact REST contract, DTOs, error messages and status codes. The Express version remains in Git history.

## Repository layout

```
novacart/
├── frontend/            React SPA (src: components, pages, layouts, context, services, …; e2e: Playwright)
├── backend/             PHP 8.3 API
│   ├── public/          index.php (front controller) · router.php (php -S) · .htaccess (Apache)
│   ├── src/             Config, Database (PDO), Request, Response, Auth, RateLimiter, Validator,
│   │                    Serialize, Router, Util, Controllers/{Auth,Product,Category,Cart,Order,Admin}
│   ├── database/        schema.sql · migrate.php · seed.php · seed-products.json
│   ├── tests/           run.php (runner) · harness.php · cases/{auth,products,cart,orders,admin}.php
│   ├── Dockerfile       php:8.3-cli-alpine + pdo_mysql; migrate + seed + serve
│   └── .env.example     Environment template (copy to backend/.env)
├── docs/                API contract, endpoint reference, diagrams, report, Postman collection,
│                        requirement checklist, viva Q&A, demo script
├── screenshots/         Desktop & mobile screenshots
├── docker-compose.yml   Optional local MySQL 8.4 on port 3307
├── render.yaml          Render Blueprint (Docker API + static frontend; external MySQL)
├── package.json         Root scripts (dev, test, db:migrate, db:seed, …)
└── .env.example         Environment template (same values as backend/.env.example)
```

## Quick start

**Prerequisites**

- **PHP ≥ 8.3** with extensions `pdo_mysql`, `mbstring`, `openssl`, `curl` (curl is used by the test suite) — `php -v` should work from your terminal. On Windows: `winget install PHP.PHP.8.3`, then enable the extensions in `php.ini`.
- **MySQL ≥ 8.0** (or Docker) — either `docker compose up -d` (MySQL 8.4 on host port **3307**) or your own MySQL server.
- **Node.js ≥ 20** and npm ≥ 10 (frontend only).

> **Windows Command Prompt users:** lines starting with `#` in the blocks below are comments — do not paste them into `cmd.exe`. Run everything from the repo root (e.g. `cd /d "D:\path\to\novacart"`, where `package.json` lives), and open a **new** terminal window after installing PHP so `php` is on your `PATH` (`where php` should print a path).

```bash
# 1. Clone and install the frontend tooling
git clone <repo-url> novacart && cd novacart
npm install && npm --prefix frontend install

# 2. Database — pick ONE option:
#    a) Docker (from repo root) — MySQL on 127.0.0.1:3307, credentials match .env.example:
docker compose up -d
#    b) Existing local MySQL: create a database and user, e.g.
#       CREATE DATABASE novacart CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
#       CREATE USER 'novacart'@'%' IDENTIFIED BY 'novacart_dev_password';
#       GRANT ALL PRIVILEGES ON novacart.* TO 'novacart'@'%';

# 3. Configure the environment (loaded from backend/.env)
cp .env.example backend/.env           # Windows: Copy-Item .env.example backend\.env
#    edit backend/.env → DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD,
#    a strong JWT_SECRET (≥16 chars), CORS_ORIGINS, COOKIE_SECURE=false for local HTTP

# 4. Create the schema + seed demo data (35 products, demo customer, dev-only admin, sample orders)
npm run db:migrate                     # php backend/database/migrate.php   (add --fresh via `npm run db:migrate:fresh` to reset)
npm run db:seed                        # php backend/database/seed.php

# 5. Run both apps (PHP API on :4000, Vite UI on :5173)
npm run dev
```

Open **http://localhost:5173** — the Vite dev server proxies `/api` to `http://127.0.0.1:4000`, so cookies work same-origin.

Running the API on its own: `npm run dev:backend` (equivalent to `php -S 127.0.0.1:4000 -t backend/public backend/public/router.php`). `GET http://127.0.0.1:4000/api/health` should return `{"success":true,"data":{"status":"ok","uptime":0}}`.

> **Apache / shared hosting:** point the document root at `backend/public` — `public/.htaccess` rewrites every non-file request to `index.php` and forwards the `Authorization` header. nginx + php-fpm works the same way (`try_files $uri /index.php?$query_string;`).

## Demo credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| Customer (demo) | `demo@novacart.dev` | `demo12345` | 4 sample orders (delivered / shipped / placed / cancelled) + cart |
| Admin (**dev-only**) | `admin@novacart.dev` | `admin12345` | Seeded **only when `APP_ENV != production`** |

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

Base URL (dev): `http://127.0.0.1:4000/api` — full reference in [`docs/api.md`](docs/api.md), machine-readable contract in [`docs/api-contract.md`](docs/api-contract.md), importable collection in [`docs/postman-collection.json`](docs/postman-collection.json).

| Group | Endpoints |
|---|---|
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `PATCH /auth/profile` |
| Products | `GET /products` · `GET /products/:id` · `POST /products` · `PATCH /products/:id` · `DELETE /products/:id` (admin) |
| Categories | `GET /categories` · `POST /categories` · `PATCH /categories/:id` · `DELETE /categories/:id` (admin) |
| Cart | `GET /cart` · `POST /cart/items` · `PATCH /cart/items/:id` · `DELETE /cart/items/:id` |
| Orders | `POST /orders` · `GET /orders/my-orders` · `GET /orders/:id` · `PATCH /orders/:id/cancel` |
| Admin | `GET /admin/dashboard` · `GET /admin/orders` · `GET /admin/orders/:id` · `PATCH /admin/orders/:id/status` · `GET /admin/users` · `GET /admin/users/:id` · `GET /admin/products` |
| Health | `GET /health` |

Conventions: `{ success, data }` envelopes, `{ success: false, error: { message, details? } }` errors, `page/limit` pagination with `total/totalPages`, server-side validation with field-level `details[]`.

## Testing

```bash
npm run test:backend                   # php backend/tests/run.php — HTTP integration suite (needs MySQL + PHP curl)
npm run test:frontend                  # Vitest + Testing Library unit tests
npm run test:e2e                       # Playwright e2e smoke (Chrome) — starts Vite, expects the API on :4000
```

- **Backend: 48/48 integration tests passing** (`backend/tests/run.php`, plain PHP + curl, no PHPUnit/Composer) — platform (health, security headers, CORS allow-list, preflight, 404 envelope), auth/RBAC/CSRF, catalog search/filter/sort/pagination, product & category CRUD, cart ownership and stock limits, checkout (server-side pricing, stock decrement, idempotency, cancellation with stock restore), concurrency (two buyers, one last unit), admin dashboard stats/transitions/customers, and both rate-limit buckets (429 + `Retry-After`).
- The suite **resets and re-seeds a dedicated `novacart_test` database** before every run, boots the real API with `APP_ENV=test` via `php -S`, uses manual cookie jars, checks MySQL directly for dashboard totals and forced terminal states, and refuses to touch the development database `novacart`. Connection settings come from `backend/.env` (override with `TEST_DB_NAME` or `TEST_DATABASE_URL`).
- **Frontend: 18/18 unit tests passing** (Vitest + Testing Library) — currency/INR formatting, shipping rule, quantity stepper, password input.
- **Playwright:** e2e smoke executed against the running app (Chrome channel): home, catalog search, product detail, guest cart → login merge, checkout with simulated payment, confirmation, My Orders, admin dashboard/products/orders/detail, mobile views. Screenshots are captured in `screenshots/`.

## Quality gates

```bash
npm run lint         # ESLint (flat config) — frontend
npm run typecheck    # tsc -b — frontend
npm run build        # production build — frontend
# PHP syntax check (any shell with PHP on PATH):
#   Linux/macOS:  find backend -name '*.php' -not -path '*/tests/*' -print0 | xargs -0 -n1 php -l
#   Windows:      Get-ChildItem backend -Recurse -Filter *.php | ForEach-Object { php -l $_.FullName }
```

All gates are green — see [Known limitations](#known-limitations) for anything outstanding.

## Security measures

- **Server-side price calculation** — client payloads never contain trusted prices; totals are recomputed from the DB inside the checkout transaction (integer paise arithmetic).
- **Negative-stock prevention** — conditional `UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?` inside an InnoDB transaction; when 0 rows are affected the whole checkout rolls back with a clear 409.
- **Cross-user protection** — cart items are scoped to their owner; another user's order returns **404** (existence is not leaked); admin routes require the `ADMIN` role.
- **Auth** — JWT (HS256) in an httpOnly, SameSite=Lax cookie (`Secure` in production); `password_hash` bcrypt (10 rounds); generic login errors (no user enumeration); login/register rate-limited to 10 req/15 min/IP and a global 500 req/15 min/IP, stored in MySQL so limits hold across PHP workers.
- **CSRF** — cookie-authenticated mutations require `X-Requested-With: XMLHttpRequest`, which cross-site forms cannot set; bearer-token requests (Postman/tests) are exempt.
- **Headers & CORS** — helmet-style security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS behind HTTPS, …), `X-Powered-By` removed, restricted CORS allow-list with credentials, only listed origins echoed.
- **SQL injection safety** — PDO prepared statements with native prepares everywhere; identifiers are never built from user input.
- **No secrets in Git** — `.env` ignored, only `.env.example` committed; the admin account is seeded only outside production; simulated payments are clearly labeled and **no real card data is ever accepted**.
- **Bodies & errors** — malformed JSON is treated as an empty payload (400, never 500); unexpected exceptions return a generic 500 message and are logged server-side.

## Documentation set

| Document | Purpose |
|---|---|
| [`docs/api-contract.md`](docs/api-contract.md) | Authoritative API contract (source of truth) |
| [`docs/api.md`](docs/api.md) | Full REST endpoint reference |
| [`docs/postman-collection.json`](docs/postman-collection.json) | Importable Postman collection |
| [`docs/architecture.md`](docs/architecture.md) | Architecture, **ER diagram**, checkout workflow sequence diagram, backend layout |
| [`docs/report.md`](docs/report.md) | Short project report |
| [`docs/requirement-checklist.md`](docs/requirement-checklist.md) | Requirement-by-requirement compliance list |
| [`docs/viva-qa.md`](docs/viva-qa.md) | Viva Q&A (28 questions) |
| [`docs/demo-script.md`](docs/demo-script.md) | 2-minute demo script |
| [`screenshots/`](screenshots/) | Desktop & mobile screenshots |

## Deployment

**Status: configured, not yet verified live** (no live URL is claimed until deployed and tested end-to-end).

`render.yaml` describes a **Docker web service** for the API (`backend/Dockerfile`, PHP 8.3 + `pdo_mysql`, runs `migrate.php` + idempotent `seed.php` on boot, health check `/api/health`) and a **static site** for the frontend that rewrites `/api/*` to the API. Render does not offer a managed MySQL database, so the API needs an **external MySQL 8+** instance (for example Aiven free MySQL, Railway MySQL, Clever Cloud or TiDB Cloud).

The same Docker image also runs anywhere containers run:

```bash
docker build -t novacart-api backend
docker run -p 4000:4000 \
  -e APP_ENV=production -e COOKIE_SECURE=true -e JWT_SECRET=<long-random> \
  -e CORS_ORIGINS=https://your-frontend.example \
  -e DB_HOST=... -e DB_PORT=3306 -e DB_NAME=... -e DB_USER=... -e DB_PASSWORD=... \
  novacart-api
```

### Step-by-step (requires your hosting account — do this yourself)

1. Create a free MySQL 8+ database with a provider of your choice (e.g. Aiven, Railway, Clever Cloud, TiDB Cloud). Note host, port, database name, user, password. TLS/CA settings required by the provider can be handled with `DATABASE_URL` if needed.
2. Sign in to [render.com](https://render.com) with your GitHub account (the one that owns `anusuya-06/novacart`).
3. In Render, click **New + → Blueprint** and select the `anusuya-06/novacart` repo. Render reads `render.yaml` (Docker API service + static site).
4. Fill the variables marked `sync: false`: `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (and `DB_PORT` if not 3306), plus `CORS_ORIGINS` = your frontend origin (e.g. `https://novacart-web.onrender.com`). `JWT_SECRET` is generated, `COOKIE_SECURE=true` and `APP_ENV=production` are preset (the admin account is **not** seeded in production).
5. Deploy. On boot the container applies `backend/database/schema.sql` (creating tables if missing; `CREATE DATABASE` is skipped when the DB user lacks that privilege) and runs the idempotent seed.
6. Update the static site's rewrite destination in `render.yaml` (or the Render dashboard) so `/api/*` points to your actual API URL (e.g. `https://novacart-api.onrender.com/api/*`), then redeploy the static site.
7. Verify end-to-end: register/login, browse, add to cart, place a demo order, confirm it appears in My Orders, open the admin dashboard. Only then record the live URL here.

> **Note:** Do not share hosting passwords/API keys in chat. The repo contains no secrets.

## Requirement checklist

A detailed requirement-by-requirement list with implementation pointers lives in [`docs/requirement-checklist.md`](docs/requirement-checklist.md).

## Known limitations

- **Deployment:** not yet verified live — instructions above are ready, but no live URL is claimed until it has been tested end-to-end.
- **Payments:** intentionally simulated (COD + labeled demo payment). No real payment gateway, by assignment rules.
- **Email:** order confirmations are shown in-app only; no transactional email is sent.
- **Local database:** the development environment uses a standalone MySQL instance on port **3307** (databases `novacart` / `novacart_test`); `docker-compose.yml` provides the same setup (MySQL 8.4 on 3307) via Docker on machines that prefer it.
- **Tutorial video** referenced in the assignment (`youtu.be/kIOTtRf9Drk`) was not accessible at build time; the implementation follows the written brief directly.

---

MIT © Anusuya Devi
