import prisma from "@/lib/prisma";
import { DOCUMENT_LABELS, fleetCoverage } from "@/lib/compliance";
import { createHash } from "node:crypto";
import { Prisma as PrismaError, type Prisma } from "@prisma/client";
export async function syncNotifications(userId: string, attempt = 0): Promise<void> {
  const now = new Date(),
    soon = new Date(now.getTime() + 31 * 86400000);
  const [vehicles, docs, services] = await Promise.all([
    prisma.truck.findMany({
      where: { status: { not: "DECOMMISSIONED" } },
      select: { id: true, registration: true, make: true, model: true, vehicleType: true },
    }),
    prisma.complianceDocument.findMany({
      where: { voidedAt: null },
      select: { id: true, truckId: true, documentType: true, issueDate: true, expiryDate: true, createdAt: true },
    }),
    prisma.maintenanceRecord.findMany({
      where: { nextServiceDue: { lte: soon }, status: { not: "CANCELLED" }, voidedAt: null },
      include: { truck: { select: { registration: true } } },
    }),
  ]);
  const events: Array<Prisma.NotificationUncheckedCreateInput> = [];
  // Alerts follow coverage: the current document of each required type, or its absence.
  // A document replaced by a newer one never alerts.
  for (const v of fleetCoverage(vehicles, docs, now).vehicles) {
    for (const c of v.cells) {
      if (c.state === "VALID" || c.state === "NO_EXPIRY") continue;
      const name = DOCUMENT_LABELS[c.documentType];
      const detail =
        c.state === "MISSING"
          ? "not on file"
          : c.state === "EXPIRED"
            ? Math.abs(c.daysToExpiry!) + " days overdue"
            : c.daysToExpiry + " days remaining";
      events.push({
        userId,
        type: "COMPLIANCE",
        priority: c.state === "EXPIRING" ? "HIGH" : "CRITICAL",
        title:
          c.state === "MISSING"
            ? "Required document missing"
            : c.state === "EXPIRED"
              ? "Document expired"
              : "Renewal approaching",
        message: v.registration + " · " + name + " · " + detail,
        truckId: v.truckId,
        truckRegistration: v.registration,
        actionUrl: c.documentId
          ? "/compliance?record=" + encodeURIComponent(c.documentId)
          : "/compliance?vehicle=" + encodeURIComponent(v.truckId),
        sourceKey:
          "auto:" +
          createHash("sha256")
            .update(
              userId +
                ":cover:" +
                v.truckId +
                ":" +
                c.documentType +
                ":" +
                (c.documentId || "none") +
                ":" +
                (c.expiryDate || "") +
                ":" +
                c.state,
            )
            .digest("hex"),
      });
    }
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
  try {
    await prisma.$transaction(
      events.map((e) =>
        prisma.notification.upsert({
          where: { sourceKey: e.sourceKey! },
          create: e,
          update: { message: e.message, actionUrl: e.actionUrl },
        }),
      ),
    );
  } catch (error) {
    // A vehicle removed while this sync ran breaks the truck foreign key: read the fleet again.
    if (error instanceof PrismaError.PrismaClientKnownRequestError && error.code === "P2003" && attempt < 2)
      return syncNotifications(userId, attempt + 1);
    throw error;
  }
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
