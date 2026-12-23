<?php
declare(strict_types=1);

/**
 * Creates the configured MySQL database (if missing) and applies schema.sql.
 *
 * Usage:
 *   php database/migrate.php            # create database + create missing tables
 *   php database/migrate.php --fresh    # DROP all NovaCart tables, then recreate
 *
 * Connection settings come from backend/.env or real environment variables
 * (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, or DATABASE_URL).
 */

require dirname(__DIR__) . '/src/bootstrap.php';

$args = array_slice($argv, 1);
$fresh = in_array('--fresh', $args, true);

if (in_array('--help', $args, true) || in_array('-h', $args, true)) {
    echo "Usage: php database/migrate.php [--fresh]\n";
    exit(0);
}

$cfg = Config::db();
$name = $cfg['name'];
if (preg_match('/^[A-Za-z0-9_]+$/', $name) !== 1) {
    fwrite(STDERR, "Invalid database name: {$name}\n");
    exit(1);
}

try {
    // 1. Ensure the database itself exists (connect without selecting one).
    //    Hosted MySQL providers often pre-create the database and do not grant
    //    CREATE DATABASE, so a permission error is fine as long as the database
    //    is reachable.
    try {
        $serverDsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $cfg['host'], $cfg['port']);
        $server = new PDO($serverDsn, $cfg['user'], $cfg['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $server->exec("CREATE DATABASE IF NOT EXISTS `{$name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        $server = null;
        echo "Database `{$name}` is ready.\n";
    } catch (PDOException $createError) {
        // Verify the database is usable before deciding this is fatal.
        try {
            $probe = new PDO(
                sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $cfg['host'], $cfg['port'], $name),
                $cfg['user'],
                $cfg['pass'],
                [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
            );
            $probe = null;
            echo "Using existing database `{$name}` (CREATE DATABASE not permitted).\n";
        } catch (PDOException) {
            throw $createError;
        }
    }

    // 2. Apply the schema.
    $pdo = Database::pdo();

    if ($fresh) {
        $tables = [
            'order_status_history',
            'shipping_addresses',
            'order_items',
            'orders',
            'cart_items',
            'carts',
            'product_images',
            'products',
            'categories',
            'users',
            'rate_limits',
        ];
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach ($tables as $table) {
            $pdo->exec("DROP TABLE IF EXISTS `{$table}`");
        }
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        echo "Dropped existing tables (--fresh).\n";
    }

    $sql = file_get_contents(__DIR__ . '/schema.sql');
    if ($sql === false) {
        throw new RuntimeException('Could not read schema.sql');
    }

    // Strip full-line comments, then run each statement.
    $lines = preg_split('/\R/', $sql) ?: [];
    $clean = [];
    foreach ($lines as $line) {
        if (str_starts_with(ltrim($line), '--')) {
            continue;
        }
        $clean[] = $line;
    }
    $statements = array_filter(
        array_map('trim', explode(';', implode("\n", $clean))),
        static fn(string $s): bool => $s !== '',
    );

    $count = 0;
    foreach ($statements as $statement) {
        $pdo->exec($statement);
        $count++;
    }

    echo "Schema applied ({$count} statements, " . ($fresh ? 'fresh' : 'idempotent') . ").\n";
    exit(0);
} catch (Throwable $e) {
    fwrite(STDERR, 'Migration failed: ' . $e->getMessage() . "\n");
    exit(1);
}
