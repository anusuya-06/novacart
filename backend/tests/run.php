<?php
declare(strict_types=1);

/**
 * NovaCart API integration test runner (plain PHP + curl, no PHPUnit).
 *
 *   1. resets + seeds the dedicated test database (default: novacart_test)
 *   2. boots the real API with PHP's built-in server and APP_ENV=test
 *   3. runs every endpoint over HTTP with manual cookie jars
 *   4. checks the MySQL database directly where ground truth is needed
 *   5. starts a second server with tight rate limits to verify 429 responses
 *
 * Run from backend/:
 *   php tests/run.php
 *
 * Optional environment variables:
 *   TEST_DB_NAME      database name to reset (default "novacart_test")
 *   TEST_DATABASE_URL mysql://user:pass@host:port/dbname
 *
 * Your development database (DB_NAME in backend/.env) is never touched.
 */

$backendDir = dirname(__DIR__);
$php = PHP_BINARY;

// ---------------------------------------------------------------------------
// 1. Resolve test environment overrides
// ---------------------------------------------------------------------------
$overrides = [
    'APP_ENV' => 'test',
    'DB_NAME' => getenv('TEST_DB_NAME') ?: 'novacart_test',
    'JWT_SECRET' => 'test-secret-key-for-novacart-suite-0123456789',
    'CORS_ORIGINS' => 'http://localhost:5173',
    'COOKIE_SECURE' => 'false',
    'TRUST_PROXY' => 'false',
    // Empty values fall back to the test defaults (effectively unlimited) in Config.
    'GLOBAL_RATE_LIMIT' => '',
    'GLOBAL_RATE_WINDOW' => '',
    'AUTH_RATE_LIMIT' => '',
    'AUTH_RATE_WINDOW' => '',
];

$testDbUrl = getenv('TEST_DATABASE_URL');
if (is_string($testDbUrl) && $testDbUrl !== '') {
    $p = parse_url($testDbUrl);
    if ($p === false || !isset($p['host'], $p['path']) || ltrim($p['path'], '/') === '') {
        fwrite(STDERR, "Invalid TEST_DATABASE_URL\n");
        exit(1);
    }
    $overrides['DB_HOST'] = $p['host'];
    $overrides['DB_PORT'] = (string) ($p['port'] ?? 3306);
    $overrides['DB_NAME'] = ltrim($p['path'], '/');
    $overrides['DB_USER'] = urldecode($p['user'] ?? '');
    $overrides['DB_PASSWORD'] = urldecode($p['pass'] ?? '');
    unset($overrides['DATABASE_URL']);
}

$testDbName = $overrides['DB_NAME'];
if (strtolower($testDbName) === 'novacart') {
    fwrite(STDERR, "Refusing to run destructive tests against the development database \"novacart\".\n");
    exit(1);
}
if (preg_match('/^[A-Za-z0-9_]+$/', $testDbName) !== 1) {
    fwrite(STDERR, "Invalid test database name: {$testDbName}\n");
    exit(1);
}

// Make the overrides visible to this process (for Config/Database).
foreach ($overrides as $k => $v) {
    putenv("{$k}={$v}");
    $_ENV[$k] = $v;
}

/** Environment for child PHP processes: inherits current env + overrides. */
$childEnv = static function (array $extra = []) use ($overrides): array {
    $env = getenv();
    if (!is_array($env)) {
        $env = [];
    }
    foreach (array_merge($overrides, $extra) as $k => $v) {
        $env[$k] = $v;
    }
    return $env;
};

require $backendDir . '/src/bootstrap.php';
require __DIR__ . '/harness.php';
require __DIR__ . '/cases/auth.php';
require __DIR__ . '/cases/products.php';
require __DIR__ . '/cases/cart.php';
require __DIR__ . '/cases/orders.php';
require __DIR__ . '/cases/admin.php';

$logDir = sys_get_temp_dir();
$logFile = $logDir . DIRECTORY_SEPARATOR . 'novacart-test-server-' . getmypid() . '.log';
@unlink($logFile);

echo "NovaCart API integration tests\n";
echo "Test database: {$testDbName}\n";

