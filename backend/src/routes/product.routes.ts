import { randomBytes } from "crypto";
import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { paginate, paginateParams } from "../lib/pagination";
import { created, ok } from "../lib/response";
import { productDetail, productListItem } from "../lib/serialize";
import { authenticate, requireAdmin, requireCsrf } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";

const router = Router();

const idParam = z.object({ id: z.coerce.number().int().positive() });

const listQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  category: z.string().trim().max(60).optional(),
  minPrice: z.coerce.number().min(0, "Minimum price cannot be negative").optional(),
  maxPrice: z.coerce.number().min(0, "Maximum price cannot be negative").optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  featured: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});

const priceSchema = z
  .number()
  .min(0, "Price cannot be negative")
  .refine((v) => /^\d{1,8}(\.\d{1,2})?$/.test(String(v)), {
    message: "Price may have at most 2 decimal places",
  });

const productBodySchema = z.object({
  name: z.string().trim().min(3, "Name must be at least 3 characters").max(120),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(4000),
  price: priceSchema,
  stock: z.number().int().min(0, "Stock cannot be negative"),
  categoryId: z.number().int().positive("Choose a category"),
  imageUrl: z.string().trim().max(500).optional(),
  images: z.array(z.string().trim().min(1).max(500)).max(8).optional(),
  specifications: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(60),
        value: z.string().trim().min(1).max(300),
      }),
    )
    .max(20)
    .optional(),
  featured: z.boolean().optional(),
});

const productPatchSchema = productBodySchema.partial().extend({
  isActive: z.boolean().optional(),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

async function assertCategory(categoryId: number): Promise<void> {
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category || !category.isActive) {
    throw ApiError.badRequest("The selected category does not exist", [
      { path: "categoryId", message: "Choose an existing category" },
    ]);
  }
}

/** GET /api/products — public catalog: search, filter, sort, pagination. */
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw ApiError.badRequest(
        "Validation failed",
        parsed.error.issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message })),
      );
    }
    const q = parsed.data;

    const where: Prisma.ProductWhereInput = { isActive: true };
    if (q.category) where.category = { slug: q.category };
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: "insensitive" } },
        { description: { contains: q.search, mode: "insensitive" } },
      ];
    }
    if (q.minPrice !== undefined || q.maxPrice !== undefined) {
      where.price = {
        ...(q.minPrice !== undefined ? { gte: q.minPrice } : {}),
        ...(q.maxPrice !== undefined ? { lte: q.maxPrice } : {}),
      };
    }
    if (q.featured !== undefined) where.featured = q.featured;

    const orderBy: Prisma.ProductOrderByWithRelationInput =
      q.sort === "price_asc"
        ? { price: "asc" }
        : q.sort === "price_desc"
          ? { price: "desc" }
          : { createdAt: "desc" };

    const { page, limit } = paginateParams(q.page, q.limit, 12);
    const [total, rows] = await prisma.$transaction([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: true,
          images: { orderBy: { position: "asc" }, take: 1 },
        },
      }),
    ]);

    ok(res, paginate(rows.map(productListItem), total, page, limit));
  }),
);

/** GET /api/products/:id — detail + related products. */
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      throw ApiError.badRequest("Invalid product id");
    }

    const product = await prisma.product.findFirst({
      where: { id, isActive: true },
      include: { category: true, images: { orderBy: { position: "asc" } } },
    });
    if (!product) throw ApiError.notFound("Product not found");

    const related = await prisma.product.findMany({
      where: { categoryId: product.categoryId, id: { not: product.id }, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 4,
      include: { category: true, images: { orderBy: { position: "asc" }, take: 1 } },
    });

    ok(res, {
      product: productDetail(product),
      related: related.map(productListItem),
    });
  }),
);

/** POST /api/products — admin create. */
router.post(
  "/",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateBody(productBodySchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof productBodySchema>;
    await assertCategory(body.categoryId);

    const sku = `NC-${randomBytes(4).toString("hex").toUpperCase()}`;
    const imageList = body.imageUrl
      ? [body.imageUrl, ...(body.images ?? [])]
      : (body.images ?? []);

    const product = await prisma.product.create({
      data: {
        name: body.name,
        slug: `${slugify(body.name)}-${sku.slice(3).toLowerCase()}`,
        description: body.description,
        price: body.price,
        stock: body.stock,
        sku,
        featured: body.featured ?? false,
        categoryId: body.categoryId,
        specifications: body.specifications ?? [],
        images: {
          create: imageList.map((url, i) => ({
            url,
            alt: `${body.name} - view ${i + 1}`,
            position: i,
          })),
        },
      },
      include: { category: true, images: { orderBy: { position: "asc" } } },
    });

    created(res, { product: productDetail(product) });
  }),
);

/** PATCH /api/products/:id — admin update. */
router.patch(
  "/:id",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateParams(idParam),
  validateBody(productPatchSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as z.infer<typeof productPatchSchema>;

    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Product not found");
    if (body.categoryId !== undefined) await assertCategory(body.categoryId);

    const imageList =
      body.imageUrl !== undefined
        ? [body.imageUrl, ...(body.images ?? [])]
        : body.images !== undefined
          ? body.images
          : null;

    const product = await prisma.$transaction(async (tx) => {
      if (imageList) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: imageList.map((url, i) => ({
            url,
            alt: `${body.name ?? existing.name} - view ${i + 1}`,
            position: i,
            productId: id,
          })),
        });
      }
      return tx.product.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.price !== undefined ? { price: body.price } : {}),
          ...(body.stock !== undefined ? { stock: body.stock } : {}),
          ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
          ...(body.featured !== undefined ? { featured: body.featured } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          ...(body.specifications !== undefined
            ? { specifications: body.specifications }
            : {}),
        },
        include: { category: true, images: { orderBy: { position: "asc" } } },
      });
    });

    ok(res, { product: productDetail(product) });
  }),
);

/** DELETE /api/products/:id — admin archive (isActive=false, never a hard delete). */
router.delete(
  "/:id",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };

    const existing = await prisma.product.findUnique({
      where: { id },
      include: { category: true, images: { orderBy: { position: "asc" } } },
    });
    if (!existing) throw ApiError.notFound("Product not found");

    const product = await prisma.product.update({
      where: { id },
      data: { isActive: false, featured: false },
      include: { category: true, images: { orderBy: { position: "asc" } } },
    });

    ok(res, { product: productDetail(product) });
  }),
);

export default router;
