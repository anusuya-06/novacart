# NovaCart — Requirement Checklist

Legend: ✅ implemented · ⚠️ partial/pending (noted) · ❌ not done

## Functional

| Requirement | Status | Notes |
|---|---:|---|
| Product catalog with search, filter, sort, pagination | ✅ | `GET /api/products` (`search, category, minPrice, maxPrice, sort, featured, page, limit`) in `backend/src/Controllers/ProductController.php`; URL-synced UI (`frontend/src/pages/ProductsPage.tsx`) |
| Cart persisted in DB, stock-limited | ✅ | `carts` / `cart_items` tables; `CartController.php`; quantity capped to stock with 409 `"Only N left in stock for …"` |
| Checkout: COD + clearly labeled simulated payment (no real card data) | ✅ | `payment_method` COD/DEMO; DEMO labeled "simulated — no real charge" in UI (`CheckoutPage.tsx`); no card fields accepted, stored or echoed |
| Order reference number | ✅ | `NC-<yymmdd>-<6 hex>` generated server-side (`OrderController.php`), UNIQUE column |
| Order status timeline (Placed→Confirmed→Processing→Shipped→Delivered/Cancelled) | ✅ | `order_status_history` table; `OrderTimeline` component; full history returned by API |
| Customer dashboard: profile, history, cancel eligible orders | ✅ | `/account` profile edit, `/account/orders`, cancel endpoint (PLACED/CONFIRMED only, stock restored in transaction) |
| Separate protected admin dashboard | ✅ | `/admin/*` behind `RequireAdmin` + server `Auth::requireAdmin`; own layout |
| Admin stats from real DB records (no fake metrics) | ✅ | `AdminController::dashboard` computes counts/SUM/recent/low-stock live from MySQL; tests recompute directly against the DB |
| Product CRUD | ✅ | create/patch/archive/restore (`ProductController.php`, `AdminProductsPage.tsx`); archive never hard-deletes |
| Category CRUD | ✅ | `CategoryController.php`: create/patch/delete with 409 when active products reference the category |
| Order management | ✅ | admin list/search/filter, detail, validated status transitions, notes, stock restore on cancel (`AdminController.php`) |
| Customer management | ✅ | admin users list/search + detail with order count, lifetime spend and order history |
| 10 DB models | ✅ | users, categories, products, product_images, carts, cart_items, orders, order_items, shipping_addresses, order_status_history (`backend/database/schema.sql`) + `rate_limits` |
| 25+ seed products | ✅ | 35 products, 7 categories, real CDN images, INR prices (`backend/database/seed.php` + `seed-products.json`) |
| Demo customer + dev-only admin | ✅ | `demo@novacart.dev` / `demo12345`; `admin@novacart.dev` / `admin12345` seeded only when `APP_ENV != production` |
| ER diagram | ✅ | `docs/architecture.md` (Mermaid ER) |
| Full REST API endpoint list (auth/products/categories/cart/orders/admin) | ✅ | `docs/api.md`, `docs/api-contract.md`, `docs/postman-collection.json` |
| Request validation | ✅ | `backend/src/Validator.php` + controller checks with field-level `details[]` |
| Centralized errors | ✅ | single `try/catch` in `backend/public/index.php` → `{ success:false, error:{message,details?} }` |
| Pagination | ✅ | `Util::paginate`; list endpoints return `{items,total,page,limit,totalPages}` |

## Design / UX

| Requirement | Status | Notes |
|---|---:|---|
| Original premium light theme (off-white bg, dark charcoal text, blue accent) | ✅ | Tailwind v4 `@theme` tokens in `frontend/src/index.css` (`#FAFAF8/#171717/#2563EB`) |
| No purple gradients / emoji icons / fake reviews / placeholder content | ✅ | Lucide icons only; no reviews/ratings; real seeded catalog |
| Responsive desktop → mobile | ✅ | responsive layouts + mobile screenshots (`screenshots/*mobile*.png`) |
| Skeletons, empty/error states, toasts, confirmation dialogs, reduced-motion | ✅ | `Skeletons.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `ToastContext.tsx`, `ConfirmDialog.tsx`, `prefers-reduced-motion` in CSS |

## Security

| Requirement | Status | Notes |
|---|---:|---|
| Server-side price calc | ✅ | totals recomputed from DB prices in the checkout transaction (integer paise) |
| Prevent negative stock (transactions) | ✅ | `UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?` inside `Database::transaction`; affected rows = 0 → rollback + 409 |
| Prevent cross-user order access | ✅ | order detail returns 404 for non-owner (unless admin); cart items scoped to owner |
| Rate-limited auth | ✅ | MySQL-backed fixed-window limiter on `POST /api/auth/login` + `/register` (10/15min/IP); global 500/15min/IP; separate buckets so `/auth/me` never consumes the auth budget |
| Secure cookies | ✅ | httpOnly, SameSite=Lax, `Secure` in production, 7-day expiry, path=/ |
| Restricted CORS | ✅ | allow-list from `CORS_ORIGINS`, credentials true, only listed origins echoed |
| Headers / no secrets in GitHub | ✅ | helmet-style headers + `X-Powered-By` removed; `.env` ignored, only `.env.example` committed; no secrets in source |
| SQL injection safety | ✅ | PDO prepared statements with native prepares; identifiers never built from user input |

## Engineering / Delivery

| Requirement | Status | Notes |
|---|---:|---|
| README with checklist | ✅ | `README.md` (setup, demo creds, API, tests, security, deployment) |
| Project report | ✅ | `docs/report.md` |
| Architecture / ER / workflow diagrams | ✅ | `docs/architecture.md` (Mermaid) |
| Postman collection | ✅ | `docs/postman-collection.json` |
| Viva Q&A | ✅ | `docs/viva-qa.md` |
| 2-min demo script | ✅ | `docs/demo-script.md` |
| Tests (PHP integration, Vitest, Playwright) | ✅ | backend 48/48 passing (`backend/tests/run.php`); frontend 18/18 passing; Playwright e2e green + screenshots refreshed |
| ESLint/Prettier + tsc + build | ✅ | frontend lint/typecheck/build green; PHP files pass `php -l` |
| .env.example only | ✅ | root + `backend/.env.example`; real `.env` gitignored |
| GitHub repo | ✅ | https://github.com/anusuya-06/novacart (public) |
| Free-tier deployment (hosted MySQL) | ⚠️ | `render.yaml` (Docker API + static site) + step-by-step instructions provided; external MySQL needed because Render has no managed MySQL. **Live deploy pending account-owner action**; no live URL claimed until verified. |
