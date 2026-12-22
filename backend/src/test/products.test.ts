import { describe, expect, it } from "vitest";
import { adminAgent, CSRF, registeredAgent, testAgent } from "./helpers";

describe("products catalog", () => {
  it("lists active products with pagination metadata", async () => {
    const agent = testAgent();
    const res = await agent.get("/api/products?page=1&limit=12");

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.length).toBeLessThanOrEqual(12);
    expect(data.page).toBe(1);
    expect(data.limit).toBe(12);
    expect(data.total).toBeGreaterThanOrEqual(25); // 25+ seeded products
    expect(data.totalPages).toBe(Math.ceil(data.total / 12));

    const first = data.items[0];
    expect(first).toMatchObject({
      id: expect.any(Number),
      name: expect.any(String),
      price: expect.any(Number),
      stock: expect.any(Number),
      category: { id: expect.any(Number), name: expect.any(String), slug: expect.any(String) },
    });
    expect(first.imageUrl === null || typeof first.imageUrl === "string").toBe(true);
  });

  it("searches by keyword", async () => {
    const agent = testAgent();
    const res = await agent.get("/api/products?search=macbook");
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBeGreaterThanOrEqual(1);
    for (const item of res.body.data.items) {
      expect(`${item.name} ${item.category.slug}`.toLowerCase()).toContain("macbook");
    }
  });

  it("filters by category slug and price range", async () => {
    const agent = testAgent();

    const byCategory = await agent.get("/api/products?category=laptops&limit=48");
    expect(byCategory.status).toBe(200);
    expect(byCategory.body.data.total).toBeGreaterThanOrEqual(1);
    for (const item of byCategory.body.data.items) {
      expect(item.category.slug).toBe("laptops");
    }

    const byPrice = await agent.get("/api/products?minPrice=500&maxPrice=5000&limit=48");
    expect(byPrice.status).toBe(200);
    for (const item of byPrice.body.data.items) {
      expect(item.price).toBeGreaterThanOrEqual(500);
      expect(item.price).toBeLessThanOrEqual(5000);
    }
  });

  it("sorts by price ascending and descending", async () => {
    const agent = testAgent();
    const asc = await agent.get("/api/products?sort=price_asc&limit=20");
    const desc = await agent.get("/api/products?sort=price_desc&limit=20");

    const ascPrices = asc.body.data.items.map((i: { price: number }) => i.price);
    const descPrices = desc.body.data.items.map((i: { price: number }) => i.price);
    expect([...ascPrices].sort((a, b) => a - b)).toEqual(ascPrices);
    expect([...descPrices].sort((a, b) => b - a)).toEqual(descPrices);
    expect(ascPrices[0]).toBeLessThanOrEqual(descPrices[0]);
  });

  it("paginates: page 2 returns a different slice", async () => {
    const agent = testAgent();
    const page1 = await agent.get("/api/products?limit=5&page=1");
    const page2 = await agent.get("/api/products?limit=5&page=2");

    expect(page1.body.data.items).toHaveLength(5);
    expect(page2.body.data.page).toBe(2);
    const ids1 = page1.body.data.items.map((i: { id: number }) => i.id);
    const ids2 = page2.body.data.items.map((i: { id: number }) => i.id);
    expect(ids1.some((id: number) => ids2.includes(id))).toBe(false);
  });

  it("returns product detail with images, specs and related items", async () => {
    const agent = testAgent();
    const list = await agent.get("/api/products?limit=12");
    const target = (list.body.data.items as Array<{ id: number; imageUrl: string | null }>).find(
      (i) => i.imageUrl,
    );
    if (!target) throw new Error("seed data should contain a product with an image");

    const res = await agent.get(`/api/products/${target.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.product).toMatchObject({
      id: target.id,
      description: expect.any(String),
      sku: expect.any(String),
      images: expect.any(Array),
      specifications: expect.any(Array),
    });
    expect(res.body.data.product.images.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(res.body.data.related)).toBe(true);

    const missing = await agent.get("/api/products/99999999");
    expect(missing.status).toBe(404);

    const invalid = await agent.get("/api/products/not-a-number");
    expect(invalid.status).toBe(400);
  });

  it("rejects invalid query parameters", async () => {
    const agent = testAgent();
    const res = await agent.get("/api/products?limit=999");
    expect(res.status).toBe(400);
    expect(res.body.error.details?.length).toBeGreaterThan(0);
  });

  it("supports admin product CRUD and archives (never hard-deletes)", async () => {
    const { agent: admin } = await adminAgent();
    const { agent: customer } = await registeredAgent();

    // Non-admin cannot create.
    const forbidden = await customer.post("/api/products").set(CSRF).send({
      name: "Sneaky Product",
      description: "Attempting to create a product as a customer.",
      price: 100,
      stock: 5,
      categoryId: 1,
    });
    expect(forbidden.status).toBe(403);

    const categories = await testAgent().get("/api/categories");
    const categoryId = categories.body.data.items[0].id;

    // Create
    const create = await admin.post("/api/products").set(CSRF).send({
      name: "Aurora Desk Lamp",
      description: "A warm, dimmable LED desk lamp with a solid oak base.",
      price: 2499.5,
      stock: 15,
      categoryId,
      imageUrl: "https://cdn.dummyjson.com/product-images/home-decoration/aurora-lamp/1.webp",
      specifications: [{ label: "Material", value: "Oak / Aluminium" }],
      featured: true,
    });
    expect(create.status).toBe(201);
    const createdId = create.body.data.product.id;
    expect(create.body.data.product.price).toBe(2499.5);
    expect(create.body.data.product.images).toHaveLength(1);

    // Validation failure on bad payload
    const invalid = await admin.post("/api/products").set(CSRF).send({
      name: "Bad",
      description: "short",
      price: -5,
      stock: -1,
      categoryId,
    });
    expect(invalid.status).toBe(400);
    const paths = invalid.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toContain("price");
    expect(paths).toContain("stock");

    // Update price
    const update = await admin
      .patch(`/api/products/${createdId}`)
      .set(CSRF)
      .send({ price: 1999 });
    expect(update.status).toBe(200);
    expect(update.body.data.product.price).toBe(1999);

    // Visible publicly while active
    const visible = await testAgent().get(`/api/products/${createdId}`);
    expect(visible.status).toBe(200);

    // Archive
    const archived = await admin.delete(`/api/products/${createdId}`).set(CSRF);
    expect(archived.status).toBe(200);
    expect(archived.body.data.product.isActive).toBe(false);

    // Gone from the public catalog
    const gone = await testAgent().get(`/api/products/${createdId}`);
    expect(gone.status).toBe(404);

    // Still visible to admin with includeArchived
    const adminList = await admin.get("/api/admin/products?includeArchived=true&limit=48");
    const found = adminList.body.data.items.find((i: { id: number }) => i.id === createdId);
    expect(found).toBeTruthy();
    expect(found.isActive).toBe(false);
  });

  it("returns categories with active product counts", async () => {
    const res = await testAgent().get("/api/categories");
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(5);
    for (const cat of res.body.data.items) {
      expect(typeof cat.productCount).toBe("number");
      expect(cat.slug).toBeTruthy();
    }
  });

  it("lets admins create and delete categories", async () => {
    const { agent: admin } = await adminAgent();

    const create = await admin.post("/api/categories").set(CSRF).send({
      name: "Outdoor Gear",
    });
    expect(create.status).toBe(201);
    expect(create.body.data.category.slug).toBe("outdoor-gear");

    const dup = await admin.post("/api/categories").set(CSRF).send({
      name: "Outdoor Gear",
    });
    expect(dup.status).toBe(409);

    const del = await admin.delete(`/api/categories/${create.body.data.category.id}`).set(CSRF);
    expect(del.status).toBe(200);
    expect(del.body.data.category.slug).toBe("outdoor-gear");
  });
});
