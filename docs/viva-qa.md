# NovaCart — Viva Q&A

## Architecture
1. **Why React + Vite + TypeScript?** Typed components catch errors early, Vite gives fast HMR/builds, and React Router v7 handles nested layouts/guards cleanly.
2. **Why plain PHP 8.3 instead of a framework?** The API surface is small and explicit; plain PHP with a front controller, a tiny router and PDO keeps the backend dependency-free (no Composer), fast to deploy, and easy to explain line by line. Every controller, guard and response envelope is visible in `backend/src/`.
3. **Why MySQL + PDO?** Relational data (orders/items/addresses/history) fits SQL; MySQL is ubiquitous on shared hosting and free tiers; PDO with native prepared statements gives injection safety, transactions and a portable MySQL driver. The schema is plain SQL (`backend/database/schema.sql`), applied by `database/migrate.php`.
4. **Why a monorepo?** One repo (`frontend/`, `backend/`, `docs/`) keeps the contract, docs, and deployment config in sync. The frontend was left untouched when the backend moved from Express/Prisma to PHP/MySQL — proof that the REST contract is the seam between them.
5. **How does a request flow through the backend?** `public/index.php` sets security headers + CORS, applies rate limits, runs prefix guards (auth/admin/CSRF), matches a regex route in `Router`, calls a controller method that validates input and queries MySQL through `Database`, serializes to the `{ success, data }` envelope, and funnels all errors through one `catch` block.

## Data model
6. **Why these 10 tables?** They map the domain directly: users, categories, products, product_images, carts, cart_items, orders, order_items, shipping_addresses, order_status_history — each has a single responsibility. An 11th infrastructure table, `rate_limits`, stores shared rate-limit counters.
7. **Why snapshot name/price/image in order_items?** So past orders remain accurate even if a product is renamed, repriced, or archived.
8. **Why DECIMAL(10,2) for money?** Avoids floating-point rounding errors in storage; PHP converts to integer paise for arithmetic (`Util::paise`) and returns rupee numbers in JSON.
9. **Why archive products instead of deleting?** Preserves referential integrity for historical order items. Categories with active products cannot be deleted (409); categories referenced only by archived products are soft-deleted.

## Auth & security
10. **Why JWT in an httpOnly cookie (not localStorage)?** httpOnly cookies aren’t readable by JS, reducing XSS token theft; the cookie is sent automatically. `Authorization: Bearer <token>` is also accepted for Postman/API clients.
11. **How do you handle CSRF?** Cookie-authenticated mutations require `X-Requested-With: XMLHttpRequest` (cross-site forms can’t set custom headers) plus SameSite=Lax; Bearer-token calls (tests/Postman) are exempt. The guard runs before validation and handlers, mirroring the original middleware order.
12. **How is RBAC enforced?** `Auth::authenticate` verifies the JWT signature (`hash_equals`) and expiry, `Auth::requireAdmin` gates `/api/admin/*` and the product/category write routes; the frontend also guards routes, but the server is the authority.
13. **How are passwords stored?** `password_hash(..., PASSWORD_BCRYPT)` with cost 10 and `password_verify`; plaintext is never stored or returned (DTOs never include the hash).
14. **How do you prevent user-enumeration on login?** Invalid email and wrong password return the same generic `400 "Invalid email or password"`.
15. **How is rate limiting implemented?** Fixed-window counters in MySQL (`RateLimiter`): `INSERT … ON DUPLICATE KEY UPDATE hits = IF(reset_at <= now, 1, hits + 1)`; over the limit returns 429 with `RateLimit-*` headers and `Retry-After`. Buckets: `auth:<ip>` for login/register (10/15 min) and `global:<ip>` for every request (500/15 min).

## Cart, checkout, correctness
16. **How is negative stock prevented?** Checkout runs in an InnoDB transaction (`Database::transaction`), locks cart/product rows, and decrements with `UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?`; if affected rows = 0 the transaction rolls back with 409 and no order is created.
17. **How are prices kept trustworthy?** The client never supplies prices; the server recomputes subtotal/shipping/total from DB prices inside the transaction. Shipping is free when subtotal ≥ ₹999, else ₹79.
18. **What does the idempotency key do?** A client-generated UUID is stored under a UNIQUE index on `orders`; a retried checkout returns the original order (200) instead of creating a duplicate. A key belonging to another user → 409 and the cart is untouched.
19. **How is cross-user access blocked?** Cart/order queries are scoped to the authenticated user; another user’s order returns 404 (not 403) to avoid leaking existence. Admins may read any single order.
20. **How does order cancellation work?** Customer cancel is allowed only from PLACED/CONFIRMED; admin transitions follow the state machine (PLACED→CONFIRMED/CANCELLED, CONFIRMED→PROCESSING/CANCELLED, PROCESSING→SHIPPED/CANCELLED, SHIPPED→DELIVERED/CANCELLED; DELIVERED/CANCELLED terminal). Cancel restores stock and appends to `order_status_history` in the same transaction. DELIVERED marks payment as PAID.

## API & validation
21. **How is validation done?** A `Validator` class per request collects field errors (`path`, `message`) for body/query/params; failures return 400 `Validation failed` with `error.details[]`. Uniqueness conflicts surface as 409.
22. **What’s the error/response shape?** `{ success:true, data }` on success; `{ success:false, error:{message,details?} }` on failure, with proper HTTP codes. Unexpected errors return a generic 500 message and are logged server-side, never leaked.
23. **How do JSON bodies get parsed?** `Request::json()` reads `php://input`, validates the content type and decodes JSON; malformed or missing bodies are treated as empty payloads and fail validation with 400 (never a 500).

## Frontend & UX
24. **How is state managed?** React Context for auth/cart/toasts; server data via a small typed service layer (axios) with response-envelope unwrapping.
25. **How does guest cart merge work?** Guest items live in localStorage; on login they’re POSTed into the server cart (`POST /api/cart/items`, which accumulates quantities), then local storage is cleared.

## Testing & quality
26. **How did you test?** 48 backend integration tests in plain PHP + curl (`backend/tests/run.php`) against an isolated, re-seeded `novacart_test` database: the runner resets + seeds it, boots the real API with `APP_ENV=test`, uses cookie jars, asserts envelopes/headers/status codes, checks MySQL directly for dashboard totals and forced terminal states, and starts extra servers with tight limits to verify 429s. Plus 18 frontend unit tests (Vitest), Playwright e2e (Chrome, desktop + mobile screenshots), ESLint/Prettier/tsc/build and `php -l`.
27. **What bug did testing reveal?** In the original version the auth rate limiter was applied to `/auth/me` and tripped during E2E; fixed by scoping the strict limiter to `/auth/login` and `/auth/register` only (separate MySQL buckets keep it that way).

## Deployment
28. **How would you deploy it?** `render.yaml`: a Docker web service for the API (`backend/Dockerfile`, PHP 8.3 + `pdo_mysql`, runs `migrate.php` + idempotent `seed.php` on boot, health check `/api/health`) and a static site for the frontend that rewrites `/api/*` to the API. Render has no managed MySQL, so attach an external MySQL 8+ database (Aiven/Railway/Clever Cloud/TiDB Cloud) via `DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD`, set `JWT_SECRET`, `CORS_ORIGINS`, `COOKIE_SECURE=true`, `APP_ENV=production`. The Docker image also runs on Railway, Fly.io or any VPS / shared host with Apache (`public/.htaccess`).
