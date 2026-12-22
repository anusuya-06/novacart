# NovaCart — Requirement Checklist

Legend: ✅ implemented · ⚠️ partial/pending (noted) · ❌ not done

## Functional

| Requirement | Status | Notes |
|---|---:|---|
| Product catalog with search, filter, sort, pagination | ✅ | `/products` query: `search, category, minPrice, maxPrice, sort, page, limit` (`backend/src/routes/product.routes.ts`); URL-synced UI (`frontend/src/pages/ProductsPage.tsx`) |
| Cart persisted in DB, stock-limited | ✅ | `Cart`/`CartItem` models; server cart endpoints (`cart.routes.ts`); quantity capped to stock with 409 |
| Checkout: COD + clearly labeled simulated payment (no real card data) | ✅ | `PaymentMethod` COD/DEMO; DEMO labeled "simulated — no real charge" in UI (`CheckoutPage.tsx`); no card fields anywhere |
| Order reference number | ✅ | `NC-<yymmdd>-<6 hex>` generated server-side (`order.routes.ts`) |
| Order status timeline (Placed→Confirmed→Processing→Shipped→Delivered/Cancelled) | ✅ | `OrderStatusHistory` model; `OrderTimeline` component; full history returned by API |
| Customer dashboard: profile, history, cancel eligible orders | ✅ | `/account` profile edit, `/account/orders`, cancel endpoint (PLACED/CONFIRMED only, stock restored) |
| Separate protected admin dashboard | ✅ | `/admin/*` behind `RequireAdmin` + server `requireAdmin`; own layout |
| Admin stats from real DB records (no fake metrics) | ✅ | `admin.routes.ts` aggregates counts/sum/recent/low-stock live from DB; covered by tests that recompute |
| Product CRUD | ✅ | create/patch/archive/restore (`product.routes.ts`, `AdminProductsPage.tsx`); archive never hard-deletes |
| Category CRUD | ✅ | create/patch/delete with 409 when active products reference (`category.routes.ts`) |
| Order management | ✅ | admin list/search/filter, detail, validated status transitions, notes, stock restore on cancel |
| Customer management | ✅ | admin users list/search + detail with orderCount/totalSpent and order history |
| 10 DB models | ✅ | User, Category, Product, ProductImage, Cart, CartItem, Order, OrderItem, ShippingAddress, OrderStatusHistory (`prisma/schema.prisma`) |
| 25+ seed products | ✅ | 35 products, 7 categories, real CDN images, INR prices (`prisma/seed.ts`) |
| Demo customer + dev-only admin | ✅ | `demo@novacart.dev` / `demo12345`; `admin@novacart.dev` / `admin12345` seeded only when `NODE_ENV !== 'production'` |
| ER diagram | ✅ | `docs/architecture.md` (Mermaid ER) |
| Full REST API endpoint list (auth/products/categories/cart/orders/admin) | ✅ | `docs/api.md`, `docs/api-contract.md`, `docs/postman-collection.json` |
| Request validation | ✅ | zod schemas per route (`middleware/validate.ts`) with field-level `details[]` |
| Centralized errors | ✅ | `middleware/errorHandler.ts` → `{ success:false, error:{message,details?} }` |
| Pagination | ✅ | `lib/pagination.ts`; list endpoints return `{items,total,page,limit,totalPages}` |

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
| Server-side price calc | ✅ | totals recomputed from DB prices in checkout transaction |
| Prevent negative stock (transactions) | ✅ | conditional `updateMany ... WHERE stock >= qty` inside `$transaction`; 409 on failure |
| Prevent cross-user order access | ✅ | order detail returns 404 for non-owner (unless admin); cart items scoped to owner |
| Rate-limited auth | ✅ | `express-rate-limit` on login/register (10/15min/IP); global 500/15min/IP (fixed to not throttle `/auth/me`) |
| Secure cookies | ✅ | httpOnly, SameSite=Lax, `Secure` in production, 7-day expiry |
| Restricted CORS | ✅ | allow-list from `CORS_ORIGINS`, credentials true |
| Headers / no secrets in GitHub | ✅ | helmet + `x-powered-by` disabled; `.env` ignored, only `.env.example` committed; no secrets in source |

## Engineering / Delivery

| Requirement | Status | Notes |
|---|---:|---|
| README with checklist | ✅ | `README.md` (setup, demo creds, API, tests, security, deployment) |
| Project report | ✅ | `docs/report.md` |
| Architecture / ER / workflow diagrams | ✅ | `docs/architecture.md` (Mermaid) |
| Postman collection | ✅ | `docs/postman-collection.json` |
| Viva Q&A | ✅ | `docs/viva-qa.md` |
| 2-min demo script | ✅ | `docs/demo-script.md` |
| Tests (Vitest, Supertest, Playwright) | ✅ | backend 37/37 passing; frontend 18/18 passing; Playwright e2e smoke executed + screenshots captured |
| ESLint/Prettier | ✅ | ESLint flat config + Prettier in both apps; lint/typecheck/build green |
| .env.example only | ✅ | root + `backend/.env.example`; real `.env` gitignored |
| GitHub repo | ✅ | https://github.com/anusuya-06/novacart (public) |
| Free-tier deployment (hosted PostgreSQL) | ⚠️ | `render.yaml` + step-by-step instructions provided; **live deploy pending account-owner action** (no credentials shared in chat). No live URL claimed until verified. |
