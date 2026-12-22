import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { paginate } from "../lib/pagination";
import { toNumber } from "../lib/money";
import { ok } from "../lib/response";
import { orderDto, orderSummaryDto, productListItem, publicUser } from "../lib/serialize";
import { authenticate, requireAdmin, requireCsrf } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";

const router = Router();

// Admin-only: authentication + role guard + CSRF on state-changing requests.
router.use(authenticate, requireAdmin, requireCsrf);

const idParam = z.object({ id: z.coerce.number().int().positive() });

const ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

/** Allowed status transitions (terminal states have none). */
const TRANSITIONS: Record<(typeof ORDER_STATUSES)[number], Array<(typeof ORDER_STATUSES)[number]>> =
  {
    PLACED: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["PROCESSING", "CANCELLED"],
    PROCESSING: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED", "CANCELLED"],
    DELIVERED: [],
    CANCELLED: [],
  };

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(10),
});

const orderListQuery = pageQuery.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

const userListQuery = pageQuery.extend({
  search: z.string().trim().min(1).max(100).optional(),
});

const productListQuery = pageQuery.extend({
  search: z.string().trim().min(1).max(100).optional(),
  category: z.string().trim().max(60).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? false : v === "true")),
});

const statusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES, { message: "Invalid order status" }),
  note: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.string().trim().max(500).optional(),
  ),
});

/** GET /api/admin/dashboard — every number computed from the database. */
router.get(
  "/dashboard",
  asyncHandler(async (_req, res) => {
    const [products, customers, orders, pendingOrders, deliveredOrders, revenueAgg, recentOrders, lowStock] =
      await Promise.all([
        prisma.product.count({ where: { isActive: true } }),
        prisma.user.count({ where: { role: "USER" } }),
        prisma.order.count(),
        prisma.order.count({ where: { status: { notIn: ["DELIVERED", "CANCELLED"] } } }),
        prisma.order.count({ where: { status: "DELIVERED" } }),
        prisma.order.aggregate({
          where: { status: "DELIVERED" },
          _sum: { total: true },
        }),
        prisma.order.findMany({
          orderBy: { createdAt: "desc" },
          take: 6,
          include: {
            user: { select: { name: true, email: true } },
            items: { select: { quantity: true, imageUrl: true } },
          },
        }),
        prisma.product.findMany({
          where: { isActive: true, stock: { lte: 10 } },
          orderBy: { stock: "asc" },
          take: 8,
          select: {
            id: true,
            name: true,
            stock: true,
            images: { orderBy: { position: "asc" }, take: 1, select: { url: true } },
          },
        }),
      ]);

    ok(res, {
      totals: {
        products,
        customers,
        orders,
        pendingOrders,
        deliveredOrders,
        revenue: toNumber(revenueAgg._sum.total ?? 0),
      },
      recentOrders: recentOrders.map((o) => ({
        ...orderSummaryDto(o),
        customer: { name: o.user.name, email: o.user.email },
      })),
      lowStock: lowStock.map((p) => ({
        id: p.id,
        name: p.name,
        stock: p.stock,
        imageUrl: p.images[0]?.url ?? null,
      })),
    });
  }),
);

/** GET /api/admin/orders — paginated, filterable, searchable. */
router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const parsed = orderListQuery.safeParse(req.query);
    if (!parsed.success) {
      throw ApiError.badRequest(
        "Validation failed",
        parsed.error.issues.map((i) => ({
          path: i.path.map(String).join("."),
          message: i.message,
        })),
      );
    }
    const { page, limit, status, search } = parsed.data;

    const where = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { reference: { contains: search, mode: "insensitive" as const } },
              { user: { name: { contains: search, mode: "insensitive" as const } } },
              { user: { email: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await prisma.$transaction([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: { select: { quantity: true, imageUrl: true } },
        },
      }),
    ]);

    ok(
      res,
      paginate(
        rows.map((o) => ({
          ...orderSummaryDto(o),
          customer: { id: o.user.id, name: o.user.name, email: o.user.email },
        })),
        total,
        page,
        limit,
      ),
    );
  }),
);

