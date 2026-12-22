import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { created, ok } from "../lib/response";
import { categoryDto } from "../lib/serialize";
import { authenticate, requireAdmin, requireCsrf } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";

const router = Router();

const idParam = z.object({ id: z.coerce.number().int().positive() });

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

const createSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug may contain lowercase letters, numbers and hyphens")
    .max(60)
    .optional(),
  imageUrl: z.string().trim().max(500).optional(),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug may contain lowercase letters, numbers and hyphens")
      .max(60)
      .optional(),
    imageUrl: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

/** GET /api/categories — public, active categories with active product counts. */
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: { products: { where: { isActive: true }, select: { id: true } } },
    });
    ok(res, {
      items: categories.map((c) => categoryDto({ ...c, _count: { products: c.products.length } })),
    });
  }),
);

/** POST /api/categories — admin. */
router.post(
  "/",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createSchema>;
    const slug = body.slug ?? slugify(body.name);

    const clash = await prisma.category.findFirst({
      where: { OR: [{ slug }, { name: body.name }] },
    });
    if (clash) {
      throw ApiError.conflict(
        clash.slug === slug ? "A category with that slug already exists" : "That category already exists",
      );
    }

    const category = await prisma.category.create({
      data: { name: body.name, slug, imageUrl: body.imageUrl ?? null },
    });
    created(res, { category: categoryDto(category) });
  }),
);

/** PATCH /api/categories/:id — admin. */
router.patch(
  "/:id",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateParams(idParam),
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as z.infer<typeof updateSchema>;

    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Category not found");

    if (body.slug || body.name) {
      const clash = await prisma.category.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(body.slug ? [{ slug: body.slug }] : []),
            ...(body.name ? [{ name: body.name }] : []),
          ],
        },
      });
      if (clash) throw ApiError.conflict("Another category already uses that name or slug");
    }

    const category = await prisma.category.update({ where: { id }, data: body });
    ok(res, { category: categoryDto(category) });
  }),
);

/** DELETE /api/categories/:id — admin. 409 while active products reference it. */
router.delete(
  "/:id",
  authenticate,
  requireAdmin,
  requireCsrf,
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };

    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) throw ApiError.notFound("Category not found");

    const activeCount = await prisma.product.count({
      where: { categoryId: id, isActive: true },
    });
    if (activeCount > 0) {
      throw ApiError.conflict(
        `Cannot delete: ${activeCount} active product${activeCount > 1 ? "s" : ""} use this category`,
      );
    }

    const totalCount = await prisma.product.count({ where: { categoryId: id } });
    if (totalCount > 0) {
      // Archived products still reference the row → soft delete.
      const category = await prisma.category.update({
        where: { id },
        data: { isActive: false },
      });
      ok(res, { category: categoryDto(category) });
      return;
    }

    const deleted = await prisma.category.delete({ where: { id } });
    ok(res, { category: categoryDto(deleted) });
  }),
);

export default router;
