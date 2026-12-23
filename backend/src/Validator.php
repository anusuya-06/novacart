<?php
declare(strict_types=1);

/**
 * Collects field-level validation errors and throws a single 400
 * "Validation failed" error with `details: [{ path, message }]`.
 */
final class Validator
{
    /** @var list<array{path:string,message:string}> */
    public array $errors = [];

    public function err(string $path, string $message): void
    {
        $this->errors[] = ['path' => $path, 'message' => $message];
    }

    public function hasErrors(): bool
    {
        return count($this->errors) > 0;
    }

    public function throwIfErrors(string $message = 'Validation failed'): void
    {
        if ($this->hasErrors()) {
            throw ApiException::badRequest($message, $this->errors);
        }
    }

    /**
     * Trimmed string field from a JSON body. Optional absent/null → null.
     *
     * @param array<string,mixed> $src
     */
    public function str(
        array $src,
        string $key,
        string $path,
        bool $required,
        int $min,
        int $max,
        ?string $minMsg = null,
        ?string $maxMsg = null,
    ): ?string {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, $minMsg ?? 'This field is required');
            }
            return null;
        }
        $val = $src[$key];
        if (!is_string($val)) {
            $this->err($path, 'Must be text');
            return null;
        }
        $val = trim($val);
        $len = mb_strlen($val);
        if ($len < $min) {
            $this->err($path, $minMsg ?? "Must be at least {$min} characters");
            return null;
        }
        if ($max > 0 && $len > $max) {
            $this->err($path, $maxMsg ?? "Must be at most {$max} characters");
            return null;
        }
        return $val;
    }

    /** String field (untrimmed) e.g. passwords. */
    public function rawStr(
        array $src,
        string $key,
        string $path,
        bool $required,
        int $min,
        int $max,
        ?string $minMsg = null,
        ?string $maxMsg = null,
    ): ?string {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, $minMsg ?? 'This field is required');
            }
            return null;
        }
        $val = $src[$key];
        if (!is_string($val)) {
            $this->err($path, $minMsg ?? 'Must be text');
            return null;
        }
        $len = mb_strlen($val);
        if ($len < $min) {
            $this->err($path, $minMsg ?? "Must be at least {$min} characters");
            return null;
        }
        if ($max > 0 && $len > $max) {
            $this->err($path, $maxMsg ?? "Must be at most {$max} characters");
            return null;
        }
        return $val;
    }

    /**
     * Strict integer from a JSON body (integral floats accepted, numeric strings rejected).
     *
     * @param array<string,mixed> $src
     */
    public function intVal(
        array $src,
        string $key,
        string $path,
        bool $required,
        int $min,
        ?int $max = null,
        ?string $msg = null,
    ): ?int {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, $msg ?? 'This field is required');
            }
            return null;
        }
        $val = $src[$key];
        if (is_float($val) && floor($val) === $val && abs($val) < PHP_INT_MAX) {
            $val = (int) $val;
        }
        if (!is_int($val)) {
            $this->err($path, $msg ?? 'Must be a whole number');
            return null;
        }
        if ($val < $min) {
            $this->err($path, $msg ?? "Must be at least {$min}");
            return null;
        }
        if ($max !== null && $val > $max) {
            $this->err($path, $msg ?? "Must be at most {$max}");
            return null;
        }
        return $val;
    }

    /**
     * Number (int|float) from a JSON body. Numeric strings are rejected.
     *
     * @param array<string,mixed> $src
     */
    public function numVal(
        array $src,
        string $key,
        string $path,
        bool $required,
        float $min,
        ?float $max = null,
        ?string $msg = null,
    ): ?float {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, $msg ?? 'This field is required');
            }
            return null;
        }
        $val = $src[$key];
        if (!is_int($val) && !is_float($val)) {
            $this->err($path, $msg ?? 'Must be a number');
            return null;
        }
        $val = (float) $val;
        if (!is_finite($val)) {
            $this->err($path, $msg ?? 'Must be a number');
            return null;
        }
        if ($val < $min) {
            $this->err($path, $msg ?? "Must be at least {$min}");
            return null;
        }
        if ($max !== null && $val > $max) {
            $this->err($path, $msg ?? "Must be at most {$max}");
            return null;
        }
        return $val;
    }

    /** @param array<string,mixed> $src */
    public function boolVal(array $src, string $key, string $path, bool $required): ?bool
    {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, 'This field is required');
            }
            return null;
        }
        if (!is_bool($src[$key])) {
            $this->err($path, 'Must be true or false');
            return null;
        }
        return $src[$key];
    }

    /**
     * Enumerated string value (works for both JSON bodies and query strings).
     *
     * @param array<string,mixed> $src
     * @param list<string> $allowed
     */
    public function enumVal(
        array $src,
        string $key,
        string $path,
        array $allowed,
        bool $required,
        mixed $default = null,
        ?string $msg = null,
    ): mixed {
        if (!array_key_exists($key, $src) || $src[$key] === null) {
            if ($required) {
                $this->err($path, $msg ?? 'This field is required');
            }
            return $default;
        }
        if (!is_string($src[$key]) || !in_array($src[$key], $allowed, true)) {
            $this->err($path, $msg ?? 'Invalid value');
            return $default;
        }
        return $src[$key];
    }

    /**
     * Optional trimmed string from a query string.
     *
     * @param array<string,mixed> $q
     */
    public function queryString(
        array $q,
        string $key,
        string $path,
        bool $required,
        int $min,
        int $max,
        ?string $minMsg = null,
    ): ?string {
        if (!array_key_exists($key, $q) || $q[$key] === null) {
            if ($required) {
                $this->err($path, $minMsg ?? 'This field is required');
            }
            return null;
        }
        $val = $q[$key];
        if (!is_string($val)) {
            $this->err($path, 'Invalid value');
            return null;
        }
        $val = trim($val);
        $len = mb_strlen($val);
        if ($len < $min) {
            $this->err($path, $minMsg ?? "Must be at least {$min} characters");
            return null;
        }
        if ($max > 0 && $len > $max) {
            $this->err($path, "Must be at most {$max} characters");
            return null;
        }
        return $val;
    }

    /**
     * Coerces a query-string value into a number (like z.coerce.number()).
     *
     * @param array<string,mixed> $q
     */
    public function queryNum(
        array $q,
        string $key,
        string $path,
        bool $integer,
        float $min,
        ?float $max = null,
        ?string $msg = null,
    ): int|float|null {
        if (!array_key_exists($key, $q) || $q[$key] === null) {
            return null;
        }
        $raw = $q[$key];
        if (is_array($raw)) {
            $this->err($path, $msg ?? 'Must be a number');
            return null;
        }
        $raw = trim((string) $raw);
        if ($raw === '' || !is_numeric($raw)) {
            $this->err($path, $msg ?? 'Must be a number');
            return null;
        }
        $num = (float) $raw;
        if (!is_finite($num)) {
            $this->err($path, $msg ?? 'Must be a number');
            return null;
        }
        if ($integer) {
            if (floor($num) !== $num) {
                $this->err($path, $msg ?? 'Must be a whole number');
                return null;
            }
            $num = (int) $num;
        }
        if ($num < $min) {
            $this->err($path, $msg ?? "Must be at least {$min}");
            return null;
        }
        if ($max !== null && $num > $max) {
            $this->err($path, $msg ?? "Must be at most {$max}");
            return null;
        }
        return $integer ? (int) $num : $num;
    }

    /** Parses a positive integer route :id; returns null and records an error when invalid. */
    public function idParam(string $raw, string $path = 'id'): ?int
    {
        if (preg_match('/^[1-9][0-9]*$/', $raw) !== 1) {
            $this->err($path, 'Invalid id');
            return null;
        }
        $id = (int) $raw;
        if ($id < 1) {
            $this->err($path, 'Invalid id');
            return null;
        }
        return $id;
    }
}
