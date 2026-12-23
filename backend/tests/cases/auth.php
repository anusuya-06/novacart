<?php
declare(strict_types=1);

function runAuthTests(Runner $r, string $base, PDO $pdo): void
{
    $r->group('auth');

    $r->test('registers a new user and sets an httpOnly cookie', function () use ($base): void {
        $client = testAgent($base);
        $res = $client->post('/api/auth/register', [
            'email' => 'newbie@test.dev',
            'password' => 'strongpass1',
            'name' => 'New User',
            'phone' => '9876543210',
        ]);
        T::status($res, 201);
        T::same(true, $res['json']['success'] ?? null);
        T::same('newbie@test.dev', $res['json']['data']['user']['email'] ?? null);
        T::same('USER', $res['json']['data']['user']['role'] ?? null);
        T::missing($res['json']['data']['user'], 'passwordHash', 'never expose password hashes');
        T::missing($res['json']['data']['user'], 'password_hash', 'never expose password hashes');
        T::truthy($res['json']['data']['token'] ?? null);

        $setCookie = implode('; ', $res['headers']['set-cookie'] ?? []);
        T::truthy(str_contains($setCookie, 'novacart_token='), 'cookie novacart_token must be set');
        T::truthy(str_contains(strtolower($setCookie), 'httponly'), 'cookie must be HttpOnly');
        T::truthy(str_contains(strtolower($setCookie), 'samesite=lax'), 'cookie must be SameSite=Lax');
        T::ok($client->hasCookie('novacart_token'), 'client received the auth cookie');
    });

    $r->test('rejects duplicate registration with 409', function () use ($base): void {
        $client = testAgent($base);
        $first = $client->post('/api/auth/register', [
            'email' => 'dup@test.dev',
            'password' => 'strongpass1',
            'name' => 'Dup User',
        ]);
        T::status($first, 201);

        $again = $client->post('/api/auth/register', [
            'email' => 'dup@test.dev',
            'password' => 'strongpass1',
            'name' => 'Dup User',
        ]);
        T::status($again, 409);
        T::matchMessage($again, '/already exists/i');
    });

    $r->test('validates registration input with field details', function () use ($base): void {
        $client = testAgent($base);
        $res = $client->post('/api/auth/register', [
            'email' => 'not-an-email',
            'password' => 'short',
            'name' => 'A',
        ]);
        T::status($res, 400);
        T::same('Validation failed', $res['json']['error']['message'] ?? null);
        T::gt(T::detailCount($res), 0);
        $paths = T::detailPaths($res);
        T::in('email', $paths);
        T::in('password', $paths);
        T::in('name', $paths);
    });

    $r->test('logs in with correct credentials and rejects wrong ones generically', function () use ($base): void {
        $client = testAgent($base);
        $ok = $client->post('/api/auth/login', DEMO_USER);
        T::status($ok, 200);
        T::same(DEMO_USER['email'], $ok['json']['data']['user']['email'] ?? null);
        T::truthy($ok['json']['data']['token'] ?? null);

        $wrongPassword = $client->post('/api/auth/login', [
            'email' => DEMO_USER['email'],
            'password' => 'wrongpass123',
        ]);
        T::status($wrongPassword, 400);
        T::message($wrongPassword, 'Invalid email or password');

        $unknownEmail = $client->post('/api/auth/login', [
            'email' => 'ghost@test.dev',
            'password' => 'wrongpass123',
        ]);
        T::status($unknownEmail, 400);
        // Same message for unknown email — no user enumeration.
        T::message($unknownEmail, 'Invalid email or password');
    });

    $r->test('returns the current session via /me and supports logout', function () use ($base): void {
        $guest = testAgent($base);
        $unauthenticated = $guest->get('/api/auth/me');
        T::status($unauthenticated, 401);

        $client = registeredAgent($base);
        $me = $client->get('/api/auth/me');
        T::status($me, 200);
        T::truthy(str_contains((string) ($me['json']['data']['user']['email'] ?? ''), '@test.dev'));

        $out = $client->post('/api/auth/logout');
        T::status($out, 200);
        T::same('Signed out', $out['json']['data']['message'] ?? null);
        T::ok(!$client->hasCookie('novacart_token'), 'logout clears the auth cookie');

        $after = $client->get('/api/auth/me');
        T::status($after, 401);
    });

    $r->test('enforces the CSRF header on cookie-authenticated mutations', function () use ($base): void {
        $client = registeredAgent($base);

        $withoutHeader = $client->patch('/api/auth/profile', ['name' => 'Hacker']);
        T::status($withoutHeader, 403);
        T::matchMessage($withoutHeader, '/X-Requested-With/');

        // CSRF is checked before payload validation.
        $invalidWithoutHeader = $client->patch('/api/auth/profile', ['name' => 'X']);
        T::status($invalidWithoutHeader, 403);

        $withHeader = $client->patch('/api/auth/profile', ['name' => 'Renamed Shopper'], csrf());
        T::status($withHeader, 200);
        T::same('Renamed Shopper', $withHeader['json']['data']['user']['name'] ?? null);

        // Profile validation still applies with the header present.
        $badPhone = $client->patch('/api/auth/profile', ['phone' => '12345'], csrf());
        T::status($badPhone, 400);
        T::in('phone', T::detailPaths($badPhone));

        $nothing = $client->patch('/api/auth/profile', [], csrf());
        T::status($nothing, 400);
        T::message($nothing, 'Nothing to update');

        // Bearer token path (Postman/API clients) does not need the CSRF header.
        $login = testAgent($base)->post('/api/auth/login', DEMO_USER);
        T::status($login, 200);
        $token = (string) $login['json']['data']['token'];

        $bearer = testAgent($base)->get('/api/auth/me', [], $token);
        T::status($bearer, 200);
        T::same(DEMO_USER['email'], $bearer['json']['data']['user']['email'] ?? null);

        $bearerMutation = testAgent($base)->patch('/api/auth/profile', ['name' => 'Demo Customer'], [], $token);
        T::status($bearerMutation, 200);

        // A tampered token is rejected.
        $tampered = testAgent($base)->get('/api/auth/me', [], $token . 'x');
        T::status($tampered, 401);
    });

    $r->test('blocks non-admins from admin routes', function () use ($base): void {
        $client = registeredAgent($base);
        $res = $client->get('/api/admin/dashboard');
        T::status($res, 403);
        T::message($res, 'Admin access required');

        $guest = testAgent($base);
        $guestRes = $guest->get('/api/admin/dashboard');
        T::status($guestRes, 401);
    });

    $r->test('hashes passwords with bcrypt and never stores them in plain text', function () use ($pdo): void {
        $hash = $pdo->query("SELECT password_hash FROM users WHERE email = 'demo@novacart.dev'")->fetchColumn();
        T::isType('string', $hash);
        T::truthy(str_starts_with((string) $hash, '$2y$'), 'seed password should be a bcrypt hash');
        T::ok(!str_contains((string) $hash, 'demo12345'), 'password must not be stored in plain text');
    });
}
