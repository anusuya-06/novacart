<?php
declare(strict_types=1);

final class OrderController
{
    private const STATUSES = ['PLACED', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

    /**
     * POST /api/orders — checkout.
     * Runs in a single transaction: stock re-checked and decremented with
     * conditional updates (prevents negative stock), prices computed from the
     * DB, snapshots taken, cart cleared, PLACED history row created.
     */
    public static function store(array $params = []): void
    {
        $auth = Auth::authenticate();
        $userId = $auth['userId'];
        $b = Request::json();
        $v = new Validator();

        $idempotencyKey = $b['idempotencyKey'] ?? null;
        if (!Util::isUuid($idempotencyKey)) {
            $v->err('idempotencyKey', 'Invalid idempotency key');
            $idempotencyKey = null;
        }
        $paymentMethod = $v->enumVal($b, 'paymentMethod', 'paymentMethod', ['COD', 'DEMO'], true, null, 'Choose a payment method');
        $address = self::validateAddress($b['shippingAddress'] ?? null, $v);
        $note = self::optionalNote($b['note'] ?? null, $v);
        $v->throwIfErrors();

        // Idempotency: same key → same order (200, not a duplicate).
        $replay = Database::fetchOne('SELECT * FROM orders WHERE idempotency_key = ?', [$idempotencyKey]);
        if ($replay !== null) {
            if ((int) $replay['user_id'] !== $userId) {
                throw ApiException::conflict('Invalid idempotency key');
            }
            Response::ok(['order' => Serialize::orderFull((int) $replay['id'])]);
            return;
        }

        $orderId = null;
        for ($attempt = 0; $attempt < 3 && $orderId === null; $attempt++) {
            try {
                $orderId = Database::transaction(static function () use ($userId, $paymentMethod, $idempotencyKey, $address, $note): int {
                    $cart = Database::fetchOne('SELECT * FROM carts WHERE user_id = ? FOR UPDATE', [$userId]);
                    if ($cart === null) {
                        throw ApiException::badRequest('Your cart is empty');
                    }
                    $cartItems = Database::fetchAll(
                        'SELECT id, product_id, quantity FROM cart_items WHERE cart_id = ? ORDER BY created_at ASC, id ASC FOR UPDATE',
                        [$cart['id']],
                    );
                    if ($cartItems === []) {
                        throw ApiException::badRequest('Your cart is empty');
                    }

                    // Lock product rows in a deterministic order to avoid deadlocks.
                    $productIds = array_map(static fn(array $i): int => (int) $i['product_id'], $cartItems);
                    sort($productIds);
                    $placeholders = implode(',', array_fill(0, count($productIds), '?'));
                    $productRows = Database::fetchAll(
                        "SELECT * FROM products WHERE id IN ($placeholders) ORDER BY id FOR UPDATE",
                        $productIds,
                    );
                    $byId = [];
                    foreach ($productRows as $row) {
                        $byId[(int) $row['id']] = $row;
                    }

                    // 1. Validate availability & compute totals from DB prices (integer paise).
                    $subtotalPaise = 0;
                    $lines = [];
                    foreach ($cartItems as $item) {
                        $product = $byId[(int) $item['product_id']] ?? null;
                        if ($product === null || !(int) $product['is_active']) {
                            $name = $product['name'] ?? 'This product';
                            throw ApiException::conflict('"' . $name . '" is no longer available');
                        }
                        $qty = (int) $item['quantity'];
                        if ((int) $product['stock'] < $qty) {
                            throw ApiException::conflict(
                                'Insufficient stock for "' . $product['name'] . '" (' . (int) $product['stock'] . ' available)',
                            );
                        }
                        $unitPaise = Util::paise($product['price']);
                        $subtotalPaise += $unitPaise * $qty;
                        $lines[] = ['product' => $product, 'qty' => $qty, 'unit_paise' => $unitPaise];
                    }
                    $shippingPaise = Util::shippingPaise($subtotalPaise);
                    $totalPaise = $subtotalPaise + $shippingPaise;

                    $now = Util::now();

                    // 2. Decrement stock with a guard (WHERE stock >= qty) — no negatives.
                    foreach ($lines as $line) {
                        $updated = Database::execute(
                            'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?',
                            [$line['qty'], $now, (int) $line['product']['id'], $line['qty']],
                        );
                        if ($updated === 0) {
                            throw ApiException::conflict(
                                'Insufficient stock for "' . $line['product']['name'] . '" — please adjust your cart',
                            );
                        }
                    }

                    // 3. Create the order with snapshots, address and initial history row.
                    $reference = self::makeReference();
                    $paymentStatus = $paymentMethod === 'DEMO' ? 'PAID' : 'PENDING';
                    Database::execute(
                        'INSERT INTO orders (reference, user_id, status, payment_method, payment_status, idempotency_key, subtotal, shipping, total, note, created_at, updated_at)
                         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                        [
                            $reference,
                            $userId,
                            'PLACED',
                            $paymentMethod,
                            $paymentStatus,
                            $idempotencyKey,
                            number_format(Util::rupees($subtotalPaise), 2, '.', ''),
                            number_format(Util::rupees($shippingPaise), 2, '.', ''),
                            number_format(Util::rupees($totalPaise), 2, '.', ''),
                            $note,
                            $now,
                            $now,
                        ],
                    );
                    $orderId = Database::lastInsertId();

                    foreach ($lines as $line) {
                        $product = $line['product'];
                        $imageUrl = Database::fetchValue(
                            'SELECT url FROM product_images WHERE product_id = ? ORDER BY position ASC, id ASC LIMIT 1',
                            [(int) $product['id']],
                        );
                        Database::execute(
                            'INSERT INTO order_items (order_id, product_id, name, price, quantity, image_url) VALUES (?,?,?,?,?,?)',
                            [
                                $orderId,
                                (int) $product['id'],
                                $product['name'],
                                number_format(Util::rupees($line['unit_paise']), 2, '.', ''),
                                $line['qty'],
                                $imageUrl === null ? null : (string) $imageUrl,
                            ],
                        );
                    }

                    Database::execute(
                        'INSERT INTO shipping_addresses (order_id, full_name, phone, line1, line2, city, state, postal_code) VALUES (?,?,?,?,?,?,?,?)',
                        [
                            $orderId,
                            $address['fullName'],
                            $address['phone'],
                            $address['line1'],
                            $address['line2'],
                            $address['city'],
                            $address['state'],
                            $address['postalCode'],
                        ],
                    );

                    Database::execute(
                        'INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?,?,?,?)',
                        [$orderId, 'PLACED', 'Order placed', $now],
                    );

                    // 4. Clear the cart.
                    Database::execute('DELETE FROM cart_items WHERE cart_id = ?', [$cart['id']]);
                    Database::execute('UPDATE carts SET updated_at = ? WHERE id = ?', [$now, $cart['id']]);

                    return $orderId;
                });
            } catch (PDOException $e) {
                if (!Database::isDuplicateKey($e)) {
                    throw $e;
                }
                $existing = Database::fetchOne('SELECT * FROM orders WHERE idempotency_key = ?', [$idempotencyKey]);
                if ($existing !== null) {
                    if ((int) $existing['user_id'] !== $userId) {
                        throw ApiException::conflict('Invalid idempotency key');
                    }
                    Response::ok(['order' => Serialize::orderFull((int) $existing['id'])]);
                    return;
                }
                // Otherwise it was a rare reference collision → retry the transaction.
            }
        }

        if ($orderId === null) {
            throw ApiException::conflict('Could not finalize your order — please try again');
        }
        Response::created(['order' => Serialize::orderFull($orderId)]);
    }

    /** GET /api/orders/my-orders — own order history. */
    public static function myOrders(array $params = []): void
    {
        $auth = Auth::authenticate();
        $q = $_GET;
        $v = new Validator();
        $page = array_key_exists('page', $q) ? $v->queryNum($q, 'page', 'page', true, 1) : 1;
        $limit = array_key_exists('limit', $q) ? $v->queryNum($q, 'limit', 'limit', true, 1, 48) : 10;
        $status = $v->enumVal($q, 'status', 'status', self::STATUSES, false, null, 'Invalid order status');
        $v->throwIfErrors();
        $page = (int) ($page ?? 1);
        $limit = (int) ($limit ?? 10);

        $where = 'user_id = ?';
        $args = [$auth['userId']];
        if ($status !== null) {
            $where .= ' AND status = ?';
            $args[] = $status;
        }
        $total = (int) Database::fetchValue("SELECT COUNT(*) FROM orders WHERE $where", $args);
        $offset = ($page - 1) * $limit;
        $rows = Database::fetchAll(
            "SELECT * FROM orders WHERE $where ORDER BY created_at DESC, id DESC LIMIT $limit OFFSET $offset",
            $args,
        );
        Response::ok(Util::paginate(Serialize::orderSummaries($rows), $total, $page, $limit));
    }

    /** GET /api/orders/:id — own order (admins may view any). 404 hides others' orders. */
    public static function show(array $params = []): void
    {
        $auth = Auth::authenticate();
        $raw = (string) ($params['id'] ?? '');
        if (preg_match('/^[1-9][0-9]*$/', $raw) !== 1) {
            throw ApiException::badRequest('Invalid order id');
        }
        $id = (int) $raw;

        $order = Database::fetchOne('SELECT * FROM orders WHERE id = ?', [$id]);
        if ($order === null) {
            throw ApiException::notFound('Order not found');
        }
        if ((int) $order['user_id'] !== $auth['userId'] && $auth['role'] !== 'ADMIN') {
            // 404 (not 403) so other users' orders are not revealed.
            throw ApiException::notFound('Order not found');
        }
        Response::ok(['order' => Serialize::orderFull($id)]);
    }

    /** PATCH /api/orders/:id/cancel — owner only, while PLACED/CONFIRMED. Restores stock. */
    public static function cancel(array $params = []): void
    {
        $auth = Auth::authenticate();
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $order = $id !== null ? Database::fetchOne('SELECT * FROM orders WHERE id = ?', [$id]) : null;
        if ($order === null || (int) $order['user_id'] !== $auth['userId']) {
            throw ApiException::notFound('Order not found');
        }
        if ($order['status'] !== 'PLACED' && $order['status'] !== 'CONFIRMED') {
            throw ApiException::conflict(
                'This order is ' . strtolower((string) $order['status']) . ' and can no longer be cancelled',
            );
        }

        Database::transaction(static function () use ($id): void {
            $now = Util::now();
            // Guard against concurrent cancel/status changes.
            $flipped = Database::execute(
                "UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ? AND status IN ('PLACED','CONFIRMED')",
                [$now, $id],
            );
            if ($flipped === 0) {
                throw ApiException::conflict('This order has already been updated');
            }
            self::restoreStock((int) $id, $now);
            Database::execute(
                'INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?,?,?,?)',
                [$id, 'CANCELLED', 'Cancelled by customer', $now],
            );
        });

        Response::ok(['order' => Serialize::orderFull((int) $id)]);
    }

    /** Restores stock for every line of an order (used on cancellation). */
    public static function restoreStock(int $orderId, string $now): void
    {
        $items = Database::fetchAll('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [$orderId]);
        foreach ($items as $item) {
            Database::execute(
                'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
                [(int) $item['quantity'], $now, (int) $item['product_id']],
            );
        }
    }

    private static function makeReference(): string
    {
        return 'NC-' . gmdate('ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
    }

    /**
     * @param array<string,mixed> $b
     */
    private static function optionalNote(mixed $raw, Validator $v): ?string
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        if (!is_string($raw)) {
            $v->err('note', 'Must be text');
            return null;
        }
        $val = trim($raw);
        if (mb_strlen($val) > 500) {
            $v->err('note', 'Note must be at most 500 characters');
            return null;
        }
        return $val === '' ? null : $val;
    }

    /**
     * @return array<string,mixed>|null
     */
    private static function validateAddress(mixed $addr, Validator $v): ?array
    {
        if (!is_array($addr)) {
            $v->err('shippingAddress', 'Shipping address is required');
            return null;
        }
        $fullName = $v->str($addr, 'fullName', 'shippingAddress.fullName', true, 2, 80, 'Full name is required', 'Full name is too long');

        $phone = null;
        $phoneRaw = $addr['phone'] ?? null;
        if (!is_string($phoneRaw) || preg_match('/^\d{10}$/', trim($phoneRaw)) !== 1) {
            $v->err('shippingAddress.phone', 'Phone must be a 10-digit number');
        } else {
            $phone = trim($phoneRaw);
        }

        $line1 = $v->str($addr, 'line1', 'shippingAddress.line1', true, 3, 200, 'Address line is required', 'Address line is too long');

        $line2 = null;
        if (array_key_exists('line2', $addr) && $addr['line2'] !== null && $addr['line2'] !== '') {
            if (!is_string($addr['line2'])) {
                $v->err('shippingAddress.line2', 'Must be text');
            } else {
                $line2 = trim($addr['line2']);
                if (mb_strlen($line2) > 200) {
                    $v->err('shippingAddress.line2', 'Address line is too long');
                } elseif ($line2 === '') {
                    $line2 = null;
                }
            }
        }

        $city = $v->str($addr, 'city', 'shippingAddress.city', true, 2, 80, 'City is required', 'City is too long');
        $state = $v->str($addr, 'state', 'shippingAddress.state', true, 2, 80, 'State is required', 'State is too long');

        $postalCode = null;
        $postalRaw = $addr['postalCode'] ?? null;
        if (!is_string($postalRaw) || preg_match('/^\d{6}$/', trim($postalRaw)) !== 1) {
            $v->err('shippingAddress.postalCode', 'PIN code must be 6 digits');
        } else {
            $postalCode = trim($postalRaw);
        }

        return [
            'fullName' => $fullName,
            'phone' => $phone,
            'line1' => $line1,
            'line2' => $line2,
            'city' => $city,
            'state' => $state,
            'postalCode' => $postalCode,
        ];
    }
}
