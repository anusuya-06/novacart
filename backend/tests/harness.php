<?php
declare(strict_types=1);

/**
 * Tiny zero-dependency integration-test harness for the NovaCart API:
 *   - TestClient  : HTTP client with a manual cookie jar (curl)
 *   - T           : assertion helpers that throw RuntimeException on failure
 *   - Runner      : groups, individual tests, pass/fail summary
 *   - helpers     : fixtures mirroring the original Vitest helpers
 */

const DEMO_USER = ['email' => 'demo@novacart.dev', 'password' => 'demo12345'];
const ADMIN_USER = ['email' => 'admin@novacart.dev', 'password' => 'admin12345'];

/** Header required by the CSRF guard for cookie-authenticated mutations. */
function csrf(): array
{
    return ['X-Requested-With' => 'XMLHttpRequest'];
}

/** @return array<string,mixed> */
function validAddress(): array
{
    return [
        'fullName' => 'Test Buyer',
        'phone' => '9876543210',
        'line1' => '221B Test Street',
        'line2' => 'Apt 4',
        'city' => 'Bengaluru',
        'state' => 'Karnataka',
        'postalCode' => '560001',
    ];
}

/** RFC 4122 version-4 UUID. */
function newIdempotencyKey(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}

final class TestClient
{
    /** @var array<string,string> */
    private array $cookies = [];

    public function __construct(private string $baseUrl)
    {
    }

    /**
     * @param array<string,string> $headers
     * @return array{status:int,headers:array<string,list<string>>,json:mixed,raw:string}
     */
    public function request(
        string $method,
        string $path,
        mixed $body = null,
        array $headers = [],
        ?string $bearer = null,
    ): array {
        $ch = curl_init($this->baseUrl . $path);
        $responseHeaders = [];

        $requestHeaders = ['Accept: application/json', 'Expect:'];
        foreach ($headers as $k => $v) {
            $requestHeaders[] = $k . ': ' . $v;
        }
        if ($bearer !== null) {
            $requestHeaders[] = 'Authorization: Bearer ' . $bearer;
        }
        if ($this->cookies !== []) {
            $pairs = [];
            foreach ($this->cookies as $name => $value) {
                $pairs[] = $name . '=' . $value;
            }
            $requestHeaders[] = 'Cookie: ' . implode('; ', $pairs);
        }

        $hasContentType = false;
        foreach (array_keys($headers) as $k) {
            if (strtolower((string) $k) === 'content-type') {
                $hasContentType = true;
            }
        }
        if ($body !== null) {
            $encoded = json_encode($body);
            if ($encoded === false) {
                throw new RuntimeException('Could not encode request body');
            }
            curl_setopt($ch, CURLOPT_POSTFIELDS, $encoded);
            if (!$hasContentType) {
                $requestHeaders[] = 'Content-Type: application/json';
            }
        }

        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $requestHeaders,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HEADERFUNCTION => static function ($ch, string $line) use (&$responseHeaders): int {
                $len = strlen($line);
                $trimmed = trim($line);
                if ($trimmed === '' || str_starts_with($trimmed, 'HTTP/')) {
                    return $len;
                }
                $pos = strpos($trimmed, ':');
                if ($pos !== false) {
                    $name = strtolower(trim(substr($trimmed, 0, $pos)));
                    $value = trim(substr($trimmed, $pos + 1));
                    $responseHeaders[$name][] = $value;
                }
                return $len;
            },
        ]);

        $raw = curl_exec($ch);
        if ($raw === false) {
            $error = curl_error($ch);
            curl_close($ch);
            throw new RuntimeException("HTTP request failed: {$method} {$path} — {$error}");
        }
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);

        // Update the cookie jar from Set-Cookie headers (manual, deterministic).
        foreach ($responseHeaders['set-cookie'] ?? [] as $setCookie) {
            $pair = explode(';', $setCookie, 2)[0];
            $eq = strpos($pair, '=');
            if ($eq === false) {
                continue;
            }
            $name = trim(substr($pair, 0, $eq));
            $value = trim(substr($pair, $eq + 1));
            $expired = $value === '' || preg_match('/max-age\s*=\s*0\b/i', $setCookie) === 1;
            if (preg_match('/expires=([^;]+)/i', $setCookie, $m) === 1) {
                $ts = strtotime(trim($m[1]));
                if ($ts !== false && $ts < time()) {
                    $expired = true;
                }
            }
            if ($expired) {
                unset($this->cookies[$name]);
            } else {
                $this->cookies[$name] = $value;
            }
        }

        $json = $raw === '' ? null : json_decode($raw, true);
        return [
            'status' => $status,
            'headers' => $responseHeaders,
            'json' => $json,
            'raw' => (string) $raw,
        ];
    }

    /** @param array<string,string> $headers */
    public function get(string $path, array $headers = [], ?string $bearer = null): array
    {
        return $this->request('GET', $path, null, $headers, $bearer);
    }

    /** @param array<string,string> $headers */
    public function post(string $path, mixed $body = null, array $headers = [], ?string $bearer = null): array
    {
        return $this->request('POST', $path, $body, $headers, $bearer);
    }

    /** @param array<string,string> $headers */
    public function patch(string $path, mixed $body = null, array $headers = [], ?string $bearer = null): array
    {
        return $this->request('PATCH', $path, $body, $headers, $bearer);
    }

    /** @param array<string,string> $headers */
    public function delete(string $path, array $headers = [], ?string $bearer = null): array
    {
        return $this->request('DELETE', $path, null, $headers, $bearer);
    }

    public function hasCookie(string $name): bool
    {
        return isset($this->cookies[$name]);
    }
}

