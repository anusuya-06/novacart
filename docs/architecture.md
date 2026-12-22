# NovaCart — Architecture, Data Model & Workflows

## 1. System architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (React SPA)"]
        UI["React 19 + TS + Vite + Tailwind v4<br/>pages · components · contexts"]
        SVC["axios service layer<br/>cookie auth + CSRF header"]
        UI --> SVC
    end

    subgraph API["Node.js API (Express 5 + TS)"]
        R["Route modules<br/>auth · products · categories · cart · orders · admin"]
        M["Middleware<br/>zod validation · JWT auth · RBAC · CSRF · rate limit · helmet · CORS"]
        H["Centralized error handler<br/>{ success: false, error }"]
        R --> M --> H
    end

    subgraph DB["PostgreSQL 17"]
        P["Prisma ORM<br/>schema.prisma · migrations · seed"]
        T[(10 tables<br/>users · categories · products · product_images<br/>carts · cart_items · orders · order_items<br/>shipping_addresses · order_status_history)]
        P --> T
    end

    SVC -- "fetch /api/* (same-origin via Vite proxy in dev)" --> R
    H -- "Prisma Client (transactions)" --> P
```

**Request lifecycle:** route → (rate limit → CORS/helmet → body/cookie parse) → zod validation → `authenticate` (JWT cookie or bearer) → `requireCsrf` / `requireAdmin` → handler (Prisma) → serializer → `{ success: true, data }`. Any failure funnels to the single error middleware which returns `{ success: false, error }` with the right status code.

## 2. Entity–relationship diagram (10 models)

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
        string passwordHash
        enum role "USER | ADMIN"
        datetime createdAt
    }
    Category {
        int id PK
        string name UK
        string slug UK
        string imageUrl
        bool isActive
    }
    Product {
        int id PK
        string name
        string slug UK
        string description
        decimal price "Decimal(10,2)"
        int stock
        string sku UK
        bool featured
        bool isActive
        json specifications
        int categoryId FK
    }
    ProductImage {
        int id PK
        string url
        string alt
        int position
        int productId FK
    }
    Cart {
        int id PK
        int userId FK "unique"
        datetime updatedAt
    }
    CartItem {
        int id PK
        int cartId FK
        int productId FK
        int quantity
    }
    Order {
        int id PK
        string reference UK "NC-yymmdd-XXXXXX"
        int userId FK
        enum status "PLACED→CONFIRMED→PROCESSING→SHIPPED→DELIVERED | CANCELLED"
        enum paymentMethod "COD | DEMO"
        enum paymentStatus "PENDING | PAID"
        string idempotencyKey UK
        decimal subtotal
        decimal shipping
        decimal total
        string note
    }
    OrderItem {
        int id PK
        int orderId FK
        int productId FK
        string name "snapshot"
        decimal price "snapshot"
        int quantity
        string imageUrl "snapshot"
    }
    ShippingAddress {
        int id PK
        int orderId FK "unique"
        string fullName
        string phone
        string line1
        string line2
        string city
        string state
        string postalCode
    }
    OrderStatusHistory {
        int id PK
        int orderId FK
        enum status
        string note
        datetime createdAt
    }
```

**Design notes**

- **Money** is `Decimal(10,2)` end-to-end; totals are always computed on the server from DB prices.
- **OrderItem snapshots** (name/price/image) keep history correct even if the product is later edited or archived.
- **Cart items are unique per (cart, product)** — adding the same product accumulates quantity instead of duplicating rows.
- **OrderStatusHistory** is append-only and powers both the customer timeline and the admin audit view.
- **Archive, don't delete:** products are deactivated (`isActive=false`) so historical orders keep their foreign keys.

## 3. Checkout workflow (single transaction)

```mermaid
sequenceDiagram
    participant C as Customer (React)
    participant A as Express API
    participant D as PostgreSQL (tx)

    C->>C: idempotencyKey = crypto.randomUUID()
    C->>A: POST /api/orders {idempotencyKey, paymentMethod, address}
    A->>A: replay check: existing order for key? → 200 same order
    A->>D: BEGIN
    D-->>A: cart + items + products
    A->>A: item active? stock ≥ qty? compute subtotal from DB prices
    A->>A: shipping = subtotal ≥ 999 ? 0 : 79
    loop each cart item
        A->>D: UPDATE products SET stock = stock - qty WHERE id = ? AND stock >= qty
        D-->>A: count = 0 ? → ROLLBACK 409 "Insufficient stock"
    end
    A->>D: INSERT order (reference NC-…, snapshots, address, history PLACED)
    A->>D: DELETE cart items
    A->>D: COMMIT
    A-->>C: 201 { order } (+ cookie session unchanged)
    C->>C: toast + navigate /account/orders/:id?placed=1
```

The conditional `UPDATE … WHERE stock >= qty` is the race-safety core: two concurrent checkouts for the last unit serialize, and the loser's `count = 0` aborts the whole transaction — **stock can never go negative**.

## 4. Auth & authorization flow

```mermaid
flowchart TD
    A["POST /auth/login"] --> B["bcrypt.compare + JWT sign (7d)"]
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

## 5. Frontend structure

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

Guests get a `localStorage` cart that merges into the server cart on login; authenticated users always use the DB cart.
