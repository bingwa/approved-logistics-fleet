import prisma from "@/lib/prisma";
import { DOCUMENT_LABELS, fleetCoverage } from "@/lib/compliance";
import { serviceDue, serviceSchedule } from "@/lib/fleet-metrics";
import { loadDriverHealth, loadFills } from "@/lib/driver-health-data";
import { healthAlerts } from "@/lib/health-alerts";
import { vehicleHealth } from "@/lib/vehicle-health";
import { createHash } from "node:crypto";
import { Prisma as PrismaError, type Prisma } from "@prisma/client";
// Pass the role when it is known: it saves a round trip to the database.
export async function syncNotifications(userId: string, role?: string, attempt = 0): Promise<void> {
  const now = new Date();
  // How vehicles and drivers are doing, and entries saved with a warning, are for whoever manages the fleet.
  const manager = (role ? Promise.resolve({ role }) : prisma.user.findUnique({ where: { id: userId }, select: { role: true } })).then(
    (user) => ["ADMIN", "MANAGER"].includes(user?.role ?? ""),
  );
  const everyFill = manager.then((yes) => (yes ? loadFills() : []));
  const [vehicles, docs, services, toCheck, fills, drivers, driversHealth] = await Promise.all([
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
        maintenanceCategory: true, workAreas: true, vendorName: true, laborCost: true, spareParts: { select: { totalPrice: true } },
      },
    }),
    manager.then((yes) =>
      yes ? prisma.entryReview.findMany({ where: { outcome: null }, select: { id: true }, orderBy: { createdAt: "desc" } }) : [],
    ),
    everyFill,
    manager.then((yes) =>
      yes
        ? prisma.driverProfile.findMany({
            where: { status: { not: "INACTIVE" } },
            select: { id: true, fullName: true, licenseClass: true, licenseExpiry: true, assignedTruckId: true },
          })
        : [],
    ),
    manager.then((yes) => (yes ? loadDriverHealth({ status: { not: "INACTIVE" } }, everyFill) : null)),
  ]);
  const coverage = fleetCoverage(vehicles, docs, now).vehicles;
  const schedule = serviceSchedule(vehicles, services, now).vehicles;
  const events: Array<Prisma.NotificationUncheckedCreateInput> = [];
  // Alerts follow coverage: the current document of each required type, or its absence.
  // A document replaced by a newer one never alerts.
  for (const v of coverage) {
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
  for (const s of schedule) {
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
  // What the vehicle and driver pages say needs attention.
  if (driversHealth) {
    const cells = new Map(coverage.map((v) => [v.truckId, v.cells]));
    const plan = new Map(schedule.map((s) => [s.truckId, s]));
    const group = <T extends { truckId: string }>(rows: T[]) => {
      const by = new Map<string, T[]>();
      for (const r of rows) by.set(r.truckId, [...(by.get(r.truckId) ?? []), r]);
      return by;
    };
    const fillsOf = group(fills), servicesOf = group(services);
    const found = healthAlerts({
      vehicles: vehicles.map((v) => ({
        id: v.id,
        registration: v.registration,
        findings: vehicleHealth(
          { cells: cells.get(v.id)!, service: plan.get(v.id)!, fills: fillsOf.get(v.id) ?? [], services: servicesOf.get(v.id) ?? [] },
          now,
        ).findings,
      })),
      // A driver added or removed between the two reads waits for the next one.
      drivers: drivers.flatMap((d) => {
        const health = driversHealth.get(d.id);
        return health ? [{ ...d, health }] : [];
      }),
    }, now);
    for (const { key, ...alert } of found)
      events.push({
        userId,
        ...alert,
        sourceKey: "auto:" + createHash("sha256").update(userId + ":health:" + key).digest("hex"),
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
      return syncNotifications(userId, role, attempt + 1);
    throw error;
  }
  // Put right, so its alert goes, cleared or not: if it goes wrong again, that is news again.
  await prisma.notification.deleteMany({
    where: { userId, sourceKey: { startsWith: "auto:", notIn: events.map((e) => e.sourceKey!) } },
  });
}
