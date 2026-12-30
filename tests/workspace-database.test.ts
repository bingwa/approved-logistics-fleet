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
import { GET as driverPhoto } from "@/app/api/drivers/[id]/photo/route";
const enabled = process.env.MFLEET_DATABASE_TESTS === "1";
if (enabled) {
  const u = new URL(process.env.DATABASE_URL!);
  if (u.pathname !== "/mfleet_test")
    throw new Error("Database tests run only against the mfleet_test database");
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
// The smallest thing that is still a JPEG, as the browser sends it.
const jpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff]).toString("base64");
const pin = "A" + String(Date.now()).slice(-9) + "Z";
const profile = {
  kraPin: pin.toLowerCase(),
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
        currentMileage: 0, startingMileage: 0,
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
  it("requires a valid, unused KRA PIN", async () => {
    const withPin = (kraPin: unknown) => ({ ...profile, userId: null, licenseNumber: id + "-pin", kraPin });
    for (const bad of [undefined, "", "P051234567X", "A12345678Z"])
      expect((await createDriver(req(withPin(bad)))).status).toBe(400);
    const taken = await createDriver(req(withPin(pin)));
    expect(taken.status).toBe(409);
    expect((await taken.json()).error).toContain("KRA PIN");
    expect((await prisma.driverProfile.findUniqueOrThrow({ where: { id: driverId } })).kraPin).toBe(pin);
  });
  it("keeps a driver photo private, and changes it only when asked", async () => {
    const at = { params: Promise.resolve({ id: driverId }) };
    const edit = (photo?: unknown) => editDriver(req({ ...profile, photo }), at);
    const view = () => driverPhoto(req({}), at);
    const url = async () => (await (await drivers()).json()).drivers.find((d: { id: string }) => d.id === driverId).photoUrl;
    expect((await view()).status).toBe(404);
    expect(await url()).toBeNull();
    expect((await edit("data:image/svg+xml;base64,PHN2Zz4=")).status).toBe(400);
    expect((await edit("data:image/jpeg;base64,PHNjcmlwdD4=")).status).toBe(400);
    expect((await edit(jpeg)).status).toBe(200);
    const shown = await view();
    expect(shown.headers.get("Content-Type")).toBe("image/jpeg");
    expect("data:image/jpeg;base64," + Buffer.from(await shown.arrayBuffer()).toString("base64")).toBe(jpeg);
    expect(await url()).toContain("/photo?v=");
    // Saving other details leaves it alone.
    expect((await edit()).status).toBe(200);
    expect((await view()).status).toBe(200);
    try {
      state.role = "DRIVER";
      expect((await view()).status).toBe(404);
      state.id = other;
      expect((await view()).status).toBe(200);
    } finally {
      state.id = id;
      state.role = "ADMIN";
    }
    expect((await edit(null)).status).toBe(200);
    expect((await view()).status).toBe(404);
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