/** PATCH /api/admin/orders/:id/status — validated state machine + stock restore on cancel. */
router.patch(
  "/orders/:id/status",
  validateParams(idParam),
  validateBody(statusUpdateSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const { status, note } = req.body as z.infer<typeof statusUpdateSchema>;

    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) throw ApiError.notFound("Order not found");

    const allowed = TRANSITIONS[order.status];
    if (!allowed.includes(status)) {
      throw ApiError.conflict(
        order.status === status
          ? `Order is already ${status.toLowerCase()}`
          : `Cannot change status from ${order.status} to ${status}`,
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const flipped = await tx.order.updateMany({
        where: { id, status: order.status },
        data: {
          status,
          // Cash collected on delivery → mark paid.
          ...(status === "DELIVERED" ? { paymentStatus: "PAID" as const } : {}),
          updatedAt: new Date(),
        },
      });
      if (flipped.count === 0) {
        throw ApiError.conflict("Order was updated by someone else — please refresh");
      }

      if (status === "CANCELLED") {
        const items = await tx.orderItem.findMany({ where: { orderId: id } });
        for (const item of items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      await tx.orderStatusHistory.create({
        data: { orderId: id, status, note: note ?? null },
      });

      return tx.order.findUniqueOrThrow({
        where: { id },
        include: { items: true, shippingAddress: true, statusHistory: true },
      });
    });

    ok(res, { order: orderDto(updated) });
  }),
);

/** GET /api/admin/orders/:id — full order detail (incl. other users'). */
router.get(
  "/orders/:id",
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        shippingAddress: true,
        statusHistory: true,
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
    });
    if (!order) throw ApiError.notFound("Order not found");
    ok(res, { order: { ...orderDto(order), customer: order.user } });
  }),
);

/** GET /api/admin/users — customers with order counts and lifetime spend. */
router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const parsed = userListQuery.safeParse(req.query);
    if (!parsed.success) {
      throw ApiError.badRequest(
        "Validation failed",
        parsed.error.issues.map((i) => ({
          path: i.path.map(String).join("."),
          message: i.message,
        })),
      );
    }
    const { page, limit, search } = parsed.data;

    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [total, rows] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const stats = await prisma.order.groupBy({
      by: ["userId"],
      where: { userId: { in: rows.map((u) => u.id) } },
      _count: { _all: true },
      _sum: { total: true },
    });
    const statByUser = new Map(stats.map((s) => [s.userId, s]));

    ok(
      res,
      paginate(
        rows.map((u) => {
          const s = statByUser.get(u.id);
          return {
            ...publicUser(u),
            orderCount: s?._count._all ?? 0,
            totalSpent: toNumber(s?._sum.total ?? 0),
          };
        }),
        total,
        page,
        limit,
      ),
    );
  }),
);

/** GET /api/admin/users/:id — customer detail + their orders. */
router.get(
  "/users/:id",
  validateParams(idParam),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiError.notFound("Customer not found");

    const orders = await prisma.order.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      include: { items: { select: { quantity: true, imageUrl: true } } },
    });

    const totalSpent = orders
      .filter((o) => o.status !== "CANCELLED")
      .reduce((sum, o) => sum + toNumber(o.total), 0);

    ok(res, {
      user: publicUser(user),
      orders: orders.map(orderSummaryDto),
      stats: { orderCount: orders.length, totalSpent: round2Safe(totalSpent) },
    });
  }),
);

/** GET /api/admin/products — includes archived products. */
router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const parsed = productListQuery.safeParse(req.query);
    if (!parsed.success) {
      throw ApiError.badRequest(
        "Validation failed",
        parsed.error.issues.map((i) => ({
          path: i.path.map(String).join("."),
          message: i.message,
        })),
      );
    }
    const { page, limit, search, category, includeArchived } = parsed.data;

    const where = {
      ...(includeArchived ? {} : { isActive: true }),
      ...(category ? { category: { slug: category } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { sku: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, rows] = await prisma.$transaction([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy: { createdAt: "desc" },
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

function round2Safe(value: number): number {
  return Math.round(value * 100) / 100;
}

export default router;
