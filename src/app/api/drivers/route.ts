import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import prisma from "@/lib/prisma";
import { driverInput } from "@/lib/driver-validation";
import { Prisma } from "@prisma/client";
export async function GET() {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    const manage = ["ADMIN", "MANAGER"].includes(session.user.role);
    const drivers = await prisma.driverProfile.findMany({
      where: manage ? {} : { userId: session.user.id },
      include: {
        assignedTruck: {
          select: { id: true, registration: true, make: true, model: true },
        },
      },
      orderBy: { fullName: "asc" },
    });
    const accounts = manage
      ? await prisma.user.findMany({
          where: { role: "DRIVER", isActive: true },
          select: { id: true, name: true, email: true },
        })
      : [];
    return NextResponse.json({ drivers, canManage: manage, accounts });
  } catch {
    return NextResponse.json(
      { error: "Driver profiles could not be loaded" },
      { status: 503 },
    );
  }
}
export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    if (!["ADMIN", "MANAGER"].includes(session.user.role))
      return NextResponse.json(
        { error: "Only fleet managers can create driver profiles" },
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
    const driver = await prisma.driverProfile.create({ data: parsed.data });
    return NextResponse.json({ driver }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return NextResponse.json(
        { error: "A driver with this licence number already exists" },
        { status: 409 },
      );
    return NextResponse.json(
      {
        error:
          "Could not save driver profile. Check the assignment and try again.",
      },
      { status: 503 },
    );
  }
}
