import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { allowAttempt, digest, newToken } from "@/lib/auth-security";
import { authOptions } from "@/lib/auth";
import { POST as signup } from "@/app/api/auth/request-access/route";
import { POST as reset } from "@/app/api/auth/reset-password/route";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import {
  POST as approve,
  GET as requests,
} from "@/app/api/access-requests/route";
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });
const state = vi.hoisted(() => ({ role: "ADMIN" }));
vi.mock("@/lib/session", () => ({
  getAppSession: async () => ({
    user: { id: "synthetic-admin", role: state.role },
  }),
}));
const enabled = process.env.MFLEET_DATABASE_TESTS === "1";
if (enabled) {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "55432" ||
    url.pathname !== "/mfleet_dev"
  )
    throw new Error("Isolated local database required");
}
const id = "auth-test-" + randomUUID(),
  email = id + "@example.test",
  pw = "Synthetic passphrase 123!",
  scope = id;
const req = (body: unknown) =>
  new NextRequest("http://127.0.0.1:3000/api/auth/test", {
    method: "POST",
    body: JSON.stringify(body),
  });
const provider = authOptions
  .providers[0] as (typeof authOptions.providers)[0] & {
  options: {
    authorize: (credentials: {
      email: string;
      password: string;
    }) => Promise<unknown>;
  };
};
describe.skipIf(!enabled)(
  "authentication security on isolated PostgreSQL",
  () => {
    beforeAll(async () => {
      await prisma.user.create({
        data: {
          id,
          email,
          name: "Auth test",
          password: await bcrypt.hash(pw, 12),
          isActive: true,
          role: "VIEWER",
        },
      });
    });
    afterAll(async () => {
      const users = await prisma.user.findMany({
        where: { email: { startsWith: id } },
        select: { id: true },
      });
      await prisma.passwordReset.deleteMany({
        where: { userId: { in: users.map((u) => u.id) } },
      });
      await prisma.user.deleteMany({ where: { email: { startsWith: id } } });
      await prisma.authThrottle.deleteMany({
        where: {
          OR: [
            { key: { startsWith: scope + ":" } },
            { key: { endsWith: digest(email) } },
            { key: { endsWith: digest(id + "-new@example.test") } },
            { key: { endsWith: digest(id + "-unknown@example.test") } },
          ],
        },
      });
      await prisma.$disconnect();
    });
    it("allows only five concurrent attempts and reopens after expiry", async () => {
      const results = await Promise.all(
        Array.from({ length: 12 }, () => allowAttempt(scope, email, 5, 900)),
      );
      expect(results.filter(Boolean)).toHaveLength(5);
      await prisma.authThrottle.update({
        where: { key: scope + ":" + digest(email) },
        data: { expiresAt: new Date(0) },
      });
      expect(await allowAttempt(scope, email, 5, 900)).toBe(true);
    });
    it("normalizes email at login and limits repeated invalid passwords", async () => {
      expect(
        await provider.options.authorize({
          email: "  " + email.toUpperCase() + " ",
          password: pw,
        }),
      ).toMatchObject({ id });
      for (let i = 0; i < 5; i++)
        expect(
          await provider.options.authorize({ email, password: "incorrect" }),
        ).toBeNull();
      await expect(
        provider.options.authorize({ email, password: pw }),
      ).rejects.toThrow("RATE_LIMITED");
    });
    it("creates inactive requests without changing an existing account", async () => {
      const newEmail = id + "-new@example.test";
      expect(
        (
          await signup(
            req({ email: newEmail, name: "Requested user", password: pw }),
          )
        ).status,
      ).toBe(202);
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: newEmail },
      });
      expect(user).toMatchObject({
        isActive: false,
        accessRequested: true,
        role: "VIEWER",
      });
      await signup(
        req({
          email,
          name: "Changed name",
          password: "Different synthetic password",
        }),
      );
      expect(
        await prisma.user.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({ name: "Auth test", isActive: true });
      state.role = "VIEWER";
      expect((await requests()).status).toBe(403);
      expect(
        (await approve(req({ id: user.id, role: "MANAGER" }))).status,
      ).toBe(403);
      state.role = "ADMIN";
      expect((await approve(req({ id: user.id, role: "VIEWER" }))).status).toBe(
        200,
      );
      expect((await approve(req({ id: user.id, role: "VIEWER" }))).status).toBe(
        409,
      );
    });
    it("does not list or approve a suspended account as a signup request", async () => {
      await prisma.user.update({ where: { id }, data: { isActive: false } });
      const result = await (await requests()).json();
      expect(result.requests.some((r: { id: string }) => r.id === id)).toBe(
        false,
      );
      expect((await approve(req({ id, role: "MANAGER" }))).status).toBe(409);
      await prisma.user.update({ where: { id }, data: { isActive: true } });
    });
    it("rejects expired tokens and permits exactly one concurrent reset", async () => {
      const expired = newToken();
      await prisma.passwordReset.create({
        data: { hash: digest(expired), userId: id, expiresAt: new Date(0) },
      });
      expect((await reset(req({ token: expired, password: pw }))).status).toBe(
        400,
      );
      const token = newToken();
      await prisma.passwordReset.create({
        data: {
          hash: digest(token),
          userId: id,
          expiresAt: new Date(Date.now() + 60000),
        },
      });
      const results = await Promise.all([
        reset(req({ token, password: "A new synthetic passphrase" })),
        reset(req({ token, password: "A new synthetic passphrase" })),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect((await reset(req({ token, password: pw }))).status).toBe(400);
      const user = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(user.authVersion).toBe(1);
      expect(
        await bcrypt.compare("A new synthetic passphrase", user.password!),
      ).toBe(true);
      const callback = authOptions.callbacks!.jwt!;
      const tokenResult = await callback({
        token: { sub: id, authVersion: 0 },
      } as Parameters<typeof callback>[0]);
      expect(tokenResult.sub).toBe("");
    });
    it("limits reset requests without revealing unknown accounts", async () => {
      const unknown = id + "-unknown@example.test";
      for (let i = 0; i < 3; i++) {
        const res = await forgot(req({ email: unknown }));
        expect(res.status).toBe(200);
        expect((await res.json()).message).toContain("If an active account");
      }
      const limited = await forgot(req({ email: unknown }));
      expect(limited.status).toBe(429);
      expect(limited.headers.get("Retry-After")).toBe("3600");
    });
  },
);
