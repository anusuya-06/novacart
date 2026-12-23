<?php
declare(strict_types=1);

function runOrderTests(Runner $r, string $base, PDO $pdo): void
{
    $r->group('orders & checkout');

    $r->test('checks out with server-computed pricing, stock decrement and history', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);

        $added = $client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 2], csrf());
        T::status($added, 201);

        $cartBefore = $client->get('/api/cart')['json']['data']['cart'];
        $stockBefore = $client->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];

        $res = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
            'note' => 'Please leave at the front desk',
        ], csrf());
        T::status($res, 201);
        $order = $res['json']['data']['order'];

        T::match('/^NC-\d{6}-[0-9A-F]{6}$/', $order['reference']);
        T::same('PLACED', $order['status']);
        T::same('COD', $order['paymentMethod']);
        T::same('PENDING', $order['paymentStatus']);
        T::close($cartBefore['subtotal'], $order['subtotal']);
        T::close($cartBefore['shipping'], $order['shipping']);
        T::close($cartBefore['total'], $order['total']);
        T::close($order['subtotal'] + $order['shipping'], $order['total']);
        T::same(1, count($order['items']));
        T::same(2, $order['items'][0]['quantity']);
        T::close($order['subtotal'], $order['items'][0]['lineTotal']);
        T::same($product['name'], $order['items'][0]['name']);
        T::same(validAddress()['fullName'], $order['shippingAddress']['fullName']);
        T::same(validAddress()['city'], $order['shippingAddress']['city']);
        T::same(validAddress()['postalCode'], $order['shippingAddress']['postalCode']);
        T::same('PLACED', $order['statusHistory'][0]['status']);
        T::same('Order placed', $order['statusHistory'][0]['note']);
        T::same('Please leave at the front desk', $order['note']);

        // Stock was decremented server-side.
        $stockAfter = $client->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];
        T::same($stockBefore - 2, $stockAfter);

        // Cart is empty after checkout.
        $cartAfter = $client->get('/api/cart')['json']['data']['cart'];
        T::same(0, count($cartAfter['items']));
        T::close(0, $cartAfter['subtotal']);
        T::close(0, $cartAfter['shipping']);
        T::close(0, $cartAfter['total']);
    });

    $r->test('marks simulated (DEMO) payments as paid — no real payment data is ever collected', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);
        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);

        $res = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'DEMO',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($res, 201);
        T::same('DEMO', $res['json']['data']['order']['paymentMethod']);
        T::same('PAID', $res['json']['data']['order']['paymentStatus']);
        // No card fields anywhere in the order payload.
        T::notMatch('/card|cvv|expiry/i', json_encode($res['json']['data']['order']) ?: '');
    });

    $r->test('is idempotent: the same key never creates a duplicate order', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);
        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);

        $payload = [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ];

        $first = $client->post('/api/orders', $payload, csrf());
        T::status($first, 201);

        // Cart is now empty, but a replay must still return the original order.
        $replay = $client->post('/api/orders', $payload, csrf());
        T::status($replay, 200);
        T::same($first['json']['data']['order']['reference'], $replay['json']['data']['order']['reference']);
        T::same($first['json']['data']['order']['id'], $replay['json']['data']['order']['id']);

        $mine = $client->get('/api/orders/my-orders');
        T::same(1, $mine['json']['data']['total']);

        // Another user cannot hijack the same idempotency key.
        $other = registeredAgent($base);
        $otherProduct = pickInStockProduct($other);
        T::status($other->post('/api/cart/items', ['productId' => $otherProduct['id'], 'quantity' => 1], csrf()), 201);
        $hijack = $other->post('/api/orders', $payload, csrf());
        T::status($hijack, 409);
        T::message($hijack, 'Invalid idempotency key');
        // The hijack attempt must not have consumed the other user's cart.
        T::same(1, count($other->get('/api/cart')['json']['data']['cart']['items']));
    });

    $r->test('validates checkout payloads', function () use ($base): void {
        $client = registeredAgent($base);

        // Empty cart → 400
        $empty = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($empty, 400);
        T::message($empty, 'Your cart is empty');

        // Invalid address → 400 with field details
        $product = pickInStockProduct($client);
        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);

        $badAddress = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => array_merge(validAddress(), ['postalCode' => '12']),
        ], csrf());
        T::status($badAddress, 400);
        T::in('shippingAddress.postalCode', T::detailPaths($badAddress));

        // Unknown payment method → 400
        $badMethod = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'PAYPAL',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($badMethod, 400);
        T::in('paymentMethod', T::detailPaths($badMethod));

        // Missing idempotency key / invalid uuid → 400
        $badKey = $client->post('/api/orders', [
            'idempotencyKey' => 'not-a-uuid',
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($badKey, 400);
        T::in('idempotencyKey', T::detailPaths($badKey));

        $missingAll = $client->post('/api/orders', [], csrf());
        T::status($missingAll, 400);
        $paths = T::detailPaths($missingAll);
        T::in('idempotencyKey', $paths);
        T::in('paymentMethod', $paths);
        T::in('shippingAddress', $paths);

        // Card-like fields are ignored — never stored or echoed back.
        $withCard = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'DEMO',
            'shippingAddress' => validAddress(),
            'cardNumber' => '4111111111111111',
            'cvv' => '123',
        ], csrf());
        T::status($withCard, 201);
        T::notMatch('/4111111111111111|cardNumber|cvv/i', (string) $withCard['raw']);
    });

    $r->test('prevents stock from going negative when two orders race for the last units', function () use ($base, $pdo): void {
        $alice = registeredAgent($base);
        $bob = registeredAgent($base);

        $admin = adminAgent($base);
        $categoryId = testAgent($base)->get('/api/categories')['json']['data']['items'][0]['id'];
        $created = $admin->post('/api/products', [
            'name' => 'Limited Edition Test Widget',
            'description' => 'A deliberately scarce product used to verify stock safety.',
            'price' => 499,
            'stock' => 1,
            'categoryId' => $categoryId,
        ], csrf());
        T::status($created, 201);
        $scarceId = $created['json']['data']['product']['id'];

        T::status($alice->post('/api/cart/items', ['productId' => $scarceId, 'quantity' => 1], csrf()), 201);
        // Bob grabs the last unit too — while stock still allows it.
        T::status($bob->post('/api/cart/items', ['productId' => $scarceId, 'quantity' => 1], csrf()), 201);

        $first = $alice->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($first, 201);

        // Bob's checkout must fail — the stock was already taken.
        $second = $bob->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($second, 409);
        T::matchMessage($second, '/stock/i');

        // Stock never went negative; Bob's failed checkout created no order.
        $stmt = $pdo->prepare('SELECT stock FROM products WHERE id = ?');
        $stmt->execute([$scarceId]);
        T::same(0, (int) $stmt->fetchColumn());
        $bobOrders = $bob->get('/api/orders/my-orders');
        T::same(0, $bobOrders['json']['data']['total']);
    });

    $r->test('lists own orders and hides other users\' orders', function () use ($base): void {
        $alice = registeredAgent($base);
        $bob = registeredAgent($base);

        $product = pickInStockProduct($alice);
        T::status($alice->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);
        $placed = $alice->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $orderId = $placed['json']['data']['order']['id'];

        $mine = $alice->get('/api/orders/my-orders');
        T::status($mine, 200);
        T::gte($mine['json']['data']['total'], 1);
        T::same($orderId, $mine['json']['data']['items'][0]['id']);
        T::match('/^NC-/', $mine['json']['data']['items'][0]['reference']);
        T::isType('string', $mine['json']['data']['items'][0]['status']);
        $summaryTotal = $mine['json']['data']['items'][0]['total'];
        T::ok(is_int($summaryTotal) || is_float($summaryTotal), 'order total must be a number');
        T::same(1, $mine['json']['data']['items'][0]['itemCount']);
        T::truthy($mine['json']['data']['items'][0]['thumbnail']);

        $ownDetail = $alice->get('/api/orders/' . $orderId);
        T::status($ownDetail, 200);
        T::same($orderId, $ownDetail['json']['data']['order']['id']);

        // Bob cannot see Alice's order — 404 (not 403, to avoid leaking existence).
        $steal = $bob->get('/api/orders/' . $orderId);
        T::status($steal, 404);
        T::message($steal, 'Order not found');

        $bobList = $bob->get('/api/orders/my-orders');
        T::same(0, $bobList['json']['data']['total']);
        T::status($bob->patch('/api/orders/' . $orderId . '/cancel', null, csrf()), 404);

        // Invalid ids
        T::status($alice->get('/api/orders/not-a-number'), 400);
        T::status($alice->get('/api/orders/99999999'), 404);

        // Status filter is validated and applied
        $filtered = $alice->get('/api/orders/my-orders?status=PLACED');
        T::status($filtered, 200);
        T::same(1, $filtered['json']['data']['total']);
        T::status($alice->get('/api/orders/my-orders?status=BOGUS'), 400);
        T::status($alice->get('/api/orders/my-orders?limit=999'), 400);
    });

    $r->test('lets customers cancel eligible orders and restores stock', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);

        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 2], csrf()), 201);
        $stockBefore = $client->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];

        $placed = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $orderId = $placed['json']['data']['order']['id'];

        $cancelled = $client->patch('/api/orders/' . $orderId . '/cancel', null, csrf());
        T::status($cancelled, 200);
        T::same('CANCELLED', $cancelled['json']['data']['order']['status']);
        $history = $cancelled['json']['data']['order']['statusHistory'];
        T::same('CANCELLED', $history[count($history) - 1]['status']);
        T::same(2, count($history));

        // Stock restored to its pre-checkout level.
        $stockAfter = $client->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];
        T::same($stockBefore, $stockAfter);

        // Cancelling twice → 409 (no longer eligible).
        $again = $client->patch('/api/orders/' . $orderId . '/cancel', null, csrf());
        T::status($again, 409);
        T::matchMessage($again, '/cancelled/');
    });

    $r->test('refuses to cancel an order that has shipped', function () use ($base): void {
        $client = registeredAgent($base);
        $admin = adminAgent($base);

        $product = pickInStockProduct($client);
        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);
        $placed = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $orderId = $placed['json']['data']['order']['id'];

        // Walk the order through the pipeline: PLACED → CONFIRMED → PROCESSING → SHIPPED.
        foreach (['CONFIRMED', 'PROCESSING', 'SHIPPED'] as $status) {
            $step = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => $status], csrf());
            T::status($step, 200);
            T::same($status, $step['json']['data']['order']['status']);
        }

        $cancel = $client->patch('/api/orders/' . $orderId . '/cancel', null, csrf());
        T::status($cancel, 409);
        T::matchMessage($cancel, '/shipped/');
    });

    $r->test('requires the CSRF header for checkout and cancellations', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);
        T::status($client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);

        $noCsrf = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ]);
        T::status($noCsrf, 403);
        T::message($noCsrf, 'Missing X-Requested-With: XMLHttpRequest header');

        $placed = $client->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $orderId = $placed['json']['data']['order']['id'];

        T::status($client->patch('/api/orders/' . $orderId . '/cancel', null), 403);

        // A logged-out client cannot check out at all.
        $client->post('/api/auth/logout');
        $afterLogout = $client->post('/api/orders', [], csrf());
        T::status($afterLogout, 401);
    });
}
