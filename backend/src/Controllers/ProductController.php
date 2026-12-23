<?php
declare(strict_types=1);

final class ProductController
{
    private const SELECT_BASE =
        'SELECT p.*, c.name AS category_name, c.slug AS category_slug,
                (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position ASC, pi.id ASC LIMIT 1) AS image_url
         FROM products p
         JOIN categories c ON c.id = p.category_id';

    /** GET /api/products — public catalog: search, filter, sort, pagination. */
    public static function index(array $params = []): void
    {
        $q = $_GET;
        $v = new Validator();

        $search = $v->queryString($q, 'search', 'search', false, 1, 100);
        $category = $v->queryString($q, 'category', 'category', false, 0, 60);
        $minPrice = array_key_exists('minPrice', $q)
            ? $v->queryNum($q, 'minPrice', 'minPrice', false, 0, null, 'Minimum price cannot be negative')
            : null;
        $maxPrice = array_key_exists('maxPrice', $q)
            ? $v->queryNum($q, 'maxPrice', 'maxPrice', false, 0, null, 'Maximum price cannot be negative')
            : null;
        $sort = $v->enumVal($q, 'sort', 'sort', ['newest', 'price_asc', 'price_desc'], false, 'newest');

        $featured = null;
        if (array_key_exists('featured', $q)) {
            if ($q['featured'] === 'true') {
                $featured = true;
            } elseif ($q['featured'] === 'false') {
                $featured = false;
            } else {
                $v->err('featured', 'Invalid option');
            }
        }
        $page = array_key_exists('page', $q) ? $v->queryNum($q, 'page', 'page', true, 1) : 1;
        $limit = array_key_exists('limit', $q) ? $v->queryNum($q, 'limit', 'limit', true, 1, 48) : 12;
        $v->throwIfErrors();
        $page = (int) ($page ?? 1);
        $limit = (int) ($limit ?? 12);

        $where = ['p.is_active = 1'];
        $args = [];
        if ($category !== null && $category !== '') {
            $where[] = 'c.slug = ?';
            $args[] = $category;
        }
        if ($search !== null && $search !== '') {
            $like = '%' . Util::like($search) . '%';
            $where[] = '(p.name LIKE ? OR p.description LIKE ?)';
            $args[] = $like;
            $args[] = $like;
        }
        if ($minPrice !== null) {
            $where[] = 'p.price >= ?';
            $args[] = $minPrice;
        }
        if ($maxPrice !== null) {
            $where[] = 'p.price <= ?';
            $args[] = $maxPrice;
        }
        if ($featured !== null) {
            $where[] = 'p.featured = ?';
            $args[] = $featured ? 1 : 0;
        }

        $whereSql = implode(' AND ', $where);
        $orderSql = match ($sort) {
            'price_asc' => 'p.price ASC, p.id ASC',
            'price_desc' => 'p.price DESC, p.id ASC',
            default => 'p.created_at DESC, p.id DESC',
        };

        $total = (int) Database::fetchValue(
            "SELECT COUNT(*) FROM products p JOIN categories c ON c.id = p.category_id WHERE $whereSql",
            $args,
        );
        $offset = ($page - 1) * $limit;
        $rows = Database::fetchAll(
            self::SELECT_BASE . " WHERE $whereSql ORDER BY $orderSql LIMIT $limit OFFSET $offset",
            $args,
        );

        Response::ok(Util::paginate(array_map([Serialize::class, 'productListItem'], $rows), $total, $page, $limit));
    }

    /** GET /api/products/:id — detail + related products. */
    public static function show(array $params = []): void
    {
        $raw = (string) ($params['id'] ?? '');
        if (preg_match('/^[1-9][0-9]*$/', $raw) !== 1) {
            throw ApiException::badRequest('Invalid product id');
        }
        $id = (int) $raw;

        $row = Database::fetchOne(self::SELECT_BASE . ' WHERE p.id = ? AND p.is_active = 1', [$id]);
        if ($row === null) {
            throw ApiException::notFound('Product not found');
        }

        $relatedRows = Database::fetchAll(
            self::SELECT_BASE . ' WHERE p.category_id = ? AND p.id <> ? AND p.is_active = 1 ORDER BY p.created_at DESC, p.id DESC LIMIT 4',
            [$row['category_id'], $id],
        );

        Response::ok([
            'product' => Serialize::productDetail($row, self::images($id)),
            'related' => array_map([Serialize::class, 'productListItem'], $relatedRows),
        ]);
    }

