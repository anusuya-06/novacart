# NovaCart API Contract (v1)

Single source of truth for backend and frontend. Base URL (dev): `http://127.0.0.1:4000/api`
Frontend dev uses the Vite proxy: all requests go to `/api/...` (same-origin, cookies work naturally).
Implementation: plain PHP 8.3 front controller (`backend/public/index.php`) over PDO MySQL (`backend/src/`, `backend/database/schema.sql`).

## Conventions

- All request/response bodies are JSON (`Content-Type: application/json`).
- **Success envelope:** `{ "success": true, "data": <payload> }`
- **Error envelope:** `{ "success": false, "error": { "message": "...", "details"?: [{ "path": "...", "message": "..." }] } }`
- **List envelope:** `data = { items: [...], total, page, limit, totalPages }`
- Defaults: `page=1`, `limit=12` (products) / `10` (admin lists). `limit` max 48.
- **Authentication:** JWT stored in an **httpOnly cookie** `novacart_token` (SameSite=Lax, 7 days).
  The API also accepts `Authorization: Bearer <token>` (returned in register/login responses) for Postman/tests.
- **CSRF:** every state-changing request (POST/PATCH/PUT/DELETE) authenticated by cookie MUST send
  header `X-Requested-With: XMLHttpRequest`. Cross-site requests cannot set it. Bearer requests skip this check.
  (The frontend service layer sets it automatically.)
- Money: INR, `Decimal(10,2)` on the server. Prices are **always** computed server-side.
- Shipping rule (server constant): subtotal ≥ ₹999 → ₹0, otherwise ₹79. Empty cart → ₹0.
- Rate limits: auth endpoints 10 requests / 15 min / IP; global 500 requests / 15 min / IP (429).
- Roles: `USER` | `ADMIN`. Admin endpoints return 403 for non-admins.

### Status codes

