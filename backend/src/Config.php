<?php
declare(strict_types=1);

/**
 * Environment configuration. Reads backend/.env (if present) and real
 * environment variables; real environment variables always take precedence.
 */
final class Config
{
    /** @var array<string,string> */
    private static array $values = [];
    private static bool $loaded = false;

    public static function load(string $dir): void
    {
        if (self::$loaded) {
            return;
        }
        $file = $dir . '/.env';
        if (is_file($file)) {
            foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
                    continue;
                }
                [$key, $value] = explode('=', $line, 2);
                $key = trim($key);
                if (str_starts_with($key, 'export ')) {
                    $key = trim(substr($key, 7));
                }
                $value = trim($value);
                if (strlen($value) >= 2) {
                    $first = $value[0];
                    $last = $value[strlen($value) - 1];
                    if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) {
                        $value = substr($value, 1, -1);
                    }
                }
                // Do not override variables already provided by the process.
                if (getenv($key) === false && !isset($_ENV[$key]) && !isset($_SERVER[$key])) {
                    self::$values[$key] = $value;
                }
            }
        }
        self::$loaded = true;
    }

    private static function raw(string $key): ?string
    {
        if (array_key_exists($key, self::$values)) {
            return self::$values[$key];
        }
        $v = getenv($key);
        if ($v !== false) {
            return (string) $v;
        }
        if (isset($_ENV[$key])) {
            return (string) $_ENV[$key];
        }
        if (isset($_SERVER[$key])) {
            return (string) $_SERVER[$key];
        }
        return null;
    }

    public static function env(): string
    {
        return strtolower(trim(self::raw('APP_ENV') ?? 'development'));
    }

    public static function isProduction(): bool
    {
        return self::env() === 'production';
    }

    public static function isTest(): bool
    {
        return self::env() === 'test';
    }

    /** @return array{host:string,port:int,name:string,user:string,pass:string} */
    public static function db(): array
    {
        // Prefer explicit DB_* variables; fall back to a mysql:// DATABASE_URL.
        $host = self::raw('DB_HOST');
        if ($host === null || $host === '') {
            $url = self::raw('DATABASE_URL');
            if ($url !== null && $url !== '') {
                $p = parse_url($url);
                if ($p === false || !isset($p['host'])) {
                    throw new RuntimeException('Invalid DATABASE_URL');
                }
                return [
                    'host' => $p['host'],
                    'port' => (int) ($p['port'] ?? 3306),
                    'name' => ltrim($p['path'] ?? '', '/'),
                    'user' => urldecode($p['user'] ?? ''),
                    'pass' => urldecode($p['pass'] ?? ''),
                ];
            }
        }
        return [
            'host' => ($host !== null && $host !== '') ? $host : '127.0.0.1',
            'port' => (int) (self::raw('DB_PORT') ?: 3306),
            'name' => self::raw('DB_NAME') ?: 'novacart',
            'user' => self::raw('DB_USER') ?: 'novacart',
            'pass' => self::raw('DB_PASSWORD') ?? '',
        ];
    }

    public static function jwtSecret(): string
    {
        $secret = self::raw('JWT_SECRET');
        if ($secret === null || $secret === '') {
            if (self::isProduction()) {
                throw new RuntimeException('JWT_SECRET is required in production');
            }
            $secret = 'dev-only-secret-change-me-please-32';
        }
        if (strlen($secret) < 16) {
            throw new RuntimeException('JWT_SECRET must be at least 16 characters long');
        }
        return $secret;
    }

    public static function cookieSecure(): bool
    {
        $raw = self::raw('COOKIE_SECURE');
        if ($raw === null || $raw === '') {
            return self::isProduction();
        }
        return in_array(strtolower($raw), ['1', 'true', 'yes', 'on'], true);
    }

    public static function trustProxy(): bool
    {
        $raw = self::raw('TRUST_PROXY');
        if ($raw === null || $raw === '') {
            return false;
        }
        return in_array(strtolower($raw), ['1', 'true', 'yes', 'on'], true);
    }

    /** @return list<string> */
    public static function corsOrigins(): array
    {
        $raw = self::raw('CORS_ORIGINS');
        if ($raw === null || trim($raw) === '') {
            $raw = 'http://localhost:5173';
        }
        $origins = array_map('trim', explode(',', $raw));
        return array_values(array_filter($origins, static fn(string $o): bool => $o !== ''));
    }

    /** @return array{global_limit:int,global_window:int,auth_limit:int,auth_window:int} */
    public static function rateRules(): array
    {
        $isTest = self::isTest();
        $int = static function (string $key, int $default) use ($isTest): int {
            $raw = self::raw($key);
            if ($raw !== null && $raw !== '') {
                return max(1, (int) $raw);
            }
            return $isTest ? 100000 : $default;
        };
        return [
            'global_limit' => $int('GLOBAL_RATE_LIMIT', 500),
            'global_window' => $int('GLOBAL_RATE_WINDOW', 900),
            'auth_limit' => $int('AUTH_RATE_LIMIT', 10),
            'auth_window' => $int('AUTH_RATE_WINDOW', 900),
        ];
    }
}
