# NovaCart — Architecture, Data Model & Workflows

## 1. System architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (React SPA)"]
        UI["React 19 + TS + Vite + Tailwind v4<br/>pages · components · contexts"]
        SVC["axios service layer<br/>cookie auth + CSRF header"]
        UI --> SVC
    end

    subgraph API["PHP 8.3 API (plain PHP, no framework)"]
        FC["public/index.php<br/>front controller: security headers · CORS · rate limits · route guards · router"]
        C["Controllers<br/>Auth · Product · Category · Cart · Order · Admin"]
        H["Centralized error handling<br/>{ success: false, error }"]
        FC --> C
        FC --> H
    end

    subgraph DB["MySQL 8+"]
        PDO["PDO (prepared statements)<br/>transactions · conditional stock updates"]
        T[(10 domain tables<br/>users · categories · products · product_images<br/>carts · cart_items · orders · order_items<br/>shipping_addresses · order_status_history<br/>+ rate_limits)]
        PDO --> T
    end

    SVC -- "fetch /api/* (same-origin via Vite proxy in dev)" --> FC
    C -- "Database (PDO)" --> PDO
```

**Runtime:** the API is plain PHP 8.3 served by PHP's built-in web server during development (`php -S 127.0.0.1:4000 -t public public/router.php`) and in the Docker image (with multiple workers). On Apache, `public/.htaccess` rewrites every non-file request to `public/index.php`; the same code runs unchanged behind nginx + php-fpm. There is no Composer dependency: a small autoloader in `src/bootstrap.php` loads the classes in `src/`.

**Request lifecycle:** `public/index.php` → security headers + restricted CORS (OPTIONS → 204) → global rate limit (MySQL `rate_limits`) → stricter auth rate limit on `/api/auth/login|register` → path-prefix guards (`/api/admin` = authenticate → requireAdmin → requireCsrf; `/api/cart`, `/api/orders` = authenticate → requireCsrf) → regex router → controller (validation with field-level `details[]`, PDO queries/transactions, serializer) → `{ success: true, data }`. Any failure (`ApiException`, duplicate-key `PDOException`, or unexpected `Throwable`) funnels into the central `catch` in `index.php`, which returns `{ success: false, error }` with the right status code.

## 2. Entity–relationship diagram (10 domain models)

```mermaid
erDiagram
    User ||--o| Cart : "owns"
    User ||--o{ Order : "places"
    Category ||--o{ Product : "contains"
    Product ||--o{ ProductImage : "gallery"
    Cart ||--o{ CartItem : "has"
    Product ||--o{ CartItem : "references"
    Order ||--o{ OrderItem : "has (snapshots)"
    Product ||--o{ OrderItem : "references"
    Order ||--|| ShippingAddress : "ships to"
    Order ||--o{ OrderStatusHistory : "timeline"

    User {
        int id PK
        string name
        string email UK
        string phone
        string password_hash "bcrypt"
        enum role "USER | ADMIN"
        datetime created_at
    }
    Category {
        int id PK
        string name UK
        string slug UK
        string image_url
        bool is_active
    }
    Product {
        int id PK
        string name
        string slug UK
        string description
        decimal price "DECIMAL(10,2)"
        int stock
        string sku UK
        bool featured
        bool is_active
        json specifications
        int category_id FK
    }
    ProductImage {
        int id PK
        string url
        string alt
        int position
        int product_id FK
    }
    Cart {
        int id PK
        int user_id FK "unique"
        datetime updated_at
    }
    CartItem {
        int id PK
        int cart_id FK
        int product_id FK
        int quantity
    }
    Order {
        int id PK
        string reference UK "NC-yymmdd-XXXXXX"
        int user_id FK
        enum status "PLACED→CONFIRMED→PROCESSING→SHIPPED→DELIVERED | CANCELLED"
        enum payment_method "COD | DEMO"
        enum payment_status "PENDING | PAID"
        string idempotency_key UK
        decimal subtotal
        decimal shipping
        decimal total
        string note
    }
    OrderItem {
        int id PK
        int order_id FK
        int product_id FK
        string name "snapshot"
        decimal price "snapshot"
        int quantity
        string image_url "snapshot"
    }
    ShippingAddress {
        int id PK
        int order_id FK "unique"
        string full_name
        string phone
        string line1
        string line2
        string city
        string state
        string postal_code
    }
    OrderStatusHistory {
        int id PK
        int order_id FK
        enum status
        string note
        datetime created_at
    }
```

The schema lives in `backend/database/schema.sql` (InnoDB, `utf8mb4_unicode_ci`, UTC `DATETIME`s, foreign keys with CASCADE, CHECK constraints, unique keys and indexes). One infrastructure table, `rate_limits (rl_key PK, hits, reset_at)`, stores fixed-window counters shared across PHP workers.

**Design notes**

- **Money** is `DECIMAL(10,2)` in MySQL; PHP converts to integer paise for arithmetic (`Util::paise`) and the API returns rupee numbers. Totals are always computed on the server from DB prices.
- **OrderItem snapshots** (name/price/image) keep history correct even if the product is later edited or archived.
- **Cart items are unique per (cart, product)** — adding the same product accumulates quantity instead of duplicating rows.
- **OrderStatusHistory** is append-only and powers both the customer timeline and the admin audit view.
- **Archive, don't delete:** products are deactivated (`is_active=false`) so historical orders keep their foreign keys. Categories with only archived products are soft-deleted; unused ones are hard-deleted.
- **Idempotent seed:** `backend/database/seed.php` upserts 7 categories, 35 products, the demo customer, a dev-only admin (`APP_ENV != production`), 4 sample orders and a demo cart.

## 3. Checkout workflow (single transaction)

```mermaid
sequenceDiagram
    participant C as Customer (React)
    participant A as PHP API (OrderController)
    participant D as MySQL (InnoDB tx)

    C->>C: idempotencyKey = crypto.randomUUID()
    C->>A: POST /api/orders {idempotencyKey, paymentMethod, address}
    A->>A: replay check: existing order for key? → 200 same order (409 if another user's key)
    A->>D: BEGIN
    D-->>A: cart + items + products (FOR UPDATE)
    A->>A: item active? stock ≥ qty? compute subtotal from DB prices
    A->>A: shipping = subtotal ≥ 999 ? 0 : 79
    loop each cart item
        A->>D: UPDATE products SET stock = stock - qty WHERE id = ? AND stock >= qty
        D-->>A: rowCount = 0 ? → ROLLBACK 409 "Only N left in stock…"
    end
    A->>D: INSERT order (reference NC-…, snapshots, address, history PLACED)
    A->>D: DELETE cart items
    A->>D: COMMIT
    A-->>C: 201 { order } (+ cookie session unchanged)
    C->>C: toast + navigate /account/orders/:id?placed=1
```

The conditional `UPDATE … WHERE stock >= qty` is the race-safety core: two concurrent checkouts for the last unit serialize on the row lock, and the loser's affected-row count of 0 aborts the whole transaction — **stock can never go negative**.

## 4. Auth & authorization flow

```mermaid
flowchart TD
    A["POST /api/auth/login"] --> B["password_verify (bcrypt) + JWT sign HS256 (7d)"]
    B --> C["Set-Cookie: novacart_token (httpOnly, SameSite=Lax, Secure in prod)"]
    C --> D["Subsequent requests carry the cookie automatically"]
    D --> E{authenticate}
    E -- "no/invalid token" --> E1["401"]
    E -- "valid" --> F{method is mutation<br/>and cookie auth?}
    F -- "yes, missing X-Requested-With" --> F1["403 CSRF blocked"]
    F -- "bearer token" --> G{role check}
    F -- "header present" --> G
    G -- "USER on /admin/*" --> G1["403"]
    G -- "ADMIN" --> H["handler runs"]
    G -- "USER on own routes" --> H
```

Tokens are signed with HMAC-SHA256 using `JWT_SECRET` and verified with `hash_equals`; passwords use `password_hash(..., PASSWORD_BCRYPT)`. Cookie-authenticated mutations on `/api/auth/profile`, `/api/cart`, `/api/orders` and `/api/admin` require `X-Requested-With: XMLHttpRequest`; Bearer-token requests (Postman/tests) are exempt. Rate-limit buckets are separate (`global:<ip>` and `auth:<ip>`), so only login/register consume the strict 10-per-15-minutes auth budget.

## 5. Backend layout

```
backend/
├── public/
│   ├── index.php        Front controller (headers, CORS, rate limits, guards, routes, errors)
│   ├── router.php       Router for PHP's built-in server (static files or index.php)
│   └── .htaccess        Apache rewrite to index.php (preserves Authorization header)
├── src/
│   ├── bootstrap.php    Error settings, UTC, autoloader, .env loading
│   ├── Config.php       Env parsing (APP_ENV, DB_*, JWT_SECRET, CORS, rate limits)
│   ├── Database.php     PDO MySQL helpers (fetchOne/fetchAll/fetchValue/execute/transaction)
│   ├── Request.php      Method, path, JSON body, headers, client IP
│   ├── Response.php     { success, data } / { success: false, error } envelopes + cookies
│   ├── ApiException.php HTTP error with optional field details
│   ├── Auth.php         JWT sign/verify (HS256), cookie, bearer, requireAdmin, requireCsrf
│   ├── RateLimiter.php  Fixed-window limiter in MySQL (429 + RateLimit-* headers)
│   ├── Validator.php    Field validation collecting details[{path,message}]
│   ├── Util.php         Money in paise, slugify, ISO dates, pagination, LIKE escaping
│   ├── Serialize.php    DB rows → API DTOs (user, category, product, cart, order…)
│   ├── Router.php       Regex router with :params
│   └── Controllers/     Auth, Product, Category, Cart, Order, Admin
├── database/
│   ├── schema.sql       MySQL DDL (10 domain tables + rate_limits)
│   ├── migrate.php      Creates DB if permitted + applies schema; --fresh drops tables
│   ├── seed.php         Idempotent seed (categories, 35 products, users, orders, cart)
│   └── seed-products.json
├── tests/
│   ├── run.php          Runner: resets novacart_test, boots real HTTP server, runs suite
│   ├── harness.php      curl-based client with cookie jar, assertions, fixtures
│   └── cases/           auth, products, cart, orders, admin
├── Dockerfile           php:8.3-cli-alpine + pdo_mysql; migrate + seed + serve
└── .env.example
```

## 6. Frontend structure

```
frontend/src/
├── components/    Navbar, ProductCard, OrderTimeline, ConfirmDialog, skeletons, …
├── pages/         Home, Products, ProductDetail, Cart, Checkout,
│                  Login, Register, Account (+ order detail),
│                  admin/ (Dashboard, Products, Orders, Customers)
├── layouts/       StorefrontLayout, AccountLayout, AdminLayout
├── context/       AuthContext, CartContext, ToastContext
├── services/      axios instance, envelope unwrapping, ApiError, CSRF header
├── hooks/         useProducts, useDocumentTitle, …
├── types/         API DTOs mirroring docs/api-contract.md
└── utils/         formatINR, shipping rule, status maps
```

Guests get a `localStorage` cart that merges into the server cart on login; authenticated users always use the DB cart. The frontend was kept unchanged from the Express version — the PHP API reproduces the exact same `/api` contract.
