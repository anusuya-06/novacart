<?php
declare(strict_types=1);

/**
 * Thin wrapper around PHP superglobals for the current HTTP request.
 */
final class Request
{
    private const MAX_BODY_BYTES = 1048576; // 1 MB

    /** @var array<string,mixed>|null */
    private static ?array $json = null;
    private static bool $jsonParsed = false;

    public static function method(): string
    {
        return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    }

    public static function path(): string
    {
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = parse_url($uri, PHP_URL_PATH);
        if (!is_string($path) || $path === '') {
            return '/';
        }
        if ($path !== '/') {
            $path = rtrim($path, '/');
        }
        return $path;
    }

    public static function header(string $name): ?string
    {
        $key = strtoupper(str_replace('-', '_', $name));
        if (isset($_SERVER['HTTP_' . $key])) {
            return (string) $_SERVER['HTTP_' . $key];
        }
        if (isset($_SERVER[$key])) {
            return (string) $_SERVER[$key];
        }
        if (function_exists('getallheaders')) {
            $headers = getallheaders();
            if (is_array($headers)) {
                foreach ($headers as $k => $v) {
                    if (strcasecmp((string) $k, $name) === 0) {
                        return (string) $v;
                    }
                }
            }
        }
        return null;
    }

    /**
     * Decoded JSON body as an associative array. Empty body → [].
     * Invalid JSON → 400; oversized body → 413.
     *
     * @return array<string,mixed>
     */
    public static function json(): array
    {
        if (self::$jsonParsed) {
            return self::$json ?? [];
        }
        self::$jsonParsed = true;

        $declared = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        $raw = file_get_contents('php://input');
        $raw = $raw === false ? '' : $raw;

        if ($declared > self::MAX_BODY_BYTES || strlen($raw) > self::MAX_BODY_BYTES) {
            throw new ApiException(413, 'Request body too large');
        }
        if (trim($raw) === '') {
            self::$json = [];
            return [];
        }
        $decoded = json_decode($raw, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
            throw new ApiException(400, 'Invalid JSON in request body');
        }
        /** @var array<string,mixed> $decoded */
        self::$json = $decoded;
        return $decoded;
    }

    public static function ip(): string
    {
        if (Config::trustProxy()) {
            $xff = self::header('X-Forwarded-For');
            if ($xff !== null && trim($xff) !== '') {
                $parts = array_values(array_filter(array_map('trim', explode(',', $xff)), static fn($p) => $p !== ''));
                if ($parts !== []) {
                    return (string) end($parts);
                }
            }
        }
        return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }
}