    /** POST /api/products — admin create. */
    public static function store(array $params = []): void
    {
        $b = Request::json();
        $v = new Validator();

        $name = $v->str($b, 'name', 'name', true, 3, 120, 'Name must be at least 3 characters', 'Name must be at most 120 characters');
        $description = $v->str($b, 'description', 'description', true, 10, 4000, 'Description must be at least 10 characters', 'Description must be at most 4000 characters');
        $price = self::priceField($b, $v);
        $stock = $v->intVal($b, 'stock', 'stock', true, 0, null, 'Stock cannot be negative');
        $categoryId = $v->intVal($b, 'categoryId', 'categoryId', true, 1, null, 'Choose a category');
        $imageUrl = self::imageUrlField($b, $v);
        $images = self::imagesField($b, $v);
        $specs = self::specsField($b, $v);
        $featured = array_key_exists('featured', $b) ? $v->boolVal($b, 'featured', 'featured', true) : false;
        $v->throwIfErrors();

        self::assertCategory((int) $categoryId);

        $sku = 'NC-' . strtoupper(bin2hex(random_bytes(4)));
        $slug = Util::slugify((string) $name) . '-' . strtolower(substr($sku, 3));

        $imageList = [];
        if ($imageUrl !== null && $imageUrl !== '') {
            $imageList[] = $imageUrl;
        }
        foreach ($images ?? [] as $url) {
            $imageList[] = $url;
        }

        $now = Util::now();
        $productId = Database::transaction(static function () use ($name, $slug, $description, $price, $stock, $sku, $featured, $specs, $categoryId, $imageList, $now): int {
            Database::execute(
                'INSERT INTO products (name, slug, description, price, stock, sku, featured, is_active, specifications, category_id, created_at, updated_at)
                 VALUES (?,?,?,?,?,?,?,1,?,?,?,?)',
                [
                    $name,
                    $slug,
                    $description,
                    number_format((float) $price, 2, '.', ''),
                    $stock,
                    $sku,
                    $featured ? 1 : 0,
                    json_encode($specs ?? [], JSON_UNESCAPED_UNICODE),
                    $categoryId,
                    $now,
                    $now,
                ],
            );
            $id = Database::lastInsertId();
            foreach ($imageList as $i => $url) {
                Database::execute(
                    'INSERT INTO product_images (url, alt, position, product_id) VALUES (?,?,?,?)',
                    [$url, $name . ' - view ' . ($i + 1), $i, $id],
                );
            }
            return $id;
        });

        $row = Database::fetchOne(self::SELECT_BASE . ' WHERE p.id = ?', [$productId]);
        Response::created(['product' => Serialize::productDetail($row, self::images($productId))]);
    }

    /** PATCH /api/products/:id — admin update (also archive/restore via isActive). */
    public static function update(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $b = Request::json();

        $name = null;
        if (array_key_exists('name', $b)) {
            $name = $v->str($b, 'name', 'name', true, 3, 120, 'Name must be at least 3 characters', 'Name must be at most 120 characters');
        }
        $description = null;
        if (array_key_exists('description', $b)) {
            $description = $v->str($b, 'description', 'description', true, 10, 4000, 'Description must be at least 10 characters', 'Description must be at most 4000 characters');
        }
        $hasPrice = array_key_exists('price', $b);
        $price = $hasPrice ? self::priceField($b, $v) : null;
        $stock = null;
        if (array_key_exists('stock', $b)) {
            $stock = $v->intVal($b, 'stock', 'stock', true, 0, null, 'Stock cannot be negative');
        }
        $categoryId = null;
        if (array_key_exists('categoryId', $b)) {
            $categoryId = $v->intVal($b, 'categoryId', 'categoryId', true, 1, null, 'Choose a category');
        }
        $hasImageUrl = array_key_exists('imageUrl', $b);
        $imageUrl = $hasImageUrl ? self::imageUrlField($b, $v) : null;
        $hasImages = array_key_exists('images', $b);
        $images = $hasImages ? self::imagesField($b, $v) : null;
        $hasSpecs = array_key_exists('specifications', $b);
        $specs = $hasSpecs ? self::specsField($b, $v) : null;
        $featured = null;
        if (array_key_exists('featured', $b)) {
            $featured = $v->boolVal($b, 'featured', 'featured', true);
        }
        $isActive = null;
        if (array_key_exists('isActive', $b)) {
            $isActive = $v->boolVal($b, 'isActive', 'isActive', true);
        }
        $v->throwIfErrors();

        $existing = $id !== null ? Database::fetchOne('SELECT * FROM products WHERE id = ?', [$id]) : null;
        if ($existing === null) {
            throw ApiException::notFound('Product not found');
        }
        if ($categoryId !== null) {
            self::assertCategory($categoryId);
        }

        // Mirrors the original API: imageUrl present → [imageUrl, ...images]; else images alone replaces the gallery.
        $imageList = null;
        if ($hasImageUrl) {
            $imageList = array_merge([(string) ($imageUrl ?? '')], $images ?? []);
        } elseif ($hasImages) {
            $imageList = $images;
        }

        $sets = [];
        $args = [];
        if ($name !== null) {
            $sets[] = 'name = ?';
            $args[] = $name;
        }
        if ($description !== null) {
            $sets[] = 'description = ?';
            $args[] = $description;
        }
        if ($hasPrice) {
            $sets[] = 'price = ?';
            $args[] = number_format((float) $price, 2, '.', '');
        }
        if ($stock !== null) {
            $sets[] = 'stock = ?';
            $args[] = $stock;
        }
        if ($categoryId !== null) {
            $sets[] = 'category_id = ?';
            $args[] = $categoryId;
        }
        if ($featured !== null) {
            $sets[] = 'featured = ?';
            $args[] = $featured ? 1 : 0;
        }
        if ($isActive !== null) {
            $sets[] = 'is_active = ?';
            $args[] = $isActive ? 1 : 0;
        }
        if ($hasSpecs) {
            $sets[] = 'specifications = ?';
            $args[] = json_encode($specs ?? [], JSON_UNESCAPED_UNICODE);
        }

        Database::transaction(static function () use ($id, $sets, $args, $imageList, $name, $existing): void {
            if ($imageList !== null) {
                Database::execute('DELETE FROM product_images WHERE product_id = ?', [$id]);
                $altName = $name ?? $existing['name'];
                foreach ($imageList as $i => $url) {
                    Database::execute(
                        'INSERT INTO product_images (url, alt, position, product_id) VALUES (?,?,?,?)',
                        [$url, $altName . ' - view ' . ($i + 1), $i, $id],
                    );
                }
            }
            $allSets = array_merge($sets, ['updated_at = ?']);
            $allArgs = array_merge($args, [Util::now(), $id]);
            Database::execute('UPDATE products SET ' . implode(', ', $allSets) . ' WHERE id = ?', $allArgs);
        });

        $row = Database::fetchOne(self::SELECT_BASE . ' WHERE p.id = ?', [$id]);
        Response::ok(['product' => Serialize::productDetail($row, self::images((int) $id))]);
    }

