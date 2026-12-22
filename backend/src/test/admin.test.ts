import { describe, expect, it } from "vitest";
import { prisma } from "../config/prisma";
import { adminAgent, CSRF, demoAgent, newIdempotencyKey, pickInStockProduct, registeredAgent, testAgent, VALID_ADDRESS } from "./helpers";

describe("admin dashboard & management", () => {
  it("computes dashboard stats from real database records", async () => {
    const { agent } = await adminAgent();
    const res = await agent.get("/api/admin/dashboard");
    expect(res.status).toBe(200);

    const { totals, recentOrders, lowStock } = res.body.data;

    // Recompute everything independently and compare.
    const [products, customers, orders, pending, delivered, revenue] = await Promise.all([
      prisma.product.count({ where: { isActive: true } }),
      prisma.user.count({ where: { role: "USER" } }),
      prisma.order.count(),
      prisma.order.count({ where: { status: { notIn: ["DELIVERED", "CANCELLED"] } } }),
      prisma.order.count({ where: { status: "DELIVERED" } }),
      prisma.order.aggregate({ where: { status: "DELIVERED" }, _sum: { total: true } }),
    ]);

    expect(totals.products).toBe(products);
    expect(totals.customers).toBe(customers);
    expect(totals.orders).toBe(orders);
    expect(totals.pendingOrders).toBe(pending);
    expect(totals.deliveredOrders).toBe(delivered);
    expect(totals.revenue).toBeCloseTo(Number(revenue._sum.total ?? 0), 2);
    expect(totals.revenue).toBeGreaterThan(0); // seeded delivered order

    expect(Array.isArray(recentOrders)).toBe(true);
    expect(recentOrders.length).toBeGreaterThan(0);
    expect(recentOrders[0]).toHaveProperty("customer");

    expect(Array.isArray(lowStock)).toBe(true);
    for (const item of lowStock) expect(item.stock).toBeLessThanOrEqual(10);
  });

  it("lists and searches orders with customer info", async () => {
    const { agent } = await adminAgent();

    const list = await agent.get("/api/admin/orders?limit=20");
    expect(list.status).toBe(200);
    expect(list.body.data.items.length).toBeGreaterThan(0);
    const first = list.body.data.items[0];
    expect(first).toMatchObject({
      reference: expect.stringMatching(/^NC-/),
      customer: { name: expect.any(String), email: expect.any(String) },
      itemCount: expect.any(Number),
    });

    // Search by the exact reference narrows to that order.
    const search = await agent.get(
      `/api/admin/orders?search=${encodeURIComponent(first.reference)}`,
    );
    expect(search.body.data.items).toHaveLength(1);
    expect(search.body.data.items[0].reference).toBe(first.reference);

    // Status filter
    const filtered = await agent.get("/api/admin/orders?status=DELIVERED");
    for (const o of filtered.body.data.items) expect(o.status).toBe("DELIVERED");
  });

  it("validates status transitions and restores stock on admin cancel", async () => {
    const { agent: admin } = await adminAgent();
    const { agent: customer } = await registeredAgent();

    const product = await pickInStockProduct(customer);
    await customer
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const placed = await customer.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    const orderId = placed.body.data.order.id;

    // Illegal jump: PLACED → SHIPPED
    const illegal = await admin
      .patch(`/api/admin/orders/${orderId}/status`)
      .set(CSRF)
      .send({ status: "SHIPPED" });
    expect(illegal.status).toBe(409);

    // Legal: PLACED → CONFIRMED
    const confirmed = await admin
      .patch(`/api/admin/orders/${orderId}/status`)
      .set(CSRF)
      .send({ status: "CONFIRMED", note: "Payment verified" });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.order.status).toBe("CONFIRMED");
    const history = confirmed.body.data.order.statusHistory;
    expect(history.at(-1)).toMatchObject({ status: "CONFIRMED", note: "Payment verified" });

    // Terminal state: DELIVERED cannot move anywhere.
    const terminal = await prisma.order.update({
      where: { id: orderId },
      data: { status: "DELIVERED" },
    });
    expect(terminal.status).toBe("DELIVERED");
    const fromDelivered = await admin
      .patch(`/api/admin/orders/${orderId}/status`)
      .set(CSRF)
      .send({ status: "SHIPPED" });
    expect(fromDelivered.status).toBe(409);

    // Admin cancel on a fresh order restores stock.
    const stockBeforeCancel = (await testAgent().get(`/api/products/${product.id}`)).body.data
      .product.stock;
    await customer
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    const second = await customer.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    const secondId = second.body.data.order.id;
    const cancelled = await admin
      .patch(`/api/admin/orders/${secondId}/status`)
      .set(CSRF)
      .send({ status: "CANCELLED", note: "Out of stock at warehouse" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.order.status).toBe("CANCELLED");

    const stockAfter = (await testAgent().get(`/api/products/${product.id}`)).body.data.product
      .stock;
    expect(stockAfter).toBe(stockBeforeCancel); // restored after cancel
  });

  it("lists customers with order counts and lifetime spend", async () => {
    const { agent } = await adminAgent();

    const list = await agent.get("/api/admin/users?limit=20");
    expect(list.status).toBe(200);
    expect(list.body.data.items.length).toBeGreaterThan(0);
    const demo = list.body.data.items.find(
      (u: { email: string }) => u.email === "demo@novacart.dev",
    );
    expect(demo).toBeTruthy();
    expect(demo.orderCount).toBeGreaterThanOrEqual(3); // seeded sample orders
    expect(demo.totalSpent).toBeGreaterThan(0);
    expect(demo.passwordHash).toBeUndefined();

    const search = await agent.get("/api/admin/users?search=demo@novacart.dev");
    expect(search.body.data.items).toHaveLength(1);

    const detail = await agent.get(`/api/admin/users/${demo.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.user.email).toBe("demo@novacart.dev");
    expect(detail.body.data.orders.length).toBe(demo.orderCount);
    expect(detail.body.data.stats.totalSpent).toBeGreaterThan(0);

    const missing = await agent.get("/api/admin/users/99999999");
    expect(missing.status).toBe(404);
  });

  it("exposes admin-only endpoints to admins and blocks everyone else", async () => {
    const { agent: admin } = await adminAgent();
    const { agent: customer } = await registeredAgent();
    const { agent: demo } = await demoAgent();

    expect((await admin.get("/api/admin/orders")).status).toBe(200);
    expect((await customer.get("/api/admin/orders")).status).toBe(403);
    expect((await demo.get("/api/admin/users")).status).toBe(403);
    expect((await testAgent().get("/api/admin/products")).status).toBe(401);

    // Even direct PATCH attempts by non-admins are blocked.
    const patch = await customer
      .patch("/api/admin/orders/1/status")
      .set(CSRF)
      .send({ status: "CANCELLED" });
    expect(patch.status).toBe(403);
  });

  it("paginates admin product lists and filters archived products", async () => {
    const { agent: admin } = await adminAgent();

    const active = await admin.get("/api/admin/products?limit=5");
    expect(active.status).toBe(200);
    expect(active.body.data.items.length).toBeLessThanOrEqual(5);
    for (const p of active.body.data.items) expect(p.isActive).toBe(true);

    const withArchived = await admin.get(
      "/api/admin/products?includeArchived=true&limit=48",
    );
    expect(withArchived.body.data.total).toBeGreaterThanOrEqual(active.body.data.total);
  });
});
