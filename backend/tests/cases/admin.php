<?php
declare(strict_types=1);

function runAdminTests(Runner $r, string $base, PDO $pdo): void
{
    $r->group('admin dashboard & management');

    $r->test('computes dashboard stats from real database records', function () use ($base, $pdo): void {
        $admin = adminAgent($base);
        $res = $admin->get('/api/admin/dashboard');
        T::status($res, 200);

        $totals = $res['json']['data']['totals'];
        $recentOrders = $res['json']['data']['recentOrders'];
        $lowStock = $res['json']['data']['lowStock'];

        // Recompute everything independently from the database and compare.
        $products = (int) $pdo->query('SELECT COUNT(*) FROM products WHERE is_active = 1')->fetchColumn();
        $customers = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'USER'")->fetchColumn();
        $orders = (int) $pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn();
        $pending = (int) $pdo->query("SELECT COUNT(*) FROM orders WHERE status NOT IN ('DELIVERED','CANCELLED')")->fetchColumn();
        $delivered = (int) $pdo->query("SELECT COUNT(*) FROM orders WHERE status = 'DELIVERED'")->fetchColumn();
        $revenue = (float) $pdo->query("SELECT COALESCE(SUM(total), 0) FROM orders WHERE status = 'DELIVERED'")->fetchColumn();

        T::same($products, $totals['products']);
        T::same($customers, $totals['customers']);
        T::same($orders, $totals['orders']);
        T::same($pending, $totals['pendingOrders']);
        T::same($delivered, $totals['deliveredOrders']);
        T::close($revenue, $totals['revenue']);
        T::gt($totals['revenue'], 0, 'seeded delivered order counts toward revenue');
        T::gt($totals['products'], 25);

        T::ok(is_array($recentOrders));
        T::gt(count($recentOrders), 0);
        T::lte(count($recentOrders), 6);
        T::has($recentOrders[0], 'customer');
        T::isType('string', $recentOrders[0]['customer']['name']);
        T::isType('string', $recentOrders[0]['customer']['email']);
        T::has($recentOrders[0], 'reference');
        T::has($recentOrders[0], 'itemCount');

        T::ok(is_array($lowStock));
        T::gt(count($lowStock), 0, 'seed data has low-stock products');
        T::lte(count($lowStock), 8);
        foreach ($lowStock as $item) {
            T::lte($item['stock'], 10);
            T::gt($item['stock'], 0 - 1);
            T::has($item, 'name');
            T::has($item, 'imageUrl');
        }
    });

    $r->test('lists and searches orders with customer info', function () use ($base): void {
        $admin = adminAgent($base);

        $list = $admin->get('/api/admin/orders?limit=20');
        T::status($list, 200);
        T::gt(count($list['json']['data']['items']), 0);
        $first = $list['json']['data']['items'][0];
        T::match('/^NC-/', $first['reference']);
        T::isType('string', $first['customer']['name']);
        T::isType('string', $first['customer']['email']);
        T::isType('int', $first['customer']['id']);
        T::isType('int', $first['itemCount']);
        T::isType('int', $first['id']);
        T::has($first, 'total');
        T::has($first, 'status');
        T::has($first, 'createdAt');

        // Search by the exact reference narrows to that order.
        $search = $admin->get('/api/admin/orders?search=' . rawurlencode($first['reference']));
        T::status($search, 200);
        T::same(1, count($search['json']['data']['items']));
        T::same($first['reference'], $search['json']['data']['items'][0]['reference']);

        // Status filter
        $filtered = $admin->get('/api/admin/orders?status=DELIVERED&limit=48');
        T::status($filtered, 200);
        T::gt($filtered['json']['data']['total'], 0);
        foreach ($filtered['json']['data']['items'] as $order) {
            T::same('DELIVERED', $order['status']);
        }

        T::status($admin->get('/api/admin/orders?status=BOGUS'), 400);
        T::status($admin->get('/api/admin/orders?limit=999'), 400);

        // Full detail includes the customer block.
        $detail = $admin->get('/api/admin/orders/' . $first['id']);
        T::status($detail, 200);
        T::same($first['reference'], $detail['json']['data']['order']['reference']);
        T::same($first['customer']['email'], $detail['json']['data']['order']['customer']['email']);
        T::has($detail['json']['data']['order']['customer'], 'phone');
        T::ok(is_array($detail['json']['data']['order']['items']));
        T::status($admin->get('/api/admin/orders/99999999'), 404);
        T::status($admin->get('/api/admin/orders/abc'), 400);

        // Admins may also open any customer's order through the customer endpoint.
        $anyOrder = $admin->get('/api/orders/' . $first['id']);
        T::status($anyOrder, 200);
    });

    $r->test('validates status transitions and restores stock on admin cancel', function () use ($base, $pdo): void {
        $admin = adminAgent($base);
        $customer = registeredAgent($base);

        $product = pickInStockProduct($customer);
        T::status($customer->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);
        $placed = $customer->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $orderId = $placed['json']['data']['order']['id'];

        // Illegal jump: PLACED → SHIPPED
        $illegal = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => 'SHIPPED'], csrf());
        T::status($illegal, 409);
        T::message($illegal, 'Cannot change status from PLACED to SHIPPED');

        // Legal: PLACED → CONFIRMED with a note
        $confirmed = $admin->patch('/api/admin/orders/' . $orderId . '/status', [
            'status' => 'CONFIRMED',
            'note' => 'Payment verified',
        ], csrf());
        T::status($confirmed, 200);
        T::same('CONFIRMED', $confirmed['json']['data']['order']['status']);
        $history = $confirmed['json']['data']['order']['statusHistory'];
        T::same('CONFIRMED', $history[count($history) - 1]['status']);
        T::same('Payment verified', $history[count($history) - 1]['note']);

        // Same-status transition → 409 with a clear message.
        $same = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => 'CONFIRMED'], csrf());
        T::status($same, 409);
        T::message($same, 'Order is already confirmed');

        // Invalid status value → 400
        $bad = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => 'LOST'], csrf());
        T::status($bad, 400);
        T::in('status', T::detailPaths($bad));

        // Terminal state: DELIVERED cannot move anywhere (force it in the DB for this check).
        $stmt = $pdo->prepare("UPDATE orders SET status = 'DELIVERED' WHERE id = ?");
        $stmt->execute([$orderId]);
        $fromDelivered = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => 'SHIPPED'], csrf());
        T::status($fromDelivered, 409);
        T::matchMessage($fromDelivered, '/DELIVERED/');

        // Admin cancel on a fresh order restores stock.
        $stockBeforeCancel = testAgent($base)->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];
        T::status($customer->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);
        $second = $customer->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($second, 201);
        $secondId = $second['json']['data']['order']['id'];
        T::same($stockBeforeCancel - 1, testAgent($base)->get('/api/products/' . $product['id'])['json']['data']['product']['stock']);

        $cancelled = $admin->patch('/api/admin/orders/' . $secondId . '/status', [
            'status' => 'CANCELLED',
            'note' => 'Out of stock at warehouse',
        ], csrf());
        T::status($cancelled, 200);
        T::same('CANCELLED', $cancelled['json']['data']['order']['status']);

        $stockAfter = testAgent($base)->get('/api/products/' . $product['id'])['json']['data']['product']['stock'];
        T::same($stockBeforeCancel, $stockAfter); // restored after cancel

        // Cancelled is terminal too.
        $revive = $admin->patch('/api/admin/orders/' . $secondId . '/status', ['status' => 'CONFIRMED'], csrf());
        T::status($revive, 409);
    });

    $r->test('walks an order to DELIVERED and marks payment as paid', function () use ($base): void {
        $admin = adminAgent($base);
        $customer = registeredAgent($base);

        $product = pickInStockProduct($customer);
        T::status($customer->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf()), 201);
        $placed = $customer->post('/api/orders', [
            'idempotencyKey' => newIdempotencyKey(),
            'paymentMethod' => 'COD',
            'shippingAddress' => validAddress(),
        ], csrf());
        T::status($placed, 201);
        $order = $placed['json']['data']['order'];
        T::same('PENDING', $order['paymentStatus']);
        $orderId = $order['id'];

        $last = null;
        foreach (['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as $status) {
            $last = $admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => $status], csrf());
            T::status($last, 200, "transition to {$status}");
            T::same($status, $last['json']['data']['order']['status']);
            if ($status !== 'DELIVERED') {
                T::same('PENDING', $last['json']['data']['order']['paymentStatus']);
            }
        }
        T::same('PAID', $last['json']['data']['order']['paymentStatus'], 'COD collected on delivery');

        $statuses = array_column($last['json']['data']['order']['statusHistory'], 'status');
        T::same(['PLACED', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'], $statuses);

        // DELIVERED is terminal for the admin and for the customer.
        T::status($admin->patch('/api/admin/orders/' . $orderId . '/status', ['status' => 'CANCELLED'], csrf()), 409);
        T::status($customer->patch('/api/orders/' . $orderId . '/cancel', null, csrf()), 409);
    });

    $r->test('lists customers with order counts and lifetime spend', function () use ($base): void {
        $admin = adminAgent($base);

        $list = $admin->get('/api/admin/users?limit=48');
        T::status($list, 200);
        T::gt(count($list['json']['data']['items']), 0);
        $demo = null;
        foreach ($list['json']['data']['items'] as $u) {
            if ($u['email'] === 'demo@novacart.dev') {
                $demo = $u;
            }
        }
        T::truthy($demo, 'demo customer must be listed');
        T::gte($demo['orderCount'], 3, 'seeded sample orders');
        T::gt($demo['totalSpent'], 0);
        T::missing($demo, 'passwordHash', 'never expose password hashes');
        T::missing($demo, 'password_hash', 'never expose password hashes');
        T::has($demo, 'createdAt');
        T::has($demo, 'phone');

        $search = $admin->get('/api/admin/users?search=demo@novacart.dev');
        T::status($search, 200);
        T::same(1, count($search['json']['data']['items']));

        $detail = $admin->get('/api/admin/users/' . $demo['id']);
        T::status($detail, 200);
        $detailUser = $detail['json']['data']['user'];
        T::same('demo@novacart.dev', $detailUser['email']);
        T::missing($detailUser, 'orderCount', 'user block matches publicUser');
        T::same($demo['orderCount'], count($detail['json']['data']['orders']));
        T::same($demo['orderCount'], $detail['json']['data']['stats']['orderCount']);
        T::gt($detail['json']['data']['stats']['totalSpent'], 0);
        // List totalSpent sums every order; detail stats exclude CANCELLED orders.
        $sumAll = 0.0;
        $sumNonCancelled = 0.0;
        foreach ($detail['json']['data']['orders'] as $order) {
            $sumAll += $order['total'];
            if ($order['status'] !== 'CANCELLED') {
                $sumNonCancelled += $order['total'];
            }
        }
        T::close($sumAll, $demo['totalSpent'], 0.01, 'list totalSpent sums all orders');
        T::close($sumNonCancelled, $detail['json']['data']['stats']['totalSpent'], 0.01, 'detail stats exclude cancelled');

        $missing = $admin->get('/api/admin/users/99999999');
        T::status($missing, 404);
        T::message($missing, 'Customer not found');
        T::status($admin->get('/api/admin/users/abc'), 400);
        T::status($admin->get('/api/admin/users?limit=999'), 400);
    });

    $r->test('exposes admin-only endpoints to admins and blocks everyone else', function () use ($base): void {
        $admin = adminAgent($base);
        $customer = registeredAgent($base);
        $demo = demoAgent($base);

        T::status($admin->get('/api/admin/orders'), 200);
        T::status($customer->get('/api/admin/orders'), 403);
        T::status($demo->get('/api/admin/users'), 403);
        T::status(testAgent($base)->get('/api/admin/products'), 401);
        T::status(testAgent($base)->get('/api/admin/users'), 401);
        T::status(testAgent($base)->get('/api/admin/orders'), 401);

        // Even direct PATCH attempts by non-admins are blocked.
        $patch = $customer->patch('/api/admin/orders/1/status', ['status' => 'CANCELLED'], csrf());
        T::status($patch, 403);
        T::message($patch, 'Admin access required');

        // Non-admin cannot access admin customer detail or product archive.
        T::status($customer->get('/api/admin/users/1'), 403);
        T::status($customer->post('/api/categories', ['name' => 'Nope'], csrf()), 403);
        T::status($customer->patch('/api/categories/1', ['name' => 'Nope'], csrf()), 403);
        T::status($customer->delete('/api/categories/1', csrf()), 403);
        T::status(testAgent($base)->post('/api/categories', ['name' => 'Nope'], csrf()), 401);
    });

    $r->test('paginates admin product lists and filters archived products', function () use ($base): void {
        $admin = adminAgent($base);

        $active = $admin->get('/api/admin/products?limit=5');
        T::status($active, 200);
        T::lte(count($active['json']['data']['items']), 5);
        foreach ($active['json']['data']['items'] as $p) {
            T::same(true, $p['isActive']);
        }

        $withArchived = $admin->get('/api/admin/products?includeArchived=true&limit=48');
        T::status($withArchived, 200);
        T::gte($withArchived['json']['data']['total'], $active['json']['data']['total']);
        T::gt($withArchived['json']['data']['total'], $active['json']['data']['total'], 'archived fixtures are included');

        // Search by SKU fragment (list items use the same DTO as the public catalog,
        // so the SKU shows up via the seeded slug `<name>-nc-1001`).
        $bySku = $admin->get('/api/admin/products?search=NC-1001');
        T::status($bySku, 200);
        T::same(1, $bySku['json']['data']['total']);
        T::truthy(str_contains((string) $bySku['json']['data']['items'][0]['slug'], 'nc-1001'));
        T::missing($bySku['json']['data']['items'][0], 'sku', 'list DTO omits detail-only fields');

        // Category filter
        $laptops = $admin->get('/api/admin/products?category=laptops&limit=48');
        T::status($laptops, 200);
        foreach ($laptops['json']['data']['items'] as $p) {
            T::same('laptops', $p['category']['slug']);
        }

        T::status($admin->get('/api/admin/products?includeArchived=maybe'), 400);
        T::status($admin->get('/api/admin/products?limit=999'), 400);
    });
}
