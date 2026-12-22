import { describe, expect, it } from "vitest";
import { CSRF, demoAgent, pickInStockProduct, registeredAgent, testAgent } from "./helpers";

describe("cart", () => {
  it("requires authentication", async () => {
    const res = await testAgent().get("/api/cart");
    expect(res.status).toBe(401);
  });

  it("returns the signed-in user's cart with server-computed totals", async () => {
    const { agent } = await demoAgent();
    const res = await agent.get("/api/cart");

    expect(res.status).toBe(200);
    const cart = res.body.data.cart;
    expect(cart).toMatchObject({
      id: expect.any(Number),
      items: expect.any(Array),
      itemCount: expect.any(Number),
      subtotal: expect.any(Number),
      shipping: expect.any(Number),
      total: expect.any(Number),
    });

    const sum = cart.items.reduce(
      (acc: number, i: { lineTotal: number }) => acc + i.lineTotal,
      0,
    );
    expect(cart.subtotal).toBeCloseTo(sum, 2);
    // Shipping rule: free ≥ ₹999, otherwise ₹79.
    expect(cart.shipping).toBe(cart.subtotal >= 999 ? 0 : cart.subtotal > 0 ? 79 : 0);
    expect(cart.total).toBeCloseTo(cart.subtotal + cart.shipping, 2);
  });

  it("adds items and enforces stock limits", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);

    const added = await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 });
    expect(added.status).toBe(201);
    expect(added.body.data.cart.items).toHaveLength(1);
    expect(added.body.data.cart.itemCount).toBe(1);

    // Adding again accumulates quantity.
    const again = await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 });
    expect(again.status).toBe(201);
    expect(again.body.data.cart.items[0].quantity).toBe(2);

    // Beyond available stock → 409 with a clear message.
    const overflow = await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 99 });
    expect(overflow.status).toBe(409);
    expect(overflow.body.error.message).toMatch(/left in stock|out of stock/i);

    // Unknown product → 404
    const missing = await agent.post("/api/cart/items").set(CSRF).send({ productId: 99999999 });
    expect(missing.status).toBe(404);
  });

  it("updates quantities and removes items", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);

    const added = await agent
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 });
    const itemId = added.body.data.cart.items[0].id;

    const updated = await agent
      .patch(`/api/cart/items/${itemId}`)
      .set(CSRF)
      .send({ quantity: 3 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.cart.items[0].quantity).toBe(3);

    const tooMany = await agent
      .patch(`/api/cart/items/${itemId}`)
      .set(CSRF)
      .send({ quantity: 99 });
    expect(tooMany.status).toBe(409);

    const removed = await agent.delete(`/api/cart/items/${itemId}`).set(CSRF);
    expect(removed.status).toBe(204);

    const after = await agent.get("/api/cart");
    expect(after.body.data.cart.items).toHaveLength(0);

    const again = await agent.delete(`/api/cart/items/${itemId}`).set(CSRF);
    expect(again.status).toBe(404);
  });

  it("never lets one user touch another user's cart items", async () => {
    const { agent: alice } = await registeredAgent();
    const { agent: mallory } = await registeredAgent();

    const product = await pickInStockProduct(alice);
    const added = await alice
      .post("/api/cart/items")
      .set(CSRF)
      .send({ productId: product.id, quantity: 1 });
    const aliceItemId = added.body.data.cart.items[0].id;

    const steal = await mallory
      .patch(`/api/cart/items/${aliceItemId}`)
      .set(CSRF)
      .send({ quantity: 5 });
    expect(steal.status).toBe(404);

    const deleteSteal = await mallory.delete(`/api/cart/items/${aliceItemId}`).set(CSRF);
    expect(deleteSteal.status).toBe(404);

    // Alice's item is untouched.
    const aliceCart = await alice.get("/api/cart");
    expect(aliceCart.body.data.cart.items.find((i: { id: number }) => i.id === aliceItemId)).toBeTruthy();
  });

  it("rejects cart mutations without the CSRF header", async () => {
    const { agent } = await registeredAgent();
    const product = await pickInStockProduct(agent);

    const res = await agent.post("/api/cart/items").send({ productId: product.id });
    expect(res.status).toBe(403);
  });
});