// ---------------------------------------------------------------------------
// 2. Fresh schema + seed in the test database
// ---------------------------------------------------------------------------
echo "\nPreparing test database...\n";
$migrate = runPhp($php, $backendDir, ['database/migrate.php', '--fresh'], $childEnv());
if ($migrate['code'] !== 0) {
    fwrite(STDERR, "Migration failed:\n{$migrate['output']}\n");
    exit(1);
}
$seed = runPhp($php, $backendDir, ['database/seed.php'], $childEnv());
if ($seed['code'] !== 0) {
    fwrite(STDERR, "Seed failed:\n{$seed['output']}\n");
    exit(1);
}
echo trim($seed['output']) . "\n";

$pdo = Database::pdo();

// ---------------------------------------------------------------------------
// 3. Boot the API for the main suite
// ---------------------------------------------------------------------------
$port = freePort();
$base = "http://127.0.0.1:{$port}";
$server = startServer($php, $backendDir, $port, $childEnv(), $logFile);

$runner = new Runner();
$exitCode = 0;

try {
    // -----------------------------------------------------------------------
    // 4. Run groups
    // -----------------------------------------------------------------------
    $runner->group('platform: health, headers, CORS, errors');
    $runner->test('GET /api/health reports ok', function () use ($base): void {
        $res = testAgent($base)->get('/api/health');
        T::status($res, 200);
        T::same(true, $res['json']['success'] ?? null);
        T::same('ok', $res['json']['data']['status'] ?? null);
        T::isType('int', $res['json']['data']['uptime'] ?? null);
    });
    $runner->test('sets security headers and no X-Powered-By', function () use ($base): void {
        $res = testAgent($base)->get('/api/health');
        T::same('nosniff', $res['headers']['x-content-type-options'][0] ?? null);
        T::same('SAMEORIGIN', $res['headers']['x-frame-options'][0] ?? null);
        T::same('no-referrer', $res['headers']['referrer-policy'][0] ?? null);
        T::missing($res['headers'], 'x-powered-by');
        T::truthy(str_starts_with($res['headers']['content-type'][0] ?? '', 'application/json'));
    });
    $runner->test('allows only configured CORS origins with credentials', function () use ($base): void {
        $allowed = testAgent($base)->get('/api/health', ['Origin' => 'http://localhost:5173']);
        T::same('http://localhost:5173', $allowed['headers']['access-control-allow-origin'][0] ?? null);
        T::same('true', $allowed['headers']['access-control-allow-credentials'][0] ?? null);

        $other = testAgent($base)->get('/api/health', ['Origin' => 'https://evil.example']);
        T::missing($other['headers'], 'access-control-allow-origin');
        T::truthy(($other['headers']['vary'][0] ?? '') !== '');
    });
    $runner->test('answers CORS preflight with 204', function () use ($base): void {
        $res = testAgent($base)->request('OPTIONS', '/api/products', null, [
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
        ]);
        T::status($res, 204);
        T::same('http://localhost:5173', $res['headers']['access-control-allow-origin'][0] ?? null);
        T::truthy(str_contains(strtolower($res['headers']['access-control-allow-headers'][0] ?? ''), 'x-requested-with'));
    });
    $runner->test('returns a JSON 404 envelope for unknown routes', function () use ($base): void {
        $res = testAgent($base)->get('/api/does-not-exist');
        T::status($res, 404);
        T::same(false, $res['json']['success'] ?? null);
        T::same('Cannot GET /api/does-not-exist', $res['json']['error']['message'] ?? null);
    });
    $runner->test('rejects malformed JSON bodies with 400', function () use ($base): void {
        $res = testAgent($base)->request('POST', '/api/auth/login', null, ['Content-Type' => 'application/json']);
        // curl helper sends no body (null) — still a validation failure, not a 500.
        T::status($res, 400);
    });

    runAuthTests($runner, $base, $pdo);
    runProductTests($runner, $base, $pdo);
    runCartTests($runner, $base, $pdo);
    runOrderTests($runner, $base, $pdo);
    runAdminTests($runner, $base, $pdo);
} finally {
    stopServer($server);
}

