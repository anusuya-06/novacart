<?php
declare(strict_types=1);

/**
 * JWT (HS256) authentication via httpOnly cookie or Authorization: Bearer,
 * plus the CSRF guard for cookie-authenticated mutations.
 */
final class Auth
{
    public const COOKIE = 'novacart_token';
    private const TTL_SECONDS = 7 * 24 * 60 * 60;

    /** @var array{userId:int,role:string,via:string}|null */
    private static ?array $current = null;

    private static function b64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function b64UrlDecode(string $data): string|false
    {
        $pad = strlen($data) % 4;
        if ($pad > 0) {
            $data .= str_repeat('=', 4 - $pad);
        }
        return base64_decode(strtr($data, '-_', '+/'), true);
    }

    public static function signToken(int $userId, string $role): string
    {
        $header = self::b64UrlEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT'], JSON_THROW_ON_ERROR));
        $now = time();
        $payload = self::b64UrlEncode(json_encode([
            'sub' => $userId,
            'role' => $role,
            'iat' => $now,
            'exp' => $now + self::TTL_SECONDS,
        ], JSON_THROW_ON_ERROR));
        $signature = self::b64UrlEncode(hash_hmac('sha256', $header . '.' . $payload, Config::jwtSecret(), true));
        return $header . '.' . $payload . '.' . $signature;
    }

    /**
     * @return array{sub:int,role:string}
     */
    public static function verifyToken(string $token): array
    {
        $invalid = ApiException::unauthorized('Your session has expired, please sign in again');

        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            throw $invalid;
        }
        [$h64, $p64, $s64] = $parts;

        $expected = self::b64UrlEncode(hash_hmac('sha256', $h64 . '.' . $p64, Config::jwtSecret(), true));
        if (!hash_equals($expected, $s64)) {
            throw $invalid;
        }

        $headerJson = self::b64UrlDecode($h64);
        $payloadJson = self::b64UrlDecode($p64);
        if ($headerJson === false || $payloadJson === false) {
            throw $invalid;
        }
        $header = json_decode($headerJson, true);
        $payload = json_decode($payloadJson, true);
        if (!is_array($header) || ($header['alg'] ?? null) !== 'HS256') {
            throw $invalid;
        }
        if (!is_array($payload)) {
            throw $invalid;
        }
        if (!isset($payload['sub']) || !is_int($payload['sub'])) {
            throw ApiException::unauthorized('Invalid session');
        }
        if (!isset($payload['exp']) || !is_int($payload['exp']) || $payload['exp'] < time()) {
            throw $invalid;
        }
        $role = $payload['role'] ?? null;
        if (!is_string($role) || !in_array($role, ['USER', 'ADMIN'], true)) {
            throw ApiException::unauthorized('Invalid session');
        }
        return ['sub' => $payload['sub'], 'role' => $role];
    }

    /**
     * @return array{token:string,via:string}|null
     */
    private static function extractToken(): ?array
    {
        $header = Request::header('Authorization');
        if ($header !== null && str_starts_with($header, 'Bearer ')) {
            $token = trim(substr($header, 7));
            if ($token !== '') {
                return ['token' => $token, 'via' => 'bearer'];
            }
        }
        $cookie = $_COOKIE[self::COOKIE] ?? null;
        if (is_string($cookie) && $cookie !== '') {
            return ['token' => $cookie, 'via' => 'cookie'];
        }
        return null;
    }

    /**
     * Requires a valid JWT (httpOnly cookie or Authorization bearer).
     *
     * @return array{userId:int,role:string,via:string}
     */
    public static function authenticate(): array
    {
        if (self::$current !== null) {
            return self::$current;
        }
        $found = self::extractToken();
        if ($found === null) {
            throw ApiException::unauthorized('You need to sign in to continue');
        }
        $payload = self::verifyToken($found['token']);
        self::$current = ['userId' => $payload['sub'], 'role' => $payload['role'], 'via' => $found['via']];
        return self::$current;
    }

    /** @return array{userId:int,role:string,via:string}|null */
    public static function current(): ?array
    {
        return self::$current;
    }

    /** ADMIN-only guard (use after authenticate()). */
    public static function requireAdmin(): void
    {
        $auth = self::authenticate();
        if ($auth['role'] !== 'ADMIN') {
            throw ApiException::forbidden('Admin access required');
        }
    }

    /**
     * CSRF protection for cookie-authenticated state-changing requests:
     * browsers cannot set custom headers cross-site, so requiring
     * X-Requested-With: XMLHttpRequest blocks cross-origin form posts.
     * Bearer-token requests (Postman/tests) are exempt.
     */
    public static function requireCsrf(): void
    {
        $method = Request::method();
        if ($method === 'GET' || $method === 'HEAD' || $method === 'OPTIONS') {
            return;
        }
        $auth = self::authenticate();
        if ($auth['via'] === 'bearer') {
            return;
        }
        $header = Request::header('X-Requested-With');
        if ($header !== null && strtolower($header) === 'xmlhttprequest') {
            return;
        }
        throw ApiException::forbidden('Missing X-Requested-With: XMLHttpRequest header');
    }

    public static function issueCookie(string $token): void
    {
        setcookie(self::COOKIE, $token, [
            'expires' => time() + self::TTL_SECONDS,
            'path' => '/',
            'secure' => Config::cookieSecure(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function clearCookie(): void
    {
        setcookie(self::COOKIE, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => Config::cookieSecure(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}
