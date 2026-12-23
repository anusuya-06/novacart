# NovaCart REST API — Endpoint Reference

Base URL (development): `http://127.0.0.1:4000/api`
All request/response bodies are JSON. The frontend calls the API same-origin through the Vite proxy (`/api → http://127.0.0.1:4000`). The API is a plain PHP 8.3 front controller (`backend/public/index.php`) over PDO MySQL; every route below is implemented there.

## Conventions

| Aspect | Detail |
|---|---|
| Success envelope | `{ "success": true, "data": <payload> }` |
| Error envelope | `{ "success": false, "error": { "message": "...", "details"?: [{ "path", "message" }] } }` |
| List envelope | `data = { items, total, page, limit, totalPages }` (defaults `page=1`, products `limit=12`, admin `limit=10`, max `limit=48`) |
| Auth | JWT in httpOnly cookie `novacart_token` (SameSite=Lax, 7 days). `Authorization: Bearer <token>` also accepted (Postman/tests). |
| CSRF | Cookie-authenticated mutations must send `X-Requested-With: XMLHttpRequest`. Bearer requests are exempt. |
| Money | INR, `Decimal(10,2)`; all totals computed server-side. Shipping: subtotal ≥ ₹999 → ₹0, else ₹79. |
| Rate limits | Auth: 10 req / 15 min / IP. Global: 500 req / 15 min / IP → `429`. |
| Roles | `USER`, `ADMIN`. All `/admin/*` routes require `ADMIN` → otherwise `401`/`403`. |

