<?php
declare(strict_types=1);

/**
 * Fixed-window rate limiter backed by the `rate_limits` MySQL table so limits
 * are shared across PHP workers. Fails closed with a 429 envelope.
 */
final class RateLimiter
{
    public static function hit(string $bucket, string $ip, int $limit, int $windowSeconds, string $message): void
    {
        if ($limit <= 0) {
            return;
        }
        $key = $bucket . ':' . $ip;
        $now = Util::now();
        $resetAt = gmdate('Y-m-d H:i:s', time() + $windowSeconds);

        Database::execute(
            'INSERT INTO rate_limits (rl_key, hits, reset_at) VALUES (?, 1, ?)
             ON DUPLICATE KEY UPDATE
               hits = IF(reset_at <= ?, 1, hits + 1),
               reset_at = IF(reset_at <= ?, ?, reset_at)',
            [$key, $resetAt, $now, $now, $resetAt],
        );

        $row = Database::fetchOne(
            'SELECT hits, TIMESTAMPDIFF(SECOND, ?, reset_at) AS ttl FROM rate_limits WHERE rl_key = ?',
            [$now, $key],
        );
        $hits = (int) ($row['hits'] ?? 1);
        $ttl = max(0, (int) ($row['ttl'] ?? 0));

        header('RateLimit-Limit: ' . $limit);
        header('RateLimit-Remaining: ' . max(0, $limit - $hits));
        header('RateLimit-Reset: ' . $ttl);

        if ($hits > $limit) {
            header('Retry-After: ' . max(1, $ttl));
            throw new ApiException(429, $message);
        }

        // Opportunistic cleanup of expired rows (about 1% of requests).
        if (random_int(1, 100) === 1) {
            Database::execute('DELETE FROM rate_limits WHERE reset_at < ?', [gmdate('Y-m-d H:i:s', time() - 3600)]);
        }
    }
}
