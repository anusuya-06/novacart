<?php
declare(strict_types=1);

final class AuthController
{
    /** POST /api/auth/register */
    public static function register(array $params = []): void
    {
        $b = Request::json();
        $v = new Validator();

        $email = null;
        $emailRaw = $b['email'] ?? null;
        if (!is_string($emailRaw)) {
            $v->err('email', 'Enter a valid email address');
        } else {
            $email = strtolower(trim($emailRaw));
            if ($email === '' || mb_strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                $v->err('email', 'Enter a valid email address');
            }
        }

        $password = $v->rawStr($b, 'password', 'password', true, 8, 128, 'Password must be at least 8 characters', 'Password must be at most 128 characters');
        $name = $v->str($b, 'name', 'name', true, 2, 80, 'Name must be at least 2 characters', 'Name must be at most 80 characters');
        $phone = self::optionalPhone($b, $v);
        $v->throwIfErrors();

        if (Database::fetchOne('SELECT id FROM users WHERE email = ?', [$email]) !== null) {
            throw ApiException::conflict('An account with this email already exists');
        }

        $hash = password_hash((string) $password, PASSWORD_BCRYPT, ['cost' => 10]);
        $now = Util::now();
        try {
            Database::execute(
                'INSERT INTO users (name, email, phone, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
                [$name, $email, $phone, $hash, 'USER', $now, $now],
            );
        } catch (PDOException $e) {
            if (Database::isDuplicateKey($e)) {
                throw ApiException::conflict('An account with this email already exists');
            }
            throw $e;
        }

        $user = Database::fetchOne('SELECT * FROM users WHERE id = ?', [Database::lastInsertId()]);
        $token = Auth::signToken((int) $user['id'], $user['role']);
        Auth::issueCookie($token);
        Response::created(['user' => Serialize::user($user), 'token' => $token]);
    }

    /** POST /api/auth/login */
    public static function login(array $params = []): void
    {
        $b = Request::json();
        $v = new Validator();

        $email = null;
        $emailRaw = $b['email'] ?? null;
        if (!is_string($emailRaw)) {
            $v->err('email', 'Enter a valid email address');
        } else {
            $email = strtolower(trim($emailRaw));
            if ($email === '' || mb_strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                $v->err('email', 'Enter a valid email address');
            }
        }
        $password = $v->rawStr($b, 'password', 'password', true, 1, 128, 'Password is required', 'Password must be at most 128 characters');
        $v->throwIfErrors();

        $user = Database::fetchOne('SELECT * FROM users WHERE email = ?', [$email]);
        $valid = $user !== null && password_verify((string) $password, (string) $user['password_hash']);
        if ($user === null || !$valid) {
            // Generic message — never reveals whether the email exists.
            throw ApiException::badRequest('Invalid email or password');
        }

        $token = Auth::signToken((int) $user['id'], $user['role']);
        Auth::issueCookie($token);
        Response::ok(['user' => Serialize::user($user), 'token' => $token]);
    }

    /** POST /api/auth/logout */
    public static function logout(array $params = []): void
    {
        Auth::clearCookie();
        Response::ok(['message' => 'Signed out']);
    }

    /** GET /api/auth/me */
    public static function me(array $params = []): void
    {
        $auth = Auth::authenticate();
        $user = Database::fetchOne('SELECT * FROM users WHERE id = ?', [$auth['userId']]);
        if ($user === null) {
            throw ApiException::unauthorized('Account no longer exists');
        }
        Response::ok(['user' => Serialize::user($user)]);
    }

    /** PATCH /api/auth/profile — own profile only. */
    public static function profile(array $params = []): void
    {
        $auth = Auth::authenticate();
        $b = Request::json();
        $v = new Validator();

        $hasName = array_key_exists('name', $b);
        $name = null;
        if ($hasName) {
            $name = $v->str($b, 'name', 'name', true, 2, 80, 'Name must be at least 2 characters', 'Name must be at most 80 characters');
        }

        // Empty/null phone is treated as "not provided" (preprocess in original API).
        $hasPhone = array_key_exists('phone', $b) && $b['phone'] !== null && $b['phone'] !== '';
        $phone = null;
        if ($hasPhone) {
            $phoneRaw = $b['phone'];
            if (!is_string($phoneRaw) || preg_match('/^\d{10}$/', trim($phoneRaw)) !== 1) {
                $v->err('phone', 'Phone must be a 10-digit number');
            } else {
                $phone = trim($phoneRaw);
            }
        }

        $v->throwIfErrors();
        if (!$hasName && !$hasPhone) {
            throw ApiException::badRequest('Nothing to update');
        }

        $sets = [];
        $args = [];
        if ($hasName) {
            $sets[] = 'name = ?';
            $args[] = $name;
        }
        if ($hasPhone) {
            $sets[] = 'phone = ?';
            $args[] = $phone;
        }
        $sets[] = 'updated_at = ?';
        $args[] = Util::now();
        $args[] = $auth['userId'];
        Database::execute('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?', $args);

        $user = Database::fetchOne('SELECT * FROM users WHERE id = ?', [$auth['userId']]);
        Response::ok(['user' => Serialize::user($user)]);
    }

    /**
     * Optional phone number: null/""/missing → null; otherwise exactly 10 digits.
     *
     * @param array<string,mixed> $b
     */
    private static function optionalPhone(array $b, Validator $v): ?string
    {
        if (!array_key_exists('phone', $b) || $b['phone'] === null || $b['phone'] === '') {
            return null;
        }
        $raw = $b['phone'];
        if (!is_string($raw)) {
            $v->err('phone', 'Phone must be a 10-digit number');
            return null;
        }
        $val = trim($raw);
        if (preg_match('/^\d{10}$/', $val) !== 1) {
            $v->err('phone', 'Phone must be a 10-digit number');
            return null;
        }
        return $val;
    }
}
