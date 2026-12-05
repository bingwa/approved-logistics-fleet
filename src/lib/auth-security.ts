import { createHash, randomBytes } from "node:crypto";
import prisma from "@/lib/prisma";
import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72, "Use no more than 72 characters.")
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password is too long.",
  );
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("hex");

// Atomic across processes, with database time and a fixed cooldown window.
export async function allowAttempt(
  scope: string,
  identity: string,
  limit: number,
  seconds: number,
) {
  const key = scope + ":" + digest(identity);
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "AuthThrottle" ("key", "count", "expiresAt")
    VALUES (${key}, 1, NOW() + ${seconds} * INTERVAL '1 second')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW() THEN 1 ELSE "AuthThrottle"."count" + 1 END,
      "expiresAt" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW()
        THEN NOW() + ${seconds} * INTERVAL '1 second' ELSE "AuthThrottle"."expiresAt" END
    RETURNING "count"`;
  return rows[0].count <= limit;
}

export async function deliverReset(email: string, token: string) {
  const origin = new URL(process.env.NEXTAUTH_URL || "http://127.0.0.1:3000");
  const link = new URL("/auth/reset-password", origin);
  link.searchParams.set("token", token);
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_AUTH_MAILBOX === "true" &&
    ["localhost", "127.0.0.1"].includes(origin.hostname)
  ) {
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir(".local-db/mail", { recursive: true });
    await writeFile(
      ".local-db/mail/" + digest(email) + ".txt",
      "Local development email\nTo: " +
        email +
        "\nReset link (20 minutes): " +
        link.toString(),
    );
    return;
  }
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_EMAIL_FROM)
    throw new Error("Email unavailable");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.AUTH_EMAIL_FROM,
      to: email,
      subject: "Reset your m-fleet password",
      text:
        "Use this single-use link within 20 minutes to choose a new password: " +
        link.toString() +
        "\nIf you did not request this, ignore this email.",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Email delivery unavailable");
}
