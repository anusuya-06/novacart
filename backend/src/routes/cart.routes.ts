import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { cartDto, type CartDto } from "../lib/serialize";
import { created, noContent, ok } from "../lib/response";
import { authenticate, requireCsrf } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";

const router = Router();

// Every cart route: must be signed in, and cookie-auth needs the CSRF header.
router.use(authenticate, requireCsrf);

const idParam = z.object({ id: z.coerce.number().int().positive() });

const addSchema = z.object({
  productId: z.number().int().positive("Choose a product"),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(99).default(1),
});

const updateSchema = z.object({
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(99),
});

const cartInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      product: {
        include: { images: { orderBy: { position: "asc" as const }, take: 1 } },
      },
    },
  },
};

async function getOrCreateCart(userId: number) {
  const existing = await prisma.cart.findUnique({
    where: { userId },
    include: cartInclude,
  });
  if (existing) return existing;
  return prisma.cart.create({ data: { userId }, include: cartInclude });
}

/** GET /api/cart */
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const cart = await getOrCreateCart(req.auth!.userId);
    ok(res, { cart: cartDto(cart) });
  }),
);

/** POST /api/cart/items — add to cart (stock-limited). */
router.post(
  "/items",
  validateBody(addSchema),
  asyncHandler(async (req, res) => {
    const { productId, quantity } = req.body as z.infer<typeof addSchema>;

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { images: { orderBy: { position: "asc" }, take: 1 } },
    });
    if (!product || !product.isActive) throw ApiError.notFound("Product not found");
    if (product.stock <= 0) throw ApiError.conflict(`"${product.name}" is out of stock`);

    const cart = await getOrCreateCart(req.auth!.userId);
    const existing = cart.items.find((i) => i.productId === productId);
    const newQuantity = (existing?.quantity ?? 0) + quantity;

    if (newQuantity > product.stock) {
      throw ApiError.conflict(
        product.stock < 1
          ? "Out of stock"
          : `Only ${product.stock} left in stock for "${product.name}"`,
      );
    }

    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: newQuantity },
      });
    } else {
      await prisma.cartItem.create({
        data: { cartId: cart.id, productId, quantity },
      });
    }

    const fresh = await getOrCreateCart(req.auth!.userId);
    created(res, { cart: cartDto(fresh) });
  }),
);

/** PATCH /api/cart/items/:id — change quantity (1..stock). */
router.patch(
  "/items/:id",
  validateParams(idParam),
  validateBody(updateSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const { quantity } = req.body as z.infer<typeof updateSchema>;

    const cart = await getOrCreateCart(req.auth!.userId);
    const item = cart.items.find((i) => i.id === id);
    if (!item) throw ApiError.notFound("Cart item not found");

    if (quantity > item.product.stock) {
      throw ApiError.conflict(
        item.product.stock < 1
          ? `"${item.product.name}" is out of stock`
          : `Only ${item.product.stock} left in stock for "${item.product.name}"`,
      );
    }

    await prisma.cartItem.update({ where: { id }, data: { quantity } });
    const fresh = await getOrCreateCart(req.auth!.userId);
    ok(res, { cart: cartDto(fresh) });
  }),
);

/** DELETE /api/cart/items/:id */
router.delete(
  "/items/:id",
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };

    const cart = await getOrCreateCart(req.auth!.userId);
    const item = cart.items.find((i) => i.id === id);
    if (!item) throw ApiError.notFound("Cart item not found");

    await prisma.cartItem.delete({ where: { id } });
    noContent(res);
  }),
);

export type { CartDto };
export default router;
