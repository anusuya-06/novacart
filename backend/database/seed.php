<?php
declare(strict_types=1);

/**
 * Idempotent NovaCart seed (port of the original Prisma seed).
 *
 * Seeds:
 *   - 7 categories
 *   - 35 products (from seed-products.json) with images + specifications
 *   - demo customer      demo@novacart.dev  / demo12345
 *   - dev admin account  admin@novacart.dev / admin12345  (NEVER in production)
 *   - 4 sample orders for the demo customer (only when they have none)
 *   - a small demo cart (only when the demo cart is empty)
 *
 * Run: php database/seed.php
 */

require dirname(__DIR__) . '/src/bootstrap.php';

const DEMO_EMAIL = 'demo@novacart.dev';
const DEMO_PASSWORD = 'demo12345';
const ADMIN_EMAIL = 'admin@novacart.dev';
const ADMIN_PASSWORD = 'admin12345';
const FEATURED_SKUS = ['NC-1001', 'NC-1010', 'NC-1016', 'NC-1025', 'NC-1031'];

/** @var array<string,string> catalog slug => display name */
const CATEGORY_META = [
    'laptops' => 'Laptops',
    'mens-watches' => 'Watches',
    'beauty' => 'Beauty',
    'home-decoration' => 'Home Decor',
    'kitchen-accessories' => 'Kitchen',
    'fragrances' => 'Fragrances',
    'mens-shirts' => 'Apparel',
];

/** Returns a UTC DATETIME string for `$days` ago at `$hours`:15:00. */
function daysAgo(int $days, int $hours = 10): string
{
    $d = new DateTimeImmutable('now', new DateTimeZone('UTC'));
    $d = $d->setTime($hours, 15, 0);
    if ($days > 0) {
        $d = $d->modify("-{$days} days");
    }
    return $d->format('Y-m-d H:i:s');
}

/** @return array<string,mixed> */
function productBySku(string $sku): array
{
    $row = Database::fetchOne('SELECT * FROM products WHERE sku = ?', [$sku]);
    if ($row === null) {
        throw new RuntimeException("Seed product missing: {$sku}");
    }
    $image = Database::fetchValue(
        'SELECT url FROM product_images WHERE product_id = ? ORDER BY position ASC, id ASC LIMIT 1',
        [(int) $row['id']],
    );
    $row['image_url'] = $image === null ? null : (string) $image;
    return $row;
}

/**
 * @param list<array{product:array<string,mixed>,qty:int}> $lines
 * @param list<array{status:string,note:?string,at:string}> $history
 */
function seedOrder(
    int $userId,
    string $reference,
    string $status,
    string $method,
    string $createdAt,
    array $lines,
    array $history,
): void {
    $subtotalPaise = 0;
    foreach ($lines as $line) {
        $subtotalPaise += Util::paise($line['product']['price']) * $line['qty'];
    }
    $shippingPaise = Util::shippingPaise($subtotalPaise);
    $totalPaise = $subtotalPaise + $shippingPaise;

    Database::execute(
        'INSERT INTO orders (reference, user_id, status, payment_method, payment_status, idempotency_key, subtotal, shipping, total, note, created_at, updated_at)
         VALUES (?,?,?,?,?,NULL,?,?,?,NULL,?,?)',
        [
            $reference,
            $userId,
            $status,
            $method,
            $method === 'DEMO' ? 'PAID' : 'PENDING',
            number_format(Util::rupees($subtotalPaise), 2, '.', ''),
            number_format(Util::rupees($shippingPaise), 2, '.', ''),
            number_format(Util::rupees($totalPaise), 2, '.', ''),
            $createdAt,
            $createdAt,
        ],
    );
    $orderId = Database::lastInsertId();

    foreach ($lines as $line) {
        Database::execute(
            'INSERT INTO order_items (order_id, product_id, name, price, quantity, image_url) VALUES (?,?,?,?,?,?)',
            [
                $orderId,
                (int) $line['product']['id'],
                $line['product']['name'],
                number_format((float) $line['product']['price'], 2, '.', ''),
                $line['qty'],
                $line['product']['image_url'],
            ],
        );
    }

    Database::execute(
        'INSERT INTO shipping_addresses (order_id, full_name, phone, line1, line2, city, state, postal_code) VALUES (?,?,?,?,?,?,?,?)',
        [$orderId, 'Demo Customer', '9876543210', '14, MG Road', 'Flat 3B', 'Bengaluru', 'Karnataka', '560001'],
    );

    foreach ($history as $h) {
        Database::execute(
            'INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?,?,?,?)',
            [$orderId, $h['status'], $h['note'], $h['at']],
        );
    }
}

