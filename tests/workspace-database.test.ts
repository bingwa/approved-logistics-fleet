import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { syncNotifications } from "@/lib/notifications";
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });
const state = vi.hoisted(() => ({ id: "", role: "ADMIN" }));
vi.mock("@/lib/session", () => ({
  getAppSession: async () => ({ user: state }),
}));
import { PATCH as notificationAction } from "@/app/api/notifications/route";
import { GET as settings, PUT as saveSettings } from "@/app/api/settings/route";
import { GET as drivers, POST as createDriver } from "@/app/api/drivers/route";
import { PUT as editDriver } from "@/app/api/drivers/[id]/route";
const enabled = process.env.MFLEET_DATABASE_TESTS === "1";
if (enabled) {
  const u = new URL(process.env.DATABASE_URL!);
  if (
    u.hostname !== "127.0.0.1" ||
    u.port !== "55432" ||
    u.pathname !== "/mfleet_dev"
  )
    throw new Error("Isolated local database required");
}
const id = "workspace-test-" + randomUUID(),
  other = id + "-other";
const req = (body: unknown) =>
  new NextRequest("http://localhost/api/test", {
    method: "POST",
    body: JSON.stringify(body),
  });
let alertId = "",
  driverId = "";
const profile = {
  fullName: "Synthetic Driver",
  phone: "0700000000",
  licenseNumber: id,
  licenseClass: "C",
  licenseExpiry: "2028-01-01T00:00:00Z",
  status: "AVAILABLE",
  userId: other,
};
describe.skipIf(!enabled)("workspace persistence and access boundaries", () => {
  beforeAll(async () => {
    state.id = id;
    await prisma.user.createMany({
      data: [
        {
          id,
          email: id + "@example.test",
          name: "Synthetic admin",
          role: "ADMIN",
          password: "unused",
        },
        {
          id: other,
          email: other + "@example.test",
          name: "Synthetic driver",
          role: "DRIVER",
          password: "unused",
        },
      ],
    });
    await prisma.truck.create({
      data: {
        id,
        registration: id,
        make: "Test",
        model: "Test",
        year: 2024,
        currentMileage: 0,
      },
    });
    await prisma.complianceDocument.create({
      data: {
        id,
        truckId: id,
        documentType: "INSURANCE",
        certificateNumber: id,
        issueDate: new Date("2025-01-01"),
        expiryDate: new Date(Date.now() - 86400000),
        issuingAuthority: "Synthetic",
        cost: 0,
        userId: id,
      },
    });
  });
  afterAll(async () => {
    await prisma.driverProfile.deleteMany({ where: { licenseNumber: id } });
    await prisma.notification.deleteMany({
      where: { userId: { in: [id, other] } },
    });
    await prisma.complianceDocument.deleteMany({ where: { id } });
    await prisma.truck.deleteMany({ where: { id } });
    await prisma.user.deleteMany({ where: { id: { in: [id, other] } } });
    await prisma.$disconnect();
  });
  it("generates a record-specific alert once and preserves read and cleared state", async () => {
    await syncNotifications(id);
    const all = await prisma.notification.findMany({
      where: { userId: id, truckId: id },
    });
    // The truck's other required documents were never recorded, so they alert too.
    expect(all.filter((r) => r.title === "Required document missing")).toHaveLength(3);
    const rows = all.filter((r) => r.actionUrl === "/compliance?record=" + id);
    expect(rows).toHaveLength(1);
    alertId = rows[0].id;
    expect(
      (await notificationAction(req({ action: "read", ids: [alertId] })))
        .status,
    ).toBe(200);
    await notificationAction(req({ action: "clear", ids: [alertId] }));
    await syncNotifications(id);
    const after = await prisma.notification.findMany({
      where: { userId: id, truckId: id, actionUrl: "/compliance?record=" + id },
    });
    expect(after).toHaveLength(1);
    expect(after[0].isRead).toBe(true);
    expect(after[0].dismissedAt).not.toBeNull();
  });
  it("blocks another user from changing an alert and supports undo", async () => {
    state.id = other;
    expect(
      (
        await (
          await notificationAction(req({ action: "restore", ids: [alertId] }))
        ).json()
      ).count,
    ).toBe(0);
    state.id = id;
    await notificationAction(req({ action: "restore", ids: [alertId] }));
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: alertId } }))
        .dismissedAt,
    ).toBeNull();
  });
  it("persists independent settings and rejects pretend settings", async () => {
    expect(
      (
        await saveSettings(
          req({ appearance: { density: "compact", reducedMotion: true } }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await saveSettings(
          req({
            notifications: {
              push: true,
              compliance: false,
              maintenance: true,
              fuel: false,
            },
          }),
        )
      ).status,
    ).toBe(200);
    const body = await (await settings()).json();
    expect(body.settings.appearance).toEqual({
      density: "compact",
      reducedMotion: true,
    });
    expect(body.settings.notifications.compliance).toBe(false);
    expect(
      (await saveSettings(req({ system: { autoBackup: true } }))).status,
    ).toBe(400);
  });
  it("creates and edits a driver, rejects duplicates, and scopes self profiles", async () => {
    const res = await createDriver(req(profile));
    expect(res.status).toBe(201);
    driverId = (await res.json()).driver.id;
    expect((await createDriver(req(profile))).status).toBe(409);
    expect(
      (
        await editDriver(req({ ...profile, status: "OFF_DUTY" }), {
          params: Promise.resolve({ id: driverId }),
        })
      ).status,
    ).toBe(200);
    state.id = other;
    state.role = "DRIVER";
    const body = await (await drivers()).json();
    expect(body.drivers).toHaveLength(1);
    expect(body.drivers[0].status).toBe("OFF_DUTY");
    expect(body.canManage).toBe(false);
    expect(
      (await createDriver(req({ ...profile, licenseNumber: id + "2" }))).status,
    ).toBe(403);
    state.id = id;
    state.role = "ADMIN";
  });
  it("rejects linking non-driver accounts", async () => {
    expect(
      (
        await createDriver(
          req({ ...profile, licenseNumber: id + "3", userId: id }),
        )
      ).status,
    ).toBe(400);
  });
});
