# NovaCart — 2-Minute Demo Script

**Demo accounts (seeded)**
- Customer: `demo@novacart.dev` / `demo12345`
- Admin (dev-only): `admin@novacart.dev` / `admin12345`

> Backup plan: if the live site is cold/slow, run locally (`npm run dev` with MySQL on :3307, or your own `backend/.env`) — same flow.

## 0:00–0:15 — Intro & home
- Open the home page. Point out the premium light theme, hero, category tiles, featured and new-arrival products.
- “Catalog, cart, and totals all come from the real MySQL database.”

## 0:15–0:35 — Browse & filter
- Go to **Shop**. Search for “watch”, filter by a category, sort by price, show pagination/URL params.
- Open a product detail: gallery, specs, stock badge, related products.

## 0:35–0:55 — Cart & checkout
- Add the product to cart (show toast + cart badge). Open cart, change quantity, note stock limit and server-computed totals (shipping free ≥ ₹999).
- Proceed to checkout. Fill address, select **Demo Payment (simulated — no real charge)**. Place order.
- Show the confirmation with the **order reference number** and the status timeline (Placed).

## 0:55–1:15 — Customer dashboard
- Go to **My orders** (order history). Open the new order — timeline visible.
- Cancel an eligible (Placed/Confirmed) order and show status updates to Cancelled (stock restored). Show profile edit.

## 1:15–1:45 — Admin
- Log in as admin. Open **Dashboard**: products/customers/orders/pending/delivered/revenue — “all computed from live DB records (revenue = sum of delivered orders)”, plus recent orders and low-stock alerts.
- Open **Orders**, change a status (e.g. Placed → Confirmed) and show the timeline/history note.

## 1:45–2:00 — Admin catalog & close
- Open **Products**: create or edit a product, then archive/restore (never hard-deleted). Mention category CRUD and customer management.
- Close: “Stack is React+TS+Vite/Tailwind over PHP 8.3 + MySQL (PDO); 48 backend + 18 frontend tests passing plus Playwright e2e, server-side validation, JWT httpOnly cookies, RBAC, rate-limited auth, transactional stock-safe checkout, and idempotent orders.” Mention deployment is ready via the Render blueprint (Docker API + external MySQL), pending account-owner verification.
