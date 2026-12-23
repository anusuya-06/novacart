<?php
declare(strict_types=1);

/**
 * Small pure helpers shared across controllers.
 */
final class Util
{
    public static function slugify(string $value): string
    {
        $slug = strtolower($value);
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        return substr($slug, 0, 60);
    }

    public static function isUuid(mixed $value): bool
    {
        return is_string($value)
            && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $value) === 1;
    }

    /** Current UTC time in MySQL DATETIME format. */
    public static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }

    /** Converts a UTC DATETIME from MySQL into an ISO-8601 UTC string. */
    public static function iso(string $dbDateTime): string
    {
        $dt = new DateTimeImmutable($dbDateTime, new DateTimeZone('UTC'));
        return $dt->format('Y-m-d\TH:i:s.v\Z');
    }

    public static function round2(float $value): float
    {
        return round($value, 2);
    }

    /** Escapes LIKE wildcards in user-provided search text. */
    public static function like(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }

    public static function paise(float|int|string $rupees): int
    {
        return (int) round(((float) $rupees) * 100);
    }

    public static function rupees(int $paise): float
    {
        return round($paise / 100, 2);
    }

    /** Shipping in paise: free at/above ₹999, otherwise ₹79. Empty cart → ₹0. */
    public static function shippingPaise(int $subtotalPaise): int
    {
        if ($subtotalPaise <= 0) {
            return 0;
        }
        return $subtotalPaise >= 99900 ? 0 : 7900;
    }

    /** @return array{items:array,total:int,page:int,limit:int,totalPages:int} */
    public static function paginate(array $items, int $total, int $page, int $limit): array
    {
        return [
            'items' => $items,
            'total' => $total,
            'page' => $page,
            'limit' => $limit,
            'totalPages' => max(1, (int) ceil($total / $limit)),
        ];
    }
}
