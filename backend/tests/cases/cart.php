<?php
declare(strict_types=1);

function runCartTests(Runner $r, string $base, PDO $pdo): void
{
    $r->group('cart');

    $r->test('requires authentication', function () use ($base): void {
        $guest = testAgent($base);
        T::status($guest->get('/api/cart'), 401);
        T::status($guest->post('/api/cart/items', ['productId' => 1, 'quantity' => 1]), 401);
        T::status($guest->patch('/api/cart/items/1', ['quantity' => 2]), 401);
        T::status($guest->delete('/api/cart/items/1'), 401);
    });

    $r->test('returns the signed-in user\'s cart with server-computed totals', function () use ($base): void {
        $client = demoAgent($base);
        $res = $client->get('/api/cart');
        T::status($res, 200);
        $cart = $res['json']['data']['cart'];
        T::isType('int', $cart['id']);
        T::isType('array', $cart['items']);
        T::isType('int', $cart['itemCount']);
        T::isType('int', $cart['subtotal']);
        T::isType('int', $cart['shipping']);
        T::isType('int', $cart['total']);

        // Seed data: NC-1010 ×1 + NC-1025 ×2
        T::same(2, count($cart['items']));
        T::same(3, $cart['itemCount']);
        T::same(3, $cart['items'][0]['quantity'] + $cart['items'][1]['quantity']);

        $sum = 0;
        foreach ($cart['items'] as $item) {
            $sum += $item['lineTotal'];
            $expectedLine = round($item['product']['price'] * $item['quantity'], 2);
            T::close($expectedLine, $item['lineTotal']);
            T::has($item['product'], 'stock');
            T::has($item['product'], 'imageUrl');
            T::has($item['product'], 'slug');
        }
        T::close($sum, $cart['subtotal']);
        // Shipping rule: free ≥ ₹999, otherwise ₹79.
        $expectedShipping = $cart['subtotal'] >= 999 ? 0 : ($cart['subtotal'] > 0 ? 79 : 0);
        T::close($expectedShipping, $cart['shipping']);
        T::close($cart['subtotal'] + $cart['shipping'], $cart['total']);
    });

    $r->test('adds items and enforces stock limits', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);

        $added = $client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf());
        T::status($added, 201);
        T::same(1, count($added['json']['data']['cart']['items']));
        T::same(1, $added['json']['data']['cart']['itemCount']);

        // Adding again accumulates quantity.
        $again = $client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf());
        T::status($again, 201);
        T::same(2, $again['json']['data']['cart']['items'][0]['quantity']);

        // Beyond available stock → 409 with a clear message.
        $overflow = $client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 99], csrf());
        T::status($overflow, 409);
        T::matchMessage($overflow, '/left in stock|out of stock/i');

        // Unknown product → 409 if it exists and is out of stock, 404 when missing.
        $missing = $client->post('/api/cart/items', ['productId' => 99999999], csrf());
        T::status($missing, 404);
        T::message($missing, 'Product not found');

        // Out-of-stock seed product (NC-1009 Rolex Cellini Moonphase, stock 0) → 409.
        $client2 = registeredAgent($base);
        $zero = testAgent($base)->get('/api/products?search=Moonphase');
        $zeroProduct = $zero['json']['data']['items'][0] ?? null;
        T::truthy($zeroProduct, 'seeded out-of-stock product should exist');
        T::same(0, $zeroProduct['stock']);
        $outOfStock = $client2->post('/api/cart/items', ['productId' => $zeroProduct['id'], 'quantity' => 1], csrf());
        T::status($outOfStock, 409);
        T::matchMessage($outOfStock, '/out of stock/i');

        // Invalid payloads → 400 with details.
        $badQty = $client2->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 0], csrf());
        T::status($badQty, 400);
        T::in('quantity', T::detailPaths($badQty));
        $noProduct = $client2->post('/api/cart/items', ['quantity' => 1], csrf());
        T::status($noProduct, 400);
        T::in('productId', T::detailPaths($noProduct));
    });

    $r->test('updates quantities and removes items', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);

        $added = $client->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf());
        T::status($added, 201);
        $itemId = $added['json']['data']['cart']['items'][0]['id'];

        $updated = $client->patch('/api/cart/items/' . $itemId, ['quantity' => 3], csrf());
        T::status($updated, 200);
        T::same(3, $updated['json']['data']['cart']['items'][0]['quantity']);

        $tooMany = $client->patch('/api/cart/items/' . $itemId, ['quantity' => 99], csrf());
        T::status($tooMany, 409);
        T::matchMessage($tooMany, '/left in stock|out of stock/i');

        $bad = $client->patch('/api/cart/items/' . $itemId, ['quantity' => 0], csrf());
        T::status($bad, 400);

        $removed = $client->delete('/api/cart/items/' . $itemId, csrf());
        T::status($removed, 204);
        T::same('', $removed['raw']);

        $after = $client->get('/api/cart');
        T::same(0, count($after['json']['data']['cart']['items']));
        T::same(0, $after['json']['data']['cart']['subtotal']);
        T::same(0, $after['json']['data']['cart']['shipping']);

        $again = $client->delete('/api/cart/items/' . $itemId, csrf());
        T::status($again, 404);
        T::message($again, 'Cart item not found');
    });

    $r->test('never lets one user touch another user\'s cart items', function () use ($base): void {
        $alice = registeredAgent($base);
        $mallory = registeredAgent($base);

        $product = pickInStockProduct($alice);
        $added = $alice->post('/api/cart/items', ['productId' => $product['id'], 'quantity' => 1], csrf());
        T::status($added, 201);
        $aliceItemId = $added['json']['data']['cart']['items'][0]['id'];

        $steal = $mallory->patch('/api/cart/items/' . $aliceItemId, ['quantity' => 5], csrf());
        T::status($steal, 404);

        $deleteSteal = $mallory->delete('/api/cart/items/' . $aliceItemId, csrf());
        T::status($deleteSteal, 404);

        // Alice's item is untouched.
        $aliceCart = $alice->get('/api/cart');
        $found = null;
        foreach ($aliceCart['json']['data']['cart']['items'] as $item) {
            if ($item['id'] === $aliceItemId) {
                $found = $item;
            }
        }
        T::truthy($found, 'alice\'s cart item must still exist');
        T::same(1, $found['quantity']);
    });

    $r->test('rejects cart mutations without the CSRF header', function () use ($base): void {
        $client = registeredAgent($base);
        $product = pickInStockProduct($client);

        $res = $client->post('/api/cart/items', ['productId' => $product['id']]);
        T::status($res, 403);
        T::message($res, 'Missing X-Requested-With: XMLHttpRequest header');

        $added = $client->post('/api/cart/items', ['productId' => $product['id']], csrf());
        T::status($added, 201);
        $itemId = $added['json']['data']['cart']['items'][0]['id'];

        T::status($client->patch('/api/cart/items/' . $itemId, ['quantity' => 2]), 403);
        T::status($client->delete('/api/cart/items/' . $itemId), 403);
    });
}