// ---------------------------------------------------------------------------
// 5. Rate limiting (separate server with tight limits)
// ---------------------------------------------------------------------------
$ratePort = freePort();
$rateBase = "http://127.0.0.1:{$ratePort}";
$rateLog = $logDir . DIRECTORY_SEPARATOR . 'novacart-test-ratelimit-' . getmypid() . '.log';
@unlink($rateLog);

// Start from clean counters so earlier suite traffic cannot interfere.
$pdo->exec('DELETE FROM rate_limits');
$rateServer = startServer($php, $backendDir, $ratePort, $childEnv([
    'AUTH_RATE_LIMIT' => '3',
    'AUTH_RATE_WINDOW' => '900',
    'GLOBAL_RATE_LIMIT' => '1000',
    'GLOBAL_RATE_WINDOW' => '900',
]), $rateLog);

try {
    $runner->group('rate limiting');

    $runner->test('limits credential endpoints to the auth limit (429 + Retry-After)', function () use ($rateBase): void {
        $client = testAgent($rateBase);
        for ($i = 0; $i < 3; $i++) {
            $res = $client->post('/api/auth/login', ['email' => 'nobody@test.dev', 'password' => 'wrongpass123']);
            T::status($res, 400, "attempt {$i}");
            T::same('3', $res['headers']['ratelimit-limit'][0] ?? null);
        }
        $blocked = $client->post('/api/auth/login', ['email' => 'nobody@test.dev', 'password' => 'wrongpass123']);
        T::status($blocked, 429);
        T::message($blocked, 'Too many authentication attempts. Please try again later.');
        T::truthy((int) ($blocked['headers']['retry-after'][0] ?? 0) > 0, 'Retry-After header present');
        T::same('0', $blocked['headers']['ratelimit-remaining'][0] ?? null);

        // Register shares the same auth bucket.
        $register = $client->post('/api/auth/register', [
            'email' => 'blocked@test.dev',
            'password' => 'strongpass1',
            'name' => 'Blocked User',
        ]);
        T::status($register, 429);

        // Other endpoints are unaffected by the auth limiter.
        T::status($client->get('/api/products?limit=1'), 200);
        // Even correct credentials are refused while limited.
        T::status($client->post('/api/auth/login', DEMO_USER), 429);
    });
} finally {
    stopServer($rateServer);
    @unlink($rateLog);
}

// ---------------------------------------------------------------------------
// 6. Global rate limiting (separate bucket, very low limit)
// ---------------------------------------------------------------------------
$globalPort = freePort();
$globalBase = "http://127.0.0.1:{$globalPort}";
$globalLog = $logDir . DIRECTORY_SEPARATOR . 'novacart-test-global-' . getmypid() . '.log';
@unlink($globalLog);

$pdo->exec('DELETE FROM rate_limits');
$globalServer = startServer($php, $backendDir, $globalPort, $childEnv([
    'GLOBAL_RATE_LIMIT' => '5',
    'GLOBAL_RATE_WINDOW' => '900',
    'AUTH_RATE_LIMIT' => '100',
    'AUTH_RATE_WINDOW' => '900',
]), $globalLog);

try {
    $runner->group('global rate limiting');

    $runner->test('applies the global limit to every endpoint', function () use ($globalBase): void {
        $client = testAgent($globalBase);
        for ($i = 0; $i < 5; $i++) {
            T::status($client->get('/api/health'), 200, "request {$i}");
        }
        $blocked = $client->get('/api/products');
        T::status($blocked, 429);
        T::message($blocked, 'Too many requests. Please wait a moment and try again.');
        T::truthy((int) ($blocked['headers']['retry-after'][0] ?? 0) > 0, 'Retry-After header present');
    });
} finally {
    stopServer($globalServer);
    @unlink($globalLog);
}

// ---------------------------------------------------------------------------
// 7. Summary
// ---------------------------------------------------------------------------
$total = $runner->passed + $runner->failed;
echo "\n" . str_repeat('-', 60) . "\n";
echo "{$runner->passed}/{$total} passed";
if ($runner->failed > 0) {
    echo ", {$runner->failed} failed\n\n";
    foreach ($runner->failures as [$name, $message]) {
        echo "  ✗ {$name}\n    {$message}\n";
    }
    $exitCode = 1;
} else {
    echo " — all green\n";
}

@unlink($logFile);
exit($exitCode);
