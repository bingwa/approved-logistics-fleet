import { z } from "zod";
import { confirmation } from "@/lib/entry-checks";
import { workAreaKeys } from "@/lib/work-areas";
const amount = z.number().finite().nonnegative().max(100000000);
const text = z.string().trim().max(200).nullish();
export const maintenanceInput = z
  .object({
    truckId: z.string().min(1),
    serviceDate: z.iso.datetime({ offset: true }),
    serviceType: z.enum(["MAINTENANCE", "SERVICE"]),
    maintenanceCategory: z.enum(["PREVENTIVE", "CORRECTIVE", "EMERGENCY"]),
    description: z.string().trim().min(10).max(5000),
    laborCost: amount,
    vendorName: z.string().trim().min(1).max(200),
    vendorLocation: text,
    technicianName: text,
    mileageAtService: z.number().int().nonnegative().max(2147483647).nullish(),
    nextServiceDue: z.iso.datetime({ offset: true }).nullish(),
    nextServiceMileage: z.number().int().positive().max(2147483647).nullish(),
    workAreas: z.array(z.enum(workAreaKeys)).min(1, "Choose what was worked on.").max(workAreaKeys.length)
      .transform((v) => [...new Set(v)]),
    routeTaken: text,
    receiptUrl: z.string().max(2048).nullish(),
    spareParts: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            quantity: z.number().int().positive().max(100000),
            unitPrice: amount,
            totalPrice: amount.optional(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    ...confirmation,
  })
  .strict()
  .refine((v) => new Date(v.serviceDate) <= new Date(), {
    message: "Service date cannot be in the future",
  })
  .refine(
    (v) =>
      !v.nextServiceDue || new Date(v.nextServiceDue) > new Date(v.serviceDate),
    { message: "Next service must be after this service" },
  )
  .refine((v) => !v.nextServiceMileage || !v.mileageAtService || v.nextServiceMileage > v.mileageAtService, {
    message: "The next service odometer must be higher than the reading at this service",
  });
