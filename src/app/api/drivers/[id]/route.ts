import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import prisma from "@/lib/prisma";
import { driverInput, duplicateDriver } from "@/lib/driver-validation";
import { recordAssignment } from "@/lib/driver-assignment";
import { loadDriverHealth } from "@/lib/driver-health-data";
import { Prisma } from "@prisma/client";
// How one driver is doing. Drivers can open their own.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    const manage = ["ADMIN", "MANAGER"].includes(session.user.role);
    const { id } = await params;
    const health = (await loadDriverHealth(manage ? { id } : { id, userId: session.user.id })).get(id);
    if (!health)
      return NextResponse.json({ error: "Driver profile no longer exists" }, { status: 404 });
    // Which entries were questioned is for managers.
    return NextResponse.json({
      health: manage
        ? health
        : { ...health, entries: { open: 0, wrong: 0 }, findings: health.findings.filter((f) => f.area !== "ENTRIES") },
    });
  } catch (error) {
    console.error("Failed to work out driver health", error);
    return NextResponse.json({ error: "This could not be worked out. Please try again." }, { status: 503 });
  }
}
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    if (!["ADMIN", "MANAGER"].includes(session.user.role))
      return NextResponse.json(
        { error: "Only fleet managers can edit driver profiles" },
        { status: 403 },
      );
    const parsed = driverInput.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 },
      );
    if (
      parsed.data.userId &&
      !(await prisma.user.findFirst({
        where: { id: parsed.data.userId, role: "DRIVER", isActive: true },
      }))
    )
      return NextResponse.json(
        { error: "Choose an active driver account" },
        { status: 400 },
      );
    const { id } = await params;
    const { photo, ...profile } = parsed.data;
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.driverProfile.updateMany({ where: { id }, data: profile });
      if (updated.count && photo)
        await tx.driverPhoto.upsert({
          where: { driverId: id },
          create: { driverId: id, data: photo },
          update: { data: photo },
        });
      else if (updated.count && photo === null)
        await tx.driverPhoto.deleteMany({ where: { driverId: id } });
      if (updated.count && profile.assignedTruckId !== undefined)
        await recordAssignment(tx, id, profile.assignedTruckId);
      return updated;
    });
    if (!result.count)
      return NextResponse.json(
        { error: "Driver profile no longer exists" },
        { status: 404 },
      );
    return NextResponse.json({ success: true });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return NextResponse.json({ error: duplicateDriver(e) }, { status: 409 });
    return NextResponse.json(
      {
        error:
          "Could not save. Check that the assigned vehicle still exists and try again.",
      },
      { status: 409 },
    );
  }
}
