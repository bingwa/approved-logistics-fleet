import prisma from "@/lib/prisma";
import { DOCUMENT_LABELS, fleetCoverage } from "@/lib/compliance";
import { serviceDue, serviceSchedule } from "@/lib/fleet-metrics";
import { createHash } from "node:crypto";
import { Prisma as PrismaError, type Prisma } from "@prisma/client";
export async function syncNotifications(userId: string, attempt = 0): Promise<void> {
  const now = new Date();
  const [vehicles, docs, services] = await Promise.all([
    prisma.truck.findMany({
      where: { status: { not: "DECOMMISSIONED" } },
      select: {
        id: true, registration: true, make: true, model: true, vehicleType: true,
        currentMileage: true, serviceIntervalKm: true,
      },
    }),
    prisma.complianceDocument.findMany({
      where: { voidedAt: null },
      select: { id: true, truckId: true, documentType: true, issueDate: true, expiryDate: true, createdAt: true },
    }),
    prisma.maintenanceRecord.findMany({
      where: { voidedAt: null, truck: { status: { not: "DECOMMISSIONED" } } },
      select: {
        id: true, truckId: true, serviceDate: true, createdAt: true, serviceType: true, status: true,
        mileageAtService: true, nextServiceDue: true, nextServiceMileage: true,
      },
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
  // Services follow the same schedule the pages show, so finishing one clears its alert.
  for (const s of serviceSchedule(vehicles, services, now).vehicles) {
    if (s.state !== "OVERDUE" && s.state !== "DUE_SOON") continue;
    const overdue = s.state === "OVERDUE";
    events.push({
      userId,
      type: "MAINTENANCE",
      priority: overdue ? "CRITICAL" : "HIGH",
      title: overdue ? "Service overdue" : "Service due soon",
      message: s.registration + " · " + serviceDue(s),
      truckId: s.truckId,
      truckRegistration: s.registration,
      actionUrl: "/maintenance?record=" + encodeURIComponent(s.recordId!),
      sourceKey:
        "auto:" +
        createHash("sha256")
          .update([userId, "service", s.recordId, s.nextDue ?? "", s.nextDueKm ?? "", overdue ? "overdue" : "due"].join(":"))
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
