import { randomBytes } from "crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { paginate } from "../lib/pagination";
import { round2, shippingFor } from "../lib/money";
import { created, ok } from "../lib/response";
import { orderDto, orderSummaryDto } from "../lib/serialize";
import { authenticate, requireCsrf } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";

const router = Router();

router.use(authenticate, requireCsrf);

const idParam = z.object({ id: z.coerce.number().int().positive() });

function emptyToUndefined(v: unknown): unknown {
  return v === "" || v === null ? undefined : v;
}

const addressSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(80),
  phone: z.string().trim().regex(/^\d{10}$/, "Phone must be a 10-digit number"),
  line1: z.string().trim().min(3, "Address line is required").max(200),
  line2: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  city: z.string().trim().min(2, "City is required").max(80),
  state: z.string().trim().min(2, "State is required").max(80),
  postalCode: z.string().trim().regex(/^\d{6}$/, "PIN code must be 6 digits"),
});

const checkoutSchema = z.object({
  idempotencyKey: z.string().uuid("Invalid idempotency key"),
  paymentMethod: z.enum(["COD", "DEMO"], { message: "Choose a payment method" }),
  shippingAddress: addressSchema,
  note: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(10),
  status: z
    .enum(["PLACED", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"])
    .optional(),
});

const summaryInclude = { items: { select: { quantity: true, imageUrl: true } } };

function makeReference(): string {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const rand = randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
  return `NC-${yy}${mm}${dd}-${rand}`;
}

/**
 * POST /api/orders — checkout.
 * Runs in a transaction: stock re-checked and decremented with conditional
 * updates (prevents negative stock under concurrency), prices computed from
 * the DB, snapshots taken, cart cleared, PLACED history row created.
 */
router.post(
  "/",
  validateBody(checkoutSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof checkoutSchema>;
    const userId = req.auth!.userId;

    // Idempotency: same key → same order (200, not a duplicate).
    const replay = await prisma.order.findUnique({
      where: { idempotencyKey: body.idempotencyKey },
      include: { items: true, shippingAddress: true, statusHistory: true },
    });
    if (replay) {
      if (replay.userId !== userId) throw ApiError.conflict("Invalid idempotency key");
      ok(res, { order: orderDto(replay) });
      return;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const order = await prisma.$transaction(async (tx) => {
          const cart = await tx.cart.findUnique({
            where: { userId },
            include: {
              items: {
                include: {
                  product: {
                    include: { images: { orderBy: { position: "asc" }, take: 1 } },
                  },
                },
              },
            },
          });
          if (!cart || cart.items.length === 0) {
            throw ApiError.badRequest("Your cart is empty");
          }

          // 1. Validate availability & compute totals from DB prices.
          let subtotal = 0;
          for (const item of cart.items) {
            const p = item.product;
            if (!p.isActive) throw ApiError.conflict(`"${p.name}" is no longer available`);
            if (p.stock < item.quantity) {
              throw ApiError.conflict(
                `Insufficient stock for "${p.name}" (${p.stock} available)`,
              );
            }
            subtotal += Number(p.price) * item.quantity;
          }
          subtotal = round2(subtotal);
          const shipping = shippingFor(subtotal);
          const total = round2(subtotal + shipping);

          // 2. Decrement stock with a guard (WHERE stock >= qty) — no negatives.
          for (const item of cart.items) {
            const updated = await tx.product.updateMany({
              where: { id: item.productId, stock: { gte: item.quantity } },
              data: { stock: { decrement: item.quantity } },
            });
            if (updated.count === 0) {
              throw ApiError.conflict(
                `Insufficient stock for "${item.product.name}" — please adjust your cart`,
              );
            }
          }

          // 3. Create the order with snapshots + address + initial history.
          const order = await tx.order.create({
            data: {
              reference: makeReference(),
              userId,
              status: "PLACED",
              paymentMethod: body.paymentMethod,
              paymentStatus: body.paymentMethod === "DEMO" ? "PAID" : "PENDING",
              idempotencyKey: body.idempotencyKey,
              subtotal,
              shipping,
              total,
              note: body.note ?? null,
              items: {
                create: cart.items.map((item) => ({
                  productId: item.productId,
                  name: item.product.name,
                  price: item.product.price,
                  quantity: item.quantity,
                  imageUrl: item.product.images?.[0]?.url ?? null,
                })),
              },
              shippingAddress: { create: body.shippingAddress },
              statusHistory: { create: [{ status: "PLACED", note: "Order placed" }] },
            },
            include: {
              items: true,
              shippingAddress: true,
              statusHistory: true,
            },
          });

          // 4. Clear the cart.
          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
          return order;
        });

        created(res, { order: orderDto(order) });
        return;
      } catch (err) {
        const pErr = err as { code?: string; meta?: { target?: unknown } };
        if (pErr?.code === "P2002") {
          const target = String(pErr.meta?.target ?? "");
          if (target.includes("idempotencyKey")) {
            const existing = await prisma.order.findUnique({
              where: { idempotencyKey: body.idempotencyKey },
              include: { items: true, shippingAddress: true, statusHistory: true },
            });
            if (existing) {
              ok(res, { order: orderDto(existing) });
              return;
            }
          }
          if (target.includes("reference")) continue; // rare collision → retry
        }
        throw err;
      }
    }

    throw ApiError.conflict("Could not finalize your order — please try again");
  }),
);

