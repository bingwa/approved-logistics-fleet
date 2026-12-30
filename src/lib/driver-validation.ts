import { z } from "zod";
import { photoInput } from "@/lib/photo-input";
import { isPersonalKraPin, PERSONAL_PIN_HELP } from "@/lib/kra-pin";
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
    kraPin: z
      .string({ error: PERSONAL_PIN_HELP })
      .trim()
      .toUpperCase()
      .refine(isPersonalKraPin, PERSONAL_PIN_HELP),
    photo: photoInput,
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

// Says which detail already belongs to someone else, from the database's unique-field error.
export function duplicateDriver(error: { meta?: Record<string, unknown> }) {
  const fields = String(error.meta?.target ?? "");
  return fields.includes("kraPin")
    ? "Another driver already has this KRA PIN."
    : fields.includes("userId")
      ? "This sign-in account is already linked to another driver."
      : "A driver with this licence number already exists";
}
