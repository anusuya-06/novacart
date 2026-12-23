# NovaCart — Project Report

## Overview
NovaCart is a full-stack e-commerce web application built for the Thiranex Full Stack Development Internship (Task 3). It delivers a premium, light-themed storefront, a DB-persisted cart, a transactional checkout with simulated payments, a customer order dashboard, and a separate admin back office whose statistics are computed from real database records.

The backend is implemented in **plain PHP 8.3 with PDO MySQL** (no framework, no Composer) and serves the same REST contract as the original Express/Prisma version, so the React frontend works unchanged.

## Objectives
- Build a production-shaped catalogue → cart → checkout → order-tracking flow end to end.
- Enforce business rules on the server (pricing, stock, authorization, order state machine).
- Provide a protected admin area for catalog, order, and customer management with honest, DB-derived metrics.
- Ship verifiable quality: validation, tests, linting, security headers, and deployment-ready configuration.

## Architecture
A React 19 + TypeScript SPA (Vite, Tailwind CSS v4, React Router v7) calls a PHP 8.3 REST API through a single front controller (`backend/public/index.php`). The API persists data in MySQL (8+, InnoDB, `utf8mb4`) through PDO prepared statements; there is no ORM — SQL lives in the controllers with a small `Database` helper. In development the Vite dev server proxies `/api` to `http://127.0.0.1:4000` so cookie auth works same-origin; in production the static frontend rewrites `/api/*` to the API service (see `render.yaml`).

Request lifecycle: front controller → security headers + CORS → global & auth rate limits → JWT authenticate (httpOnly cookie or Bearer) → CSRF guard / RBAC guard → regex router → controller (validation, PDO queries/transactions) → JSON envelope serializer → centralized error handling.

## Data model
Ten domain tables in MySQL: **users, categories, products, product_images, carts, cart_items, orders, order_items, shipping_addresses, order_status_history** (plus an infrastructure `rate_limits` table for shared fixed-window counters). Money uses `DECIMAL(10,2)` and is computed in integer paise in PHP before being returned as rupee numbers. `order_items` stores name/price/image snapshots so history survives catalog changes. Products are archived (`is_active=false`) rather than hard-deleted. Foreign keys cascade, unique keys enforce one cart per user, one row per (cart, product), unique order references and idempotency keys. See `docs/architecture.md` for the ER and sequence diagrams and `backend/database/schema.sql` for the DDL.

## Key features
- **Catalog:** search (name/description, case-insensitive), category and min/max price filters, sort (newest/price asc/desc), pagination, product detail with gallery/specs/related items.
- **Cart:** DB-persisted per user; guest cart in localStorage merges into the server cart on login; stock-limited quantities.
- **Checkout:** server-side pricing (shipping free ≥ ₹999, else ₹79), idempotency key (retries return the same order), conditional stock decrement (`UPDATE ... WHERE stock >= qty`) inside an InnoDB transaction, COD (PENDING) or clearly labeled Demo Payment (PAID, simulated) — no real card data ever collected. Order reference `NC-<yymmdd>-<6 hex>`.
- **Orders:** status timeline (Placed → Confirmed → Processing → Shipped → Delivered / Cancelled); customer can cancel while Placed/Confirmed; cancel restores stock.
- **Admin:** live DB stats (products/customers/orders/pending/delivered/revenue from delivered orders) + recent orders + low-stock alerts (≤10). Product CRUD (archive/restore), category CRUD, order management with validated status machine, customer management with order count and lifetime spend.

## Security
JWT (HS256) in httpOnly SameSite=Lax cookie (+ Secure in production), bcrypt via `password_hash` (cost 10), RBAC (USER/ADMIN), CSRF via `X-Requested-With` header on cookie-authenticated mutations, rate-limited login/register (10/15 min/IP) plus a global 500/15 min/IP limiter, helmet-style security headers, restricted CORS allow-list, server-side validation with field-level details, centralized errors, server-side totals, cross-user order access returns 404, prepared statements everywhere (no string-concatenated user input), no secrets in Git (`.env` ignored, `.env.example` committed), admin seeded only outside production.

## Testing
- **Backend:** 48 passing HTTP-level integration tests in plain PHP + curl (`backend/tests/run.php`) covering platform headers/CORS/404s, auth/RBAC/CSRF, catalog search/filter/sort/pagination, cart ownership and stock limits, checkout pricing/stock/idempotency/cancel/concurrency (two buyers, one unit), admin stats/transitions/customers, and both rate-limit buckets (429 + `Retry-After`). Tests run against an isolated `novacart_test` database recreated and seeded per run; the suite spawns the real API with `APP_ENV=test` and inspects MySQL directly where ground truth is needed.
- **Frontend:** 18 passing Vitest + Testing Library unit tests (currency/shipping/stepper/password); ESLint, `tsc -b`, production build green.
- **E2E:** Playwright (Chrome) smoke flow — home, catalog, product detail, guest cart, login + merge, checkout with simulated payment, confirmation, My Orders, admin dashboard/products/orders/detail, mobile screenshots — executed against the PHP API and Vite dev server; screenshots refreshed in `screenshots/`.

## Challenges & solutions
- **Race-safe stock:** conditional decrement in a transaction prevents negative inventory under concurrent checkout, with row locks (`SELECT … FOR UPDATE`) and rollback on failure.
- **Idempotent checkout:** a client-generated UUID idempotency key stored under a UNIQUE index returns the original order on retry; another user's key is rejected with 409.
- **CSRF with cookie auth:** custom `X-Requested-With` header (unforgeable cross-site) plus SameSite cookie; guards run in the same order as the original Express middleware stack.
- **Contract parity:** the PHP backend reproduces every DTO, error message, status code and pagination default of the Express API, verified by porting the entire original backend test suite.
- **Honest admin metrics:** every dashboard number is a live SQL aggregate (no hard-coded figures), verified by tests that recompute them from MySQL.

## Deployment (pending verification)
Configured for free-tier hosting: `render.yaml` describes a **Docker web service** for the PHP API (`backend/Dockerfile`, runs migrations + idempotent seed on boot, health check `/api/health`) and a **static site** for the frontend that rewrites `/api/*` to the API. Render does not offer managed MySQL, so the API expects an external MySQL 8+ database (e.g. Aiven free MySQL, Railway MySQL, Clever Cloud, TiDB Cloud) supplied via dashboard variables. Alternatively the same Docker image runs on Railway, Fly.io or any VPS with MySQL. Live deployment requires the owner's hosting account and database; step-by-step instructions are in the README. No live URL is claimed until verified end-to-end.

## Status
Backend PHP lint + 48/48 integration tests green; frontend lint/typecheck/build + 18/18 unit tests green; Playwright e2e green with fresh screenshots; source in `anusuya-06/novacart`. Live deployment pending account-owner action (see README).
