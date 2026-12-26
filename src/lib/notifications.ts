import prisma from "@/lib/prisma";
import { DOCUMENT_LABELS, fleetCoverage } from "@/lib/compliance";
import { serviceDue, serviceSchedule } from "@/lib/fleet-metrics";
import { createHash } from "node:crypto";
import { Prisma as PrismaError, type Prisma } from "@prisma/client";
export async function syncNotifications(userId: string, attempt = 0): Promise<void> {
  const now = new Date();
  const [vehicles, docs, services, toCheck] = await Promise.all([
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
    // Entries saved with a warning wait for whoever manages the fleet.
    prisma.user.findFirst({ where: { id: userId, role: { in: ["ADMIN", "MANAGER"] } }, select: { id: true } }).then((manager) =>
      manager
        ? prisma.entryReview.findMany({ where: { outcome: null }, select: { id: true }, orderBy: { createdAt: "desc" } })
        : [],
    ),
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
  // One alert for the whole list. A newer entry makes it unread again. SYSTEM alerts are always shown.
  if (toCheck.length)
    events.push({
      userId,
      type: "SYSTEM",
      priority: "HIGH",
      title: "Entries to check",
      message: toCheck.length === 1 ? "1 entry was saved with a warning." : toCheck.length + " entries were saved with a warning.",
      actionUrl: "/review",
      sourceKey: "auto:" + createHash("sha256").update(userId + ":review:" + toCheck[0].id).digest("hex"),
    });
  try {
    // New alerts go in together, and only those whose wording changed are written again, so a large
    // fleet costs the same few round trips as a small one.
    const known = new Map(
      (
        await prisma.notification.findMany({
          where: { userId, sourceKey: { in: events.map((e) => e.sourceKey!) } },
          select: { sourceKey: true, message: true, actionUrl: true },
        })
      ).map((n) => [n.sourceKey!, n]),
    );
    const fresh = events.filter((e) => !known.has(e.sourceKey!));
    const changed = events.filter((e) => {
      const old = known.get(e.sourceKey!);
      return old && (old.message !== e.message || old.actionUrl !== e.actionUrl);
    });
    if (fresh.length) await prisma.notification.createMany({ data: fresh, skipDuplicates: true });
    if (changed.length)
      await prisma.$executeRaw`
        UPDATE "notifications" n SET "message" = v.message, "actionUrl" = v.url
        FROM unnest(${changed.map((e) => e.sourceKey!)}::text[], ${changed.map((e) => e.message)}::text[], ${changed.map((e) => e.actionUrl!)}::text[])
          AS v(key, message, url)
        WHERE n."sourceKey" = v.key`;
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
