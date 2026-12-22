import { randomUUID } from "crypto";
import request from "supertest";
import { createApp } from "../app";

/** Supertest agent with a persistent cookie jar (simulates a browser session). */
export function testAgent() {
  return request.agent(createApp());
}

/** Header required by the CSRF guard for cookie-authenticated mutations. */
export const CSRF = { "X-Requested-With": "XMLHttpRequest" } as const;

export const DEMO_USER = { email: "demo@novacart.dev", password: "demo12345" };
export const ADMIN_USER = { email: "admin@novacart.dev", password: "admin12345" };

export const VALID_ADDRESS = {
  fullName: "Test Buyer",
  phone: "9876543210",
  line1: "221B Test Street",
  line2: "Apt 4",
  city: "Bengaluru",
  state: "Karnataka",
  postalCode: "560001",
};

let seq = 0;

/** Registers a brand-new user and returns their agent (already signed in). */
export async function registeredAgent(role: "demo" | "fresh" = "fresh") {
  const agent = testAgent();
  const email =
    role === "demo"
      ? DEMO_USER.email
      : `user${Date.now()}${seq++}${Math.floor(Math.random() * 1000)}@test.dev`;
  const password = role === "demo" ? DEMO_USER.password : "password123";

  const res = await agent.post("/api/auth/register").send({
    email,
    password,
    name: "Test Shopper",
    phone: "9876543210",
  });
  if (res.status !== 201) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { agent, email, password, user: res.body.data.user as { id: number; role: string } };
}

/** Signs in the seeded admin; returns an authenticated agent. */
export async function adminAgent() {
  const agent = testAgent();
  const res = await agent.post("/api/auth/login").send(ADMIN_USER);
  if (res.status !== 200) {
    throw new Error(`admin login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { agent, user: res.body.data.user as { id: number; role: string } };
}

/** Signs in the seeded demo customer. */
export async function demoAgent() {
  const agent = testAgent();
  const res = await agent.post("/api/auth/login").send(DEMO_USER);
  if (res.status !== 200) {
    throw new Error(`demo login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { agent, user: res.body.data.user as { id: number; role: string } };
}

export function newIdempotencyKey(): string {
  return randomUUID();
}

/** Picks a purchasable product (active, in stock) straight from the API. */
export async function pickInStockProduct(agent: ReturnType<typeof testAgent>, minStock = 2) {
  const res = await agent.get("/api/products?limit=48&sort=newest");
  const items = res.body.data.items as Array<{ id: number; stock: number; price: number }>;
  const product = items.find((p) => p.stock > minStock);
  if (!product) throw new Error("no in-stock product available in seed data");
  return product;
}
