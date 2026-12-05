import prisma from "@/lib/prisma";
import { complianceState } from "@/lib/compliance";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
export async function syncNotifications(userId: string) {
  const now = new Date(),
    soon = new Date(now.getTime() + 31 * 86400000);
  const [docs, services] = await Promise.all([
    prisma.complianceDocument.findMany({
      where: { expiryDate: { lte: soon } },
      include: { truck: { select: { registration: true } } },
    }),
    prisma.maintenanceRecord.findMany({
      where: { nextServiceDue: { lte: soon }, status: { not: "CANCELLED" } },
      include: { truck: { select: { registration: true } } },
    }),
  ]);
  const events: Array<Prisma.NotificationUncheckedCreateInput> = [];
  for (const d of docs) {
    const state = complianceState(d.expiryDate, now);
    if (state.status === "VALID") continue;
    events.push({
      userId,
      type: "COMPLIANCE",
      priority: state.status === "EXPIRED" ? "CRITICAL" : "HIGH",
      title:
        state.status === "EXPIRED" ? "Document expired" : "Renewal approaching",
      message:
        d.truck.registration +
        " · " +
        d.documentType.replaceAll("_", " ") +
        " · " +
        (state.status === "EXPIRED"
          ? Math.abs(state.daysToExpiry) + " days overdue"
          : state.daysToExpiry + " days remaining"),
      truckId: d.truckId,
      truckRegistration: d.truck.registration,
      actionUrl: "/compliance?record=" + encodeURIComponent(d.id),
      sourceKey:
        "auto:" +
        createHash("sha256")
          .update(
            userId +
              ":doc:" +
              d.id +
              ":" +
              d.expiryDate?.toISOString() +
              ":" +
              state.status,
          )
          .digest("hex"),
    });
  }
  for (const s of services) {
    const days = Math.ceil(
      (s.nextServiceDue!.getTime() - now.getTime()) / 86400000,
    );
    events.push({
      userId,
      type: "MAINTENANCE",
      priority: days < 0 ? "CRITICAL" : "HIGH",
      title: days < 0 ? "Service overdue" : "Service due soon",
      message:
        s.truck.registration +
        " · " +
        (days < 0
          ? Math.abs(days) + " days overdue"
          : days + " days remaining"),
      truckId: s.truckId,
      truckRegistration: s.truck.registration,
      actionUrl: "/maintenance?record=" + encodeURIComponent(s.id),
      sourceKey:
        "auto:" +
        createHash("sha256")
          .update(
            userId +
              ":service:" +
              s.id +
              ":" +
              s.nextServiceDue?.toISOString() +
              ":" +
              (days < 0 ? "overdue" : "due"),
          )
          .digest("hex"),
    });
  }
  await prisma.$transaction(
    events.map((e) =>
      prisma.notification.upsert({
        where: { sourceKey: e.sourceKey! },
        create: e,
        update: { message: e.message, actionUrl: e.actionUrl },
      }),
    ),
  );
  await prisma.notification.updateMany({
    where: {
      userId,
      sourceKey: {
        startsWith: "auto:",
        notIn: events.map((e) => e.sourceKey!),
      },
      dismissedAt: null,
    },
    data: { dismissedAt: now },
  });
}
