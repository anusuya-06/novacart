<?php
declare(strict_types=1);

final class CartController
{
    /** GET /api/cart */
    public static function index(array $params = []): void
    {
        $auth = Auth::authenticate();
        Response::ok(['cart' => self::cartDto($auth['userId'])]);
    }

    /** POST /api/cart/items — add to cart (stock-limited). */
    public static function add(array $params = []): void
    {
        $auth = Auth::authenticate();
        $b = Request::json();
        $v = new Validator();
        $productId = $v->intVal($b, 'productId', 'productId', true, 1, null, 'Choose a product');
        $quantity = array_key_exists('quantity', $b) && $b['quantity'] !== null
            ? $v->intVal($b, 'quantity', 'quantity', true, 1, 99, 'Quantity must be between 1 and 99')
            : 1;
        $v->throwIfErrors();

        $userId = $auth['userId'];
        Database::transaction(static function () use ($userId, $productId, $quantity): void {
            $product = Database::fetchOne('SELECT id, name, stock, is_active FROM products WHERE id = ? FOR UPDATE', [$productId]);
            if ($product === null || !(int) $product['is_active']) {
                throw ApiException::notFound('Product not found');
            }
            if ((int) $product['stock'] <= 0) {
                throw ApiException::conflict('"' . $product['name'] . '" is out of stock');
            }

            $cart = self::cartRow($userId);
            $existing = Database::fetchOne(
                'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? FOR UPDATE',
                [$cart['id'], $productId],
            );
            $newQuantity = ($existing !== null ? (int) $existing['quantity'] : 0) + (int) $quantity;
            if ($newQuantity > (int) $product['stock']) {
                throw ApiException::conflict(
                    (int) $product['stock'] < 1
                        ? 'Out of stock'
                        : 'Only ' . (int) $product['stock'] . ' left in stock for "' . $product['name'] . '"',
                );
            }

            $now = Util::now();
            if ($existing !== null) {
                Database::execute('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?', [$newQuantity, $now, $existing['id']]);
            } else {
                Database::execute(
                    'INSERT INTO cart_items (cart_id, product_id, quantity, created_at, updated_at) VALUES (?,?,?,?,?)',
                    [$cart['id'], $productId, $quantity, $now, $now],
                );
            }
            Database::execute('UPDATE carts SET updated_at = ? WHERE id = ?', [$now, $cart['id']]);
        });

        Response::created(['cart' => self::cartDto($userId)]);
    }

    /** PATCH /api/cart/items/:id — change quantity (1..stock). */
    public static function update(array $params = []): void
    {
        $auth = Auth::authenticate();
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $b = Request::json();
        $quantity = $v->intVal($b, 'quantity', 'quantity', true, 1, 99, 'Quantity must be between 1 and 99');
        $v->throwIfErrors();

        $userId = $auth['userId'];
        Database::transaction(static function () use ($userId, $id, $quantity): void {
            $item = Database::fetchOne(
                'SELECT ci.*, p.name AS product_name, p.stock AS product_stock
                 FROM cart_items ci
                 JOIN carts c ON c.id = ci.cart_id
                 JOIN products p ON p.id = ci.product_id
                 WHERE ci.id = ? AND c.user_id = ?
                 FOR UPDATE',
                [$id, $userId],
            );
            if ($item === null) {
                throw ApiException::notFound('Cart item not found');
            }
            $stock = (int) $item['product_stock'];
            if ((int) $quantity > $stock) {
                throw ApiException::conflict(
                    $stock < 1
                        ? '"' . $item['product_name'] . '" is out of stock'
                        : 'Only ' . $stock . ' left in stock for "' . $item['product_name'] . '"',
                );
            }
            $now = Util::now();
            Database::execute('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?', [$quantity, $now, $id]);
            Database::execute('UPDATE carts SET updated_at = ? WHERE id = ?', [$now, $item['cart_id']]);
        });

        Response::ok(['cart' => self::cartDto($userId)]);
    }

    /** DELETE /api/cart/items/:id */
    public static function destroy(array $params = []): void
    {
        $auth = Auth::authenticate();
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $userId = $auth['userId'];
        $cart = self::cartRow($userId);
        $item = Database::fetchOne(
            'SELECT ci.id, ci.cart_id FROM cart_items ci JOIN carts c ON c.id = ci.cart_id WHERE ci.id = ? AND c.user_id = ?',
            [$id, $userId],
        );
        if ($item === null) {
            throw ApiException::notFound('Cart item not found');
        }
        Database::execute('DELETE FROM cart_items WHERE id = ?', [$id]);
        Database::execute('UPDATE carts SET updated_at = ? WHERE id = ?', [Util::now(), $cart['id']]);
        Response::noContent();
    }

    /**
     * Returns the user's cart row, creating it on first use.
     *
     * @return array<string,mixed>
     */
    private static function cartRow(int $userId): array
    {
        $cart = Database::fetchOne('SELECT * FROM carts WHERE user_id = ?', [$userId]);
        if ($cart !== null) {
            return $cart;
        }
        $now = Util::now();
        try {
            Database::execute('INSERT INTO carts (user_id, created_at, updated_at) VALUES (?,?,?)', [$userId, $now, $now]);
        } catch (PDOException $e) {
            if (!Database::isDuplicateKey($e)) {
                throw $e;
            }
        }
        $cart = Database::fetchOne('SELECT * FROM carts WHERE user_id = ?', [$userId]);
        if ($cart === null) {
            throw new RuntimeException('Could not create cart');
        }
        return $cart;
    }

    /**
     * Cart DTO with server-computed totals (prices always come from the DB).
     *
     * @return array<string,mixed>
     */
    private static function cartDto(int $userId): array
    {
        $cart = self::cartRow($userId);
        $rows = Database::fetchAll(
            'SELECT ci.id, ci.quantity, p.id AS product_id, p.name, p.slug, p.price, p.stock,
                    (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position ASC, pi.id ASC LIMIT 1) AS image_url
             FROM cart_items ci
             JOIN products p ON p.id = ci.product_id
             WHERE ci.cart_id = ?
             ORDER BY ci.created_at ASC, ci.id ASC',
            [$cart['id']],
        );

        $items = [];
        $subtotalPaise = 0;
        $itemCount = 0;
        foreach ($rows as $row) {
            $unitPaise = Util::paise($row['price']);
            $qty = (int) $row['quantity'];
            $linePaise = $unitPaise * $qty;
            $subtotalPaise += $linePaise;
            $itemCount += $qty;
            $items[] = [
                'id' => (int) $row['id'],
                'quantity' => $qty,
                'lineTotal' => Util::rupees($linePaise),
                'product' => [
                    'id' => (int) $row['product_id'],
                    'name' => $row['name'],
                    'slug' => $row['slug'],
                    'price' => Util::rupees($unitPaise),
                    'stock' => (int) $row['stock'],
                    'imageUrl' => $row['image_url'],
                ],
            ];
        }
        $shippingPaise = Util::shippingPaise($subtotalPaise);

        return [
            'id' => (int) $cart['id'],
            'items' => $items,
            'itemCount' => $itemCount,
            'subtotal' => Util::rupees($subtotalPaise),
            'shipping' => Util::rupees($shippingPaise),
            'total' => Util::rupees($subtotalPaise + $shippingPaise),
        ];
    }
}