final class T
{
    private static function dump(mixed $value): string
    {
        $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded === false) {
            return get_debug_type($value);
        }
        return strlen($encoded) > 400 ? substr($encoded, 0, 400) . '…' : $encoded;
    }

    private static function fail(string $message): never
    {
        throw new RuntimeException($message);
    }

    public static function same(mixed $expected, mixed $actual, string $msg = ''): void
    {
        if ($expected !== $actual) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . 'expected ' . self::dump($expected) . ', got ' . self::dump($actual));
        }
    }

    public static function ok(mixed $condition, string $msg = 'expected condition to be true'): void
    {
        if ($condition !== true) {
            self::fail($msg);
        }
    }

    public static function truthy(mixed $value, string $msg = 'expected a truthy value'): void
    {
        if (!$value) {
            self::fail($msg . ' (got ' . self::dump($value) . ')');
        }
    }

    public static function status(array $res, int $expected, string $context = ''): void
    {
        if ($res['status'] !== $expected) {
            $label = $context !== '' ? $context . ': ' : '';
            self::fail("{$label}expected HTTP {$expected}, got {$res['status']} — body: " . substr((string) $res['raw'], 0, 500));
        }
    }

    public static function message(array $res, string $expected): void
    {
        self::same($expected, $res['json']['error']['message'] ?? null, 'error.message');
    }

    public static function matchMessage(array $res, string $pattern): void
    {
        $msg = (string) ($res['json']['error']['message'] ?? '');
        if (preg_match($pattern, $msg) !== 1) {
            self::fail("error.message '{$msg}' does not match {$pattern}");
        }
    }

    public static function match(string $pattern, mixed $value, string $msg = ''): void
    {
        if (!is_string($value) || preg_match($pattern, $value) !== 1) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . self::dump($value) . " does not match {$pattern}");
        }
    }

    public static function notMatch(string $pattern, string $value, string $msg = ''): void
    {
        if (preg_match($pattern, $value) === 1) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "unexpected match for {$pattern}");
        }
    }

    /** @return list<string> */
    public static function detailPaths(array $res): array
    {
        $details = $res['json']['error']['details'] ?? null;
        if (!is_array($details)) {
            return [];
        }
        return array_map(static fn(array $d): string => (string) ($d['path'] ?? ''), $details);
    }

    public static function detailCount(array $res): int
    {
        $details = $res['json']['error']['details'] ?? null;
        return is_array($details) ? count($details) : 0;
    }

    public static function in(mixed $needle, array $haystack, string $msg = ''): void
    {
        if (!in_array($needle, $haystack, true)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . self::dump($needle) . ' not found in ' . self::dump($haystack));
        }
    }

    public static function notIn(mixed $needle, array $haystack, string $msg = ''): void
    {
        if (in_array($needle, $haystack, true)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . self::dump($needle) . ' unexpectedly found in ' . self::dump($haystack));
        }
    }

    public static function has(array $arr, string $key, string $msg = ''): void
    {
        if (!array_key_exists($key, $arr)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "missing key '{$key}' in " . self::dump($arr));
        }
    }

    public static function missing(array $arr, string $key, string $msg = ''): void
    {
        if (array_key_exists($key, $arr)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "key '{$key}' should not be present");
        }
    }

    public static function gt(int|float $actual, int|float $min, string $msg = ''): void
    {
        if (!($actual > $min)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "expected {$actual} > {$min}");
        }
    }

    public static function gte(int|float $actual, int|float $min, string $msg = ''): void
    {
        if (!($actual >= $min)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "expected {$actual} >= {$min}");
        }
    }

    public static function lte(int|float $actual, int|float $max, string $msg = ''): void
    {
        if (!($actual <= $max)) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "expected {$actual} <= {$max}");
        }
    }

    public static function close(int|float $expected, int|float $actual, float $tolerance = 0.005, string $msg = ''): void
    {
        if (abs($expected - $actual) > $tolerance) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "expected {$expected} (±{$tolerance}), got {$actual}");
        }
    }

    public static function isType(string $type, mixed $value, string $msg = ''): void
    {
        if (get_debug_type($value) !== $type) {
            self::fail(($msg !== '' ? $msg . ' — ' : '') . "expected type {$type}, got " . get_debug_type($value) . ' (' . self::dump($value) . ')');
        }
    }
}

final class Runner
{
    public int $passed = 0;
    public int $failed = 0;
    /** @var list<array{0:string,1:string}> */
    public array $failures = [];

