import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { ApiError, asyncHandler } from "../lib/errors";
import { created, ok } from "../lib/response";
import { publicUser } from "../lib/serialize";
import {
  authenticate,
  clearAuthCookie,
  requireCsrf,
  setAuthCookie,
  signToken,
} from "../middleware/auth";
import { validateBody } from "../middleware/validate";

const router = Router();

const optionalPhone = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Phone must be a 10-digit number")
    .optional(),
);

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  phone: optionalPhone,
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z.string().min(1, "Password is required").max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
  phone: optionalPhone,
});

/** POST /api/auth/register */
router.post(
  "/register",
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { email, password, name, phone } = req.body as z.infer<typeof registerSchema>;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw ApiError.conflict("An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, phone: phone ?? null, passwordHash },
    });

    const token = signToken(user.id, user.role);
    setAuthCookie(res, token);
    created(res, { user: publicUser(user), token });
  }),
);

/** POST /api/auth/login */
router.post(
  "/login",
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const user = await prisma.user.findUnique({ where: { email } });
    const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !valid) {
      // Generic message — never reveals whether the email exists.
      throw ApiError.badRequest("Invalid email or password");
    }

    const token = signToken(user.id, user.role);
    setAuthCookie(res, token);
    ok(res, { user: publicUser(user), token });
  }),
);

/** POST /api/auth/logout */
router.post(
  "/logout",
  asyncHandler(async (_req, res) => {
    clearAuthCookie(res);
    ok(res, { message: "Signed out" });
  }),
);

/** GET /api/auth/me */
router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw ApiError.unauthorized("Account no longer exists");
    ok(res, { user: publicUser(user) });
  }),
);

/** PATCH /api/auth/profile — own profile only. */
router.patch(
  "/profile",
  authenticate,
  requireCsrf,
  validateBody(profileSchema),
  asyncHandler(async (req, res) => {
    const patch = req.body as z.infer<typeof profileSchema>;
    if (patch.name === undefined && patch.phone === undefined) {
      throw ApiError.badRequest("Nothing to update");
    }
    const user = await prisma.user.update({
      where: { id: req.auth!.userId },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      },
    });
    ok(res, { user: publicUser(user) });
  }),
);

export default router;
