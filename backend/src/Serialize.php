<?php
declare(strict_types=1);

/**
 * Maps database rows to the API DTO shapes consumed by the React frontend.
 */
final class Serialize
{
    /** @param array<string,mixed> $u */
    public static function user(array $u): array
    {
        return [
            'id' => (int) $u['id'],
            'name' => $u['name'],
            'email' => $u['email'],
            'phone' => $u['phone'],
            'role' => $u['role'],
            'createdAt' => Util::iso($u['created_at']),
        ];
    }

    /** @param array<string,mixed> $c */
    public static function category(array $c, int $productCount): array
    {
        return [
            'id' => (int) $c['id'],
            'name' => $c['name'],
            'slug' => $c['slug'],
            'imageUrl' => $c['image_url'],
            'productCount' => $productCount,
            'isActive' => (bool) $c['is_active'],
        ];
    }

    /**
     * Expects a product row joined with category_name / category_slug and a
     * scalar `image_url` subquery (first image by position, or null).
     *
     * @param array<string,mixed> $r
     */
    public static function productListItem(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'name' => $r['name'],
            'slug' => $r['slug'],
            'price' => round((float) $r['price'], 2),
            'stock' => (int) $r['stock'],
            'featured' => (bool) $r['featured'],
            'isActive' => (bool) $r['is_active'],
            'imageUrl' => $r['image_url'] ?? null,
            'category' => [
                'id' => (int) $r['category_id'],
                'name' => $r['category_name'],
                'slug' => $r['category_slug'],
            ],
            'createdAt' => Util::iso($r['created_at']),
        ];
    }

    /**
     * @param array<string,mixed> $r
     * @param list<array<string,mixed>> $images
     */
    public static function productDetail(array $r, array $images): array
    {
        $specs = [];
        if (isset($r['specifications']) && is_string($r['specifications']) && $r['specifications'] !== '') {
            $decoded = json_decode($r['specifications'], true);
            if (is_array($decoded)) {
                $specs = array_values($decoded);
            }
        }
        return self::productListItem($r) + [
            'description' => $r['description'],
            'sku' => $r['sku'],
            'specifications' => $specs,
            'images' => array_map(
                static fn(array $img): array => [
                    'id' => (int) $img['id'],
                    'url' => $img['url'],
                    'alt' => $img['alt'],
                ],
                $images,
            ),
        ];
    }

    /**
     * Builds order summaries for a list of order rows using one items query.
     *
     * @param list<array<string,mixed>> $orders
     * @return list<array<string,mixed>>
     */
    public static function orderSummaries(array $orders): array
    {
        if ($orders === []) {
            return [];
        }
        $ids = array_map(static fn(array $o): int => (int) $o['id'], $orders);
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $rows = Database::fetchAll(
            "SELECT order_id, quantity, image_url FROM order_items WHERE order_id IN ($placeholders) ORDER BY id ASC",
            $ids,
        );
        $itemsByOrder = [];
        foreach ($rows as $row) {
            $itemsByOrder[(int) $row['order_id']][] = $row;
        }
        $out = [];
        foreach ($orders as $order) {
            $out[] = self::orderSummary($order, $itemsByOrder[(int) $order['id']] ?? []);
        }
        return $out;
    }

    /**
     * @param array<string,mixed> $order
     * @param list<array<string,mixed>> $items
     */
    public static function orderSummary(array $order, array $items): array
    {
        $itemCount = 0;
        $thumbnail = null;
        foreach ($items as $index => $item) {
            $itemCount += (int) $item['quantity'];
            if ($index === 0) {
                $thumbnail = $item['image_url'];
            }
        }
        return [
            'id' => (int) $order['id'],
            'reference' => $order['reference'],
            'status' => $order['status'],
            'total' => round((float) $order['total'], 2),
            'itemCount' => $itemCount,
            'createdAt' => Util::iso($order['created_at']),
            'thumbnail' => $thumbnail,
        ];
    }

    /**
     * Full order DTO (items, address, timeline) for one order id.
     *
     * @return array<string,mixed>|null
     */
    public static function orderFull(int $id): ?array
    {
        $o = Database::fetchOne('SELECT * FROM orders WHERE id = ?', [$id]);
        if ($o === null) {
            return null;
        }
        $items = Database::fetchAll('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [$id]);
        $addr = Database::fetchOne('SELECT * FROM shipping_addresses WHERE order_id = ?', [$id]);
        $history = Database::fetchAll(
            'SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC, id ASC',
            [$id],
        );

        return [
            'id' => (int) $o['id'],
            'reference' => $o['reference'],
            'status' => $o['status'],
            'paymentMethod' => $o['payment_method'],
            'paymentStatus' => $o['payment_status'],
            'subtotal' => round((float) $o['subtotal'], 2),
            'shipping' => round((float) $o['shipping'], 2),
            'total' => round((float) $o['total'], 2),
            'note' => $o['note'],
            'createdAt' => Util::iso($o['created_at']),
            'items' => array_map(static function (array $item): array {
                $unitPaise = Util::paise($item['price']);
                $qty = (int) $item['quantity'];
                return [
                    'id' => (int) $item['id'],
                    'name' => $item['name'],
                    'price' => Util::rupees($unitPaise),
                    'quantity' => $qty,
                    'imageUrl' => $item['image_url'],
                    'lineTotal' => Util::rupees($unitPaise * $qty),
                ];
            }, $items),
            'shippingAddress' => $addr === null ? null : [
                'fullName' => $addr['full_name'],
                'phone' => $addr['phone'],
                'line1' => $addr['line1'],
                'line2' => $addr['line2'],
                'city' => $addr['city'],
                'state' => $addr['state'],
                'postalCode' => $addr['postal_code'],
            ],
            'statusHistory' => array_map(
                static fn(array $h): array => [
                    'status' => $h['status'],
                    'note' => $h['note'],
                    'createdAt' => Util::iso($h['created_at']),
                ],
                $history,
            ),
        ];
    }

    /**
     * Full order DTO with the admin-only `customer` block appended.
     *
     * @return array<string,mixed>|null
     */
    public static function adminOrderFull(int $id): ?array
    {
        $dto = self::orderFull($id);
        if ($dto === null) {
            return null;
        }
        $customer = Database::fetchOne(
            'SELECT u.id, u.name, u.email, u.phone FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?',
            [$id],
        );
        if ($customer !== null) {
            $dto['customer'] = [
                'id' => (int) $customer['id'],
                'name' => $customer['name'],
                'email' => $customer['email'],
                'phone' => $customer['phone'],
            ];
        }
        return $dto;
    }
}