/** GET /api/orders/my-orders — own order history. */
router.get(
  "/my-orders",
  asyncHandler(async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw ApiError.badRequest(
        "Validation failed",
        parsed.error.issues.map((i) => ({
          path: i.path.map(String).join("."),
          message: i.message,
        })),
      );
    }
    const { page, limit, status } = parsed.data;
    const where = { userId: req.auth!.userId, ...(status ? { status } : {}) };

    const [total, rows] = await prisma.$transaction([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: summaryInclude,
      }),
    ]);

    ok(res, paginate(rows.map(orderSummaryDto), total, page, limit));
  }),
);

/** GET /api/orders/:id — own order (admins may view any). 404 hides others' orders. */
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw ApiError.badRequest("Invalid order id");

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true, shippingAddress: true, statusHistory: true },
    });
    if (!order) throw ApiError.notFound("Order not found");
    if (order.userId !== req.auth!.userId && req.auth!.role !== "ADMIN") {
      throw ApiError.notFound("Order not found");
    }

    ok(res, { order: orderDto(order) });
  }),
);

/** PATCH /api/orders/:id/cancel — owner only, while PLACED/CONFIRMED. Restores stock. */
router.patch(
  "/:id/cancel",
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const userId = req.auth!.userId;

    const order = await prisma.order.findUnique({ where: { id } });
    if (!order || order.userId !== userId) throw ApiError.notFound("Order not found");
    if (order.status !== "PLACED" && order.status !== "CONFIRMED") {
      throw ApiError.conflict(
        `This order is ${order.status.toLowerCase()} and can no longer be cancelled`,
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Guard against concurrent cancel/status changes.
      const flipped = await tx.order.updateMany({
        where: { id, status: { in: ["PLACED", "CONFIRMED"] } },
        data: { status: "CANCELLED", updatedAt: new Date() },
      });
      if (flipped.count === 0) {
        throw ApiError.conflict("This order has already been updated");
      }

      // Restore stock.
      const items = await tx.orderItem.findMany({ where: { orderId: id } });
      for (const item of items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }

      await tx.orderStatusHistory.create({
        data: { orderId: id, status: "CANCELLED", note: "Cancelled by customer" },
      });

      return tx.order.findUniqueOrThrow({
        where: { id },
        include: { items: true, shippingAddress: true, statusHistory: true },
      });
    });

    ok(res, { order: orderDto(updated) });
  }),
);

export default router;