    /** DELETE /api/products/:id — admin archive (isActive=false, never a hard delete). */
    public static function destroy(array $params = []): void
    {
        $v = new Validator();
        $id = $v->idParam((string) ($params['id'] ?? ''));
        $v->throwIfErrors();

        $existing = $id !== null ? Database::fetchOne('SELECT id FROM products WHERE id = ?', [$id]) : null;
        if ($existing === null) {
            throw ApiException::notFound('Product not found');
        }

        Database::execute('UPDATE products SET is_active = 0, featured = 0, updated_at = ? WHERE id = ?', [Util::now(), $id]);
        $row = Database::fetchOne(self::SELECT_BASE . ' WHERE p.id = ?', [$id]);
        Response::ok(['product' => Serialize::productDetail($row, self::images((int) $id))]);
    }

    /** GET /api/admin/products — includes archived products on request. */
    public static function adminIndex(array $params = []): void
    {
        $q = $_GET;
        $v = new Validator();
        $page = array_key_exists('page', $q) ? $v->queryNum($q, 'page', 'page', true, 1) : 1;
        $limit = array_key_exists('limit', $q) ? $v->queryNum($q, 'limit', 'limit', true, 1, 48) : 10;
        $search = $v->queryString($q, 'search', 'search', false, 1, 100);
        $category = $v->queryString($q, 'category', 'category', false, 0, 60);
        $includeArchived = false;
        if (array_key_exists('includeArchived', $q)) {
            if ($q['includeArchived'] === 'true') {
                $includeArchived = true;
            } elseif ($q['includeArchived'] === 'false') {
                $includeArchived = false;
            } else {
                $v->err('includeArchived', 'Invalid option');
            }
        }
        $v->throwIfErrors();
        $page = (int) ($page ?? 1);
        $limit = (int) ($limit ?? 10);

        $where = [];
        $args = [];
        if (!$includeArchived) {
            $where[] = 'p.is_active = 1';
        }
        if ($category !== null && $category !== '') {
            $where[] = 'c.slug = ?';
            $args[] = $category;
        }
        if ($search !== null && $search !== '') {
            $like = '%' . Util::like($search) . '%';
            $where[] = '(p.name LIKE ? OR p.sku LIKE ?)';
            $args[] = $like;
            $args[] = $like;
        }
        $whereSql = $where === [] ? '1 = 1' : implode(' AND ', $where);

        $total = (int) Database::fetchValue(
            "SELECT COUNT(*) FROM products p JOIN categories c ON c.id = p.category_id WHERE $whereSql",
            $args,
        );
        $offset = ($page - 1) * $limit;
        $rows = Database::fetchAll(
            self::SELECT_BASE . " WHERE $whereSql ORDER BY p.created_at DESC, p.id DESC LIMIT $limit OFFSET $offset",
            $args,
        );
        Response::ok(Util::paginate(array_map([Serialize::class, 'productListItem'], $rows), $total, $page, $limit));
    }

