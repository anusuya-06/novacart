<?php
declare(strict_types=1);

/**
 * Application error carrying an HTTP status and optional field-level details.
 * Thrown anywhere; formatted centrally by the front controller.
 */
final class ApiException extends RuntimeException
{
    public int $status;

    /** @var list<array{path:string,message:string}>|null */
    public ?array $details;

    /**
     * @param list<array{path:string,message:string}>|null $details
     */
    public function __construct(int $status, string $message, ?array $details = null)
    {
        parent::__construct($message);
        $this->status = $status;
        $this->details = $details;
    }

    /** @param list<array{path:string,message:string}>|null $details */
    public static function badRequest(string $message, ?array $details = null): self
    {
        return new self(400, $message, $details);
    }

    public static function unauthorized(string $message = 'Authentication required'): self
    {
        return new self(401, $message);
    }

    public static function forbidden(string $message = 'You do not have permission to do that'): self
    {
        return new self(403, $message);
    }

    public static function notFound(string $message = 'Resource not found'): self
    {
        return new self(404, $message);
    }

    public static function conflict(string $message): self
    {
        return new self(409, $message);
    }
}
