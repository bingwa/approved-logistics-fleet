import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import prisma from "@/lib/prisma";
import { emailReady } from "@/lib/email";
import { z } from "zod";
const input = z
  .object({
    notifications: z
      .object({
        push: z.boolean(),
        maintenance: z.boolean(),
        compliance: z.boolean(),
        fuel: z.boolean(),
        email: z.boolean().optional(),
      })
      .strict()
      .optional(),
    appearance: z
      .object({
        density: z.enum(["comfortable", "compact"]),
        reducedMotion: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();
export async function GET() {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { notificationPreferences: true, uiPreferences: true },
    });
    const p = user?.notificationPreferences;
    return NextResponse.json({
      settings: {
        notifications: {
          push: p?.push ?? true,
          maintenance: p?.maintenance ?? true,
          compliance: p?.compliance ?? true,
          fuel: p?.fuel ?? true,
          email: p?.email ?? false,
        },
        appearance: user?.uiPreferences || {
          density: "comfortable",
          reducedMotion: false,
        },
        region: {
          timezone: "Africa/Nairobi",
          currency: "KES",
          language: "English",
        },
        delivery: { inApp: true, email: emailReady(), sms: false },
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Settings could not be loaded" },
      { status: 503 },
    );
  }
}
export async function PUT(request: NextRequest) {
  try {
    const session = await getAppSession();
    if (!session)
      return NextResponse.json({ error: "Your session has ended. Sign in again to continue." }, { status: 401 });
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return NextResponse.json(
        { error: "Choose valid workspace preferences" },
        { status: 400 },
      );
    const { notifications, appearance } = parsed.data;
    await prisma.$transaction(async (tx) => {
      if (notifications)
        await tx.notificationPreference.upsert({
          where: { userId: session.user.id },
          create: {
            userId: session.user.id,
            // Email is sent only to people who turn it on.
            email: false,
            ...notifications,
            sms: false,
            system: true,
          },
          update: notifications,
        });
      if (appearance)
        await tx.user.update({
          where: { id: session.user.id },
          data: { uiPreferences: appearance },
        });
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Preferences could not be saved. Please try again." },
      { status: 503 },
    );
  }
}