try {
    $productsJson = file_get_contents(__DIR__ . '/seed-products.json');
    if ($productsJson === false) {
        throw new RuntimeException('Could not read seed-products.json');
    }
    /** @var list<array{name:string,price:int|float,stock:int,category:string,images:list<string>,description:string,sku:string}> $products */
    $products = json_decode($productsJson, true, 512, JSON_THROW_ON_ERROR);

    $isProduction = Config::isProduction();

    Database::transaction(static function () use ($products, $isProduction): void {
        // 1. Categories
        $categoryIds = [];
        foreach (CATEGORY_META as $slug => $display) {
            $sample = null;
            foreach ($products as $p) {
                if ($p['category'] === $slug) {
                    $sample = $p;
                    break;
                }
            }
            $imageUrl = $sample['images'][0] ?? null;
            $existing = Database::fetchOne('SELECT id FROM categories WHERE slug = ?', [$slug]);
            if ($existing === null) {
                Database::execute(
                    'INSERT INTO categories (name, slug, image_url, is_active, created_at) VALUES (?,?,?,1,?)',
                    [$display, $slug, $imageUrl, Util::now()],
                );
                $categoryIds[$slug] = Database::lastInsertId();
            } else {
                Database::execute('UPDATE categories SET name = ? WHERE id = ?', [$display, (int) $existing['id']]);
                $categoryIds[$slug] = (int) $existing['id'];
            }
        }

        // 2. Products + images (existing SKUs are left untouched, like the original upsert).
        foreach ($products as $p) {
            $exists = Database::fetchValue('SELECT id FROM products WHERE sku = ?', [$p['sku']]);
            if ($exists !== null) {
                continue;
            }
            $description = $p['description'] !== '' ? $p['description'] : 'A curated pick from the NovaCart catalog.';
            $slug = Util::slugify($p['name']) . '-' . strtolower($p['sku']);
            $featured = in_array($p['sku'], FEATURED_SKUS, true) ? 1 : 0;
            $brand = explode(' ', $p['name'])[0] ?? $p['name'];
            $specs = [
                ['label' => 'Brand', 'value' => $brand],
                ['label' => 'SKU', 'value' => $p['sku']],
                ['label' => 'Warranty', 'value' => '1 year manufacturer warranty'],
                ['label' => 'Returns', 'value' => '7-day easy returns'],
            ];
            $now = Util::now();
            Database::execute(
                'INSERT INTO products (name, slug, description, price, stock, sku, featured, is_active, specifications, category_id, created_at, updated_at)
                 VALUES (?,?,?,?,?,?,?,1,?,?,?,?)',
                [
                    $p['name'],
                    $slug,
                    $description,
                    number_format((float) $p['price'], 2, '.', ''),
                    (int) $p['stock'],
                    $p['sku'],
                    $featured,
                    json_encode($specs, JSON_UNESCAPED_UNICODE),
                    $categoryIds[$p['category']],
                    $now,
                    $now,
                ],
            );
            $productId = Database::lastInsertId();
            foreach ($p['images'] as $i => $url) {
                Database::execute(
                    'INSERT INTO product_images (url, alt, position, product_id) VALUES (?,?,?,?)',
                    [$url, $p['name'] . ' - view ' . ($i + 1), $i, $productId],
                );
            }
        }

        // 3. Demo customer
        $demo = Database::fetchOne('SELECT * FROM users WHERE email = ?', [DEMO_EMAIL]);
        if ($demo === null) {
            $now = Util::now();
            Database::execute(
                'INSERT INTO users (name, email, phone, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
                [
                    'Demo Customer',
                    DEMO_EMAIL,
                    '9876543210',
                    password_hash(DEMO_PASSWORD, PASSWORD_BCRYPT, ['cost' => 10]),
                    'USER',
                    $now,
                    $now,
                ],
            );
            $demo = Database::fetchOne('SELECT * FROM users WHERE email = ?', [DEMO_EMAIL]);
        }
        $demoId = (int) $demo['id'];

        // 4. Dev-only admin (NEVER created in production)
        if (!$isProduction) {
            $admin = Database::fetchValue('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL]);
            if ($admin === null) {
                $now = Util::now();
                Database::execute(
                    'INSERT INTO users (name, email, phone, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
                    [
                        'Store Admin',
                        ADMIN_EMAIL,
                        '9876500001',
                        password_hash(ADMIN_PASSWORD, PASSWORD_BCRYPT, ['cost' => 10]),
                        'ADMIN',
                        $now,
                        $now,
                    ],
                );
            }
        }

        // 5. Sample orders for the demo customer (only when none exist yet)
        $existingOrders = (int) Database::fetchValue('SELECT COUNT(*) FROM orders WHERE user_id = ?', [$demoId]);
        if ($existingOrders === 0) {
            $macbook = productBySku('NC-1001');
            $watch = productBySku('NC-1010');
            $palette = productBySku('NC-1016');
            $wok = productBySku('NC-1025');
            $shirt = productBySku('NC-1031');

            // Delivered — counts toward admin revenue
            seedOrder(
                $demoId,
                'NC-260001-DEMO1',
                'DELIVERED',
                'DEMO',
                daysAgo(9),
                [['product' => $palette, 'qty' => 2], ['product' => $wok, 'qty' => 1]],
                [
                    ['status' => 'PLACED', 'note' => 'Order placed', 'at' => daysAgo(9)],
                    ['status' => 'CONFIRMED', 'note' => null, 'at' => daysAgo(9, 12)],
                    ['status' => 'PROCESSING', 'note' => null, 'at' => daysAgo(8)],
                    ['status' => 'SHIPPED', 'note' => 'Parcel handed to carrier', 'at' => daysAgo(7)],
                    ['status' => 'DELIVERED', 'note' => 'Delivered to customer', 'at' => daysAgo(5)],
                ],
            );

            // Shipped
            seedOrder(
                $demoId,
                'NC-260002-SHIP1',
                'SHIPPED',
                'DEMO',
                daysAgo(3),
                [['product' => $watch, 'qty' => 1]],
                [
                    ['status' => 'PLACED', 'note' => 'Order placed', 'at' => daysAgo(3)],
                    ['status' => 'CONFIRMED', 'note' => null, 'at' => daysAgo(3, 14)],
                    ['status' => 'PROCESSING', 'note' => null, 'at' => daysAgo(2)],
                    ['status' => 'SHIPPED', 'note' => 'In transit', 'at' => daysAgo(1)],
                ],
            );

            // Placed (cancellable from the customer dashboard)
            seedOrder(
                $demoId,
                'NC-260003-PLAC1',
                'PLACED',
                'COD',
                daysAgo(0, 9),
                [['product' => $macbook, 'qty' => 1], ['product' => $shirt, 'qty' => 2]],
                [['status' => 'PLACED', 'note' => 'Order placed', 'at' => daysAgo(0, 9)]],
            );

            // Cancelled
            seedOrder(
                $demoId,
                'NC-260004-CANC1',
                'CANCELLED',
                'COD',
                daysAgo(6),
                [['product' => $wok, 'qty' => 3]],
                [
                    ['status' => 'PLACED', 'note' => 'Order placed', 'at' => daysAgo(6)],
                    ['status' => 'CANCELLED', 'note' => 'Cancelled at customer request', 'at' => daysAgo(6, 15)],
                ],
            );
        }

        // 6. Demo customer's cart
        $cart = Database::fetchOne('SELECT * FROM carts WHERE user_id = ?', [$demoId]);
        if ($cart === null) {
            $now = Util::now();
            Database::execute(
                'INSERT INTO carts (user_id, created_at, updated_at) VALUES (?,?,?)',
                [$demoId, $now, $now],
            );
            $cart = Database::fetchOne('SELECT * FROM carts WHERE user_id = ?', [$demoId]);
        }
        $cartId = (int) $cart['id'];
        $cartCount = (int) Database::fetchValue('SELECT COUNT(*) FROM cart_items WHERE cart_id = ?', [$cartId]);
        if ($cartCount === 0) {
            $watch = productBySku('NC-1010');
            $wok = productBySku('NC-1025');
            $now = Util::now();
            Database::execute(
                'INSERT INTO cart_items (cart_id, product_id, quantity, created_at, updated_at) VALUES (?,?,?,?,?)',
                [$cartId, (int) $watch['id'], 1, $now, $now],
            );
            Database::execute(
                'INSERT INTO cart_items (cart_id, product_id, quantity, created_at, updated_at) VALUES (?,?,?,?,?)',
                [$cartId, (int) $wok['id'], 2, $now, $now],
            );
        }
    });

    $counts = [
        'categories' => (int) Database::fetchValue('SELECT COUNT(*) FROM categories'),
        'products' => (int) Database::fetchValue('SELECT COUNT(*) FROM products'),
        'users' => (int) Database::fetchValue('SELECT COUNT(*) FROM users'),
        'orders' => (int) Database::fetchValue('SELECT COUNT(*) FROM orders'),
    ];
    echo 'Seed complete: ' . json_encode($counts) . "\n";
    if ($isProduction) {
        echo "Production seed: demo admin account was NOT created.\n";
    }
    exit(0);
} catch (Throwable $e) {
    fwrite(STDERR, 'Seed failed: ' . $e->getMessage() . "\n");
    exit(1);
}
