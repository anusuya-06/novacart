# NovaCart API — PHP 8.3 CLI container serving the front controller through
# PHP's built-in HTTP server (with multiple workers). For high-traffic
# production, put the same code behind nginx + php-fpm or Apache + mod_rewrite.
FROM php:8.3-cli-alpine

RUN apk add --no-cache oniguruma-dev \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql mbstring

WORKDIR /app

COPY . .

# Run as an unprivileged user.
RUN addgroup -S novacart && adduser -S novacart -G novacart && chown -R novacart:novacart /app
USER novacart

ENV APP_ENV=production \
    PHP_CLI_SERVER_WORKERS=4

EXPOSE 4000

# Apply the schema and idempotent seed on boot, then serve the API.
# (migrate.php creates the database when the DB user is allowed to; hosted
# MySQL usually provides a pre-created database instead.)
CMD ["sh", "-c", "php database/migrate.php && php database/seed.php && exec php -S 0.0.0.0:${PORT:-4000} -t public public/router.php"]
