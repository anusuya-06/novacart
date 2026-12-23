<?php
declare(strict_types=1);

/**
 * Router script for PHP's built-in development server:
 *
 *   php -S 127.0.0.1:4000 -t public public/router.php
 *
 * Existing non-PHP static files inside public/ are served as-is; every other
 * request (including all /api/* routes) is handled by the front controller.
 */

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$uri = is_string($uri) && $uri !== '' ? $uri : '/';

if ($uri !== '/' && !str_ends_with(strtolower($uri), '.php')) {
    $root = realpath(__DIR__);
    $file = realpath(__DIR__ . $uri);
    if (
        $root !== false
        && $file !== false
        && str_starts_with($file, $root . DIRECTORY_SEPARATOR)
        && is_file($file)
    ) {
        return false; // let the built-in server stream the static asset
    }
}

require __DIR__ . '/index.php';
