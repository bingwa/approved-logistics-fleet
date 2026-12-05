import { z } from "zod";
const optional = z.string().trim().max(200).nullable().optional();
export const driverInput = z
  .object({
    userId: z.string().nullable().optional(),
    fullName: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    email: z
      .union([z.email(), z.literal("")])
      .nullable()
      .optional(),
    licenseNumber: z.string().trim().min(2).max(100),
    licenseClass: z.string().trim().min(1).max(50),
    licenseExpiry: z.iso
      .datetime({ offset: true })
      .transform((v) => new Date(v)),
    status: z.enum(["AVAILABLE", "ON_DUTY", "OFF_DUTY", "INACTIVE"]),
    assignedTruckId: z.string().nullable().optional(),
    emergencyName: optional,
    emergencyPhone: optional,
    notes: z.string().max(2000).nullable().optional(),
  })
  .strict();
