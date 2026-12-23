<?php
declare(strict_types=1);

function runProductTests(Runner $r, string $base, PDO $pdo): void
{
    $r->group('products & categories');

    $r->test('lists active products with pagination metadata', function () use ($base): void {
        $res = testAgent($base)->get('/api/products?page=1&limit=12');
        T::status($res, 200);
        $data = $res['json']['data'];
        T::gt(count($data['items']), 0);
        T::lte(count($data['items']), 12);
        T::same(1, $data['page']);
        T::same(12, $data['limit']);
        T::gte($data['total'], 25, '25+ seeded products');
        T::same((int) ceil($data['total'] / 12), $data['totalPages']);

        $first = $data['items'][0];
        T::isType('int', $first['id']);
        T::isType('string', $first['name']);
        T::isType('int', $first['price']);
        T::isType('int', $first['stock']);
        T::isType('int', $first['category']['id']);
        T::isType('string', $first['category']['name']);
        T::isType('string', $first['category']['slug']);
        T::ok($first['imageUrl'] === null || is_string($first['imageUrl']));
        T::same(true, $first['isActive']);
    });

    $r->test('searches by keyword', function () use ($base): void {
        $res = testAgent($base)->get('/api/products?search=macbook');
        T::status($res, 200);
        T::gte($res['json']['data']['total'], 1);
        foreach ($res['json']['data']['items'] as $item) {
            $haystack = strtolower($item['name'] . ' ' . $item['category']['slug']);
            T::truthy(str_contains($haystack, 'macbook'), 'every search hit mentions macbook');
        }
    });

    $r->test('filters by category slug and price range', function () use ($base): void {
        $client = testAgent($base);

        $byCategory = $client->get('/api/products?category=laptops&limit=48');
        T::status($byCategory, 200);
        T::gte($byCategory['json']['data']['total'], 1);
        foreach ($byCategory['json']['data']['items'] as $item) {
            T::same('laptops', $item['category']['slug']);
        }

        $byPrice = $client->get('/api/products?minPrice=500&maxPrice=5000&limit=48');
        T::status($byPrice, 200);
        T::gt($byPrice['json']['data']['total'], 0);
        foreach ($byPrice['json']['data']['items'] as $item) {
            T::gte($item['price'], 500);
            T::lte($item['price'], 5000);
        }

        $featured = $client->get('/api/products?featured=true&limit=48');
        T::status($featured, 200);
        T::same(5, $featured['json']['data']['total']);
        foreach ($featured['json']['data']['items'] as $item) {
            T::same(true, $item['featured']);
        }
    });

    $r->test('sorts by price ascending and descending', function () use ($base): void {
        $client = testAgent($base);
        $asc = $client->get('/api/products?sort=price_asc&limit=20');
        $desc = $client->get('/api/products?sort=price_desc&limit=20');
        T::status($asc, 200);
        T::status($desc, 200);

        $ascPrices = array_column($asc['json']['data']['items'], 'price');
        $descPrices = array_column($desc['json']['data']['items'], 'price');
        $sortedAsc = $ascPrices;
        sort($sortedAsc);
        $sortedDesc = $descPrices;
        rsort($sortedDesc);
        T::same($sortedAsc, $ascPrices);
        T::same($sortedDesc, $descPrices);
        T::lte($ascPrices[0], $descPrices[0]);
    });

    $r->test('paginates: page 2 returns a different slice', function () use ($base): void {
        $client = testAgent($base);
        $page1 = $client->get('/api/products?limit=5&page=1');
        $page2 = $client->get('/api/products?limit=5&page=2');
        T::same(5, count($page1['json']['data']['items']));
        T::same(2, $page2['json']['data']['page']);
        $ids1 = array_column($page1['json']['data']['items'], 'id');
        $ids2 = array_column($page2['json']['data']['items'], 'id');
        foreach ($ids1 as $id) {
            T::notIn($id, $ids2, 'page slices must not overlap');
        }
    });

    $r->test('returns product detail with images, specs and related items', function () use ($base): void {
        $client = testAgent($base);
        $list = $client->get('/api/products?limit=12');
        $target = null;
        foreach ($list['json']['data']['items'] as $item) {
            if (!empty($item['imageUrl'])) {
                $target = $item;
                break;
            }
        }
        T::truthy($target, 'seed data should contain a product with an image');

        $res = $client->get('/api/products/' . $target['id']);
        T::status($res, 200);
        $product = $res['json']['data']['product'];
        T::same($target['id'], $product['id']);
        T::isType('string', $product['description']);
        T::isType('string', $product['sku']);
        T::truthy(is_array($product['images']) && count($product['images']) >= 1);
        T::isType('array', $product['specifications']);
        T::gt(count($product['specifications']), 0);
        T::ok(is_array($res['json']['data']['related']));
        T::lte(count($res['json']['data']['related']), 4);
        foreach ($res['json']['data']['related'] as $rel) {
            T::ok($rel['id'] !== $target['id'], 'related must not include the product itself');
            T::same($product['category']['slug'], $rel['category']['slug']);
        }

        $missing = $client->get('/api/products/99999999');
        T::status($missing, 404);
        T::message($missing, 'Product not found');

        $invalid = $client->get('/api/products/not-a-number');
        T::status($invalid, 400);
    });

    $r->test('rejects invalid query parameters', function () use ($base): void {
        $client = testAgent($base);
        $res = $client->get('/api/products?limit=999');
        T::status($res, 400);
        T::same('Validation failed', $res['json']['error']['message'] ?? null);
        T::gt(T::detailCount($res), 0);
        T::in('limit', T::detailPaths($res));

        T::status($client->get('/api/products?sort=cheapest'), 400);
        T::status($client->get('/api/products?minPrice=abc'), 400);
        T::status($client->get('/api/products?featured=maybe'), 400);
        T::status($client->get('/api/products?page=0'), 400);
        T::status($client->get('/api/products?search='), 400);
    });

    $r->test('supports admin product CRUD and archives (never hard-deletes)', function () use ($base, $pdo): void {
        $admin = adminAgent($base);
        $customer = registeredAgent($base);

        // Non-admin cannot create.
        $forbidden = $customer->post('/api/products', [
            'name' => 'Sneaky Product',
            'description' => 'Attempting to create a product as a customer.',
            'price' => 100,
            'stock' => 5,
            'categoryId' => 1,
        ], csrf());
        T::status($forbidden, 403);

        // Guests get 401.
        $guest = testAgent($base)->post('/api/products', [
            'name' => 'Guest Product',
            'description' => 'Guest should not be able to create a product.',
            'price' => 100,
            'stock' => 5,
            'categoryId' => 1,
        ], csrf());
        T::status($guest, 401);

        $categories = testAgent($base)->get('/api/categories');
        $categoryId = $categories['json']['data']['items'][0]['id'];

        // Create
        $create = $admin->post('/api/products', [
            'name' => 'Aurora Desk Lamp',
            'description' => 'A warm, dimmable LED desk lamp with a solid oak base.',
            'price' => 2499.5,
            'stock' => 15,
            'categoryId' => $categoryId,
            'imageUrl' => 'https://cdn.dummyjson.com/product-images/home-decoration/aurora-lamp/1.webp',
            'specifications' => [['label' => 'Material', 'value' => 'Oak / Aluminium']],
            'featured' => true,
        ], csrf());
        T::status($create, 201);
        $created = $create['json']['data']['product'];
        $createdId = $created['id'];
        T::close(2499.5, $created['price']);
        T::same(1, count($created['images']));
        T::same(true, $created['featured']);
        T::match('/^NC-[0-9A-F]{8}$/', $created['sku']);
        T::same('Aurora Desk Lamp - view 1', $created['images'][0]['alt']);

        // Validation failure on bad payload
        $invalid = $admin->post('/api/products', [
            'name' => 'X',
            'description' => 'short',
            'price' => -5,
            'stock' => -1,
            'categoryId' => $categoryId,
        ], csrf());
        T::status($invalid, 400);
        $paths = T::detailPaths($invalid);
        T::in('price', $paths);
        T::in('stock', $paths);
        T::in('name', $paths);
        T::in('description', $paths);

        // Unknown category
        $badCategory = $admin->post('/api/products', [
            'name' => 'Orphan Product',
            'description' => 'A product pointing at a category that does not exist.',
            'price' => 100,
            'stock' => 1,
            'categoryId' => 99999999,
        ], csrf());
        T::status($badCategory, 400);
        T::in('categoryId', T::detailPaths($badCategory));

        // Update price
        $update = $admin->patch('/api/products/' . $createdId, ['price' => 1999], csrf());
        T::status($update, 200);
        T::close(1999, $update['json']['data']['product']['price']);

        // Visible publicly while active
        T::status(testAgent($base)->get('/api/products/' . $createdId), 200);

        // Archive
        $archived = $admin->delete('/api/products/' . $createdId, csrf());
        T::status($archived, 200);
        T::same(false, $archived['json']['data']['product']['isActive']);
        T::same(false, $archived['json']['data']['product']['featured']);

        // Gone from the public catalog
        $gone = testAgent($base)->get('/api/products/' . $createdId);
        T::status($gone, 404);

        // The row still exists (archived, never hard-deleted)
        $row = $pdo->query('SELECT is_active FROM products WHERE id = ' . (int) $createdId)->fetchColumn();
        T::same(0, (int) $row);

        // Still visible to admin with includeArchived
        $adminList = $admin->get('/api/admin/products?includeArchived=true&limit=48');
        T::status($adminList, 200);
        $found = null;
        foreach ($adminList['json']['data']['items'] as $item) {
            if ($item['id'] === $createdId) {
                $found = $item;
            }
        }
        T::truthy($found, 'archived product must be listed with includeArchived=true');
        T::same(false, $found['isActive']);

        // Hidden from the default admin list too
        $defaultList = $admin->get('/api/admin/products?search=Aurora&limit=48');
        T::status($defaultList, 200);
        T::same(0, $defaultList['json']['data']['total']);

        // Non-admin cannot archive.
        T::status($customer->delete('/api/products/' . $createdId, csrf()), 403);
    });

    $r->test('returns categories with active product counts', function () use ($base): void {
        $res = testAgent($base)->get('/api/categories');
        T::status($res, 200);
        $items = $res['json']['data']['items'];
        T::gte(count($items), 5);
        foreach ($items as $cat) {
            T::isType('int', $cat['productCount']);
            T::truthy((string) $cat['slug']);
            T::same(true, $cat['isActive']);
        }
        T::same(7, count($items), '7 seeded categories');
        // 35 seeded products spread across 7 categories, nothing archived in the seed.
        T::same(35, array_sum(array_column($items, 'productCount')));
    });

    $r->test('lets admins create, rename and delete categories', function () use ($base): void {
        $admin = adminAgent($base);

        $create = $admin->post('/api/categories', ['name' => 'Outdoor Gear'], csrf());
        T::status($create, 201);
        T::same('outdoor-gear', $create['json']['data']['category']['slug']);
        T::same(0, $create['json']['data']['category']['productCount']);
        $categoryId = $create['json']['data']['category']['id'];

        $dup = $admin->post('/api/categories', ['name' => 'Outdoor Gear'], csrf());
        T::status($dup, 409);

        $dupSlug = $admin->post('/api/categories', ['name' => 'Outdoor Gear 2', 'slug' => 'outdoor-gear'], csrf());
        T::status($dupSlug, 409);

        $badSlug = $admin->post('/api/categories', ['name' => 'Camping', 'slug' => 'Not A Slug!'], csrf());
        T::status($badSlug, 400);
        T::in('slug', T::detailPaths($badSlug));

        $rename = $admin->patch('/api/categories/' . $categoryId, ['name' => 'Outdoor & Camping'], csrf());
        T::status($rename, 200);
        T::same('Outdoor & Camping', $rename['json']['data']['category']['name']);
        T::same('outdoor-gear', $rename['json']['data']['category']['slug']);

        $empty = $admin->patch('/api/categories/' . $categoryId, [], csrf());
        T::status($empty, 400);

        // A category that still has active products cannot be deleted.
        $cats = testAgent($base)->get('/api/categories');
        $usedId = $cats['json']['data']['items'][0]['id'];
        $blocked = $admin->delete('/api/categories/' . $usedId, csrf());
        T::status($blocked, 409);
        T::matchMessage($blocked, '/active product/');

        $del = $admin->delete('/api/categories/' . $categoryId, csrf());
        T::status($del, 200);
        T::same('outdoor-gear', $del['json']['data']['category']['slug']);

        T::status($admin->delete('/api/categories/' . $categoryId, csrf()), 404);
        T::status($admin->patch('/api/categories/99999999', ['name' => 'Ghost Category'], csrf()), 404);
    });
}
