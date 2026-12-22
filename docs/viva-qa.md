# NovaCart — Viva Q&A

## Architecture
1. **Why React + Vite + TypeScript?** Typed components catch errors early, Vite gives fast HMR/builds, and React Router v7 handles nested layouts/guards cleanly.
2. **Why Express 5 + TypeScript?** Simple, explicit REST layer; TS shares domain types and keeps middleware/handlers safe. Express 5 forwards async errors to the central handler.
3. **Why PostgreSQL + Prisma?** Relational data (orders/items/addresses/history) fits SQL; Prisma gives a typed schema, migrations, and transactional client.
4. **Why a monorepo?** One repo (`frontend/`, `backend/`, `docs/`) keeps the contract, docs, and deployment config in sync.

## Data model
5. **Why these 10 models?** They map the domain directly: User, Category, Product, ProductImage, Cart, CartItem, Order, OrderItem, ShippingAddress, OrderStatusHistory — each has a single responsibility.
6. **Why snapshot name/price/image in OrderItem?** So past orders remain accurate even if a product is renamed, repriced, or archived.
7. **Why Decimal for money?** Avoids floating-point rounding errors; totals are rounded to 2 dp on the server.
8. **Why archive products instead of deleting?** Preserves referential integrity for historical order items.

## Auth & security
9. **Why JWT in an httpOnly cookie (not localStorage)?** httpOnly cookies aren’t readable by JS, reducing XSS token theft; the cookie is sent automatically.
10. **How do you handle CSRF?** Cookie-authenticated mutations require `X-Requested-With: XMLHttpRequest` (cross-site forms can’t set custom headers) plus SameSite=Lax; Bearer-token calls (tests/Postman) are exempt.
11. **How is RBAC enforced?** `authenticate` verifies JWT, `requireAdmin` gates `/admin/*`; the frontend also guards routes, but the server is the authority.
12. **How are passwords stored?** bcryptjs hashes (10 rounds); plaintext is never stored or returned.
13. **How do you prevent user-enumeration on login?** Invalid email and wrong password return the same generic message.

## Cart, checkout, correctness
14. **How is negative stock prevented?** Checkout runs in a DB transaction and decrements with `UPDATE ... WHERE stock >= qty`; if the count is 0 the transaction aborts with 409.
15. **How are prices kept trustworthy?** The client never supplies prices; the server recomputes subtotal/shipping/total from DB prices.
16. **What does the idempotency key do?** A client-generated UUID is stored uniquely on the order; a retried checkout returns the original order (200) instead of creating a duplicate.
17. **How is cross-user access blocked?** Cart/order queries are scoped to the authenticated user; another user’s order returns 404 (not 403) to avoid leaking existence.
18. **How does order cancellation work?** Allowed only from PLACED/CONFIRMED (customer) or valid admin transitions; status history is appended and stock is restored in a transaction.

## API & validation
19. **How is validation done?** zod schemas on body/query/params; failures return 400 with `error.details[{path,message}]`.
20. **What’s the error/response shape?** `{ success:true, data }` on success; `{ success:false, error:{message,details?} }` on failure, with proper HTTP codes.

## Frontend & UX
21. **How is state managed?** React Context for auth/cart/toasts; server data via a small typed service layer (axios) with response-envelope unwrapping.
22. **How does guest cart merge work?** Guest items live in localStorage; on login they’re POSTed into the server cart, then local storage is cleared.

## Testing & quality
23. **How did you test?** 37 backend integration tests (Vitest+Supertest) against an isolated, re-seeded `novacart_test` DB; 18 frontend unit tests; Playwright e2e smoke + screenshots; ESLint/Prettier/tsc/build gates.
24. **What bug did testing reveal?** The auth rate limiter was applied to `/auth/me` (bootstrapped on every page load) and tripped during E2E; fixed by limiting only `/auth/login` and `/auth/register`.

## Deployment
25. **How would you deploy it?** Render Blueprint (`render.yaml`): Node web service for the API (`prisma migrate deploy` + seed on build, `npm start`), managed Postgres, and a static site for the frontend that rewrites `/api/*` to the API; set `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGINS`, `COOKIE_SECURE=true`.
