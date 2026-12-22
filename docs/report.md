# NovaCart — Project Report

## Overview
NovaCart is a full-stack e-commerce web application built for the Thiranex Full Stack Development Internship (Task 3). It delivers a premium, light-themed storefront, a DB-persisted cart, a transactional checkout with simulated payments, a customer order dashboard, and a separate admin back office whose statistics are computed from real database records.

## Objectives
- Build a production-shaped catalogue → cart → checkout → order-tracking flow end to end.
- Enforce business rules on the server (pricing, stock, authorization, order state machine).
- Provide a protected admin area for catalog, order, and customer management with honest, DB-derived metrics.
- Ship verifiable quality: typed code, validation, tests, linting, and deployment-ready configuration.

## Architecture
A React 19 + TypeScript SPA (Vite, Tailwind CSS v4, React Router v7) consumes a Node.js/Express 5 REST API. The API persists data in PostgreSQL 17 via Prisma 6. In development the Vite dev server proxies `/api` to the API so cookie auth works same-origin; in production the static frontend rewrites `/api/*` to the API service (see `render.yaml`).

Request lifecycle: route → zod validation → JWT authenticate (httpOnly cookie or Bearer) → CSRF guard / RBAC guard → handler (Prisma, transactions where required) → JSON envelope serializer → centralized error handler.

## Data model
Ten Prisma models (mapped to snake_case tables): **User, Category, Product, ProductImage, Cart, CartItem, Order, OrderItem, ShippingAddress, OrderStatusHistory**. Money uses `Decimal(10,2)`. `OrderItem` stores name/price/image snapshots so history survives catalog changes. Products are archived (`isActive=false`) rather than hard-deleted. See `docs/architecture.md` for the ER and sequence diagrams.

## Key features
- **Catalog:** search (name/description, case-insensitive), category and min/max price filters, sort (newest/price asc/desc), pagination, product detail with gallery/specs/related items.
- **Cart:** DB-persisted per user; guest cart in localStorage merges into the server cart on login; stock-limited quantities.
- **Checkout:** server-side pricing (shipping free ≥ ₹999, else ₹79), idempotency key (retries return the same order), conditional stock decrement (`UPDATE ... WHERE stock >= qty`) inside a transaction, COD (PENDING) or clearly labeled Demo Payment (PAID, simulated) — no real card data ever collected. Order reference `NC-<yymmdd>-<6 hex>`.
- **Orders:** status timeline (Placed → Confirmed → Processing → Shipped → Delivered / Cancelled); customer can cancel while Placed/Confirmed; cancel restores stock.
- **Admin:** live DB stats (products/customers/orders/pending/delivered/revenue from delivered orders) + recent orders + low-stock alerts (≤10). Product CRUD (archive/restore), category CRUD, order management with validated status machine, customer management with order count and lifetime spend.

## Security
JWT in httpOnly SameSite=Lax cookie (+ Secure in production), bcrypt (10 rounds), RBAC (USER/ADMIN), CSRF via `X-Requested-With` header on cookie-authenticated mutations, rate-limited login/register, helmet headers, restricted CORS allow-list, zod validation with field-level details, centralized errors, server-side totals, cross-user order access returns 404, no secrets in Git (`.env` ignored, `.env.example` committed), admin seeded only in development.

## Testing
- **Backend:** 37 passing Vitest + Supertest integration tests covering auth/RBAC/CSRF, catalog search/filter/sort/pagination, cart ownership and stock limits, checkout pricing/stock/idempotency/cancel/concurrency (two buyers, one unit), and admin stats/transitions/customers. Tests run against an isolated `novacart_test` database recreated and seeded per run.
- **Frontend:** 18 passing Vitest + Testing Library unit tests (currency/shipping/stepper/password).
- **E2E:** Playwright (Chromium) smoke flow executed against the running app; screenshots captured for desktop and mobile. A rate-limit bug discovered during E2E (limiter applied to `/auth/me` bootstrap) was fixed by scoping the limiter to login/register only.

## Challenges & solutions
- **Race-safe stock:** conditional decrement in a transaction prevents negative inventory under concurrent checkout.
- **Idempotent checkout:** a client-generated UUID idempotency key returns the original order on retry.
- **CSRF with cookie auth:** custom `X-Requested-With` header (unforgeable cross-site) plus SameSite cookie.
- **Honest admin metrics:** every dashboard number is a live SQL aggregate (no hard-coded figures).

## Deployment (pending verification)
Configured for free-tier hosting: Render Web Service (API) + Render PostgreSQL + Render Static Site (frontend) via `render.yaml`. Live deployment requires the owner to connect their Render account and confirm the environment variables; step-by-step instructions are in the README. No live URL is claimed until verified end-to-end.

## Status
Backend build/lint/typecheck/tests green; frontend build/lint/typecheck/tests green; screenshots captured; source pushed to GitHub. Live Render deployment pending account-owner action (see README).
