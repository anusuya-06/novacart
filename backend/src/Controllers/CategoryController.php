<?php
declare(strict_types=1);

final class CategoryController
{
    private const SLUG_REGEX = '/^[a-z0-9]+(-[a-z0-9]+)*$/';
    private const SLUG_MSG = 'Slug may contain lowercase letters, numbers and hyphens';

    /** GET /api/categories — public, active categories with active product counts. */
    public static function index(array $params = []): void
    {
        $rows = Database::fetchAll(
            'SELECT c.*,
                    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
             FROM categories c
             WHERE c.is_active = 1
             ORDER BY c.name ASC',
        );
        $items = array_map(
            static fn(array $r): array => Serialize::category($r, (int) $r['product_count']),
            $rows,
        );
        Response::ok(['items' => $items]);
    }

    /** POST /api/categories — admin. */
    public static function store(array $params = []): void
    {
        $b = Request::json();
        $v = new Validator();

        $name = $v->str($b, 'name', 'name', true, 2, 60, 'Name must be at least 2 characters', 'Name must be at most 60 characters');

        $slug = null;
        if (array_key_exists('slug', $b) && $b['slug'] !== null) {
            $slug = self::validateSlug($b['slug'], $v);
        }
        $imageUrl = $v->str($b, 'imageUrl', 'imageUrl', false, 0, 500, null, 'Image URL must be at most 500 characters');
        $v->throwIfErrors();

        $slug = $slug ?? Util::slugify((string) $name);

        $clash = Database::fetchOne('SELECT * FROM categories WHERE slug = ? OR name = ? LIMIT 1', [$slug, $name]);
        if ($clash !== null) {
            throw ApiException::conflict(
                $clash['slug'] === $slug
                    ? 'A category with that slug already exists'
                    : 'That category already exists',
            );
        }

        Database::execute(
            'INSERT INTO categories (name, slug, image_url, is_active, created_at) VALUES (?,?,?,1,?)',
            [$name, $slug, $imageUrl, Util::now()],
        );
        $category = Database::fetchOne('SELECT * FROM categories WHERE id = ?', [Database::lastInsertId()]);
        Response::created(['category' => Serialize::category($category, 0)]);
    }

    /** PATCH /api/categories/:id — admin. */
    public static function update(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $b = Request::json();

        $present = array_intersect_key($b, array_flip(['name', 'slug', 'imageUrl', 'isActive']));
        if ($present === []) {
            $v->err('', 'Nothing to update');
        }

        $name = null;
        if (array_key_exists('name', $b)) {
            $name = $v->str($b, 'name', 'name', true, 2, 60, 'Name must be at least 2 characters', 'Name must be at most 60 characters');
        }
        $slug = null;
        if (array_key_exists('slug', $b)) {
            $slug = self::validateSlug($b['slug'], $v);
        }
        $hasImageUrl = array_key_exists('imageUrl', $b);
        $imageUrl = null;
        if ($hasImageUrl) {
            $imageUrl = $v->str($b, 'imageUrl', 'imageUrl', true, 0, 500, null, 'Image URL must be at most 500 characters');
            if ($imageUrl === null && !is_string($b['imageUrl'])) {
                // str() already recorded the type error
            }
        }
        $isActive = null;
        if (array_key_exists('isActive', $b)) {
            $isActive = $v->boolVal($b, 'isActive', 'isActive', true);
        }
        $v->throwIfErrors();

        $existing = $id !== null ? Database::fetchOne('SELECT * FROM categories WHERE id = ?', [$id]) : null;
        if ($existing === null) {
            throw ApiException::notFound('Category not found');
        }

        if ($slug !== null || $name !== null) {
            $conds = [];
            $args = [$id];
            if ($slug !== null) {
                $conds[] = 'slug = ?';
                $args[] = $slug;
            }
            if ($name !== null) {
                $conds[] = 'name = ?';
                $args[] = $name;
            }
            $clash = Database::fetchOne(
                'SELECT id FROM categories WHERE id <> ? AND (' . implode(' OR ', $conds) . ') LIMIT 1',
                $args,
            );
            if ($clash !== null) {
                throw ApiException::conflict('Another category already uses that name or slug');
            }
        }

        $sets = [];
        $args = [];
        if ($name !== null) {
            $sets[] = 'name = ?';
            $args[] = $name;
        }
        if ($slug !== null) {
            $sets[] = 'slug = ?';
            $args[] = $slug;
        }
        if ($hasImageUrl) {
            $sets[] = 'image_url = ?';
            $args[] = $imageUrl;
        }
        if ($isActive !== null) {
            $sets[] = 'is_active = ?';
            $args[] = $isActive ? 1 : 0;
        }
        if ($sets !== []) {
            $args[] = $id;
            Database::execute('UPDATE categories SET ' . implode(', ', $sets) . ' WHERE id = ?', $args);
        }

        $category = Database::fetchOne('SELECT * FROM categories WHERE id = ?', [$id]);
        // Matches the original contract: update returns the category DTO with productCount 0.
        Response::ok(['category' => Serialize::category($category, 0)]);
    }

    /** DELETE /api/categories/:id — admin. 409 while active products reference it. */
    public static function destroy(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $existing = Database::fetchOne('SELECT * FROM categories WHERE id = ?', [$id]);
        if ($existing === null) {
            throw ApiException::notFound('Category not found');
        }

        $activeCount = (int) Database::fetchValue(
            'SELECT COUNT(*) FROM products WHERE category_id = ? AND is_active = 1',
            [$id],
        );
        if ($activeCount > 0) {
            throw ApiException::conflict(
                'Cannot delete: ' . $activeCount . ' active product' . ($activeCount > 1 ? 's' : '') . ' use this category',
            );
        }

        $totalCount = (int) Database::fetchValue('SELECT COUNT(*) FROM products WHERE category_id = ?', [$id]);
        if ($totalCount > 0) {
            // Archived products still reference the row → soft delete.
            Database::execute('UPDATE categories SET is_active = 0 WHERE id = ?', [$id]);
            $category = Database::fetchOne('SELECT * FROM categories WHERE id = ?', [$id]);
            Response::ok(['category' => Serialize::category($category, 0)]);
            return;
        }

        Database::execute('DELETE FROM categories WHERE id = ?', [$id]);
        Response::ok(['category' => Serialize::category($existing, 0)]);
    }

    private static function validateSlug(mixed $raw, Validator $v): ?string
    {
        if (!is_string($raw)) {
            $v->err('slug', 'Must be text');
            return null;
        }
        $slug = strtolower(trim($raw));
        if (mb_strlen($slug) > 60) {
            $v->err('slug', 'Slug must be at most 60 characters');
            return null;
        }
        if (preg_match(self::SLUG_REGEX, $slug) !== 1) {
            $v->err('slug', self::SLUG_MSG);
            return null;
        }
        return $slug;
    }
}
