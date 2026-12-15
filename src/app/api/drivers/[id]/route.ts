import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import prisma from "@/lib/prisma";
import { driverInput } from "@/lib/driver-validation";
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
    const result = await prisma.driverProfile.updateMany({
      where: { id },
      data: parsed.data,
    });
    if (!result.count)
      return NextResponse.json(
        { error: "Driver profile no longer exists" },
        { status: 404 },
      );
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      {
        error:
          "Could not save. Check that the licence is unique and the assignment still exists.",
      },
      { status: 409 },
    );
  }
}
