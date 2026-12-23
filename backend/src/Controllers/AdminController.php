<?php
declare(strict_types=1);

final class AdminController
{
    private const STATUSES = ['PLACED', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

    /** Allowed status transitions (terminal states have none). */
    private const TRANSITIONS = [
        'PLACED' => ['CONFIRMED', 'CANCELLED'],
        'CONFIRMED' => ['PROCESSING', 'CANCELLED'],
        'PROCESSING' => ['SHIPPED', 'CANCELLED'],
        'SHIPPED' => ['DELIVERED', 'CANCELLED'],
        'DELIVERED' => [],
        'CANCELLED' => [],
    ];

    /** GET /api/admin/dashboard — every number is computed from live database rows. */
    public static function dashboard(array $params = []): void
    {
        $products = (int) Database::fetchValue('SELECT COUNT(*) FROM products WHERE is_active = 1');
        $customers = (int) Database::fetchValue("SELECT COUNT(*) FROM users WHERE role = 'USER'");
        $orders = (int) Database::fetchValue('SELECT COUNT(*) FROM orders');
        $pendingOrders = (int) Database::fetchValue("SELECT COUNT(*) FROM orders WHERE status NOT IN ('DELIVERED','CANCELLED')");
        $deliveredOrders = (int) Database::fetchValue("SELECT COUNT(*) FROM orders WHERE status = 'DELIVERED'");
        $revenue = round((float) Database::fetchValue("SELECT COALESCE(SUM(total), 0) FROM orders WHERE status = 'DELIVERED'"), 2);

        $recentRows = Database::fetchAll(
            'SELECT o.*, u.name AS customer_name, u.email AS customer_email
             FROM orders o JOIN users u ON u.id = o.user_id
             ORDER BY o.created_at DESC, o.id DESC
             LIMIT 6',
        );
        $summaries = Serialize::orderSummaries($recentRows);
        $recentOrders = [];
        foreach ($recentRows as $i => $row) {
            $recentOrders[] = $summaries[$i] + [
                'customer' => ['name' => $row['customer_name'], 'email' => $row['customer_email']],
            ];
        }

        $lowStockRows = Database::fetchAll(
            'SELECT p.id, p.name, p.stock,
                    (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position ASC, pi.id ASC LIMIT 1) AS image_url
             FROM products p
             WHERE p.is_active = 1 AND p.stock <= 10
             ORDER BY p.stock ASC, p.id ASC
             LIMIT 8',
        );
        $lowStock = array_map(
            static fn(array $r): array => [
                'id' => (int) $r['id'],
                'name' => $r['name'],
                'stock' => (int) $r['stock'],
                'imageUrl' => $r['image_url'],
            ],
            $lowStockRows,
        );

        Response::ok([
            'totals' => [
                'products' => $products,
                'customers' => $customers,
                'orders' => $orders,
                'pendingOrders' => $pendingOrders,
                'deliveredOrders' => $deliveredOrders,
                'revenue' => $revenue,
            ],
            'recentOrders' => $recentOrders,
            'lowStock' => $lowStock,
        ]);
    }

    /** GET /api/admin/orders — paginated, filterable, searchable. */
    public static function orders(array $params = []): void
    {
        $q = $_GET;
        $v = new Validator();
        $page = array_key_exists('page', $q) ? $v->queryNum($q, 'page', 'page', true, 1) : 1;
        $limit = array_key_exists('limit', $q) ? $v->queryNum($q, 'limit', 'limit', true, 1, 48) : 10;
        $status = $v->enumVal($q, 'status', 'status', self::STATUSES, false, null, 'Invalid order status');
        $search = $v->queryString($q, 'search', 'search', false, 1, 100);
        $v->throwIfErrors();
        $page = (int) ($page ?? 1);
        $limit = (int) ($limit ?? 10);

        $where = [];
        $args = [];
        if ($status !== null) {
            $where[] = 'o.status = ?';
            $args[] = $status;
        }
        if ($search !== null && $search !== '') {
            $like = '%' . Util::like($search) . '%';
            $where[] = '(o.reference LIKE ? OR u.name LIKE ? OR u.email LIKE ?)';
            $args[] = $like;
            $args[] = $like;
            $args[] = $like;
        }
        $whereSql = $where === [] ? '1 = 1' : implode(' AND ', $where);

        $total = (int) Database::fetchValue(
            "SELECT COUNT(*) FROM orders o JOIN users u ON u.id = o.user_id WHERE $whereSql",
            $args,
        );
        $offset = ($page - 1) * $limit;
        $rows = Database::fetchAll(
            "SELECT o.*, u.id AS customer_id, u.name AS customer_name, u.email AS customer_email
             FROM orders o JOIN users u ON u.id = o.user_id
             WHERE $whereSql
             ORDER BY o.created_at DESC, o.id DESC
             LIMIT $limit OFFSET $offset",
            $args,
        );
        $summaries = Serialize::orderSummaries($rows);
        $items = [];
        foreach ($rows as $i => $row) {
            $items[] = $summaries[$i] + [
                'customer' => [
                    'id' => (int) $row['customer_id'],
                    'name' => $row['customer_name'],
                    'email' => $row['customer_email'],
                ],
            ];
        }
        Response::ok(Util::paginate($items, $total, $page, $limit));
    }

    /** GET /api/admin/orders/:id — full order detail (incl. other users'). */
    public static function orderShow(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $order = Serialize::adminOrderFull((int) $id);
        if ($order === null) {
            throw ApiException::notFound('Order not found');
        }
        Response::ok(['order' => $order]);
    }

    /** PATCH /api/admin/orders/:id/status — validated state machine + stock restore on cancel. */
    public static function orderStatus(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $b = Request::json();
        $status = $v->enumVal($b, 'status', 'status', self::STATUSES, true, null, 'Invalid order status');
        $note = null;
        if (array_key_exists('note', $b) && $b['note'] !== null && $b['note'] !== '') {
            if (!is_string($b['note'])) {
                $v->err('note', 'Must be text');
            } else {
                $note = trim($b['note']);
                if (mb_strlen($note) > 500) {
                    $v->err('note', 'Note must be at most 500 characters');
                } elseif ($note === '') {
                    $note = null;
                }
            }
        }
        $v->throwIfErrors();

        $order = $id !== null ? Database::fetchOne('SELECT * FROM orders WHERE id = ?', [$id]) : null;
        if ($order === null) {
            throw ApiException::notFound('Order not found');
        }

        $current = (string) $order['status'];
        $allowed = self::TRANSITIONS[$current] ?? [];
        if (!in_array($status, $allowed, true)) {
            throw ApiException::conflict(
                $current === $status
                    ? 'Order is already ' . strtolower($status)
                    : "Cannot change status from {$current} to {$status}",
            );
        }

        Database::transaction(static function () use ($id, $current, $status, $note): void {
            $now = Util::now();
            $sql = 'UPDATE orders SET status = ?, updated_at = ?' . ($status === 'DELIVERED' ? ", payment_status = 'PAID'" : '') . ' WHERE id = ? AND status = ?';
            $flipped = Database::execute($sql, [$status, $now, $id, $current]);
            if ($flipped === 0) {
                throw ApiException::conflict('Order was updated by someone else — please refresh');
            }
            if ($status === 'CANCELLED') {
                OrderController::restoreStock((int) $id, $now);
            }
            Database::execute(
                'INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?,?,?,?)',
                [$id, $status, $note, $now],
            );
        });

        Response::ok(['order' => Serialize::orderFull((int) $id)]);
    }

    /** GET /api/admin/users — customers with order counts and lifetime spend. */
    public static function users(array $params = []): void
    {
        $q = $_GET;
        $v = new Validator();
        $page = array_key_exists('page', $q) ? $v->queryNum($q, 'page', 'page', true, 1) : 1;
        $limit = array_key_exists('limit', $q) ? $v->queryNum($q, 'limit', 'limit', true, 1, 48) : 10;
        $search = $v->queryString($q, 'search', 'search', false, 1, 100);
        $v->throwIfErrors();
        $page = (int) ($page ?? 1);
        $limit = (int) ($limit ?? 10);

        $where = '1 = 1';
        $args = [];
        if ($search !== null && $search !== '') {
            $like = '%' . Util::like($search) . '%';
            $where = '(name LIKE ? OR email LIKE ?)';
            $args = [$like, $like];
        }
        $total = (int) Database::fetchValue("SELECT COUNT(*) FROM users WHERE $where", $args);
        $offset = ($page - 1) * $limit;
        $rows = Database::fetchAll(
            "SELECT * FROM users WHERE $where ORDER BY created_at DESC, id DESC LIMIT $limit OFFSET $offset",
            $args,
        );

        $statsByUser = [];
        if ($rows !== []) {
            $ids = array_map(static fn(array $u): int => (int) $u['id'], $rows);
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $stats = Database::fetchAll(
                "SELECT user_id, COUNT(*) AS order_count, COALESCE(SUM(total), 0) AS total_spent
                 FROM orders WHERE user_id IN ($placeholders) GROUP BY user_id",
                $ids,
            );
            foreach ($stats as $s) {
                $statsByUser[(int) $s['user_id']] = $s;
            }
        }

        $items = [];
        foreach ($rows as $u) {
            $s = $statsByUser[(int) $u['id']] ?? null;
            $items[] = Serialize::user($u) + [
                'orderCount' => (int) ($s['order_count'] ?? 0),
                'totalSpent' => round((float) ($s['total_spent'] ?? 0), 2),
            ];
        }
        Response::ok(Util::paginate($items, $total, $page, $limit));
    }

    /** GET /api/admin/users/:id — customer detail + their orders. */
    public static function userShow(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $user = $id !== null ? Database::fetchOne('SELECT * FROM users WHERE id = ?', [$id]) : null;
        if ($user === null) {
            throw ApiException::notFound('Customer not found');
        }

        $orders = Database::fetchAll('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [$id]);
        $totalSpent = 0.0;
        foreach ($orders as $order) {
            if ($order['status'] !== 'CANCELLED') {
                $totalSpent += (float) $order['total'];
            }
        }

        Response::ok([
            'user' => Serialize::user($user),
            'orders' => Serialize::orderSummaries($orders),
            'stats' => [
                'orderCount' => count($orders),
                'totalSpent' => round($totalSpent, 2),
            ],
        ]);
    }
}