    /**
     * @return list<array<string,mixed>>
     */
    private static function images(int $productId): array
    {
        return Database::fetchAll(
            'SELECT id, url, alt FROM product_images WHERE product_id = ? ORDER BY position ASC, id ASC',
            [$productId],
        );
    }

    /**
     * @param array<string,mixed> $b
     */
    private static function priceField(array $b, Validator $v): ?float
    {
        if (!array_key_exists('price', $b) || $b['price'] === null) {
            $v->err('price', 'Price is required');
            return null;
        }
        $raw = $b['price'];
        if (!is_int($raw) && !is_float($raw)) {
            $v->err('price', 'Price must be a number');
            return null;
        }
        $price = (float) $raw;
        if (!is_finite($price)) {
            $v->err('price', 'Price must be a number');
            return null;
        }
        if ($price < 0) {
            $v->err('price', 'Price cannot be negative');
            return null;
        }
        if (preg_match('/^\d{1,8}(\.\d{1,2})?$/', (string) $price) !== 1) {
            $v->err('price', 'Price may have at most 2 decimal places');
            return null;
        }
        return $price;
    }

    /**
     * @param array<string,mixed> $b
     */
    private static function imageUrlField(array $b, Validator $v): ?string
    {
        if (!array_key_exists('imageUrl', $b) || $b['imageUrl'] === null) {
            return null;
        }
        if (!is_string($b['imageUrl'])) {
            $v->err('imageUrl', 'Must be text');
            return null;
        }
        $val = trim($b['imageUrl']);
        if (mb_strlen($val) > 500) {
            $v->err('imageUrl', 'Image URL must be at most 500 characters');
            return null;
        }
        return $val;
    }

    /**
     * @param array<string,mixed> $b
     * @return list<string>|null
     */
    private static function imagesField(array $b, Validator $v): ?array
    {
        if (!array_key_exists('images', $b) || $b['images'] === null) {
            return null;
        }
        $raw = $b['images'];
        if (!is_array($raw) || !array_is_list($raw)) {
            $v->err('images', 'Must be a list of image URLs');
            return null;
        }
        if (count($raw) > 8) {
            $v->err('images', 'At most 8 images are allowed');
            return null;
        }
        $out = [];
        foreach ($raw as $i => $url) {
            if (!is_string($url)) {
                $v->err("images.{$i}", 'Must be text');
                continue;
            }
            $trimmed = trim($url);
            $len = mb_strlen($trimmed);
            if ($len < 1 || $len > 500) {
                $v->err("images.{$i}", 'Image URL must be between 1 and 500 characters');
                continue;
            }
            $out[] = $trimmed;
        }
        return $out;
    }

    /**
     * @param array<string,mixed> $b
     * @return list<array{label:string,value:string}>|null
     */
    private static function specsField(array $b, Validator $v): ?array
    {
        if (!array_key_exists('specifications', $b) || $b['specifications'] === null) {
            return null;
        }
        $raw = $b['specifications'];
        if (!is_array($raw) || !array_is_list($raw)) {
            $v->err('specifications', 'Must be a list of specifications');
            return null;
        }
        if (count($raw) > 20) {
            $v->err('specifications', 'At most 20 specifications are allowed');
            return null;
        }
        $out = [];
        foreach ($raw as $i => $spec) {
            if (!is_array($spec)) {
                $v->err("specifications.{$i}", 'Each specification needs a label and a value');
                continue;
            }
            $label = $spec['label'] ?? null;
            $value = $spec['value'] ?? null;
            if (!is_string($label) || trim($label) === '' || mb_strlen(trim($label)) > 60) {
                $v->err("specifications.{$i}.label", 'Label must be between 1 and 60 characters');
                continue;
            }
            if (!is_string($value) || trim($value) === '' || mb_strlen(trim($value)) > 300) {
                $v->err("specifications.{$i}.value", 'Value must be between 1 and 300 characters');
                continue;
            }
            $out[] = ['label' => trim($label), 'value' => trim($value)];
        }
        return $out;
    }

    private static function assertCategory(int $categoryId): void
    {
        $category = Database::fetchOne('SELECT id, is_active FROM categories WHERE id = ?', [$categoryId]);
        if ($category === null || !(int) $category['is_active']) {
            throw ApiException::badRequest('The selected category does not exist', [
                ['path' => 'categoryId', 'message' => 'Choose an existing category'],
            ]);
        }
    }
}