    public function group(string $name): void
    {
        echo "\n{$name}\n";
    }

    public function test(string $name, callable $fn): void
    {
        try {
            $fn();
            $this->passed++;
            echo "  ok   {$name}\n";
        } catch (Throwable $e) {
            $this->failed++;
            $this->failures[] = [$name, $e->getMessage()];
            echo "  FAIL {$name}\n       " . str_replace("\n", "\n       ", $e->getMessage()) . "\n";
        }
    }
}

// ---------------------------------------------------------------------------
// Fixtures (mirroring the original test helpers)
// ---------------------------------------------------------------------------

function testAgent(string $base): TestClient
{
    return new TestClient($base);
}

/** Registers a brand-new user and returns the signed-in client. */
function registeredAgent(string $base): TestClient
{
    $client = new TestClient($base);
    $email = 'user' . str_replace('.', '', (string) microtime(true)) . bin2hex(random_bytes(3)) . '@test.dev';
    $res = $client->post('/api/auth/register', [
        'email' => $email,
        'password' => 'password123',
        'name' => 'Test Shopper',
        'phone' => '9876543210',
    ]);
    if ($res['status'] !== 201) {
        throw new RuntimeException('register failed: ' . $res['status'] . ' ' . $res['raw']);
    }
    return $client;
}

/** Signs in the seeded admin. */
function adminAgent(string $base): TestClient
{
    $client = new TestClient($base);
    $res = $client->post('/api/auth/login', ADMIN_USER);
    if ($res['status'] !== 200) {
        throw new RuntimeException('admin login failed: ' . $res['status'] . ' ' . $res['raw']);
    }
    return $client;
}

/** Signs in the seeded demo customer. */
function demoAgent(string $base): TestClient
{
    $client = new TestClient($base);
    $res = $client->post('/api/auth/login', DEMO_USER);
    if ($res['status'] !== 200) {
        throw new RuntimeException('demo login failed: ' . $res['status'] . ' ' . $res['raw']);
    }
    return $client;
}

/**
 * Picks a purchasable product (active, in stock) straight from the API.
 *
 * @return array{id:int,stock:int,price:float,name:string}
 */
function pickInStockProduct(TestClient $client, int $minStock = 2): array
{
    $res = $client->get('/api/products?limit=48&sort=newest');
    $items = $res['json']['data']['items'] ?? [];
    foreach ($items as $product) {
        if ((int) $product['stock'] > $minStock) {
            return $product;
        }
    }
    throw new RuntimeException('no in-stock product available in seed data');
}

// ---------------------------------------------------------------------------
// PHP server process helpers
// ---------------------------------------------------------------------------

/** @param list<string> $args @param array<string,string> $env @return array{code:int,output:string} */
function runPhp(string $php, string $cwd, array $args, array $env): array
{
    $cmd = array_merge([$php], $args);
    $descriptors = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = proc_open($cmd, $descriptors, $pipes, $cwd, $env);
    if (!is_resource($proc)) {
        return ['code' => 1, 'output' => 'proc_open failed'];
    }
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]) ?: '';
    $stderr = stream_get_contents($pipes[2]) ?: '';
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);
    return ['code' => $code, 'output' => trim($stdout . "\n" . $stderr)];
}

function freePort(): int
{
    $sock = @stream_socket_server('tcp://127.0.0.1:0', $errno, $errstr);
    if ($sock === false) {
        return 4100 + random_int(0, 300);
    }
    $name = (string) stream_socket_get_name($sock, false);
    fclose($sock);
    $pos = strrpos($name, ':');
    return $pos === false ? 4100 : (int) substr($name, $pos + 1);
}

/**
 * Starts `php -S` with the front controller and waits until it accepts connections.
 *
 * @param array<string,string> $env
 * @return resource
 */
function startServer(string $php, string $backendDir, int $port, array $env, string $logFile)
{
    $cmd = [$php, '-S', "127.0.0.1:{$port}", '-t', 'public', 'public/router.php'];
    $descriptors = [0 => ['pipe', 'r'], 1 => ['file', $logFile, 'a'], 2 => ['file', $logFile, 'a']];
    $proc = proc_open($cmd, $descriptors, $pipes, $backendDir, $env);
    if (!is_resource($proc)) {
        throw new RuntimeException('Could not start PHP built-in server');
    }
    fclose($pipes[0]);

    $deadline = microtime(true) + 10.0;
    while (microtime(true) < $deadline) {
        $conn = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.25);
        if (is_resource($conn)) {
            fclose($conn);
            return $proc;
        }
        $status = proc_get_status($proc);
        if (!$status['running']) {
            break;
        }
        usleep(100_000);
    }
    proc_terminate($proc);
    proc_close($proc);
    throw new RuntimeException("PHP server did not start on port {$port}. Log:\n" . (string) @file_get_contents($logFile));
}

/** @param resource $proc */
function stopServer($proc): void
{
    if (is_resource($proc)) {
        proc_terminate($proc);
        proc_close($proc);
    }
}
