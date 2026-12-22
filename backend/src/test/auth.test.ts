import { describe, expect, it } from "vitest";
import { CSRF, DEMO_USER, registeredAgent, testAgent } from "./helpers";

describe("auth", () => {
  it("registers a new user and sets an httpOnly cookie", async () => {
    const agent = testAgent();
    const res = await agent.post("/api/auth/register").send({
      email: "newbie@test.dev",
      password: "strongpass1",
      name: "New User",
      phone: "9876543210",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe("newbie@test.dev");
    expect(res.body.data.user.role).toBe("USER");
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.token).toBeTruthy();

    const setCookie = (res.headers["set-cookie"] as unknown as string[] | undefined)?.join("; ") ?? "";
    expect(setCookie).toContain("novacart_token=");
    expect(setCookie.toLowerCase()).toContain("httponly");
  });

  it("rejects duplicate registration with 409", async () => {
    const agent = testAgent();
    const res = await agent.post("/api/auth/register").send({
      email: "dup@test.dev",
      password: "strongpass1",
      name: "Dup User",
    });
    expect(res.status).toBe(201);

    const again = await agent.post("/api/auth/register").send({
      email: "dup@test.dev",
      password: "strongpass1",
      name: "Dup User",
    });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toMatch(/already exists/i);
  });

  it("validates registration input with field details", async () => {
    const agent = testAgent();
    const res = await agent.post("/api/auth/register").send({
      email: "not-an-email",
      password: "short",
      name: "A",
    });

    expect(res.status).toBe(400);
    expect(res.body.error.details?.length).toBeGreaterThan(0);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toContain("email");
    expect(paths).toContain("password");
    expect(paths).toContain("name");
  });

  it("logs in with correct credentials and rejects wrong ones generically", async () => {
    const agent = testAgent();
    const ok = await agent.post("/api/auth/login").send(DEMO_USER);
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.email).toBe(DEMO_USER.email);

    const wrongPassword = await agent
      .post("/api/auth/login")
      .send({ email: DEMO_USER.email, password: "wrongpass123" });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.message).toBe("Invalid email or password");

    const unknownEmail = await agent
      .post("/api/auth/login")
      .send({ email: "ghost@test.dev", password: "wrongpass123" });
    expect(unknownEmail.status).toBe(400);
    // Same message for unknown email — no user enumeration.
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
  });

  it("returns the current session via /me and supports logout", async () => {
    const guest = testAgent();
    const unauthenticated = await guest.get("/api/auth/me");
    expect(unauthenticated.status).toBe(401);

    const { agent } = await registeredAgent();
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toContain("@test.dev");

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(200);

    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });

  it("enforces the CSRF header on cookie-authenticated mutations", async () => {
    const { agent } = await registeredAgent();

    const withoutHeader = await agent.patch("/api/auth/profile").send({ name: "Hacker" });
    expect(withoutHeader.status).toBe(403);
    expect(withoutHeader.body.error.message).toMatch(/X-Requested-With/);

    const withHeader = await agent
      .patch("/api/auth/profile")
      .set(CSRF)
      .send({ name: "Renamed Shopper" });
    expect(withHeader.status).toBe(200);
    expect(withHeader.body.data.user.name).toBe("Renamed Shopper");

    // Bearer token path (Postman/tests) does not need the CSRF header.
    const login = await testAgent()
      .post("/api/auth/login")
      .send(DEMO_USER)
      .expect(200);
    const bearer = await testAgent()
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.data.token}`)
      .expect(200);
    expect(bearer.body.data.user.email).toBe(DEMO_USER.email);
  });

  it("blocks non-admins from admin routes", async () => {
    const { agent } = await registeredAgent();
    const res = await agent.get("/api/admin/dashboard");
    expect(res.status).toBe(403);

    const guest = testAgent();
    const guestRes = await guest.get("/api/admin/dashboard");
    expect(guestRes.status).toBe(401);
  });
});
