import { describe, expect, it } from "vitest";
import { prisma } from "../config/prisma";
import {
  adminAgent,
  CSRF,
  newIdempotencyKey,
  pickInStockProduct,
  registeredAgent,
  testAgent,
  VALID_ADDRESS,
} from "./helpers";

describe("orders & checkout", () => {
  it("checks out with server-computed pricing, stock decrement and history", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);

    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    const cartBefore = (await agent.get("/api/cart")).body.data.cart;
    const stockBefore = (await agent.get(`/api/products/${product.id}`)).body.data.product.stock;

    const res = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
      note: "Please leave at the front desk",
    });

    expect(res.status).toBe(201);
    const order = res.body.data.order;

    expect(order.reference).toMatch(/^NC-\d{6}-[0-9A-F]{6}$/);
    expect(order.status).toBe("PLACED");
    expect(order.paymentMethod).toBe("COD");
    expect(order.paymentStatus).toBe("PENDING");
    expect(order.subtotal).toBeCloseTo(cartBefore.subtotal, 2);
    expect(order.shipping).toBe(cartBefore.shipping);
    expect(order.total).toBeCloseTo(cartBefore.total, 2);
    expect(order.items).toHaveLength(1);
    expect(order.items[0].quantity).toBe(2);
    expect(order.items[0].lineTotal).toBeCloseTo(order.subtotal, 2);
    expect(order.shippingAddress).toMatchObject({
      fullName: VALID_ADDRESS.fullName,
      city: VALID_ADDRESS.city,
      postalCode: VALID_ADDRESS.postalCode,
    });
    expect(order.statusHistory[0]).toMatchObject({ status: "PLACED" });
    expect(order.note).toBe("Please leave at the front desk");

    // Stock was decremented server-side.
    const stockAfter = (await agent.get(`/api/products/${product.id}`)).body.data.product.stock;
    expect(stockAfter).toBe(stockBefore - 2);

    // Cart is empty after checkout.
    const cartAfter = (await agent.get("/api/cart")).body.data.cart;
    expect(cartAfter.items).toHaveLength(0);
    expect(cartAfter.subtotal).toBe(0);
  });

  it("marks simulated (DEMO) payments as paid — no real payment data is ever collected", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);
    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const res = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "DEMO",
      shippingAddress: VALID_ADDRESS,
    });

    expect(res.status).toBe(201);
    expect(res.body.data.order.paymentMethod).toBe("DEMO");
    expect(res.body.data.order.paymentStatus).toBe("PAID");
    // No card fields anywhere in the order payload.
    expect(JSON.stringify(res.body.data.order)).not.toMatch(/card|cvv|expiry/i);
  });

  it("is idempotent: the same key never creates a duplicate order", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);
    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const key = newIdempotencyKey();
    const payload = {
      idempotencyKey: key,
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    };

    const first = await agent.post("/api/orders").set(CSRF).send(payload);
    expect(first.status).toBe(201);

    // Cart is now empty, but a replay must still return the original order.
    const replay = await agent.post("/api/orders").set(CSRF).send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.order.reference).toBe(first.body.data.order.reference);

    const mine = await agent.get("/api/orders/my-orders");
    expect(mine.body.data.total).toBe(1);
  });

  it("validates checkout payloads", async () => {
    const { agent } = await registeredAgent();

    // Empty cart → 400
    const empty = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toMatch(/cart is empty/i);

    // Invalid address → 400 with field details
    const product = await pickInStockProduct(agent);
    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const badAddress = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: { ...VALID_ADDRESS, postalCode: "12" },
    });
    expect(badAddress.status).toBe(400);
    const paths = badAddress.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toContain("shippingAddress.postalCode");

    // Unknown payment method → 400
    const badMethod = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "PAYPAL",
      shippingAddress: VALID_ADDRESS,
    });
    expect(badMethod.status).toBe(400);
  });

  it("prevents stock from going negative when two orders race for the last units", async () => {
    const { agent: alice } = await registeredAgent();
    const { agent: bob } = await registeredAgent();

    // Create a dedicated low-stock product as admin.
    const { agent: admin } = await adminAgent();
    const categories = await testAgent().get("/api/categories");
    const categoryId = categories.body.data.items[0].id;
    const created = await admin.post("/api/products").set(CSRF).send({
      name: "Limited Edition Test Widget",
      description: "A deliberately scarce product used to verify stock safety.",
      price: 499,
      stock: 1,
      categoryId,
    });
    expect(created.status).toBe(201);
    const scarceId = created.body.data.product.id;

    await alice
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: scarceId, quantity: 1 })
      .expect(201);
    // Bob grabs the last unit too — while stock still allows it.
    await bob
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: scarceId, quantity: 1 })
      .expect(201);

    const first = await alice.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    expect(first.status).toBe(201);

    // Bob's checkout must fail — the stock was already taken.
    const second = await bob.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    expect(second.status).toBe(409);

    // Stock never went negative.
    const product = await prisma.product.findUnique({ where: { id: scarceId } });
    expect(product?.stock).toBe(0);
  });

  it("lists own orders and hides other users' orders", async () => {
    const { agent: alice, user: aliceUser } = await registeredAgent();
    const { agent: bob } = await registeredAgent();

    const product = await pickInStockProduct(alice);
    await alice
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    const placed = await alice.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    const orderId = placed.body.data.order.id;

    const mine = await alice.get("/api/orders/my-orders");
    expect(mine.status).toBe(200);
    expect(mine.body.data.total).toBeGreaterThanOrEqual(1);
    expect(mine.body.data.items[0]).toMatchObject({
      reference: expect.any(String),
      status: expect.any(String),
      total: expect.any(Number),
      itemCount: expect.any(Number),
    });

    const ownDetail = await alice.get(`/api/orders/${orderId}`);
    expect(ownDetail.status).toBe(200);

    // Bob cannot see Alice's order —404 (not 403, to avoid leaking existence).
    const steal = await bob.get(`/api/orders/${orderId}`);
    expect(steal.status).toBe(404);

    const bobList = await bob.get("/api/orders/my-orders");
    expect(bobList.body.data.items.every((o: { id: number }) => o.id !== orderId)).toBe(true);
    void aliceUser;
  });

  it("lets customers cancel eligible orders and restores stock", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);

    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);
    const stockBefore = (await agent.get(`/api/products/${product.id}`)).body.data.product.stock;

    const placed = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    expect(placed.status).toBe(201);
    const orderId = placed.body.data.order.id;

    const cancelled = await agent.patch(`/api/orders/${orderId}/cancel`).set(CSRF);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.order.status).toBe("CANCELLED");

    const history = cancelled.body.data.order.statusHistory;
    expect(history.at(-1)).toMatchObject({ status: "CANCELLED" });

    // Stock restored to its pre-checkout level.
    const stockAfter = (await agent.get(`/api/products/${product.id}`)).body.data.product.stock;
    expect(stockAfter).toBe(stockBefore);

    // Cancelling twice → 409 (no longer eligible).
    const again = await agent.patch(`/api/orders/${orderId}/cancel`).set(CSRF);
    expect(again.status).toBe(409);
  });

  it("refuses to cancel an order that has shipped", async () => {
    const { agent } = await registeredAgent();
    const { agent: admin } = await adminAgent();

    const product = await pickInStockProduct(agent);
    await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    const placed = await agent.post("/api/orders").set(CSRF).send({
      idempotencyKey: newIdempotencyKey(),
      paymentMethod: "COD",
      shippingAddress: VALID_ADDRESS,
    });
    const orderId = placed.body.data.order.id;

    // Walk the order through the pipeline: PLACED → CONFIRMED → PROCESSING → SHIPPED.
    for (const status of ["CONFIRMED", "PROCESSING", "SHIPPED"]) {
      const step = await admin
        .patch(`/api/admin/orders/${orderId}/status`)
        .set(CSRF)
        .send({ status });
      expect(step.status).toBe(200);
      expect(step.body.data.order.status).toBe(status);
    }

    const cancel = await agent.patch(`/api/orders/${orderId}/cancel`).set(CSRF);
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.message).toMatch(/shipped/);
  });
});
