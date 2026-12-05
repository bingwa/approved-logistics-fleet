import { z } from "zod";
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
  })
  .strict()
  .refine((v) => new Date(v.serviceDate) <= new Date(), {
    message: "Service date cannot be in the future",
  })
  .refine(
    (v) =>
      !v.nextServiceDue || new Date(v.nextServiceDue) > new Date(v.serviceDate),
    { message: "Next service must be after this service" },
  );