**Status codes:** `200/201/204` success · `400` validation · `401` unauthenticated · `403` forbidden (role/CSRF) · `404` not found (also used to hide other users' orders) · `409` conflict (stock/state/duplicate) · `429` rate-limited · `500` server error.

---

## Auth — `/auth`

| Method | Path | Auth | Body | Response `data` |
|---|---|---|---|---|
| POST | `/auth/register` | — | `{ email, password ≥8, name, phone? }` | `{ user, token }` `201`, sets cookie |
| POST | `/auth/login` | — | `{ email, password }` | `{ user, token }` `200` |
| POST | `/auth/logout` | — | — | `{ message }`, clears cookie |
| GET | `/auth/me` | user | — | `{ user }` |
| PATCH | `/auth/profile` | user + CSRF | `{ name?, phone? }` | `{ user }` |

- Duplicate email → `409`. Bad credentials → `400` with a generic message (no user enumeration).
- `phone` (when present) must be 10 digits. Validation failures return `details[]`.

## Products (public) — `/products`

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/products` | `search?, category? (slug), minPrice?, maxPrice?, sort? (newest\|price_asc\|price_desc), featured? (true\|false), page?, limit?` | paginated `ProductListItem[]` (active products only) |
| GET | `/products/:id` | — | `{ product: ProductDetail, related: ProductListItem[] }` (≤ 4, same category) |

- `search` matches name **or** description, case-insensitive.
- Invalid `:id` → `400`; unknown/inactive product → `404`.

## Products (admin) — `/products`

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | `/products` | ADMIN + CSRF | `{ name, description, price, stock, categoryId, imageUrl?, images?: string[], specifications?: {label,value}[], featured? }` | `{ product }` `201` (SKU + slug generated) |
| PATCH | `/products/:id` | ADMIN + CSRF | any subset of the above + `isActive?` | `{ product }` |
| DELETE | `/products/:id` | ADMIN + CSRF | — | `{ product }` — **archive only** (`isActive=false`) |

## Categories — `/categories`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/categories` | — | `{ items: Category[] }` with `productCount` (active products) |
| POST | `/categories` | ADMIN + CSRF | `{ name, slug?, imageUrl? }` → `201`; slug auto-generated; duplicate name/slug → `409` |
| PATCH | `/categories/:id` | ADMIN + CSRF | subset of `{ name, slug, imageUrl, isActive }` |
| DELETE | `/categories/:id` | ADMIN + CSRF | `409` while active products reference it; otherwise archive (or hard-delete when empty) |

## Cart — `/cart` (own cart only)

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| GET | `/cart` | user (safe method, no CSRF header needed) | — | `{ cart: Cart }` (items, itemCount, subtotal, shipping, total) |
| POST | `/cart/items` | user + CSRF | `{ productId, quantity? = 1 }` | `{ cart }` `201` |
| PATCH | `/cart/items/:id` | user + CSRF | `{ quantity }` (1–99) | `{ cart }` |
| DELETE | `/cart/items/:id` | user + CSRF | — | `204` |

Rules: inactive/unknown product → `404`; cart quantity may not exceed stock → `409` (`"Only N left in stock"` / `"Out of stock"`); unknown or foreign cart item → `404` (items are scoped to their owner).

## Orders — `/orders`

| Method | Path | Auth | Body / Query | Response |
|---|---|---|---|---|
| POST | `/orders` | user + CSRF | `{ idempotencyKey (uuid), paymentMethod: "COD"\|"DEMO", shippingAddress: { fullName, phone, line1, line2?, city, state, postalCode }, note? }` | `{ order }` `201` — or `200` with the same order when `idempotencyKey` was already used |
| GET | `/orders/my-orders` | user | `?page&limit&status?` | paginated `OrderSummary[]` |
| GET | `/orders/:id` | user | — | `{ order }`; **`404`** for other users' orders (admins may view any) |
| PATCH | `/orders/:id/cancel` | user + CSRF | — | `{ order }`; owner only; only from `PLACED`/`CONFIRMED`, otherwise `409`; restores stock |

Checkout (single DB transaction): validates cart non-empty → checks availability → **conditional stock decrement** (`UPDATE ... WHERE stock >= qty`, `409` on failure — negative stock impossible) → computes totals from DB prices → creates order with name/price/image **snapshots**, shipping address, and `PLACED` status-history row → clears cart. Reference format `NC-<yymmdd>-<6 hex>`. `COD` → `paymentStatus: PENDING`; `DEMO` (simulated) → `PAID`. **No real payment details are ever accepted or stored.**

## Admin — `/admin` (role = ADMIN)

| Method | Path | Query / Body | Response |
|---|---|---|---|
| GET | `/admin/dashboard` | — | `{ totals: { products, customers, orders, pendingOrders, deliveredOrders, revenue }, recentOrders[], lowStock[] }` — all computed from live DB records; `revenue` = Σ totals of `DELIVERED` orders; `lowStock` = active products with stock ≤ 10 |
| GET | `/admin/orders` | `?page&limit&status?&search?` (reference / customer name / email) | paginated orders + `customer { id, name, email }` + `itemCount` |
| GET | `/admin/orders/:id` | — | full order + `customer` |
| PATCH | `/admin/orders/:id/status` | `{ status, note? }` | `{ order }` + history. Allowed: PLACED→CONFIRMED/CANCELLED, CONFIRMED→PROCESSING/CANCELLED, PROCESSING→SHIPPED/CANCELLED, SHIPPED→DELIVERED/CANCELLED; DELIVERED & CANCELLED are terminal (`409` on any other jump); cancel restores stock; DELIVERED marks COD as PAID |
| GET | `/admin/users` | `?page&limit&search?` | paginated users + `orderCount` + `totalSpent` |
| GET | `/admin/users/:id` | — | `{ user, orders: OrderSummary[], stats: { orderCount, totalSpent } }` — `stats.totalSpent` excludes `CANCELLED` orders; the list's `totalSpent` sums all orders |
| GET | `/admin/products` | `?page&limit&search?&category?&includeArchived?` | paginated admin product list (archived included on request) |

## Health

| Method | Path | Response |
|---|---|---|
| GET | `/health` | `{ status: "ok", uptime }` |

---

### Error shape example

```json
{
  "success": false,
  "error": {
    "message": "Validation failed",
    "details": [{ "path": "shippingAddress.postalCode", "message": "PIN code must be 6 digits" }]
  }
}
```
