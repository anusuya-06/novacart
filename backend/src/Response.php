<?php
declare(strict_types=1);

/**
 * JSON response helpers implementing the NovaCart envelope:
 *   success → { success: true, data: ... }
 *   error   → { success: false, error: { message, details? } }
 */
final class Response
{
    public static function json(mixed $payload, int $status = 200): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        $encoded = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        echo $encoded === false ? '{"success":false,"error":{"message":"Response encoding failed"}}' : $encoded;
    }

    public static function ok(mixed $data): void
    {
        self::json(['success' => true, 'data' => $data], 200);
    }

    public static function created(mixed $data): void
    {
        self::json(['success' => true, 'data' => $data], 201);
    }

    public static function noContent(): void
    {
        http_response_code(204);
    }

    /** @param list<array{path:string,message:string}>|null $details */
    public static function error(int $status, string $message, ?array $details = null): void
    {
        $error = ['message' => $message];
        if ($details !== null && count($details) > 0) {
            $error['details'] = $details;
        }
        self::json(['success' => false, 'error' => $error], $status);
    }
}
