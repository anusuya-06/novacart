<?php
declare(strict_types=1);

/**
 * NovaCart PHP bootstrap: error settings, timezone, autoloader, environment.
 */

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

date_default_timezone_set('UTC');

spl_autoload_register(static function (string $class): void {
    $candidates = [
        __DIR__ . '/' . str_replace('\\', '/', $class) . '.php',
        __DIR__ . '/Controllers/' . $class . '.php',
    ];
    foreach ($candidates as $file) {
        if (is_file($file)) {
            require $file;
            return;
        }
    }
});

Config::load(dirname(__DIR__));
