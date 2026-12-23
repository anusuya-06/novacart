<?php
declare(strict_types=1);

/**
 * NovaCart API front controller (PHP 8.3 + MySQL, no framework).
 *
 * Every /api request is handled here:
 *   1. security headers + restricted CORS
 *   2. global + credential-endpoint rate limiting (shared via MySQL)
 *   3. prefix auth guards (admin / cart / orders) incl. the CSRF header check
 *   4. routing to the controllers
 *   5. centralized error formatting: { success: false, error: { message, details? } }
 */

require dirname(__DIR__) . '/src/bootstrap.php';

// ---------------------------------------------------------------------------
// Security headers (helmet-style)
// ---------------------------------------------------------------------------
header_remove('X-Powered-By');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: no-referrer');
header('Cross-Origin-Resource-Policy: cross-origin');
header('X-DNS-Prefetch-Control: off');
header('X-Download-Options: noopen');
header('X-Permitted-Cross-Domain-Policies: none');
header('Origin-Agent-Cluster: ?1');
header('X-XSS-Protection: 0');

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (Config::trustProxy() && strtolower((string) Request::header('X-Forwarded-Proto')) === 'https');
if ($isHttps) {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}

// ---------------------------------------------------------------------------
// Restricted CORS: only configured origins may send credentialed requests
// ---------------------------------------------------------------------------
header('Vary: Origin');
$origin = Request::header('Origin');
if ($origin !== null && in_array($origin, Config::corsOrigins(), true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Requested-With, Authorization');
    header('Access-Control-Max-Age: 600');
}

$method = Request::method();
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

/** True when $path equals $prefix or is a sub-path of it (segment-aware). */
$under = static fn(string $path, string $prefix): bool => $path === $prefix || str_starts_with($path, $prefix . '/');

try {
    $rules = Config::rateRules();
    $ip = Request::ip();

    // Global safety net (applies to every API request, incl. health).
    RateLimiter::hit(
        'global',
        $ip,
        $rules['global_limit'],
        $rules['global_window'],
        'Too many requests. Please wait a moment and try again.',
    );

    $path = Request::path();

    // Strict brute-force limiter only on the two credential endpoints.
    if ($path === '/api/auth/login' || $path === '/api/auth/register') {
        RateLimiter::hit(
            'auth',
            $ip,
            $rules['auth_limit'],
            $rules['auth_window'],
            'Too many authentication attempts. Please try again later.',
        );
    }

    // -----------------------------------------------------------------------
    // Route-level guards, mirroring the original middleware order:
    //   /api/admin  → authenticate → requireAdmin → requireCsrf
    //   /api/cart   → authenticate → requireCsrf
    //   /api/orders → authenticate → requireCsrf
    // (requireCsrf is a no-op for GET/HEAD/OPTIONS and bearer-token callers.)
    // -----------------------------------------------------------------------
    if ($under($path, '/api/admin')) {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
    } elseif ($under($path, '/api/cart') || $under($path, '/api/orders')) {
        Auth::authenticate();
        Auth::requireCsrf();
    }

    $router = new Router();

    // Health
    $router->add('GET', '/api/health', static function (array $params): void {
        $start = (float) ($_SERVER['REQUEST_TIME_FLOAT'] ?? microtime(true));
        Response::ok([
            'status' => 'ok',
            'uptime' => max(0, (int) round(microtime(true) - $start)),
        ]);
    });

    // Auth
    $router->add('POST', '/api/auth/register', [AuthController::class, 'register']);
    $router->add('POST', '/api/auth/login', [AuthController::class, 'login']);
    $router->add('POST', '/api/auth/logout', [AuthController::class, 'logout']);
    $router->add('GET', '/api/auth/me', static function (array $params): void {
        Auth::authenticate();
        AuthController::me($params);
    });
    $router->add('PATCH', '/api/auth/profile', static function (array $params): void {
        Auth::authenticate();
        Auth::requireCsrf();
        AuthController::profile($params);
    });

    // Products (public read, admin write)
    $router->add('GET', '/api/products', [ProductController::class, 'index']);
    $router->add('POST', '/api/products', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        ProductController::store($params);
    });
    $router->add('GET', '/api/products/:id', [ProductController::class, 'show']);
    $router->add('PATCH', '/api/products/:id', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        ProductController::update($params);
    });
    $router->add('DELETE', '/api/products/:id', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        ProductController::destroy($params);
    });

    // Categories (public read, admin write)
    $router->add('GET', '/api/categories', [CategoryController::class, 'index']);
    $router->add('POST', '/api/categories', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        CategoryController::store($params);
    });
    $router->add('PATCH', '/api/categories/:id', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        CategoryController::update($params);
    });
    $router->add('DELETE', '/api/categories/:id', static function (array $params): void {
        Auth::authenticate();
        Auth::requireAdmin();
        Auth::requireCsrf();
        CategoryController::destroy($params);
    });

    // Cart
    $router->add('GET', '/api/cart', [CartController::class, 'index']);
    $router->add('POST', '/api/cart/items', [CartController::class, 'add']);
    $router->add('PATCH', '/api/cart/items/:id', [CartController::class, 'update']);
    $router->add('DELETE', '/api/cart/items/:id', [CartController::class, 'destroy']);

    // Orders (own orders; ADMIN may view any single order)
    $router->add('POST', '/api/orders', [OrderController::class, 'store']);
    $router->add('GET', '/api/orders/my-orders', [OrderController::class, 'myOrders']);
    $router->add('GET', '/api/orders/:id', [OrderController::class, 'show']);
    $router->add('PATCH', '/api/orders/:id/cancel', [OrderController::class, 'cancel']);

    // Admin
    $router->add('GET', '/api/admin/dashboard', [AdminController::class, 'dashboard']);
    $router->add('GET', '/api/admin/orders', [AdminController::class, 'orders']);
    $router->add('GET', '/api/admin/orders/:id', [AdminController::class, 'orderShow']);
    $router->add('PATCH', '/api/admin/orders/:id/status', [AdminController::class, 'orderStatus']);
    $router->add('GET', '/api/admin/users', [AdminController::class, 'users']);
    $router->add('GET', '/api/admin/users/:id', [AdminController::class, 'userShow']);
    $router->add('GET', '/api/admin/products', [ProductController::class, 'adminIndex']);

    $router->dispatch($method, $path);
} catch (ApiException $e) {
    Response::error($e->status, $e->getMessage(), $e->details);
} catch (PDOException $e) {
    if (Database::isDuplicateKey($e)) {
        Response::error(409, 'That value is already taken');
    } else {
        if (!Config::isTest() || getenv('DEBUG_API') === '1') {
            error_log('[error] ' . Request::method() . ' ' . Request::path() . ' — ' . $e->getMessage());
        }
        Response::error(500, 'Something went wrong on our end. Please try again.');
    }
} catch (Throwable $e) {
    if (!Config::isTest() || getenv('DEBUG_API') === '1') {
        error_log('[error] ' . Request::method() . ' ' . Request::path() . ' — ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    }
    Response::error(500, 'Something went wrong on our end. Please try again.');
}