| Code | Meaning |
|---|---|
| 200 / 201 / 204 | OK / Created / No content |
| 400 | Validation error (message + details) |
| 401 | Not authenticated (missing/invalid token) |
| 403 | Authenticated but forbidden (role/CSRF) |
| 404 | Not found (also used for other users' orders) |
| 409 | Conflict (stock, duplicate, illegal state) |
| 429 | Rate limited |
| 500 | Server error |

## Types

```ts
type Role = "USER" | "ADMIN";
type OrderStatus = "PLACED" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED";
type PaymentMethod = "COD" | "DEMO";

User = { id, name, email, phone: string | null, role: Role, createdAt: ISO string }
Category = { id, name, slug, imageUrl: string | null, productCount: number }
ProductListItem = { id, name, slug, price: number, stock, featured, imageUrl: string | null,
                    category: { id, name, slug }, createdAt }
ProductDetail = ProductListItem & { description, specifications: { label, value }[],
                    images: { id, url, alt }[], isActive, sku }
CartItem = { id, quantity, lineTotal, product: { id, name, slug, price, stock, imageUrl } }
Cart = { id, items: CartItem[], itemCount, subtotal, shipping, total }
OrderItem = { id, name, price, quantity, imageUrl, lineTotal }
Order = { id, reference, status, paymentMethod: "COD"|"DEMO", paymentStatus: "PENDING"|"PAID",
          subtotal, shipping, total, note, createdAt,
          items: OrderItem[], shippingAddress: ShippingAddress, statusHistory: StatusEntry[] }
ShippingAddress = { fullName, phone, line1, line2, city, state, postalCode }
StatusEntry = { status: OrderStatus, note: string | null, createdAt }
OrderSummary = { id, reference, status, total, itemCount, createdAt, thumbnail: string | null }
```

## Auth

| Method | Path | Auth | Body | Response `data` |
|---|---|---|---|---|
| POST | `/auth/register` | — | `{ email, password (≥8), name, phone? }` | `{ user, token }` (sets cookie) 201 |
| POST | `/auth/login` | — | `{ email, password }` | `{ user, token }` (sets cookie) |
| POST | `/auth/logout` | — | — | `{ message }`, clears cookie |
| GET | `/auth/me` | user | — | `{ user }` |
| PATCH | `/auth/profile` | user | `{ name?, phone? }` | `{ user }` (own profile only) |

Register duplicate email → 409. Invalid credentials → 400 (generic message, no user enumeration).

## Products (public)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/products` | `search?, category? (slug), minPrice?, maxPrice?, sort? (newest\|price_asc\|price_desc), featured?, page?, limit?` | paginated `ProductListItem[]` (active only) |
| GET | `/products/:id` | — | `{ product: ProductDetail, related: ProductListItem[] }` (≤4, same category, active) |

`search` matches name or description (case-insensitive). Invalid `:id` (non-integer) → 400; missing → 404.

## Products (admin only, role=ADMIN)

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/products` | `{ name, description, price, stock, categoryId, imageUrl?, images?: string[], specifications?: {label,value}[], featured? }` | `{ product }` 201 |
| PATCH | `/products/:id` | any subset of the above (+ `isActive?`) | `{ product }` |
| DELETE | `/products/:id` | — | `{ product }` — **archive** (`isActive=false`, never hard delete) |

## Categories

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/categories` | — | `{ items: Category[] }` |
| POST | `/categories` | admin | `{ name, slug?, imageUrl? }` → 201 |
| PATCH | `/categories/:id` | admin | subset of `{ name, slug, imageUrl, isActive }` |
| DELETE | `/categories/:id` | admin | 409 if active products reference it |

Slug auto-generated from name when omitted; must be unique (409 otherwise).

## Cart (auth = own cart)

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/cart` | — | `{ cart: Cart }` |
| POST | `/cart/items` | `{ productId, quantity? (=1) }` | `{ cart }` 201 |
| PATCH | `/cart/items/:id` | `{ quantity }` (≥1) | `{ cart }` |
| DELETE | `/cart/items/:id` | — | 204 |

Rules: product must exist & be active (404/400); total quantity in cart ≤ product stock or **409**
(`"Only N left in stock"` / `"Out of stock"`); unknown cart item id → 404 (only owner's items match).

## Orders (auth)

| Method | Path | Body / Query | Response |
|---|---|---|---|
| POST | `/orders` | `{ idempotencyKey (uuid), paymentMethod: "COD"\|"DEMO", shippingAddress: { fullName, phone, line1, line2?, city, state, postalCode }, note? }` | `{ order }` 201 (or 200 with same order if `idempotencyKey` already used) |
| GET | `/orders/my-orders` | `?page&limit&status?` | paginated `OrderSummary[]` |
| GET | `/orders/:id` | — | `{ order }`; **404** if not the owner (admins may view any) |
| PATCH | `/orders/:id/cancel` | — | `{ order }`; only owner, only status PLACED/CONFIRMED → CANCELLED + stock restored; else 409 |

Checkout rules (server-side transaction): cart non-empty (400); every item stock checked and decremented
(409 `"Insufficient stock for <name>"`); subtotal/shipping/total computed from DB prices;
`OrderItem` stores price/name/image **snapshots**; cart cleared; `OrderStatusHistory` row `PLACED` created;
`reference` = `NC-<yymmdd>-<6 chars>` unique; `paymentMethod: DEMO` → `paymentStatus: PAID` (simulated),
`COD` → `PENDING`. No real payment details are ever collected.

## Admin (`role=ADMIN`, all under `/admin`)

| Method | Path | Query / Body | Response |
|---|---|---|---|
| GET | `/admin/dashboard` | — | `{ totals: { products, customers, orders, pendingOrders, deliveredOrders, revenue }, recentOrders: (OrderSummary & { customer: { name, email } })[], lowStock: { id, name, stock, imageUrl }[] }` — `revenue` = sum of **DELIVERED** orders; `pendingOrders` = status ∉ {DELIVERED, CANCELLED}; `lowStock` = stock ≤ 10 |
| GET | `/admin/orders` | `?page&limit&status?&search?` (search: reference, customer name/email) | paginated orders with `customer: { id, name, email }` + itemCount |
| PATCH | `/admin/orders/:id/status` | `{ status, note? }` | `{ order }` with full history. Transitions: PLACED→CONFIRMED/CANCELLED, CONFIRMED→PROCESSING/CANCELLED, PROCESSING→SHIPPED/CANCELLED, SHIPPED→DELIVERED/CANCELLED; terminal: DELIVERED, CANCELLED (409). Cancel restores stock. |
| GET | `/admin/users` | `?page&limit&search?` | paginated `{ id, name, email, phone, createdAt, orderCount, totalSpent }` |
| GET | `/admin/users/:id` | — | `{ user, orders: OrderSummary[], stats: { orderCount, totalSpent } }` (`stats.totalSpent` excludes CANCELLED; list `totalSpent` sums all orders) |
| GET | `/admin/products` | `?page&limit&search?&category?&includeArchived?` | paginated admin product list (includes archived) |

Non-admin → **403** on every `/admin/*` route (regardless of how the URL is entered).

## Health

| Method | Path | Response `data` |
|---|---|---|
| GET | `/health` | `{ status: "ok", uptime }` |

## Validation (backend, PHP)

- `email`: valid format, lowercase-normalized. `password`: min 8 chars. `name`: 2–80 chars.
- `phone`: optional, 10 digits (Indian format). Address fields: required strings, `postalCode` 6 digits.
- `price`: ≥ 0, ≤ 2 decimals. `stock`: integer ≥ 0. `quantity`: integer ≥ 1.
- All validation failures → 400 with `details[]` (path + message). Uniqueness / state conflicts → 409.
- Implemented by `backend/src/Validator.php` and per-controller checks; the PHP backend is the source of truth and is exercised by `backend/tests/run.php`.

## Frontend routes (React Router)

Public: `/` (home), `/products`, `/products/:id`, `/login`, `/register`, `/cart`, `/checkout`
Protected (USER): `/account` (profile + orders), `/account/orders/:id`
Protected (ADMIN): `/admin`, `/admin/products`, `/admin/orders`, `/admin/orders/:id`, `/admin/customers`
Redirects: logged-in visiting `/login|/register` → `/`; non-admin visiting `/admin/*` → `/`.
401 responses → auth context cleared, redirect to `/login`.
